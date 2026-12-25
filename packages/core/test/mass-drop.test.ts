import { describe, expect, it } from 'vitest'
import { massDrop } from '../src/sync/restore-snapshot'

const book = (files: number, words: number) => ({ files, words })

describe('massDrop', () => {
  it('needs a real amount of text gone, not 30% of a near-empty manuscript', () => {
    // A one-word scene emptied.
    expect(massDrop(book(2, 1), book(2, 0))).toBe(false)
    // A short cut in a short manuscript: 89 of 274 words.
    expect(massDrop(book(5, 274), book(5, 185))).toBe(false)
  })

  it('still sees a large share of a real manuscript gone', () => {
    expect(massDrop(book(40, 5000), book(40, 1000))).toBe(true)
    // A whole manuscript wiped, as the server's snapshot test does.
    expect(massDrop(book(3, 1000), book(3, 0))).toBe(true)
  })

  it('leaves ordinary editing alone', () => {
    expect(massDrop(book(40, 5000), book(40, 4900))).toBe(false)
    expect(massDrop(book(40, 5000), book(40, 5400))).toBe(false)
  })

  it('keeps the map-entry rule as it was', () => {
    expect(massDrop(book(40, 0), book(20, 0))).toBe(true)
    expect(massDrop(book(31, 10), book(1, 10))).toBe(true)
    expect(massDrop(book(19, 0), book(0, 0))).toBe(false)
    expect(massDrop(book(200, 0), book(180, 0))).toBe(false)
  })
})
