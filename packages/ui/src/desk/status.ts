import { dailyTarget, localDay, netWords, type DayStats, type Rhythm } from '@shiro/core'
import type { HomeProject, WriterRun } from '../stores/writer'
import { SPRINT_MINUTES, type SprintPlan } from '../stores/sprint'
import type { DeskTray } from './types'

// What the tray says (docs/desk, section 6). Made here, from what Home reads, and sent to the
// shell as finished lines: the shell counts nothing, so the tray cannot disagree with Home.

/**
 * Today's word goal as Home's Today card shows it: the target of the book worked on last, for a
 * writing day or, in a weekly rhythm, a session. Zero when the writer set none.
 */
export function todayGoal(
  items: HomeProject[],
  days: Record<string, DayStats>,
  rhythm: Rhythm,
): number {
  const p = items[0]
  if (!p) return 0
  // The book's words at the start of the day: today's final change taken off.
  const net = Math.max(0, netWords(p.activity.days[localDay()]))
  return dailyTarget(p.activity.goals, p.summary.words, localDay(), net, { rhythm, days })
}

export interface TrayFacts {
  /** The writer's own words today, across books. */
  today: number
  goal: number
  run: WriterRun
  rhythm: Rhythm
  /** On a break today. */
  away: boolean
  /** The sprint plan last used on this device, when there is one. */
  plan: SprintPlan | null
}

type T = (key: string, named?: Record<string, unknown>, plural?: number) => string
type N = (value: number) => string

/** The tray's lines in the writer's language. `n` writes a count as the app does. */
export function trayText(f: TrayFacts, t: T, n: N): DeskTray {
  const weekly = f.rhythm.mode === 'weekly'
  const sessions = f.run.week.sessions
  const today = f.away
    ? t('rhythm.home.onBreak')
    : weekly
      ? t('desk.tray.sessions', { done: n(sessions), n: n(f.rhythm.perWeek) })
      : f.goal > 0
        ? t('desk.tray.wordsOf', { done: n(f.today), goal: n(f.goal) })
        : t('desk.tray.words', { n: n(f.today) }, f.today)
  const run = !f.run.n
    ? ''
    : weekly
      ? t('desk.tray.weeks', { n: n(f.run.weeks) }, f.run.weeks)
      : t('desk.tray.days', { n: n(f.run.days.days) }, f.run.days.days)
  const title = f.away
    ? ''
    : weekly
      ? `${n(sessions)}/${n(f.rhythm.perWeek)}`
      : f.goal > 0
        ? `${n(f.today)}/${n(f.goal)}`
        : n(f.today)
  const last = f.plan
    ? f.plan.target
      ? t('desk.tray.minutesTarget', { n: n(f.plan.minutes), words: n(f.plan.target) })
      : t('desk.tray.minutes', { n: n(f.plan.minutes) })
    : null
  return {
    title,
    status: [today, run].filter(Boolean).join(' · '),
    capture: t('desk.tray.capture'),
    voice: t('desk.tray.voice'),
    sprint: t('desk.tray.sprint'),
    sprints: [
      ...(last ? [{ id: 'last', text: t('desk.tray.last', { plan: last }) }] : []),
      ...SPRINT_MINUTES.map((m) => ({ id: String(m), text: t('desk.tray.minutes', { n: n(m) }) })),
    ],
    pause: t('desk.tray.pause'),
    open: t('desk.tray.open'),
    quit: t('desk.tray.quit'),
  }
}
