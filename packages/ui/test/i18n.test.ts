import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'
import { detectLocale, messages } from '../src/i18n'

type Tree = { [k: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (typeof v === 'string') out[key] = v
    else Object.assign(out, flatten(v, key))
  }
  return out
}

type Translate = (key: string, values: object) => string

const en = flatten(messages.en as Tree)
const fr = flatten(messages.fr as Tree)
const de = flatten(messages.de as Tree)
const es = flatten(messages.es as Tree)
const hi = flatten(messages.hi as Tree)
const ja = flatten(messages.ja as Tree)
const others = { fr, de, es, hi, ja }

describe('interface strings', () => {
  it('ship in English, French, German, Spanish, Hindi and Japanese with the same keys', () => {
    for (const strings of Object.values(others))
      expect(Object.keys(strings).sort()).toEqual(Object.keys(en).sort())
  })

  it('keep the same placeholders in every language', () => {
    const holes = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort()
    for (const [lang, strings] of Object.entries(others))
      for (const key of Object.keys(en))
        expect(holes(strings[key]!), `${lang}.${key}`).toEqual(holes(en[key]!))
  })

  it('keep the same number of plural forms in German, Spanish, Hindi and Japanese', () => {
    const forms = (s: string) => s.replace(/\{'\|'\}/g, '').split('|').length
    for (const [lang, strings] of Object.entries({ de, es, hi, ja }))
      for (const key of Object.keys(en))
        expect(forms(strings[key]!), `${lang}.${key}`).toBe(forms(en[key]!))
  })

  it('follow the brand book: no exclamation marks, no em dashes, no emoji', () => {
    for (const strings of [en, fr, de, es, hi, ja])
      for (const [key, s] of Object.entries(strings)) {
        expect(s, key).not.toMatch(/[!！]/)
        expect(s, key).not.toMatch(/—/)
        expect(s, key).not.toMatch(/\p{Extended_Pictographic}/u)
      }
  })

  it('use German and Spanish typography: no space before : ; ? and no straight double quotes', () => {
    for (const [lang, strings] of Object.entries({ de, es }))
      for (const [key, s] of Object.entries(strings)) {
        expect(s, `${lang}.${key}`).not.toMatch(/ [:;?]/)
        expect(s, `${lang}.${key}`).not.toMatch(/“[^”„]*“|„[^“]*”/)
      }
  })

  it('use Hindi typography: no space before : ; ? and the danda, curly quotes, Western digits', () => {
    for (const [key, s] of Object.entries(hi)) {
      expect(s, key).not.toMatch(/ [:;?।]/)
      expect(s, key).not.toMatch(/“[^”]*“|”[^“]*”/)
      expect(s, key).not.toMatch(/[०-९]/)
    }
  })

  it('use Japanese typography: no space between Japanese words, 「」 quotes, full-width stops', () => {
    const jp = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー、。「」『』]'
    // Lists of search words (help pages, aliases) are words apart, in every language.
    const searchWords = (key: string) =>
      key.includes('.aliases.') ||
      (/^[a-z0-9 ,'-]+$/.test(en[key] ?? '') && en[key]!.split(' ').length >= 4)
    for (const [key, s] of Object.entries(ja)) {
      if (!searchWords(key)) expect(s, key).not.toMatch(new RegExp(`${jp} +${jp}`, 'u'))
      expect(s, key).not.toMatch(/[“”]/)
      // Alias and keyword lists are split on ASCII commas (aliasList), and the paste and invite
      // examples show a format that is: they keep them.
      const commaList = /\.(aliases|keywords)\.|\.(paste|invite)Placeholder$/.test(key)
      if (!commaList)
        expect(s, key).not.toMatch(
          /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}][,.](?!\w)/u,
        )
    }
  })

  it('use French typography: a non-breaking space before : ; ? and %, never a plain one', () => {
    for (const [key, s] of Object.entries(fr)) {
      expect(s, key).not.toMatch(/ [:;?%]/)
      expect(s, key).not.toMatch(/[^\s\u00a0\u202f][;?]/)
    }
  })

  it('use French typography: guillemets hold their words with non-breaking spaces', () => {
    for (const [key, s] of Object.entries(fr)) {
      expect(s, key).not.toMatch(/« /)
      expect(s, key).not.toMatch(/ »/)
    }
  })

  // Every string of six languages is compiled: over 5 s on a busy CI machine.
  it("all compile: a literal @ is written {'@'}, never bare", () => {
    const bad: string[] = []
    for (const [lang, strings] of [
      ['en', en],
      ['fr', fr],
      ['de', de],
      ['es', es],
      ['hi', hi],
      ['ja', ja],
    ] as const) {
      const options: object = {
        legacy: false,
        locale: lang,
        messages,
        missingWarn: false,
        fallbackWarn: false,
        warnHtmlMessage: false,
      }
      const translate = (createI18n(options).global as unknown as { t: Translate }).t
      for (const key of Object.keys(strings))
        try {
          translate(key, {})
        } catch {
          bad.push(`${lang}.${key}`)
        }
    }
    expect(bad).toEqual([])
  }, 30_000)

  it('detects the interface language from the system', () => {
    expect(detectLocale(['fr-CA', 'en'])).toBe('fr')
    expect(detectLocale(['de-DE', 'en-GB'])).toBe('de')
    expect(detectLocale(['es-MX'])).toBe('es')
    expect(detectLocale(['hi-IN', 'en-IN'])).toBe('hi')
    expect(detectLocale(['ja-JP'])).toBe('ja')
    expect(detectLocale(['ja'])).toBe('ja')
    expect(detectLocale(['it-IT', 'en-GB'])).toBe('en')
    expect(detectLocale(['it-IT'])).toBe('en')
  })
})

describe('keys used in the code', () => {
  it('all exist in the English strings', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs')
    const { join } = await import('node:path')
    const files: string[] = []
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.(vue|ts)$/.test(f)) files.push(p)
      }
    }
    walk(join(__dirname, '../src'))
    const missing: string[] = []
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z]+(?:\.[a-zA-Z]+)+)'/g)) {
        const key = m[1]!
        if (!(key in en)) missing.push(`${f.split('/src/')[1]}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('has the theme labels that the command palette builds by name', () => {
    // CommandPalette.vue asks for `palette.theme` plus the theme's name with a capital: these
    // keys are written whole nowhere in the code, so a search for unused strings misses them.
    for (const name of ['Paper', 'Ink', 'System']) {
      expect(en[`palette.theme${name}`], name).toBeTruthy()
      for (const strings of Object.values(others))
        expect(strings[`palette.theme${name}`], name).toBeTruthy()
    }
  })
})
