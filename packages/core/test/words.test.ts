import { describe, expect, it } from 'vitest'
import { countChars, countWords } from '../src'

describe('the word count', () => {
  it('keeps Hindi words whole, vowel signs and virama inside them', () => {
    expect(countWords('हिन्दी में लिखी किताब')).toBe(4)
  })
  it('counts each kanji and kana of Japanese as one, and Latin words inside it as words', () => {
    expect(countWords('私はShiroで本を書く。')).toBe(8)
    expect(countWords('ラーメン')).toBe(4)
  })
  it('counts the words of the story, not its markup', () => {
    // A footnote's mark is not a word; its text is the writer's.
    expect(countWords('She ran.[^1]\n\n[^1]: Fast.')).toBe(3)
    // Of a substitution, the words that stay.
    expect(countWords('The {~~cat~>dog~~} sat.')).toBe(3)
    // A link's words, not its address.
    expect(countWords('See [the guide](https://example.org/wiki/some-page) now.')).toBe(4)
    expect(countWords('See [the guide](<notes/My Note.pdf> "A title") now.')).toBe(4)
    // A wikilink counts as the words it shows.
    expect(countWords('[[Mara Vey|Mara]] ran.')).toBe(2)
    expect(countWords('[[Mara Vey]] ran.')).toBe(3)
    expect(countWords('One <!-- hidden note here --> two')).toBe(2)
  })

  it('counts plain prose as before', () => {
    expect(countWords("L'eau was well-known in 1984, she said: “no”.")).toBe(8)
    expect(countWords('She {++quietly ++}left. {--Then--} rain. {>>why?<<}')).toBe(4)
    expect(countWords('A picture: ![The harbour at dusk](a.png "Dusk") there.')).toBe(3)
    expect(countWords('')).toBe(0)
  })
})

describe('countChars', () => {
  // As the word count line counted before: the text spread into its characters, twice.
  const slow = (text: string) => {
    const flat = text.replace(/\n+/g, '')
    return { all: [...flat].length, solid: [...flat.replace(/\s+/g, '')].length }
  }
  it('counts characters with and without spaces, never line breaks', () => {
    expect(countChars('')).toEqual({ all: 0, solid: 0 })
    expect(countChars('Rain fell.\n\nNobody waited.')).toEqual({ all: 24, solid: 22 })
  })
  it('counts as the slower way did, on every kind of space and character', () => {
    for (const text of [
      'Mara reached the harbour.\n\nShe waited.',
      '« Où ? » dit-elle ; puis : rien.\r\n\tTabbed thin　wide﻿.',
      'An emoji 😀 and a flag 🇫🇷, a rare 𠀋 ideogram.',
      '\n\n\n',
      '         ',
    ])
      expect(countChars(text)).toEqual(slow(text))
  })
})
