/**
 * Series and universes. A series is a folder holding its books (each a vault) and the shared
 * World or Research; a universe holds series and standalone books the same way. `.shiro/series.json`
 * in that folder holds reading order, release plan and back matter (spec section 8, Series).
 */
export type GroupLevel = 'series' | 'universe'

export interface GroupItem {
  /** Folder name inside the group. */
  folder: string
  title: string
  /** Universes hold series as well as books. */
  kind?: 'book' | 'series'
  /**
   * On Shiro Cloud (docs/series/cloud.md 1): the book's own cloud project, which `folder` stands
   * for when the series is moved back to a folder.
   */
  project?: string
}

export type ReleaseStatus = 'planned' | 'writing' | 'editing' | 'published'

export interface Release {
  folder: string
  /** Release date, YYYY-MM-DD. */
  date?: string
  status?: ReleaseStatus
}

export interface SeriesFile {
  id: string
  name: string
  level: GroupLevel
  /** Books (or series, in a universe) in reading order. */
  items: GroupItem[]
  /** In-world order, for prequels and novellas ("book 0.5"); folders. */
  chronology?: string[]
  releases?: Release[]
  /** How books are numbered in titles and metadata. */
  numbering?: 'number' | 'none'
  /** Back matter every book in the series carries; overrides each book's Export settings. */
  backMatter?: { alsoBy: boolean; readingOrder: boolean; teaser: boolean; newsletter?: boolean }
  /** The pen name every book of the series uses, unless a book chose its own (docs/pen-names). */
  penName?: string
  /** Threads across the books (see threads.ts). */
  threads?: unknown[]
  /** Scene fields every book in the series shares (docs/analysis 4.3); see fields.ts. */
  fields?: unknown
  /** Extensions on in every book of the series (docs/book); a book can add, never remove. */
  extensions?: string[]
  /** The genre of every book of the series, unless a book sets its own. */
  genre?: string
  [key: string]: unknown
}

export type CastRole = 'lead' | 'supporting' | 'mentioned' | 'new'
export const CAST_ROLES: readonly CastRole[] = ['lead', 'supporting', 'mentioned', 'new']

/** One entry in a book's cast, stored in the book's `project.json`. */
export interface CastMember {
  /** The entry's name in the shared World. */
  entry: string
  role: CastRole
}

export function readCast(v: unknown): CastMember[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => ({
      entry: typeof c.entry === 'string' ? c.entry : '',
      role: (CAST_ROLES as readonly string[]).includes(c.role as string)
        ? (c.role as CastRole)
        : 'supporting',
    }))
    .filter((c) => c.entry)
}

/**
 * The cast after an entry's rename: its members under any of the names it had (`from`, as
 * `namesOf` gives them) go by the new one, each keeping its role. Null when it was not in the cast.
 */
export function renamedCast(v: unknown, from: string[], to: string): CastMember[] | null {
  const cast = readCast(v)
  if (!cast.some((c) => from.includes(c.entry) && c.entry !== to)) return null
  const seen = new Set<string>()
  return cast
    .map((c) => (from.includes(c.entry) ? { ...c, entry: to } : c))
    .filter((c) => !seen.has(c.entry) && !!seen.add(c.entry))
}

export function defaultSeries(name: string, level: GroupLevel = 'series'): SeriesFile {
  return {
    id: '',
    name,
    level,
    items: [],
    releases: [],
    numbering: 'number',
    backMatter: { alsoBy: true, readingOrder: true, teaser: false },
  }
}
