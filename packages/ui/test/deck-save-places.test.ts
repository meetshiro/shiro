import type { ProjectSummary } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { savePlaces } from '../src/components/decks/savePlaces'

// What's wrong, "Save to my book" (docs/decks.md): only Inboxes the writer can write to.

const book = (id: string, more: Partial<ProjectSummary> = {}) =>
  ({ id, title: `Book ${id}`, ...more }) as ProjectSummary

describe('where a worksheet can be saved', () => {
  it('offers the open book first, the others, then Unsorted', () => {
    const list = savePlaces([book('a'), book('b'), book('c')], 'b', 'Unsorted')
    expect(list).toEqual([
      { id: 'b', name: 'Book b' },
      { id: 'a', name: 'Book a' },
      { id: 'c', name: 'Book c' },
      { id: 'unsorted', name: 'Unsorted' },
    ])
  })

  it('leaves out books shared to read, comment or suggest, and encrypted books', () => {
    const list = savePlaces(
      [
        book('own'),
        book('co', { role: 'coauthor' }),
        book('ed', { role: 'editor' }),
        book('view', { role: 'viewer' }),
        book('note', { role: 'commenter' }),
        book('lock', { e2e: true }),
      ],
      null,
      null,
    )
    expect(list.map((p) => p.id)).toEqual(['own', 'co'])
  })
})
