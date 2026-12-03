<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { showToast } from 'vant'
import catalog from '../catalog.json'
import QuoteLine from './QuoteLine.vue'
import TigerIcon from './TigerIcon.vue'
import { isPhone, mutatePhone, phoneSnapshot, refreshPhone } from './phone'
import { useFundGestures } from './fundGestures'

const tab = ref('market')
const dashboard = ref(null)
const error = ref('')
const code = ref('')
const busy = ref(false)
const refreshing = ref(false)
const entering = ref(true)
let entranceTimer
const install = ref(null)
let timer
let requestId = 0
const fundSort = ref(0)
const fundSortLabels = ['涨幅排序', '涨幅从高到低', '涨幅从低到高']
const fundReturn = fund => Number.isFinite(fund.change) ? fund.change : fund.nav?.change
const visibleFunds = computed(() => {
  const funds = dashboard.value?.funds || []
  if (fundSort.value === 0) return funds
  return [...funds].sort((left, right) => {
    const leftValue = fundReturn(left)
    const rightValue = fundReturn(right)
    const leftKnown = Number.isFinite(leftValue)
    const rightKnown = Number.isFinite(rightValue)
    if (!leftKnown || !rightKnown) return Number(rightKnown) - Number(leftKnown)
    return fundSort.value === 1 ? rightValue - leftValue : leftValue - rightValue
  })
})
const tabs = [
  ['market', '行情'], ['sectors', '板块'],
  ['funds', '自选'], ['macro', '宏观'],
]
const price = (v, digits = 2) => Number.isFinite(v)
  ? v.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—'
const percent = v => Number.isFinite(v) ? (v > 0 ? '+' : '') + price(v) + '%' : '—'
const tone = v => v > 0 ? 'up' : v < 0 ? 'down' : ''
const sectorIcons = {
  XLC: '📡', XLY: '🛍️', XLP: '🛒', XLE: '⚡', XLF: '🏦', XLV: '🩺',
  XLI: '🏭', XLB: '⛏️', XLRE: '🏢', XLK: '💻', XLU: '🔌',
  SMH: '🧩', CHAT: '✨', CIBR: '🛡️', BOTZ: '🤖', MU: '💾', SNDK: '💽',
  STX: '🗄️', WDC: '💿', XSW: '🧑‍💻', SKYY: '☁️', XTL: '📶', XTH: '🔧',
  XBI: '🧬', XPH: '💊', KRE: '💵', KIE: '☂️', XRT: '🏬', XHB: '🏠',
  XOP: '🛢️', XME: '🪨', XAR: '🛫', XTN: '🚚',
}
function tileColor(change) {
  const strength = Number.isFinite(change) ? Math.min(Math.abs(change) / 3, 1) : 0
  return { '--heat': (0.11 + strength * 0.28).toFixed(3), '--edge': (0.24 + strength * 0.32).toFixed(3) }
}
const fundNames = {
  '016280': '广发全球医疗 C', '016470': '广发纳指生科 C', '017894': '汇添富纳指生科 A',
  '021842': '国富全球科技 C', '006373': '国富全球科技 A', '017437': '华宝纳指精选 C',
  '001092': '广发纳指生科 A', '080006': '长盛环球精选 A', '018851': '博时油气 A',
  '096001': '大成标普等权 A', '019172': '摩根纳指 100 A', '017641': '摩根标普 500 A',
}
const stockNames = {
  NVDA: '英伟达', MSFT: '微软', AAPL: '苹果', AMZN: '亚马逊', META: 'Meta',
  GOOGL: '谷歌', GOOG: '谷歌', AVGO: '博通', TSLA: '特斯拉', NFLX: '奈飞',
  AMD: 'AMD', GILD: '吉利德', VRTX: '福泰', AMGN: '安进',
}
const stockName = position => stockNames[position.symbol] ||
  (/^[\p{Script=Han}·]{2,6}$/u.test(position.name) ? position.name : '')
const updateClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})
function stamp(epoch) {
  const parts = Object.fromEntries(updateClock.formatToParts(epoch * 1000).map(({ type, value }) => [type, value]))
  return parts.month + '-' + parts.day + ' ' + parts.hour + ':' + parts.minute + ':' + parts.second
}
function marketRows(group) {
  const quotes = new Map((dashboard.value?.market[group] || []).map(row => [row.symbol, row]))
  return catalog.market[group].map(([symbol, name]) => quotes.get(symbol) || { symbol, name })
}

const sectorRows = computed(() => [...marketRows('sectors'), ...marketRows('tech')])
const marketGroups = computed(() => {
  if (tab.value === 'market') return [
    { title: '美股大盘', rows: marketRows('indices'), status: intradayStatus(dashboard.value?.market.indices[0]) },
    { title: '全球与风格', rows: marketRows('breadth') },
  ]
  if (tab.value === 'macro') {
    const rows = new Map(marketRows('macro').map(row => [row.symbol, row]))
    return [
      ['利率与风险', ['^TNX', '^VIX', 'TLT', 'LQD', 'HYG']],
      ['外汇', ['DX-Y.NYB', 'CNY=X', 'EURUSD=X', 'JPY=X', 'GBPUSD=X']],
      ['商品期货', ['GC=F', 'SI=F', 'HG=F', 'CL=F', 'BZ=F', 'NG=F']],
    ].map(([title, symbols]) => ({ title, rows: symbols.map(symbol => rows.get(symbol)) }))
  }
  return []
})
const intradayStatus = row => {
  const periods = Object.entries(row?.intraday?.sessions || {})
  if (!periods.length || row.intraday.stale) return ''
  const now = Date.now() / 1000
  const phase = periods.find(([, [start, end]]) => start <= now && now < end)?.[0]
  return { pre: '盘前', regular: '交易中', post: '盘后' }[phase] || '休市'
}
const weightScale = positions => Math.max(0, ...positions.map(position => position.weight || 0))

async function load(force = false) {
  const id = ++requestId
  try {
    if (isPhone) {
      const publish = () => {
        dashboard.value = phoneSnapshot()
        if (dashboard.value.unavailable) error.value = '行情服务连接失败'
        else if (error.value === '行情服务连接失败') error.value = ''
      }
      publish()
      await refreshPhone(publish, force)
      return !dashboard.value?.unavailable
    }
    const res = await fetch('/api/dashboard', { signal: AbortSignal.timeout(10000) })
    if (!res.ok) throw Error()
    const data = await res.json()
    if (id === requestId) {
      dashboard.value = data
      if (error.value === '行情服务连接失败') error.value = ''
    }
  } catch {
    if (id === requestId) error.value = '行情服务连接失败'
    return false
  }
  return true
}

async function refreshManually() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    showToast(await load(true) ? '刷新完成' : '刷新失败')
  } finally {
    refreshing.value = false
  }
}

async function mutate(method, body, suffix = '') {
  busy.value = true
  error.value = ''
  try {
    if (isPhone) {
      await mutatePhone(method, body, suffix)
      if (method === 'POST') code.value = ''
      void load()
      return
    }
    const res = await fetch('/api/watchlist' + suffix, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) {
      const detail = (await res.json()).detail
      throw Error(typeof detail === 'string' ? detail : '请输入 6 位基金代码')
    }
    if (method === 'POST') code.value = ''
    await load()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}

const { revealed, swiping, dragged, target, dragOffset, start, track, end, offset, guardClick } =
  useFundGestures((code, destination) => mutate('PATCH', { code, destination }))

function cycleFundSort() {
  revealed.value = null
  fundSort.value = (fundSort.value + 1) % fundSortLabels.length
}

function deleteFund(code) {
  revealed.value = null
  return mutate('DELETE', null, '/' + code)
}

function keyboardFund(event, code, index) {
  if (busy.value) return
  if (event.key === 'Delete' || event.key === 'Escape' && revealed.value === code) {
    event.preventDefault()
    revealed.value = event.key === 'Delete' ? code : null
  }
  if (fundSort.value === 0 && event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault()
    const destination = dashboard.value.funds[index + (event.key === 'ArrowUp' ? -1 : 1)]?.code
    if (destination) void mutate('PATCH', { code, destination })
  }
}

function offerInstall(event) {
  event.preventDefault()
  install.value = event
}

async function installApp() {
  const prompt = install.value
  install.value = null
  await prompt.prompt()
}

onMounted(() => {
  entranceTimer = setTimeout(() => { entering.value = false }, 450)
  window.addEventListener('beforeinstallprompt', offerInstall)
  load()
  timer = setInterval(() => { if (!refreshing.value) void load() }, 60000)
})
onUnmounted(() => {
  clearTimeout(entranceTimer)
  clearInterval(timer)
  window.removeEventListener('beforeinstallprompt', offerInstall)
})
</script>

<template>
  <van-config-provider theme="dark">
    <main class="shell" :class="{ 'theme-entering': entering }">
      <header>
        <h1>QDII <strong>Pulse</strong></h1>
        <div class="actions">
          <time v-if="dashboard?.updated" class="updated-time" :datetime="new Date(dashboard.updated * 1000).toISOString()"
            aria-label="更新时间">{{ stamp(dashboard.updated) }}</time>
          <van-button v-if="install" size="small" @click="installApp">安装</van-button>
          <van-button size="small" aria-label="刷新" :aria-busy="refreshing" :loading="refreshing" @click="refreshManually"><TigerIcon kind="refresh" /></van-button>
        </div>
      </header>
      <p v-if="error" role="alert" class="down">{{ error }}</p>

      <section v-if="tab === 'sectors'" class="sector-grid" aria-label="板块行情">
        <article v-for="row in sectorRows" :key="row.symbol"
          class="sector-tile" :class="tone(row.change)" :style="tileColor(row.change)">
          <div class="sector-tile-top">
            <span class="sector-icon" aria-hidden="true"><TigerIcon /><span>{{ sectorIcons[row.symbol] }}</span></span>
            <span class="sector-symbol">{{ row.symbol }}</span>
          </div>
          <h3>{{ row.name }}</h3>
          <strong class="sector-change">{{ percent(row.change) }}</strong>
          <div class="sector-tile-bottom">
            <span class="sector-price">{{ price(row.price) }}</span>
            <span v-if="row.stale" class="sector-date" :title="row.date">缓存</span>
            <time v-else-if="row.date" class="sector-date" :datetime="row.date" :title="row.date + ' · 可能延迟'">{{ row.date.slice(5) }}</time>
          </div>
        </article>
      </section>

      <section v-for="group in marketGroups" :key="group.title" class="quote-section">
        <div class="quote-heading">
          <h2>{{ group.title }}</h2>
          <small v-if="group.status" class="session-label" :class="{ 'up': group.status === '交易中' }">{{ group.status }}</small>
        </div>
        <div class="panel">
          <QuoteLine v-for="row in group.rows" :key="row.symbol" :row="row" />
        </div>
      </section>

      <section v-if="tab === 'funds'" class="watchlist">
        <div class="watchlist-heading">
          <h2>自选基金</h2>
          <van-button size="small" class="fund-sort" :class="{ 'sort-active': fundSort !== 0 }"
            :aria-label="fundSortLabels[fundSort]" @click="cycleFundSort">
            涨幅 <TigerIcon v-if="fundSort === 0" kind="sort" /><span v-else aria-hidden="true">{{ fundSort === 1 ? '↓' : '↑' }}</span>
          </van-button>
        </div>
        <form class="actions" @submit.prevent="mutate('POST', {code})">
          <van-field v-model.trim="code" name="code" inputmode="numeric" maxlength="6" placeholder="6 位基金代码" aria-label="基金代码" />
          <van-button native-type="submit" class="fund-add" :disabled="busy || !/^\d{6}$/.test(code)">
            <span class="fund-add-label"><TigerIcon kind="add" />添加</span>
          </van-button>
        </form>
        <p v-if="dashboard && !dashboard.funds.length">暂无自选基金</p>
        <div v-for="(fund, index) in visibleFunds" :key="fund.code" :data-fund-card="fund.code"
          class="fund-swipe" :class="{ 'fund-dragged': dragged === fund.code, 'fund-target': target === fund.code && dragged !== fund.code }"
          @touchstart="start($event, fund.code, busy, fundSort === 0)" @touchmove="track" @touchend="end($event)"
          @touchcancel="end($event, true)" @contextmenu.prevent>
          <button v-if="revealed === fund.code || offset(fund.code) < 0" class="fund-delete" type="button"
            :disabled="busy || revealed !== fund.code" @click="deleteFund(fund.code)">删除</button>
          <details class="panel fund" :class="{ 'fund-swiping': swiping?.code === fund.code }"
            :style="{ transform: dragged === fund.code ? 'translateY(' + dragOffset + 'px)' : 'translateX(' + offset(fund.code) + 'px)' }">
          <summary @click="guardClick" @keydown="keyboardFund($event, fund.code, index)">
            <span>
              <b :title="fund.name">{{ fundNames[fund.code] || fund.name }}</b>
              <small>{{ fund.code }}<template v-if="fund.nav?.date"> · <time :datetime="fund.nav.date" aria-label="净值日期">{{ fund.nav.date }}</time></template></small>
            </span>
            <div class="fund-values">
              <div><small>官方净值{{ fund.navStale && fund.nav ? ' · 缓存' : '' }}</small>
                <b>{{ price(fund.nav?.nav, 4) }}</b>
                <small class="quote-change" :class="tone(fund.nav?.change)">{{ percent(fund.nav?.change) }}</small>
              </div>
              <div><small>预测<template v-if="fund.estimateDate"> · {{ fund.estimateDate.slice(5) }}</template></small>
                <b>{{ price(fund.estimate, 4) }}</b>
                <small class="quote-change" :class="tone(fund.change)">{{ percent(fund.change) }}</small>
              </div>
            </div>
          </summary>
          <div class="fund-body">
            <div v-if="fund.estimateDate" class="fund-meta">持仓覆盖 {{ price(fund.coverage) }}%</div>
            <div v-if="fund.positions.length" class="holdings-grid holdings-head">
              <span>持仓{{ fund.underlying ? ' · ' + fund.underlying : '' }}</span>
              <span>权重</span><span>涨跌</span><span>贡献</span>
            </div>
            <small v-if="fund.period">{{ fund.period.replace('股票投资明细', '') }}{{ fund.holdingsStale ? ' · 缓存' : '' }}</small>
            <div v-for="position in fund.positions" :key="position.code" class="holdings-grid holdings-row">
              <div><b>{{ position.code }}</b><small v-if="stockName(position)">{{ stockName(position) }}</small></div>
              <div class="holding-weight">
                <span>{{ price(position.weight) }}<template v-if="position.weight != null">%</template></span>
                <span v-if="position.weight != null" class="weight-track" aria-hidden="true">
                  <span :style="{ width: (position.weight / (weightScale(fund.positions) || 1)) * 100 + '%' }"></span>
                </span>
              </div>
              <b :class="tone(position.quote?.change)">{{ percent(position.quote?.change) }}</b>
              <span :class="tone(position.contribution)">{{ percent(position.contribution) }}</span>
            </div>
          </div>
          </details>
        </div>
      </section>
    </main>
    <van-tabbar v-model="tab" safe-area-inset-bottom>
      <van-tabbar-item v-for="[name, label] in tabs" :key="name" :name="name"><template #icon><TigerIcon :kind="name" /></template>{{ label }}</van-tabbar-item>
    </van-tabbar>
  </van-config-provider>
</template>
