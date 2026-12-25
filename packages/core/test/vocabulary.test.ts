import { describe, expect, it } from 'vitest'
import { dictationPrompt, dictationVocabulary } from '../src'

const entries = [
  { id: 'a', name: 'Aelith Varn', aliases: ['Aelith'] },
  { id: 'm', name: 'Morwen', aliases: [] },
  { id: 'k', name: 'Kestrel Vale', aliases: ['the Vale'] },
]

describe('dictation vocabulary', () => {
  it('puts names in the scene first, then the style sheet, then the rest', () => {
    const terms = dictationVocabulary({
      entries,
      style: [
        { word: 'grimoire', kind: 'invented' },
        { word: 'Morwen', kind: 'fixed' },
      ],
      text: 'Morwen waited at the gate.',
    })
    expect(terms.map((t) => t.text)).toEqual([
      'Morwen',
      'grimoire',
      'Aelith',
      'Aelith Varn',
      'Kestrel Vale',
      'the Vale',
    ])
    // A name in both keeps the higher boost, once.
    expect(terms.filter((t) => t.text === 'Morwen')).toEqual([{ text: 'Morwen', boost: 8 }])
  })

  it('keeps to the limit', () => {
    expect(dictationVocabulary({ entries, style: [], limit: 2 })).toHaveLength(2)
  })
})

describe('the Whisper prompt', () => {
  it('names the terms, then ends with the last words before the caret', () => {
    const terms = dictationVocabulary({ entries, style: [] })
    expect(dictationPrompt(terms, 'The rain had stopped.\n\nShe looked up.', 'en')).toBe(
      'Names: Aelith, Aelith Varn, Kestrel Vale, Morwen, the Vale. The rain had stopped. She looked up.',
    )
    expect(dictationPrompt(terms.slice(0, 1), '', 'fr')).toBe('Noms : Aelith.')
  })

  it('fits in the budget, cutting the oldest words at a word boundary', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ text: `Name${i}`, boost: 1 }))
    const before = 'word '.repeat(400)
    const p = dictationPrompt(many, before, 'en', 300)
    expect(p.length).toBeLessThanOrEqual(300)
    expect(p).toMatch(/^Names: Name0, /)
    expect(p).toMatch(/\. word word/)
  })
})
