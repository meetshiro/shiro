import { describe, expect, it } from 'vitest'
import {
  addKeywords,
  convertValue,
  fieldData,
  fieldDefOf,
  fieldKey,
  fieldMeta,
  fieldsFor,
  fieldsOf,
  fieldUse,
  fieldValue,
  inCollection,
  isEmptyFilter,
  keywordsFor,
  keywordUse,
  matchesField,
  matchesFilter,
  readValue,
  MemoryFs,
  optionUse,
  saveFields,
  saveKeywords,
  sceneFields,
  sceneKeywords,
  Vault,
  type SceneFieldDef,
} from '../src'

const scene = (id: string, extra = '') => `---\nid: ${id}\ntype: scene\n${extra}---\n\nText.\n`

const FIELDS: SceneFieldDef[] = [
  { key: 'tension', name: 'Tension', type: 'rating', card: true },
  { key: 'goal', name: 'Goal', type: 'text' },
  { key: 'climax', name: 'Climax', type: 'checkbox' },
  { key: 'mood', name: 'Mood', type: 'list', options: ['Calm', 'Dread'] },
  { key: 'day', name: 'Day', type: 'date' },
  { key: 'deaths', name: 'Deaths', type: 'number' },
]

async function book() {
  return Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'Salt',
        type: 'novel',
        language: 'en',
        schema: 1,
        keywords: [
          { name: 'Storm', color: 'indigo' },
          { name: 'Letters', color: 'ochre' },
        ],
        fields: FIELDS,
      }),
      '.shiro/collections.json': JSON.stringify([
        { id: 'k', name: 'Storms', kind: 'smart', filter: { keyword: ['Storm'] } },
        { id: 'f', name: 'Dread', kind: 'smart', filter: { fields: { mood: { any: ['Dread'] } } } },
      ]),
      'Manuscript/01 One/01 A.md': scene(
        'A',
        'keywords: [Storm, Letters]\ntension: 8\ngoal: Find the ferry\nclimax: true\nmood: Dread\nday: 2024-03-02\ndeaths: 2\n',
      ),
      'Manuscript/01 One/02 B.md': scene('B', 'keywords: [Storm]\ntension: "3"\nmood: Calm\n'),
      'Manuscript/01 One/03 C.md': scene('C', 'keywords: Letters, Ghosts\nclimax: no\n'),
    }),
  )
}

describe('scene keywords', () => {
  it('reads lists and comma text, without repeats', async () => {
    const v = await book()
    expect(sceneKeywords(v.node('A')!)).toEqual(['Storm', 'Letters'])
    expect(sceneKeywords(v.node('C')!)).toEqual(['Letters', 'Ghosts'])
    expect(sceneKeywords({ meta: { keywords: ['a', 'a', ' '] } })).toEqual(['a'])
    expect(keywordUse(v).get('Storm')).toBe(2)
  })

  it('filters on any keyword, and saved filters keep it', async () => {
    const v = await book()
    const [a, b, c] = ['A', 'B', 'C'].map((id) => v.node(id)!)
    expect(matchesFilter(c!, { keyword: ['Ghosts'] })).toBe(true)
    expect(matchesFilter(b!, { keyword: ['Ghosts', 'Letters'] })).toBe(false)
    expect(isEmptyFilter({ keyword: ['Storm'] })).toBe(false)
    const [storms] = await v.readCollections()
    expect([a, b, c].map((n) => inCollection(n!, storms!))).toEqual([true, true, false])
  })

  it('renames, merges and deletes keywords in scenes and collections', async () => {
    const v = await book()
    const changed = await saveKeywords(v, [{ name: 'Tempest', color: 'indigo' }], {
      Storm: 'Tempest',
      Letters: null,
    })
    expect(changed).toBe(3)
    expect(sceneKeywords(v.node('A')!)).toEqual(['Tempest'])
    expect(sceneKeywords(v.node('C')!)).toEqual(['Ghosts'])
    expect(keywordsFor(v.project)).toEqual([{ name: 'Tempest', color: 'indigo' }])
    expect((await v.readCollections())[0]).toMatchObject({ filter: { keyword: ['Tempest'] } })
    // Merging into a keyword the scene already has leaves one.
    await saveKeywords(v, [], { Ghosts: 'Tempest' })
    expect(sceneKeywords(v.node('C')!)).toEqual(['Tempest'])
    expect(v.project.keywords).toEqual([])
  })

  it('adds keywords typed on a scene with the next colours', async () => {
    const v = await book()
    const next = await addKeywords(v, ['ghosts', 'Storm', 'Ghosts', 'Sea'])
    expect(next.map((k) => k.name)).toEqual(['Storm', 'Letters', 'ghosts', 'Sea'])
    expect(next[2]!.color).toBe('moss')
  })
})

describe('custom scene fields', () => {
  it('reads values by type, leniently', async () => {
    const v = await book()
    const defs = fieldsFor(v.project)
    expect(defs).toEqual(FIELDS)
    const [tension, goal, climax, mood, day, deaths] = defs
    const a = v.node('A')!
    expect([tension, goal, climax, mood, day, deaths].map((d) => fieldValue(a, d!))).toEqual([
      8,
      'Find the ferry',
      true,
      'Dread',
      '2024-03-02',
      2,
    ])
    expect(fieldValue(v.node('B')!, tension!)).toBe(3)
    expect(fieldValue(v.node('C')!, climax!)).toBe(false)
    expect(fieldValue({ meta: { tension: 42 } }, tension!)).toBe(10)
    expect(fieldValue({ meta: { day: new Date('2024-01-05T00:00:00Z') } }, day!)).toBe('2024-01-05')
    expect(fieldValue({ meta: { deaths: 'many' } }, deaths!)).toBeNull()
    expect(sceneFields(v.node('C')!, defs)).toEqual([])
    expect(sceneFields(v.node('B')!, defs).map((x) => x.def.key)).toEqual(['tension', 'mood'])
  })

  it('writes what the form holds, and nothing for empty values', () => {
    const [tension, , climax, , day] = FIELDS
    expect(fieldMeta(tension!, '7')).toBe(7)
    expect(fieldMeta(tension!, '')).toBeUndefined()
    expect(fieldMeta(climax!, false)).toBeUndefined()
    expect(fieldMeta(climax!, true)).toBe(true)
    expect(fieldMeta(day!, '2025-12-31')).toBe('2025-12-31')
    expect(fieldMeta(day!, 'soon')).toBeUndefined()
  })

  it('filters on choices, ranges, dates and words', async () => {
    const v = await book()
    const defs = fieldsFor(v.project)
    const keep = (fields: NonNullable<Parameters<typeof matchesFilter>[1]['fields']>) =>
      ['A', 'B', 'C'].filter((id) => matchesFilter(v.node(id)!, { fields }, '', defs))
    expect(keep({ tension: { min: 5 } })).toEqual(['A'])
    expect(keep({ tension: { max: 5 } })).toEqual(['B'])
    expect(keep({ mood: { any: ['Calm', 'Dread'] } })).toEqual(['A', 'B'])
    expect(keep({ climax: { any: ['no'] } })).toEqual(['B', 'C'])
    expect(keep({ day: { min: '2024-03-01', max: '2024-03-31' } })).toEqual(['A'])
    expect(keep({ goal: { text: 'FERRY' } })).toEqual(['A'])
    expect(keep({ gone: { any: ['x'] }, tension: {} })).toEqual(['A', 'B', 'C'])
    expect(isEmptyFilter({ fields: { tension: {} } })).toBe(true)
    expect(isEmptyFilter({ fields: { tension: { min: 2 } } })).toBe(false)
  })

  it('makes keys that never take Shiro’s own or another field’s', () => {
    expect(fieldKey('Tension')).toBe('tension')
    expect(fieldKey('Point de départ')).toBe('point_de_depart')
    expect(fieldKey('Status')).toBe('status_2')
    expect(fieldKey('Goal', ['goal', 'goal_2'])).toBe('goal_3')
    expect(fieldKey('1st act')).toBe('f_1st_act')
    expect(fieldKey('!!')).toBe('field')
  })

  it('keeps properties on scenes, notes or kinds, each read where it shows', async () => {
    const v = await book()
    const bond = { key: 'bond', name: 'Bond', type: 'text' as const, on: ['character', 'group'] }
    await saveFields(v, [...fieldsOf(v, 'all'), bond])
    expect(fieldsOf(v).map((f) => f.key)).not.toContain('bond')
    expect(fieldsOf(v, 'character').map((f) => f.key)).toEqual(['bond'])
    expect(fieldsOf(v, 'place')).toEqual([])
    expect(v.project.fields).toContainEqual(bond)
    // Saving the scenes' list alone leaves the others where they are.
    await saveFields(v, fieldsOf(v).slice(1))
    expect(fieldsOf(v, 'group').map((f) => f.key)).toEqual(['bond'])
    await saveFields(v, fieldsOf(v), { removed: ['bond'] })
    expect(fieldsOf(v, 'all').map((f) => f.key)).not.toContain('bond')
  })

  it('deletes a field from every scene and collection, and follows renamed choices', async () => {
    const v = await book()
    expect(fieldUse(v, 'tension')).toBe(2)
    expect(optionUse(v, 'mood').get('Dread')).toBe(1)
    const next = FIELDS.filter((f) => f.key !== 'tension').map((f) =>
      f.key === 'mood' ? { ...f, options: ['Calm', 'Fear'] } : f,
    )
    const changed = await saveFields(v, next, {
      removed: ['tension'],
      options: { mood: { Dread: 'Fear' } },
    })
    expect(changed).toBe(2)
    expect(v.node('A')!.meta.tension).toBeUndefined()
    expect(v.node('A')!.meta.mood).toBe('Fear')
    expect(v.node('B')!.meta.mood).toBe('Calm')
    expect((await v.readCollections())[1]).toMatchObject({
      filter: { fields: { mood: { any: ['Fear'] } } },
    })
    expect(fieldsFor(v.project).map((f) => f.key)).toEqual([
      'goal',
      'climax',
      'mood',
      'day',
      'deaths',
    ])
    // A deleted choice leaves the scenes that had it.
    await saveFields(v, next, { options: { mood: { Calm: null } } })
    expect(v.node('B')!.meta.mood).toBeUndefined()
    await expect(saveFields(v, [{ key: 'status', name: 'S', type: 'text' }])).rejects.toThrow()
  })
})

describe('entry, entries and story-time fields (docs/analysis section 6.1)', () => {
  const ally = { key: 'ally', name: 'Ally', type: 'entry' as const, kinds: ['character'] }
  const crew = { key: 'crew', name: 'Crew', type: 'entries' as const }
  const when = { key: 'when', name: 'When', type: 'story-time' as const }

  it('read entries by name and write them as wikilinks', () => {
    expect(readValue(ally, '[[Mara Vey]]')).toBe('Mara Vey')
    expect(fieldMeta(ally, 'Mara Vey')).toBe('[[Mara Vey]]')
    expect(readValue(crew, ['[[Mara Vey]]', '[[Oren]]', '[[Oren]]'])).toEqual(['Mara Vey', 'Oren'])
    expect(fieldMeta(crew, 'Mara Vey, Oren')).toEqual(['[[Mara Vey]]', '[[Oren]]'])
    expect(fieldMeta(crew, '')).toBeUndefined()
    expect(readValue(when, 'Day 3, dawn')).toBe('Day 3, dawn')
  })

  it('are kept in the project with the kinds they take, and match filters', () => {
    const defs = fieldsFor({ fields: [ally, crew, when] })
    expect(defs.map((d) => d.type)).toEqual(['entry', 'entries', 'story-time'])
    expect(defs[0]!.kinds).toEqual(['character'])
    const scene = { meta: { crew: ['[[Mara Vey]]', '[[Oren]]'] } }
    expect(matchesField(scene, crew, { any: ['Oren'] })).toBe(true)
    expect(matchesField(scene, crew, { text: 'mara' })).toBe(true)
    expect(matchesField(scene, crew, { any: ['Joss'] })).toBe(false)
  })

  it('Shiro’s own fields are definitions with their keys fixed', () => {
    expect(fieldDefOf({ fields: [] }, 'cast')).toMatchObject({ type: 'entries', builtin: true })
    expect(fieldDefOf({ fields: [] }, 'story_time')?.type).toBe('story-time')
    expect(fieldDefOf({ fields: [crew] }, 'crew')?.type).toBe('entries')
  })
})

describe('series-first fields (docs/analysis 4.3)', () => {
  const tension = {
    key: 'tension',
    name: 'Tension',
    type: 'rating',
    card: true,
    filledBy: 'rate-tension',
  }
  const goal = { key: 'goal', name: 'Goal', type: 'text', books: ['B2'] }
  it('reads the series’ fields first, narrowed by book, a book’s own with the same key in its place', () => {
    const series = { fields: [tension, goal] }
    expect(fieldsFor({ id: 'B1', fields: [] }, series).map((f) => f.key)).toEqual(['tension'])
    expect(fieldsFor({ id: 'B2', fields: [] }, series).map((f) => [f.key, f.scope])).toEqual([
      ['tension', 'series'],
      ['goal', 'series'],
    ])
    const mine = fieldsFor(
      { id: 'B1', fields: [{ key: 'tension', name: 'Stakes', type: 'number' }] },
      series,
    )
    expect(mine.map((f) => [f.name, f.scope])).toEqual([['Stakes', 'book']])
    expect(mine[0]!.filledBy).toBeUndefined()
    expect(fieldsFor({ id: 'B1', fields: [] }, series)[0]!.filledBy).toBe('rate-tension')
  })

  it('saves series fields to series.json, keeping those this book does not see', async () => {
    const seriesFs = new MemoryFs({
      '.shiro/series.json': JSON.stringify({
        id: 's',
        name: 'S',
        level: 'series',
        items: [],
        fields: [tension, goal],
      }),
    })
    const v = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({
          id: 'B1',
          title: 'One',
          type: 'novel',
          language: 'en',
        }),
      }),
    )
    v.series = JSON.parse(await seriesFs.read('.shiro/series.json'))
    const defs = fieldsOf(v)
    const added = {
      key: 'mood',
      name: 'Mood',
      type: 'text' as const,
      scope: 'series' as const,
      books: ['B1'],
    }
    await saveFields(
      v,
      [...defs.map((f) => (f.key === 'tension' ? { ...f, name: 'Tension level' } : f)), added],
      {},
      { series: { fs: seriesFs } },
    )
    const file = JSON.parse(await seriesFs.read('.shiro/series.json'))
    expect(file.fields.map((f: { key: string; name: string }) => `${f.key}:${f.name}`)).toEqual([
      'tension:Tension level',
      'goal:Goal',
      'mood:Mood',
    ])
    expect(file.fields[2].books).toEqual(['B1'])
    expect(v.project.fields ?? []).toEqual([])
    expect(fieldsOf(v).map((f) => f.key)).toEqual(['tension', 'mood'])
  })
})

describe('tags, defaults and changing a type', () => {
  const tags: SceneFieldDef = {
    key: 'moods',
    name: 'Moods',
    type: 'tags',
    options: ['Calm', 'Dread'],
    colors: { Dread: 'plum' },
  }
  it('reads tags as many values, and keeps colours and defaults as files hold them', () => {
    expect(readValue(tags, 'Calm, Dread')).toEqual(['Calm', 'Dread'])
    expect(readValue(tags, ['Calm', 'Calm', ''])).toEqual(['Calm'])
    expect(readValue(tags, [])).toBeNull()
    expect(
      fieldData({ ...tags, colors: { Dread: 'plum', Gone: 'moss' }, default: ['Calm'] }),
    ).toEqual({ ...tags, default: ['Calm'] })
    expect(fieldData({ key: 'done', name: 'Done', type: 'checkbox', default: false })).toEqual({
      key: 'done',
      name: 'Done',
      type: 'checkbox',
    })
  })
  it('converts values from one type to another, or says they cannot be', () => {
    const text: SceneFieldDef = { key: 'x', name: 'X', type: 'text' }
    expect(convertValue(text, { ...text, type: 'list', options: ['a'] }, 'a')).toBe('a')
    expect(convertValue(text, { ...text, type: 'tags' }, 'a')).toEqual(['a'])
    expect(convertValue(text, { ...text, type: 'number' }, 'seven')).toBeUndefined()
    expect(convertValue(text, { ...text, type: 'number' }, '7')).toBe(7)
    expect(convertValue(tags, { ...tags, type: 'text' }, ['Calm', 'Dread'])).toBe('Calm, Dread')
    expect(convertValue(tags, { ...tags, type: 'list' }, ['Calm', 'Dread'])).toBe('Calm')
  })
})
