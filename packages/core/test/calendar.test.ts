import { describe, expect, it } from 'vitest'
import {
  axisYear,
  BUILTIN_FACT_TYPES,
  buildStoryData,
  dateOfDay,
  dayIndex,
  daysBeforeYear,
  daysInYear,
  entryValueAt,
  eraOf,
  familyTree,
  formatDate,
  formatStoryTime,
  fromMinutes,
  gregorian,
  isLeapYear,
  lookups,
  MemoryFs,
  moonOn,
  parseCalendar,
  parseDate,
  parseDuration,
  parseRelationVocab,
  parseStoryTime,
  readQuery,
  relationMap,
  relationTypeOf,
  runQuery,
  seasonOf,
  timeline,
  UNIX_EPOCH_DAY,
  Vault,
  weekdayOf,
  World,
  type Calendar,
  type StoryEntry,
} from '../src'

// The spec's example calendar (docs/analysis 18.1).
const RECKONING = {
  type: 'calendar',
  day: { hours: 24, minutes: 60 },
  week: ['Moonday', 'Ashday', 'Tideday', 'Thornday', 'Starday', 'Restday'],
  months: [
    { name: 'Frostmoon', days: 30 },
    { name: 'Thaw', days: 31 },
    { name: 'Seedfall', days: 30, leap_days: 1 },
  ],
  leap_years: { every: 4, except: 100, unless: 400 },
  start: { weekday: 'Moonday' },
  eras: [
    { name: 'Before the Reckoning', short: 'BR', backwards: true },
    { name: 'After the Reckoning', short: 'AR', first_year: 1 },
  ],
  moons: [
    { name: 'Sel', cycle: 29.53, full: 3 },
    { name: 'Vash', cycle: 11, full: 0 },
  ],
  seasons: [
    { name: 'Winter', starts: { month: 'Frostmoon', day: 1 } },
    { name: 'Spring', starts: { month: 'Seedfall', day: 10 } },
  ],
  format: '{day} {month} {year} {era}',
  formats: ['{day} {month} {year}', '{month} {day}, {year} {era}'],
}

const cal = (): Calendar => {
  const r = parseCalendar(RECKONING, 'The Reckoning', 'CAL1')
  expect(r.problems).toEqual([])
  return r.calendar!
}

describe('calendars (docs/analysis 18)', () => {
  it('reads the entry, with leap years, eras, weeks, moons and seasons', () => {
    const c = cal()
    expect(c.months.map((m) => m.days)).toEqual([30, 31, 30])
    expect(isLeapYear(c, 4)).toBe(true)
    expect(isLeapYear(c, 100)).toBe(false)
    expect(isLeapYear(c, 400)).toBe(true)
    expect(daysInYear(c, 3)).toBe(91)
    expect(daysInYear(c, 4)).toBe(92)
    // Days before a year agree with counting year by year, across a century rule.
    let n = 0
    for (let y = 1; y < 405; y++) n += daysInYear(c, y)
    expect(daysBeforeYear(c, 405)).toBe(n)
    expect(dayIndex(c, { year: 1, month: 0, day: 1 })).toBe(0)
    expect(dateOfDay(c, 91)).toEqual({ year: 2, month: 0, day: 1 })
    // Axis year 0 is a leap year by the 400 rule.
    expect(dateOfDay(c, -1)).toEqual({ year: 0, month: 2, day: 31 })
    expect(weekdayOf(c, 0)).toBe('Moonday')
    expect(weekdayOf(c, 7)).toBe('Ashday')
    // 1 BR is the year before 1 AR.
    expect(eraOf(c, 0)).toMatchObject({ era: { short: 'BR' }, year: 1 })
    expect(eraOf(c, 12)).toMatchObject({ era: { short: 'AR' }, year: 12 })
    expect(axisYear(c, c.eras[0]!, 3)).toBe(-2)
    // Sel is full on day 3 of year 1; Vash on day 0, then every 11 days.
    expect(moonOn(c.moons[0]!, 3).phase).toBe('full')
    expect(moonOn(c.moons[1]!, 11).phase).toBe('full')
    expect(moonOn(c.moons[1]!, 5).phase).toBe('new')
    expect(seasonOf(c, { year: 1, month: 2, day: 12 })?.name).toBe('Spring')
    expect(seasonOf(c, { year: 1, month: 1, day: 3 })?.name).toBe('Winter')
  })

  it('writes and reads dates in its formats, leaving out the era or the year', () => {
    const c = cal()
    expect(formatDate(c, { year: 12, month: 1, day: 4 })).toBe('4 Thaw 12 AR')
    expect(parseDate(c, '4 Thaw 12 AR')).toMatchObject({ year: 12, month: 1, day: 4 })
    expect(parseDate(c, 'Thaw 4, 3 BR')).toMatchObject({ year: -2, month: 1, day: 4 })
    // Without the era: the last era. Without the year: the year of the scene before.
    expect(parseDate(c, '4 Thaw 12')).toMatchObject({ year: 12 })
    expect(parseDate(c, '4 Thaw')).toBeNull()
    expect(parseDate(c, '4 Thaw', { year: 7 })).toMatchObject({ year: 7 })
    // Seedfall has 31 days only in a leap year.
    expect(parseDate(c, '31 Seedfall 3 AR')).toBeNull()
    expect(parseDate(c, '31 Seedfall 4 AR')).toMatchObject({ day: 31 })
    expect(parseDate(c, '4 Thaw 12 AR 08:30')).toMatchObject({ hour: 8, minute: 30, timed: true })
  })

  it('makes story times, durations and the timeline work in the calendar', async () => {
    const c = cal()
    const t = parseStoryTime('4 Thaw 12 AR, dawn', { calendar: c })!
    expect(t).toMatchObject({ kind: 'calendar', timed: true, part: 'dawn' })
    expect(fromMinutes(c, t.start)).toMatchObject({ year: 12, month: 1, day: 4, hour: 6 })
    expect(formatStoryTime(t, 'en', c)).toBe('4 Thaw 12 AR, dawn')
    // ISO and Day N still read when no format matches.
    expect(parseStoryTime('Day 3', { calendar: c })?.kind).toBe('day')
    expect(parseDuration('2d', c)).toBe(2880)

    const scene = (id: string, time: string) =>
      `---\nid: ${id}\ntype: scene\nstory_time: ${time}\n---\n\nText.\n`
    const v = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({
          id: 'B',
          title: 'B',
          type: 'novel',
          language: 'en',
        }),
        'Manuscript/01 A.md': scene('S1', '4 Thaw 12 AR'),
        'Manuscript/02 B.md': scene('S2', '6 Thaw'),
        'Manuscript/03 C.md': scene('S3', '1 Frostmoon 12 AR'),
      }),
    )
    v.calendar = c
    const tl = timeline(v, 'pov', '-')
    expect(tl.kind).toBe('calendar')
    // The second scene's year comes from the first; story order puts Frostmoon first.
    const blocks = tl.lanes[0]!.blocks.map((b) => b.id)
    expect(blocks).toEqual(['S3', 'S1', 'S2'])
    const d = buildStoryData({
      books: [{ vault: v }],
      entries: [
        {
          id: 'E1',
          name: 'Ilse',
          kind: 'character',
          aliases: [],
          data: { born: '5 Thaw 1 AR' },
        } as StoryEntry,
      ],
      types: [...BUILTIN_FACT_TYPES],
    })
    expect(lookups(d).order('story').scenes).toEqual(['S3', 'S1', 'S2'])
    // Ages from born, in the calendar: not yet 11 on 4 Thaw 12, 11 on 6 Thaw 12.
    const ilse = d.entries[0]!
    expect(entryValueAt(d, ilse, 'age', 'S1')).toBe(10)
    expect(entryValueAt(d, ilse, 'age', 'S2')).toBe(11)
  })

  it('has the Gregorian calendar for ISO books', () => {
    const g = gregorian()
    expect(dateOfDay(g, UNIX_EPOCH_DAY)).toEqual({ year: 1970, month: 0, day: 1 })
    expect(weekdayOf(g, UNIX_EPOCH_DAY)).toBe('Thursday')
    expect(weekdayOf(gregorian('hi'), UNIX_EPOCH_DAY)).toBe('गुरुवार')
    expect(weekdayOf(gregorian('ja'), UNIX_EPOCH_DAY)).toBe('木曜日')
    const ja = gregorian('ja')
    expect(formatDate(ja, { year: 2024, month: 2, day: 3 })).toBe('2024年3月3日')
    expect(parseDate(ja, '2024年12月1日')).toMatchObject({ year: 2024, month: 11, day: 1 })
    expect(parseDate(ja, '3月12日', { year: 2000 })).toMatchObject({
      year: 2000,
      month: 2,
      day: 12,
    })
    const hi = gregorian('hi')
    expect(formatDate(hi, { year: 2024, month: 2, day: 3 })).toBe('3 मार्च 2024')
    expect(parseDate(hi, '3 मार्च 2024')).toMatchObject({ year: 2024, month: 2, day: 3 })
  })

  it('names what it cannot read', () => {
    const r = parseCalendar({ months: [{ name: 'A' }], leap_years: { rule: 'year ** 2' } })
    expect(r.calendar).toBeNull()
    expect(r.problems).toEqual([
      'months: month 1 needs a name and days',
      'months: a calendar needs months',
      'leap_years: Shiro cannot read the rule "year ** 2"',
    ])
    const ok = parseCalendar({
      months: [{ name: 'A', days: 10, leap_days: 1 }],
      leap_years: { rule: 'year % 7 = 0 and not (year % 49 = 0)' },
    }).calendar!
    expect(isLeapYear(ok, 14)).toBe(true)
    expect(isLeapYear(ok, 49)).toBe(false)
  })
})

describe('relations and the tree (docs/analysis 17)', () => {
  async function family() {
    const w = await World.open(new MemoryFs(), 'World')
    const ada = await w.create('character', 'Ada', {})
    const bran = await w.create('character', 'Bran', {})
    const cal = await w.create('character', 'Cal', { born: '3 Thaw 2 AR' })
    const dora = await w.create('character', 'Dora', { born: '1 Thaw 1 AR' })
    const eli = await w.create('character', 'Eli', { born: 'book:B3' })
    await w.update(ada.id, {
      relations: [
        { to: '[[Bran]]', kind: 'married to' },
        { to: '[[Cal]]', kind: 'mother of' },
        { to: '[[Dora]]', kind: 'mother of' },
      ],
    })
    await w.update(bran.id, { relations: [{ to: '[[Ada]]', kind: 'married to' }] })
    await w.update(cal.id, { relations: [{ to: '[[Ada]]', kind: 'child of' }] })
    await w.update(dora.id, {
      relations: [{ to: '[[Eli]]', kind: 'mère de', from: 'book:B3', until: 'book:B4' }],
    })
    return { w, ada: ada.id, bran: bran.id, cal: cal.id, dora: dora.id, eli: eli.id }
  }

  it('types labels and draws a relation and its inverse once', async () => {
    const f = await family()
    const vocab = parseRelationVocab({
      labels: [{ label: 'sworn to', type: 'serves', inverse: 'holds the oath of' }, { label: 'x' }],
    })
    expect(relationTypeOf(vocab, 'Sworn to')).toBe('serves')
    expect(relationTypeOf(vocab, 'x')).toBe('other')
    expect(relationTypeOf(vocab, 'mère de')).toBe('parent')
    const map = relationMap(f.w, { vocab })
    const cal = map.edges.filter((e) => [e.from, e.to].includes(f.cal))
    expect(cal).toHaveLength(1)
    expect(cal[0]).toMatchObject({
      kind: 'mother of',
      back: 'child of',
      mutual: true,
      type: 'parent',
    })
  })

  it('lays out generations, couples and an unknown parent, and hides what is later', async () => {
    const f = await family()
    const rank = (p: string) => ({ 'book:B1': 0, 'book:B3': 2, 'book:B4': 3 })[p] ?? null
    const all = relationMap(f.w, { rank, now: 2 })
    const tree = familyTree(all, { born: (id) => (id === f.dora ? 1 : id === f.cal ? 2 : null) })
    const at = (id: string) => tree.people.find((p) => p.id === id)!
    expect(at(f.ada).generation).toBe(0)
    expect(at(f.bran).generation).toBe(0)
    expect(at(f.dora).generation).toBe(1)
    expect(at(f.eli).generation).toBe(2)
    // Siblings by born: Dora before Cal.
    expect(at(f.dora).x).toBeLessThan(at(f.cal).x)
    expect(tree.couples).toEqual([
      { a: [f.ada, f.bran].sort()[0], b: [f.ada, f.bran].sort()[1], type: 'spouse' },
    ])
    // Eli's father is unknown: an empty slot beside Dora.
    expect(tree.slots.map((s) => s.beside)).toEqual([f.dora])
    // As of book 1, Dora is not yet Eli's mother; with Eli hidden, he is off the tree.
    const early = familyTree(relationMap(f.w, { rank, now: 0 }), { hide: new Set([f.eli]) })
    expect(early.people.map((p) => p.id)).not.toContain(f.eli)
    // Folding Ada folds her children and theirs.
    const folded = familyTree(all, { folded: new Set([f.ada]) })
    expect(folded.people.map((p) => p.id).sort()).toEqual([f.ada, f.bran].sort())
  })

  it('answers queries over relations as of a position', async () => {
    const f = await family()
    const v = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({
          id: 'B3',
          title: 'B3',
          type: 'novel',
          language: 'en',
        }),
        'Manuscript/01 A.md': '---\nid: S1\ntype: scene\n---\n\nText.\n',
      }),
    )
    const d = buildStoryData({
      books: [{ vault: v }],
      entries: f.w.list().map((e) => ({
        id: e.id,
        name: e.name,
        kind: e.kind,
        aliases: e.aliases,
        data: e.data,
      })),
      types: [...BUILTIN_FACT_TYPES],
    })
    const parents = runQuery(d, readQuery('relations parent', {})!)
    expect(parents.items.length).toBe(3)
    const now = runQuery(d, readQuery('relations parent as of S1', {})!)
    expect(now.items.length).toBe(3)
  })
})
