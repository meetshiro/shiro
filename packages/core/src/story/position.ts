import type { Calendar } from '../calendar'

/**
 * Positions (docs/analysis section 4.1): a point in the story. A scene id means "from this scene
 * on"; `book:<project id>` means "from the start of that book"; a wikilink to a scene's title is
 * read (never written) for writers who edit files by hand. Scene ids are unique across the books
 * of a series, so a position never names a book number, and moving a scene changes no position.
 */
export type Position =
  | { kind: 'scene'; scene: string }
  | { kind: 'book'; book: string }
  | { kind: 'title'; title: string }

/** Ids as the vault writes them (ULIDs), and the ids of older files. */
const ID = /^[\w-]{1,64}$/
const BOOK = /^book:([\w-]{1,64})$/
const TITLE = /^\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/

/** Reads a position as front matter or a ledger file holds it. Null for anything else. */
export function parsePosition(v: unknown): Position | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  const b = BOOK.exec(s)
  if (b) return { kind: 'book', book: b[1]! }
  const t = TITLE.exec(s)
  if (t) return { kind: 'title', title: t[1]!.trim() }
  return ID.test(s) ? { kind: 'scene', scene: s } : null
}

/** Writes a position back. A title position is written as the wikilink it was read from. */
export function formatPosition(p: Position): string {
  if (p.kind === 'book') return `book:${p.book}`
  if (p.kind === 'title') return `[[${p.title}]]`
  return p.scene
}

export const bookPosition = (projectId: string): Position => ({ kind: 'book', book: projectId })
export const scenePosition = (sceneId: string): Position => ({ kind: 'scene', scene: sceneId })

/** One scene as the story index knows it: enough to place and order it without reading text. */
export interface IndexedScene {
  id: string
  title: string
  /** The scene's `story_time`, as written. */
  storyTime?: string
  /** Front matter fields, for `field:<key>` orders. */
  fields?: Record<string, unknown>
}

/** One book of the index: its project id and its scenes in binder order. */
export interface IndexedBook {
  id: string
  title: string
  scenes: IndexedScene[]
}

/**
 * The books Shiro can place positions in: a standalone book, or every book of the series in its
 * reading order (`series.json`, `items`). Books whose folder is not on this device are absent.
 */
export interface StoryIndex {
  books: IndexedBook[]
  /** The series' in-world order of books, by id (`series.json`, `chronology`). */
  chronology?: string[]
  /** The books' publication order, by id (`series.json`, `releases`). */
  release?: string[]
  /** The calendar story times are read in (docs/analysis 18.2); none for ISO dates and `Day N`. */
  calendar?: Calendar | null
}

/** Where a scene is: its book, by id and by place in the index, and its place in that book. */
export interface Placed {
  book: string
  bookIndex: number
  sceneIndex: number
  scene: IndexedScene
}

/** Finds a scene's book from the index of the series' books. Null when no book has it. */
export function positionOf(index: StoryIndex, sceneId: string): Placed | null {
  for (let b = 0; b < index.books.length; b++) {
    const book = index.books[b]!
    const i = book.scenes.findIndex((s) => s.id === sceneId)
    if (i >= 0) return { book: book.id, bookIndex: b, sceneIndex: i, scene: book.scenes[i]! }
  }
  return null
}

/**
 * The scenes a title position can mean, in the book named (or every book when none is). The
 * entry page warns when this is not exactly one; Shiro never rewrites what the writer typed.
 */
export function scenesTitled(index: StoryIndex, title: string, book?: string): IndexedScene[] {
  const want = title.trim().toLowerCase()
  return index.books
    .filter((b) => !book || b.id === book)
    .flatMap((b) => b.scenes.filter((s) => s.title.trim().toLowerCase() === want))
}

/**
 * A position made concrete: a scene id or a book id. A title resolves only when exactly one scene
 * carries it (in `book` when given).
 */
export function resolvePosition(
  index: StoryIndex,
  p: Position,
  book?: string,
): { kind: 'scene'; scene: string } | { kind: 'book'; book: string } | null {
  if (p.kind === 'book') return index.books.some((b) => b.id === p.book) ? p : null
  if (p.kind === 'scene') return positionOf(index, p.scene) ? p : null
  const found = scenesTitled(index, p.title, book)
  return found.length === 1 ? { kind: 'scene', scene: found[0]!.id } : null
}
