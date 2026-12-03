import asyncio
import json
import logging
from contextlib import asynccontextmanager
from threading import Event, Thread

from fastapi import FastAPI, HTTPException, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from market import ROOT, MARKET, connect, initialize, refresh


@asynccontextmanager
async def lifespan(app):
    initialize()
    stop, wake = Event(), Event()
    app.state.wake = wake

    def collect():
        while not stop.is_set():
            wake.clear()
            try:
                refresh()
            except Exception:
                logging.getLogger(__name__).exception("Dashboard refresh failed")
            wake.wait(60)

    worker = Thread(target=collect, daemon=True)
    worker.start()
    yield
    stop.set()
    wake.set()
    await asyncio.to_thread(worker.join, 3)


app = FastAPI(title="QDII Pulse", lifespan=lifespan)


class FundCode(BaseModel):
    code: str = Field(pattern=r"^[0-9]{6}$")


class Move(FundCode):
    direction: int | None = Field(default=None, ge=-1, le=1)
    destination: str | None = Field(default=None, pattern=r"^[0-9]{6}$")


@app.get("/api/dashboard")
def dashboard(response: Response):
    response.headers["Cache-Control"] = "no-store"
    with connect() as db:
        codes = [row[0] for row in db.execute("SELECT code FROM watchlist ORDER BY position")]
        snapshot = db.execute("SELECT payload FROM cache WHERE key='dashboard'").fetchone()
    data = json.loads(snapshot[0]) if snapshot else {
        "market": {key: [{"name": name, "symbol": symbol} for symbol, name in group]
                   for key, group in MARKET.items()},
        "funds": {}, "updated": None,
    }
    data["funds"] = [data["funds"].get(code, {"code": code, "name": code, "positions": []}) for code in codes]
    return data


@app.post("/api/watchlist", status_code=201)
def add_fund(fund: FundCode):
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT payload FROM cache WHERE key='catalog'").fetchone()
        if row is None:
            raise HTTPException(503, "基金目录暂不可用")
        if fund.code not in json.loads(row[0]):
            raise HTTPException(404, "未找到该基金")
        if db.execute("SELECT count(*) FROM watchlist").fetchone()[0] >= 30:
            raise HTTPException(409, "自选最多 30 只")
        if not db.execute("""
            INSERT OR IGNORE INTO watchlist SELECT ?, COALESCE(MAX(position)+1,0) FROM watchlist
        """, (fund.code,)).rowcount:
            raise HTTPException(409, "该基金已在自选中")
    app.state.wake.set()
    return {"code": fund.code}


@app.delete("/api/watchlist/{code}", status_code=204)
def delete_fund(code: str):
    with connect() as db:
        db.execute("DELETE FROM watchlist WHERE code=?", (code,))
    return Response(status_code=204)


@app.patch("/api/watchlist")
def reorder_fund(move: Move):
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        rows = list(db.execute("SELECT code, position FROM watchlist ORDER BY position"))
        codes = [row["code"] for row in rows]
        if move.code not in codes:
            raise HTTPException(404, "未找到该自选基金")
        index = codes.index(move.code)
        if move.destination is not None:
            if move.destination not in codes:
                raise HTTPException(404, "未找到该自选基金")
            target = codes.index(move.destination)
        elif move.direction is not None:
            target = index + move.direction
        else:
            raise HTTPException(422, "缺少排序位置")
        if 0 <= target < len(rows) and target != index:
            codes.pop(index)
            codes.insert(target, move.code)
            db.executemany("UPDATE watchlist SET position=? WHERE code=?",
                           ((position, code) for position, code in enumerate(codes)))
    return {"code": move.code}


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="app")
