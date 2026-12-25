import { LANGUAGES, langOf, type Language } from './language'
import { STORES, type StoreId } from './compile/editions'
import {
  cleanUrl,
  PEN_NAME_ALSO_BY_MAX,
  PEN_NAME_BIO_MAX,
  PEN_NAME_INVITATION_MAX,
  PEN_NAME_LINK_KINDS,
  PEN_NAME_LINKS_MAX,
  PEN_NAME_MAX,
  PEN_NAME_TITLE_MAX,
  type PenName,
  type PenNameLink,
  type PenNameLinkKind,
} from './pennames'

/**
 * Author pages (docs/reader-delivery, step 1): one public page per pen name, built on the device
 * from the pen name and its books and sent as one snapshot when the writer presses Publish. The
 * server keeps only what the page shows, cleaned by `cleanAuthorPage`.
 */

export const AUTHOR_PAGE_THEMES = ['paper', 'sand', 'sea', 'forest', 'ink', 'rose'] as const
export type AuthorPageTheme = (typeof AUTHOR_PAGE_THEMES)[number]

export const AUTHOR_PAGE_BOOKS_MAX = 60
export const AUTHOR_PAGE_DESCRIPTION_MAX = 2000
/** The page's JSON, before its images. */
export const AUTHOR_PAGE_MAX_BYTES = 200_000
/** A cover or the photo. */
export const AUTHOR_PAGE_IMAGE_MAX_BYTES = 2_000_000
export const AUTHOR_PAGE_ADDRESS_MIN = 3
export const AUTHOR_PAGE_ADDRESS_MAX = 40

/** Addresses no page may take: Shiro's own words, and ones that read as Shiro speaking. */
const RESERVED = new Set([
  'about',
  'admin',
  'api',
  'app',
  'blog',
  'help',
  'login',
  'new',
  'pricing',
  'privacy',
  'settings',
  'shiro',
  'signin',
  'signup',
  'support',
  'terms',
])

export interface AuthorPageBook {
  /** The project's id. */
  id: string
  title: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  series?: { name: string; index: number }
  /** Plain text. */
  description?: string
  /** SHA-256 of the cover, JPEG or PNG, sent after the page. */
  cover?: string
  /** Where readers get it; none for a book not out yet. */
  stores: Partial<Record<StoreId, string>>
}

/** What the app sends to publish or update a page. */
export interface AuthorPageNew {
  address: string
  name: string
  /** Both bios when the pen name has both: readers see their language. */
  bio: Partial<Record<Language, string>>
  newsletter?: { url: string; text?: string }
  links: PenNameLink[]
  alsoBy: string[]
  /** SHA-256 of the pen name's photo. */
  photo?: string
  theme: AuthorPageTheme
  books: AuthorPageBook[]
  /** Ends the page with the sign-up box (step 4). */
  signups?: boolean
}

/** A published page, as the writer's app reads it. */
export interface AuthorPage extends AuthorPageNew {
  penName: string
  url: string
  publishedAt: string
  /** Images the page names that the server does not have yet. */
  missing: string[]
}

/** What the writer chose to show, kept on the device with the pen name's page settings. */
export interface AuthorPageChoices {
  address: string
  theme: AuthorPageTheme
  /** Book ids left off the page. */
  hidden: string[]
  showBio: boolean
  showNewsletter: boolean
  showLinks: boolean
  showAlsoBy: boolean
  /** The sign-up box: off until the writer turns it on. */
  showSignup: boolean
}

const HASH = /^[0-9a-f]{64}$/
const ADDRESS = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

/** "Mara Vell" → "mara-vell": letters without accents, digits and single hyphens. */
export function addressFrom(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, AUTHOR_PAGE_ADDRESS_MAX)
    .replace(/-+$/, '')
  return base.length >= AUTHOR_PAGE_ADDRESS_MIN ? base : `${base || 'author'}-page`.slice(0, 40)
}

/** Why an address cannot be used, or null when it can (its being free is the server's to say). */
export function addressProblem(a: string): 'short' | 'long' | 'chars' | 'reserved' | null {
  if (a.length < AUTHOR_PAGE_ADDRESS_MIN) return 'short'
  if (a.length > AUTHOR_PAGE_ADDRESS_MAX) return 'long'
  if (!ADDRESS.test(a) || a.includes('--')) return 'chars'
  if (RESERVED.has(a)) return 'reserved'
  return null
}

export function defaultAuthorPageChoices(p: Pick<PenName, 'name'>): AuthorPageChoices {
  return {
    address: addressFrom(p.name),
    theme: 'paper',
    hidden: [],
    showBio: true,
    showNewsletter: true,
    showLinks: true,
    showAlsoBy: true,
    showSignup: false,
  }
}

export function cleanAuthorPageChoices(raw: unknown, p: Pick<PenName, 'name'>): AuthorPageChoices {
  const d = defaultAuthorPageChoices(p)
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Record<string, unknown>
  const address = text(r.address, AUTHOR_PAGE_ADDRESS_MAX).toLowerCase()
  return {
    address: address && !addressProblem(address) ? address : d.address,
    theme: (AUTHOR_PAGE_THEMES as readonly string[]).includes(r.theme as string)
      ? (r.theme as AuthorPageTheme)
      : d.theme,
    hidden: Array.isArray(r.hidden)
      ? r.hidden.filter((x): x is string => typeof x === 'string').slice(0, 500)
      : [],
    showBio: r.showBio !== false,
    showNewsletter: r.showNewsletter !== false,
    showLinks: r.showLinks !== false,
    showAlsoBy: r.showAlsoBy !== false,
    showSignup: r.showSignup === true,
  }
}

/** What the app knows of one book of the pen name, read from its project. */
export interface AuthorPageSource {
  id: string
  title: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  series?: { name: string; index: number }
  description?: string
  cover?: string
  stores?: Partial<Record<StoreId, string>>
}

/**
 * Whether a book shows when the writer has not chosen: one with a cover or a store link does; a
 * notebook with neither does not.
 */
export function shownByDefault(b: AuthorPageSource): boolean {
  return !!b.cover || Object.values(b.stores ?? {}).some(Boolean)
}

/** Books in page order: each series in reading order (series by name), then standalone books. */
export function orderBooks<T extends { title: string; series?: { name: string; index: number } }>(
  books: T[],
): T[] {
  return [...books].sort((a, b) => {
    if (a.series && b.series)
      return (
        a.series.name.localeCompare(b.series.name) ||
        a.series.index - b.series.index ||
        a.title.localeCompare(b.title)
      )
    if (a.series) return -1
    if (b.series) return 1
    return a.title.localeCompare(b.title)
  })
}

/** The page the app sends, from the pen name, the writer's choices and the books it read. */
export function authorPageFrom(
  p: PenName,
  choices: AuthorPageChoices,
  books: AuthorPageSource[],
): AuthorPageNew {
  const shown = orderBooks(books.filter((b) => !choices.hidden.includes(b.id)))
  return {
    address: choices.address,
    name: p.name,
    bio: choices.showBio ? { ...p.bio } : {},
    ...(choices.showNewsletter && p.newsletter ? { newsletter: { ...p.newsletter } } : {}),
    links: choices.showLinks ? p.links.map((l) => ({ ...l })) : [],
    alsoBy: choices.showAlsoBy ? [...p.alsoBy] : [],
    ...(p.photo ? { photo: p.photo.hash } : {}),
    theme: choices.theme,
    ...(choices.showSignup ? { signups: true } : {}),
    books: shown.slice(0, AUTHOR_PAGE_BOOKS_MAX).map((b) => ({
      id: b.id,
      title: b.title,
      language: b.language,
      ...(b.series ? { series: { name: b.series.name, index: b.series.index } } : {}),
      ...(b.description ? { description: b.description } : {}),
      ...(b.cover ? { cover: b.cover } : {}),
      stores: { ...(b.stores ?? {}) },
    })),
  }
}

/**
 * Hides the books a writer would not want shown before they choose: called when a book is first
 * seen for a pen name, so the choice the writer makes later is never overridden.
 */
export function hideByDefault(choices: AuthorPageChoices, books: AuthorPageSource[]): string[] {
  return books.filter((b) => !shownByDefault(b) && !choices.hidden.includes(b.id)).map((b) => b.id)
}

function cleanStores(v: unknown): Partial<Record<StoreId, string>> {
  const out: Partial<Record<StoreId, string>> = {}
  if (!v || typeof v !== 'object') return out
  for (const s of STORES) {
    const url = cleanUrl((v as Record<string, unknown>)[s])
    if (url) out[s] = url
  }
  return out
}

function cleanLinks(v: unknown): PenNameLink[] {
  if (!Array.isArray(v)) return []
  const out: PenNameLink[] = []
  for (const l of v) {
    const r = (l ?? {}) as Record<string, unknown>
    const url = cleanUrl(r.url)
    if (!url) continue
    const kind = (PEN_NAME_LINK_KINDS as readonly string[]).includes(r.kind as string)
      ? (r.kind as PenNameLinkKind)
      : 'other'
    out.push({ kind, url })
    if (out.length >= PEN_NAME_LINKS_MAX) break
  }
  return out
}

/**
 * The page as the server keeps it, or a reason it cannot be kept. Everything unknown is dropped;
 * text stays text (the server escapes it when it renders).
 */
export function cleanAuthorPage(
  raw: unknown,
): { page: AuthorPageNew } | { problem: 'address' | 'name' | 'books' } {
  if (!raw || typeof raw !== 'object') return { problem: 'name' }
  const r = raw as Record<string, unknown>
  const address = text(r.address, 100).toLowerCase()
  if (addressProblem(address)) return { problem: 'address' }
  const name = text(r.name, PEN_NAME_MAX)
  if (!name) return { problem: 'name' }
  if (Array.isArray(r.books) && r.books.length > AUTHOR_PAGE_BOOKS_MAX) return { problem: 'books' }
  const bio: Partial<Record<Language, string>> = {}
  if (r.bio && typeof r.bio === 'object')
    for (const l of LANGUAGES) {
      const b = text((r.bio as Record<string, unknown>)[l], PEN_NAME_BIO_MAX)
      if (b) bio[l] = b
    }
  const n = (r.newsletter ?? null) as Record<string, unknown> | null
  const nUrl = n ? cleanUrl(n.url) : ''
  const nText = n ? text(n.text, PEN_NAME_INVITATION_MAX) : ''
  const alsoBy = Array.isArray(r.alsoBy)
    ? r.alsoBy
        .map((t) => text(t, PEN_NAME_TITLE_MAX))
        .filter(Boolean)
        .slice(0, PEN_NAME_ALSO_BY_MAX)
    : []
  const books: AuthorPageBook[] = (Array.isArray(r.books) ? r.books : []).flatMap((x) => {
    const b = (x ?? {}) as Record<string, unknown>
    const id = text(b.id, 200)
    const title = text(b.title, 300)
    if (!id || !title) return []
    const s = (b.series ?? null) as Record<string, unknown> | null
    const index = s ? Math.floor(Number(s.index)) : NaN
    const sName = s ? text(s.name, 300) : ''
    const description = text(b.description, AUTHOR_PAGE_DESCRIPTION_MAX)
    const cover = typeof b.cover === 'string' && HASH.test(b.cover) ? b.cover : ''
    return [
      {
        id,
        title,
        language: langOf(b.language as string),
        ...(sName && index >= 1 && index < 1000 ? { series: { name: sName, index } } : {}),
        ...(description ? { description } : {}),
        ...(cover ? { cover } : {}),
        stores: cleanStores(b.stores),
      },
    ]
  })
  return {
    page: {
      address,
      name,
      bio,
      ...(nUrl ? { newsletter: nText ? { url: nUrl, text: nText } : { url: nUrl } } : {}),
      links: cleanLinks(r.links),
      alsoBy,
      ...(typeof r.photo === 'string' && HASH.test(r.photo) ? { photo: r.photo } : {}),
      theme: (AUTHOR_PAGE_THEMES as readonly string[]).includes(r.theme as string)
        ? (r.theme as AuthorPageTheme)
        : 'paper',
      books,
      ...(r.signups === true ? { signups: true } : {}),
    },
  }
}

/** Every image a page names: the photo and the covers. */
export function authorPageImages(p: Pick<AuthorPageNew, 'photo' | 'books'>): string[] {
  const out = new Set<string>()
  if (p.photo) out.add(p.photo)
  for (const b of p.books) if (b.cover) out.add(b.cover)
  return [...out]
}

/** Books grouped as the page shows them: each series in order, then the rest. */
export function authorPageGroups(
  books: AuthorPageBook[],
): { series: string | null; books: AuthorPageBook[] }[] {
  const out: { series: string | null; books: AuthorPageBook[] }[] = []
  for (const b of orderBooks(books)) {
    const key = b.series?.name ?? null
    const last = out[out.length - 1]
    if (last && last.series === key && key !== null) last.books.push(b)
    else if (key === null && last && last.series === null) last.books.push(b)
    else out.push({ series: key, books: [b] })
  }
  return out
}
