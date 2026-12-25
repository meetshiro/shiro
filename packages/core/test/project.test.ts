import { describe, expect, it } from 'vitest'
import { isLensFor, lensesFor, thirdLens, unitWord } from '../src'

describe('project lenses', () => {
  it('gives fiction a World lens and non-fiction a Research lens', () => {
    expect(thirdLens('novel')).toBe('world')
    expect(thirdLens('short-stories')).toBe('world')
    expect(thirdLens('non-fiction')).toBe('research')
    expect(thirdLens('memoir')).toBe('research')
  })

  it('never has more than four lenses, Publish last', () => {
    for (const t of ['novel', 'memoir'] as const) {
      const l = lensesFor(t)
      expect(l).toHaveLength(4)
      expect(l.at(-1)).toBe('publish')
    }
  })

  it('checks lens membership', () => {
    expect(isLensFor('novel', 'world')).toBe(true)
    expect(isLensFor('novel', 'research')).toBe(false)
    expect(isLensFor('memoir', 'nope')).toBe(false)
  })

  it('names the unit of text by project type', () => {
    expect(unitWord('novel')).toBe('scene')
    expect(unitWord('non-fiction')).toBe('section')
  })
})
