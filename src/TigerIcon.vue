<script setup>
defineProps({ kind: { type: String, default: '' } })
</script>

<template>
  <svg class="tiger-icon" viewBox="0 0 28 28" fill="none" stroke="currentColor"
    stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5.5 11.2C3.1 10 2.7 6.5 4.7 5c1.7-1.3 4.2-.4 5.1 1.3m8.4 0c.9-1.7 3.4-2.6 5.1-1.3 2 1.5 1.6 5-.8 6.2"/>
    <path d="M14 5.7c5.3 0 9 3.5 9 8.5 0 5.1-3.9 8.4-9 8.4s-9-3.3-9-8.4c0-5 3.7-8.5 9-8.5Z"/>
    <path d="M12 6.2l1 2.4m3-2.4-1 2.4M5.5 13l2.2 1m-1.4 2.1 1.7.6m14.5-3.7-2.2 1m1.4 2.1-1.7.6"/>
    <path v-if="kind === 'market'" d="m9.5 17 3.2-3.2 2.3 1.6 3.5-3.6m-2.4 0h2.4v2.4"/>
    <path v-else-if="kind === 'sectors'" d="M10.5 12h2v2h-2zm5 0h2v2h-2zm-5 5h2v2h-2zm5 0h2v2h-2z"/>
    <path v-else-if="kind === 'funds'" d="M14 19s-4.3-2.6-4.3-5a2.3 2.3 0 0 1 4.3-1 2.3 2.3 0 0 1 4.3 1c0 2.4-4.3 5-4.3 5Z"/>
    <path v-else-if="kind === 'macro'" d="M17.8 15a3.8 3.8 0 0 1-3.8 3.8M17.8 15a3.8 3.8 0 0 0-3.8-3.8m3.8 3.8h-7.6m3.8 3.8a3.8 3.8 0 0 1-3.8-3.8m3.8 3.8c1-1 1.4-2.4 1.4-3.8s-.4-2.8-1.4-3.8m0 7.6c-1-1-1.4-2.4-1.4-3.8s.4-2.8 1.4-3.8m-3.8 3.8a3.8 3.8 0 0 1 3.8-3.8"/>
    <path v-else-if="kind === 'refresh'" d="M17.7 14a4 4 0 1 0 .1 3m.1-5v2.6h-2.6"/>
    <path v-else-if="kind === 'sort'" d="M11.8 18v-6m-2 2 2-2 2 2m2.4-2v6m-2-2 2 2 2-2"/>
    <path v-else-if="kind === 'add'" d="M14 11.5v7m-3.5-3.5h7"/>
    <path v-else d="M10.5 13.5h.2m6.6 0h.2M12.5 16l1.5 1 1.5-1m-1.5 1v1.2"/>
  </svg>
</template>
