import { describe, expect, it } from 'vitest'
import {
  cleanShelf,
  shelfOrder,
  pinOnShelf,
  SHELF_MAX,
  SHELF_TONES,
  shelfToneOf,
  toneOnShelf,
} from '../src/shelf'

describe('cleanShelf', () => {
  it('keeps known colours and unique ids, drops the rest', () => {
    expect(
      cleanShelf({
        pinned: ['a', 'b', 'a', 3, '', 'x\u0000y'],
        tones: { a: 'plum', b: 'pink', c: 'moss', '': 'slate' },
        other: true,
      }),
    ).toEqual({ pinned: ['a', 'b'], tones: { a: 'plum', c: 'moss' } })
  })

  it('reads anything else as an empty shelf', () => {
    expect(cleanShelf(null)).toEqual({})
    expect(cleanShelf([])).toEqual({})
    expect(cleanShelf({ pinned: 'a', tones: ['plum'] })).toEqual({})
  })

  it('keeps at most SHELF_MAX of each', () => {
    const ids = Array.from({ length: SHELF_MAX + 10 }, (_, i) => `p${i}`)
    const s = cleanShelf({ pinned: ids, tones: Object.fromEntries(ids.map((id) => [id, 'moss'])) })
    expect(s.pinned).toHaveLength(SHELF_MAX)
    expect(Object.keys(s.tones!)).toHaveLength(SHELF_MAX)
  })
})

describe('pinOnShelf', () => {
  it('puts the book pinned last at the top, once', () => {
    let s = pinOnShelf({}, 'a', true)
    s = pinOnShelf(s, 'b', true)
    s = pinOnShelf(s, 'a', true)
    expect(s.pinned).toEqual(['a', 'b'])
  })

  it('unpins, and leaves no empty list behind', () => {
    const s = pinOnShelf({ pinned: ['a'], tones: { a: 'plum' } }, 'a', false)
    expect(s).toEqual({ tones: { a: 'plum' } })
  })
})

describe('toneOnShelf', () => {
  it('picks a colour and goes back to the one the id gives', () => {
    const s = toneOnShelf({}, 'a', 'ochre')
    expect(s.tones).toEqual({ a: 'ochre' })
    expect(toneOnShelf(s, 'a', null)).toEqual({})
  })
})

describe('shelfToneOf', () => {
  it('gives every id one of the colours, the same each time', () => {
    for (const id of ['a', 'b', '7f3c', 'local:abc']) expect(SHELF_TONES).toContain(shelfToneOf(id))
    expect(shelfToneOf('7f3c')).toBe(shelfToneOf('7f3c'))
  })
})

describe('shelfOrder', () => {
  it('lists the pinned books first, the one pinned last at the top, the others as they were', () => {
    const items = ['a', 'b', 'c', 'd']
    expect(shelfOrder(items, (x) => x, { pinned: ['d', 'b', 'gone'] })).toEqual([
      'd',
      'b',
      'a',
      'c',
    ])
    expect(shelfOrder(items, (x) => x, {})).toEqual(items)
  })
})
