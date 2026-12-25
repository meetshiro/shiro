import { describe, expect, it } from 'vitest'
import { DRAFT_AIM_MIN, draftAims, type AimedScene } from '../src/progress'

const scene = (
  id: string,
  aim: number | null,
  words = 0,
  own: number | null = null,
): AimedScene => ({
  id,
  words,
  aim,
  own,
})
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)

describe('draftAims', () => {
  it('comes to the target when a part has no scene to hold its share', () => {
    // Two acts of 25% each held two scenes; the last half of the book opened in none.
    const scenes = [scene('a', 5000), scene('b', 5000)]
    const r = draftAims(20_000, scenes, ['a', 'b'])
    expect(r).toEqual({ a: 10_000, b: 10_000 })
  })

  it('keeps the plan’s proportions', () => {
    const scenes = [scene('a', 1000), scene('b', 3000)]
    expect(draftAims(8000, scenes, ['a', 'b'])).toEqual({ a: 2000, b: 6000 })
  })

  it('gives scenes without an aim the usual share', () => {
    const scenes = [scene('a', 2000), scene('b', null), scene('c', 2000)]
    const r = draftAims(9000, scenes, ['a', 'b', 'c'])
    expect(r).toEqual({ a: 3000, b: 3000, c: 3000 })
  })

  it('shares the target evenly without any aim', () => {
    const scenes = ['a', 'b', 'c', 'd'].map((id) => scene(id, null))
    expect(sum(draftAims(10_000, scenes, ['a', 'b', 'c', 'd']))).toBe(10_000)
  })

  it('keeps the writer’s own targets and shares the rest', () => {
    const scenes = [scene('a', 4000, 0, 4000), scene('b', 1000), scene('c', 1000)]
    expect(draftAims(10_000, scenes, ['a', 'b', 'c'])).toEqual({ a: 4000, b: 3000, c: 3000 })
  })

  it('makes up for drafts that came out short, within bounds', () => {
    const scenes = [
      scene('a', 1000, 700),
      scene('b', 1000, 700),
      scene('c', 1000),
      scene('d', 1000),
    ]
    // 600 words short over two scenes still to write: 300 more each.
    expect(draftAims(4000, scenes, ['c', 'd'])).toEqual({ c: 1300, d: 1300 })
    // Far short: never more than half again the plan.
    const far = [scene('a', 1000, 100), scene('b', 1000, 100), scene('c', 1000), scene('d', 1000)]
    expect(draftAims(4000, far, ['c', 'd'])).toEqual({ c: 1500, d: 1500 })
  })

  it('writes less after drafts that ran long, never under the least', () => {
    const scenes = [scene('a', 1000, 1300), scene('b', 1000)]
    expect(draftAims(2000, scenes, ['b'])).toEqual({ b: 700 })
    const over = [scene('a', 1000, 5000), scene('b', 1000)]
    expect(draftAims(2000, over, ['b'])).toEqual({ b: 670 })
    const tiny = [scene('a', 200, 2000), scene('b', 200)]
    expect(draftAims(400, tiny, ['b']).b).toBe(DRAFT_AIM_MIN)
  })

  it('asks evenly through the book of a model that writes a steady share short', () => {
    // 40 scenes of 2,000 for 80,000, the model writing 85% of what it is asked.
    const scenes = Array.from({ length: 40 }, (_, i) => scene(`s${i}`, 2000))
    const asks: number[] = []
    let asked = 0
    let wrote = 0
    for (const [i, s] of scenes.entries()) {
      const todo = scenes.slice(i).map((x) => x.id)
      const ask = draftAims(80_000, scenes, todo, asked && wrote ? asked / wrote : 1)[s.id]!
      asks.push(ask)
      s.words = Math.round(ask * 0.85)
      asked += ask
      wrote += s.words
    }
    // The asks stay level after the first scene, under the 1.5x limit, and the book lands.
    expect(Math.max(...asks.slice(1)) - Math.min(...asks.slice(1))).toBeLessThanOrEqual(60)
    expect(Math.max(...asks)).toBeLessThan(2500)
    expect(Math.abs(wrote - 80_000)).toBeLessThan(800)
  })

  it('leaves the plan as it is without a target', () => {
    const scenes = [scene('a', 1200), scene('b', null), scene('c', null, 0, 900)]
    expect(draftAims(null, scenes, ['a', 'b', 'c'])).toEqual({ a: 1200, c: 900 })
  })

  it('holds a book of short scenes to its target', () => {
    const all = (n: number, aim: number | null) => {
      const scenes = Array.from({ length: n }, (_, i) => scene(`s${i}`, aim))
      return { scenes, ids: scenes.map((s) => s.id) }
    }
    // A half-hour screenplay: 6,000 words over 24 scenes; 10,000 over 50 scenes of 200.
    const short = all(24, null)
    expect(sum(draftAims(6000, short.scenes, short.ids))).toBe(6000)
    const many = all(50, 200)
    expect(sum(draftAims(10_000, many.scenes, many.ids))).toBe(10_000)
  })

  it('answers only for the scenes still to write', () => {
    const scenes = [scene('a', 1000, 1000), scene('b', 1000)]
    expect(Object.keys(draftAims(2000, scenes, ['b']))).toEqual(['b'])
  })
})
