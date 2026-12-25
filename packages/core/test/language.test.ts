import { describe, expect, it } from 'vitest'
import {
  closestWords,
  codeFromName,
  freeLanguageCode,
  glossSample,
  guessColumns,
  languageCode,
  languageWords,
  lexiconCsv,
  MemoryFs,
  mergeWords,
  parseCsv,
  readLexicon,
  readSamples,
  wordsFromRows,
  World,
  type Entry,
} from '../src'

const saltish = {
  lexicon: [
    { word: 'kael', pos: 'noun', meaning: 'light; the lamp', say: '/kaɪl/ KILE', loan: true },
    { word: 'sennat', pos: 'verb', meaning: 'to keep watch' },
    { word: 'tholl', pos: 'noun', meaning: 'deep water', loan: true },
    { word: 'iska', pos: 'adjective', meaning: 'quiet, still' },
    { word: 'dun', pos: 'particle', meaning: 'not, never' },
    { word: 'ombra-sel', meaning: 'low tide (lit. salt shadow)' },
    { word: '', meaning: 'no spelling: left out' },
    'not a word',
  ],
  samples: [
    {
      text: 'Kael sennat, tholl dun iska.',
      translation: 'Keep the light; the deep is never still.',
    },
    'Vey brenn ombra-sel.',
  ],
}
const entry = (data: Record<string, unknown>, name = 'Old Saltish'): Entry => ({
  id: 'l1',
  kind: 'language',
  name,
  path: '',
  folder: 'Languages',
  shelf: '',
  aliases: [],
  data,
  body: '',
  include: 'mentioned',
  relations: [],
  media: [],
})

describe('invented languages', () => {
  it('reads the lexicon and samples, leaving out what is not a word', () => {
    const words = readLexicon(saltish)
    expect(words.map((w) => w.word)).toEqual([
      'kael',
      'sennat',
      'tholl',
      'iska',
      'dun',
      'ombra-sel',
    ])
    expect(words[0]).toEqual({
      word: 'kael',
      pos: 'noun',
      meaning: 'light; the lamp',
      say: '/kaɪl/ KILE',
      loan: true,
    })
    expect(readSamples(saltish)).toEqual([
      {
        text: 'Kael sennat, tholl dun iska.',
        translation: 'Keep the light; the deep is never still.',
      },
      { text: 'Vey brenn ombra-sel.' },
    ])
  })

  it('makes a code from the name, and a free one when it is taken', () => {
    expect(codeFromName('Old Saltish')).toBe('x-salt')
    expect(codeFromName('Élfique')).toBe('x-elfi')
    expect(codeFromName('')).toBe('x-lang')
    expect(freeLanguageCode('Saltish', ['x-salt'])).toBe('x-salta')
    expect(languageCode(entry({ code: 'x-tide' }))).toBe('x-tide')
    // A code that is not private use is not kept.
    expect(languageCode(entry({ code: 'fr' }))).toBe('x-salt')
  })

  it('glosses a sample from the lexicon, word by word, and names the unknown words', () => {
    const lang = languageWords(entry(saltish))
    const [first, second] = readSamples(saltish)
    expect(glossSample(first!, lang).map((g) => g.gloss)).toEqual([
      'light',
      'keep.watch',
      'deep.water',
      'not',
      'quiet',
    ])
    const g = glossSample(second!, lang)
    expect(g.map((x) => x.gloss)).toEqual([null, null, 'low.tide'])
    expect(g[1]!.word).toBe('brenn')
    // The writer's own gloss wins, `_` keeping the lexicon's.
    expect(
      glossSample({ text: 'Kael sennat', gloss: '_ keep.IMP' }, lang).map((x) => x.gloss),
    ).toEqual(['light', 'keep.IMP'])
  })

  it('suggests the closest words of the lexicon', () => {
    const lang = languageWords(entry(saltish))
    expect(closestWords(lang, 'iksa')).toContain('iska')
    expect(lang.words.has('kael')).toBe(true)
  })

  it('imports CSV with or without a header, and merges words spelled alike', () => {
    const rows = parseCsv(
      'Word;Meaning;Part of speech\nkael;"light; the lamp";noun\nvarrin;until;adverb\n',
    )
    const { columns, header } = guessColumns(rows)
    expect(header).toBe(true)
    expect(columns).toEqual(['word', 'meaning', 'pos'])
    const words = wordsFromRows(rows, columns, header)
    expect(words).toEqual([
      { word: 'kael', pos: 'noun', meaning: 'light; the lamp' },
      { word: 'varrin', pos: 'adverb', meaning: 'until' },
    ])
    const plain = parseCsv('brenn\tto go home\n')
    expect(wordsFromRows(plain, guessColumns(plain).columns, false)).toEqual([
      { word: 'brenn', meaning: 'to go home' },
    ])
    const merged = mergeWords(readLexicon(saltish), words)
    expect(merged.filter((w) => w.word === 'kael')).toHaveLength(1)
    expect(merged.find((w) => w.word === 'kael')).toMatchObject({ say: '/kaɪl/ KILE', loan: true })
    expect(merged.at(-1)!.word).toBe('varrin')
    const csv = lexiconCsv(readLexicon(saltish).slice(0, 1))
    expect(csv).toBe(
      'word,part of speech,meaning,pronunciation,note,in prose\nkael,noun,light; the lamp,/kaɪl/ KILE,,yes\n',
    )
    expect(wordsFromRows(parseCsv(csv), guessColumns(parseCsv(csv)).columns, true)[0]).toEqual(
      readLexicon(saltish)[0],
    )
  })

  it('gives each new language a code, and the spellchecker its loanwords only', async () => {
    const w = await World.open(new MemoryFs(), 'World')
    const a = await w.create('language', 'Old Saltish', { lexicon: saltish.lexicon })
    const b = await w.create('language', 'Saltish')
    expect(a.data.code).toBe('x-salt')
    expect(b.data.code).toBe('x-salta')
    expect(a.path).toBe('World/Languages/Old Saltish.md')
    const known = w.knownWords()
    expect(known).toEqual(expect.arrayContaining(['kael', 'tholl', 'Old', 'Saltish']))
    expect(known).not.toContain('sennat')
    expect(w.languages().map((l) => l.code)).toEqual(['x-salt', 'x-salta'])
    // Read back from disk: the lexicon survives, and a Languages folder is the kind.
    const again = await World.open(w.fs, 'World')
    expect(readLexicon(again.find('Old Saltish')!.data)).toHaveLength(6)
    expect(again.find('Old Saltish')!.kind).toBe('language')
  })

  it('keeps a code through renames, and gives a placeholder language its code when named', async () => {
    const w = await World.open(new MemoryFs(), 'World')
    const named = await w.create('language', 'Old Saltish')
    await w.rename(named.id, 'Saltish of the Keepers')
    expect(languageCode(w.get(named.id)!)).toBe('x-salt')
    const fresh = await w.create('language', 'New language', { code: '' })
    expect(fresh.data.code).toBeUndefined()
    const renamed = await w.rename(fresh.id, 'Vey Speech')
    expect(renamed.data.code).toBe('x-spee')
    await w.rename(fresh.id, 'Low Speech')
    expect(languageCode(w.get(fresh.id)!)).toBe('x-spee')
  })

  it('reads a folder of the writer’s own named Languages as the language kind', async () => {
    const fs = new MemoryFs()
    await fs.mkdir('World/Languages')
    await fs.write(
      'World/Languages/Vey Speech.md',
      '---\nspeakers: "[[House Vey]]"\n---\nVerbs last.\n',
    )
    const w = await World.open(fs, 'World')
    const e = w.find('Vey Speech')!
    expect(e.kind).toBe('language')
    expect(e.data.speakers).toBe('[[House Vey]]')
    expect(languageCode(e)).toBe('x-spee')
  })
})
