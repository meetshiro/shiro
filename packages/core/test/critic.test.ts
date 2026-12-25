import { describe, expect, it } from 'vitest'
import { criticSuggestions, rejectCriticMarkup, resolveCriticMarkup } from '../src'

const text =
  'She {++quietly ++}left the {--old --}house. It was {~~cold~>bitter~~}. {==The door==}{>>Which door?<<} shut.{>>Check the tense.<<}'

describe('CriticMarkup suggestions', () => {
  it('lists each suggestion, a highlight with the comment that follows it', () => {
    const list = criticSuggestions(text)
    expect(list.map((s) => s.kind)).toEqual(['add', 'del', 'sub', 'highlight', 'comment'])
    expect(list[2]).toMatchObject({ text: 'cold', with: 'bitter' })
    expect(list[3]).toMatchObject({ text: 'The door', comment: 'Which door?' })
    expect(list[4]).toMatchObject({ comment: 'Check the tense.' })
    for (const s of list) expect(text.slice(s.from, s.to)).toBe(s.raw)
  })

  it('accepts or rejects all of them, or the ones picked', () => {
    expect(resolveCriticMarkup(text, true)).toBe(
      'She quietly left the house. It was bitter. The door shut.',
    )
    expect(resolveCriticMarkup(text, false)).toBe(rejectCriticMarkup(text))
    expect(resolveCriticMarkup(text, true, (s) => s.kind === 'sub')).toBe(
      'She {++quietly ++}left the {--old --}house. It was bitter. {==The door==}{>>Which door?<<} shut.{>>Check the tense.<<}',
    )
  })
})
