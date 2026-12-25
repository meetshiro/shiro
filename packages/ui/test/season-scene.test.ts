import { describe, expect, it } from 'vitest'
import { STILL_WATER, seasonScene } from '../src/focus/stillWater'

describe('seasonScene', () => {
  const at = (m: number) => seasonScene(new Date(2026, m, 15))
  it('paints first snow in winter, the sign-in page and Home alike', () => {
    expect([at(11), at(0), at(1)]).toEqual(['first-snow', 'first-snow', 'first-snow'])
  })
  it('turns with the year', () => {
    expect([at(2), at(4), at(5), at(7), at(8), at(10)]).toEqual([
      'rain',
      'rain',
      'lotus',
      'lotus',
      'evening-crossing',
      'evening-crossing',
    ])
  })
  it('only names scenes that exist', () => {
    for (let m = 0; m < 12; m++) expect(STILL_WATER.some((s) => s.id === at(m))).toBe(true)
  })
})
