import { describe, expect, it } from 'vitest'
import {
  bestMinute,
  lastNote,
  lastSentence,
  minuteCounts,
  reachedAt,
  sprintWeek,
  latestNote,
  suggestTarget,
  usualPace,
  MemoryFs,
  mergeSprints,
  readActivity,
  sprintBase,
  sprintPace,
  sprintTotals,
  sprintWords,
  Vault,
  type Sprint,
} from '../src'

const sprint = (at: string, words: number, seconds = 1500): Sprint => ({
  at,
  minutes: 25,
  seconds,
  words,
})

describe('sprint words', () => {
  it('counts only what was written after the sprint started', () => {
    const days = { '2026-10-30': { added: 400, removed: 50 } }
    const base = sprintBase(days, '2026-10-30')
    days['2026-10-30'] = { added: 700, removed: 80 }
    // 300 new words; the 30 cut do not take any off.
    expect(sprintWords(days, base)).toBe(300)
  })

  it('carries on past midnight', () => {
    const days: Record<string, { added: number; removed: number }> = {
      '2026-10-30': { added: 100, removed: 0 },
    }
    const base = sprintBase(days, '2026-10-30')
    days['2026-10-30'] = { added: 160, removed: 0 }
    days['2026-10-31'] = { added: 40, removed: 10 }
    expect(sprintWords(days, base)).toBe(100)
  })

  it('never goes below zero when the sprint is spent cutting', () => {
    const days = { '2026-10-30': { added: 10, removed: 0 } }
    const base = sprintBase(days, '2026-10-30')
    days['2026-10-30'] = { added: 10, removed: 200 }
    expect(sprintWords(days, base)).toBe(0)
  })

  it('starts from nothing on a day with no words yet', () => {
    const base = sprintBase({}, '2026-10-30')
    expect(base).toEqual({ day: '2026-10-30', added: 0, removed: 0, ai: 0 })
    expect(sprintWords({ '2026-10-30': { added: 12, removed: 2 } }, base)).toBe(12)
  })

  it('leaves out the words accepted from Shiro', () => {
    const days = { '2026-10-30': { added: 100, removed: 0, ai: 20 } }
    const base = sprintBase(days, '2026-10-30')
    days['2026-10-30'] = { added: 400, removed: 0, ai: 120 }
    expect(sprintWords(days, base)).toBe(200)
  })

  it('reads a base saved before Shiro’s words were counted', () => {
    const base = { day: '2026-10-30', added: 100, removed: 0 }
    expect(sprintWords({ '2026-10-30': { added: 150, removed: 0 } }, base)).toBe(50)
  })
})

describe('sprint totals', () => {
  it('gives the pace in words a minute', () => {
    expect(sprintPace(500, 1500)).toBe(20)
    expect(sprintPace(500, 0)).toBe(0)
  })

  it('adds up the sprints of a period and finds the best one', () => {
    const list = [
      sprint('2026-10-01T09:00:00', 300),
      sprint('2026-10-29T09:00:00', 600),
      sprint('2026-10-30T09:00:00', 450, 900),
    ]
    const all = sprintTotals(list)
    expect(all).toMatchObject({ count: 3, words: 1350, minutes: 65 })
    expect(all.best?.words).toBe(600)
    const recent = sprintTotals(list, '2026-10-29')
    expect(recent).toMatchObject({ count: 2, words: 1050, minutes: 40, pace: 26 })
    expect(sprintTotals([], '2026-10-29')).toMatchObject({ count: 0, pace: 0, best: null })
  })

  it('merges projects, the most recent first', () => {
    const a = [sprint('2026-10-01T09:00:00.000Z', 1)]
    const b = [sprint('2026-10-02T09:00:00.000Z', 2), sprint('2026-09-30T09:00:00.000Z', 3)]
    expect(mergeSprints([a, b]).map((s) => s.words)).toEqual([2, 1, 3])
  })
})

describe('sprint history', () => {
  it('is kept in .shiro/stats/sprints.json and read by Home', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', type: 'novel', language: 'en' })
    expect(await v.readSprints()).toEqual([])
    await v.addSprint(sprint('2026-10-30T09:00:00.000Z', 420))
    await v.addSprint({ ...sprint('2026-10-30T10:00:00.000Z', 80), target: 500 })
    expect((await v.readSprints()).map((s) => s.words)).toEqual([420, 80])
    expect(await fs.exists('.shiro/stats/sprints.json')).toBe(true)
    expect((await readActivity(fs)).sprints).toHaveLength(2)
  })

  it('reads a damaged file as no sprints', async () => {
    const fs = new MemoryFs({ '.shiro/stats/sprints.json': '{nope' })
    const v = await Vault.open(fs)
    expect(await v.readSprints()).toEqual([])
    expect((await readActivity(fs)).sprints).toEqual([])
  })
})

describe('usual pace', () => {
  const sp = (words: number, minutes: number) => ({
    at: '2026-10-01T10:00:00.000Z',
    minutes,
    seconds: minutes * 60,
    words,
  })
  it('waits for three sprints of five minutes or more', () => {
    expect(usualPace([sp(500, 25), sp(400, 25)])).toBeNull()
    // A two-minute sprint does not count.
    expect(usualPace([sp(500, 25), sp(400, 25), sp(200, 2)])).toBeNull()
    expect(usualPace([sp(500, 25), sp(400, 25), sp(600, 25)])).toBe(20)
  })
  it('suggests a target rounded to fifty', () => {
    expect(suggestTarget(22, 25)).toBe(550)
    expect(suggestTarget(1, 10)).toBe(50)
  })
})

describe('notes for next time', () => {
  it('keeps the last note left on each scene', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', type: 'novel', language: 'en' })
    const a = {
      at: '2026-10-01T10:00:00.000Z',
      minutes: 25,
      seconds: 1500,
      words: 300,
      scene: 'S1',
    }
    const b = {
      at: '2026-10-02T10:00:00.000Z',
      minutes: 25,
      seconds: 1500,
      words: 200,
      scene: 'S2',
    }
    await v.addSprint(a)
    await v.addSprint(b)
    await v.noteSprint(a.at, '  Mara opens the cabin. Not the dog yet.  ')
    const list = await v.readSprints()
    expect(lastNote(list, 'S1')).toEqual({
      note: 'Mara opens the cabin. Not the dog yet.',
      at: a.at,
    })
    expect(lastNote(list, 'S2')).toBeNull()
    expect(latestNote(list)).toMatchObject({ scene: 'S1' })
    await v.noteSprint(a.at, '')
    expect(lastNote(await v.readSprints(), 'S1')).toBeNull()
  })
})

describe('sprint minutes', () => {
  it('turns the count at each minute into words a minute, never below zero', () => {
    expect(minuteCounts([10, 25, 20, 40], 52)).toEqual([10, 15, 0, 15, 12])
    expect(minuteCounts([], 7)).toEqual([7])
  })

  it('finds the best minute and when the target fell', () => {
    expect(bestMinute([3, 8, 6, 0, 9, 7])).toEqual({ index: 4, words: 9 })
    expect(bestMinute([0, 0])).toBeNull()
    // 248 words by the end of minute 8; the last 2 of 34 come early in minute 9.
    const per = [22, 30, 35, 28, 31, 40, 33, 29, 34, 30]
    expect(reachedAt(per, 250)).toBe(484)
    expect(reachedAt([3, 8], 250)).toBeNull()
  })
})

describe('last sentence', () => {
  it('gives the last sentence as plain text', () => {
    const md =
      '# Low Tide\n\nThe gulls came in. He went down for his *coat*.\n\nThen he {++opened++} the door'
    expect(lastSentence(md)).toBe('Then he opened the door')
    expect(lastSentence('He said "go." She went.{>>check<<}')).toBe('She went.')
    expect(lastSentence('')).toBe('')
  })

  it('keeps the end of a long sentence', () => {
    const s = lastSentence(`${'word '.repeat(80)}end.`, 40)
    expect(s.startsWith('…')).toBe(true)
    expect(s.endsWith('end.')).toBe(true)
    expect(s.length).toBeLessThanOrEqual(40)
  })
})

describe('sprint week', () => {
  it('lays the last seven days out, oldest first, with each day’s sprints', () => {
    const at = (d: string, h = 10) => new Date(2026, 10, Number(d), h).toISOString()
    const week = sprintWeek(
      [
        sprint(at('14'), 50),
        sprint(at('16'), 120),
        sprint(at('22', 9), 300),
        sprint(at('22', 21), 80),
      ],
      '2026-11-22',
    )
    expect(week.map((d) => d.day)).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
    ])
    expect(week[0]!.words).toEqual([120])
    expect(week[6]!.words).toEqual([300, 80])
  })
})
