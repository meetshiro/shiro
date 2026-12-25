import { describe, expect, it } from 'vitest'
import {
  defaultSpelling,
  languageOf,
  regionOf,
  spaceBeforeMarks,
  spellingOf,
  spellingsFor,
} from '../src'

describe('spelling variants', () => {
  it('gives every language regional variants, its default first', () => {
    expect(spellingsFor('en')).toEqual(['en-US', 'en-GB', 'en-CA', 'en-AU'])
    expect(spellingsFor('fr')).toEqual(['fr-FR', 'fr-CA', 'fr-BE', 'fr-CH'])
    expect(defaultSpelling('fr')).toBe('fr-FR')
  })

  it('falls back to the language default for a missing or foreign variant', () => {
    expect(spellingOf({ language: 'en' })).toBe('en-US')
    expect(spellingOf({ language: 'en', spelling: 'en-GB' })).toBe('en-GB')
    expect(spellingOf({ language: 'fr', spelling: 'en-GB' })).toBe('fr-FR')
    expect(spellingOf({ language: 'en', spelling: 'en-NZ' })).toBe('en-US')
  })

  it('spaces ; ! ? in French except in Quebec', () => {
    expect(spaceBeforeMarks('fr-FR')).toBe(true)
    expect(spaceBeforeMarks('fr-BE')).toBe(true)
    expect(spaceBeforeMarks('fr-CH')).toBe(true)
    expect(spaceBeforeMarks(undefined)).toBe(true)
    expect(spaceBeforeMarks('fr-CA')).toBe(false)
  })

  it('names the language and the region of a variant', () => {
    expect(languageOf('fr-CA')).toBe('fr')
    expect(languageOf('en-AU')).toBe('en')
    expect(regionOf('en-GB')).toBe('GB')
    expect(regionOf('fr-CH')).toBe('CH')
  })
})
