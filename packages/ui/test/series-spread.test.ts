import { describe, expect, it } from 'vitest'
import { seriesOutline, type Card } from '../src/components/home/seriesSpread'

// A desk of 4 columns, 100 wide with a gap of 20, rows 150 high with a gap of 30.
const cell = (col: number, row: number): Card => ({
  left: col * 120,
  top: row * 180,
  width: 100,
  height: 150,
})
const opts = { padX: 8, padY: 13, radius: 10 }
const pieces = (cards: Card[]) => seriesOutline(cards, opts).paths.map((p) => p.edge)

describe('seriesOutline', () => {
  it('is one rounded box for books on one row, standing off them', () => {
    const { paths, top } = seriesOutline([cell(1, 0), cell(2, 0)], opts)
    expect(paths).toHaveLength(1)
    expect(top).toBe(-13)
    const { fill, edge } = paths[0]!
    expect(edge).toBe(fill)
    // Four corners, each an outward arc.
    expect(edge.match(/A/g)).toHaveLength(4)
    expect(edge).not.toMatch(/ 0 0 0 /)
    expect(edge).toMatch(/^M112 -3 /)
  })

  it('wraps to the next row as one piece, with its inward corners rounded too', () => {
    // From the second column to the end, then the first two of the next row.
    const [d, ...rest] = pieces([cell(1, 0), cell(2, 0), cell(3, 0), cell(0, 1), cell(1, 1)])
    expect(rest).toHaveLength(0)
    expect(d!.match(/A/g)).toHaveLength(8)
    // Two of them turn inward.
    expect(d!.match(/ 0 0 0 /g)).toHaveLength(2)
  })

  it('over three rows is one piece whose middle row runs edge to edge', () => {
    const cards = [cell(3, 0), ...[0, 1, 2, 3].map((c) => cell(c, 1)), cell(0, 2)]
    const [d, ...rest] = pieces(cards)
    expect(rest).toHaveLength(0)
    expect(d!.match(/A/g)).toHaveLength(8)
  })

  it('is two pieces when the rows do not overlap, each open where the series goes on', () => {
    const [first, next] = seriesOutline([cell(3, 0), cell(0, 1)], opts).paths
    // The first row's line starts and ends at its right edge, the next one's at its left.
    expect(first!.edge).toMatch(/^M468 -13 .* L468 163$/)
    expect(next!.edge).toMatch(/^M-8 167 .* L-8 343$/)
    expect(first!.fill).toBe(`${first!.edge} Z`)
  })

  it('drops corners that are none when a row is as wide as the one above', () => {
    const [d] = pieces([0, 1, 2, 3].flatMap((c) => [cell(c, 0), cell(c, 1)]))
    expect(d!.match(/A/g)).toHaveLength(4)
  })

  it('takes the books in any order', () => {
    expect(pieces([cell(1, 1), cell(3, 0), cell(0, 1), cell(2, 0)])).toEqual(
      pieces([cell(2, 0), cell(3, 0), cell(0, 1), cell(1, 1)]),
    )
  })

  it('draws nothing for no books', () => {
    expect(seriesOutline([], opts)).toEqual({ paths: [], top: 0 })
  })
})
