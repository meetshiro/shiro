import { breakOn, counts, shiftDay, type Rhythm } from './rhythm'
import { ownWords, type DayStats } from './vault/vault'

// The week as the weekly rhythm counts it (docs/goals/README.md): a session is a day that counts, at
// most one a day, across every book; a week holds when it has the sessions the writer planned.

const day = (iso: string) => new Date(`${iso}T12:00:00`)

/** The first day of a day's week: its Monday, or its Sunday where the week starts on Sunday. */
export function weekOf(iso: string, firstDay: 0 | 1 = 1): string {
  const back = (day(iso).getDay() - firstDay + 7) % 7
  return shiftDay(iso, -back)
}

/** The seven days of the week starting `from`. */
export function daysOfWeek(from: string): string[] {
  return Array.from({ length: 7 }, (_, i) => shiftDay(from, i))
}

export interface WeekSummary {
  /** Its first day. */
  from: string
  /** Days that counted, outside a break. */
  sessions: number
  /** The writer's own words, every day of it. */
  words: number
  /** Four days or more of it fall in a break: it neither holds nor ends a run. */
  onBreak: boolean
  held: boolean
}

/** One week as the weekly rhythm sees it. */
export function weekSummary(
  days: Record<string, DayStats>,
  from: string,
  r: Pick<Rhythm, 'perWeek' | 'minimum' | 'breaks'>,
): WeekSummary {
  let sessions = 0
  let words = 0
  let away = 0
  for (const d of daysOfWeek(from)) {
    const s = days[d]
    words += ownWords(s)
    if (breakOn(r, d)) away++
    else if (counts(s, r)) sessions++
  }
  const onBreak = away >= 4
  return { from, sessions, words, onBreak, held: !onBreak && sessions >= r.perWeek }
}

/** Sessions so far in the week of `iso`. */
export function weekSessions(
  days: Record<string, DayStats>,
  iso: string,
  r: Pick<Rhythm, 'perWeek' | 'minimum' | 'breaks' | 'firstDay'>,
): number {
  return weekSummary(days, weekOf(iso, r.firstDay), r).sessions
}

/** Whether the week of `iso` holds. */
export function weekHolds(
  days: Record<string, DayStats>,
  iso: string,
  r: Pick<Rhythm, 'perWeek' | 'minimum' | 'breaks' | 'firstDay'>,
): boolean {
  return weekSummary(days, weekOf(iso, r.firstDay), r).held
}

/** The earliest day that counts, if any. */
function firstCounted(days: Record<string, DayStats>, r: Pick<Rhythm, 'minimum'>) {
  let first: string | null = null
  for (const k of Object.keys(days)) if (counts(days[k], r) && (!first || k < first)) first = k
  return first
}

/**
 * Held weeks in a row, back from the week of `today`. The current week never ends the run (there
 * are days left) and adds once it holds. With `forgive`, one short week between two held weeks is
 * passed over; two short weeks in a row end the run. A week mostly in a break is passed over.
 */
export function weeksInARow(days: Record<string, DayStats>, today: string, r: Rhythm): number {
  const first = firstCounted(days, r)
  if (!first) return 0
  const fd = r.firstDay ?? 1
  const start = weekOf(first, fd)
  let w = weekOf(today, fd)
  let n = weekSummary(days, w, r).held ? 1 : 0
  let shortAfter = false
  for (w = shiftDay(w, -7); w >= start; w = shiftDay(w, -7)) {
    const s = weekSummary(days, w, r)
    if (s.onBreak) continue
    if (s.held) {
      n++
      shortAfter = false
      continue
    }
    if (!r.forgive || shortAfter) break
    shortAfter = true
  }
  return n
}

/** The longest run of held weeks up to the week of `today`, with the same rules. */
export function longestWeeks(days: Record<string, DayStats>, today: string, r: Rhythm): number {
  const first = firstCounted(days, r)
  if (!first) return 0
  const fd = r.firstDay ?? 1
  const now = weekOf(today, fd)
  let run = 0
  let best = 0
  let shortBefore = false
  for (let w = weekOf(first, fd); w <= now; w = shiftDay(w, 7)) {
    const s = weekSummary(days, w, r)
    if (s.onBreak) continue
    if (s.held) {
      run++
      shortBefore = false
      best = Math.max(best, run)
    } else if (w === now) continue
    else if (r.forgive && !shortBefore && run > 0) shortBefore = true
    else {
      run = 0
      shortBefore = false
    }
  }
  return best
}

/** Every week from the week of `from` to the week of `to`, oldest first. */
export function weeksBetween(
  days: Record<string, DayStats>,
  from: string,
  to: string,
  r: Rhythm,
): WeekSummary[] {
  const fd = r.firstDay ?? 1
  const out: WeekSummary[] = []
  for (let w = weekOf(from, fd); w <= weekOf(to, fd); w = shiftDay(w, 7))
    out.push(weekSummary(days, w, r))
  return out
}
