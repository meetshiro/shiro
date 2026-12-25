import { describe, expect, it } from 'vitest'
import { withoutMarkers, findAll, findOne, keepMarks, matchTypography } from '../src/agent/text'

// From "The Light at Heron Point", the sample book: the boat's name is in italics.
const HERON =
  "Jules bought the *Petrel* on the twenty-first, with three hundred and eighty pounds and a promise to paint Mr Fournier's shed, and took her out the same afternoon to learn her.\n\nHe brought the *Petrel* in to the old slip below the light, because it was closest, and found [[Odile Kerhervé|the keeper]] sitting on the rocks above it."

const at = (text: string, quote: string) =>
  findAll(text, quote).map((m) => text.slice(m.from, m.to))

describe('quotes without the signs of Markdown', () => {
  it('finds a quote written without the italics, and takes the marks in pairs', () => {
    expect(at(HERON, 'Jules bought the Petrel on the twenty-first')).toEqual([
      'Jules bought the *Petrel* on the twenty-first',
    ])
    // Ending on the italic word: the closing mark comes along.
    expect(at(HERON, 'He brought the Petrel')).toEqual(['He brought the *Petrel*'])
    // Starting on it: the opening one.
    expect(at(HERON, 'Petrel in to the old slip')).toEqual(['*Petrel* in to the old slip'])
    // The word alone stays inside its italics, so a change to it keeps them.
    expect(at(HERON, 'Petrel')).toHaveLength(2)
    expect(at(HERON, 'Petrel')[0]).toBe('Petrel')
  })

  it('reads a link by its label, and still matches a quote written as the text is', () => {
    expect(at(HERON, 'found the keeper sitting')).toEqual([
      'found [[Odile Kerhervé|the keeper]] sitting',
    ])
    expect(at(HERON, 'bought the *Petrel* on')).toEqual(['bought the *Petrel* on'])
    expect(findOne(HERON, 'the Petrel in to the old slip').ok).toBe(true)
  })

  it('drops the paragraph markers of read’s output from a quote', () => {
    expect(withoutMarkers('¶12 He brought the boat')).toBe('He brought the boat')
    expect(withoutMarkers('¶1 One.\n\n¶2 Two.')).toBe('One.\n\nTwo.')
    expect(at(HERON, '¶2 He brought the Petrel in')).toEqual(['He brought the *Petrel* in'])
    expect(at(HERON, '¶1 Jules bought the *Petrel*')).toEqual(['Jules bought the *Petrel*'])
  })

  it('keeps the italics and links of the passage on the words a rewrite keeps', () => {
    expect(keepMarks('He sailed the Petrel in', 'He brought the *Petrel* in')).toBe(
      'He sailed the *Petrel* in',
    )
    expect(
      keepMarks('and found the keeper asleep', 'and found [[Odile Kerhervé|the keeper]] sitting'),
    ).toBe('and found [[Odile Kerhervé|the keeper]] asleep')
    // A rewrite with marks of its own, or without the word, is left as written.
    expect(keepMarks('He sailed the _Petrel_ in', 'the *Petrel*')).toBe('He sailed the _Petrel_ in')
    expect(keepMarks('He sailed the boat in', 'the *Petrel*')).toBe('He sailed the boat in')
    expect(
      matchTypography('"Go," said the Petrel man.', '“Stay,” said the *Petrel* man.', 'en'),
    ).toBe('“Go,” said the *Petrel* man.')
  })
})
