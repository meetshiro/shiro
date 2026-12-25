import type { Collection, SceneFilter } from './collections'
import { asLink, LABEL_COLORS, linkTarget, type LabelColor, type ValueMoves } from './meta'
import { fold } from './search'
import { parseShift, shiftText, turnOf } from './shift'
import type { VaultFs } from './vault/fs'
import type { BinderNode, ProjectFile, Vault } from './vault/vault'

/**
 * Scene keywords and the project's own scene fields (docs/fields). Keywords are many per scene,
 * each with a colour from the label palette, kept as `keywords: [Storm, Letters]` in the front
 * matter. Custom fields are defined once per project in `project.json` (`fields`) and kept in each
 * scene's front matter under their key, the way Obsidian Properties are: `tension: 7`.
 */

export interface KeywordDef {
  name: string
  color: LabelColor
}

/**
 * `entry` and `entries` hold World entries, written as wikilinks (`'[[Mara Vey]]'`);
 * `story-time` a date, day or time in the book's own calendar, as `story_time` is
 * (docs/analysis section 6.1); `shift` the value a scene turns, as `Trust: + → -` (shift.ts).
 */
export type SceneFieldType =
  | 'text'
  | 'number'
  | 'checkbox'
  | 'list'
  | 'tags'
  | 'date'
  | 'rating'
  | 'entry'
  | 'entries'
  | 'story-time'
  | 'shift'
export const SCENE_FIELD_TYPES: readonly SceneFieldType[] = [
  'text',
  'number',
  'checkbox',
  'list',
  'tags',
  'date',
  'rating',
  'entry',
  'entries',
  'story-time',
  'shift',
]
/** A rating runs from 1 to this. */
export const RATING_MAX = 10

export interface SceneFieldDef {
  /** The front matter key. Set when the field is made and kept when it is renamed. */
  key: string
  name: string
  type: SceneFieldType
  /** For a list (one of them) or tags (any of them): its choices, in menu order. */
  options?: string[]
  /** Colours some choices have, by choice; a choice without one shows plain. */
  colors?: Record<string, LabelColor>
  /** What a new scene (or note, or entry) starts with; nothing when absent. */
  default?: SceneFieldValue
  /** Shown on Board cards. List mode shows every field. */
  card?: boolean
  /** What it is for, in a sentence or two: shown when its name is pointed at in a drawer. */
  help?: string
  /**
   * For `text`: a long answer, shown on several lines (docs/templates/README.md,
   * “Fields and properties”).
   */
  long?: boolean
  /** For `entry` and `entries`: the kinds of entries it takes; any kind when absent. */
  kinds?: string[]
  /** The analyzer that fills it: "Filled by Shiro" (docs/analysis 6.4). */
  filledBy?: string
  /** `ledger`: never mirrored into front matter, read from the ledger (6.3). */
  store?: 'ledger'
  /** In a series: the books it applies to, by project id (4.3); every book when absent. */
  books?: string[]
  /** Where it is defined: the series' `series.json` or the book's own `project.json`. */
  scope?: 'series' | 'book'
  /**
   * The files it shows on (Fields): `scene`, `note`, or a Notebook kind (`character`,
   * `place`…). Scenes alone when absent.
   */
  on?: string[]
}

/** What a property can show on: scenes, notes, or the entries of one kind. */
export type PropertyTarget = 'scene' | 'note' | (string & {})

/** Whether a property shows on a file type; `all` takes every one. */
export const fieldOn = (f: Pick<SceneFieldDef, 'on'>, on: PropertyTarget | 'all') =>
  on === 'all' || (f.on?.length ? f.on.includes(on) : on === 'scene')

/** `entries` reads as entry names; `entry` as one name. */
export type SceneFieldValue = string | number | boolean | string[]

/** Front matter keys Shiro already uses, which a custom field can never take. */
export const RESERVED_KEYS: ReadonlySet<string> = new Set([
  'id',
  'type',
  'title',
  'auto_title',
  'synopsis',
  'status',
  'label',
  'keywords',
  'pov',
  'cast',
  'mentioned',
  'location',
  'story_time',
  'story_date',
  'frame',
  'target',
  'beats',
  'scene_structure',
  'structure_beat',
  'brief',
  'plotlines',
  'plot_beats',
  'passes',
  'ai',
  'ai_filled',
  'ai_hash',
  'compile',
  'aliases',
  'tags',
  'links',
  'order',
  'created',
  'modified',
])

export function keywordsFor(p: Pick<ProjectFile, 'keywords'>): KeywordDef[] {
  const list = Array.isArray(p.keywords) ? (p.keywords as unknown[]) : []
  return list.flatMap((k): KeywordDef[] => {
    if (!k || typeof k !== 'object') return []
    const { name, color } = k as Record<string, unknown>
    if (typeof name !== 'string' || !name.trim()) return []
    const c = LABEL_COLORS.includes(color as LabelColor) ? (color as LabelColor) : 'slate'
    return [{ name: name.trim(), color: c }]
  })
}

function readFields(raw: unknown, scope?: 'series' | 'book'): SceneFieldDef[] {
  const list = Array.isArray(raw) ? (raw as unknown[]) : []
  const seen = new Set<string>()
  return list.flatMap((f): SceneFieldDef[] => {
    if (!f || typeof f !== 'object') return []
    const {
      key,
      name,
      type,
      options,
      colors,
      card,
      help,
      long,
      kinds,
      filledBy,
      store,
      books,
      on,
    } = f as Record<string, unknown>
    if (typeof key !== 'string' || !key || RESERVED_KEYS.has(key) || seen.has(key)) return []
    if (!SCENE_FIELD_TYPES.includes(type as SceneFieldType)) return []
    seen.add(key)
    return [
      {
        key,
        name: typeof name === 'string' && name.trim() ? name.trim() : key,
        type: type as SceneFieldType,
        ...(hasOptions(type as SceneFieldType)
          ? { options: Array.isArray(options) ? options.map(String).filter(Boolean) : [] }
          : {}),
        ...optionColors(type as SceneFieldType, options, colors),
        ...defaultOf(type as SceneFieldType, (f as Record<string, unknown>).default),
        ...(card ? { card: true } : {}),
        ...helpOf(help),
        ...(long && type === 'text' ? { long: true } : {}),
        ...((type === 'entry' || type === 'entries') && Array.isArray(kinds) && kinds.length
          ? { kinds: kinds.map(String).filter(Boolean) }
          : {}),
        ...(typeof filledBy === 'string' && filledBy ? { filledBy } : {}),
        ...(store === 'ledger' ? { store: 'ledger' as const } : {}),
        ...(Array.isArray(books) && books.length
          ? { books: books.map(String).filter(Boolean) }
          : {}),
        ...(Array.isArray(on) && on.length && !(on.length === 1 && on[0] === 'scene')
          ? { on: [...new Set(on.map(String).filter(Boolean))] }
          : {}),
        ...(scope ? { scope } : {}),
      },
    ]
  })
}

/** Whether a type has choices: a list (one of them) or tags (any of them). */
export const hasOptions = (t: SceneFieldType) => t === 'list' || t === 'tags'

function optionColors(type: SceneFieldType, options: unknown, colors: unknown) {
  if (!hasOptions(type) || !colors || typeof colors !== 'object') return {}
  const names = new Set(Array.isArray(options) ? options.map(String) : [])
  const out: Record<string, LabelColor> = {}
  for (const [k, c] of Object.entries(colors as Record<string, unknown>))
    if (names.has(k) && LABEL_COLORS.includes(c as LabelColor)) out[k] = c as LabelColor
  return Object.keys(out).length ? { colors: out } : {}
}

/** The longest help a property keeps: a sentence or two, not a page. */
export const HELP_MAX = 280

/** A property's help as files keep it: trimmed, on one line, absent when empty. */
export function helpOf(raw: unknown): { help?: string } {
  if (typeof raw !== 'string') return {}
  const h = raw.replace(/\s+/g, ' ').trim().slice(0, HELP_MAX)
  return h ? { help: h } : {}
}

function defaultOf(type: SceneFieldType, raw: unknown) {
  const v = readValue({ type }, raw)
  return v === null || (type === 'checkbox' && v === false) ? {} : { default: v }
}

/** Field definitions as a plugin offers them (docs/analysis 20.1), read as a project's are. */
export const readFieldDefs = (raw: unknown): SceneFieldDef[] => readFields(raw)

/**
 * A project's properties on one file type, scenes unless asked (`all` for every one). In a series,
 * the series' definitions come first (docs/analysis 4.3), those narrowed to other books left out;
 * the book's own add to them, and one with the key of a series field takes its place in this book.
 */
export function fieldsFor(
  p: Pick<ProjectFile, 'fields'> & { id?: string },
  series?: { fields?: unknown } | null,
  on: PropertyTarget | 'all' = 'scene',
): SceneFieldDef[] {
  const own = readFields(p.fields, series ? 'book' : undefined)
  if (!series) return own.filter((f) => fieldOn(f, on))
  const shared = readFields(series.fields, 'series').filter(
    (f) => !f.books?.length || (p.id !== undefined && f.books.includes(p.id)),
  )
  const mine = new Map(own.map((f) => [f.key, f]))
  return [
    ...shared.map((f) => mine.get(f.key) ?? f),
    ...own.filter((f) => !shared.some((x) => x.key === f.key)),
  ].filter((f) => fieldOn(f, on))
}

/** A vault's properties on one file type (scenes unless asked), the series' included. */
export const fieldsOf = (
  v: { project: ProjectFile; series?: { fields?: unknown } | null },
  on: PropertyTarget | 'all' = 'scene',
) => fieldsFor(v.project, v.series, on)

/** A vault's fields as a project file holds them: for what reads `fields` from a project. */
export const projectFields = (v: {
  project: ProjectFile
  series?: { fields?: unknown } | null
}) => ({
  id: v.project.id,
  fields: fieldsOf(v),
})

/** A definition as files keep it. */
export function fieldData(f: SceneFieldDef): SceneFieldDef {
  return {
    key: f.key,
    name: f.name.trim() || f.key,
    type: f.type,
    ...(hasOptions(f.type) ? { options: f.options ?? [] } : {}),
    ...optionColors(f.type, f.options, f.colors),
    ...defaultOf(f.type, f.default),
    ...(f.card ? { card: true } : {}),
    ...helpOf(f.help),
    ...(f.long && f.type === 'text' ? { long: true } : {}),
    ...(f.kinds?.length ? { kinds: f.kinds } : {}),
    ...(f.filledBy ? { filledBy: f.filledBy } : {}),
    ...(f.store ? { store: f.store } : {}),
    ...(f.books?.length ? { books: f.books } : {}),
    ...(f.on?.length && !(f.on.length === 1 && f.on[0] === 'scene') ? { on: f.on } : {}),
  }
}

/**
 * Shiro's own scene fields as definitions (docs/analysis section 6.2), with their keys fixed:
 * what an analyzer may fill and how the model is asked for each.
 */
export const BUILTIN_FIELDS: readonly (SceneFieldDef & { builtin: true })[] = [
  { key: 'synopsis', name: 'Description', type: 'text', builtin: true },
  {
    key: 'pov',
    name: 'Point of view',
    type: 'entry',
    kinds: ['character'],
    builtin: true,
  },
  { key: 'cast', name: 'Cast', type: 'entries', kinds: ['character'], builtin: true },
  { key: 'mentioned', name: 'Mentioned', type: 'entries', builtin: true },
  { key: 'location', name: 'Location', type: 'entry', kinds: ['place'], builtin: true },
  { key: 'story_time', name: 'Story time', type: 'story-time', builtin: true },
  // A frame works as a mark over the whole scene (docs/analysis 14.2); none is the present.
  {
    key: 'frame',
    name: 'Frame',
    type: 'list',
    options: ['flashback', 'flash-forward', 'dream', 'hypothetical', 'story-within', 'unreliable'],
    builtin: true,
  },
]

/** A field's definition by key: Shiro's own, else the project's. */
export function fieldDefOf(p: Pick<ProjectFile, 'fields'>, key: string): SceneFieldDef | undefined {
  return BUILTIN_FIELDS.find((f) => f.key === key) ?? fieldsFor(p).find((f) => f.key === key)
}

/** A front matter key for a new field: its name in lower case ASCII, never one already in use. */
export function fieldKey(name: string, taken: Iterable<string> = []): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'field'
  const used = new Set(taken)
  const start = /^[0-9]/.test(base) ? `f_${base}` : base
  let key = start
  for (let i = 2; RESERVED_KEYS.has(key) || used.has(key); i++) key = `${start}_${i}`
  return key
}

/** The scene's keywords, as written, without blanks or repeats. */
export function sceneKeywords(n: Pick<BinderNode, 'meta'>): string[] {
  const raw = n.meta.keywords
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []
  const out: string[] = []
  for (const k of list) {
    const s = typeof k === 'string' || typeof k === 'number' ? String(k).trim() : ''
    if (s && !out.includes(s)) out.push(s)
  }
  return out
}

/** The colour of a keyword: its own, or slate for one the project does not list yet. */
export function keywordColor(defs: KeywordDef[], name: string): LabelColor {
  return defs.find((d) => d.name === name)?.color ?? 'slate'
}

const isoDay = (d: Date) => (Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10))

/**
 * A field's value in a scene, read leniently: `"7"` is a number, `yes` is checked, a list value
 * not among the choices still shows. `null` when the scene has none, or one that cannot be read.
 */
export function fieldValue(
  n: Pick<BinderNode, 'meta'>,
  def: SceneFieldDef,
): SceneFieldValue | null {
  return readValue(def, n.meta[def.key])
}

export function readValue(def: Pick<SceneFieldDef, 'type'>, raw: unknown): SceneFieldValue | null {
  if (raw === undefined || raw === null || raw === '') return null
  switch (def.type) {
    case 'checkbox':
      if (typeof raw === 'boolean') return raw
      if (typeof raw === 'string') {
        const s = raw.trim().toLowerCase()
        if (['yes', 'true', 'oui', 'vrai', 'x', '1'].includes(s)) return true
        if (['no', 'false', 'non', 'faux', '0'].includes(s)) return false
      }
      return typeof raw === 'number' ? raw !== 0 : null
    case 'number': {
      const x = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'))
      return Number.isFinite(x) ? x : null
    }
    case 'rating': {
      const x = typeof raw === 'number' ? raw : Number(String(raw).trim())
      return Number.isFinite(x) ? Math.min(RATING_MAX, Math.max(1, Math.round(x))) : null
    }
    case 'entry':
      return Array.isArray(raw) ? (linkTarget(raw[0]) ?? null) : linkTarget(raw)
    case 'entries': {
      const all = Array.isArray(raw)
        ? raw
        : typeof raw === 'string'
          ? raw.split(/,(?![^[]*\]\])/)
          : []
      const names = [...new Set(all.map(linkTarget).filter((x): x is string => !!x))]
      return names.length ? names : null
    }
    case 'tags': {
      const all = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [raw]
      const names = [
        ...new Set(
          all
            .map((x) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim() : ''))
            .filter(Boolean),
        ),
      ]
      return names.length ? names : null
    }
    case 'shift': {
      const v = parseShift(raw)
      return v ? shiftText(v) : null
    }
    case 'date':
      if (raw instanceof Date) return isoDay(raw)
      if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.trim()))
        return raw.trim().slice(0, 10)
      return null
    default:
      if (typeof raw === 'object') return null
      return String(raw).trim() || null
  }
}

/**
 * What a field's value is written as, or `undefined` to remove the key: the form's text for a
 * text, list or date field, a number for number and rating, `true` or nothing for a checkbox.
 */
export function fieldMeta(def: SceneFieldDef, value: unknown): SceneFieldValue | undefined {
  const v = readValue(def, value)
  if (v === null) return undefined
  if (def.type === 'checkbox') return v === true ? true : undefined
  if (def.type === 'entry') return asLink(String(v))
  if (def.type === 'entries') return (v as string[]).map(asLink)
  return v
}

/** The custom fields of a scene that have a value, in the project's order. */
export function sceneFields(
  n: Pick<BinderNode, 'meta'>,
  defs: SceneFieldDef[],
): { def: SceneFieldDef; value: SceneFieldValue }[] {
  return defs.flatMap((def) => {
    const value = fieldValue(n, def)
    return value === null || value === false ? [] : [{ def, value }]
  })
}

/** A value as plain text, for Shiro and the CLI. The interface formats its own. */
export function fieldText(def: SceneFieldDef, value: SceneFieldValue): string {
  if (def.type === 'checkbox') return value ? 'yes' : 'no'
  if (def.type === 'rating') return `${value}/${RATING_MAX}`
  if (Array.isArray(value)) return value.join(', ')
  return String(value)
}

// ---------------------------------------------------------------- filters

/**
 * How a smart filter matches one field. `any`: a list's choices (or `yes` / `no` for a checkbox,
 * `up`, `down` or `flat` for a value shift);
 * `min` and `max`: bounds for a number, rating or date (`YYYY-MM-DD`), both included; `text`: words
 * a text field contains.
 */
export interface FieldMatch {
  any?: string[]
  min?: number | string
  max?: number | string
  text?: string
}

export function isEmptyMatch(m: FieldMatch | undefined): boolean {
  return (
    !m ||
    (!m.any?.length &&
      (m.min === undefined || m.min === '') &&
      (m.max === undefined || m.max === '') &&
      !m.text?.trim())
  )
}

/** Whether a scene's value passes a field's filter. A field the project no longer has passes. */
export function matchesField(
  n: Pick<BinderNode, 'meta'>,
  def: SceneFieldDef,
  m: FieldMatch,
): boolean {
  if (isEmptyMatch(m)) return true
  const v = fieldValue(n, def)
  if (def.type === 'checkbox') {
    if (!m.any?.length) return true
    return m.any.includes(v === true ? 'yes' : 'no')
  }
  if (def.type === 'shift') {
    const sh = parseShift(v)
    if (m.any?.length && (!sh || !m.any.includes(turnOf(sh)))) return false
    if (m.text?.trim() && !(sh && fold(sh.value).includes(fold(m.text.trim())))) return false
    return true
  }
  const vals = v === null ? [] : Array.isArray(v) ? v : [String(v)]
  if (m.any?.length && !vals.some((x) => m.any!.includes(x))) return false
  if (m.text?.trim() && !vals.some((x) => fold(x).includes(fold(m.text!.trim())))) return false
  const has = (b: number | string | undefined) => b !== undefined && b !== ''
  if (has(m.min) || has(m.max)) {
    if (v === null) return false
    if (def.type === 'date') {
      const s = String(v)
      if (has(m.min) && s < String(m.min)) return false
      if (has(m.max) && s > String(m.max)) return false
    } else {
      const x = Number(v)
      if (has(m.min) && x < Number(m.min)) return false
      if (has(m.max) && x > Number(m.max)) return false
    }
  }
  return true
}

/** The filter's field matches, against the project's fields (unknown keys match everything). */
export function matchesFields(
  n: Pick<BinderNode, 'meta'>,
  fields: SceneFilter['fields'],
  defs: SceneFieldDef[],
): boolean {
  if (!fields) return true
  return Object.entries(fields).every(([key, m]) => {
    const def = defs.find((d) => d.key === key)
    return !def || matchesField(n, def, m)
  })
}

// ---------------------------------------------------------------- editing

async function rewriteCollections(v: Vault, fix: (c: Collection) => Collection | null) {
  const list = await v.readCollections()
  let touched = false
  const next = list.map((c) => {
    if (c.kind !== 'smart') return c
    const out = fix(c)
    if (!out) return c
    touched = true
    return out
  })
  if (touched) await v.saveCollections(next)
}

/** A list with renamed values followed and deleted ones dropped, without repeats. */
function moveIn(list: string[], moved: ValueMoves): string[] {
  return [
    ...new Set(list.flatMap((x) => (x in moved ? (moved[x] === null ? [] : [moved[x]!]) : [x]))),
  ]
}

/**
 * Saves the project's keywords (added, recoloured, reordered). Scenes with a keyword in `moved`
 * follow it: renamed, merged into another keyword, or left without it. Returns how many scenes
 * changed. A project can have no keywords at all.
 */
export async function saveKeywords(v: Vault, next: KeywordDef[], moved: ValueMoves = {}) {
  const from = Object.keys(moved).filter((k) => moved[k] !== k)
  let changed = 0
  if (from.length) {
    for (const n of v.documents()) {
      const has = sceneKeywords(n)
      if (!has.some((k) => from.includes(k))) continue
      const out = moveIn(has, moved)
      await v.updateMeta(n.id, { keywords: out.length ? out : undefined })
      changed++
    }
    await rewriteCollections(v, (c) => {
      if (c.kind !== 'smart' || !c.filter.keyword?.some((x) => from.includes(x))) return null
      const out = moveIn(c.filter.keyword, moved)
      return { ...c, filter: { ...c.filter, keyword: out.length ? out : undefined } }
    })
  }
  await v.saveProject({ keywords: next })
  return changed
}

/** How many documents carry each keyword. */
export function keywordUse(v: Vault): Map<string, number> {
  const out = new Map<string, number>()
  for (const n of v.documents()) for (const k of sceneKeywords(n)) out.set(k, (out.get(k) ?? 0) + 1)
  return out
}

/**
 * Adds keywords a writer typed on a scene to the project's list, each with the next colour, so
 * they show in the menus. Returns the list as saved.
 */
export async function addKeywords(v: Vault, names: string[]): Promise<KeywordDef[]> {
  const defs = keywordsFor(v.project)
  const fresh: string[] = []
  for (const raw of names) {
    const x = raw.trim()
    const same = (y: string) => y.toLowerCase() === x.toLowerCase()
    if (x && !defs.some((d) => same(d.name)) && !fresh.some(same)) fresh.push(x)
  }
  if (!fresh.length) return defs
  const next = [
    ...defs,
    ...fresh.map((name, i) => ({
      name,
      color: LABEL_COLORS[(defs.length + i) % LABEL_COLORS.length]!,
    })),
  ]
  await v.saveProject({ keywords: next })
  return next
}

/** How many documents have a value for a field. */
export function fieldUse(v: Vault, key: string): number {
  return v.documents().filter((n) => {
    const raw = n.meta[key]
    return raw !== undefined && raw !== null && raw !== ''
  }).length
}

/** How many documents have each value of a list or tags field. */
export function optionUse(v: Vault, key: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const n of v.documents()) {
    const raw = n.meta[key]
    const vals = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' && raw ? [raw] : []
    for (const x of new Set(vals)) if (x) out.set(x, (out.get(x) ?? 0) + 1)
  }
  return out
}

/** A value read as one type, written as another: `undefined` when it cannot be. */
export function convertValue(
  from: Pick<SceneFieldDef, 'type'>,
  to: SceneFieldDef,
  raw: unknown,
): SceneFieldValue | undefined {
  const v = readValue(from, raw)
  if (v === null || (from.type === 'checkbox' && v === false && to.type !== 'checkbox'))
    return undefined
  if (from.type === to.type) return fieldMeta(to, raw)
  const texts =
    from.type === 'checkbox' ? [v ? 'yes' : 'no'] : Array.isArray(v) ? v.map(String) : [String(v)]
  switch (to.type) {
    case 'text':
    case 'story-time':
      return fieldMeta(to, texts.join(', '))
    case 'list':
      return fieldMeta(to, texts[0])
    case 'tags':
    case 'entries':
      return fieldMeta(to, texts)
    case 'entry':
      return fieldMeta(to, texts[0])
    default:
      return texts.length === 1 ? fieldMeta(to, texts[0]) : undefined
  }
}

/**
 * What changing a field's type would do: how many documents have a value, how many of those
 * would lose it, and (to a list or tags) the choices their values make.
 */
export function retypePlan(v: Vault, def: SceneFieldDef, to: SceneFieldType) {
  const target: SceneFieldDef = { ...def, type: to, options: undefined }
  const options: string[] = [...(hasOptions(to) && hasOptions(def.type) ? (def.options ?? []) : [])]
  let count = 0
  let lost = 0
  for (const n of v.documents()) {
    const raw = n.meta[def.key]
    if (raw === undefined || raw === null || raw === '') continue
    if (readValue(def, raw) === null) continue
    count++
    const out = convertValue(def, target, raw)
    if (out === undefined) {
      lost++
      continue
    }
    if (hasOptions(to))
      for (const x of Array.isArray(out) ? out : [out])
        if (!options.includes(String(x))) options.push(String(x))
  }
  return { count, lost, options }
}

/** What a new file starts with, of the project's own properties on it. */
export function fieldDefaults(
  v: { project: ProjectFile; series?: { fields?: unknown } | null },
  on: PropertyTarget = 'scene',
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of fieldsOf(v, on)) {
    if (f.default === undefined) continue
    const m = fieldMeta(f, f.default)
    if (m !== undefined) out[f.key] = m
  }
  return out
}

export interface FieldChanges {
  /** Fields deleted: their values leave every scene, and their filters every collection. */
  removed?: string[]
  /** A list field's choices renamed (`old: new`) or deleted (`old: null`), per field key. */
  options?: Record<string, ValueMoves>
  /** Fields whose type changed, by key, with their definition before: values are converted. */
  retyped?: Record<string, SceneFieldDef>
}

const SERIES_JSON = '.shiro/series.json'

/**
 * The series' field list once this book saved `next`. Fields this book does not see stay as they
 * were, where they were: those narrowed to other books, and those this book's own field of the
 * same key takes the place of. The rest follow `next`'s series fields, in its order.
 */
export function seriesFieldsAfter(
  old: SceneFieldDef[],
  next: SceneFieldDef[],
  book: string,
): SceneFieldDef[] {
  const own = new Set(next.filter((f) => f.scope !== 'series').map((f) => f.key))
  const hidden = (f: SceneFieldDef) =>
    (f.books?.length && !f.books.includes(book)) || own.has(f.key)
  const shared = next.filter((f) => f.scope === 'series')
  const out: SceneFieldDef[] = []
  let i = 0
  for (const f of old) {
    if (hidden(f)) out.push(f)
    else if (i < shared.length) out.push(shared[i++]!)
  }
  out.push(...shared.slice(i))
  return out
}

/**
 * Saves the project's custom fields in order. Deleted fields leave the scenes' front matter, and
 * scenes follow renamed or deleted list choices. Returns how many scenes changed.
 */

export async function saveFields(
  v: Vault,
  next: SceneFieldDef[],
  changes: FieldChanges = {},
  opts: { series?: { fs: VaultFs } } = {},
) {
  // A list of scene properties leaves those that show on other files alone: they stay, after it.
  const gone = new Set([...(changes.removed ?? []), ...next.map((f) => f.key)])
  next = [...next, ...fieldsOf(v, 'all').filter((f) => !gone.has(f.key) && !fieldOn(f, 'scene'))]
  const keys = new Set<string>()
  for (const f of next) {
    if (!f.key || RESERVED_KEYS.has(f.key) || keys.has(f.key))
      throw new Error(`A field cannot use the key "${f.key}"`)
    if (!SCENE_FIELD_TYPES.includes(f.type)) throw new Error(`No field type "${f.type}"`)
    keys.add(f.key)
  }
  const removed = (changes.removed ?? []).filter((k) => !keys.has(k))
  const options = Object.entries(changes.options ?? {})
    .map(([key, moved]) => [key, moved, Object.keys(moved).filter((k) => moved[k] !== k)] as const)
    .filter(([key, , from]) => from.length && keys.has(key))
  const retyped = Object.entries(changes.retyped ?? {})
    .map(([key, was]) => [was, next.find((f) => f.key === key)] as const)
    .filter((x): x is readonly [SceneFieldDef, SceneFieldDef] => !!x[1] && x[1].type !== x[0].type)
  let changed = 0
  if (removed.length || options.length || retyped.length) {
    for (const n of v.documents()) {
      const patch: Record<string, unknown> = {}
      for (const k of removed) if (n.meta[k] !== undefined) patch[k] = undefined
      for (const [was, now] of retyped) {
        const cur = n.meta[now.key]
        if (cur === undefined) continue
        const out = convertValue(was, now, cur)
        if (JSON.stringify(out) !== JSON.stringify(cur)) patch[now.key] = out
      }
      for (const [key, moved, from] of options) {
        const cur = patch[key] !== undefined ? patch[key] : n.meta[key]
        if (typeof cur === 'string' && from.includes(cur)) patch[key] = moved[cur] ?? undefined
        else if (Array.isArray(cur) && cur.some((x) => from.includes(String(x)))) {
          const out = moveIn(cur.map(String), moved)
          patch[key] = out.length ? out : undefined
        }
      }
      if (!Object.keys(patch).length) continue
      await v.updateMeta(n.id, patch)
      changed++
    }
    await rewriteCollections(v, (c) => {
      if (c.kind !== 'smart' || !c.filter.fields) return null
      const fields = { ...c.filter.fields }
      let touched = false
      for (const k of removed)
        if (k in fields) {
          delete fields[k]
          touched = true
        }
      for (const [key, moved, from] of options) {
        const m = fields[key]
        if (!m?.any?.some((x) => from.includes(x))) continue
        const any = moveIn(m.any, moved)
        fields[key] = { ...m, any: any.length ? any : undefined }
        touched = true
      }
      if (!touched) return null
      return {
        ...c,
        filter: { ...c.filter, fields: Object.keys(fields).length ? fields : undefined },
      }
    })
  }
  // In a series, its fields go to series.json and the book's own to project.json (4.3).
  if (opts.series) {
    const file = JSON.parse(await opts.series.fs.read(SERIES_JSON)) as Record<string, unknown>
    file.fields = seriesFieldsAfter(readFields(file.fields, 'series'), next, v.project.id).map(
      fieldData,
    )
    await opts.series.fs.write(SERIES_JSON, `${JSON.stringify(file, null, 2)}\n`)
    if (v.series) v.series = { ...v.series, fields: file.fields }
    await v.saveProject({ fields: next.filter((f) => f.scope !== 'series').map(fieldData) })
    return changed
  }
  await v.saveProject({ fields: next.map(fieldData) })
  return changed
}
