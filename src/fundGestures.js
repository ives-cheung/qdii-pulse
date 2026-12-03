import { onUnmounted, ref } from 'vue'

const revealWidth = 76
const travel = 9

export function useFundGestures(move) {
  const revealed = ref(null)
  const swiping = ref(null)
  const dragged = ref(null)
  const target = ref(null)
  const dragOffset = ref(0)
  let gesture
  let hold
  let scrollFrame
  let suppressUntil = 0

  function findTarget(y) {
    const cards = [...document.querySelectorAll('[data-fund-card]')]
    const hit = cards.find(card => y <= card.getBoundingClientRect().bottom) || cards.at(-1)
    target.value = hit?.dataset.fundCard || dragged.value
  }

  function scrollDuringDrag() {
    if (!gesture || !dragged.value) return
    const top = 66
    const bottom = window.innerHeight - 80
    const y = gesture.currentY
    const speed = y < top ? Math.max(-18, (y - top) / 3) : y > bottom ? Math.min(18, (y - bottom) / 3) : 0
    if (speed) {
      window.scrollBy(0, speed)
      findTarget(y)
    }
    dragOffset.value = y - gesture.y + window.scrollY - gesture.scrollStart
    scrollFrame = requestAnimationFrame(scrollDuringDrag)
  }

  function start(event, code, busy, allowDrag) {
    if (busy || event.touches.length !== 1 || event.target.closest('button')) return
    reset()
    const touch = event.touches[0]
    const wasRevealed = revealed.value === code
    revealed.value = wasRevealed ? code : null
    gesture = { code, x: touch.clientX, y: touch.clientY, currentY: touch.clientY, scrollStart: window.scrollY, wasRevealed, mode: null }
    if (allowDrag && !wasRevealed && event.target.closest('summary')) {
      hold = setTimeout(() => {
        gesture.mode = 'drag'
        dragged.value = target.value = code
        scrollDuringDrag()
      }, 400)
    }
  }

  function track(event) {
    if (!gesture || event.touches.length !== 1) return
    const touch = event.touches[0]
    const dx = touch.clientX - gesture.x
    const dy = touch.clientY - gesture.y
    gesture.currentY = touch.clientY
    if (!gesture.mode && Math.max(Math.abs(dx), Math.abs(dy)) >= travel) {
      clearTimeout(hold)
      gesture.mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'swipe' : 'scroll'
    }
    if (gesture.mode === 'drag') {
      if (event.cancelable) event.preventDefault()
      findTarget(touch.clientY)
    } else if (gesture.mode === 'swipe') {
      if (event.cancelable) event.preventDefault()
      const offset = (gesture.wasRevealed ? -revealWidth : 0) + dx
      swiping.value = { code: gesture.code, offset: Math.max(-revealWidth, Math.min(0, offset)) }
    }
  }

  function reset() {
    clearTimeout(hold)
    cancelAnimationFrame(scrollFrame)
    gesture = null
    dragOffset.value = 0
    swiping.value = dragged.value = target.value = null
  }

  function end(event, cancelled = false) {
    if (!gesture) return
    const { code, mode, wasRevealed } = gesture
    const destination = target.value
    if (mode === 'swipe' || mode === 'drag' || wasRevealed && !mode) {
      suppressUntil = performance.now() + 360
      if (event.cancelable) event.preventDefault()
    }
    if (!cancelled && mode === 'swipe') {
      revealed.value = swiping.value?.offset < -revealWidth / 2 ? code : null
    } else if (!cancelled && wasRevealed && !mode) {
      revealed.value = null
    }
    reset()
    if (!cancelled && mode === 'drag' && destination && destination !== code) move(code, destination)
  }

  function offset(code) {
    return swiping.value?.code === code ? swiping.value.offset : revealed.value === code ? -revealWidth : 0
  }

  function guardClick(event) {
    if (performance.now() < suppressUntil) event.preventDefault()
  }

  onUnmounted(reset)
  return { revealed, swiping, dragged, target, dragOffset, start, track, end, offset, guardClick }
}
