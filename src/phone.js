import catalog from '../catalog.json'

const native = window.QDIIPulseNative
export const isPhone = Boolean(native)
const { market, defaultFunds, feeders } = catalog
const marketSymbols = [...new Set(Object.values(market).flatMap(rows => rows.map(([symbol]) => symbol)))]

function read(key, fallback) {
  const value = native.get(key)
  return value == null ? fallback : JSON.parse(value)
}

function write(key, value) {
  native.put(key, JSON.stringify(value))
}

function codes() {
  return read('watchlist', defaultFunds)
}

const jobs = []
let active = 0

function nextJob() {
  while (active < 8 && jobs.length) {
    const { run, resolve, reject } = jobs.shift()
    active++
    run().then(resolve, reject).finally(() => {
      active--
      nextJob()
    })
  }
}

function fetchFeed(path) {
  return new Promise((resolve, reject) => {
    const run = async () => {
      const response = await fetch('/feed/' + path, { cache: 'no-store' })
      if (!response.ok) throw Error('行情服务连接失败')
      return response.text()
    }
    jobs.push({ run, resolve, reject })
    nextJob()
  })
}

async function cached(key, ttl, fetchValue) {
  const saved = read('cache:' + key, null)
  if (saved && Date.now() - saved.fetched < ttl) return [saved.value, false]
  try {
    const value = await fetchValue()
    if (value == null) return [saved?.value ?? null, true]
    write('cache:' + key, { value, fetched: Date.now() })
    return [value, false]
  } catch {
    return [saved?.value ?? null, true]
  }
}

function number(value) {
  if (value == null || String(value).trim() === '') return null
  const result = Number(String(value).trim().replace(/[% ,]/g, ''))
  return Number.isFinite(result) ? result : null
}

async function chart(symbol, interval) {
  const data = JSON.parse(await fetchFeed('quote/' + encodeURIComponent(symbol) + '?interval=' + interval))
  const result = data.chart?.result?.[0]
  if (!result?.timestamp?.length) return null
  const values = result.indicators.quote[0].close
  const points = result.timestamp.flatMap((time, index) =>
    Number.isFinite(values[index]) ? [[time, values[index]]] : [])
  return points.length ? { points, meta: result.meta } : null
}

function dateAt(epoch, timezone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
  })
  const parts = Object.fromEntries(formatter.formatToParts(epoch * 1000).map(({ type, value }) => [type, value]))
  return [parts.year, parts.month, parts.day].join('-')
}

const qqIndices = { '^GSPC': '.INX', '^IXIC': '.IXIC', '^NDX': 'NDX', '^DJI': '.DJI' }
const sinaIndices = { '^GSPC': 'inx', '^IXIC': 'ixic', '^NDX': 'ndx', '^DJI': 'dji' }
const sinaMacro = {
  'GC=F': 'hf_GC', 'CL=F': 'hf_CL', 'DX-Y.NYB': 'DINIW', 'SI=F': 'hf_SI',
  'HG=F': 'hf_HG', 'NG=F': 'hf_NG', 'BZ=F': 'hf_OIL',
}
const forexTickers = {
  'CNY=X': 'USDCNY', 'EURUSD=X': 'EURUSD', 'JPY=X': 'USDJPY', 'GBPUSD=X': 'GBPUSD',
}

async function quoted(path, separator) {
  const response = await fetchFeed(path)
  return response.match(/"([^"]+)"/)?.[1].split(separator) || []
}

async function sinaBars(path) {
  const response = await fetchFeed(path)
  const start = response.indexOf('([')
  const end = response.lastIndexOf('])')
  return start >= 0 && end >= start ? JSON.parse(response.slice(start + 1, end + 1)) : []
}

async function publishedClose(symbol) {
  const rates = symbol === '^TNX'
  const raw = await fetchFeed(rates ? 'rates' : 'cboe/' + symbol.slice(1))
  const rows = raw.trim().split(/\r?\n/).slice(-20).flatMap(line => {
    const [rawDate, ...columns] = line.split(',')
    const price = number(columns.at(-1))
    const date = /^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)
      ? rawDate.slice(-4) + '-' + rawDate.slice(0, 2) + '-' + rawDate.slice(3, 5) : rawDate
    return price != null && /^\d{4}-\d{2}-\d{2}$/.test(date) ? [{ date, price }] : []
  })
  if (rows.length < 2) return null
  const last = rows.at(-1)
  return {
    ...last, change: (last.price / rows.at(-2).price - 1) * 100, source: rates ? 'FRED · 日值' : 'Cboe · 收盘',
  }
}

async function sinaEquity(symbol, ticker) {
  const quote = await quoted('sina/gb_' + (sinaIndices[symbol] || ticker.toLowerCase()), ',')
  const price = number(quote[1])
  const timestamp = Date.parse(quote[3]?.replace(' ', 'T') + '+08:00')
  if (!price || !Number.isFinite(timestamp)) return null
  return { price, date: dateAt(timestamp / 1000, 'America/New_York'), change: number(quote[2]),
    currency: 'USD', source: '新浪财经' }
}

async function domesticDaily(symbol, needsHistory) {
  const mainland = symbol.match(/^(\d{6})\.(SS|SZ)$/)
  if (mainland) {
    const [, code, exchange] = mainland
    const ticker = (exchange === 'SS' ? 'sh' : 'sz') + code
    const fields = await quoted('qq/' + ticker, '~')
    const date = fields[30]?.match(/^(\d{4})(\d{2})(\d{2})\d{6}$/)
    const price = number(fields[3])
    const change = number(fields[32])
    if (fields[2] !== code || !(price > 0) || change == null || !date) return null
    return { price, change, date: date.slice(1).join('-'), currency: 'CNY', source: '腾讯行情' }
  }
  if (forexTickers[symbol]) {
    const [quote, raw] = await Promise.all([
      quoted('qq/wh' + forexTickers[symbol], '~'),
      symbol === 'CNY=X' ? fetchFeed('fx-history').catch(() => '{}') : '{}',
    ])
    const price = number(quote[3])
    const change = number(quote[13])
    const date = quote[21] || quote[5]?.replace(/^(\d{4})(\d{2})(\d{2}).*$/, '$1-$2-$3')
    if (!price || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
    const bars = JSON.parse(raw).data?.whUSDCNY?.day || []
    return { price, change, date, closes: Object.fromEntries(bars.map(row => [row[0], number(row[2])])), source: '腾讯行情' }
  }
  if (sinaMacro[symbol]) {
    const quote = await quoted('sina/' + sinaMacro[symbol], ',')
    const dollar = symbol === 'DX-Y.NYB'
    const price = number(quote[dollar ? 1 : 0])
    const previous = number(quote[dollar ? 5 : 7])
    const scale = symbol === 'HG=F' ? 100 : 1
    const date = quote[dollar ? 11 : 12]
    return price && date ? { price: price / scale, date, change: previous ? (price / previous - 1) * 100 : null, source: '新浪财经' } : null
  }
  const ticker = qqIndices[symbol] || (/^[A-Z0-9.-]+$/.test(symbol) ? symbol.replace('-', '.') : null)
  if (!ticker) return null
  const history = needsHistory ? sinaBars('sina-history/' + ticker.toLowerCase()).catch(() => []) : []
  const quote = await quoted('qq/us' + ticker, '~').catch(() => [])
  const price = number(quote[3])
  const date = quote[30]?.slice(0, 10)
  const fromTencent = price && date && quote[35] === 'USD'
  const latest = fromTencent ? { price, date, change: number(quote[32]), currency: 'USD', source: '腾讯行情' }
    : await sinaEquity(symbol, ticker)
  if (!latest) return null
  const bars = await history
  const closes = Object.fromEntries(bars.slice(-30).map(row => [row.d, number(row.c)]))
  return { ...latest, closes }
}

function easternEpoch(text) {
  const naive = Date.parse(text.replace(' ', 'T') + 'Z')
  if (!Number.isFinite(naive)) return NaN
  const formatter = new Intl.DateTimeFormat('en', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' })
  const offset = formatter.formatToParts(naive).find(part => part.type === 'timeZoneName')?.value.match(/[+-]\d+/)?.[0]
  return (naive - (Number(offset) || 0) * 3600000) / 1000
}

async function domesticMinute(symbol) {
  const ticker = sinaIndices[symbol]
  if (!ticker) return null
  const bars = await sinaBars('sina-minute/.' + ticker)
  const date = bars.at(-1)?.d.slice(0, 10)
  if (!date) return null
  const points = bars.filter(row => row.d.startsWith(date)).map(row => [easternEpoch(row.d), number(row.c)])
    .filter(([time, value]) => Number.isFinite(time) && value != null)
  return { points, sessions: {} }
}

async function daily(symbol, needsHistory) {
  const alternate = await domesticDaily(symbol, needsHistory).catch(() => null)
  if (alternate) return alternate
  const data = await chart(symbol, '1d').catch(() => null)
  if (!data || data.points.length < 2) {
    return ['^VIX', '^TNX'].includes(symbol) ? publishedClose(symbol) : null
  }
  const [time, price] = data.points.at(-1)
  const previous = data.points.at(-2)[1]
  const date = t => dateAt(t, data.meta.exchangeTimezoneName)
  return {
    price, date: date(time), currency: data.meta.currency, source: 'Yahoo Finance',
    change: previous ? (price / previous - 1) * 100 : null,
    closes: Object.fromEntries(data.points.map(([time, value]) => [date(time), value])),
  }
}

async function minute(symbol) {
  const alternate = await domesticMinute(symbol).catch(() => null)
  if (alternate?.points.length > 1) return alternate
  const data = await chart(symbol, '5m')
  if (!data) return null
  const sessions = Object.fromEntries(Object.entries(data.meta.currentTradingPeriod || {}).map(
    ([key, { start, end }]) => [key, [start, end]],
  ))
  return { points: data.points, sessions }
}

async function nav(code) {
  const data = JSON.parse(await fetchFeed('nav/' + code))
  const record = data.Data?.LSJZList?.[0]
  return record ? { date: record.FSRQ, nav: number(record.DWJZ), change: number(record.JZZZL) } : null
}

function normalizeStock(raw) {
  const code = raw.toUpperCase().replace(/\.US$/, '')
  return /^[A-Z]{1,6}(?:[.-][A-Z])?$/.test(code) ? code.replace('.', '-') : null
}

async function holdings(code) {
  const [target, quarter, allocation] = feeders[code] || [code, null, 1]
  const body = await fetchFeed('holdings/' + target).catch(() => fetchFeed('holdings/' + target))
  const content = body.match(/\bcontent\s*:\s*("(?:\\.|[^"\\])*")/s)?.[1]
  if (!content) return null
  const doc = new DOMParser().parseFromString(JSON.parse(content), 'text/html')
  const reports = [...doc.querySelectorAll('.boxitem')].flatMap(box => {
    const headings = box.querySelector('h4 .left')?.textContent || ''
    const period = headings.match(/\d{4}年\s*[1-4]季度/)?.[0]
    const table = box.querySelector('table')
    return period && table ? [{ period, table }] : []
  })
  reports.sort((a, b) => b.period.localeCompare(a.period))
  const report = reports[0]
  if (!report || (quarter && report.period !== quarter)) return null
  const headers = [...report.table.querySelectorAll('th')].map(cell => cell.textContent.trim())
  const columns = ['股票代码', '股票名称', '占净值比例'].map(name => headers.indexOf(name))
  if (columns.includes(-1)) return null
  const items = [...report.table.querySelectorAll('tbody tr')].slice(0, 10).flatMap(row => {
    const [raw, name, ratio] = columns.map(index => row.cells[index]?.textContent?.trim())
    const weight = number(ratio)
    return raw ? [{ code: raw, name, symbol: normalizeStock(raw), weight: weight == null ? null : weight * allocation }] : []
  })
  return { period: report.period, underlying: quarter ? target : null, items }
}

async function names() {
  const text = await fetchFeed('catalog')
  const rows = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1))
  return Object.fromEntries(rows.map(([code, , name]) => [code, name]))
}

function compactQuote(quote) {
  if (!quote) return null
  const { closes, ...publicFields } = quote
  return publicFields
}

function contribution(item, quote, fx, date, target) {
  if (!date || !target || date >= target || quote?.currency !== 'USD' || quote.stale || fx?.stale || item.weight == null) return null
  const stockBase = quote.closes?.[date]
  const fxBase = fx.closes?.[date]
  const stockTarget = quote.date === target ? quote.price : quote.closes?.[target]
  const fxTarget = fx.date === target ? fx.price : fx.closes?.[target]
  if (!stockBase || !fxBase || !stockTarget || !fxTarget) return null
  return item.weight * (stockTarget / stockBase * fxTarget / fxBase - 1)
}

function estimate(code, name, [navData, navStale], [holdingData, holdingsStale], quotes) {
  const fx = quotes['CNY=X']
  const target = quotes['^GSPC']?.date
  const positions = (holdingData?.items || []).map(item => {
    const quote = quotes[item.symbol]
    const impact = !navStale && !holdingsStale ? contribution(item, quote, fx, navData?.date, target) : null
    return { ...item, quote: compactQuote(quote), contribution: impact }
  })
  const matched = positions.filter(position => position.contribution != null)
  const change = matched.length ? matched.reduce((sum, row) => sum + row.contribution, 0) : null
  const value = navData?.nav && change != null ? navData.nav * (1 + change / 100) : null
  return {
    code, name: name || code, nav: navData, navStale, holdingsStale, positions,
    period: holdingData?.period, underlying: holdingData?.underlying, estimate: value, change,
    coverage: matched.reduce((sum, row) => sum + row.weight, 0), estimateDate: value != null ? target : null,
  }
}

function formatMarket(quotes) {
  return Object.fromEntries(Object.entries(market).map(([key, rows]) => [
    key, rows.map(([symbol, name]) => ({ symbol, name, ...compactQuote(quotes[symbol]) })),
  ]))
}

export function phoneSnapshot() {
  const saved = read('dashboard', null)
  const current = codes()
  return {
    market: saved?.market || formatMarket({}), updated: saved?.updated || null,
    unavailable: saved?.unavailable ?? false,
    funds: current.map(code => saved?.funds?.[code] || { code, name: code, positions: [] }),
  }
}

let refreshing

export function refreshPhone(publish, force) {
  if (refreshing) return refreshing
  refreshing = collect(publish, force).finally(() => { refreshing = null })
  return refreshing
}

async function collect(publish, force) {
  const quoteTtl = force ? 0 : 60000
  const current = codes()
  const quotes = {}
  const quoteJobs = new Map()
  function queueQuote(symbol) {
    if (!quoteJobs.has(symbol)) quoteJobs.set(symbol, (async () => {
      const [value, stale] = await cached('quote-v2:' + symbol, quoteTtl, () => daily(symbol, !marketSymbols.includes(symbol)))
      quotes[symbol] = { ...value, symbol, stale }
    })())
    return quoteJobs.get(symbol)
  }

  const marketJob = Promise.all(marketSymbols.map(queueQuote))
  const intradayJobs = market.indices.map(async ([symbol]) => {
    const [value, stale] = await cached('minute-v2:' + symbol, quoteTtl, () => minute(symbol))
    await queueQuote(symbol)
    quotes[symbol].intraday = value ? { ...value, stale } : null
  })
  const lookup = cached('catalog', 86400000, names)
  const fundJobs = current.map(async code => {
    const navJob = cached('nav:' + code, 600000, () => nav(code))
    const disclosed = await cached('hold:' + code, 86400000, () => holdings(code))
    await Promise.all((disclosed[0]?.items || []).flatMap(item => item.symbol ? [queueQuote(item.symbol)] : []))
    const [[fundNames], navData] = await Promise.all([lookup, navJob, queueQuote('CNY=X'), queueQuote('^GSPC')])
    return [code, estimate(code, fundNames?.[code], navData, disclosed, quotes)]
  })
  await marketJob
  const previous = read('dashboard', null)
  const quotesAvailable = marketSymbols.some(symbol => !quotes[symbol]?.stale && quotes[symbol]?.price != null)
  const updated = quotesAvailable ? Math.round(Date.now() / 1000) : previous?.updated
  write('dashboard', {
    market: formatMarket(quotes), funds: previous?.funds || {}, updated, unavailable: !quotesAvailable,
  })
  publish()
  const [, funds] = await Promise.all([
    Promise.all(intradayJobs),
    Promise.all(fundJobs),
  ])
  const data = {
    market: formatMarket(quotes), funds: Object.fromEntries(funds), updated, unavailable: !quotesAvailable,
  }
  write('dashboard', data)
  native.report(marketSymbols.filter(symbol => Number.isFinite(quotes[symbol]?.price) && !quotes[symbol].stale).length,
    funds.filter(([, fund]) => fund.nav != null && !fund.navStale).length,
    funds.filter(([, fund]) => fund.positions.length > 0 && !fund.holdingsStale).length,
    funds.filter(([, fund]) => fund.estimate != null).length,
    market.indices.filter(([symbol]) => quotes[symbol]?.intraday?.points.length > 1).length)
  publish()
}

export async function mutatePhone(method, data, suffix) {
  const current = codes()
  const code = data?.code || suffix.slice(1)
  if (!/^\d{6}$/.test(code)) throw Error('请输入 6 位基金代码')
  const index = current.indexOf(code)
  if (method === 'POST') {
    if (index >= 0) throw Error('该基金已在自选中')
    if (current.length >= 30) throw Error('自选最多 30 只')
    const [fundNames] = await cached('catalog', 86400000, names)
    if (!fundNames) throw Error('基金目录暂不可用')
    if (!fundNames[code]) throw Error('未找到该基金')
    write('watchlist', [...current, code])
  } else if (method === 'DELETE') {
    write('watchlist', current.filter(value => value !== code))
  } else if (index >= 0) {
    const target = current.indexOf(data.destination)
    if (target >= 0 && target !== index) {
      current.splice(index, 1)
      current.splice(target, 0, code)
      write('watchlist', current)
    }
  }
}
