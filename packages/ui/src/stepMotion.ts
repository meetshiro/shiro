import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { stillMotion } from './motion'

/**
 * How a wizard moves from one step to the next (2026-11-25: "no real animation between each
 * step"). Taken out of New project's title page so every wizard moves the same way:
 *
 * - What both steps have (a title, a heron, a kicker) travels from where it was to where the next
 *   step has it, instead of vanishing and coming back (`useMarks`, `flipFrom`).
 * - What leaves sinks away as a still copy of itself while the new step comes in (`ghostOf`).
 * - What arrives comes up after the marks, one part after another (`rise`).
 * - A step of a numbered list slides in from the side it is on, and the lit step in the list
 *   slides with it (`slideIn`, `useThumb`).
 *
 * Motion never stands in the way: a way that cannot be read is skipped and the step still changes
 * (`guarded`), and with reduced motion nothing moves.
 */

export const EASE_OPEN = 'cubic-bezier(0.3, 0, 0.1, 1)'
export const EASE_CLOSE = 'cubic-bezier(0.4, 0, 0.2, 1)'
/** A small overshoot, like a book laid on a pile. */
export const EASE_LAND = 'cubic-bezier(0.34, 1.3, 0.64, 1)'

export type Box = { left: number; top: number; width: number; height: number }
export type Frames = Record<string, string | number>[]

export const asBox = (r: DOMRect): Box | null =>
  r.width && r.height ? { left: r.left, top: r.top, width: r.width, height: r.height } : null
export const boxOf = (el: Element | null | undefined): Box | null =>
  el ? asBox(el.getBoundingClientRect()) : null

/** Where the title's words are in its field: the field is wider than them, and may centre them. */
export function textBox(el: HTMLInputElement): DOMRect {
  const r = el.getBoundingClientRect()
  const c = document.createElement('canvas').getContext('2d')
  const cs = getComputedStyle(el)
  let w = r.width
  if (c) {
    c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    w = Math.min(r.width, c.measureText(el.value || el.placeholder).width)
  }
  const left = cs.textAlign === 'center' ? r.left + (r.width - w) / 2 : r.left
  return new DOMRect(left, r.top, w, r.height)
}

/** Where an element's words are: a field is wider than its title, a heading than its line. */
export function wordsOf(el: Element | null | undefined): Box | null {
  if (!el) return null
  if (el instanceof HTMLInputElement) return asBox(textBox(el))
  const r = document.createRange()
  r.selectNodeContents(el)
  return asBox(r.getBoundingClientRect())
}

/**
 * Plays `el` from where `from` was to where it is. `to` is the part of it that matched `from` (the
 * words in the title's field), the whole of it by default. `axis` scales it evenly, along its
 * width only (a rule), or freely (a little spine growing into a book).
 */
export function flipFrom(
  el: HTMLElement,
  from: Box,
  o: {
    duration: number
    delay?: number
    easing?: string
    axis?: 'even' | 'x' | 'free'
    to?: Box
    first?: Record<string, string>
    last?: Record<string, string>
  },
) {
  const r = el.getBoundingClientRect()
  const to = o.to ?? r
  if (!to.width || !to.height) return null
  const sx = from.width / to.width
  const sy = o.axis === 'x' ? 1 : o.axis === 'free' ? from.height / to.height : sx
  const dx = from.left + from.width / 2 - (to.left + (to.width * sx) / 2)
  const dy = from.top + from.height / 2 - (to.top + (to.height * sy) / 2)
  const origin = `${to.left - r.left}px ${to.top - r.top}px`
  return el.animate(
    [
      {
        transformOrigin: origin,
        transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
        ...o.first,
      },
      { transformOrigin: origin, transform: 'none', ...o.last },
    ],
    { duration: o.duration, delay: o.delay ?? 0, easing: o.easing ?? EASE_OPEN, fill: 'backwards' },
  )
}

/** A part of the new step comes up into its place. */
export const rise = (el: Element | null | undefined, delay: number, duration = 320, by = 10) =>
  el?.animate(
    [
      { opacity: 0, transform: `translateY(${by}px)` },
      { opacity: 1, transform: 'none' },
    ],
    { duration, delay, easing: EASE_OPEN, fill: 'backwards' },
  ) ?? null

/** Parts of the new step come up one after another, the first ones a little apart. */
export function riseAll(
  els: (Element | null | undefined)[],
  o: { delay: number; gap?: number; max?: number; duration?: number; by?: number },
) {
  return els.map((el, i) =>
    rise(el, o.delay + Math.min(i, o.max ?? 8) * (o.gap ?? 40), o.duration, o.by),
  )
}

export const SINK: Frames = [
  { opacity: 1, transform: 'none' },
  { opacity: 0, transform: 'translateY(12px)' },
]
/** A step left behind goes off to the side it came from: `by` is 1 going forward, -1 going back. */
export const sideways = (by: 1 | -1, distance = 32): Frames => [
  { opacity: 1, transform: 'none' },
  { opacity: 0, transform: `translateX(${-by * distance}px)` },
]
export const AWAY_LEFT: Frames = [
  { opacity: 1, transform: 'none' },
  { opacity: 0, transform: 'translateX(-56px)' },
]

/**
 * A still copy of what is leaving, read before the step changes and laid over `host` where it was
 * once the call it returns is made: it sinks and fades while the new step comes in. It is hidden
 * from screen readers and holds nothing a test, a script or a click can find. `hide` names the
 * parts of it that travel on their own (a title, a spine growing into a cover).
 */
export function ghostOf(
  host: HTMLElement | null | undefined,
  els: (Element | null | undefined)[],
  hide = '',
  away: { frames?: Frames; duration?: number } = {},
) {
  if (!host) return () => {}
  const p = host.getBoundingClientRect()
  const ghosts = els.flatMap((el) => {
    if (!(el instanceof HTMLElement)) return []
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return []
    const css = getComputedStyle(el)
    const g = el.cloneNode(true) as HTMLElement
    // Away from its parent a copy loses what it inherited: its colour (a cover's tone).
    for (const v of ['--tone', '--cloth']) {
      const x = css.getPropertyValue(v)
      if (x) g.style.setProperty(v, x)
    }
    g.style.backgroundColor = css.backgroundColor
    g.style.boxShadow = css.boxShadow
    for (const x of [g, ...g.querySelectorAll<HTMLElement>('*')]) {
      // Nothing a test, a script or a screen reader looks for: ids, names, roles, labels, and every
      // data-* but the styles' own.
      for (const a of [...x.attributes].map((y) => y.name))
        if (
          ['id', 'name', 'for', 'role', 'tabindex', 'title'].includes(a) ||
          a.startsWith('aria-') ||
          (a.startsWith('data-') && !a.startsWith('data-v-'))
        )
          x.removeAttribute(a)
      if (hide && x.matches(hide)) x.style.visibility = 'hidden'
    }
    g.setAttribute('aria-hidden', 'true')
    g.inert = true
    Object.assign(g.style, {
      position: 'absolute',
      left: `${r.left - p.left + host.scrollLeft}px`,
      top: `${r.top - p.top + host.scrollTop}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      margin: '0',
      opacity: '1',
      pointerEvents: 'none',
    })
    return [g]
  })
  return () => {
    for (const g of ghosts) {
      host.appendChild(g)
      g.animate(away.frames ?? SINK, {
        duration: away.duration ?? 160,
        easing: EASE_CLOSE,
        fill: 'forwards',
      }).finished.then(
        () => g.remove(),
        () => g.remove(),
      )
    }
  }
}

/**
 * The marks a wizard keeps from step to step: each is found anew on every step (the title is a
 * field on one, a heading on the next). `words` measures the words rather than the element, so a
 * title travels from a wide field to a short heading at the right size; `axis: 'x'` stretches a
 * rule along its width only.
 */
export type MarkDef = {
  el: () => Element | null | undefined
  words?: boolean
  axis?: 'even' | 'x' | 'free'
}
export type MarksRead<K extends string> = Record<K, Box | null>

/**
 * `read()` before the step changes, `carry(read, …)` after it: each mark both steps have travels
 * from where it was. While they travel, `host` has the class `travelling`, for a column that
 * scrolls on its own to let them through. `arrive` brings in, where it stands, a mark the step
 * before did not have.
 */
export function useMarks<K extends string>(
  defs: Record<K, MarkDef>,
  host: () => HTMLElement | null | undefined,
) {
  const keys = Object.keys(defs) as K[]
  const measure = (k: K) => (defs[k].words ? wordsOf : boxOf)(defs[k].el())
  const read = () => Object.fromEntries(keys.map((k) => [k, measure(k)])) as MarksRead<K>
  function carry(m: MarksRead<K>, o: { duration: number; delay?: number; easing?: string }) {
    const played: (Animation | null)[] = []
    for (const k of keys) {
      const from = m[k]
      const el = defs[k].el()
      if (!from || !(el instanceof HTMLElement)) continue
      const to = defs[k].words ? wordsOf(el) : undefined
      if (defs[k].words && !to) continue
      played.push(flipFrom(el, from, { ...o, axis: defs[k].axis, ...(to ? { to } : {}) }))
    }
    const h = host()
    if (h && played.some(Boolean)) {
      h.classList.add('travelling')
      void Promise.all(played.map((a) => a?.finished.catch(() => {}))).then(() =>
        h.classList.remove('travelling'),
      )
    }
    return played
  }
  function arrive(m: MarksRead<K>, delay: number) {
    for (const k of keys) {
      if (m[k]) continue
      const el = defs[k].el()
      if (defs[k].axis === 'x')
        el?.animate(
          [
            { transform: 'scaleX(0)', opacity: 0 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 480, delay, easing: EASE_OPEN, fill: 'backwards' },
        )
      else rise(el, delay, 420)
    }
  }
  return { read, carry, arrive }
}

/**
 * A step's way in: read before the step changes, played once it has. Whatever goes wrong in
 * either half, the step changes all the same and only its motion is lost.
 */
export function guarded(read: () => (() => void) | null): (() => void) | null {
  let p: (() => void) | null
  try {
    p = read()
  } catch {
    return null
  }
  if (!p) return null
  const play = p
  return () => {
    try {
      play()
    } catch {
      // The step has changed; only its motion is lost.
    }
  }
}

/**
 * A numbered step comes in from the side it is on: forward from the right, back from the left. The
 * one left goes at once, so the caret can be in the new step's first field straight away.
 */
export function slideIn(
  els: (Element | null | undefined)[],
  by: 1 | -1,
  o: { distance?: number } = {},
) {
  if (stillMotion()) return []
  return els.map(
    (el, k) =>
      el?.animate(
        [
          { opacity: 0, transform: `translateX(${by * (o.distance ?? 28)}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 380, delay: Math.min(k, 6) * 35, easing: EASE_OPEN, fill: 'backwards' },
      ) ?? null,
  )
}

/** Slides the children of `panel` in whenever `index` moves, from the side the new step is on. */
export function useSlideIn(panel: Ref<HTMLElement | undefined>, index: () => number) {
  watch(index, (i, was) => {
    if (was === undefined || i === was) return
    void nextTick(() => slideIn([...(panel.value?.children ?? [])], i > was ? 1 : -1))
  })
}

/**
 * The lit step in a list of steps: one plate under the list that slides to the step `selector`
 * finds in `list` whenever `watched` changes. The list opens with it in place; `sliding` is true
 * once it moves, for the transition (and a class on the list).
 */
export function useThumb(
  list: Ref<HTMLElement | undefined>,
  selector: string,
  watched: () => unknown,
) {
  const at = ref<{ x: number; y: number; w: number; h: number } | null>(null)
  const sliding = ref(false)
  function place() {
    const b = list.value?.querySelector<HTMLElement>(selector)
    at.value = b ? { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight } : null
  }
  watch(watched, () => void nextTick(place))
  let size: ResizeObserver | undefined
  onMounted(() => {
    place()
    requestAnimationFrame(() => (sliding.value = true))
    size = new ResizeObserver(place)
    if (list.value) size.observe(list.value)
  })
  onBeforeUnmount(() => size?.disconnect())
  const style = computed(() =>
    at.value
      ? {
          transform: `translate(${at.value.x}px, ${at.value.y}px)`,
          width: `${at.value.w}px`,
          height: `${at.value.h}px`,
        }
      : { display: 'none' },
  )
  return { style, sliding }
}

/**
 * For a wizard whose step changes in many places (a read finishing, an error, Back): `turnOf` is
 * asked for the way from one step to the next just before the page changes, while what leaves is
 * still there to read, and what it returns plays once the new step is in. Guarded, and still with
 * reduced motion.
 */
export function useStepTurns<S>(step: () => S, turnOf: (from: S, to: S) => (() => void) | null) {
  watch(
    step,
    (to, from) => {
      if (from === undefined || to === from || stillMotion()) return
      const turn = guarded(() => turnOf(from, to))
      if (turn) void nextTick(turn)
    },
    { flush: 'pre' },
  )
}

/**
 * A dialog eases from the height it had to the one its new step gives it, instead of jumping, and
 * shows nothing past its edge while it does.
 */
export function easeHeight(el: HTMLElement | null | undefined, from: number, duration = 320) {
  if (!el) return null
  const to = el.getBoundingClientRect().height
  if (!from || Math.abs(to - from) < 2) return null
  const overflow = el.style.overflow
  el.style.overflow = 'hidden'
  const a = el.animate([{ height: `${from}px` }, { height: `${to}px` }], {
    duration,
    easing: EASE_OPEN,
  })
  void a.finished
    .catch(() => {})
    .then(() => {
      el.style.overflow = overflow
    })
  return a
}

/**
 * A dialog of numbered steps (setting up encryption, two-step sign-in): `body` holds the step, its
 * parent is the dialog. On each change the dialog eases to its new height, the step left goes off
 * to one side and the next comes in from the other (forward from the right; `order` says which way
 * is forward), and `roll` (the "Step 2 of 3" line) rolls up into its new words. The caret is in the
 * new step at once: nothing waits for the motion.
 */
export function useDialogSteps<S>(
  body: Ref<HTMLElement | undefined>,
  step: () => S,
  o: { order?: (s: S) => number; roll?: () => Element | null | undefined } = {},
) {
  useStepTurns(step, (from, to) => {
    const box = body.value?.parentElement
    if (!box || !body.value) return null
    const by: 1 | -1 = o.order && o.order(to) < o.order(from) ? -1 : 1
    const height = box.getBoundingClientRect().height
    // The body has no box of its own (display: contents): its parts leave one by one.
    const leave = ghostOf(box, [...body.value.children], '', {
      frames: sideways(by),
      duration: 200,
    })
    const roll = o.roll?.()
    const words = roll?.textContent ?? ''
    const rolled = ghostOf(box, [roll], '', {
      frames: [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateY(-8px)' },
      ],
      duration: 180,
    })
    return () => {
      leave()
      // The line rolls only when its words change ("Step 1" to "Step 2"), not when it stays.
      const now = o.roll?.()
      if (now && roll && now.textContent !== words) {
        rolled()
        rise(now, 60, 280, 8)
      }
      easeHeight(box, height, 300)
      slideIn([...(body.value?.children ?? [])], by, { distance: 32 })
    }
  })
}
