import { ownWords, workedOn, type DayStats } from './vault/vault'

// How the writer counts their writing (docs/goals/README.md): every day, as a run of days in a row,
// a few times a week, as weeks that hold, or freely: no run, no week that holds or breaks, no
// reminders, only the words they wrote. The rhythm belongs to the writer, not to a book: a
// book's goals (target, deadline, words a day) stay in its `.shiro/project.json`.

export type RhythmMode = 'daily' | 'weekly' | 'free'

/** Time off that keeps the run, from a day to a day (YYYY-MM-DD), both included. */
export interface Break {
  from: string
  to: string
}

export interface Rhythm {
  mode: RhythmMode
  /** Daily mode: the days that count, 0 is Sunday. Other days are rest days. None: every day. */
  writingDays?: number[]
  /** Weekly mode: sessions that hold a week, 1 to 7. */
  perWeek: number
  /** The writer's own words a day needs to count. None: one word, or one cut, is enough. */
  minimum?: number
  /** Forgive one slip: a missed writing day a week (daily), a short week (weekly). */
  forgive: boolean
  /** Time off that keeps the run, oldest first. */
  breaks: Break[]
  /**
   * The first day of the week, 0 for Sunday or 1 for Monday: the device's locale, never stored.
   * None: Monday.
   */
  firstDay?: 0 | 1
}

export const DEFAULT_RHYTHM: Rhythm = { mode: 'daily', perWeek: 3, forgive: true, breaks: [] }

/** Spare days shown after the planned sessions of a week: always two, never counted. */
export const SPARE_DAYS = 2
/** The longest break. */
export const MAX_BREAK_DAYS = 90
export const MIN_PER_WEEK = 1
export const MAX_PER_WEEK = 7

const ISO = /^\d{4}-\d{2}-\d{2}$/
const day = (iso: string) => new Date(`${iso}T12:00:00`)
const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** A day `n` days after `iso` (before it when negative). */
export function shiftDay(iso: string, n: number): string {
  const d = day(iso)
  d.setDate(d.getDate() + n)
  return isoOf(d)
}

/** Days from `a` to `b` (negative when `b` is earlier). */
export function daysApart(a: string, b: string): number {
  return Math.round((day(b).getTime() - day(a).getTime()) / 86_400_000)
}

function weekdays(v: unknown): number[] | undefined {
  const list = (typeof v === 'string' ? v.split(',') : Array.isArray(v) ? v : [])
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
  const set = [...new Set(list)].sort()
  // All seven, or none, is every day: kept as none.
  return set.length && set.length < 7 ? set : undefined
}

function breaksOf(v: unknown): Break[] {
  const list: unknown[] =
    typeof v === 'string' ? v.split(',').filter(Boolean) : Array.isArray(v) ? v : []
  const out: Break[] = []
  for (const b of list) {
    const [from, to] =
      typeof b === 'string'
        ? b.split('..')
        : b && typeof b === 'object'
          ? [(b as Break).from, (b as Break).to]
          : []
    if (!from || !to || !ISO.test(from) || !ISO.test(to) || to < from) continue
    // Longer than the longest break: cut to it.
    const end = daysApart(from, to) >= MAX_BREAK_DAYS ? shiftDay(from, MAX_BREAK_DAYS - 1) : to
    out.push({ from, to: end })
  }
  return out.sort((a, b) => a.from.localeCompare(b.from))
}

/** A rhythm from anything saved (the device, the account, the agent), wrong values dropped. */
export function rhythmOf(raw: Partial<Record<keyof Rhythm, unknown>> | undefined | null): Rhythm {
  const r = raw ?? {}
  const per = Number(r.perWeek)
  const min = Number(r.minimum)
  return {
    mode: r.mode === 'weekly' || r.mode === 'free' ? r.mode : 'daily',
    ...(weekdays(r.writingDays) ? { writingDays: weekdays(r.writingDays) } : {}),
    perWeek:
      Number.isInteger(per) && per >= MIN_PER_WEEK && per <= MAX_PER_WEEK
        ? per
        : DEFAULT_RHYTHM.perWeek,
    ...(Number.isInteger(min) && min > 0 ? { minimum: min } : {}),
    forgive:
      r.forgive === undefined ? DEFAULT_RHYTHM.forgive : r.forgive === true || r.forgive === 'true',
    breaks: breaksOf(r.breaks),
  }
}

/**
 * The rhythm as the account keeps it: a flat object of plain values, as the editor settings are
 * (`writingDays` as "1,2,3", `breaks` as "2026-08-04..2026-08-17,…").
 */
export function rhythmToAccount(r: Rhythm): Record<string, string | number | boolean> {
  return {
    mode: r.mode,
    ...(r.writingDays?.length ? { writingDays: r.writingDays.join(',') } : {}),
    perWeek: r.perWeek,
    ...(r.minimum ? { minimum: r.minimum } : {}),
    forgive: r.forgive,
    ...(r.breaks.length ? { breaks: r.breaks.map((b) => `${b.from}..${b.to}`).join(',') } : {}),
  }
}

/** The break a day falls in, if any. */
export function breakOn(r: Pick<Rhythm, 'breaks'> | undefined, iso: string): Break | undefined {
  return r?.breaks.find((b) => b.from <= iso && iso <= b.to)
}

/** A day of the writer's week off (daily mode), or of a break: nothing is planned on it. */
export function isRestDay(r: Pick<Rhythm, 'writingDays' | 'breaks'>, iso: string): boolean {
  if (breakOn(r, iso)) return true
  return !!r.writingDays?.length && !r.writingDays.includes(day(iso).getDay())
}

/**
 * Whether a day counts: one word of the writer's own or one cut (revising is work on the book),
 * or, once they set a minimum, that many words of their own. Words from Shiro never count.
 */
export function counts(s: DayStats | undefined, r?: Pick<Rhythm, 'minimum'>): boolean {
  return r?.minimum ? ownWords(s) >= r.minimum : workedOn(s)
}

/**
 * The writing days of a writer who had them in their books, before the rhythm was theirs. Books
 * come most recently opened first: if every book that set writing days set the same ones, those;
 * otherwise the most recent book's; with none set, every day (none).
 */
export function writingDaysFromBooks(books: (number[] | undefined)[]): number[] | undefined {
  const set = books.map(weekdays).filter((d): d is number[] => !!d)
  if (!set.length) return undefined
  const first = set[0]!
  if (set.every((d) => d.join() === first.join())) return first
  return weekdays(books[0])
}

/** The first day of the week where the writer lives: 0 for Sunday, 1 for Monday. */
export function firstDayOf(locale: string | undefined): 0 | 1 {
  if (!locale) return 1
  try {
    const l = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number }
      weekInfo?: { firstDay: number }
    }
    // A language alone (no region) says little about the week: Monday, as Progress always drew it.
    if (!l.region) return 1
    const info = l.getWeekInfo?.() ?? l.weekInfo
    return info?.firstDay === 7 ? 0 : 1
  } catch {
    return 1
  }
}
