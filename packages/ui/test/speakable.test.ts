import { describe, expect, it } from 'vitest'
import { peaksOf } from '../src/voice/notes'
import { speakable, wordLength } from '../src/voice/speakable'

describe('a reply as it is read aloud', () => {
  it('reads one sentence at a time, without the Markdown marks, and knows where each sits', () => {
    const text =
      'Rousse **runs** the ferry. He knew Marta as a child.\n\n- First idea\n- Second one'
    const list = speakable(text, 'en')
    expect(list.map((u) => u.say)).toEqual([
      'Rousse runs the ferry.',
      'He knew Marta as a child.',
      'First idea',
      'Second one',
    ])
    // Offsets are the reply's own: the sentence spans its marks, a word maps past them.
    expect(text.slice(list[0]!.from, list[0]!.to)).toBe('Rousse **runs** the ferry.')
    const runs = list[0]!.say.indexOf('runs')
    expect(text.slice(list[0]!.at(runs), list[0]!.at(runs + 3) + 1)).toBe('runs')
    expect(text.slice(list[3]!.from, list[3]!.to)).toBe('Second one')
  })

  it('leaves code, tables and rules to the eye, and joins a wrapped sentence', () => {
    const text =
      'The plan\nis simple.\n\n```\nconst x = 1\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n---\n\nDone.'
    expect(speakable(text, 'en').map((u) => u.say)).toEqual(['The plan is simple.', 'Done.'])
  })

  it('finds a word’s length when the voice gives none', () => {
    expect(wordLength('Rousse runs.', 7)).toBe(5)
  })

  it('draws a recording’s loudness down to a few bars, the loudest at full height', () => {
    const peaks = peaksOf([0, 0.1, 0.2, 0.4, 0.2, 0.1, 0, 0], 4)
    expect(peaks).toEqual([0.25, 1, 0.5, 0])
    expect(peaksOf([], 3)).toEqual([0, 0, 0])
  })
})
