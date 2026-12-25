import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import thesauri from '../src/dictionaries/thesauri.json'
import { candidates, fitCase, merge, Thesaurus, type Sense } from '../src/thesaurus/format'

/** A thesaurus from its files, in the catalogue's order, as the app reads it. */
const read = (lang: 'en' | 'fr') =>
  Thesaurus.read(
    ...Object.keys(thesauri[`thesaurus-${lang}`].files).map(
      (f) =>
        new Uint8Array(readFileSync(join(__dirname, `../thesauri/shiro-thesaurus-${lang}/${f}`))),
    ),
  )
const en = read('en')
const fr = read('fr')
const sense = (s: Partial<Sense>): Sense => ({
  pos: [],
  definition: '',
  example: '',
  synonyms: [],
  antonyms: [],
  related: [],
  ...s,
})

describe('the English thesaurus', () => {
  it('gives synonyms, antonyms and definitions, commonest meaning first', () => {
    const r = en.lookup('happy')!
    expect(r.entry).toBe('happy')
    const first = r.senses[0]!
    expect(first.pos).toEqual(['a'])
    expect(first.definition).toMatch(/joy/)
    expect(first.antonyms).toContain('unhappy')
    expect(first.related).toEqual(expect.arrayContaining(['cheerful', 'glad']))
    expect(r.senses.flatMap((s) => s.synonyms)).toContain('felicitous')
    // The word looked up is never offered as its own synonym.
    expect(r.senses.flatMap((s) => s.synonyms)).not.toContain('happy')
  })

  it('finds inflected and irregular words under their base form', () => {
    expect(en.lookup('sprinting')?.entry).toBe('sprint')
    expect(en.lookup('ran')?.entry).toBe('run')
    expect(en.lookup('houses')?.entry).toBe('house')
    expect(en.lookup('jogged')?.entry).toBe('jog')
    expect(en.lookup('children')?.entry).toBe('child')
    expect(en.lookup('Happiest')?.entry).toBe('happy')
    expect(en.lookup('dog’s')?.entry).toBe('dog')
  })

  it('looks phrases up as they are', () => {
    expect(en.lookup('take off')?.entry).toBe('take off')
  })

  it('gives satellites the antonyms of the adjective they hang from', () => {
    const r = en.lookup('blissful')!
    expect(r.senses.flatMap((s) => s.antonyms)).toContain('unhappy')
  })

  it('knows nothing of a word that is not a word', () => {
    expect(en.lookup('qwrtzx')).toBeNull()
  })
})

describe('the French thesaurus', () => {
  it('gives definitions, with Dicollecte’s synonyms in the meaning they fit', () => {
    const r = fr.lookup('maison')!
    const first = r.senses[0]!
    expect(first.pos).toEqual(['n'])
    expect(first.definition).toMatch(/^Bâtiment servant de logis/)
    expect(first.synonyms).toEqual(expect.arrayContaining(['demeure', 'habitation', 'logis']))
    expect(r.senses.flatMap((s) => s.synonyms)).not.toContain('maison')
    expect(fr.source).toMatch(/Wiktionnaire.*Dicollecte/)
    expect(fr.licence).toBe('CC-BY-SA-4.0, LGPL-2.1+')
  })

  it('gives opposites', () => {
    const happy = fr.lookup('heureux')!.senses[0]!
    expect(happy.definition).toMatch(/bonheur/)
    expect(happy.antonyms).toContain('malheureux')
    expect(fr.lookup('grand')!.senses[0]!.antonyms).toContain('petit')
    expect(fr.lookup('rapidement')!.senses[0]!.antonyms).toContain('lentement')
  })

  it('labels a meaning’s register, and gives only the Wiktionnaire’s own examples', () => {
    const r = fr.lookup('manger')!
    expect(r.senses.map((s) => s.definition)).toContain(
      '(Figuré) Consumer, dissiper en folles dépenses.',
    )
    // Quotations from books keep their authors' rights: none is kept.
    const examples = r.senses.map((s) => s.example).filter(Boolean)
    expect(examples.length).toBeGreaterThan(0)
    expect(examples.every((e) => e.length <= 100)).toBe(true)
  })

  it('finds irregular and conjugated verbs through the Wiktionnaire’s forms', () => {
    expect(fr.lookup('fut')?.entry).toBe('être')
    expect(fr.lookup('mangeait')?.entry).toBe('manger')
    expect(fr.lookup('prendrons')?.entry).toBe('prendre')
    expect(fr.lookup('vont')?.entry).toBe('aller')
    expect(fr.lookup('commençait')?.entry).toBe('commencer')
  })

  it('keeps every part of speech of a word', () => {
    const pos = new Set(fr.lookup('être')!.senses.flatMap((s) => s.pos))
    expect([...pos]).toEqual(expect.arrayContaining(['v', 'n']))
  })

  it('finds plurals, feminines, elisions and verb forms', () => {
    expect(fr.lookup('maisons')?.entry).toBe('maison')
    expect(fr.lookup('chevaux')?.entry).toBe('cheval')
    expect(fr.lookup('heureuses')?.entry).toBe('heureux')
    expect(fr.lookup('vieille')?.entry).toBe('vieux')
    expect(fr.lookup('l’instant')?.entry).toBe('instant')
    expect(fr.lookup('marchait')?.entry).toBe('marcher')
    expect(fr.lookup('finissent')?.entry).toBe('finir')
  })
})

describe('lookups', () => {
  it('tries the word, its irregular forms, then its endings', () => {
    expect(candidates('Went', 'en', new Map([['went', ['go']]])).slice(0, 2)).toEqual([
      'went',
      'go',
    ])
    expect(candidates('stories', 'en')).toContain('story')
  })

  it('writes a replacement like the word it replaces', () => {
    expect(fitCase('Happy', 'glad')).toBe('Glad')
    expect(fitCase('happy', 'glad')).toBe('glad')
    expect(fitCase('HAPPY', 'glad')).toBe('GLAD')
    expect(fitCase('dog', 'Canis familiaris')).toBe('Canis familiaris')
    expect(fitCase('Dog', 'domestic dog')).toBe('Domestic dog')
  })

  it('refuses a file that is not a thesaurus, or files in two languages', () => {
    expect(() => Thesaurus.parse('hello\n')).toThrow()
    const empty = (lang: string) => `shiro-thesaurus 1\t${lang}\tx\ty\n0\n0\n0\n`
    expect(() => Thesaurus.parse(empty('en'), empty('fr'))).toThrow()
  })
})

describe('merging a thesaurus’s files', () => {
  const house = sense({ pos: ['n'], definition: 'Bâtiment servant de logis.', synonyms: ['villa'] })
  const firm = sense({ pos: ['n'], definition: 'Entreprise.' })

  it('puts a group of synonyms in the meaning whose definition or synonyms it shares', () => {
    const out = merge([[house, firm], [sense({ pos: ['n'], synonyms: ['logis', 'demeure'] })]])
    expect(out).toHaveLength(2)
    expect(out[0]!.synonyms).toEqual(['villa', 'logis', 'demeure'])
    expect(
      merge([[house, firm], [sense({ synonyms: ['villa', 'pavillon'] })]])[0]!.synonyms,
    ).toEqual(['villa', 'pavillon'])
  })

  it('never lets a meaning draw every group to it', () => {
    const out = merge([
      [house, firm],
      [
        sense({ pos: ['n'], synonyms: ['logis', 'société'] }),
        sense({ pos: ['n'], synonyms: ['société', 'firme'] }),
      ],
    ])
    // The second group shares "société" with the first, which joined the house: it is a group of
    // its own, after the first definition, not a part of the house.
    expect(out[0]!.synonyms).toEqual(['villa', 'logis', 'société'])
    expect(out.map((s) => s.definition)).toEqual(['Bâtiment servant de logis.', '', 'Entreprise.'])
  })

  it('needs a part of speech in common', () => {
    const out = merge([[house], [sense({ pos: ['v'], synonyms: ['logis'] })]])
    expect(out).toHaveLength(2)
    expect(out[0]!.synonyms).toEqual(['villa'])
  })

  it('keeps groups as they are when no file defines the word', () => {
    const groups = [sense({ synonyms: ['a'] }), sense({ synonyms: ['b'] })]
    expect(merge([groups])).toEqual(groups)
  })
})
