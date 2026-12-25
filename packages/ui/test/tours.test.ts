import { EXTENSION_IDS } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import de from '../src/i18n/de'
import en from '../src/i18n/en'
import es from '../src/i18n/es'
import fr from '../src/i18n/fr'
import { TOURS, textKey, type TourId } from '../src/onboarding/tours'

const at = (messages: unknown, key: string) =>
  key
    .split('.')
    .reduce<unknown>((m, k) => (m as Record<string, unknown> | undefined)?.[k], messages)

describe('lens tour words', () => {
  it('names claims only in a book with Sources on', () => {
    const [entries, add, links] = TOURS.research
    expect(textKey('research', add!, [])).toBe('tour.research.new.text')
    expect(textKey('research', add!, ['sources'])).toBe('tour.research.new.sources')
    expect(textKey('research', links!, ['ideas'])).toBe('tour.research.links.text')
    expect(textKey('research', entries!, ['sources'])).toBe('tour.research.entries.sources')
    expect(textKey('research', entries!, ['sources', 'ideas'])).toBe(
      'tour.research.entries.sourcesIdeas',
    )
    for (const s of TOURS.research) {
      const plain = at(en, textKey('research', s, []))
      expect(plain).toBeTypeOf('string')
      expect(plain as string).not.toMatch(/claim|source/i)
    }
  })

  it('has every step’s words in every language, whatever is on', () => {
    for (const [tour, steps] of Object.entries(TOURS) as [TourId, (typeof TOURS)[TourId]][])
      for (const s of steps)
        for (const on of [[], [...EXTENSION_IDS], ...(s.texts ?? []).map((v) => v.needs)])
          for (const m of [en, fr, de, es])
            expect(at(m, textKey(tour, s, on)), `${tour}.${s.id}`).toBeTypeOf('string')
  })
})
