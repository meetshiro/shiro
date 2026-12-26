import { describe, expect, it } from 'vitest'
import { markRuns, plainMarks } from '../src/components/base/marks'

describe('marks in a card’s copy', () => {
  it('cuts a string into its bold, italic and highlighted runs', () => {
    expect(markRuns('One **two** and *three*, ==four==.')).toEqual([
      { part: 'One ', as: null },
      { part: 'two', as: 'strong' },
      { part: ' and ', as: null },
      { part: 'three', as: 'em' },
      { part: ', ', as: null },
      { part: 'four', as: 'mark' },
      { part: '.', as: null },
    ])
  })
  it('never shows the stars of a bold inside a highlight', () => {
    const s = 'You have ==**1,200 extra credits**== to keep going.'
    expect(markRuns(s)[1]).toEqual({ part: '1,200 extra credits', as: 'mark' })
    expect(plainMarks(s)).toBe('You have 1,200 extra credits to keep going.')
  })
})
