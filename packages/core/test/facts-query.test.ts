import { describe, expect, it } from 'vitest'
import {
  addStep,
  buildOrder,
  buildStoryData,
  factAt,
  factAtPosition,
  factTypes,
  filterToQuery,
  holds,
  MemoryFs,
  parseCondition,
  parseFactType,
  parseQuery,
  queryText,
  removeStep,
  runQuery,
  setFactAt,
  Vault,
  World,
  type StoryEntry,
  type StoryIndex,
} from '../src'

const scene = (id: string, body: string, extra = '') =>
  `---\nid: ${id}\ntype: scene\n${extra}---\n\n${body}\n`

/** Two books of a series, the index Shiro builds from them. */
const INDEX: StoryIndex = {
  books: [
    {
      id: 'B1',
      title: 'One',
      scenes: [
        { id: 'S11', title: 'Arrival' },
        { id: 'S12', title: 'The bridge' },
      ],
    },
    {
      id: 'B2',
      title: 'Two',
      scenes: [
        { id: 'S21', title: 'Return', storyTime: 'Day 1' },
        { id: 'S22', title: 'Oath', storyTime: 'Day 3' },
        { id: 'S23', title: 'Night', storyTime: 'Day 2' },
      ],
    },
  ],
}

describe('fact types', () => {
  it('reads a declaration with its defaults, and two declarations of one id are an error', () => {
    const t = parseFactType(
      {
        id: 'allegiance',
        kinds: ['character', 'group'],
        value: { type: 'entry', kinds: ['group'] },
      },
      'a.md',
    )!
    expect(t).toMatchObject({
      changes: 'scene',
      many: false,
      keep: 'entry',
      order: 'story',
      value: { type: 'entry', kinds: ['group'] },
    })
    const r = factTypes([t, { ...t, from: 'b.md' }])
    expect(r.clashes).toEqual([{ id: 'allegiance', files: ['a.md', 'b.md'] }])
    expect(r.types.some((x) => x.id === 'allegiance')).toBe(false)
    expect(r.types.map((x) => x.id)).toContain('born')
  })
})

describe('progressions and factAt by position', () => {
  const allegiance = [
    { value: '[[House Vey]]' },
    { value: '[[The Crown]]', from: 'S22', note: 'Swears fealty' },
  ]
  it('a change from a scene of book 2: an earlier scene of book 2 gets the old value', () => {
    const place = { index: INDEX, order: 'reading' as const }
    expect(factAtPosition(allegiance, 'S21', place).value).toBe('[[House Vey]]')
    const at = factAtPosition(allegiance, 'S22', place)
    expect(at.value).toBe('[[The Crown]]')
    expect(at.before?.value).toBe('[[House Vey]]')
    expect(factAtPosition(allegiance, 'S21', place).changesLater).toBe(true)
    expect(factAtPosition(allegiance, null, place).value).toBe('[[The Crown]]')
    // In story order, Night (Day 2) comes before Oath (Day 3) though it is later in the binder.
    expect(factAtPosition(allegiance, 'S23', { index: INDEX, order: 'story' }).value).toBe(
      '[[House Vey]]',
    )
    expect(factAtPosition(allegiance, 'S23', { index: INDEX, order: 'reading' }).value).toBe(
      '[[The Crown]]',
    )
  })

  it('reads per-book maps by the book a position is in, and until ends a step', () => {
    const place = { index: INDEX }
    expect(factAtPosition({ 1: 27, 2: 29 }, 'S12', place).value).toBe(27)
    expect(factAtPosition({ 1: 27, 2: 29 }, 'S21', place).value).toBe(29)
    const wound = [{ value: 'Broken arm', from: 'S12', until: 'S22' }]
    expect(factAtPosition(wound, 'S11', place).value).toBeNull()
    expect(factAtPosition(wound, 'S21', place).value).toBe('Broken arm')
    expect(factAtPosition(wound, 'S22', place).value).toBeNull()
    // Today's factAt still reads book numbers, and a progression without a place hides later steps.
    expect(factAt({ 1: 27, 2: 29 }, 1).value).toBe(27)
    expect(factAt(allegiance, 2).value).toBe('[[House Vey]]')
  })

  it('writes the per-book form while every change starts a book, and steps once one starts at a scene', () => {
    const place = { index: INDEX }
    expect(addStep('grey', { value: 'blue', from: 'book:B2' }, place)).toEqual({
      1: 'grey',
      2: 'blue',
    })
    const steps = addStep(
      { 1: 27, 2: 29 },
      { value: 30, from: 'S22', source: 'She turned thirty.' },
      place,
    )
    expect(steps).toEqual([
      { value: 27 },
      { value: 29, from: 'book:B2' },
      { value: 30, from: 'S22', source: 'She turned thirty.' },
    ])
    // A step at a position that has one replaces it; removing the last scene step leaves the steps.
    expect(addStep(steps, { value: 31, from: 'S22' }, place)).toHaveLength(3)
    expect(removeStep([{ value: 'a' }, { value: 'b', from: 'S12' }], 'S12', place)).toBe('a')
    // Today's setFactAt never flattens a progression.
    expect(setFactAt(allegiance, '[[House Orm]]', 1)).toEqual([
      { value: '[[House Orm]]' },
      allegiance[1],
    ])
  })
})

describe('orders', () => {
  it('chronology, release and a field order the books and scenes', () => {
    const idx: StoryIndex = { ...INDEX, chronology: ['B2', 'B1'], release: ['B1', 'B2'] }
    expect(buildOrder(idx, 'chronology').scenes).toEqual(['S21', 'S23', 'S22', 'S11', 'S12'])
    expect(buildOrder(idx, 'release').scenes).toEqual(['S11', 'S12', 'S21', 'S22', 'S23'])
    const f: StoryIndex = {
      books: [
        {
          id: 'B',
          title: 'B',
          scenes: [
            { id: 'a', title: 'a', fields: { sequence: 3 } },
            { id: 'b', title: 'b' },
            { id: 'c', title: 'c', fields: { sequence: 1 } },
          ],
        },
      ],
    }
    expect(buildOrder(f, 'field:sequence').scenes).toEqual(['c', 'a', 'b'])
  })
})

describe('the query language', () => {
  it('reads the spec’s examples into the JSON form, names as entry ids', () => {
    const entryId = (n: string) => (n === 'Mara' || n === 'Mara Vey' ? 'entry:MARA' : null)
    const q = parseQuery(
      'scenes where cast has "Mara" and not cast has "Oren" by chapter show count',
      { entryId },
    )
    expect(q).toEqual({
      v: 1,
      source: 'scenes',
      where: {
        all: [
          { path: 'cast', op: 'has', value: 'entry:MARA' },
          { not: { path: 'cast', op: 'has', value: 'Oren' } },
        ],
      },
      by: 'chapter',
      show: { measure: 'count' },
    })
    for (const text of [
      'scenes where pov = "Mara" and tension >= 7',
      'scenes where text contains "lighthouse"',
      'facts allegiance where subject = "Mara Vey" as of here',
      'facts knows where subject = "Oren" and stance != "pretends"',
      'facts knows where subject = reader as of here in reading order',
      'entries character where alive as of 01J0QX1M',
      'marks clue by chapter show count',
      'findings where check = "known-before-used"',
      'scenes where story_time - previous.story_time > 2d',
      'scenes where tension is not empty order by tension desc limit 3',
    ])
      expect(() => parseQuery(text, { entryId }), text).not.toThrow()
    expect(
      parseQuery('facts knows where subject = reader as of here in reading order'),
    ).toMatchObject({ asOf: 'here', order: 'reading' })
    const sub = parseCondition(
      'exists facts located where subject = $.subject and scene.story_time = $.scene.story_time and value != $.value',
    )
    expect(sub).toMatchObject({ exists: { source: 'facts', type: 'located' } })
    expect(queryText(q, (id) => (id === 'MARA' ? 'Mara Vey' : null))).toBe(
      'scenes where cast has "Mara Vey" and not cast has "Oren" by chapter show count',
    )
    expect(() => parseQuery('scenes where')).toThrow()
    expect(() => parseQuery('people')).toThrow()
  })

  async function book() {
    const fs = new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'B1',
        title: 'Salt',
        type: 'novel',
        language: 'en',
      }),
      'Manuscript/01 One/01 Harbour.md': scene(
        'S1',
        'Mara reached the lighthouse.',
        'pov: "[[Mara]]"\ncast: ["[[Oren]]"]\nlocation: "[[The Harbour]]"\nstory_time: Day 1\ntension: 3\n',
      ),
      'Manuscript/01 One/02 Storm.md': scene(
        'S2',
        'Rain came in.',
        'pov: "[[Mara]]"\nlocation: "[[The Inn]]"\nstory_time: Day 4\ntension: 8\n',
      ),
      'Manuscript/02 Two/01 Tide.md': scene(
        'S3',
        'The tide went out.',
        'pov: "[[Oren]]"\ncast: ["[[Mara]]"]\nlocation: "[[The Inn]]"\nstory_time: Day 4\ntension: 6\n',
      ),
    })
    const v = await Vault.open(fs)
    const w = await World.open(new MemoryFs(), 'World')
    await w.create('character', 'Mara Vey', {
      aliases: ['Mara'],
      allegiance: [{ value: '[[House Vey]]' }, { value: '[[The Crown]]', from: 'S2' }],
    })
    await w.create('character', 'Oren', {
      life: [{ value: 'alive' }, { value: 'dead', from: 'S2' }],
    })
    await w.create('place', 'The Harbour')
    await w.create('place', 'The Inn')
    await w.create('group', 'House Vey')
    await w.create('group', 'The Crown')
    const entries: StoryEntry[] = w
      .list()
      .map((e) => ({ id: e.id, name: e.name, kind: e.kind, aliases: e.aliases, data: e.data }))
    const mara = w.find('Mara')!
    const readings = new Map([
      [
        'S3',
        [
          {
            id: 'r1',
            by: 'progressions',
            subject: `entry:${mara.id}`,
            key: 'wounds',
            value: 'Cut hand',
            quote: 'The tide went out.',
            state: 'found' as const,
          },
        ],
      ],
    ])
    const data = buildStoryData({
      books: [{ vault: v, readings }],
      entries,
      types: [],
      fieldKeys: ['tension'],
    })
    return { v, w, data, mara }
  }

  it('runs over scenes: names match entries, groups by chapter, measures, durations', async () => {
    const { data } = await book()
    const ids = (q: string) => runQuery(data, parseQuery(q)).items.map((i) => i.id)
    expect(ids('scenes where pov = "Mara" and tension >= 7')).toEqual(['S2'])
    expect(ids('scenes where cast has "Mara Vey"')).toEqual(['S3'])
    expect(ids('scenes where text contains "LIGHTHOUSE"')).toEqual(['S1'])
    expect(ids('scenes where story_time - previous.story_time > 2d')).toEqual(['S2'])
    expect(ids('scenes where tension is not empty order by tension desc limit 2')).toEqual([
      'S2',
      'S3',
    ])
    const g = runQuery(data, parseQuery('scenes by chapter show sum tension'))
    expect(g.groups?.map((x) => [x.label, x.value])).toEqual([
      ['One', 11],
      ['Two', 6],
    ])
    expect(runQuery(data, parseQuery('scenes show avg tension')).value).toBeCloseTo(17 / 3)
  })

  it('reads facts kept, found and derived, as of a position, and entries as of one', async () => {
    const { data, mara } = await book()
    const facts = runQuery(data, parseQuery('facts allegiance where subject = "Mara" as of S1'))
    expect(facts.items.map((i) => i.source === 'facts' && i.fact.value)).toEqual([
      expect.stringMatching(/^entry:/),
    ])
    const vey = data.entries.find((e) => e.name === 'House Vey')!
    expect(facts.items[0]!.source === 'facts' && facts.items[0]!.fact.value).toBe(`entry:${vey.id}`)
    expect(runQuery(data, parseQuery('facts wounds')).items[0]).toMatchObject({
      fact: { state: 'found', subject: mara.id, scene: 'S3' },
    })
    expect(runQuery(data, parseQuery('facts located where value = "The Inn"')).items).toHaveLength(
      3,
    )
    expect(
      runQuery(data, parseQuery('entries character where alive as of S1'))
        .items.map((i) => i.source === 'entries' && i.entry.name)
        .sort(),
    ).toEqual(['Mara Vey', 'Oren'])
    expect(
      runQuery(data, parseQuery('entries character where alive as of S3')).items.map(
        (i) => i.source === 'entries' && i.entry.name,
      ),
    ).toEqual(['Mara Vey'])
  })

  it('a check’s expect sees the item as $, and exists compares pairs of scenes', async () => {
    const { data } = await book()
    // Two characters at one story time in two places: Mara is at the Inn on Day 4 in both, so none.
    const located = runQuery(data, parseQuery('facts located'))
    const expect1 = parseCondition(
      'not exists facts located where subject = $.subject and scene.story_time = $.scene.story_time and value != $.value',
    )
    expect(located.items.every((it) => holds(data, expect1, it))).toBe(true)
    // Oren is dead from S2, so a scene with him in the cast after it fails "alive".
    const dead = parseCondition('fact($.pov, alive) = false')
    const s3 = runQuery(data, parseQuery('scenes where pov = "Oren"')).items[0]!
    expect(holds(data, dead, s3)).toBe(true)
  })

  it('reads smart collections’ filters as queries', async () => {
    const { data } = await book()
    const q = filterToQuery({ pov: ['Mara'], with: ['Oren'], fields: { tension: { min: 2 } } })
    expect(runQuery(data, q).items.map((i) => i.id)).toEqual(['S1'])
  })
})
