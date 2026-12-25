import { watch, type WatchSource } from 'vue'
import { stillMotion } from '../motion'

// Things in a list glide to their new places when the list changes order (docs/design, "Motion"),
// rather than jumping: the "first, last, invert, play" technique. Before the DOM changes, each
// element's place is noted; after, each one that moved starts where it was and slides home.
// Something new fades in where it lands. Nothing moves with reduced motion.
//
// For lists whose rows Vue's <TransitionGroup> cannot measure (a row whose root is a component
// that renders a fragment, such as ItemMenu). `order` changes whenever the order does; `elements`
// gives the rows as they are now, by key.

function token(name: string, fallback: string) {
  if (typeof document === 'undefined') return fallback
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}
function ms(v: string) {
  const n = parseFloat(v)
  return v.endsWith('ms') ? n : n * 1000
}
const still = () => typeof window === 'undefined' || stillMotion()

/**
 * Where an element rests, without the slide it may be in the middle of: what a drop target should
 * measure, so a card gliding under the pointer does not change where the drop goes.
 */
export function restingRect(el: HTMLElement): DOMRect {
  const r = el.getBoundingClientRect()
  const [x = '0', y = '0'] = getComputedStyle(el).translate.split(' ')
  const dx = parseFloat(x) || 0
  const dy = parseFloat(y) || 0
  return new DOMRect(r.left - dx, r.top - dy, r.width, r.height)
}

export function useFlip(
  order: WatchSource<unknown>,
  elements: () => Iterable<[string, HTMLElement]>,
  /**
   * Runs once the DOM has changed and before the rows are measured where they land: a list that
   * scrolls to keep something in place (the Board keeping the column under the pointer as it zooms
   * out) does it here, so the rows glide from where they were seen.
   */
  settle?: () => void,
) {
  let first = new Map<string, DOMRect>()
  watch(
    order,
    () => {
      first = new Map()
      if (still()) return
      // Where each one is on screen, part way through an earlier slide included, so a slide that
      // is interrupted carries on from where it is.
      for (const [k, el] of elements()) first.set(k, el.getBoundingClientRect())
    },
    { flush: 'pre' },
  )
  watch(
    order,
    () => {
      settle?.()
      if (!first.size || still()) return
      const duration = ms(token('--dur-slide', '180ms'))
      const easing = token('--ease', 'ease')
      for (const [k, el] of elements()) {
        if (!el.isConnected) continue
        const was = first.get(k)
        if (!was) {
          el.animate(
            [
              { opacity: 0, scale: 0.96 },
              { opacity: 1, scale: 1 },
            ],
            {
              duration,
              easing,
            },
          )
          continue
        }
        const now = restingRect(el)
        const dx = was.left - now.left
        const dy = was.top - now.top
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
        el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
          duration,
          easing,
        })
      }
      first = new Map()
    },
    { flush: 'post' },
  )
}
