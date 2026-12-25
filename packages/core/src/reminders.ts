import { breakOn, counts, isRestDay, shiftDay, type Rhythm } from './rhythm'
import type { DayStats } from './vault/vault'
import { daysOfWeek, weekOf, weekSummary } from './week'

// The writer's reminders (docs/goals, "Reminders"): kept on one device, planned a week ahead from
// the rhythm and the days, and planned again after every session, every change and every break.

export interface ReminderPrefs {
  /** The writing-time reminder, at the writer's hour. Off until the writer turns it on. */
  writingTime: boolean
  /** Weekly rhythm: the days to remind on, 0 is Sunday. Daily rhythms remind on writing days. */
  days: number[]
  /** The writer's hour, "HH:MM", local time. */
  hour: string
  /** Weekly rhythm: Thursday at the writer's hour, while the week can still hold. Needs the hour. */
  midweek: boolean
  /** No reminder from this hour… */
  quietFrom: string
  /** …to this one, unless the writer's hour falls inside. */
  quietTo: string
  /** After three reminders in a row with no session, ask whether to change the hour or stop. */
  turnDown: boolean
}

export const DEFAULT_REMINDERS: ReminderPrefs = {
  writingTime: false,
  days: [],
  hour: '09:00',
  midweek: true,
  quietFrom: '21:00',
  quietTo: '08:00',
  turnDown: true,
}

/** Reminders in a row with no session after them before Shiro asks about the hour. */
export const IGNORED_BEFORE_ASKING = 3

export type ReminderKind = 'writing' | 'midweek'

export interface PlannedReminder {
  /** The day, YYYY-MM-DD. */
  day: string
  /** Local time, "HH:MM". */
  time: string
  kind: ReminderKind
}

const HOUR = /^([01]\d|2[0-3]):([0-5]\d)$/
const minutes = (hm: string) => {
  const m = HOUR.exec(hm)
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0
}

/** A reminder's preferences from anything saved, wrong values back to the defaults. */
export function reminderPrefsOf(raw: Partial<Record<keyof ReminderPrefs, unknown>> | undefined) {
  const r = raw ?? {}
  const hm = (v: unknown, d: string) => (typeof v === 'string' && HOUR.test(v) ? v : d)
  const days = Array.isArray(r.days)
    ? [...new Set(r.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort()
    : DEFAULT_REMINDERS.days
  return {
    writingTime: r.writingTime === true,
    days,
    hour: hm(r.hour, DEFAULT_REMINDERS.hour),
    midweek: r.midweek !== false,
    quietFrom: hm(r.quietFrom, DEFAULT_REMINDERS.quietFrom),
    quietTo: hm(r.quietTo, DEFAULT_REMINDERS.quietTo),
    turnDown: r.turnDown !== false,
  } satisfies ReminderPrefs
}

/** Whether a time falls in the quiet hours (which may run over midnight). */
export function inQuiet(p: Pick<ReminderPrefs, 'quietFrom' | 'quietTo'>, time: string): boolean {
  const t = minutes(time)
  const from = minutes(p.quietFrom)
  const to = minutes(p.quietTo)
  if (from === to) return false
  return from < to ? t >= from && t < to : t >= from || t < to
}

/**
 * The reminders of the next `ahead` days, today first, later than `now` ("HH:MM" on `today`). At
 * most one a day; none on a day that already counts, during a break, or in the quiet hours unless
 * the writer's hour is in them (every reminder here comes at the writer's hour).
 */
export function planReminders(
  prefs: ReminderPrefs,
  rhythm: Rhythm,
  days: Record<string, DayStats>,
  today: string,
  now: string,
  ahead = 7,
): PlannedReminder[] {
  const out: PlannedReminder[] = []
  // The midweek line comes at the writer's hour too: nothing without one.
  if (!prefs.writingTime) return out
  // Writing freely: nothing to keep, so nothing to remind of.
  if (rhythm.mode === 'free') return out
  const weekly = rhythm.mode === 'weekly'
  for (let i = 0; i < ahead; i++) {
    const day = shiftDay(today, i)
    if (i === 0 && minutes(prefs.hour) <= minutes(now)) continue
    if (breakOn(rhythm, day)) continue
    if (counts(days[day], rhythm)) continue
    const weekday = new Date(`${day}T12:00:00`).getDay()
    // One a day: the midweek line says more than the plain reminder, so it goes first.
    if (weekly && prefs.midweek && weekday === 4 && midweekCan(rhythm, days, day)) {
      out.push({ day, time: prefs.hour, kind: 'midweek' })
      continue
    }
    const due = weekly ? prefs.days.includes(weekday) : !isRestDay(rhythm, day)
    if (due) out.push({ day, time: prefs.hour, kind: 'writing' })
  }
  return out
}

/**
 * Whether the midweek line belongs on `day` (a Thursday): the week has not held, and enough days
 * are left, that day included and breaks left out, for it still to.
 */
function midweekCan(r: Rhythm, days: Record<string, DayStats>, day: string): boolean {
  const from = weekOf(day, r.firstDay)
  const s = weekSummary(days, from, r)
  if (s.held || s.onBreak) return false
  const left = daysOfWeek(from).filter((d) => d >= day && !breakOn(r, d)).length
  return r.perWeek - s.sessions <= left
}
