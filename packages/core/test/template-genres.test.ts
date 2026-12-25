import { describe, expect, it } from 'vitest'
import { builtinTemplates, type BookTemplate, type ItemTemplate } from '../src'

// Each genre in its own words (docs/templates/README.md, “Genres”): a library template that only
// the book templates of some genres bring says it is for them (`for:`), so another genre's More
// templates and Add from the library leave it to the search.
/** Brought by some genres' templates, and for any book all the same. */
const FOR_EVERY: Record<string, string> = {
  'entry mentor': 'any story can have someone who teaches the lead',
  'entry place': 'every book has places',
  'entry source': 'any book that cites',
  'entry subject': 'the real person a book follows, in any non-fiction',
  'note research-log': 'any book researched',
  'note before-after': 'who the lead is at each end, in any book',
  'scene letter': 'a scene written as a letter, in any book',
}

describe('a template only some genres bring', () => {
  for (const lang of ['en', 'fr'] as const)
    it(`says it is for them, in ${lang}`, () => {
      const all = builtinTemplates(lang)
      const books = all.filter((t) => t.kind === 'book') as BookTemplate[]
      const items = all.filter((t) => t.kind !== 'book') as ItemTemplate[]
      const missing: string[] = []
      for (const x of items) {
        const by = books.filter((b) => b.templates.some((y) => y.kind === x.kind && y.id === x.id))
        // Brought by no book template, or by one of no genre: for any book.
        if (!by.length || by.some((b) => !b.genre)) continue
        if (FOR_EVERY[`${x.kind} ${x.id}`]) {
          if (x.for.length) missing.push(`${x.kind} ${x.id}: for any book, not ${x.for.join(', ')}`)
          continue
        }
        const genres = [...new Set(by.map((b) => b.genre!))].sort()
        const lacks = genres.filter((g) => !x.for.includes(g))
        if (lacks.length) missing.push(`${x.kind} ${x.id}: for ${lacks.join(', ')}`)
      }
      expect(missing).toEqual([])
    })
})
