import { describe, expect, it } from 'vitest'
import {
  changesByScene,
  focusLayout,
  mentionMatcher,
  nameCandidates,
  parseRelationSentence,
  relationChecks,
  relationGrid,
  relationSuggestions,
  scenePresence,
  sharedScenes,
  type MapEdge,
  type RelationMap,
} from '../src'

const edge = (from: string, to: string, kind: string, more: Partial<MapEdge> = {}): MapEdge => ({
  from,
  to,
  kind,
  type: 'other',
  line: 'other',
  mutual: false,
  ...more,
})

const people = (...ids: string[]) => ids.map((id) => ({ id, name: id, kind: 'character' as const }))

describe('who is in each scene', () => {
  const entries = [
    { id: 'M', name: 'Mara Vey', aliases: ['Mara'] },
    { id: 'J', name: 'Jonah Price', aliases: [] },
    { id: 'T', name: 'Tomas', aliases: [] },
  ]
  const resolve = (n: string) =>
    entries.find((e) => [e.name, ...e.aliases].includes(n.replace(/^\[\[|\]\]$/g, '')))?.id ?? null
  const scenes = [
    { id: 's1', meta: { pov: '[[Mara Vey]]' }, body: 'The harbour was empty.' },
    { id: 's2', meta: { cast: ['Jonah Price'] }, body: 'Mara held the rope.' },
    { id: 's3', meta: {}, body: 'Jonah Price and Tomas argued. Mara listened.' },
    { id: 's4', meta: {}, body: 'Tomas alone.' },
  ]
  const presence = scenePresence(scenes, mentionMatcher(entries), resolve)

  it('reads the POV, the cast and the names in the text', () => {
    expect(presence.get('M')).toEqual(['s1', 's2', 's3'])
    expect(presence.get('J')).toEqual(['s2', 's3'])
    expect(presence.get('T')).toEqual(['s3', 's4'])
    expect(sharedScenes(presence, 'M', 'J')).toEqual(['s2', 's3'])
  })

  it('suggests pairs that share scenes and are not related, most scenes first', () => {
    const map: RelationMap = {
      nodes: people('M', 'J', 'T'),
      edges: [edge('J', 'T', 'friend of')],
      kinds: [],
      groups: [],
    }
    expect(relationSuggestions(map, presence, { min: 1 })).toEqual([
      { a: 'M', b: 'J', scenes: ['s2', 's3'] },
      { a: 'M', b: 'T', scenes: ['s3'] },
    ])
    expect(relationSuggestions(map, presence, { min: 2 })).toHaveLength(1)
    expect(relationSuggestions(map, presence, { min: 1, dismissed: ['J|M'] })).toEqual([
      { a: 'M', b: 'T', scenes: ['s3'] },
    ])
  })
})

describe('checks on relations', () => {
  it('finds a parent born after their child, and a relation that ends before it begins', () => {
    const born: Record<string, number> = { E: 1821, T: 1818, M: 1830 }
    const rank = (p: string) => ({ a: 1, b: 3, c: 5 })[p] ?? null
    const checks = relationChecks(
      [
        edge('E', 'T', 'mother of', { type: 'parent' }),
        edge('M', 'E', 'daughter of', { type: 'child' }),
        edge('M', 'T', 'sister of', { type: 'sibling', since: 'c', until: 'b' }),
        edge('M', 'J', 'rival of', { type: 'enemy', since: 'a', until: 'c' }),
      ],
      {
        born: (id) => (born[id] ? { scale: 'year', value: born[id] } : null),
        rank,
      },
    )
    expect(checks.map((c) => [c.kind, c.from, c.to])).toEqual([
      ['born', 'E', 'T'],
      ['span', 'M', 'T'],
    ])
    expect(checks[0]).toMatchObject({ parent: 'E', child: 'T' })
    // A story time and a place in the book are never compared.
    const mixed = relationChecks([edge('E', 'T', 'mother of', { type: 'parent' })], {
      born: (id) => (id === 'E' ? { scale: 'time', value: 9 } : { scale: 'rank', value: 1 }),
    })
    expect(mixed).toEqual([])
  })
})

describe('what changes at each scene', () => {
  it('puts each begin and end on the scene at or after it, a book start on its first scene', () => {
    // Scenes rank odd, a book starts on the even rank before its first scene.
    const ranks: Record<string, number> = {
      'book:B1': 0,
      s1: 1,
      s2: 3,
      'book:B2': 4,
      s3: 5,
      s4: 7,
    }
    const rank = (p: string) => ranks[p] ?? null
    const began = edge('A', 'B', 'ally of', { since: 's4' })
    const ended = edge('A', 'C', 'engaged to', { since: 'book:B1', until: 's4' })
    const fromBook = edge('B', 'C', 'enemy of', { since: 'book:B2' })
    const changes = changesByScene(
      [began, ended, fromBook],
      [
        { id: 's3', rank: 5 },
        { id: 's4', rank: 7 },
      ],
      rank,
    )
    expect(changes.get('s3')).toEqual({ began: [fromBook], ended: [] })
    expect(changes.get('s4')).toEqual({ began: [began], ended: [ended] })
    // Book 1's start is before this book: not one of its changes.
    expect([...changes.keys()].sort()).toEqual(['s3', 's4'])
  })
})

describe('focus', () => {
  const map: RelationMap = {
    nodes: people('M', 'E', 'T', 'J', 'P'),
    edges: [
      edge('M', 'E', 'daughter of'),
      edge('T', 'M', 'brother of'),
      edge('J', 'T', 'friend of'),
    ],
    kinds: [],
    groups: [],
  }

  it('puts the person in the middle and their people on a ring', () => {
    const f = focusLayout(map, 'M', { width: 600, height: 400 })
    expect(f.positions.M).toEqual({ x: 300, y: 200 })
    expect(f.near).toEqual(['E', 'T'])
    expect(f.far).toEqual([])
    expect(Object.keys(f.positions).sort()).toEqual(['E', 'M', 'T'])
    // The first of the ring sits at the top.
    expect(f.positions.E!.x).toBe(300)
    expect(f.positions.E!.y).toBeLessThan(200)
  })

  it('adds the people of their people two steps out, and everyone else with all', () => {
    expect(focusLayout(map, 'M', { depth: 2 }).far).toEqual(['J'])
    const all = focusLayout(map, 'M', { depth: 'all' })
    expect(all.rest).toEqual(['P'])
    expect(Object.keys(all.positions)).toHaveLength(5)
  })
})

describe('the grid', () => {
  it('gives what the row is to the column, from either side', () => {
    const g = relationGrid(
      [
        edge('M', 'E', 'daughter of', { back: 'mother of' }),
        edge('J', 'M', 'old friend', { mutual: true }),
        edge('R', 'M', 'mentor'),
      ],
      ['M', 'E', 'J', 'R'],
    )
    const cell = (a: string, b: string) =>
      g
        .get(a)
        ?.get(b)
        ?.map((c) => [c.label, c.reverse])
    expect(cell('M', 'E')).toEqual([['daughter of', false]])
    expect(cell('E', 'M')).toEqual([['mother of', false]])
    expect(cell('M', 'J')).toEqual([['old friend', false]])
    expect(cell('J', 'M')).toEqual([['old friend', false]])
    expect(cell('R', 'M')).toEqual([['mentor', false]])
    expect(cell('M', 'R')).toEqual([['mentor', true]])
    expect(cell('E', 'J')).toBeUndefined()
    // A label that reads the same from both sides is not read backwards.
    const g2 = relationGrid([edge('A', 'B', 'rival of')], ['A', 'B'], (k) =>
      k === 'rival of' ? 'rival of' : null,
    )
    expect(
      g2
        .get('B')
        ?.get('A')
        ?.map((c) => [c.label, c.reverse]),
    ).toEqual([['rival of', false]])
  })
})

describe('a relation written as a sentence', () => {
  const entries = [
    { id: 'M', name: 'Mara Vey', aliases: ['Mara'] },
    { id: 'P', name: 'Old Pell', aliases: [] },
    { id: 'J', name: 'Jonah Price', aliases: [] },
    { id: 'É', name: 'Élise Vey', aliases: [] },
  ]

  it('reads both names and the label between them', () => {
    expect(parseRelationSentence('Mara is mentor of Old Pell', entries)).toEqual({
      from: 'M',
      to: 'P',
      kind: 'mentor of',
    })
    expect(parseRelationSentence('jonah rival of élise vey', entries)).toEqual({
      from: 'J',
      to: 'É',
      kind: 'rival of',
    })
  })

  it('takes the focused person as the subject, and a first name only one entry has', () => {
    expect(parseRelationSentence('apprentice of Jonah', entries, 'M')).toEqual({
      from: 'M',
      to: 'J',
      kind: 'apprentice of',
    })
  })

  it('offers a new character for a name nobody has', () => {
    expect(parseRelationSentence('cousin of Noé Laval', entries, 'M')).toEqual({
      from: 'M',
      to: null,
      kind: 'cousin of',
      newName: 'Noé Laval',
    })
    expect(parseRelationSentence('Mara', entries)).toBeNull()
  })
})

describe('names found in the text', () => {
  it('keeps recurring names in the middle of sentences, not entries or common words', () => {
    const docs = [
      {
        id: 's1',
        body: 'Rain fell. Mara saw Aurèle Danz at the quay. On Monday, Aurèle Danz left.',
      },
      { id: 's2', body: 'She waited for Aurèle Danz and Noé. The Harbour was grey.' },
      { id: 's3', body: 'Noé laughed. Then Noé ran to Noé’s boat, past Isolde.' },
    ]
    const found = nameCandidates(docs, ['Mara Vey', 'Mara'])
    expect(found.map((c) => c.name)).toEqual(['Aurèle Danz', 'Noé'])
    expect(found[0]).toEqual({ name: 'Aurèle Danz', scenes: ['s1', 's2'], count: 3 })
    expect(found[1]!.scenes).toEqual(['s2', 's3'])
  })
})
