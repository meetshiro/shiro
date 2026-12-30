import { onBeforeUnmount, reactive, watch, type Ref } from 'vue'

/**
 * Whether a scrolling list has more above and below what shows, so its edges can fade the rows
 * out (the .edge-fade class in base.css) instead of cutting them on a line. An edge only fades
 * while there is something past it: the top of the list, or its end, stays whole. Follows the
 * scroll, the list's size, its rows, and rows that grow or shrink as they open (transitions).
 *
 * `stuck` names a row that sticks to the top as the list scrolls (the tree's New): the top fade
 * starts under it, in `--fade-inset`, so the row itself never fades.
 */
export function useScrollEdges(el: Ref<HTMLElement | undefined>, stuck?: string) {
  const edges = reactive({ above: false, below: false })
  /** The inset last set, so a look that finds the same one leaves the list's style alone. */
  let inset = ''
  const measure = () => {
    const e = el.value
    if (!e) return
    edges.above = e.scrollTop > 1
    edges.below = e.scrollTop + e.clientHeight < e.scrollHeight - 1
    if (stuck) {
      // Where the row ends in the list's view, not its height: until what sits above it (the
      // book's name) has scrolled away, the row is not stuck yet and sits lower, and a fade starting
      // at its height alone would cut across it.
      const s = e.querySelector<HTMLElement>(stuck)
      const at = s
        ? s.getBoundingClientRect().bottom -
          e.getBoundingClientRect().top -
          e.clientTop +
          parseFloat(getComputedStyle(s).marginBottom || '0')
        : 0
      const next = `${Math.max(0, Math.round(at))}px`
      if (next !== inset || e.style.getPropertyValue('--fade-inset') !== next) {
        inset = next
        e.style.setProperty('--fade-inset', next)
      }
    }
  }
  let frame = 0
  const soon = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
  }
  let resize: ResizeObserver | undefined
  let rows: MutationObserver | undefined
  const stop = (e?: HTMLElement) => {
    e?.removeEventListener('scroll', measure)
    e?.removeEventListener('transitionend', soon)
    resize?.disconnect()
    rows?.disconnect()
  }
  watch(
    el,
    (e, old) => {
      stop(old)
      if (!e) return
      e.addEventListener('scroll', measure, { passive: true })
      // Rows open and close by height: look again once they have.
      e.addEventListener('transitionend', soon)
      if (typeof ResizeObserver !== 'undefined') {
        resize = new ResizeObserver(soon)
        resize.observe(e)
      }
      rows = new MutationObserver(soon)
      rows.observe(e, { childList: true, subtree: true })
      measure()
    },
    { immediate: true, flush: 'post' },
  )
  onBeforeUnmount(() => {
    cancelAnimationFrame(frame)
    stop(el.value)
  })
  return edges
}
