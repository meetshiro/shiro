import type { HistoryEntry, HistoryOp } from '../src'
import { describe, expect, it } from 'vitest'
import { isOutlineChange, isPlaceOp } from '../src'

const entry = (ops: HistoryOp[], more: Partial<HistoryEntry> = {}): HistoryEntry =>
  ({ id: '1', start: '', end: '', source: 'writer', ops, ...more }) as HistoryEntry
const place = { parent: 'Chapter 1', title: 'Chapter 1', index: 0 }
const move: HistoryOp = { kind: 'move', node: 's1', title: 'Pier', from: place, to: place }
const create: HistoryOp = { kind: 'create', node: 's2', title: 'Dusk', nodeKind: 'scene' }
const meta: HistoryOp = { kind: 'meta', node: 's1', title: 'Pier', changes: [] }
const text = (typing: boolean): HistoryOp => ({
  kind: 'text',
  node: 's1',
  title: 'Pier',
  blob: 'b',
  p: 0,
  s: 0,
  mid: '',
  words: 3,
  typing,
})
const worldEntry = {
  kind: 'entry',
  node: 'w1',
  title: 'Mara',
  path: 'world/mara.md',
  before: 'a',
  after: 'b',
} as unknown as HistoryOp

describe('isOutlineChange', () => {
  it('takes a move, a new scene and a card’s details', () => {
    expect(isOutlineChange(entry([move]))).toBe(true)
    expect(isOutlineChange(entry([create]))).toBe(true)
    expect(isOutlineChange(entry([meta]))).toBe(true)
  })

  it('leaves the text, World entries and empty entries out', () => {
    expect(isOutlineChange(entry([text(true)]))).toBe(false)
    expect(isOutlineChange(entry([text(false)]), () => false)).toBe(false)
    expect(isOutlineChange(entry([worldEntry]))).toBe(false)
    expect(isOutlineChange(entry([]))).toBe(false)
  })

  it('takes a split or merge, whose text goes with the cards it reshapes, but never typing', () => {
    expect(isOutlineChange(entry([text(false), create], { what: 'split' }))).toBe(true)
    expect(isOutlineChange(entry([text(true), create]))).toBe(false)
  })

  it('leaves notes out', () => {
    expect(isOutlineChange(entry([{ ...create, nodeKind: 'note' } as HistoryOp]))).toBe(false)
    expect(isOutlineChange(entry([move]), (id) => id === 's1')).toBe(false)
  })
})

describe('isPlaceOp', () => {
  it('is where a scene is and what it is called, not its details', () => {
    expect(isPlaceOp(move)).toBe(true)
    expect(isPlaceOp(create)).toBe(true)
    expect(isPlaceOp(meta)).toBe(false)
    expect(isPlaceOp(text(true))).toBe(false)
  })
})
