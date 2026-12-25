import { onBeforeUnmount, ref } from 'vue'

/**
 * When a tooltip shows (see components/base/Tooltip.vue). Hovering waits a beat before the first
 * one; once one has shown, moving to a neighbour shows its tooltip at once, as in a toolbar.
 * Keyboard focus shows it straight away. A click, Escape, scrolling or leaving hides it.
 */
const DELAY = 450
/** How long after a tooltip hides the next one still skips the delay. */
const WARM = 400
let lastHidden = 0
let seq = 0

export function useTooltip() {
  const anchor = ref<HTMLElement | null>(null)
  const id = `tooltip-${++seq}`
  let timer: ReturnType<typeof setTimeout> | undefined

  function clear() {
    if (timer) clearTimeout(timer)
    timer = undefined
  }
  function show(el: HTMLElement, now = false) {
    clear()
    if (anchor.value || now || Date.now() - lastHidden < WARM) {
      anchor.value = el
      return
    }
    timer = setTimeout(() => (anchor.value = el), DELAY)
  }
  function hide() {
    clear()
    if (anchor.value) lastHidden = Date.now()
    anchor.value = null
  }
  /** Ends the warm spell too: after a click the next hover waits again. */
  function dismiss() {
    clear()
    anchor.value = null
    lastHidden = 0
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && anchor.value) dismiss()
  }
  // Scrolling moves the card off its element, so it goes; one still waiting stays (the page may
  // scroll by itself, say to the caret, while the pointer rests on the element).
  function onScroll() {
    if (anchor.value) hide()
  }
  addEventListener('keydown', onKey, true)
  addEventListener('scroll', onScroll, true)
  onBeforeUnmount(() => {
    clear()
    removeEventListener('keydown', onKey, true)
    removeEventListener('scroll', onScroll, true)
  })

  /** Listeners to spread on each element that has a tooltip: v-on="tooltip.on". */
  const on = {
    pointerenter: (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') show(e.currentTarget as HTMLElement)
    },
    pointerleave: hide,
    pointerdown: dismiss,
    focus: (e: FocusEvent) => {
      const el = e.currentTarget as HTMLElement
      if (el.matches(':focus-visible')) show(el, true)
    },
    blur: hide,
  }
  return { id, anchor, on, show, hide, dismiss }
}
