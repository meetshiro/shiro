import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** How far the finger travels, in px, before letting go refreshes. */
export const PULL_AT = 64
/** The most the mark comes down, however far the finger goes. */
const PULL_MAX = 96

/** The finger's travel eased, so the mark slows as it comes down (like iOS). */
export const pullEase = (dy: number) => (dy <= 0 ? 0 : Math.min(PULL_MAX, dy * 0.5))

function scroller(el: HTMLElement | null): HTMLElement | Element | null {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY
    if ((y === 'auto' || y === 'scroll') && n.scrollHeight > n.clientHeight) return n
  }
  return document.scrollingElement
}

/**
 * Pull down from the top of a page to refresh it, on touch screens. `pulled` is how far the mark
 * has come down (px), `busy` while `run` works. A pull starts only with the page at its top, and
 * only for a downward drag: a sideways swipe (Home's shelf) or a scroll is left alone.
 */
export function usePullRefresh(target: Ref<HTMLElement | null>, run: () => Promise<unknown>) {
  const pulled = ref(0)
  const busy = ref(false)
  let startY = 0
  let startX = 0
  let pulling = false
  let decided = false

  const top = () => {
    const s = scroller(target.value)
    return !s || s.scrollTop <= 0
  }

  function onStart(e: TouchEvent) {
    if (busy.value || e.touches.length !== 1 || !top()) return
    startY = e.touches[0]!.clientY
    startX = e.touches[0]!.clientX
    pulling = true
    decided = false
  }
  function onMove(e: TouchEvent) {
    if (!pulling) return
    const dy = e.touches[0]!.clientY - startY
    const dx = e.touches[0]!.clientX - startX
    if (!decided) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return
      decided = true
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || !top()) {
        pulling = false
        return
      }
    }
    pulled.value = pullEase(dy)
    // Keep the page (and iOS's rubber band) still while the mark comes down.
    if (e.cancelable) e.preventDefault()
  }
  async function onEnd() {
    if (!pulling) return
    pulling = false
    if (pulled.value < pullEase(PULL_AT)) {
      pulled.value = 0
      return
    }
    busy.value = true
    pulled.value = pullEase(PULL_AT)
    // At least a beat, so a quick answer still reads as a refresh.
    await Promise.all([run().catch(() => undefined), new Promise((r) => setTimeout(r, 500))])
    busy.value = false
    pulled.value = 0
  }

  onMounted(() => {
    const el = target.value
    if (!el) return
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
  })
  onBeforeUnmount(() => {
    const el = target.value
    if (!el) return
    el.removeEventListener('touchstart', onStart)
    el.removeEventListener('touchmove', onMove)
    el.removeEventListener('touchend', onEnd)
    el.removeEventListener('touchcancel', onEnd)
  })

  return { pulled, busy }
}
