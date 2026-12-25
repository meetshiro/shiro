import { describe, expect, it } from 'vitest'
import {
  daysBetween,
  hourGrid,
  mergeDays,
  nextMilestone,
  sprintPaces,
  writingRecords,
} from '../src'

describe('writing records', () => {
  const days = {
    '2026-10-05': { added: 300, removed: 0 }, // Monday
    '2026-10-06': { added: 900, removed: 0, ai: 200 },
    '2026-10-07': { added: 100, removed: 0 },
    '2026-10-12': { added: 50, removed: 0 }, // next Monday
    '2026-10-13': { added: 0, removed: 40 },
  }

  it('finds the best day, week and run of days', () => {
    const r = writingRecords(days)
    expect(r.day).toEqual({ date: '2026-10-06', words: 700 })
    expect(r.week).toEqual({ from: '2026-10-05', words: 1100 })
    expect(r.streak).toBe(3)
  })

  it('skips rest days inside a run', () => {
    const r = writingRecords(
      { '2026-10-09': { added: 10, removed: 0 }, '2026-10-12': { added: 10, removed: 0 } },
      [],
      [1, 2, 3, 4, 5],
    )
    expect(r.streak).toBe(2)
  })

  it('finds the fastest sprint of five minutes or more', () => {
    const sprints = [
      { at: '2026-10-01T09:00:00Z', minutes: 10, seconds: 600, words: 300 },
      { at: '2026-10-02T09:00:00Z', minutes: 1, seconds: 60, words: 100 },
      { at: '2026-10-03T09:00:00Z', minutes: 25, seconds: 1500, words: 500 },
    ]
    expect(writingRecords({}, sprints).sprint).toEqual({
      at: '2026-10-01T09:00:00Z',
      perHour: 1800,
    })
    expect(sprintPaces(sprints).map((s) => s.perHour)).toEqual([1800, 1200])
  })

  it('names the next round number', () => {
    expect(nextMilestone(0)).toBe(1_000)
    expect(nextMilestone(8_928)).toBe(10_000)
    expect(nextMilestone(100_000)).toBe(150_000)
  })

  it('lists the days of a period', () => {
    expect(daysBetween('2026-10-30', '2026-11-02')).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ])
  })
})

describe('hours', () => {
  it('adds hours across books and lays them out by weekday', () => {
    const a = Array<number>(24).fill(0)
    a[9] = 200
    const b = Array<number>(24).fill(0)
    b[9] = 50
    b[21] = 10
    const merged = mergeDays([
      { '2026-10-06': { added: 200, removed: 0, hours: a } },
      { '2026-10-06': { added: 60, removed: 0, hours: b } },
    ])
    expect(merged['2026-10-06']!.hours![9]).toBe(250)
    const g = hourGrid({ ...merged, '2026-10-07': { added: 5, removed: 0 } })
    expect(g.days).toBe(1)
    expect(g.cells[1]![9]).toBe(250) // Tuesday
    expect(g.peak).toEqual({ weekday: 1, hour: 9 })
  })
})
