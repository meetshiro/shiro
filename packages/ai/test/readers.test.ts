import { describe, expect, it } from 'vitest'
import { bookReading, plainProse, proseCounts, readProse } from '@shiro/core'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  newChangeSet,
  projectCard,
  runTool,
  type Book,
  type ToolCtx,
} from '../src'
import { makeBook } from './helpers'

describe('the book’s readers', () => {
  it('tells Shiro who reads the book and the grade to write at', async () => {
    const b = await makeBook()
    expect(projectCard(b)).not.toContain('Readers:')
    await b.vault.saveProject({ audience: 'middle-grade' })
    expect(projectCard(b)).toContain('Readers: middle grade (about ages 8 to 12).')
    expect(projectCard(b)).toContain('Write at US school grade 3 to 6')
  })

  it('follows the level the writer set over the readers’ own', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ audience: 'specialist', prose: { targetGrade: 11 } } as never)
    expect(projectCard(b)).toContain('Write at US school grade 11 or lower')
  })

  it('says a collection’s pieces stand alone', async () => {
    const b = await makeBook()
    expect(projectCard(b)).not.toContain('A collection')
    await b.vault.saveProject({ shape: 'collection' })
    expect(projectCard(b)).toContain('A collection: separate pieces in one book')
  })
})

const toolCtx = (book: Book): ToolCtx => ({
  book,
  mode: 'manual',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})
const count = async (b: Book, input: Record<string, unknown>) =>
  (await runTool('count', input, toolCtx(b))).content

const DENSE =
  'The interdisciplinary committee deliberated extensively regarding the ostensibly incontrovertible ramifications of the unprecedented meteorological phenomenon, notwithstanding considerable epistemological reservations. Damn, the CRSB report said 3 people (maybe more) left; nobody knew why. '

/** The sample book with a second chapter far too hard for children, and Chapter 1 too short. */
async function hardBook(): Promise<{ b: Book; hard: string }> {
  const b = await makeBook()
  const ch = await b.vault.createFolder(b.vault.manuscript.id, 'Chapter 2')
  const s = await b.vault.createScene(ch.id, 'The Committee')
  await b.vault.saveScene(s.id, DENSE.repeat(5))
  return { b, hard: s.id }
}

describe('counting for the readers', () => {
  it('gives each chapter’s grade against the readers’ band, as the Board does', async () => {
    const { b, hard } = await hardBook()
    await b.vault.saveProject({ audience: 'middle-grade' })
    const out = await count(b, { what: 'readability' })
    const v = b.vault
    const lang = v.project.language
    const reading = bookReading(
      v.manuscript.children
        .filter((c) => c.kind === 'folder')
        .map((c) => ({ id: c.id, scenes: v.scenes(c).map((s) => s.id) })),
      (id) => proseCounts(plainProse(v.bodyOf(id)), lang),
      lang,
      readProse(v.project),
    )
    const [one, two] = reading.chapters
    expect(one!.grade).toBeNull()
    expect(out).toContain('Readers: middle grade (about ages 8 to 12); reading band grade 3 to 6.')
    expect(out).toContain(
      `Whole book: grade ${reading.book.grade}, above the readers' grade 3 to 6 (hard)`,
    )
    expect(out).toContain(`Chapter 1: ${one!.words} words, too short to tell`)
    expect(out).toContain(`Chapter 2: grade ${two!.grade}, above the readers' grade 3 to 6 (hard)`)
    expect(out).toContain(`Scenes furthest above the band: "The Committee" [${hard}]`)
    expect(out).not.toContain('hidden')
  })

  it('says a book with no readers set is read against the default band', async () => {
    const { b } = await hardBook()
    const out = await count(b, { what: 'readability' })
    expect(out).toContain('Readers: not set')
    expect(out).toContain("above the readers' grade 9 or lower")
  })

  it('checks against other readers when the writer asks about them', async () => {
    const { b } = await hardBook()
    const out = await count(b, { what: 'readers', audience: 'chapter-book' })
    expect(out).toContain('Readers asked about: chapter book readers (about ages 6 to 9)')
    expect(out).toContain('reading band grade 2 to 4')
    expect(out).toContain("The book's own readers: not set.")
    expect(out).toMatch(/Strong language for young readers: 5 words \(damn ×5\)/)
  })

  it('reports only the checks the book gets, and says why the others are not made', async () => {
    const { b } = await hardBook()
    expect(await count(b, { what: 'language' })).toContain(
      'Strong language is only checked for young readers.',
    )
    expect(await count(b, { what: 'acronyms' })).toContain(
      'Acronyms are only checked in non-fiction.',
    )
    expect(await count(b, { what: 'easyread' })).toContain(
      'The Easy Read rules only apply to Easy Read books.',
    )
    const adult = await count(b, { what: 'rare' })
    expect(adult).toContain('Rare words for these readers:')
    expect(adult).toMatch(/epistemological ×5/)

    await b.vault.saveProject({ audience: 'middle-grade' })
    const young = await count(b, { what: 'language' })
    expect(young).toContain('Strong language for young readers: 5 words (damn ×5).')
    expect(young).toMatch(/Chapter 2: 5 \(damn ×5\)/)

    await b.vault.saveProject({ audience: 'easy-read' })
    const easy = await count(b, { what: 'easyread' })
    expect(easy).toMatch(/Easy Read rules broken: \d+ times \(.*brackets ×5/)
    expect(easy).toContain('semicolons ×5')

    await b.vault.saveProject({ audience: 'informed', fiction: false } as never)
    expect(await count(b, { what: 'rare' })).toContain(
      'Rare words are not checked for these readers.',
    )
    const acronyms = await count(b, { what: 'acronyms' })
    expect(acronyms).toContain('Acronyms not spelled out at their first use: 1 acronym, CRSB.')
    expect(acronyms).toMatch(/CRSB: "The Committee" \[\w+\] in Chapter 2/)

    await b.vault.saveProject({ audience: 'adult', prose: { off: ['rare'] } } as never)
    expect(await count(b, { what: 'rare' })).toContain(
      'The writer turned the rare word check off in the prose settings.',
    )
  })

  it('leaves hidden scenes out, with neither their words nor their titles', async () => {
    const { b, hard } = await hardBook()
    await b.vault.saveProject({ audience: 'middle-grade' })
    const before = await count(b, { what: 'readability' })
    const ch = b.vault.parentOf(hard)!
    const secret = await b.vault.createScene(ch.id, 'The Secret Ledger')
    await b.vault.saveScene(secret.id, 'Bloody hell, the perspicacious bastard lied. '.repeat(30), {
      ai: 'never',
    })
    for (const what of ['readability', 'rare', 'language', 'readers']) {
      const out = await count(b, { what })
      expect(out).not.toMatch(/Secret Ledger|perspicacious|bastard|hell/i)
      expect(out).not.toContain(secret.id)
      expect(out).toContain('1 hidden scene left out.')
    }
    // The chapter's grade is that of the scenes Shiro may read.
    const grade = (s: string) => /Chapter 2: (grade [\d.]+)/.exec(s)?.[1]
    expect(grade(await count(b, { what: 'readability' }))).toBe(grade(before))
  })
})
