import { longestDays } from './goals'
import type { Rhythm } from './rhythm'
import type { Sprint } from './sprints'
import { localDay, ownWords, type DayStats } from './vault/vault'
import { longestWeeks, weekOf } from './week'

// What You › Progress reads from the daily tallies and the sprints: the writer's records, the next
// round number, when in the week and the day they write, and their pace in sprints.

const day = (iso: string) => new Date(`${iso}T12:00:00`)

/** Every day from `from` to `to`, both included, as YYYY-MM-DD. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = day(from); localDay(d) <= to; d.setDate(d.getDate() + 1)) out.push(localDay(d))
  return out
}

export interface WritingRecords {
  /** The day with the most of the writer's own words. */
  day: { date: string; words: number } | null
  /** The week (from its Monday) with the most. */
  week: { from: string; words: number } | null
  /** The longest run of days in a row (the daily rhythm's rules). */
  streak: number
  /** The longest run of held weeks (the weekly rhythm's rules). */
  weeks: number
  /** The fastest sprint of five minutes or more, in words an hour. */
  sprint: { at: string; perHour: number } | null
}

/**
 * The writer's records, from every day and sprint kept. Days count as the rhythm counts them; given
 * writing days instead of a rhythm, as before the rhythm (nothing forgiven, no breaks).
 */
export function writingRecords(
  days: Record<string, DayStats>,
  sprints: Sprint[] = [],
  rhythm?: Rhythm | number[],
  today = localDay(),
): WritingRecords {
  const r: Rhythm =
    rhythm && !Array.isArray(rhythm)
      ? rhythm
      : {
          mode: 'daily',
          perWeek: 3,
          forgive: false,
          breaks: [],
          ...(rhythm?.length ? { writingDays: rhythm } : {}),
        }
  let best: WritingRecords['day'] = null
  const weeks = new Map<string, number>()
  const wrote = Object.keys(days)
    .filter((k) => ownWords(days[k]) > 0)
    .sort()
  for (const k of wrote) {
    const w = ownWords(days[k])
    if (!best || w > best.words) best = { date: k, words: w }
    const from = weekOf(k, r.firstDay)
    weeks.set(from, (weeks.get(from) ?? 0) + w)
  }
  let week: WritingRecords['week'] = null
  for (const [from, words] of weeks) if (!week || words > week.words) week = { from, words }

  let sprint: WritingRecords['sprint'] = null
  for (const s of sprints) {
    if (s.seconds < 300) continue
    const perHour = Math.round((s.words * 3600) / s.seconds)
    if (!sprint || perHour > sprint.perHour) sprint = { at: s.at, perHour }
  }
  return {
    day: best,
    week,
    streak: longestDays(days, r),
    weeks: longestWeeks(days, today, r),
    sprint,
  }
}

const MILESTONES = [1_000, 5_000, 10_000, 25_000, 50_000, 75_000, 100_000]

/** The next round number of words past `words`: 1,000, 5,000, 10,000… then every 50,000. */
export function nextMilestone(words: number): number {
  for (const m of MILESTONES) if (words < m) return m
  return (Math.floor(words / 50_000) + 1) * 50_000
}

export interface HourGrid {
  /** Words by weekday (0 is Monday) and hour: seven rows of 24. */
  cells: number[][]
  /** Days whose tally has hours (kept since November 2026). */
  days: number
  /** The weekday (0 is Monday) and hour with the most words; null with none. */
  peak: { weekday: number; hour: number } | null
}

/** When in the week and the day the writer writes, from the days that kept hours. */
export function hourGrid(days: Record<string, DayStats>): HourGrid {
  const cells = Array.from({ length: 7 }, () => Array<number>(24).fill(0))
  let n = 0
  for (const [k, s] of Object.entries(days)) {
    if (!s.hours) continue
    n++
    const row = cells[(day(k).getDay() + 6) % 7]!
    s.hours.forEach((w, h) => (row[h] = (row[h] ?? 0) + w))
  }
  let peak: HourGrid['peak'] = null
  let most = 0
  cells.forEach((row, weekday) =>
    row.forEach((w, hour) => {
      if (w > most) {
        most = w
        peak = { weekday, hour }
      }
    }),
  )
  return { cells, days: n, peak }
}

/** Words an hour in each sprint of five minutes or more, oldest first. */
export function sprintPaces(sprints: Sprint[]): { at: string; perHour: number }[] {
  return sprints
    .filter((s) => s.seconds >= 300)
    .map((s) => ({ at: s.at, perHour: Math.round((s.words * 3600) / s.seconds) }))
    .sort((a, b) => a.at.localeCompare(b.at))
}
