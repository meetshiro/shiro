import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

/**
 * Whether a scrolling list has more below what shows, so its foot can fade the last rows out
 * instead of cutting them on a line. Follows the scroll, the list's size and its rows.
 */
export function useMoreBelow(el: Ref<HTMLElement | undefined>) {
  const more = ref(false)
  const measure = () => {
    const e = el.value
    more.value = !!e && e.scrollTop + e.clientHeight < e.scrollHeight - 1
  }
  let resize: ResizeObserver | undefined
  let rows: MutationObserver | undefined
  const stop = () => {
    resize?.disconnect()
    rows?.disconnect()
  }
  watch(
    el,
    (e, old) => {
      old?.removeEventListener('scroll', measure)
      stop()
      if (!e) return
      e.addEventListener('scroll', measure, { passive: true })
      if (typeof ResizeObserver !== 'undefined') {
        resize = new ResizeObserver(measure)
        resize.observe(e)
      }
      rows = new MutationObserver(measure)
      rows.observe(e, { childList: true, subtree: true })
      measure()
    },
    { immediate: true, flush: 'post' },
  )
  onBeforeUnmount(() => {
    el.value?.removeEventListener('scroll', measure)
    stop()
  })
  return more
}
