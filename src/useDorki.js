import { onMounted, onUnmounted, ref, watchEffect } from 'vue'

export function useDorki() {
  const native = window.QDIIPulseNative
  const key = 'qdii-theme'
  let saved
  try { saved = native ? native.get(key) : localStorage.getItem(key) } catch {}
  const enabled = ref(saved === 'dorki')
  let count = 0
  let last = 0
  function tap(event) {
    if (!event.target.closest?.('[data-theme-trigger]')) { count = 0; return }
    const now = performance.now()
    count = now - last <= 650 ? count + 1 : 1
    last = now
    if (count !== 5) return
    count = 0
    enabled.value = !enabled.value
    const value = enabled.value ? 'dorki' : 'default'
    try {
      if (native) native.put(key, value)
      else localStorage.setItem(key, value)
    } catch {}
  }
  watchEffect(() => {
    document.documentElement.classList.toggle('dorki', enabled.value)
    native?.setDorkiNavigation?.(enabled.value)
  })
  onMounted(() => document.addEventListener('click', tap, true))
  onUnmounted(() => document.removeEventListener('click', tap, true))
  return enabled
}
