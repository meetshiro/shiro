import { isPerBook } from '../world/facts'
import { orderOf, isOrderKind, type Order, type OrderKind } from './order'
import { parsePosition, positionOf, type StoryIndex } from './position'

/**
 * Facts (docs/analysis section 7): every field an entry has is a fact, and a fact type says more
 * about one: what it holds, whether it changes and from where, whether it is a set. An entry
 * field holds one of three shapes: one value, a map from book number to the value from that book
 * on (as before), or a list of steps, each from a scene or a book on (a progression).
 */

export type FactChanges = 'never' | 'book' | 'scene'

export interface FactValue {
  /** A scene field type, or `long` for a paragraph of text. */
  type: string
  options?: string[]
  min?: number
  max?: number
  /** For `entry` and `entries`: the kinds it takes. */
  kinds?: string[]
}

export interface FactType {
  id: string
  name: string
  nameFr?: string
  nameDe?: string
  nameEs?: string
  nameHi?: string
  nameJa?: string
  /** Entry kinds it applies to; empty for every kind. */
  kinds: string[]
  value: FactValue
  changes: FactChanges
  many: boolean
  held: boolean
  keep: 'entry' | 'scene'
  order: OrderKind
  /** A query (its JSON form) that computes the fact instead of storing it (7.5). */
  derived?: unknown
  /** Where it was declared, for the error when two files declare one id. */
  from?: string
}

const VALUE_TYPES = [
  'text',
  'long',
  'number',
  'checkbox',
  'list',
  'date',
  'story-time',
  'rating',
  'entry',
  'entries',
]

const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String).filter(Boolean) : typeof v === 'string' && v ? [v] : []

/** Reads a fact type as a tracker declares it. Null when it has no usable id. */
export function parseFactType(x: unknown, from?: string): FactType | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const id = typeof o.id === 'string' ? o.id.trim() : ''
  if (!/^[\w.-]{1,64}$/.test(id)) return null
  const v = o.value && typeof o.value === 'object' ? (o.value as Record<string, unknown>) : {}
  const type = typeof v.type === 'string' && VALUE_TYPES.includes(v.type) ? v.type : 'text'
  const kinds = o.kinds === '*' ? [] : strs(o.kinds).filter((k) => k !== '*')
  const changes: FactChanges =
    o.changes === 'never' || o.changes === 'book' || o.changes === 'scene' ? o.changes : 'scene'
  return {
    id,
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : id,
    ...(typeof o.name_fr === 'string' && o.name_fr.trim() ? { nameFr: o.name_fr.trim() } : {}),
    ...(typeof o.name_de === 'string' && o.name_de.trim() ? { nameDe: o.name_de.trim() } : {}),
    ...(typeof o.name_es === 'string' && o.name_es.trim() ? { nameEs: o.name_es.trim() } : {}),
    ...(typeof o.name_hi === 'string' && o.name_hi.trim() ? { nameHi: o.name_hi.trim() } : {}),
    ...(typeof o.name_ja === 'string' && o.name_ja.trim() ? { nameJa: o.name_ja.trim() } : {}),
    kinds,
    value: {
      type,
      ...(type === 'list' ? { options: strs(v.options) } : {}),
      ...(typeof v.min === 'number' ? { min: v.min } : {}),
      ...(typeof v.max === 'number' ? { max: v.max } : {}),
      ...((type === 'entry' || type === 'entries') && strs(v.kinds).length
        ? { kinds: strs(v.kinds) }
        : {}),
    },
    changes,
    many: o.many === true,
    held: o.held === true,
    keep: o.keep === 'scene' ? 'scene' : 'entry',
    order: isOrderKind(o.order) ? o.order : 'story',
    ...(o.derived !== undefined ? { derived: o.derived } : {}),
    ...(from ? { from } : {}),
  }
}

const builtin = (o: Partial<FactType> & Pick<FactType, 'id' | 'value'>): FactType => ({
  name: o.id,
  kinds: [],
  changes: 'scene',
  many: false,
  held: false,
  keep: 'entry',
  order: 'story',
  ...o,
})

/**
 * The fields Shiro recognises when an entry has them (7.1): `age` is a number, `born` and `died`
 * are story times that never change, `life` knows the values that mean dead, and a place's
 * `parent` is a place.
 */
export const BUILTIN_FACT_TYPES: readonly FactType[] = [
  builtin({
    id: 'age',
    name: 'Age',
    nameFr: 'Âge',
    nameDe: 'Alter',
    nameEs: 'Edad',
    nameHi: 'आयु',
    nameJa: '年齢',
    value: { type: 'number' },
  }),
  builtin({
    id: 'born',
    name: 'Born',
    nameFr: 'Naissance',
    nameDe: 'Geburt',
    nameEs: 'Nacimiento',
    nameHi: 'जन्म',
    nameJa: '生年',
    value: { type: 'story-time' },
    changes: 'never',
  }),
  builtin({
    id: 'died',
    name: 'Died',
    nameFr: 'Mort',
    nameDe: 'Tod',
    nameEs: 'Muerte',
    nameHi: 'मृत्यु',
    nameJa: '没年',
    value: { type: 'story-time' },
    changes: 'never',
  }),
  builtin({
    id: 'life',
    name: 'Life',
    nameFr: 'Vie',
    nameDe: 'Leben',
    nameEs: 'Vida',
    nameHi: 'जीवन',
    nameJa: '生死',
    value: { type: 'text' },
  }),
  builtin({
    id: 'parent',
    name: 'Inside',
    nameFr: 'Dans',
    nameDe: 'In',
    nameEs: 'Dentro de',
    nameHi: 'अंदर',
    nameJa: '所在',
    kinds: ['place'],
    value: { type: 'entry', kinds: ['place'] },
    changes: 'never',
  }),
  // Who knows what (8.2), declared by Shiro's Knowledge tracker; a copy of it may redeclare them.
  builtin({
    id: 'knows',
    name: 'Knows',
    nameFr: 'Sait',
    nameDe: 'Weiß',
    nameEs: 'Sabe',
    nameHi: 'जानकारी',
    nameJa: '知っていること',
    kinds: ['character'],
    value: { type: 'text' },
    many: true,
    held: true,
    keep: 'scene',
  }),
  builtin({
    id: 'uses',
    name: 'Uses',
    nameFr: 'Se sert de',
    nameDe: 'Nutzt',
    nameEs: 'Usa',
    nameHi: 'उपयोग',
    nameJa: '使うもの',
    kinds: ['character'],
    value: { type: 'text' },
    many: true,
    held: true,
    keep: 'scene',
  }),
]

/** A fact type's name in the interface's language: "Age", "Âge", "Alter", "Edad". */
export const factTypeName = (ft: FactType, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  ({ en: null, fr: ft.nameFr, de: ft.nameDe, es: ft.nameEs, hi: ft.nameHi, ja: ft.nameJa })[lang] ||
  ft.name

/**
 * The fact types of a World: Shiro's, then the declared ones. Two declarations of one id are an
 * error shown on both files, and neither applies until one goes (7.1).
 */
export function factTypes(declared: FactType[]): {
  types: FactType[]
  clashes: { id: string; files: string[] }[]
} {
  const byId = new Map<string, FactType[]>()
  for (const t of declared) byId.set(t.id, [...(byId.get(t.id) ?? []), t])
  const clashes: { id: string; files: string[] }[] = []
  const own: FactType[] = []
  for (const [id, list] of byId) {
    if (list.length > 1) clashes.push({ id, files: list.map((t) => t.from ?? '?') })
    else own.push(list[0]!)
  }
  const ids = new Set(own.map((t) => t.id))
  const clashed = new Set(clashes.map((c) => c.id))
  return {
    types: [...BUILTIN_FACT_TYPES.filter((t) => !ids.has(t.id) && !clashed.has(t.id)), ...own],
    clashes,
  }
}

/** A field without a declaration is a text fact that may change from any scene (7.1). */
export function factTypeOf(types: readonly FactType[], key: string, kind?: string): FactType {
  const t = types.find((x) => x.id === key && (!kind || !x.kinds.length || x.kinds.includes(kind)))
  return t ?? builtin({ id: key, value: { type: 'text' } })
}

// ---------------------------------------------------------------- progressions

/** One step of a progression (7.2). */
export interface FactStep {
  value: unknown
  /** A position: a scene id, `book:<id>`, or a scene's title as a wikilink. Absent: from the start. */
  from?: string
  until?: string
  /** The writer's. */
  note?: string
  /** The quote a kept fact came from; never sent to a model (section 15). */
  source?: string
}

const isStep = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x) && 'value' in (x as object)

/**
 * True for a progression: a list whose items are all maps with a `value`, and either the fact
 * may change over time or an item has `from` or `until`. Any other list is a plain value
 * (`members: ['[[Mara]]', '[[Oren]]']`), even a list of maps.
 */
export function isProgression(v: unknown, type?: Pick<FactType, 'changes'>): v is FactStep[] {
  if (!Array.isArray(v) || !v.length || !v.every(isStep)) return false
  if (!type || type.changes !== 'never') return true
  return v.some((s) => 'from' in (s as object) || 'until' in (s as object))
}

const posText = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined

/** The steps of a progression, as written. */
export function readSteps(v: FactStep[]): FactStep[] {
  return v.map((s) => {
    const from = posText(s.from)
    const until = posText(s.until)
    return {
      value: s.value,
      ...(from ? { from } : {}),
      ...(until ? { until } : {}),
      ...(typeof s.note === 'string' && s.note ? { note: s.note } : {}),
      ...(typeof s.source === 'string' && s.source ? { source: s.source } : {}),
    }
  })
}

/** Where facts are placed: the index of the series' books (or the book), and an order of it. */
export interface FactPlace {
  index: StoryIndex
  order?: OrderKind | Order
}

const orderIn = (p: FactPlace, kind?: OrderKind): Order =>
  typeof p.order === 'object' ? p.order : orderOf(p.index, kind ?? p.order ?? 'story')

/**
 * Any of the three shapes as steps: one value is a step from the start; a per-book map is a step
 * from each book, named by its id in the index (a book whose folder is not on this device has no
 * place, and keeps its number in `book`).
 */
export function stepsOf(
  v: unknown,
  place: FactPlace | null,
  type?: FactType,
): (FactStep & { book?: number })[] {
  if (v === undefined || v === null) return []
  if (isProgression(v, type)) return readSteps(v)
  if (isPerBook(v)) {
    return Object.entries(v)
      .map(([k, value]) => ({ book: Number(k), value }))
      .sort((a, b) => a.book - b.book)
      .map((s, i) => {
        const id = place?.index.books[s.book - 1]?.id
        return {
          value: s.value,
          book: s.book,
          ...(id && (i > 0 || s.book > 1) ? { from: `book:${id}` } : {}),
        }
      })
  }
  return [{ value: v }]
}

/** What a fact holds as of a position (7.2): today's answer, plus the steps up to it. */
export interface FactAtPosition {
  /** The value; for a set (`many`), the values that hold. Null when nothing is known yet. */
  value: unknown
  /** The step this value starts at, when there is more than one. */
  since?: FactStep & { book?: number }
  /** The value just before. */
  before?: FactStep & { book?: number }
  /** True when a later position changes it (hidden while writing at this one). */
  changesLater: boolean
  /** The steps up to the position, in order, for the timeline. */
  steps: (FactStep & { book?: number })[]
}

/**
 * `factAt(value, position, order)`: what holds at `at` (a position; null for the end of the
 * story). A step holds from its `from` (the scene itself included) until its `until` or, for a
 * single value, until the next step starts. A step whose position is unknown here (a scene of a
 * book not on this device, a title no scene carries) is left out, never guessed.
 */
export function factAtPosition(
  v: unknown,
  at: string | null,
  place: FactPlace,
  type?: FactType,
): FactAtPosition {
  const order = orderIn(place, type?.order)
  const all = stepsOf(v, place, type)
  const rank = (p: string | undefined, start: number): number | null => {
    if (!p) return start
    const pos = parsePosition(p)
    return pos ? order.rank(pos) : null
  }
  const ranked = all
    .map((s, i) => ({
      s,
      i,
      r: rank(s.from, -Infinity),
      u: s.until ? rank(s.until, Infinity) : Infinity,
    }))
    .filter(
      (x): x is { s: FactStep & { book?: number }; i: number; r: number; u: number } =>
        x.r !== null,
    )
    .map((x) => ({ ...x, u: x.u ?? Infinity }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
  // The end of the story comes after every step, but not after a step that never ends.
  const END = Number.MAX_SAFE_INTEGER
  const here = at === null ? END : (rank(at, END) ?? END)
  const upTo = ranked.filter((x) => x.r <= here)
  const changesLater = ranked.some((x) => x.r > here)
  const steps = upTo.map((x) => x.s)
  if (type?.many) {
    const holding = upTo.filter((x) => x.u > here).map((x) => x.s)
    return {
      value: holding.length ? holding.map((s) => s.value) : null,
      changesLater:
        changesLater || ranked.some((x) => x.r <= here && x.u > here && x.u !== Infinity),
      steps,
    }
  }
  const cur = upTo[upTo.length - 1]
  if (!cur || cur.u <= here) return { value: null, changesLater, steps }
  const prev = upTo[upTo.length - 2]
  return {
    value: cur.s.value,
    ...(upTo.length > 1 || cur.s.from ? { since: cur.s } : {}),
    ...(prev ? { before: prev.s } : {}),
    changesLater,
    steps,
  }
}

/** The book a position falls in, by its place in the index: for the per-book form. */
export function bookNumberOf(index: StoryIndex, at: string): number | null {
  const p = parsePosition(at)
  if (!p) return null
  if (p.kind === 'book') {
    const i = index.books.findIndex((b) => b.id === p.book)
    return i >= 0 ? i + 1 : null
  }
  if (p.kind === 'scene') {
    const placed = positionOf(index, p.scene)
    return placed ? placed.bookIndex + 1 : null
  }
  return null
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/**
 * Writes a step into a fact (7.2, 7.4): the value from `step.from` on. Shiro keeps the per-book
 * form while every change starts a book, so files from before stay as they are; it turns the
 * field into a list of steps only when a change is anchored to a scene. A step from a position
 * that already has one replaces it. Steps are written sorted by position.
 */
export function addStep(old: unknown, step: FactStep, place: FactPlace, type?: FactType): unknown {
  const from = step.from ? parsePosition(step.from) : null
  // From the start, on a plain value: the value itself.
  if (
    !step.from &&
    !isProgression(old, type) &&
    !isPerBook(old) &&
    !step.until &&
    !step.note &&
    !step.source
  )
    return step.value
  // From a book, while the field is a value or a per-book map: the per-book form.
  if (
    from?.kind === 'book' &&
    !step.until &&
    !step.note &&
    !step.source &&
    !isProgression(old, type)
  ) {
    const n = bookNumberOf(place.index, step.from!)
    if (n !== null) {
      if (isPerBook(old)) return { ...old, [String(n)]: step.value }
      if (old === undefined || old === null || old === '' || same(old, step.value))
        return n === 1 ? step.value : { [String(n)]: step.value }
      return n === 1 ? step.value : { '1': old, [String(n)]: step.value }
    }
  }
  const steps: FactStep[] = stepsOf(old, place, type).map(({ book: _b, ...s }) => s)
  const at = step.from ?? ''
  const i = steps.findIndex(
    (s) => (s.from ?? '') === at && (!type?.many || same(s.value, step.value)),
  )
  const clean: FactStep = {
    value: step.value,
    ...(step.from ? { from: step.from } : {}),
    ...(step.until ? { until: step.until } : {}),
    ...(step.note ? { note: step.note } : {}),
    ...(step.source ? { source: step.source } : {}),
  }
  if (i >= 0) steps[i] = clean
  else steps.push(clean)
  return sortSteps(steps, place, type)
}

/** Removes the step from a position (and, in a set, with that value). One left from the start is the value. */
export function removeStep(
  old: unknown,
  from: string | undefined,
  place: FactPlace,
  type?: FactType,
  value?: unknown,
): unknown {
  const steps = stepsOf(old, place, type).map(({ book: _b, ...s }) => s)
  const next = steps.filter(
    (s) => !((s.from ?? '') === (from ?? '') && (value === undefined || same(s.value, value))),
  )
  if (!next.length) return undefined
  if (next.length === 1 && !next[0]!.from && !next[0]!.until && !next[0]!.note && !next[0]!.source)
    return next[0]!.value
  return sortSteps(next, place, type)
}

/** Steps sorted by position in the fact's order; unknown positions keep their place at the end. */
export function sortSteps(steps: FactStep[], place: FactPlace, type?: FactType): FactStep[] {
  const order = orderIn(place, type?.order)
  const r = (s: FactStep) => {
    if (!s.from) return -Infinity
    const p = parsePosition(s.from)
    return (p && order.rank(p)) ?? Infinity
  }
  return steps
    .map((s, i) => ({ s, i, r: r(s) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.s)
}

/** True when writing this value needs the progression form, so the project's `schema` goes up (25). */
export const needsSchema = (v: unknown) => isProgression(v)
