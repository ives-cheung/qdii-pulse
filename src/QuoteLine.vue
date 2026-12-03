<script setup>
import { computed } from 'vue'

const { row } = defineProps({ row: { type: Object, required: true } })
const points = computed(() => row.intraday?.points || [])
const chart = computed(() => points.value.length > 1)
const tone = computed(() => row.change > 0 ? 'up' : row.change < 0 ? 'down' : '')
const precision = { 'CNY=X': 4, 'EURUSD=X': 4, 'GBPUSD=X': 4, 'HG=F': 3, 'NG=F': 3 }
const fmt = (value, digits = 2) => Number.isFinite(value)
  ? value.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—'
const change = computed(() => Number.isFinite(row.change)
  ? (row.change > 0 ? '+' : '') + fmt(row.change) + '%' : '—')
const timestamp = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const line = computed(() => {
  if (!chart.value) return ''
  const [start, end] = [points.value[0][0], points.value.at(-1)[0]]
  const values = points.value.map(([, value]) => value)
  const low = Math.min(...values)
  const range = Math.max(...values) - low
  return points.value.map(([time, value]) => [
    (time - start) * 300 / (end - start || 1),
    range ? 42 - (value - low) * 34 / range : 24,
  ].join(',')).join(' ')
})
</script>

<template>
  <div class="quote-line">
    <div class="quote-row">
      <div class="quote-id">
        <b>{{ row.name }}</b>
        <small :title="[row.symbol, row.date, row.source].filter(Boolean).join(' · ')">
          {{ row.symbol }}<template v-if="row.date"> · {{ row.date.slice(5) }}</template><template v-if="row.stale && row.date"> · 缓存</template>
        </small>
      </div>
      <strong class="quote-value">{{ fmt(row.price, precision[row.symbol]) }}{{ row.symbol === '^TNX' && row.price != null ? '%' : '' }}</strong>
      <span class="quote-change" :class="tone">{{ change }}</span>
    </div>
    <div v-if="chart" class="quote-detail">
      <svg role="img" :aria-label="row.name + ' 分时走势'" :class="tone" viewBox="0 0 300 48" preserveAspectRatio="none">
        <polyline :points="line" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="quote-chart-times">
        <span>{{ timestamp.format(points[0][0] * 1000) }}</span>
        <span>{{ timestamp.format(points.at(-1)[0] * 1000) }}<template v-if="row.intraday.stale"> · 缓存</template></span>
      </div>
    </div>
  </div>
</template>
