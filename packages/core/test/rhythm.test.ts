import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RHYTHM,
  counts,
  dailyTarget,
  dayRun,
  firstDayOf,
  forecast,
  longestDays,
  longestWeeks,
  rhythmOf,
  rhythmToAccount,
  shiftDay,
  streak,
  unitsBetween,
  weekOf,
  weekSummary,
  weeksBetween,
  weeksInARow,
  writingDaysFromBooks,
  writingRecords,
  type DayStats,
  type Rhythm,
} from '../src'

// 2026-11-02, 2026-11-09 and 2026-11-16 are Mondays.
const w = (n: number) => ({ added: n, removed: 0 })
const daily = (over: Partial<Rhythm> = {}): Rhythm => ({ ...DEFAULT_RHYTHM, ...over })
const weekly = (over: Partial<Rhythm> = {}): Rhythm => ({
  ...DEFAULT_RHYTHM,
  mode: 'weekly',
  ...over,
})

describe('the rhythm', () => {
  it('keeps only what makes sense, and goes to the account and back', () => {
    const r = rhythmOf({
      mode: 'weekly',
      writingDays: '1,3,5',
      perWeek: 9,
      minimum: -4,
      forgive: 'false',
      breaks: '2026-08-04..2026-08-17,nonsense,2026-09-10..2026-09-01',
    })
    expect(r).toEqual({
      mode: 'weekly',
      writingDays: [1, 3, 5],
      perWeek: 3,
      forgive: false,
      breaks: [{ from: '2026-08-04', to: '2026-08-17' }],
    })
    expect(rhythmOf(rhythmToAccount(r))).toEqual(r)
    expect(rhythmOf(undefined)).toEqual(DEFAULT_RHYTHM)
    // Writing freely is a rhythm of its own; anything unknown is every day.
    expect(rhythmOf({ mode: 'free' }).mode).toBe('free')
    expect(rhythmOf(rhythmToAccount(rhythmOf({ mode: 'free' }))).mode).toBe('free')
    expect(rhythmOf({ mode: 'monthly' }).mode).toBe('daily')
    // Every day is kept as none.
    expect(rhythmOf({ writingDays: [0, 1, 2, 3, 4, 5, 6] }).writingDays).toBeUndefined()
    // A break longer than 90 days is cut to 90.
    expect(rhythmOf({ breaks: '2026-01-01..2026-12-31' }).breaks[0]!.to).toBe('2026-03-31')
  })

  it('counts one word or one cut, or the minimum', () => {
    expect(counts(w(1))).toBe(true)
    expect(counts({ added: 0, removed: 30 })).toBe(true)
    expect(counts({ added: 50, removed: 0, ai: 50 })).toBe(false)
    expect(counts(undefined)).toBe(false)
    expect(counts(w(150), { minimum: 200 })).toBe(false)
    expect(counts({ added: 0, removed: 500 }, { minimum: 200 })).toBe(false)
    expect(counts(w(200), { minimum: 200 })).toBe(true)
  })

  it('takes writing days from the books it had them in', () => {
    expect(writingDaysFromBooks([undefined, [1, 2, 3, 4, 5], [5, 4, 3, 2, 1]])).toEqual([
      1, 2, 3, 4, 5,
    ])
    // They disagree: the most recently opened book's, here every day.
    expect(writingDaysFromBooks([undefined, [1, 2], [3, 4]])).toBeUndefined()
    expect(
      writingDaysFromBooks([
        [1, 2],
        [3, 4],
      ]),
    ).toEqual([1, 2])
    expect(writingDaysFromBooks([undefined, undefined])).toBeUndefined()
  })

  it('starts the week where the locale does', () => {
    expect(firstDayOf('en-US')).toBe(0)
    expect(firstDayOf('fr-FR')).toBe(1)
    expect(firstDayOf('en')).toBe(1)
    expect(firstDayOf(undefined)).toBe(1)
    expect(weekOf('2026-11-14')).toBe('2026-11-09')
    expect(weekOf('2026-11-14', 0)).toBe('2026-11-08')
    expect(weekOf('2026-11-08', 0)).toBe('2026-11-08')
  })
})

describe('the run of days', () => {
  it('forgives one missed writing day a week', () => {
    // Mon 9, Tue 10 missed, Wed 11, Thu 12.
    const days = { '2026-11-09': w(10), '2026-11-11': w(10), '2026-11-12': w(10) }
    expect(dayRun(days, '2026-11-12', daily())).toEqual({ days: 3, forgiven: ['2026-11-10'] })
    expect(dayRun(days, '2026-11-12', daily({ forgive: false })).days).toBe(2)
    // A second missed day in the same week ends it.
    const two = { '2026-11-09': w(10), '2026-11-12': w(10) }
    expect(dayRun(two, '2026-11-12', daily()).days).toBe(1)
    // Yesterday missed and today not yet written: forgiven, the run goes on; Tuesday, missed in
    // the same week, then ends it.
    expect(dayRun(days, '2026-11-14', daily())).toEqual({ days: 2, forgiven: ['2026-11-13'] })
    const thu = { '2026-11-09': w(10), '2026-11-10': w(10), '2026-11-11': w(10) }
    expect(dayRun(thu, '2026-11-13', daily())).toEqual({ days: 3, forgiven: ['2026-11-12'] })
  })

  it('passes over a break', () => {
    const days = { '2026-11-02': w(10), '2026-11-03': w(10), '2026-11-12': w(10) }
    const r = daily({ forgive: false, breaks: [{ from: '2026-11-04', to: '2026-11-11' }] })
    expect(dayRun(days, '2026-11-12', r).days).toBe(3)
    expect(dayRun(days, '2026-11-12', daily({ forgive: false })).days).toBe(1)
  })

  it('keeps the old rules when given writing days', () => {
    const days = { '2026-11-09': w(10), '2026-11-11': w(10) }
    expect(streak(days, '2026-11-11')).toBe(1)
    expect(streak(days, '2026-11-11', [1, 3, 5])).toBe(2)
  })

  it('counts with the minimum', () => {
    const days = { '2026-11-10': w(300), '2026-11-11': w(50) }
    expect(dayRun(days, '2026-11-11', daily({ forgive: false })).days).toBe(2)
    expect(dayRun(days, '2026-11-11', daily({ forgive: false, minimum: 200 })).days).toBe(1)
  })

  it('finds the longest run with the same rules', () => {
    const days = {
      '2026-11-02': w(1),
      '2026-11-03': w(1),
      '2026-11-05': w(1), // Wednesday 4 missed
      '2026-11-06': w(1),
      '2026-11-10': w(1),
    }
    expect(longestDays(days, daily())).toBe(4)
    expect(longestDays(days, daily({ forgive: false }))).toBe(2)
  })
})

describe('the run of weeks', () => {
  const sessions = (from: string, n: number): Record<string, DayStats> => {
    const out: Record<string, DayStats> = {}
    for (let i = 0; i < n; i++) out[shiftDay(from, i)] = w(100)
    return out
  }

  it('holds a week with the sessions planned', () => {
    const days = sessions('2026-11-02', 3)
    expect(weekSummary(days, '2026-11-02', weekly())).toEqual({
      from: '2026-11-02',
      sessions: 3,
      words: 300,
      onBreak: false,
      held: true,
    })
    expect(weekSummary(days, '2026-11-02', weekly({ perWeek: 4 })).held).toBe(false)
  })

  it('never ends the run in the current week', () => {
    const days = { ...sessions('2026-10-26', 3), ...sessions('2026-11-02', 3) }
    // Saturday 14, nothing yet this week.
    expect(weeksInARow(days, '2026-11-14', weekly())).toBe(2)
    expect(weeksInARow({ ...days, ...sessions('2026-11-09', 3) }, '2026-11-14', weekly())).toBe(3)
  })

  it('forgives one short week between two held ones, never two', () => {
    const held = { ...sessions('2026-10-19', 3), ...sessions('2026-11-02', 3) }
    // The week of 26 October had one session.
    const days = { ...held, '2026-10-27': w(10) }
    expect(weeksInARow(days, '2026-11-09', weekly())).toBe(2)
    expect(weeksInARow(days, '2026-11-09', weekly({ forgive: false }))).toBe(1)
    // Last week short, this one under way: kept for now.
    expect(weeksInARow(sessions('2026-10-26', 3), '2026-11-14', weekly())).toBe(1)
    // Two short weeks in a row end it.
    expect(weeksInARow(sessions('2026-10-19', 3), '2026-11-14', weekly())).toBe(0)
    expect(longestWeeks(days, '2026-11-14', weekly())).toBe(2)
  })

  it('passes over a week in a break', () => {
    const days = { ...sessions('2026-10-19', 3), ...sessions('2026-11-02', 3) }
    const r = weekly({ forgive: false, breaks: [{ from: '2026-10-26', to: '2026-10-30' }] })
    expect(weeksInARow(days, '2026-11-09', r)).toBe(2)
    expect(weeksBetween(days, '2026-10-19', '2026-11-02', r).map((s) => s.onBreak)).toEqual([
      false,
      true,
      false,
    ])
  })

  it('keeps records of both runs', () => {
    const days = { ...sessions('2026-10-19', 3), ...sessions('2026-11-02', 3) }
    const r = writingRecords(days, [], weekly(), '2026-11-14')
    expect(r.weeks).toBe(2)
    expect(r.streak).toBe(3)
  })
})

describe('the plan by unit', () => {
  it('spreads the words over the sessions left', () => {
    // Wednesday 11, one session this week already; deadline Sunday 22: 2 left this week, 3 next.
    const days = { '2026-11-09': w(500) }
    const r = weekly()
    expect(unitsBetween('2026-11-11', '2026-11-22', r, days)).toBe(5)
    expect(
      dailyTarget({ target: 10_000, deadline: '2026-11-22' }, 5_000, '2026-11-11', 0, {
        rhythm: r,
        days,
      }),
    ).toBe(1000)
    // Daily: writing days left, breaks planning nothing.
    const d = daily({ breaks: [{ from: '2026-11-12', to: '2026-11-13' }] })
    expect(unitsBetween('2026-11-11', '2026-11-15', d)).toBe(3)
  })

  it('forecasts in sessions for a weekly rhythm', () => {
    const days = {
      '2026-10-26': w(600),
      '2026-10-28': w(600),
      '2026-10-30': w(600),
      '2026-11-03': w(600),
      '2026-11-05': w(600),
      '2026-11-07': w(600),
    }
    const f = forecast(
      { target: 20_000, deadline: '2026-12-31' },
      10_000,
      days,
      '2026-11-09',
      weekly(),
    )!
    expect(f.unit).toBe('session')
    expect(f.pace).toBe(600)
    expect(f.plan).toEqual([])
    expect(f.weeks.map((x) => x.sessions)).toEqual([3, 3])
    // 17 sessions of 600 at 3 a week: the sixth week from now.
    expect(f.finish! > '2026-12-14' && f.finish! <= '2026-12-20').toBe(true)
    expect(f.ahead).toBeGreaterThan(0)
  })
})
