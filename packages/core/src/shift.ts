/**
 * A scene's value shift (docs/board): the value at stake and the charge it turns from and to,
 * after Story Grid. Kept in front matter as text a writer can type by hand in any editor:
 * `shift: "Trust: + → -"`.
 */

/** Which side of a value a scene stands on: the charge of Story Grid's value shift. */
export type Polarity = '+' | '-'

/** The value a scene turns, from one charge to the other (`Trust: + → -`). */
export interface ValueShift {
  /** The value at stake: Trust, Control, Life. May be empty. */
  value: string
  from: Polarity
  to: Polarity
}

/** How a scene turns: up (- to +), down (+ to -), or not at all. */
export type ShiftTurn = 'up' | 'down' | 'flat'
export const SHIFT_TURNS: readonly ShiftTurn[] = ['up', 'down', 'flat']

const SIGN = '[+\\-−–]'
const SHIFT = new RegExp(
  `^(.*?)[\\s:]*(${SIGN})\\s*(?:→|->|=>|>|/|to|à|vers)?\\s*(${SIGN})\\s*$`,
  'i',
)
const polarity = (s: string): Polarity => (s === '+' ? '+' : '-')

/**
 * Reads a value shift leniently: `Trust: + → -`, `Trust + to -`, `Trust +/-`, `+-`. Null when it
 * names no charge on both sides.
 */
export function parseShift(raw: unknown): ValueShift | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>
    const from = typeof o.from === 'string' ? o.from.trim() : ''
    const to = typeof o.to === 'string' ? o.to.trim() : ''
    if (!new RegExp(`^${SIGN}$`).test(from) || !new RegExp(`^${SIGN}$`).test(to)) return null
    return {
      value: typeof o.value === 'string' ? o.value.trim() : '',
      from: polarity(from),
      to: polarity(to),
    }
  }
  if (typeof raw !== 'string') return null
  const m = SHIFT.exec(raw.trim())
  if (!m) return null
  return {
    value: m[1]!.trim().replace(/[:\s]+$/, ''),
    from: polarity(m[2]!),
    to: polarity(m[3]!),
  }
}

/** A value shift as front matter keeps it: `Trust: + → -`, or `+ → -` with no value. */
export function shiftText(s: ValueShift): string {
  const turn = `${s.from} → ${s.to}`
  return s.value ? `${s.value}: ${turn}` : turn
}

export const turnOf = (s: Pick<ValueShift, 'from' | 'to'>): ShiftTurn =>
  s.from === s.to ? 'flat' : s.to === '+' ? 'up' : 'down'
