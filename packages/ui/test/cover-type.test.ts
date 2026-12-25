import { describe, expect, it } from 'vitest'
import { fitLine, fitTitle, wrapText, type Measure } from '../src/components/publish/coverType'

// The type on a kept cover (docs/start-with-ai, "The cover"), laid out as the step shows it. A
// character is as wide as a tenth of the size here, plus the letter spacing, as CSS spaces it.
const at =
  (size: number): Measure =>
  (text, track) =>
    [...text].length * (size / 10 + track)

describe('the cover’s type', () => {
  it('breaks between words, and inside a word too long for a line', () => {
    expect(wrapText('The Still Lake', 60, 0, at(100))).toEqual(['The', 'Still', 'Lake'])
    expect(wrapText('Unputdownable', 60, 0, at(100))).toEqual(['Unputd', 'ownabl', 'e'])
  })

  it('breaks a title with no spaces, as Japanese or Chinese have, by character', () => {
    expect(wrapText('静かな湖のほとりで', 40, 0, at(100))).toEqual(['静かな湖', 'のほとり', 'で'])
  })

  it('counts the letter spacing in every line, as the screen does', () => {
    expect(wrapText('AB CD', 50, 0, at(100))).toEqual(['AB CD'])
    expect(wrapText('AB CD', 50, 2, at(100))).toEqual(['AB', 'CD'])
  })

  it('keeps a title to three lines, cut with an ellipsis when no size fits it', () => {
    const long = 'word '.repeat(300).trim()
    const { lines, size } = fitTitle(long, { size: 240, track: 0, width: 1340 }, at)
    expect(lines).toHaveLength(3)
    expect(lines[2]).toMatch(/…$/)
    expect(lines.every((l) => at(size)(l, 0) <= 1340)).toBe(true)
    // A short one stays as large as it can be.
    expect(fitTitle('Lake', { size: 240, track: 0, width: 1340 }, at)).toEqual({
      size: 240,
      lines: ['Lake'],
    })
  })

  it('makes a long pen name smaller until it fits on its line', () => {
    expect(fitLine('ANA', { size: 80, track: 0.14, width: 1340 }, at)).toBe(80)
    const long = 'MARIA DEL CARMEN FERNANDEZ DE LA TORRE Y ALVARADO'
    const s = fitLine(long, { size: 80, track: 0.14, width: 600 }, at)
    expect(s).toBeLessThan(80)
    expect(at(s)(long, Math.round(s * 0.14))).toBeLessThanOrEqual(600)
  })
})
