import type { MemberRole } from './sync/roles'

/**
 * The project types: four kinds of book, and the Carnet (docs/specs/2026-12-06-carnet.md), a
 * project that is not a book: folders and pages, like an Obsidian vault. A book's type picks the
 * third lens (World or Research) and its default kinds. A project is a book or a Carnet from the
 * moment it is made, for good.
 */
export type ProjectType = 'novel' | 'non-fiction' | 'memoir' | 'short-stories' | 'carnet'

/** The four kinds of book: every project type but the Carnet. */
export type BookType = Exclude<ProjectType, 'carnet'>

export const PROJECT_TYPES: readonly ProjectType[] = [
  'novel',
  'non-fiction',
  'memoir',
  'short-stories',
  'carnet',
]

export const BOOK_TYPES: readonly BookType[] = ['novel', 'non-fiction', 'memoir', 'short-stories']

/** True for a Carnet, by its type or by its `project.json` (`kind: "carnet"`). */
export function isCarnet(p: ProjectType | { kind?: unknown; type?: unknown } | null | undefined) {
  if (!p) return false
  if (typeof p === 'string') return p === 'carnet'
  return p.kind === 'carnet' || p.type === 'carnet'
}

/**
 * A Carnet's page by its path: any Markdown file outside the Inbox and hidden folders
 * (`.shiro/`, `.obsidian/`).
 */
export function isCarnetPage(path: string): boolean {
  return /^(?!Inbox\/)(?:[^./][^/]*\/)*[^./][^/]*\.md$/.test(path)
}

/**
 * Lenses are ways of seeing the same project, not steps. A Carnet has one: the Notebook's
 * (`world`), rooted at the whole project, with no switcher to show.
 */
export type Lens = 'board' | 'write' | 'world' | 'research' | 'publish'

/** Where a project's files live. A project is always one or the other. */
export type Storage = 'local' | 'cloud'

/** World for fiction; Research for non-fiction and memoir. A Carnet's one lens is the World's. */
export function thirdLens(type: ProjectType): 'world' | 'research' {
  return type === 'non-fiction' || type === 'memoir' ? 'research' : 'world'
}

/** Lenses in rail order for a project type. Publish always comes last, after a divider. */
export function lensesFor(type: ProjectType): Lens[] {
  if (type === 'carnet') return ['world']
  return ['board', 'write', thirdLens(type), 'publish']
}

/** The lens a project opens on, and the one any lens it does not have falls back to. */
export function homeLens(type: ProjectType): Lens {
  return type === 'carnet' ? 'world' : 'write'
}

/** The internal unit of text is a scene; the interface says "section" outside fiction. */
export function unitWord(type: ProjectType): 'scene' | 'section' {
  return thirdLens(type) === 'world' ? 'scene' : 'section'
}

/** True when `lens` can be shown for a project of `type`. */
export function isLensFor(type: ProjectType, lens: string): lens is Lens {
  // A Carnet's settings live where a book's do, in Publish's place, with only its own sections;
  // no switcher leads there, its settings button does.
  if (type === 'carnet' && lens === 'publish') return true
  return (lensesFor(type) as string[]).includes(lens)
}

/** A book's place in its series, for the title above the sheet. */
export interface SeriesPosition {
  name: string
  /** 1-based reading order. */
  index: number
  total: number
  universe?: string
}

/** What Home and the shell need to show a project without opening it. */
export interface ProjectSummary {
  id: string
  title: string
  type: ProjectType
  storage: Storage
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** The languages the book is being translated into (docs/translations.md), by code. */
  translations?: string[]
  series?: SeriesPosition
  /** Words written, for covers and progress. 0 for a Carnet. */
  words: number
  /** A Carnet's pages, for its card on Home (a book has none). */
  pages?: number
  /** A Carnet's page last opened, for Continue on Home. */
  lastPage?: { id: string; name: string }
  /** The cover image set in Publish, as a path inside the project (local projects). */
  cover?: string
  /** A cloud book's cover, by its file's SHA-256 on Shiro Cloud (`Cloud.coverBytes`). */
  coverFile?: string
  /** The book's pen name's id (docs/pen-names). */
  penName?: string
  updatedAt: string
  /**
   * An end-to-end encrypted cloud book (docs/sync/e2e.md). `locked`: this device has not been
   * unlocked with the encryption passphrase yet, so the title is not known here.
   */
  e2e?: true
  locked?: true
  /** A cloud project shared with the writer: the owner's name. */
  sharedBy?: string
  /** And the writer's role in it, for the book. */
  role?: MemberRole
  /**
   * One of the sample books the first run puts on the shelf, as Shiro Cloud keeps it (the book's
   * `origin`), so every device tells it from a book the writer started. Books on this computer
   * keep none: the device that made them remembers (stores/onboarding.ts, `samples`).
   */
  sample?: true
  /** A book being set up (docs/start-with-ai, "Coming back"): the step it waits on. */
  settingUp?: { by: 'ai' | 'template'; step: string; label?: string }
}
