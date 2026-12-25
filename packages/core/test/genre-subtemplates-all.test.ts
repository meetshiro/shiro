import { describe, expect, it } from 'vitest'
import { builtinTemplates, type BookTemplate } from '../src'

// Every genre template brings subtemplates (docs/templates/README.md, “Genre templates”), in
// English and French. A book template of no genre (Novel, Short-story collection, and the three of
// section 5: Young adult, Snowflake planning, Non-fiction with a proposal) is no genre's and names
// no scene or chapter template of its own: it brings its entries and notes, a process, or the
// sections its answers choose (the proposal's kind of book).
const KINDS = { chapters: 'chapter', scenes: 'scene', entries: 'entry', notes: 'note' } as const
type List = keyof typeof KINDS

const books = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  builtinTemplates(lang).filter((t) => t.kind === 'book') as BookTemplate[]

describe('the genre templates all bring subtemplates', () => {
  for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
    const all = builtinTemplates(lang)
    for (const book of books(lang)) {
      const lists = Object.keys(KINDS) as List[]
      const ids = (list: List) => book.subtemplates[list] ?? []

      if (!book.genre) {
        // Its binder still names the library's generic entries and notes (Lead, Premise).
        it(`${book.id} (${lang}) is of no genre and names no scene or chapter`, () => {
          expect([...ids('scenes'), ...ids('chapters')]).toEqual([])
          for (const list of lists)
            for (const id of ids(list))
              expect(
                [...book.templates, ...all].some((t) => t.id === id && t.kind === KINDS[list]),
                `${book.id}: ${list} ${id}`,
              ).toBe(true)
        })
        continue
      }

      it(`${book.id} (${lang}) names scene templates, and each one it names exists`, () => {
        expect(ids('scenes').length).toBeGreaterThan(0)
        for (const list of lists)
          for (const id of ids(list)) {
            // In the library, or in the book template's own folders (Fantasy's Magic).
            const found = [...book.templates, ...all].find(
              (t) => t.id === id && t.kind === KINDS[list],
            )
            expect(found, `${book.id}: ${list} ${id}`).toBeTruthy()
            expect(found!.name.trim(), `${book.id}: ${id} has a name`).not.toBe('')
          }
      })
    }
  }

  it('covers the 25 book templates Shiro ships', () => {
    expect(books('en')).toHaveLength(25)
    expect(
      books('fr')
        .map((b) => b.id)
        .sort(),
    ).toEqual(
      books('en')
        .map((b) => b.id)
        .sort(),
    )
  })
})
