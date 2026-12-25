import type { InjectionKey, Ref } from 'vue'

/**
 * The scene panel's values when the panel moves to another scene (2026-11-29: "Just
 * odometer"). Only what differs moves: the words both values share stay put, and what changed rolls
 * to its new value, up when the writer goes on through the manuscript, down when they go back. A
 * number rolls digit by digit from the right, so 556 to 1,204 shows exactly which digits moved.
 */

/** A part that rolls: what leaves, what arrives, and how far it is from the right (its stagger). */
export interface Wheel {
  from: string
  to: string
  at: number
}
export type Piece = string | Wheel

/** Up (1) going on through the manuscript, down (-1) going back. Provided by the panel. */
export const ODOMETER_DIRECTION: InjectionKey<Readonly<Ref<1 | -1>>> = Symbol('odometer')

/** How long after the panel moves to another scene a change still rolls: what reads the text
 *  (Prose, Authorship) answers a moment later. Outside it, a value just changes, as one does while
 *  typing. */
export const ODOMETER_WINDOW = 1500

/** Digits and what separates them, in any locale (French groups with a narrow no-break space). */
const NUMERIC = /^[\d\s.,'\u2019/%\u00a0\u202f-]*$/
const SPACE = /\s/

/** What stays and what rolls between two values. */
export function odometerPieces(from: string, to: string): Piece[] {
  if (from === to) return to ? [to] : []
  const most = Math.min(from.length, to.length)
  let head = 0
  while (head < most && from[head] === to[head]) head++
  let tail = 0
  while (tail < most - head && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++
  const was = from.slice(head, from.length - tail)
  const now = to.slice(head, to.length - tail)
  if (/\d/.test(was + now) && NUMERIC.test(was) && NUMERIC.test(now))
    return join([to.slice(0, head), ...digits(was, now), to.slice(to.length - tail)])
  // Words roll whole: what both share stays only up to a space, so "Ending" and "Email" do not
  // keep their "E".
  while (head > 0 && !SPACE.test(to[head - 1]!)) head--
  while (tail > 0 && !SPACE.test(to[to.length - tail]!)) tail--
  return join([
    to.slice(0, head),
    { from: from.slice(head, from.length - tail), to: to.slice(head, to.length - tail), at: 0 },
    to.slice(to.length - tail),
  ])
}

/** A number, digit by digit from the right; a digit only one of them has rolls in or out. */
function digits(from: string, to: string): Piece[] {
  const size = Math.max(from.length, to.length)
  const out: Piece[] = []
  for (let i = 0; i < size; i++) {
    const a = from[from.length - size + i] ?? ''
    const b = to[to.length - size + i] ?? ''
    out.push(a === b ? b : { from: a, to: b, at: size - 1 - i })
  }
  return out
}

/** Neighbouring words that stay are one piece; empty ones go. */
function join(list: Piece[]): Piece[] {
  const out: Piece[] = []
  for (const p of list) {
    if (p === '') continue
    const last = out[out.length - 1]
    if (typeof p === 'string' && typeof last === 'string') out[out.length - 1] = last + p
    else out.push(p)
  }
  return out
}
