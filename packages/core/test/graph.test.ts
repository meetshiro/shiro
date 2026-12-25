import { describe, expect, it } from 'vitest'
import {
  addRelation,
  layoutMap,
  lineOf,
  MemoryFs,
  pairKey,
  readMapState,
  readMapPositions,
  relationMap,
  removeRelation,
  saveMapPositions,
  saveMapState,
  World,
} from '../src'

const entry = (front: string) => `---\n${front.trim()}\n---\n\nNotes.\n`

async function world() {
  return World.open(
    new MemoryFs({
      'World/Characters/Mara Vey.md': entry(`
id: M
type: character
aliases: [Mara]
relations:
  - { to: "[[Joss]]", kind: old friend }
  - { to: "[[Elin Vey]]", kind: mother }
  - { to: "[[The Keepers]]", kind: member, since: S3 }
  - { to: "[[Nobody]]", kind: ghost }`),
      'World/Characters/Joss.md': entry(`
id: J
type: character
relations:
  - { to: "[[Mara Vey]]", kind: old friend }`),
      'World/Characters/Elin Vey.md': entry('id: E\ntype: character'),
      'World/Groups/The Keepers.md': entry('id: K\ntype: group'),
      'World/Places/Harbour.md': entry(
        'id: H\ntype: place\nrelations:\n  - { to: "[[Mara]]", kind: home }',
      ),
    }),
    'World',
  )
}

describe('relationship map', () => {
  it('draws characters and groups, once per mutual relation', async () => {
    const m = relationMap(await world())
    expect(m.nodes.map((n) => n.id).sort()).toEqual(['E', 'J', 'K', 'M'])
    expect(m.edges).toHaveLength(3)
    expect(m.edges).toEqual(
      expect.arrayContaining([
        { from: 'J', to: 'M', kind: 'old friend', type: 'other', line: 'other', mutual: true },
        { from: 'M', to: 'E', kind: 'mother', type: 'other', line: 'other', mutual: false },
        {
          from: 'M',
          to: 'K',
          kind: 'member',
          type: 'other',
          line: 'other',
          mutual: false,
          since: 'S3',
        },
      ]),
    )
    expect(m.kinds).toEqual(['member', 'mother', 'old friend'])
  })

  it('shows relations as of a scene', async () => {
    const w = await world()
    const scenes = ['S1', 'S2', 'S3']
    const kinds = (at: number) =>
      relationMap(w, { scenes, at })
        .edges.map((e) => e.kind)
        .sort()
    expect(kinds(1)).toEqual(['mother', 'old friend'])
    expect(kinds(2)).toEqual(['member', 'mother', 'old friend'])
  })

  it('lays nodes out inside the frame, keeps saved positions, and remembers them', async () => {
    const w = await world()
    const m = relationMap(w)
    const pos = layoutMap(m, { M: { x: 100, y: 100 } })
    expect(pos.M).toEqual({ x: 100, y: 100 })
    for (const p of Object.values(pos)) {
      expect(p.x).toBeGreaterThanOrEqual(60)
      expect(p.x).toBeLessThanOrEqual(580)
    }
    // The same input gives the same picture.
    expect(layoutMap(m, { M: { x: 100, y: 100 } })).toEqual(pos)
    await saveMapPositions(w, pos)
    expect(await readMapPositions(w)).toEqual(pos)
    // Pairs kept out of suggestions live beside the positions, and survive a move.
    await saveMapState(w, { positions: pos, dismissed: ['M|J', 'M|J'] })
    await saveMapPositions(w, { ...pos, M: { x: 120, y: 90 } })
    expect(await readMapState(w)).toEqual({
      positions: { ...pos, M: { x: 120, y: 90 } },
      dismissed: ['M|J'],
    })
    expect(pairKey('M', 'J')).toBe('J|M')
  })

  it('draws each type in its family, and puts members and leaders in their group', async () => {
    const w = await World.open(
      new MemoryFs({
        'World/Characters/Ada.md': entry(`
id: A
type: character
relations:
  - { to: "[[Bo]]", kind: mother of }
  - { to: "[[Cy]]", kind: married to }
  - { to: "[[Guild]]", kind: leads }`),
        'World/Characters/Bo.md': entry(`
id: B
type: character
relations:
  - { to: "[[Cy]]", kind: rival of }
  - { to: "[[Guild]]", kind: member of }`),
        'World/Characters/Cy.md': entry('id: C\ntype: character'),
        'World/Groups/Guild.md': entry('id: G\ntype: group\nmembers: ["[[Cy]]"]'),
      }),
      'World',
    )
    const m = relationMap(w)
    const line = (a: string, b: string) => m.edges.find((e) => e.from === a && e.to === b)?.line
    expect(line('A', 'B')).toBe('kin')
    expect(line('A', 'C')).toBe('love')
    expect(line('B', 'C')).toBe('enemies')
    expect(line('B', 'G')).toBe('groups')
    expect(lineOf('ally')).toBe('allies')
    expect(m.groups).toEqual([{ id: 'G', members: ['C', 'A', 'B'], leaders: ['A'] }])
  })

  it('adds and removes a relation in the entry file', async () => {
    const w = await world()
    await addRelation(w, w.get('E')!, w.get('K')!, 'founder')
    expect(w.get('E')!.relations).toEqual([{ to: 'The Keepers', kind: 'founder' }])
    expect(relationMap(w).edges.some((e) => e.from === 'E' && e.to === 'K')).toBe(true)
    await removeRelation(w, w.get('E')!, w.get('K')!, 'founder')
    expect(w.get('E')!.relations).toEqual([])
    expect(w.get('E')!.data.relations).toBeUndefined()
  })
})
