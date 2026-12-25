import { breakOn, counts, isRestDay, shiftDay, type Rhythm } from './rhythm'
import { daysOfWeek, weekOf, weekSummary } from './week'
import type { DayStats } from './vault/vault'

/**
 * Writing goals in `.shiro/project.json`, one book's. How the writer counts their writing (daily or
 * weekly, writing days, breaks) is theirs, not the book's: the rhythm (rhythm.ts).
 */
export interface Goals {
  /**
   * Words per unit of writing: a writing day (daily rhythm) or a session (weekly). When a deadline
   * is set this is computed instead, unless `ownDaily`.
   */
  daily?: number
  /** The writer chose their own words per day over the one the deadline works out. */
  ownDaily?: boolean
  /** Words for the whole manuscript. */
  target?: number
  /** ISO date (YYYY-MM-DD) the manuscript should reach `target`. */
  deadline?: string
  /**
   * Days of the week the writer writes, 0 is Sunday. Read only to move them to the writer's rhythm
   * (`writingDaysFromBooks`), and by callers that pass no rhythm.
   */
  writingDays?: number[]
}

/** What the plan reads beside a book's goals: the writer's rhythm, and their days for sessions. */
export interface PlanContext {
  rhythm?: Rhythm
  /** The writer's days, every book merged: the sessions already in this week. */
  days?: Record<string, DayStats>
}

/** The rhythm a caller means: theirs, or the days a book once kept (no forgiving, no breaks). */
function rhythmFor(goals: Goals | undefined, rhythm?: Rhythm | number[]): Rhythm {
  if (rhythm && !Array.isArray(rhythm)) return rhythm
  const writingDays = Array.isArray(rhythm) ? rhythm : goals?.writingDays
  return {
    mode: 'daily',
    perWeek: 3,
    forgive: false,
    breaks: [],
    ...(writingDays?.length ? { writingDays } : {}),
  }
}

const day = (iso: string) => new Date(`${iso}T12:00:00`)

/** Writing days from `from` to `to`, both included. */
export function writingDaysBetween(
  from: string,
  to: string,
  days: number[] = [0, 1, 2, 3, 4, 5, 6],
): number {
  let n = 0
  for (let d = day(from); d <= day(to); d.setDate(d.getDate() + 1))
    if (days.includes(d.getDay())) n++
  return n
}

/**
 * Units of writing (writing days, or sessions) from `from` to `to`, both included. Weekly: what is
 * left of this week's plan (at least one), then the planned sessions of every week to `to`, the last
 * prorated by its days. Days of a break plan nothing.
 */
export function unitsBetween(
  from: string,
  to: string,
  r: Rhythm,
  days: Record<string, DayStats> = {},
): number {
  if (to < from) return 0
  if (r.mode === 'daily') {
    let n = 0
    for (let d = from; d <= to; d = shiftDay(d, 1)) if (!isRestDay(r, d)) n++
    return n
  }
  const fd = r.firstDay ?? 1
  const first = weekOf(from, fd)
  let total = 0
  let open = 0
  for (let w = first; w <= to; w = shiftDay(w, 7)) {
    const span = daysOfWeek(w).filter((d) => d >= from && d <= to && !breakOn(r, d)).length
    open += span
    if (!span) continue
    if (w === first) {
      const done = daysOfWeek(w).filter(
        (d) => d < from && !breakOn(r, d) && counts(days[d], r),
      ).length
      total += Math.min(span, Math.max(1, r.perWeek - done))
    } else total += (r.perWeek * span) / 7
  }
  return open ? Math.max(1, Math.ceil(total)) : 0
}

/**
 * Today's target: words for today's writing day, or for a session in a weekly rhythm. With a
 * target and a deadline it spreads the words still to write over the units left, today included;
 * otherwise the book's own words a day (or a session). Zero when the writer has set neither: no goal
 * is made up for them.
 */
export function dailyTarget(
  goals: Goals | undefined,
  words: number,
  today: string,
  writtenToday = 0,
  ctx: PlanContext = {},
): number {
  const g = goals ?? {}
  if (g.ownDaily && g.daily) return g.daily
  if (g.target && g.deadline && g.deadline >= today) {
    const left = Math.max(0, g.target - (words - writtenToday))
    const units = unitsBetween(today, g.deadline, rhythmFor(g, ctx.rhythm), ctx.days)
    return units ? Math.ceil(left / units) : left
  }
  return g.daily ?? 0
}

/** The run of days and the missed writing days it forgave, newest first. */
export interface DayRun {
  days: number
  forgiven: string[]
}

/**
 * Days in a row that count, ending today or yesterday. A rest day (off the writing days) neither
 * breaks the run nor adds to it, unless it counts; after a week of rest days in a row the run has
 * ended. Days of a break are passed over. With `forgive`, one missed writing day a calendar week
 * neither breaks the run nor adds to it.
 */
export function dayRun(days: Record<string, DayStats>, today: string, r: Rhythm): DayRun {
  const fd = r.firstDay ?? 1
  const rest = (iso: string) =>
    !!r.writingDays?.length && !r.writingDays.includes(new Date(`${iso}T12:00:00`).getDay())
  const keys = Object.keys(days)
  const oldest = keys.length ? keys.reduce((a, b) => (a < b ? a : b)) : today
  let d = today
  // Today does not break it yet: there is still time to write.
  if (!counts(days[d], r)) d = shiftDay(d, -1)
  let n = 0
  const used = new Set<string>()
  const forgiven: string[] = []
  // Forgiven days count only once a day that counts lies behind them: the run reaches past them.
  let pending: string[] = []
  for (let idle = 0; idle < 7 && d >= oldest; d = shiftDay(d, -1)) {
    if (breakOn(r, d)) continue
    if (counts(days[d], r)) {
      n++
      idle = 0
      forgiven.push(...pending)
      pending = []
    } else if (rest(d)) idle++
    else if (r.forgive && !used.has(weekOf(d, fd))) {
      used.add(weekOf(d, fd))
      pending.push(d)
    } else break
  }
  return { days: n, forgiven: n ? forgiven : [] }
}

/**
 * Days in a row that count, ending today or yesterday (`dayRun`). Given writing days instead of a
 * rhythm, as before the rhythm: rest days only, nothing forgiven.
 */
export function streak(
  days: Record<string, DayStats>,
  today: string,
  rhythm?: Rhythm | number[],
): number {
  return dayRun(days, today, rhythmFor(undefined, rhythm)).days
}

/** The longest run of days, with the same rules as `dayRun`. */
export function longestDays(days: Record<string, DayStats>, r: Rhythm): number {
  const keys = Object.keys(days)
    .filter((k) => counts(days[k], r))
    .sort()
  if (!keys.length) return 0
  const fd = r.firstDay ?? 1
  const rest = (iso: string) =>
    !!r.writingDays?.length && !r.writingDays.includes(new Date(`${iso}T12:00:00`).getDay())
  let run = 0
  let best = 0
  let idle = 0
  const used = new Set<string>()
  for (let d = keys[0]!; d <= keys[keys.length - 1]!; d = shiftDay(d, 1)) {
    if (breakOn(r, d)) continue
    if (counts(days[d], r)) {
      run++
      idle = 0
      best = Math.max(best, run)
    } else if (rest(d)) {
      if (++idle >= 7) run = idle = 0
    } else if (r.forgive && run > 0 && !used.has(weekOf(d, fd))) used.add(weekOf(d, fd))
    else run = 0
  }
  return best
}

/** One day of the plan to the deadline (daily rhythm). */
export interface PlanDay {
  day: string
  /** Off the writer's writing days, or in a break: nothing planned. */
  rest: boolean
  words: number
}

/** One week of the plan to the deadline (weekly rhythm). */
export interface PlanWeek {
  /** Its first day. */
  from: string
  /** Sessions planned in it: what is left of this week's, then the full plan. */
  sessions: number
  /** Words a session. */
  words: number
}

export interface Forecast {
  /** What the pace and the plan count in: writing days, or sessions. */
  unit: 'day' | 'session'
  /** Words a unit over the last two weeks, net of cuts. */
  pace: number
  /** When the book reaches its target at that pace (YYYY-MM-DD); null at no pace or once there. */
  finish: string | null
  /** Days the finish lands before the deadline (after it when negative); null without either. */
  ahead: number | null
  /** Daily: the next fourteen days, today first, with the words each writing day needs. */
  plan: PlanDay[]
  /** Weekly: this week and the next, with their sessions and the words each needs. */
  weeks: PlanWeek[]
}

const between = (a: string, b: string) =>
  Math.round((day(b).getTime() - day(a).getTime()) / 86_400_000)

/**
 * Where the book is heading: the pace of the last two weeks (today's words left out until the day
 * is over, so a slow morning does not drag it down), the date the target falls at that pace, how
 * far that is from the deadline, and the plan ahead. Daily rhythms count writing days; weekly ones
 * count sessions. Null without a target.
 */
export function forecast(
  goals: Goals | undefined,
  words: number,
  days: Record<string, DayStats>,
  today: string,
  rhythm?: Rhythm,
): Forecast | null {
  const g = goals ?? {}
  if (!g.target) return null
  const r = rhythmFor(g, rhythm)
  const left = Math.max(0, g.target - words)
  const writtenToday = Math.max(0, (days[today]?.added ?? 0) - (days[today]?.removed ?? 0))
  const perUnit = dailyTarget(g, words, today, writtenToday, { rhythm: r, days })
  const net = (from: string, to: string) => {
    let n = 0
    for (let d = from; d <= to; d = shiftDay(d, 1))
      n += (days[d]?.added ?? 0) - (days[d]?.removed ?? 0)
    return n
  }

  if (r.mode === 'weekly') {
    const fd = r.firstDay ?? 1
    const now = weekOf(today, fd)
    // The last two whole weeks.
    const from = shiftDay(now, -14)
    let held = 0
    for (const w of [from, shiftDay(from, 7)]) held += weekSummary(days, w, r).sessions
    const pace = held ? Math.max(0, Math.round(net(from, shiftDay(now, -1)) / held)) : 0
    let finish: string | null = null
    if (left > 0 && pace > 0) {
      let need = Math.ceil(left / pace)
      // Sessions already in this week (today's left out) leave fewer for it.
      const done = daysOfWeek(now).filter(
        (d) => d < today && !breakOn(r, d) && counts(days[d], r),
      ).length
      for (let w = now, i = 0; i < 105 && finish === null; w = shiftDay(w, 7), i++) {
        if (weekSummary({}, w, r).onBreak) continue
        const cap = w === now ? Math.max(0, r.perWeek - done) : r.perWeek
        if (need <= cap) {
          const at = shiftDay(w, Math.ceil((7 * (r.perWeek - cap + need)) / r.perWeek) - 1)
          finish = at < today ? today : at
        } else need -= cap
      }
    }
    const ahead = finish && g.deadline ? between(finish, g.deadline) : null
    const weeks: PlanWeek[] = []
    for (const w of [now, shiftDay(now, 7)]) {
      const end = shiftDay(w, 6)
      const past = !!g.deadline && w > g.deadline
      const start = w < today ? today : w
      const n = past
        ? 0
        : unitsBetween(start, g.deadline && g.deadline < end ? g.deadline : end, r, days)
      weeks.push({ from: w, sessions: n, words: n ? perUnit : 0 })
    }
    return { unit: 'session', pace, finish, ahead, plan: [], weeks }
  }

  let wnet = 0
  let wdays = 0
  for (let i = 1; i <= 14; i++) {
    const d = shiftDay(today, -i)
    const s = days[d]
    if (s) wnet += s.added - s.removed
    if (!isRestDay(r, d) || (s?.added ?? 0) > 0) wdays++
  }
  const pace = wdays ? Math.max(0, Math.round(wnet / wdays)) : 0

  let finish: string | null = null
  if (left > 0 && pace > 0) {
    let need = left
    let d = today
    // Today still counts as a writing day; two years is far enough to look.
    for (let i = 0; i < 730 && need > 0; i++, d = shiftDay(d, 1)) if (!isRestDay(r, d)) need -= pace
    if (need <= 0) finish = shiftDay(d, -1)
  }
  const ahead = finish && g.deadline ? between(finish, g.deadline) : null

  const plan: PlanDay[] = []
  for (let i = 0; i < 14; i++) {
    const d = shiftDay(today, i)
    const rest = isRestDay(r, d)
    const past = !!g.deadline && d > g.deadline
    plan.push({ day: d, rest: rest || past, words: rest || past ? 0 : perUnit })
  }
  return { unit: 'day', pace, finish, ahead, plan, weeks: [] }
}
