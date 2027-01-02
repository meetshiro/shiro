import { describe, expect, it } from 'vitest'
import { LOCALES, messages } from '../src/i18n'
import { touchText } from '../src/i18n/touch'

/** What a pointer does, in each language: none of it is said on a touch screen. */
const POINTER = {
  en: /\bclick|this computer|\bhover\b/i,
  fr: /\bcliqu(?!é\b)|\bclic\b|cet ordinateur|survole/i,
  de: /klick|diese[mnrs] computer/i,
  es: /\bclic\b|este (equipo|ordenador)\b/i,
  hi: /क्लिक|(इस|इसी|यह) कंप्यूटर/,
  ja: /クリック|このコンピューター/,
} as const
const KEEP = /(^|\.)(clickHint|clineAdd)$/

function strings(v: unknown, path = ''): [string, string][] {
  if (typeof v === 'string') return [[path, v]]
  if (!v || typeof v !== 'object') return []
  return Object.entries(v).flatMap(([k, x]) => strings(x, path ? `${path}.${k}` : k))
}

describe('the words of a touch screen', () => {
  for (const l of LOCALES)
    it(`leaves no click and no “this computer” in ${l}`, () => {
      const left = strings(messages[l])
        .filter(([k]) => !KEEP.test(k))
        .map(([k, s]) => [k, touchText(l, k, s)] as const)
        .filter(([, s]) => POINTER[l].test(s))
      expect(left).toEqual([])
    })

  it('keeps every placeholder', () => {
    for (const l of LOCALES)
      for (const [k, s] of strings(messages[l])) {
        const names = (x: string) => (x.match(/\{\w+\}/g) ?? []).sort()
        expect(names(touchText(l, k, s)), `${l} ${k}`).toEqual(names(s))
      }
  })

  it('says it as a person would', () => {
    expect(touchText('en', 'a', 'Double-click to rename.')).toBe('Double-tap to rename.')
    expect(touchText('fr', 'a', 'Cliquez une carte')).toBe('Appuyez sur une carte')
    expect(touchText('de', 'a', 'Auf diesem Computer')).toBe('Auf diesem Gerät')
    expect(touchText('es', 'a', 'Haz clic en una carta')).toBe('Toca una carta')
  })
})
