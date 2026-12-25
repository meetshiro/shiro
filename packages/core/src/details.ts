import type { ProjectFile, Vault } from './vault/vault'

/**
 * How a scene's details are laid out (docs/fields): the categories the drawer folds them into, in
 * order, and what each holds. Shiro's own details (Status, Point of view, Target words…) sit in the
 * same categories as the project's fields, which are written `field:<key>`. The writer can rename
 * a category or one of Shiro's details, add categories, move anything, and hide one of Shiro's
 * details they never use. Kept in `project.json` as `details`; absent, the defaults below.
 */

/** Shiro's own scene details, as the drawer names them. */
export const BUILTIN_DETAILS = [
  'status',
  'label',
  'keywords',
  'inBook',
  'pov',
  'cast',
  'mentioned',
  'location',
  'storyTime',
  'frame',
  'sees',
  'words',
  'target',
  'format',
] as const
export type BuiltinDetail = (typeof BUILTIN_DETAILS)[number]

/** Shiro's categories, named in the app's language until the writer renames them. */
export const DEFAULT_DETAIL_GROUPS = ['organise', 'story', 'writing'] as const

const HOME: Record<BuiltinDetail, string> = {
  status: 'organise',
  label: 'organise',
  keywords: 'organise',
  inBook: 'organise',
  pov: 'story',
  cast: 'story',
  mentioned: 'story',
  location: 'story',
  storyTime: 'story',
  frame: 'story',
  sees: 'writing',
  words: 'writing',
  target: 'writing',
  format: 'writing',
}

/**
 * What Board cards can show of Shiro's own details; each is on until the writer turns it off
 * (Show on the board in Fields, or the Board's Display menu). `reading`: the scene's reading
 * grade against the book's readers (prose/reading.ts).
 */
export const CARD_DETAILS = [
  'synopsis',
  'status',
  'label',
  'keywords',
  'pov',
  'cast',
  'location',
  'storyTime',
  'words',
  'reading',
] as const
export type CardDetail = (typeof CARD_DETAILS)[number]

export interface DetailGroup {
  id: string
  /** Absent for Shiro's categories: their name follows the app's language. */
  name?: string
  /** Details in order: a built-in's id or `field:<key>`. */
  fields: string[]
}

export interface DetailsLayout {
  groups: DetailGroup[]
  /** Shiro's details the writer renamed, by id. */
  names: Record<string, string>
  /** Shiro's details hidden from the drawer. */
  hidden: string[]
  /** Shiro's details left off Board cards (CARD_DETAILS). */
  offCards: string[]
  /**
   * Fields, by front matter key, that Shiro keeps in sync in no scene (docs/analysis 6.4): it
   * still reads them and offers what it reads, and a scene the writer hands back stays in sync.
   */
  unsynced: string[]
  /** What a new scene starts with, of Shiro's own details; absent ones keep Shiro's. */
  defaults: BuiltinDefaults
}

/**
 * Starting values for Shiro's details: a status other than the first, a label, keywords, or
 * starting outside the book.
 */
export interface BuiltinDefaults {
  status?: string
  label?: string
  keywords?: string[]
  inBook?: false
}

/** Front matter a new scene starts with, from the layout's defaults. */
export function builtinDefaultMeta(p: Pick<ProjectFile, 'details'>): Record<string, unknown> {
  const d = readDefaults((p.details as { defaults?: unknown } | undefined)?.defaults)
  return {
    ...(d.status ? { status: d.status } : {}),
    ...(d.label ? { label: d.label } : {}),
    ...(d.keywords?.length ? { keywords: d.keywords } : {}),
    ...(d.inBook === false ? { compile: false } : {}),
  }
}

function readDefaults(raw: unknown): BuiltinDefaults {
  if (!raw || typeof raw !== 'object') return {}
  const { status, label, keywords, inBook } = raw as Record<string, unknown>
  const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined)
  const kws = Array.isArray(keywords) ? keywords.map(str).filter((x): x is string => !!x) : []
  return {
    ...(str(status) ? { status: str(status) } : {}),
    ...(str(label) ? { label: str(label) } : {}),
    ...(kws.length ? { keywords: [...new Set(kws)] } : {}),
    ...(inBook === false ? { inBook: false as const } : {}),
  }
}

export const fieldDetail = (key: string) => `field:${key}`
export const isBuiltinDetail = (id: string): id is BuiltinDetail =>
  (BUILTIN_DETAILS as readonly string[]).includes(id)

function defaults(): DetailGroup[] {
  return DEFAULT_DETAIL_GROUPS.map((id) => ({
    id,
    fields: BUILTIN_DETAILS.filter((b) => HOME[b] === id),
  }))
}

/**
 * The layout a project keeps, made whole: every built-in and every field in `fieldKeys` placed
 * once, unknown ones left out. A built-in missing from it goes to its own category (or the last
 * one if that was deleted), a field to the last category.
 */
export function detailsFor(
  p: Pick<ProjectFile, 'details'>,
  fieldKeys: string[],
  /** Which of Shiro's details this book shows (book.ts `detailOn`); the rest are left out. */
  on: (d: BuiltinDetail) => boolean = () => true,
): DetailsLayout {
  const raw = (p.details && typeof p.details === 'object' ? p.details : {}) as Record<
    string,
    unknown
  >
  const known = new Set<string>([...BUILTIN_DETAILS.filter(on), ...fieldKeys.map(fieldDetail)])
  const placed = new Set<string>()
  const ids = new Set<string>()
  const groups: DetailGroup[] = []
  for (const g of Array.isArray(raw.groups) ? (raw.groups as unknown[]) : []) {
    if (!g || typeof g !== 'object') continue
    const { id, name, fields } = g as Record<string, unknown>
    if (typeof id !== 'string' || !id || ids.has(id)) continue
    const named = typeof name === 'string' && name.trim() ? name.trim() : undefined
    // A category of the writer's own always has a name.
    if (!named && !(DEFAULT_DETAIL_GROUPS as readonly string[]).includes(id)) continue
    ids.add(id)
    const list: string[] = []
    for (const f of Array.isArray(fields) ? fields : []) {
      if (typeof f !== 'string' || !known.has(f) || placed.has(f)) continue
      placed.add(f)
      list.push(f)
    }
    groups.push({ id, ...(named ? { name: named } : {}), fields: list })
  }
  if (!groups.length) groups.push(...defaults().map((g) => ({ ...g, fields: [] })))
  const last = groups[groups.length - 1]!
  for (const b of BUILTIN_DETAILS) {
    if (placed.has(b) || !on(b)) continue
    ;(groups.find((g) => g.id === HOME[b]) ?? last).fields.push(b)
  }
  for (const k of fieldKeys) if (!placed.has(fieldDetail(k))) last.fields.push(fieldDetail(k))

  const names: Record<string, string> = {}
  if (raw.names && typeof raw.names === 'object')
    for (const [k, v] of Object.entries(raw.names as Record<string, unknown>))
      if (isBuiltinDetail(k) && typeof v === 'string' && v.trim()) names[k] = v.trim()
  const list = (x: unknown, ok: (s: string) => boolean) =>
    Array.isArray(x)
      ? [...new Set(x.filter((s): s is string => typeof s === 'string' && ok(s)))]
      : []
  return {
    groups,
    names,
    hidden: list(raw.hidden, isBuiltinDetail),
    offCards: list(raw.offCards, (s) => (CARD_DETAILS as readonly string[]).includes(s)),
    unsynced: list(raw.unsynced, (s) => !!s),
    defaults: readDefaults(raw.defaults),
  }
}

/** The layout as `project.json` keeps it: what still matches the defaults is left out. */
export function detailsData(l: DetailsLayout): ProjectFile['details'] {
  const out: NonNullable<ProjectFile['details']> = {
    groups: l.groups.map((g) => ({
      id: g.id,
      ...(g.name ? { name: g.name } : {}),
      fields: g.fields,
    })),
  }
  if (Object.keys(l.names).length) out.names = l.names
  if (l.hidden.length) out.hidden = l.hidden
  if (l.offCards.length) out.offCards = l.offCards
  if (l.unsynced.length) out.unsynced = l.unsynced
  const d = readDefaults(l.defaults)
  if (Object.keys(d).length) out.defaults = d
  return out
}

/** The fields, by front matter key, that Shiro keeps in sync in no scene. */
export function unsyncedOf(p: Pick<ProjectFile, 'details'>): Set<string> {
  const u = (p.details as { unsynced?: unknown } | undefined)?.unsynced
  return new Set(Array.isArray(u) ? u.filter((s): s is string => typeof s === 'string') : [])
}

export async function saveDetails(v: Vault, l: DetailsLayout) {
  await v.saveProject({ details: detailsData(l) })
}

/** A new category's id, never one in use. */
export function detailGroupId(l: DetailsLayout): string {
  const used = new Set(l.groups.map((g) => g.id))
  let i = 1
  while (used.has(`group-${i}`)) i++
  return `group-${i}`
}
