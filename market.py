import logging
import math
import os
import re
import sqlite3
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Lock

import akshare as ak
import requests
import yfinance as yf

ROOT = Path(__file__).resolve().parent
DB = Path(os.getenv("QDII_DB", ROOT / "pulse.sqlite"))
CATALOG = json.loads((ROOT / "catalog.json").read_text())
DEFAULT_CODES = ",".join(CATALOG["defaultFunds"])
DEFAULTS = tuple(dict.fromkeys(code.strip() for code in os.getenv("QDII_DEFAULT_FUNDS", DEFAULT_CODES).split(",") if code.strip()))
# Fund manager's 2026 Q3 report, section 5.9.
# https://pdf.dfcfw.com/pdf/H2_AN202610271830982336_1.pdf
FEEDERS = CATALOG["feeders"]
MARKET = CATALOG["market"]
LOG = logging.getLogger(__name__)
REFRESH = Lock()


def connect():
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    return db


def initialize():
    DB.parent.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS watchlist(code TEXT PRIMARY KEY, position INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched REAL NOT NULL);
        """)
        if db.execute("INSERT OR IGNORE INTO settings VALUES ('seeded')").rowcount:
            db.executemany("INSERT INTO watchlist VALUES (?, ?)", ((code, i) for i, code in enumerate(DEFAULTS)))


def cached(key, ttl, fetch):
    with connect() as db:
        row = db.execute("SELECT payload,fetched FROM cache WHERE key=?", (key,)).fetchone()
    if row and time.time() - row["fetched"] < ttl:
        return json.loads(row["payload"]), False
    try:
        value = fetch()
        if value is None:
            raise ValueError("empty response")
        payload = json.dumps(value, allow_nan=False)
    except Exception:
        LOG.warning("Upstream request failed for %s", key, exc_info=True)
        return (json.loads(row["payload"]), True) if row else (None, True)
    with connect() as db:
        db.execute("INSERT OR REPLACE INTO cache VALUES (?, ?, ?)", (key, payload, time.time()))
    return value, False


def number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (ValueError, TypeError):
        return None


def mainland_quote(code, exchange):
    ticker = ("sh" if exchange == "SS" else "sz") + code
    response = requests.get("https://qt.gtimg.cn/q=" + ticker, timeout=6)
    response.raise_for_status()
    match = re.fullmatch(r'v_' + ticker + r'="([^"]+)";', response.content.decode("gb18030").strip())
    fields = match[1].split("~") if match else []
    if len(fields) <= 32 or fields[2] != code:
        return None
    date = re.fullmatch(r"(\d{4})(\d{2})(\d{2})\d{6}", fields[30])
    price, change = number(fields[3]), number(fields[32])
    if not date or price is None or price <= 0 or change is None:
        return None
    return {"price": price, "change": change, "date": "-".join(date.groups()),
            "currency": "CNY", "source": "腾讯行情"}


def history(symbol):
    mainland = re.fullmatch(r"(\d{6})\.(SS|SZ)", symbol)
    if mainland:
        try:
            result = mainland_quote(*mainland.groups())
        except (requests.RequestException, UnicodeError):
            result = None
        if result:
            return result
    ticker = yf.Ticker(symbol)
    frame = ticker.history(period="1mo", auto_adjust=False, timeout=8, raise_errors=True)
    closes = frame["Close"].dropna()
    if len(closes) < 2:
        return None
    close, prev = map(float, closes.iloc[-2:][::-1])
    return {"price": close, "change": (close / prev - 1) * 100, "date": closes.index[-1].date().isoformat(),
            "currency": ticker.history_metadata.get("currency"),
            "closes": {stamp.date().isoformat(): float(price) for stamp, price in closes.items()}}


def intraday(symbol):
    ticker = yf.Ticker(symbol)
    frame = ticker.history(period="1d", interval="5m", auto_adjust=False, timeout=8, raise_errors=True)
    closes = frame["Close"].dropna()
    if closes.empty:
        return None
    periods = ticker.history_metadata.get("currentTradingPeriod", {})
    def epoch(value):
        return int(value.timestamp()) if hasattr(value, "timestamp") else int(value)
    sessions = {key: [epoch(value["start"]), epoch(value["end"])] for key, value in periods.items()
                if isinstance(value, dict) and "start" in value and "end" in value}
    return {"points": [[int(stamp.timestamp()), float(value)] for stamp, value in closes.items()],
            "sessions": sessions}


def quote(symbol):
    result, stale = cached(f"quote:{symbol}", 60, lambda: history(symbol))
    return {"symbol": symbol, "source": "Yahoo Finance", **(result or {}), "stale": stale}


def fund_nav(code):
    # NAV endpoint and response fields adapted from QDII Tracker (MIT).
    response = requests.get(
        "https://api.fund.eastmoney.com/f10/lsjz",
        params={"fundCode": code, "pageIndex": 1, "pageSize": 1},
        headers={"Referer": f"https://fundf10.eastmoney.com/jjjz_{code}.html", "User-Agent": "Mozilla/5.0"},
        timeout=10,
    )
    response.raise_for_status()
    records = response.json()["Data"]["LSJZList"]
    if not records:
        return None
    row = records[0]
    return {"date": row["FSRQ"], "nav": number(row["DWJZ"]), "change": number(row["JZZZL"])}


def catalog():
    frame = ak.fund_name_em()
    return {str(row["基金代码"]): row["基金简称"] for _, row in frame.iterrows()}


def normalize_symbol(code):
    value = code.strip().upper().removesuffix(".US")
    return value.replace(".", "-") if re.fullmatch(r"[A-Z]{1,6}(?:[.-][A-Z])?", value) else None


def holdings(code):
    target = FEEDERS.get(code)
    if target:
        underlying, quarter, allocation = target
        data = stock_holdings(underlying)
        if data and data["period"].startswith(quarter):
            return {
                "period": data["period"],
                "underlying": underlying,
                "items": [{**item, "weight": item["weight"] * allocation if item["weight"] is not None else None}
                          for item in data["items"]],
            }
        return None
    return stock_holdings(code)


def stock_holdings(code):
    frame = ak.fund_portfolio_hold_em(symbol=code, date="")
    if frame.empty:
        return None
    periods = frame["季度"].dropna().astype(str).unique()
    dated = [(re.search(r"(\d{4})年\s*([1-4])季度", label), label) for label in periods]
    valid = [(match.groups(), label) for match, label in dated if match]
    if not valid:
        return None
    period = max(valid)[1]
    rows = frame[frame["季度"].astype(str) == period].head(10)
    items = []
    for _, row in rows.iterrows():
        raw = str(row["股票代码"]).strip()
        weight = number(str(row["占净值比例"]).rstrip("%"))
        items.append({"code": raw, "symbol": normalize_symbol(raw), "name": str(row["股票名称"]), "weight": weight})
    return {"period": period, "items": items}


def contribution(item, stock, fx, base_date, target):
    if stock.get("currency") != "USD" or stock["stale"] or fx["stale"] or item["weight"] is None:
        return None
    base_stock = stock["closes"].get(base_date)
    base_fx = fx.get("closes", {}).get(base_date)
    if not target or base_date >= target or not base_stock or not base_fx:
        return None
    stock_target = stock["price"] if stock.get("date") == target else stock["closes"].get(target)
    fx_target = fx["price"] if fx.get("date") == target else fx.get("closes", {}).get(target)
    if not stock_target or not fx_target:
        return None
    return item["weight"] * (stock_target / base_stock * fx_target / base_fx - 1)


def refresh():
    if not REFRESH.acquire(blocking=False):
        return
    try:
        with connect() as db:
            codes = [row["code"] for row in db.execute("SELECT code FROM watchlist ORDER BY position")]
        with ThreadPoolExecutor(max_workers=6) as pool:
            names_job = pool.submit(cached, "catalog", 86400, catalog)
            nav_jobs = {code: pool.submit(cached, f"nav:{code}", 600, lambda c=code: fund_nav(c)) for code in codes}
            hold_jobs = {code: pool.submit(cached, f"hold-v3:{code}", 86400, lambda c=code: holdings(c)) for code in codes}
            symbols = {symbol for group in MARKET.values() for symbol, _ in group}
            quote_jobs = {symbol: pool.submit(quote, symbol) for symbol in sorted(symbols)}
            minute_jobs = {symbol: pool.submit(cached, f"intraday:{symbol}", 60, lambda s=symbol: intraday(s))
                           for symbol, _ in MARKET["indices"]}
            names, _ = names_job.result()
            disclosed = {code: job.result() for code, job in hold_jobs.items()}
            for data, _ in disclosed.values():
                for item in (data or {}).get("items", []):
                    symbol = item["symbol"]
                    if symbol and symbol not in quote_jobs:
                        quote_jobs[symbol] = pool.submit(quote, symbol)
            quotes = {symbol: job.result() for symbol, job in quote_jobs.items()}
            for symbol, job in minute_jobs.items():
                series, stale = job.result()
                quotes[symbol]["intraday"] = {**series, "stale": stale} if series else None
            funds = {}
            target = quotes["^GSPC"].get("date")
            for code in codes:
                nav, nav_stale = nav_jobs[code].result()
                data, hold_stale = disclosed[code]
                positions = []
                for item in (data or {}).get("items", []):
                    stock = quotes.get(item["symbol"])
                    impact = (contribution(item, stock, quotes["CNY=X"], nav["date"], target)
                              if stock and nav and not nav_stale and not hold_stale else None)
                    positions.append({**item, "quote": public_quote(stock), "contribution": impact})
                matched = [p for p in positions if p["contribution"] is not None]
                change = sum(p["contribution"] for p in matched) if matched else None
                value = nav["nav"] * (1 + change / 100) if nav and nav["nav"] and change is not None else None
                funds[code] = {"code": code, "name": (names or {}).get(code) or code, "nav": nav,
                               "navStale": nav_stale, "holdingsStale": hold_stale, "period": (data or {}).get("period"),
                               "underlying": (data or {}).get("underlying"), "positions": positions, "estimate": value, "change": change,
                               "coverage": sum(p["weight"] for p in matched),
                               "estimateDate": target if value is not None else None}
            payload = {"market": {key: [dict(public_quote(quotes[symbol]), name=name)
                                        for symbol, name in group] for key, group in MARKET.items()},
                       "funds": funds, "updated": int(time.time())}
            with connect() as db:
                db.execute("INSERT OR REPLACE INTO cache VALUES ('dashboard', ?, ?)", (json.dumps(payload), time.time()))
    finally:
        REFRESH.release()


def public_quote(quote_data):
    return {key: value for key, value in quote_data.items() if key != "closes"} if quote_data else None
