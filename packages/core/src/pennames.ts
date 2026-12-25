import { LANGUAGES, type Language } from './language'
import type { PublishInfo } from './compile/book'
import type { ReviewPenName } from './sync/api'

/**
 * Pen names (docs/pen-names): the author identities a writer keeps, on the device and in the
 * account, and the copy of one that each book carries in `.shiro/project.json` so it compiles the
 * same anywhere. A book's author is always its pen name.
 */

export const PEN_NAME_LINK_KINDS = [
  'website',
  'bookbub',
  'goodreads',
  'amazon',
  'instagram',
  'tiktok',
  'facebook',
  'bluesky',
  'threads',
  'x',
  'youtube',
  'other',
] as const
export type PenNameLinkKind = (typeof PEN_NAME_LINK_KINDS)[number]

export interface PenNameLink {
  kind: PenNameLinkKind
  url: string
}

export type PenNamePhotoType = 'image/jpeg' | 'image/png'

export interface PenNamePhoto {
  /** SHA-256 of the file, in hex. */
  hash: string
  type: PenNamePhotoType
  width: number
  height: number
}

export interface PenName {
  /** `pn_` and 16 letters or digits, made on the device. */
  id: string
  name: string
  /** "Vell, Mara": the ebook's file-as and the manuscript running head. */
  sortName?: string
  /** A legal name or company for the copyright line, in place of the name. */
  copyrightHolder?: string
  /** Markdown, by language: a book prints the one in its own language. */
  bio: Partial<Record<Language, string>>
  /** Books written outside Shiro, one title each. */
  alsoBy: string[]
  newsletter?: { url: string; text?: string }
  links: PenNameLink[]
  photo?: PenNamePhoto
  /** Goes up by one on every change, so a book can tell its copy is out of date. */
  rev: number
}

/** The copy a book keeps: the pen name, with where its photo file sits in the book. */
export interface BookPenName extends Omit<PenName, 'photo'> {
  photo?: PenNamePhoto & { path: string }
}

/** What a book sets for itself, in place of (or added to) its pen name's. */
export interface OwnAuthorDetails {
  /** In place of the pen name's bio in the book's language. */
  bio?: string
  /** Added to the pen name's titles. */
  alsoBy?: string[]
  /** In place of the pen name's. */
  newsletter?: { url: string; text?: string }
}

export const PEN_NAMES_MAX = 100
export const PEN_NAME_MAX = 120
export const PEN_NAME_BIO_MAX = 4000
export const PEN_NAME_ALSO_BY_MAX = 50
export const PEN_NAME_TITLE_MAX = 200
export const PEN_NAME_LINKS_MAX = 12
export const PEN_NAME_URL_MAX = 500
export const PEN_NAME_INVITATION_MAX = 500
export const PEN_NAME_PHOTO_MAX_BYTES = 1_000_000
export const PEN_NAME_PHOTO_MAX_SIDE = 1200
/** The account's picture: cropped square on the device, this many pixels a side. */
export const ACCOUNT_PHOTO_SIDE = 512
/** Where a book keeps its pen name's photo; the extension follows the type. */
export const AUTHOR_PHOTO_BASE = 'assets/author'

const ID = /^pn_[A-Za-z0-9]{16}$/
const HASH = /^[0-9a-f]{64}$/

export function isPenNameId(id: unknown): id is string {
  return typeof id === 'string' && ID.test(id)
}

/** A new pen name id. */
export function penNameId(): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  return `pn_${[...bytes].map((b) => abc[b % abc.length]).join('')}`
}

/** A new pen name, with only a name. */
export function newPenName(name: string): PenName {
  return {
    id: penNameId(),
    name: name.trim().slice(0, PEN_NAME_MAX),
    bio: {},
    alsoBy: [],
    links: [],
    rev: 1,
  }
}

/** "Mara Vell" → "Vell, Mara"; a single word stays as it is. */
export function sortNameFrom(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length < 2) return words.join('')
  return `${words[words.length - 1]}, ${words.slice(0, -1).join(' ')}`
}

/** The surname a manuscript's running head shows: the sort name before its comma. */
export function surnameOf(sortName: string): string {
  return (sortName.split(',')[0] ?? '').trim()
}

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

/** An http(s) address, or empty. */
export function cleanUrl(v: unknown): string {
  const s = text(v, PEN_NAME_URL_MAX)
  if (!/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(s)) return ''
  try {
    return new URL(s).protocol.startsWith('http') ? s : ''
  } catch {
    return ''
  }
}

function cleanNewsletter(v: unknown): { url: string; text?: string } | undefined {
  if (!v || typeof v !== 'object') return undefined
  const n = v as Record<string, unknown>
  const url = cleanUrl(n.url)
  if (!url) return undefined
  const t = text(n.text, PEN_NAME_INVITATION_MAX)
  return t ? { url, text: t } : { url }
}

function cleanTitles(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  for (const t of v) {
    const s = text(t, PEN_NAME_TITLE_MAX)
    if (s && !out.includes(s)) out.push(s)
    if (out.length >= PEN_NAME_ALSO_BY_MAX) break
  }
  return out
}

function cleanLinks(v: unknown): PenNameLink[] {
  if (!Array.isArray(v)) return []
  const out: PenNameLink[] = []
  for (const l of v) {
    if (!l || typeof l !== 'object') continue
    const r = l as Record<string, unknown>
    const kind = (PEN_NAME_LINK_KINDS as readonly string[]).includes(r.kind as string)
      ? (r.kind as PenNameLinkKind)
      : 'other'
    const url = cleanUrl(r.url)
    if (url) out.push({ kind, url })
    if (out.length >= PEN_NAME_LINKS_MAX) break
  }
  return out
}

function cleanPhoto(v: unknown): PenNamePhoto | undefined {
  if (!v || typeof v !== 'object') return undefined
  const p = v as Record<string, unknown>
  if (typeof p.hash !== 'string' || !HASH.test(p.hash)) return undefined
  if (p.type !== 'image/jpeg' && p.type !== 'image/png') return undefined
  const width = Math.round(Number(p.width))
  const height = Math.round(Number(p.height))
  if (!(width > 0 && height > 0 && width <= 20000 && height <= 20000)) return undefined
  return { hash: p.hash, type: p.type, width, height }
}

/**
 * The account's own picture (the avatar), as the clients and the server accept it: kept like a pen
 * name's photo, by hash, square and at most `ACCOUNT_PHOTO_SIDE` on a side. Null when it has none.
 */
export function cleanAccountPhoto(v: unknown): PenNamePhoto | null {
  const p = cleanPhoto(v)
  return p && p.width === p.height && p.width <= ACCOUNT_PHOTO_SIDE ? p : null
}

/** A pen name as the clients and the server accept it, or null when it has no id or name. */
export function cleanPenName(raw: unknown): PenName | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!isPenNameId(r.id)) return null
  const name = text(r.name, PEN_NAME_MAX)
  if (!name) return null
  const out: PenName = {
    id: r.id,
    name,
    bio: {},
    alsoBy: cleanTitles(r.alsoBy),
    links: cleanLinks(r.links),
    rev: 1,
  }
  const sortName = text(r.sortName, PEN_NAME_MAX)
  if (sortName) out.sortName = sortName
  const holder = text(r.copyrightHolder, PEN_NAME_MAX)
  if (holder) out.copyrightHolder = holder
  if (r.bio && typeof r.bio === 'object') {
    for (const lang of LANGUAGES) {
      const b = text((r.bio as Record<string, unknown>)[lang], PEN_NAME_BIO_MAX)
      if (b) out.bio[lang] = b
    }
  }
  const newsletter = cleanNewsletter(r.newsletter)
  if (newsletter) out.newsletter = newsletter
  const photo = cleanPhoto(r.photo)
  if (photo) out.photo = photo
  const rev = Math.floor(Number(r.rev))
  out.rev = Number.isFinite(rev) && rev > 0 ? rev : 1
  return out
}

/** A list of pen names: each cleaned, ids unique, at most `PEN_NAMES_MAX`. */
export function cleanPenNames(raw: unknown): PenName[] {
  if (!Array.isArray(raw)) return []
  const out: PenName[] = []
  for (const r of raw) {
    const p = cleanPenName(r)
    if (p && !out.some((x) => x.id === p.id)) out.push(p)
    if (out.length >= PEN_NAMES_MAX) break
  }
  return out
}

/** The book's copy, as stored: cleaned, with the photo's path in the book. */
export function readBookPenName(raw: unknown): BookPenName | null {
  const p = cleanPenName(raw)
  if (!p) return null
  const { photo, ...rest } = p
  const path = (raw as { photo?: { path?: unknown } }).photo?.path
  return photo && typeof path === 'string' && path.startsWith(AUTHOR_PHOTO_BASE)
    ? { ...rest, photo: { ...photo, path } }
    : rest
}

/** Where a pen name's photo goes in a book. */
export function authorPhotoPath(type: PenNamePhotoType): string {
  return `${AUTHOR_PHOTO_BASE}.${type === 'image/png' ? 'png' : 'jpg'}`
}

/** The copy of `p` a book keeps; `photoPath` where its photo file was written. */
export function bookCopy(p: PenName): BookPenName {
  const { photo, ...rest } = p
  return photo ? { ...rest, photo: { ...photo, path: authorPhotoPath(photo.type) } } : rest
}

/** The book's own author details, cleaned. */
export function readOwn(raw: unknown): OwnAuthorDetails {
  if (!raw || typeof raw !== 'object') return {}
  const r = raw as Record<string, unknown>
  const out: OwnAuthorDetails = {}
  const bio = text(r.bio, PEN_NAME_BIO_MAX)
  if (bio) out.bio = bio
  const also = cleanTitles(r.alsoBy)
  if (also.length) out.alsoBy = also
  const n = cleanNewsletter(r.newsletter)
  if (n) out.newsletter = n
  return out
}

/**
 * Which pen name a book has: its own choice in Details; else its series' pen name; else the copy
 * it carries. Null for none.
 */
export function bookPenNameId(pub: PublishInfo, seriesPenName?: string | null): string | null {
  const copy = readBookPenName(pub.penName)
  if (pub.penNameOwn && copy) return copy.id
  if (isPenNameId(seriesPenName)) return seriesPenName
  return copy?.id ?? null
}

/**
 * Whether a book's copy must be written again from `p`: missing, another pen name, older, or
 * without the photo the pen name has (one that could not be fetched when the copy was made).
 */
export function copyIsStale(pub: PublishInfo, p: PenName): boolean {
  const copy = readBookPenName(pub.penName)
  if (!copy || copy.id !== p.id || copy.rev < p.rev) return true
  return !!p.photo && copy.photo?.hash !== p.photo.hash
}

/** Who the author is, as the compile engine prints it. */
export interface Author {
  /** Empty when the book has no pen name. */
  name: string
  sortName: string
  /** Who holds the copyright: the copyright holder, or the name. */
  copyright: string
  bio?: string
  /** Where the bio comes from. */
  bioFrom?: 'own' | 'penName'
  alsoBy: string[]
  newsletter?: { url: string; text?: string }
  newsletterFrom?: 'own' | 'penName'
  links: PenNameLink[]
  photo?: { path: string; width: number; height: number }
  /** The pen name's id, or null. */
  penName: string | null
}

/** The book's author: its pen name's copy, with what the book sets for itself. */
export function authorOf(pub: PublishInfo, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): Author {
  const p = readBookPenName(pub.penName)
  const own = readOwn(pub.own)
  const name = p?.name ?? ''
  const sortName = p?.sortName || sortNameFrom(name)
  const ownBio = own.bio
  const theirBio = p?.bio[lang]
  const alsoBy = [...(p?.alsoBy ?? []), ...(own.alsoBy ?? [])].filter(
    (t, i, a) => a.indexOf(t) === i,
  )
  const newsletter = own.newsletter ?? p?.newsletter
  return {
    name,
    sortName,
    copyright: p?.copyrightHolder || name,
    ...(ownBio
      ? { bio: ownBio, bioFrom: 'own' as const }
      : theirBio
        ? { bio: theirBio, bioFrom: 'penName' as const }
        : {}),
    alsoBy,
    ...(newsletter
      ? { newsletter, newsletterFrom: own.newsletter ? ('own' as const) : ('penName' as const) }
      : {}),
    links: p?.links ?? [],
    ...(p?.photo
      ? { photo: { path: p.photo.path, width: p.photo.width, height: p.photo.height } }
      : {}),
    penName: p?.id ?? null,
  }
}

/** A link as printed: its address without the scheme, `www.` or a trailing slash. */
export function addressText(url: string): string {
  return url
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '')
}

/** The pen name a review link carries, as the server keeps it; null when it has no id or name. */
export function cleanReviewPenName(raw: unknown): ReviewPenName | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!isPenNameId(r.id)) return null
  const name = text(r.name, PEN_NAME_MAX)
  if (!name) return null
  const out: ReviewPenName = { id: r.id, name, links: cleanLinks(r.links) }
  const bio = text(r.bio, PEN_NAME_BIO_MAX)
  if (bio) out.bio = bio
  const newsletter = cleanNewsletter(r.newsletter)
  if (newsletter) out.newsletter = newsletter
  if (typeof r.photo === 'string' && HASH.test(r.photo)) out.photo = r.photo
  return out
}
