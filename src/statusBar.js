import { onMounted, onUnmounted, watch } from 'vue'

export function useStatusBar(tab) {
  const root = document.documentElement
  const native = window.QDIIPulseNative
  const edgeToEdge = typeof native?.getStatusBarInset === 'function'
  const theme = document.querySelector('meta[name="theme-color"]')
  let previousDark

  function updateAppearance() {
    const covered = edgeToEdge && (window.scrollY > 8 || window.innerWidth > 720)
    root.toggleAttribute('data-status-covered', covered)
    const dark = tab.value !== 'market' || covered
    if (dark === previousDark) return
    previousDark = dark
    if (edgeToEdge) native.setDarkStatusIcons(dark)
    if (theme) theme.content = dark ? '#d5e4ed' : '#33536d'
  }

  function updateInset() {
    root.style.setProperty('--pulse-status-top', native.getStatusBarInset() + 'px')
  }

  watch(tab, updateAppearance, { flush: 'post' })
  onMounted(() => {
    if (edgeToEdge) {
      root.classList.add('pulse-android')
      updateInset()
      window.addEventListener('pulse-status-inset', updateInset)
      window.addEventListener('scroll', updateAppearance, { passive: true })
      window.addEventListener('resize', updateAppearance)
    }
    updateAppearance()
  })
  onUnmounted(() => {
    window.removeEventListener('pulse-status-inset', updateInset)
    window.removeEventListener('scroll', updateAppearance)
    window.removeEventListener('resize', updateAppearance)
    root.classList.remove('pulse-android')
    root.removeAttribute('data-status-covered')
    root.style.removeProperty('--pulse-status-top')
  })
}
