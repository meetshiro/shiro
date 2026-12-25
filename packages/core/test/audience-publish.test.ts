import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  ageRangeOf,
  bisacSubject,
  buildBook,
  ownAgeRange,
  presetSettings,
  readOwnAgeRange,
  toEpub,
  typicalAgeRange,
  type PublishInfo,
} from '../src'
import { sampleVault } from './fixtures/book'

const NOW = new Date('2027-03-01T10:00:00Z')

describe('reading age and grade range', () => {
  it('comes from children’s and teen readers', () => {
    expect(ageRangeOf({ audience: 'early-reader' })).toEqual({
      ageMin: 5,
      ageMax: 7,
      gradeMin: 0,
      gradeMax: 2,
      own: false,
    })
    expect(ageRangeOf({ audience: 'chapter-book' })).toMatchObject({ ageMin: 6, ageMax: 8 })
    expect(ageRangeOf({ audience: 'middle-grade' })).toMatchObject({
      ageMin: 9,
      ageMax: 12,
      gradeMin: 4,
      gradeMax: 7,
    })
    expect(ageRangeOf({ audience: 'young-adult' })).toMatchObject({
      ageMin: 13,
      ageMax: 17,
      gradeMin: 8,
      gradeMax: 12,
    })
  })

  it('is empty for adult, informed, specialist and easy read books, and with no readers', () => {
    for (const audience of ['adult', 'informed', 'specialist', 'easy-read', undefined])
      expect(ageRangeOf({ audience, fiction: false })).toBeNull()
  })

  it('keeps the writer’s own range while the readers stay the same', () => {
    const ageRange = ownAgeRange('middle-grade', {
      ageMin: 9,
      ageMax: 11,
      gradeMin: 4,
      gradeMax: 6,
    })
    expect(ageRangeOf({ audience: 'middle-grade', publish: { ageRange } })).toEqual({
      ageMin: 9,
      ageMax: 11,
      gradeMin: 4,
      gradeMax: 6,
      own: true,
    })
    // New readers bring their own range back.
    expect(ageRangeOf({ audience: 'young-adult', publish: { ageRange } })).toMatchObject({
      ageMin: 13,
      own: false,
    })
  })

  it('keeps a saved range in KDP’s bounds and in order', () => {
    expect(
      ownAgeRange('young-adult', { ageMin: 20, ageMax: 13, gradeMin: -4, gradeMax: 14 }),
    ).toEqual({ ageMin: 13, ageMax: 18, gradeMin: -1, gradeMax: 12, readers: 'young-adult' })
    expect(
      readOwnAgeRange({ ageMin: 9, ageMax: 8, gradeMin: 1, gradeMax: 2, readers: 'middle-grade' }),
    ).toBeNull()
    expect(
      readOwnAgeRange({ ageMin: 8, ageMax: 9, gradeMin: 1, gradeMax: 2, readers: 'adult' }),
    ).toBeNull()
  })

  it('gives the EPUB’s typical age range', () => {
    expect(typicalAgeRange({ audience: 'middle-grade' })).toBe('9-12')
    expect(typicalAgeRange({ audience: 'adult' })).toBeNull()
  })
})

describe('BISAC subject from the readers', () => {
  it('picks the juvenile or young adult family by fiction', () => {
    expect(bisacSubject({ audience: 'middle-grade', fiction: true })?.code).toBe('JUV000000')
    expect(bisacSubject({ audience: 'early-reader', fiction: false })?.code).toBe('JNF000000')
    expect(bisacSubject({ audience: 'young-adult', fiction: true })?.code).toBe('YAF000000')
    expect(bisacSubject({ audience: 'young-adult', fiction: false })).toEqual({
      code: 'YAN000000',
      heading: 'Young Adult Nonfiction / General',
    })
  })

  it('narrows to the genre’s subject when there is a sure one', () => {
    expect(bisacSubject({ audience: 'middle-grade', genre: 'fantasy' })).toEqual({
      code: 'JUV037000',
      heading: 'Juvenile Fiction / Fantasy / General',
    })
    expect(bisacSubject({ audience: 'young-adult', genre: 'romance' })?.code).toBe('YAF052000')
    expect(bisacSubject({ audience: 'young-adult', genre: 'thriller' })?.code).toBe('YAF062000')
    expect(bisacSubject({ audience: 'young-adult', genre: 'literary' })?.code).toBe('YAF000000')
    expect(bisacSubject({ audience: 'middle-grade', genre: 'memoir' })?.code).toBe('JNF007000')
    // The series' genre counts when the book has none.
    expect(bisacSubject({ audience: 'chapter-book' }, { genre: 'mystery' })?.code).toBe('JUV028000')
  })

  it('suggests nothing for adult or easy read books', () => {
    expect(bisacSubject({ audience: 'adult', genre: 'fantasy' })).toBeNull()
    expect(bisacSubject({ audience: 'easy-read' })).toBeNull()
    expect(bisacSubject({})).toBeNull()
  })
})

describe('readers in the EPUB', () => {
  const opfOf = async (
    project: Record<string, unknown>,
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
    publish: PublishInfo = {},
  ) => {
    const v = await sampleVault()
    await v.saveProject(project)
    const s = presetSettings('kdp-ebook', language)
    const files = unzipSync(toEpub(buildBook({ vault: v, settings: s, publish, now: NOW }), s))
    return strFromU8(files['OEBPS/content.opf']!)
  }

  it('states the typical age range of a children’s book', async () => {
    expect(await opfOf({ audience: 'middle-grade' })).toContain(
      '<meta property="schema:typicalAgeRange">9-12</meta>',
    )
  })

  it('states the writer’s own range', async () => {
    const ageRange = ownAgeRange('young-adult', {
      ageMin: 14,
      ageMax: 18,
      gradeMin: 9,
      gradeMax: 12,
    })
    expect(await opfOf({ audience: 'young-adult' }, 'en', { ageRange })).toContain(
      '<meta property="schema:typicalAgeRange">14-18</meta>',
    )
  })

  it('states no age range for an adult book', async () => {
    expect(await opfOf({ audience: 'adult' })).not.toContain('typicalAgeRange')
    expect(await opfOf({})).not.toContain('typicalAgeRange')
  })

  it('says an easy read book follows the Easy Read rules, FALC in French', async () => {
    const en = await opfOf({ audience: 'easy-read', fiction: false })
    expect(en).toMatch(/schema:accessibilitySummary">[^<]*follows the Easy Read rules\.</)
    expect(en).not.toContain('typicalAgeRange')
    const fr = await opfOf({ audience: 'easy-read', fiction: false, language: 'fr' }, 'fr')
    expect(fr).toContain('Le texte suit les règles du FALC (facile à lire et à comprendre).')
    expect(await opfOf({ audience: 'adult' })).not.toContain('Easy Read')
  })
})
