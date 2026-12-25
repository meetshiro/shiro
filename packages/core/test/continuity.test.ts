import { describe, expect, it } from 'vitest'
import {
  continuityFindings,
  deathBook,
  MemoryFs,
  readContinuity,
  World,
  type BinderNode,
} from '../src'

const scene = (id: string, meta: Record<string, unknown>): BinderNode => ({
  id,
  kind: 'scene',
  title: `Scene ${id}`,
  path: `${id}.md`,
  words: 10,
  meta,
  children: [],
})

async function world() {
  const w = await World.open(new MemoryFs(), 'World')
  await w.create('character', 'Mara Vey', { aliases: ['Mara'], age: { 1: 27, 2: 25 } })
  await w.create('character', 'Elin', { life: { 1: 'alive', 2: 'dead' } })
  await w.create('character', 'Rousse', { died: 'Day 9' })
  return w
}

describe('continuity checks', () => {
  it('finds one character in two places at the same story time', async () => {
    const f = continuityFindings(
      [
        scene('a', { pov: '[[Mara]]', location: '[[Harbour]]', story_time: 'Day 3, dusk' }),
        scene('b', { cast: ['[[Mara Vey]]'], location: '[[Inn]]', story_time: 'Day 3, dusk' }),
        scene('c', { cast: ['[[Mara]]'], location: '[[Inn]]', story_time: 'Day 4' }),
      ],
      await world(),
      null,
    )
    const place = f.find((x) => x.kind === 'place')!
    expect(place).toMatchObject({
      who: 'Mara Vey',
      places: ['Harbour', 'Inn'],
      time: 'Day 3, dusk',
    })
    expect(place.passages.map((p) => p.scene)).toEqual(['a', 'b'])
  })

  it('flags a character on stage after the book of their death', async () => {
    const w = await world()
    const scenes = [scene('a', { cast: ['[[Elin]]'] }), scene('b', { mentioned: ['[[Elin]]'] })]
    expect(continuityFindings(scenes, w, 2).filter((x) => x.kind === 'death')).toEqual([])
    const late = continuityFindings(scenes, w, 3).find((x) => x.kind === 'death')!
    expect(late).toMatchObject({ who: 'Elin', diedIn: 2 })
    expect(late.passages.map((p) => p.scene)).toEqual(['a'])
    expect(deathBook({ died: 'Day 9' }, 2)).toBe(0)
  })

  it('flags an age that goes down, with a stable id', async () => {
    const w = await world()
    const a = continuityFindings([], w, 2).find((x) => x.kind === 'age')!
    expect(a).toMatchObject({ who: 'Mara Vey', books: [1, 2], ages: [27, 25] })
    expect(continuityFindings([], w, 2).find((x) => x.kind === 'age')!.id).toBe(a.id)
  })

  it('reads the dismissed list and survives a broken file', () => {
    expect(readContinuity('{"dismissed":["x",3]}')).toEqual({ dismissed: ['x'], found: [] })
    expect(readContinuity('nope')).toEqual({ dismissed: [], found: [] })
  })
})
