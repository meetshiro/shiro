import { pageRect } from '../../uiZoom'

/**
 * A light on its way into the Practice Deck's seal (docs/onboarding/checklist.md): from a slot of
 * the checklist, over an arc, into the seal. Each is drawn by SealLights, inside `root`.
 */
export type SealLight = Record<'--x0' | '--y0' | '--mx' | '--my' | '--x1' | '--y1', string> & {
  animationDelay: string
}

/** How long one light takes from its slot to the seal, in ms. */
export const LIGHT_MS = 600

/**
 * The lights from each of `from` into `to`, measured where they are drawn now, in `root`'s own
 * pixels (at any interface size), one `stagger` ms after the other.
 */
export function aimLights(
  root: Element,
  from: Element[],
  to: Element,
  stagger: number,
): SealLight[] {
  const r = pageRect(root)
  const t = pageRect(to)
  const x1 = t.left + t.width / 2 - r.left
  const y1 = t.top + t.height / 2 - r.top
  const px = (v: number) => `${Math.round(v)}px`
  return from.map((el, i) => {
    const s = pageRect(el)
    const x0 = s.left + s.width / 2 - r.left
    const y0 = s.top + s.height / 2 - r.top
    return {
      '--x0': px(x0),
      '--y0': px(y0),
      '--mx': px((x0 + x1) / 2),
      '--my': px(Math.min(y0, y1) - Math.min(34, Math.abs(x1 - x0) * 0.4 + 10) - i * 3),
      '--x1': px(x1),
      '--y1': px(y1),
      animationDelay: `${i * stagger}ms`,
    }
  })
}
