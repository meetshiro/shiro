import { describe, expect, it } from 'vitest'
import { createShiroI18n } from '../src/i18n'
import { todayLine } from '../src/composables/todayLine'

const line = (
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  done: number,
  target: number | null,
) => {
  const { t, n } = createShiroI18n(locale).global
  return todayLine(
    (key, named) => t(key, named),
    (value, format) => n(value, format),
    done,
    target,
  )
}

describe('todayLine', () => {
  it('counts toward the daily goal until it is reached', () => {
    expect(line('en', 120, 253)).toBe('Today: 120 of 253 words')
    expect(line('en', 253, 253)).toBe('Today: 253 of 253 words')
  })

  it('never says more words than the goal "of" the goal', () => {
    expect(line('en', 342, 253)).toBe('Today: 342 words, past your goal of 253')
    expect(line('fr', 342, 253)).toBe('Aujourd’hui : 342 mots, au-delà de votre objectif de 253')
    for (const locale of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
      expect(line(locale, 342, 253)).toContain('342')
      expect(line(locale, 342, 253)).not.toBe(line(locale, 253, 253).replace('253', '342'))
    }
  })

  it('gives the words alone when there is no goal', () => {
    expect(line('en', 342, null)).toBe('Today: 342 words')
    expect(line('en', 342, 0)).toBe('Today: 342 words')
  })
})

describe('the translation estimate', () => {
  const said = (locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', key: string) =>
    createShiroI18n(locale).global.t(`publish.translate.${key}`, {
      words: '256',
      scenes: '9',
      model: 'Gemma 4 E2B',
      cost: '$0.02',
    })

  it('says a local model is free in a sentence of its own, not "About free"', () => {
    expect(said('en', 'estimateFree')).toBe(
      '256 words to translate in 9 scenes, with Gemma 4 E2B. Free on this computer.',
    )
    expect(said('fr', 'estimateFree')).toBe(
      '256 mots à traduire dans 9 scènes, avec Gemma 4 E2B. Gratuit sur cet ordinateur.',
    )
    expect(said('en', 'estimate')).toBe(
      '256 words to translate in 9 scenes, with Gemma 4 E2B. About $0.02.',
    )
  })
})
