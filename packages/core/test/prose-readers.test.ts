import { describe, expect, it } from 'vitest'
import {
  acronymsSpelledOut,
  analyzeProse,
  ProseAnalyzer,
  ProseBook,
  proseDefaults,
  proseRules,
  proseToSave,
  readProse,
  type ProseRule,
  type ProseSettings,
} from '../src'
import { baseForms } from '../src/prose/forms'
import { wordRanks } from '../src/prose/frequency'

// The checks the book's readers bring: rare words, acronyms in non-fiction, strong language for
// young readers and the Easy Read rules.

const read = (
  text: string,
  project: object,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  extra: { known?: string[]; settings?: ProseSettings } = {},
) =>
  analyzeProse(text, {
    lang,
    settings: extra.settings ?? readProse(project),
    ranks: wordRanks(lang),
    ...(extra.known ? { known: extra.known } : {}),
  })
const found = (r: ReturnType<typeof analyzeProse>, rule: ProseRule) =>
  r.findings.filter((f) => f.rule === rule).map((f) => f.text)

describe('which checks a book gets', () => {
  it('follows its readers and whether it is fiction', () => {
    expect(proseRules({})).not.toContain('acronym')
    expect(proseRules({ fiction: false })).toContain('acronym')
    expect(proseRules({ genre: 'memoir' })).toContain('acronym')
    expect(proseRules({ audience: 'chapter-book' })).toContain('language')
    expect(proseRules({ audience: 'adult' })).not.toContain('language')
    expect(proseRules({ audience: 'easy-read' })).toContain('easyread')
    expect(proseRules({ audience: 'adult' })).not.toContain('easyread')
  })

  it('reaches further into the language for older readers, and not at all for specialists', () => {
    const reach = (audience: string) => proseDefaults({ audience }).rareRank
    expect(reach('early-reader')).toBe(1500)
    expect(reach('chapter-book')).toBeLessThan(reach('middle-grade'))
    expect(reach('young-adult')).toBeLessThan(reach('adult'))
    expect(reach('specialist')).toBe(0)
    expect(reach('informed')).toBe(0)
    expect(readProse({ prose: { rareRank: 99999 } }).rareRank).toBe(25000)
    const kids = { audience: 'middle-grade' }
    expect(proseToSave({ ...readProse(kids), rareRank: 8000 }, kids)).toEqual({ rareRank: 8000 })
  })
})

describe('word frequency', () => {
  it('ranks common words high and learned ones low, in English and French', () => {
    const en = wordRanks('en')
    const fr = wordRanks('fr')
    expect(en.rank('the')).toBeLessThanOrEqual(100)
    expect(en.rank('dog')).toBeLessThanOrEqual(1500)
    expect(en.rank('pernicious')).toBeGreaterThan(10000)
    expect(fr.rank('chien')).toBeLessThanOrEqual(1500)
    expect(fr.rank('pernicieux')).toBeGreaterThan(10000)
  })

  it('reads inflected and British forms through their base', () => {
    const en = wordRanks('en')
    const fr = wordRanks('fr')
    expect(en.rank('running')).toBe(en.rank('run'))
    expect(en.rank('happily')).toBeLessThanOrEqual(en.rank('happy'))
    expect(en.rank('colours')).toBeLessThanOrEqual(en.rank('color'))
    expect(fr.rank('mangeaient')).toBeLessThanOrEqual(fr.rank('manger'))
    expect(fr.rank('chevaux')).toBeLessThanOrEqual(fr.rank('cheval'))
    expect(baseForms('stopped', 'en')).toContain('stop')
    expect(baseForms('lentement', 'fr')).toContain('lent')
  })
})

describe('rare words', () => {
  const kids = { audience: 'early-reader' }

  it('marks words past the readers’ reach, not names, numbers or Notebook words', () => {
    const text =
      'The dog ran home. It was an ephemeral, pernicious day for Zorblax and 42 friends. ' +
      'Ephemeral things fade. The grobbles sang.'
    const r = found(read(text, kids, 'en', { known: ['grobble'] }), 'rare')
    expect(r).toEqual(expect.arrayContaining(['ephemeral', 'pernicious', 'Ephemeral']))
    for (const w of ['dog', 'ran', 'Zorblax', '42', 'friends', 'grobbles', 'sang'])
      expect(r).not.toContain(w)
    // Older readers know more words.
    const mood = 'A melancholy song.'
    expect(found(read(mood, { audience: 'middle-grade' }), 'rare')).toEqual(['melancholy'])
    expect(found(read(mood, { audience: 'young-adult' }), 'rare')).toEqual([])
    expect(found(read(text, { audience: 'specialist' }), 'rare')).toEqual([])
  })

  it('works in French, with elisions and the ignore list', () => {
    const text = 'Le chien mangeait. L’éphémère sérendipité de Paris l’émerveillait.'
    const r = read(text, kids, 'fr')
    expect(found(r, 'rare')).toContain('L’éphémère')
    expect(found(r, 'rare')).toContain('sérendipité')
    expect(found(r, 'rare')).not.toContain('chien')
    const settings = { ...readProse(kids), ignore: ['sérendipité'] }
    expect(found(read(text, kids, 'fr', { settings }), 'rare')).not.toContain('sérendipité')
  })

  it('finds nothing without the frequency list', () => {
    const r = analyzeProse('A pernicious day.', { lang: 'en', settings: readProse(kids) })
    expect(found(r, 'rare')).toEqual([])
  })

  it('reads again when the Notebook changes', () => {
    const a = new ProseAnalyzer()
    const opts = { lang: 'en' as const, settings: readProse(kids), ranks: wordRanks('en') }
    expect(found(a.analyze('The grobbles sang.', opts), 'rare')).toEqual(['grobbles'])
    expect(found(a.analyze('The grobbles sang.', { ...opts, known: ['Grobble'] }), 'rare')).toEqual(
      [],
    )
  })
})

describe('acronyms', () => {
  it('knows an acronym spelled out in an earlier scene of the book', () => {
    const nonFiction = readProse({ fiction: false })
    const book = new ProseBook('en')
    book.set('one', 'Growth is measured as gross domestic product (GDP) each year.')
    book.set('two', 'The WHO counts cases.')
    expect(book.explainedIn(['one'])).toEqual(['GDP'])
    expect(book.explainedIn(['two'])).toEqual([])
    const later = 'The GDP fell, and the IMF said so.'
    const r = analyzeProse(later, {
      lang: 'en',
      settings: nonFiction,
      explained: book.explainedIn(['one', 'two']),
    })
    expect(found(r, 'acronym')).toEqual(['IMF'])
    expect(found(analyzeProse(later, { lang: 'en', settings: nonFiction }), 'acronym')).toEqual([
      'GDP',
      'IMF',
    ])
    // A scene saved again drops what it no longer spells out.
    book.set('one', 'Growth is measured each year.')
    expect(book.explainedIn(['one'])).toEqual([])
  })

  it('finds what a text spells out, either way round', () => {
    expect(
      acronymsSpelledOut(
        'The World Health Organization (WHO) and NATO (North Atlantic Treaty Organization).',
      ),
    ).toEqual(['WHO', 'NATO'])
    expect(acronymsSpelledOut('The WHO met.')).toEqual([])
  })

  const essay = { fiction: false }

  it('marks the first use of an acronym not spelled out, once', () => {
    const r = read('The GDP rose. The GDP fell. The NHS and the USA agreed.', essay)
    expect(found(r, 'acronym')).toEqual(['GDP'])
  })

  it('leaves out acronyms spelled out in brackets, either way round', () => {
    const r = read(
      'Gross domestic product (GDP) rose. The CPI (consumer price index) fell. Then GDP and CPI met.',
      essay,
    )
    expect(found(r, 'acronym')).toEqual([])
    const fr = read(
      'L’ONU et l’OMS (Organisation mondiale de la santé) parlent du PIB.',
      essay,
      'fr',
    )
    expect(found(fr, 'acronym')).toEqual(['PIB'])
  })

  it('leaves out Roman numerals, headings in capitals, and fiction', () => {
    expect(found(read('Louis XIV and Henry VIII. STOP THE WAR NOW.', essay), 'acronym')).toEqual([])
    expect(found(read('The GDP rose.', {}), 'acronym')).toEqual([])
  })
})

describe('strong language', () => {
  it('marks swear words for young readers, in their forms, not names', () => {
    const r = read('Damn it. He was fucking late, said Dick. What the hell. Shell.', {
      audience: 'young-adult',
    })
    expect(found(r, 'language')).toEqual(['Damn', 'fucking', 'hell'])
    expect(found(read('Damn it.', { audience: 'adult' }), 'language')).toEqual([])
  })

  it('works in French, without catching innocent words', () => {
    const r = read(
      'Putain, quelle connerie. Une salopette, des cons, un conte.',
      {
        audience: 'middle-grade',
      },
      'fr',
    )
    expect(found(r, 'language')).toEqual(['Putain', 'connerie', 'cons'])
  })
})

describe('Easy Read', () => {
  const easy = { audience: 'easy-read' }

  it('marks numbers in words, long sentences, semicolons, brackets, abbreviations and percentages', () => {
    const r = read(
      'I have three cats and 2 dogs. Bring food, e.g. bread; or rice (brown). Twenty-one went. ' +
        'Fifty percent agreed and 30 % did not. ' +
        'This sentence has far more than fifteen words in it so it is much too long for Easy Read.',
      easy,
    )
    const hints = r.findings.filter((f) => f.rule === 'easyread').map((f) => [f.hint, f.text])
    expect(hints).toEqual(
      expect.arrayContaining([
        ['number', 'three'],
        ['abbreviation', 'e.g.'],
        ['semicolon', ';'],
        ['brackets', '(brown)'],
        ['number', 'Twenty-one'],
        ['number', 'Fifty'],
        ['percent', 'percent'],
        ['percent', '30 %'],
        ['number', 'fifteen'],
        ['long', expect.stringMatching(/^This sentence/)],
      ]),
    )
    expect(hints).not.toContainEqual(['number', '2'])
    expect(found(read('I have three cats.', { audience: 'adult' }), 'easyread')).toEqual([])
  })

  it('reads the FALC rules in French', () => {
    const r = read(
      'Il a trois chats, dix-neuf chiens, etc. Un ami, un livre neuf. Dix pour cent.',
      easy,
      'fr',
    )
    const hints = r.findings.filter((f) => f.rule === 'easyread').map((f) => [f.hint, f.text])
    expect(hints).toEqual([
      ['number', 'trois'],
      ['number', 'dix-neuf'],
      ['abbreviation', 'etc.'],
      ['number', 'Dix'],
      ['percent', 'pour cent'],
    ])
  })
})
