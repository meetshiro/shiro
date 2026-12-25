import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref, type WatchSource } from 'vue'

/**
 * A corner card's footer (TipCard, CreditCard): a quiet way out at the start, any muted button,
 * then the filled one last. When they do not fit on one line (a long action, in French), the
 * quiet one goes under the other two, which keep their place on the right: `stacked` says so, and
 * the card's CSS does the rest. Measured on one line each time, so a wider card puts it back.
 */
export function useFooterFit(row: Ref<HTMLElement | null>, words: WatchSource) {
  const stacked = ref(false)
  function measure() {
    const el = row.value
    if (!el) return
    el.classList.remove('stacked')
    stacked.value = el.scrollWidth > el.clientWidth + 1
    el.classList.toggle('stacked', stacked.value)
  }
  let seen: ResizeObserver | null = null
  onMounted(() => {
    measure()
    void document.fonts?.ready.then(measure)
    if (typeof ResizeObserver !== 'undefined') {
      seen = new ResizeObserver(() => measure())
      if (row.value) seen.observe(row.value)
    }
  })
  // The row can come and go with the card (v-if): watch it, and re-measure when its words change.
  watch(row, (el, was) => {
    if (was) seen?.unobserve(was)
    if (el) {
      seen?.observe(el)
      void nextTick(measure)
    }
  })
  watch(words, () => void nextTick(measure))
  onBeforeUnmount(() => seen?.disconnect())
  return stacked
}
