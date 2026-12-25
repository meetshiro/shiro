import { isBookLanguage, type BookLanguage } from '../translations'
/**
 * Editions (docs/export-styles): the things a writer ships. Each one starts from a template (the
 * shipped presets), keeps its own changes, wears an export style, and for an ebook can come out
 * once per store, with that store's links in the back matter. A book's editions are listed in
 * `.shiro/editions.json`; a series' (its box sets and its bible) in the same file in the series'
 * folder. Changes to an edition's settings are kept in `.shiro/compile/<id>.json`, as presets' were,
 * so books from before editions keep theirs.
 */
import type { VaultFs } from '../vault/fs'
import { newId } from '../vault/ids'
import type { EntryKind } from '../world/kinds'
import {
  BOOK_PRESETS,
  PRESETS,
  SCRIPT_PRESETS,
  presetSettings,
  withSaved,
  type CompileSettings,
  type Format,
  type PresetId,
} from './presets'

export type EditionKind = 'book' | 'box-set' | 'bible'

/** Stores an ebook can be made for. `other` is the writer's universal link or own site. */
export type StoreId = 'kindle' | 'kobo' | 'apple' | 'google' | 'bn' | 'other'
export const STORES: readonly StoreId[] = ['kindle', 'kobo', 'apple', 'google', 'bn', 'other']

/** Store names as readers know them; the same in both languages. */
export const STORE_NAMES: Record<StoreId, string> = {
  kindle: 'Kindle',
  kobo: 'Kobo',
  apple: 'Apple Books',
  google: 'Google Play Books',
  bn: 'Barnes & Noble',
  other: '',
}

/** Who a series bible is for: it picks the sections (docs/export-styles, bible). */
export type BibleAudience = 'editor' | 'translator' | 'narrator' | 'coauthor'
export const BIBLE_AUDIENCES: readonly BibleAudience[] = [
  'editor',
  'translator',
  'narrator',
  'coauthor',
]

export type BibleSection =
  'images' | 'relations' | 'timeline' | 'styleSheet' | 'glossary' | 'voices'
export const BIBLE_SECTIONS: readonly BibleSection[] = [
  'images',
  'relations',
  'timeline',
  'styleSheet',
  'glossary',
  'voices',
]

export interface BibleOptions {
  audience: BibleAudience
  /** Facts as of this book (its number in the series); null for everything. */
  asOf: number | null
  /** Kinds of entry it takes. */
  kinds: EntryKind[]
  sections: BibleSection[]
  /** Secrets: what characters know and hide. Left out unless asked for. */
  secrets: boolean
}

export interface BoxSetOptions {
  /** The books, by their folder in the series, in reading order. */
  books: string[]
  title: string
  subtitle?: string
  /** The cover, a path in the series' folder. */
  cover?: string
  /** The contents list each book's chapters, or only the books. */
  contents: 'books' | 'chapters'
  /** Each book keeps its dedication and epigraph. */
  bookFront: boolean
}

export interface Edition {
  id: string
  kind: EditionKind
  /** The template it started from: its settings are the edition's before any change. */
  from: PresetId
  /** The writer's name for it; the template's name when absent. */
  name?: string
  /** Ebooks: one file per store, each with that store's links. Empty or absent: one file. */
  stores?: StoreId[]
  /** A shipped edition the writer took off the list. */
  hidden?: boolean
  boxSet?: BoxSetOptions
  bible?: BibleOptions
  /** A book edition in one of the book's translations (translations.ts); absent: the original. */
  language?: BookLanguage
}

export const EDITIONS_FILE = '.shiro/editions.json'
/** Where an edition's changes from its template are kept. */
export const editionPath = (id: string) => `.shiro/compile/${id.replace(/[^\w.-]/g, '_')}.json`

/**
 * A book's editions before the writer changed the list: one per shipped preset for its kind, a
 * script's (screenplay, stage play) or a book's.
 */
export function defaultEditions(script = false): Edition[] {
  return (script ? SCRIPT_PRESETS : BOOK_PRESETS).map((id) => ({
    id,
    kind: 'book' as const,
    from: id,
  }))
}

const KINDS: readonly EditionKind[] = ['book', 'box-set', 'bible']

function readEdition(v: unknown): Edition | null {
  if (!v || typeof v !== 'object') return null
  const e = v as Record<string, unknown>
  if (typeof e.id !== 'string' || !e.id) return null
  const from = PRESETS.includes(e.from as PresetId) ? (e.from as PresetId) : 'ebook'
  const out: Edition = {
    id: e.id,
    kind: KINDS.includes(e.kind as EditionKind) ? (e.kind as EditionKind) : 'book',
    from,
  }
  if (typeof e.name === 'string' && e.name.trim()) out.name = e.name.trim()
  if (Array.isArray(e.stores))
    out.stores = e.stores.filter((x): x is StoreId => STORES.includes(x as StoreId))
  if (e.hidden === true) out.hidden = true
  if (isBookLanguage(e.language)) out.language = e.language
  if (out.kind === 'box-set') out.boxSet = readBoxSet(e.boxSet)
  if (out.kind === 'bible') out.bible = readBible(e.bible)
  return out
}

export function readBoxSet(v: unknown): BoxSetOptions {
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return {
    books: Array.isArray(b.books) ? b.books.filter((x): x is string => typeof x === 'string') : [],
    title: typeof b.title === 'string' ? b.title : '',
    ...(typeof b.subtitle === 'string' && b.subtitle ? { subtitle: b.subtitle } : {}),
    ...(typeof b.cover === 'string' && b.cover ? { cover: b.cover } : {}),
    contents: b.contents === 'books' ? 'books' : 'chapters',
    bookFront: b.bookFront !== false,
  }
}

/** What each audience gets unless the writer changes it. */
export function bibleDefaults(audience: BibleAudience, asOf: number | null = null): BibleOptions {
  const kinds: EntryKind[] = ['character', 'place', 'group', 'item', 'lore', 'event']
  switch (audience) {
    case 'translator':
      return {
        audience,
        asOf,
        kinds,
        sections: ['glossary', 'styleSheet', 'relations'],
        secrets: false,
      }
    case 'narrator':
      return {
        audience,
        asOf,
        kinds: ['character', 'place', 'group'],
        sections: ['voices', 'glossary'],
        secrets: false,
      }
    case 'coauthor':
      return {
        audience,
        asOf,
        kinds: [...kinds, 'secret'],
        sections: ['images', 'relations', 'timeline', 'styleSheet', 'glossary', 'voices'],
        secrets: true,
      }
    default:
      return {
        audience: 'editor',
        asOf,
        kinds,
        sections: ['images', 'relations', 'timeline', 'styleSheet'],
        secrets: false,
      }
  }
}

export function readBible(v: unknown): BibleOptions {
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const audience = BIBLE_AUDIENCES.includes(b.audience as BibleAudience)
    ? (b.audience as BibleAudience)
    : 'editor'
  const d = bibleDefaults(audience)
  return {
    audience,
    asOf: typeof b.asOf === 'number' && b.asOf > 0 ? Math.floor(b.asOf) : null,
    kinds: Array.isArray(b.kinds)
      ? b.kinds.filter((x): x is EntryKind => typeof x === 'string')
      : d.kinds,
    sections: Array.isArray(b.sections)
      ? b.sections.filter((x): x is BibleSection => BIBLE_SECTIONS.includes(x as BibleSection))
      : d.sections,
    secrets: typeof b.secrets === 'boolean' ? b.secrets : d.secrets,
  }
}

/** The editions in a book's or series' folder: a book without the file has the shipped ones. */
export async function readEditions(
  fs: VaultFs,
  level: 'book' | 'series',
  script = false,
): Promise<Edition[]> {
  try {
    if (await fs.exists(EDITIONS_FILE)) {
      const raw = JSON.parse(await fs.read(EDITIONS_FILE)) as { editions?: unknown }
      const list = Array.isArray(raw.editions) ? raw.editions : []
      return list.map(readEdition).filter((e): e is Edition => !!e)
    }
  } catch {
    // A broken file: fall back to the defaults below rather than lose the page.
  }
  return level === 'book' ? defaultEditions(script) : []
}

export async function writeEditions(fs: VaultFs, editions: Edition[]): Promise<void> {
  await fs.mkdir('.shiro')
  await fs.write(EDITIONS_FILE, `${JSON.stringify({ editions }, null, 2)}\n`)
}

/** An edition's settings: its template's, in the book's language, with its saved changes. */
export async function editionSettings(
  fs: VaultFs,
  e: Edition,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Promise<CompileSettings> {
  let saved: unknown = null
  try {
    if (await fs.exists(editionPath(e.id))) saved = JSON.parse(await fs.read(editionPath(e.id)))
  } catch {
    saved = null
  }
  return { ...withSaved(presetSettings(e.from, lang), saved), preset: e.from }
}

/** Saves what differs from the template: the template's later changes still reach the edition. */
export async function saveEditionSettings(
  fs: VaultFs,
  e: Edition,
  settings: CompileSettings,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Promise<void> {
  const base = presetSettings(e.from, lang) as unknown as Record<string, unknown>
  const diff: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(settings))
    if (k !== 'preset' && JSON.stringify(v) !== JSON.stringify(base[k])) diff[k] = v
  await fs.mkdir('.shiro/compile')
  await fs.write(editionPath(e.id), `${JSON.stringify(diff, null, 2)}\n`)
}

/** Drops an edition's saved changes, back to its template. */
export async function resetEditionSettings(fs: VaultFs, e: Edition): Promise<void> {
  if (await fs.exists(editionPath(e.id))) await fs.remove(editionPath(e.id))
}

/** A new edition from a template, or a box set or bible. */
export function newEdition(
  kind: EditionKind,
  from: PresetId,
  opts: Partial<Pick<Edition, 'name' | 'stores'>> = {},
): Edition {
  const e: Edition = { id: `ed_${newId().slice(-10).toLowerCase()}`, kind, from, ...opts }
  if (kind === 'box-set') e.boxSet = readBoxSet({})
  if (kind === 'bible') e.bible = bibleDefaults('editor')
  return e
}

/** The stores an ebook edition comes out for: none (one file) for other formats. */
export function editionStores(e: Edition, format: Format): StoreId[] {
  if (format !== 'epub') return []
  return [...new Set(e.stores ?? [])]
}

/** The file for one edition: its title, the store when there are several, and the format. */
export function editionFileName(
  title: string,
  format: Format,
  opts: { store?: StoreId; several?: boolean; label?: string } = {},
): string {
  const safe = (s: string) =>
    s
      .replace(/[\\/:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  const base = safe(title) || 'Book'
  const extra = [
    opts.label ? safe(opts.label) : '',
    opts.several && opts.store ? STORE_NAMES[opts.store] || 'Web' : '',
  ]
    .filter(Boolean)
    .join(', ')
  return `${base}${extra ? ` (${extra})` : ''}.${format}`
}
