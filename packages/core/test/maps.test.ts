import { describe, expect, it } from 'vitest'
import {
  BUILTIN_CHECKS,
  buildStoryData,
  childMap,
  journey,
  mapDistance,
  MemoryFs,
  newMap,
  parentMap,
  placeOnMaps,
  readMap,
  readTravel,
  routeLength,
  runChecks,
  shownAt,
  travelBetween,
  Vault,
  World,
  type MapBoard,
  type StoryEntry,
} from '../src'

const scene = (id: string, meta: string) => `---\nid: ${id}\ntype: scene\n${meta}---\n\nText.\n`

describe('the map block (19.1)', () => {
  it('reads leniently and keeps keys it does not know', () => {
    const m = readMap({
      v: 1,
      image: 'World/Media/assets/vey.svg',
      scale: { width: 840, unit: 'km' },
      pins: [
        { id: 'p1', entry: 'A', x: 0.4, y: 0.6 },
        { id: 'p2', x: 0.1, y: 0.1 },
        { id: 'p3', entry: 'B', x: 1.4, y: -1, from: 'S2' },
      ],
      zones: [
        {
          id: 'z1',
          entry: 'A',
          points: [
            [0, 0],
            [1, 0],
          ],
        },
      ],
      routes: [
        {
          id: 'r1',
          ends: ['A', 'B'],
          points: [
            [0.4, 0.6],
            [1, 0],
          ],
          mode: 'road',
        },
      ],
      legend: 'kept',
    })!
    expect(m.pins.map((p) => p.id)).toEqual(['p1', 'p3'])
    expect(m.pins[1]).toMatchObject({ x: 1, y: 0, from: 'S2' })
    expect(m.zones).toEqual([])
    expect(m.routes[0]!.mode).toBe('road')
    expect(m.legend).toBe('kept')
    expect(readMap({ pins: [] })).toBeNull()
  })

  it('a board keeps its map when the World reads and saves it', async () => {
    const fs = new MemoryFs({
      'World/Media/Vey.board.json': JSON.stringify({
        id: 'b1',
        name: 'Vey',
        links: [],
        items: [],
        map: { v: 1, image: 'x.svg', pins: [{ id: 'p', entry: 'E', x: 0.5, y: 0.5 }] },
      }),
    })
    const w = await World.open(fs, 'World')
    expect(w.boards[0]!.map?.pins).toHaveLength(1)
    await w.saveBoard(w.boards[0]!)
    expect(JSON.parse(await fs.read('World/Media/Vey.board.json')).map.pins[0].entry).toBe('E')
  })

  it('distances read the scale and the image’s shape', () => {
    const m = { ...newMap('x.svg', 0.5), scale: { width: 100, unit: 'km' } }
    expect(mapDistance(m, [0, 0], [0.3, 0])).toBeCloseTo(30)
    expect(mapDistance(m, [0, 0], [0, 1])).toBeCloseTo(50)
    expect(mapDistance(newMap('x.svg'), [0, 0], [1, 1])).toBeNull()
  })

  it('pins show from and until a position', () => {
    const rank = (p: string) => ({ S1: 1, S2: 2, S3: 3 })[p]
    expect(shownAt({ from: 'S2' }, rank, 1)).toBe(false)
    expect(shownAt({ from: 'S2' }, rank, 2)).toBe(true)
    expect(shownAt({ until: 'S2' }, rank, 3)).toBe(false)
  })

  it('nested maps point back at the pin they are inside', () => {
    const region: MapBoard = {
      id: 'r',
      name: 'Region',
      map: { ...newMap('r.svg'), pins: [{ id: 'p', entry: 'town', x: 0.5, y: 0.5 }] },
    }
    const town: MapBoard = {
      id: 't',
      name: 'Town',
      map: { ...newMap('t.svg'), parent: { board: 'r', pin: 'p' } },
    }
    expect(childMap([region, town], 'r', 'p')?.id).toBe('t')
    expect(parentMap([region, town], town)?.board.id).toBe('r')
  })
})

describe('travel (19.2)', () => {
  const map = (routes = true): MapBoard => ({
    id: 'b',
    name: 'Vey region',
    map: {
      ...newMap('vey.svg', 1),
      scale: { width: 840, unit: 'km' },
      pins: [
        { id: 'a', entry: 'VEY', x: 0.1, y: 0.5 },
        { id: 'b', entry: 'CARROW', x: 0.1 + 300 / 840, y: 0.5 },
      ],
      routes: routes
        ? [
            {
              id: 'r',
              ends: ['VEY', 'CARROW'],
              points: [
                [0.1, 0.5],
                [0.1 + 300 / 840, 0.5],
              ],
              mode: 'road',
            },
          ]
        : [],
    },
  })

  it('takes the quickest way along routes, else as the crow flies at the fastest speed', () => {
    expect(routeLength(map().map!, map().map!.routes[0]!)).toBeCloseTo(300)
    const leg = travelBetween([map()], 'VEY', 'CARROW', { road: 40, sea: 120 })!
    expect(leg).toMatchObject({ by: 'route', modes: ['road'], speed: 40 })
    expect(leg.days).toBeCloseTo(7.5)
    const line = travelBetween([map(false)], 'VEY', 'CARROW', { road: 40, sea: 120 })!
    expect(line.by).toBe('line')
    expect(line.days).toBeCloseTo(2.5)
    expect(readTravel({ road: '40', sea: 0, walk: 'fast' })).toEqual({ road: 40 })
  })

  async function story(second: string, travel = { road: 40 }) {
    const w = await World.open(new MemoryFs(), 'World')
    const mara = await w.create('character', 'Mara Vey', { aliases: ['Mara'] })
    const vey = await w.create('place', 'Vey')
    const carrow = await w.create('place', 'Carrow')
    await w.create('place', 'The Gull', { parent: '[[Carrow]]' })
    const v = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({ id: 'B1', title: 'B1', type: 'novel' }),
        'Manuscript/01 One/01 A.md': scene(
          'S1',
          'pov: "[[Mara]]"\nlocation: "[[Vey]]"\nstory_time: Day 1\n',
        ),
        'Manuscript/01 One/02 B.md': scene(
          'S2',
          `pov: "[[Mara]]"\nlocation: "[[The Gull]]"\nstory_time: ${second}\n`,
        ),
      }),
    )
    const m = map()
    m.map!.pins = m.map!.pins.map((p) => ({ ...p, entry: p.entry === 'VEY' ? vey.id : carrow.id }))
    m.map!.routes[0]!.ends = [vey.id, carrow.id]
    const entries: StoryEntry[] = w
      .list()
      .map((e) => ({ id: e.id, name: e.name, kind: e.kind, aliases: e.aliases, data: e.data }))
    return {
      d: buildStoryData({ books: [{ vault: v }], entries, types: [], maps: [m], travel }),
      mara,
    }
  }

  it('a rider who covers 300 km of road in one day at 40 km a day gets a finding', async () => {
    const { d, mara } = await story('Day 2')
    const f = runChecks(d, BUILTIN_CHECKS).filter((x) => x.check === 'travel-time')
    expect(f).toHaveLength(1)
    expect(f[0]!.message).toBe(
      'Mara Vey gets from Vey to The Gull in 1 day. 300 km by road, at 40 km a day, takes 7.5 days.',
    )
    expect(f[0]!.subjects).toEqual([mara.id])
    expect(
      runChecks(d, BUILTIN_CHECKS, { lang: 'fr' }).find((x) => x.check === 'travel-time')?.message,
    ).toBe(
      'Mara Vey va de Vey à The Gull en 1 jour. 300 km par la route, à 40 km par jour, prennent 7,5 jours.',
    )
    expect(journey(d, mara.id).map((s) => s.scene.id)).toEqual(['S1', 'S2'])
  })

  it('no finding with time enough, or without speeds', async () => {
    expect(
      runChecks((await story('Day 9')).d, BUILTIN_CHECKS).some((x) => x.check === 'travel-time'),
    ).toBe(false)
    expect(
      runChecks((await story('Day 2', {} as { road: number })).d, BUILTIN_CHECKS).some(
        (x) => x.check === 'travel-time',
      ),
    ).toBe(false)
  })

  it('places a journey step on this map, through a map inside it, or on another map', async () => {
    const { d } = await story('Day 2')
    const id = (name: string) => d.entries.find((e) => e.name === name)!.id
    const here = d.maps![0]!
    expect(placeOnMaps(d, id('The Gull'), [here], here)).toMatchObject({
      here: true,
      pin: { id: 'b' },
    })
    const vey: MapBoard = {
      id: 'v',
      name: 'Vey',
      map: { ...newMap('v.svg', 1), pins: [{ id: 'a', entry: id('Vey'), x: 0.5, y: 0.5 }] },
    }
    const inside: MapBoard = {
      id: 'i',
      name: 'Around Vey',
      map: {
        ...newMap('i.svg', 1),
        parent: { board: 'v', pin: 'a' },
        pins: [{ id: 'c', entry: id('Carrow'), x: 0.2, y: 0.2 }],
      },
    }
    expect(placeOnMaps(d, id('Carrow'), [vey, inside], vey)).toMatchObject({
      here: true,
      pin: { id: 'a' },
    })
    const { parent: _p, ...apart } = inside.map!
    void _p
    const other = { ...inside, map: apart }
    expect(placeOnMaps(d, id('The Gull'), [vey, other], vey)).toMatchObject({
      here: false,
      board: { id: 'i' },
      pin: { id: 'c' },
    })
    expect(placeOnMaps(d, id('Mara Vey'), [vey], vey)).toBeNull()
  })
})
