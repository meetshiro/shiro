import { describe, expect, it } from 'vitest'
import { analyzeProse } from '../src'
import { englishTagger } from '../src/prose/tagger-en'

const tagged = (text: string) => analyzeProse(text, { lang: 'en', tagger: englishTagger })

describe('the English tagger', () => {
  it('tags each word, past quotation marks, contractions and hyphens', () => {
    const text = '“Wait,” Kelly didn’t say; the curly-haired boy ran.'
    const words = [...text.matchAll(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)].map((m) => ({
      from: m.index,
      to: m.index + m[0].length,
    }))
    const tags = englishTagger.tag(text, words)
    expect(tags).toHaveLength(words.length)
    expect(tags.map((t) => t?.pos)).toEqual([
      'verb',
      'noun',
      'verb',
      'verb',
      'other',
      'adjective',
      'noun',
      'verb',
    ])
    expect(tags[1]?.name).toBe(true)
    expect(tags[7]?.root).toBe('run')
  })

  it('hears echoes between forms of one word', () => {
    const text = 'She sang at the wake. They were singing still.'
    expect(tagged(text).echoes).toEqual([{ word: 'sang', count: 2 }])
    expect(analyzeProse(text, { lang: 'en' }).echoes).toEqual([])
  })

  it('finds nouns, verbs and adjectives for the linguistic focus', () => {
    const r = tagged('The old dog slept.')
    const words = (k: 'noun' | 'verb' | 'adjective') =>
      r.parts![k].map((x) => 'The old dog slept.'.slice(x.from, x.to))
    expect([words('noun'), words('verb'), words('adjective')]).toEqual([
      ['dog'],
      ['slept'],
      ['old'],
    ])
    expect(analyzeProse('The old dog slept.', { lang: 'en' }).parts).toBeNull()
  })

  it('leaves French alone', () => {
    expect(analyzeProse('Le chien dort.', { lang: 'fr', tagger: englishTagger }).parts).toBeNull()
  })
})
