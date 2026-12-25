import { describe, expect, it } from 'vitest'
import { createShiroI18n, LOCALES, messages } from '../src/i18n'
import { VERSION_NAME_KEYS, VERSION_NAMES } from '../src/i18n/versionNames'
import { namedByShiro, snapshotLabel } from '../src/composables/snapshotLabel'

const tIn = (locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => {
  const i18n = createShiroI18n(locale)
  return (key: string, params?: Record<string, string>) => i18n.global.t(key, params ?? {})
}

describe('snapshotLabel', () => {
  it('shows a name Shiro kept in French in English, and the other way round', () => {
    expect(snapshotLabel('Première modification du jour', tIn('en'))).toBe(
      'First change of the day',
    )
    expect(snapshotLabel('After half an hour of writing', tIn('fr'))).toBe(
      'Après une demi-heure d’écriture',
    )
  })

  it('carries what a name holds', () => {
    expect(snapshotLabel('Avant de remplacer “Rousse”', tIn('en'))).toBe(
      tIn('en')('replace.snapshotName', { find: '“Rousse”' }),
    )
  })

  it('leaves the names the writer typed as they are', () => {
    expect(snapshotLabel('Before the storm rewrite', tIn('fr'))).toBe('Before the storm rewrite')
    expect(snapshotLabel('Draft for Léa', tIn('en'))).toBe('Draft for Léa')
  })

  it('tells Shiro’s names from the writer’s, so a version Shiro kept is not “Named by you”', () => {
    // A World rename with "Update the text" keeps each scene first, under Shiro's name for it.
    expect(namedByShiro(tIn('en')('world.rename.snapshot', { name: 'Rousse' }))).toBe(true)
    expect(namedByShiro(tIn('fr')('world.rename.snapshot', { name: 'Rousse' }))).toBe(true)
    expect(namedByShiro('Before restore')).toBe(true)
    expect(namedByShiro('Before the storm rewrite')).toBe(false)
    expect(namedByShiro('Draft for Léa')).toBe(false)
  })

  it('knows the names in every language exactly as each language says them', () => {
    // The table is always loaded; the languages are not. It must repeat them word for word.
    expect(Object.keys(VERSION_NAMES).sort()).toEqual([...LOCALES].sort())
    for (const locale of LOCALES)
      for (const key of VERSION_NAME_KEYS) {
        let said: unknown = messages[locale]
        for (const part of key.split('.')) said = (said as Record<string, unknown>)[part]
        expect(VERSION_NAMES[locale][key], `${locale} ${key}`).toBe(said)
      }
  })
})
