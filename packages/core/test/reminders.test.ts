import { describe, expect, it } from 'vitest'
import {
  DEFAULT_REMINDERS,
  DEFAULT_RHYTHM,
  inQuiet,
  planReminders,
  reminderPrefsOf,
  type Rhythm,
} from '../src'

// 2026-11-09 is a Monday; 2026-11-12 a Thursday.
const w = (n: number) => ({ added: n, removed: 0 })
const on = { ...DEFAULT_REMINDERS, writingTime: true, hour: '07:00' }
const weekly = (over: Partial<Rhythm> = {}): Rhythm => ({
  ...DEFAULT_RHYTHM,
  mode: 'weekly',
  ...over,
})

describe('reminders', () => {
  it('keeps only what makes sense', () => {
    expect(reminderPrefsOf({ hour: '25:00', days: [1, 1, 9, 3], writingTime: 'yes' })).toEqual({
      ...DEFAULT_REMINDERS,
      days: [1, 3],
    })
  })

  it('knows the quiet hours, over midnight too', () => {
    expect(inQuiet(DEFAULT_REMINDERS, '22:30')).toBe(true)
    expect(inQuiet(DEFAULT_REMINDERS, '07:59')).toBe(true)
    expect(inQuiet(DEFAULT_REMINDERS, '08:00')).toBe(false)
    expect(inQuiet({ quietFrom: '13:00', quietTo: '14:00' }, '13:30')).toBe(true)
  })

  it('reminds on writing days, once a day, never on a day that counts or in a break', () => {
    const r = {
      ...DEFAULT_RHYTHM,
      writingDays: [1, 2, 3, 4, 5],
      breaks: [{ from: '2026-11-12', to: '2026-11-12' }],
    }
    const plan = planReminders(on, r, { '2026-11-10': w(5) }, '2026-11-09', '06:00')
    expect(plan.map((p) => p.day)).toEqual(['2026-11-09', '2026-11-11', '2026-11-13'])
    expect(plan.every((p) => p.time === '07:00' && p.kind === 'writing')).toBe(true)
    // Past the hour today: from tomorrow.
    expect(planReminders(on, r, {}, '2026-11-09', '07:00')[0]!.day).toBe('2026-11-10')
    // Off: nothing.
    expect(planReminders(DEFAULT_REMINDERS, r, {}, '2026-11-09', '06:00')).toEqual([])
    // Writing freely: no reminders, even with an hour set.
    expect(planReminders(on, { ...r, mode: 'free' }, {}, '2026-11-09', '06:00')).toEqual([])
  })

  it('reminds weekly writers on the days they picked, with the midweek line on Thursday', () => {
    const prefs = { ...on, days: [1, 3] }
    const plan = planReminders(prefs, weekly(), {}, '2026-11-09', '06:00')
    expect(plan).toEqual([
      { day: '2026-11-09', time: '07:00', kind: 'writing' },
      { day: '2026-11-11', time: '07:00', kind: 'writing' },
      { day: '2026-11-12', time: '07:00', kind: 'midweek' },
    ])
    // The week already held: no midweek line.
    const held = { '2026-11-09': w(1), '2026-11-10': w(1), '2026-11-11': w(1) }
    expect(
      planReminders(prefs, weekly(), held, '2026-11-12', '06:00').some((p) => p.kind === 'midweek'),
    ).toBe(false)
    // Too few days left to hold it: no midweek line either.
    expect(planReminders(prefs, weekly({ perWeek: 5 }), {}, '2026-11-12', '06:00')[0]!.kind).toBe(
      'writing',
    )
  })
})
