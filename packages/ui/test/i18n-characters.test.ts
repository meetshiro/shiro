import { afterEach, describe, expect, it } from 'vitest'
import { messages } from '../src/i18n'
import { countCharacters, inCharacters } from '../src/i18n/characters'
import { createAppI18n, setCountUnit, setSceneWord } from '../src/i18n/messages'

// A Japanese book is counted in characters (文字), any other in words (語): src/i18n/characters.ts.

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
const words = flatten(messages.ja as unknown as Tree)
const characters = flatten(countCharacters(messages.ja) as unknown as Tree)

afterEach(() => {
  setCountUnit('words')
  setSceneWord('scene')
})

describe('Japanese counts', () => {
  it('turn words into characters where a text is counted', () => {
    expect(inCharacters('今日{n}語 | 今日{n}語')).toBe('今日{n}文字 | 今日{n}文字')
    expect(inCharacters('{n}語中{sel}語')).toBe('{n}文字中{sel}文字')
    expect(inCharacters('最低語数')).toBe('最低文字数')
    expect(inCharacters('語/分')).toBe('文字/分')
    expect(inCharacters('ドイツ語と英語、単語数')).toBe('ドイツ語と英語、単語数')
  })

  it('leave words that are words alone', () => {
    for (const key of [
      'world.language.importN',
      'world.style.word',
      'write.thesaurus.noWord',
      'publish.translate.names.pt',
      'prose.rules.rare',
      'credit.sheet.words',
    ])
      expect(characters[key], key).toBe(words[key])
  })

  it('never mix the two in one string, and keep what fills it', () => {
    const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).join()
    for (const [key, text] of Object.entries(characters)) {
      expect(holes(text), key).toBe(holes(words[key]!))
      if (text !== words[key]) expect(text, key).not.toMatch(/[}\d]語/)
    }
  })

  it('follow the open book, with its sections, and go back', () => {
    const { t } = createAppI18n('ja').global
    expect(t('count.units.words')).toBe('語数')
    setCountUnit('characters')
    expect(t('count.units.words')).toBe('文字数')
    setSceneWord('section')
    expect(t('count.units.words')).toBe('文字数')
    setCountUnit('words')
    expect(t('count.units.words')).toBe('語数')
  })
})
