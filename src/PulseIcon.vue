<script setup>
defineProps({ kind: { type: String, required: true } })
</script>

<template>
  <svg class="pulse-icon" width="22" height="22" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.7"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g v-if="kind === 'market'">
      <path d="M7.5 9V4m0 16v-4m9-10V3m0 16v-6"/>
      <rect x="5" y="9" width="5" height="7" rx="1.1"/>
      <rect x="14" y="6" width="5" height="7" rx="1.1" fill="currentColor"/>
    </g>
    <g v-else-if="kind === 'sectors'">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/>
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/>
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/>
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>
    </g>
    <path v-else-if="kind === 'funds'"
      d="m12 3.3 2.8 5.6 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.8l6.2-.9Z"/>
    <g v-else-if="kind === 'macro'">
      <circle cx="12" cy="12" r="8.5"/>
      <ellipse cx="12" cy="12" rx="3.7" ry="8.5"/>
      <path d="M3.5 12h17"/>
    </g>
    <g v-else-if="kind === 'refresh'">
      <path d="M20 9a8.3 8.3 0 0 0-14.3-3.1L3.6 8.4m0-4.8v4.8h4.8"/>
      <path d="M4 15a8.3 8.3 0 0 0 14.3 3.1l2.1-2.5m0 4.8v-4.8h-4.8"/>
    </g>
    <path v-else-if="kind === 'sort'" d="M8 19V5m-4 4 4-4 4 4m4-4v14m-4-4 4 4 4-4"/>
    <path v-else-if="kind === 'sort-desc'" d="M12 4v16m-6-6 6 6 6-6"/>
    <path v-else-if="kind === 'sort-asc'" d="M12 20V4m-6 6 6-6 6 6"/>
    <path v-else-if="kind === 'trend-up'" d="m3 17 6-6 4 4 8-9m-6 0h6v6"/>
    <path v-else-if="kind === 'trend-down'" d="m3 7 6 6 4-4 8 9m-6 0h6v-6"/>
    <path v-else-if="kind === 'add'" d="M12 5v14M5 12h14"/>
  </svg>
</template>

<style scoped>
.pulse-icon { display: block; flex: none }
</style>
