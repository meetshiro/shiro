import type { Calendar } from '../calendar'
import { storyTimes, type StoryTime } from '../timeline'
import { parsePosition, resolvePosition, type Position, type StoryIndex } from './position'

/**
 * Orders (docs/analysis section 4.2): the ways scenes, facts and events can be put in sequence.
 * What the reader has seen follows the page (`reading`); what a character knows follows the
 * story's clock (`story`). Orders are worked out when they are used, from the scenes' fields at
 * that moment, so a story time that arrives later reorders checks and views without re-reading.
 *
 * `chronology` and `release` order the books as `series.json` says (books it does not name keep
 * their reading place after the ones it does), then story order or binder order inside each.
 * `field:<key>` sorts by a scene field, numbers before text, then reading order.
 */
export type OrderKind = 'reading' | 'story' | 'chronology' | 'release' | `field:${string}`

export const isOrderKind = (v: unknown): v is OrderKind =>
  v === 'reading' ||
  v === 'story' ||
  v === 'chronology' ||
  v === 'release' ||
  (typeof v === 'string' && /^field:[\w-]{1,64}$/.test(v))

export interface Order {
  kind: OrderKind
  /** Every scene of the index, in this order. */
  scenes: string[]
  /** A number that sorts positions in this order; null for a position the index does not hold. */
  rank(p: Position | string): number | null
  /** Negative when `a` comes first, 0 when they are the same point, null when one is unknown. */
  compare(a: Position | string, b: Position | string): number | null
}

/** The order in which scenes of one book happen, by story time (section 4.2, Ties). */
function storyOrder(
  scenes: { id: string; storyTime?: string }[],
  calendar?: Calendar | null,
): string[] {
  const times = storyTimes(
    scenes.map((s) => s.storyTime),
    calendar,
  )
  // A book that mixes calendar dates and story days is ordered by the kind most scenes use; the
  // others keep their reading place, as scenes without a time do.
  const count = (k: StoryTime['kind']) => times.filter((t) => t?.kind === k).length
  const kind: StoryTime['kind'] = (['calendar', 'date', 'day'] as const).reduce((a, b) =>
    count(b) > count(a) ? b : a,
  )
  // Each timed scene starts a group; the untimed scenes after it in reading order join it, so a
  // scene without a time keeps its place relative to its neighbours that have one.
  const groups: { time: number; head: number; ids: string[] }[] = []
  scenes.forEach((s, i) => {
    const t = times[i]
    if (t && t.kind === kind) groups.push({ time: t.start, head: i, ids: [s.id] })
    else if (groups.length) groups[groups.length - 1]!.ids.push(s.id)
    else groups.push({ time: -Infinity, head: -1, ids: [s.id] })
  })
  // Scenes at the same story time keep their reading order (head), a stable sort.
  return groups.sort((a, b) => a.time - b.time || a.head - b.head).flatMap((g) => g.ids)
}

/** Builds an order over the index. Build it once per change to the book and keep it. */
/** Books in the order a list of ids gives; the others keep their reading place after them. */
function booksIn(index: StoryIndex, ids: string[] | undefined) {
  if (!ids?.length) return index.books
  const at = (id: string) => {
    const i = ids.indexOf(id)
    return i < 0 ? Infinity : i
  }
  return index.books
    .map((b, i) => ({ b, i }))
    .sort((x, y) => at(x.b.id) - at(y.b.id) || x.i - y.i)
    .map((x) => x.b)
}

/** A field's value as a sort key: numbers first, by value, then text, then scenes without it. */
function fieldKey(v: unknown): [number, number | string] {
  if (typeof v === 'number' && Number.isFinite(v)) return [0, v]
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v)
    return Number.isFinite(n) ? [0, n] : [1, v.trim().toLowerCase()]
  }
  if (typeof v === 'boolean') return [0, v ? 1 : 0]
  return [2, 0]
}

export function buildOrder(index: StoryIndex, kind: OrderKind = 'reading'): Order {
  const scenes: string[] = []
  /** Rank of each book's start: just before its first scene in this order. */
  const bookStart = new Map<string, number>()
  if (kind.startsWith('field:')) {
    const key = kind.slice(6)
    const all = index.books.flatMap((b) => b.scenes)
    const sorted = all
      .map((s, i) => ({ s, i, k: fieldKey(s.fields?.[key]) }))
      .sort((a, b) => {
        if (a.k[0] !== b.k[0]) return a.k[0] - b.k[0]
        const x = a.k[1]
        const y = b.k[1]
        const c =
          typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x).localeCompare(String(y))
        return c || a.i - b.i
      })
    scenes.push(...sorted.map((x) => x.s.id))
    // A book starts just before the first of its scenes in this order.
    for (const book of index.books) {
      const first = scenes.findIndex((id) => book.scenes.some((s) => s.id === id))
      bookStart.set(book.id, first < 0 ? scenes.length * 2 : first * 2)
    }
  } else {
    const books =
      kind === 'chronology'
        ? booksIn(index, index.chronology)
        : kind === 'release'
          ? booksIn(index, index.release)
          : index.books
    for (const book of books) {
      bookStart.set(book.id, scenes.length * 2)
      scenes.push(
        ...(kind === 'story' || kind === 'chronology'
          ? storyOrder(book.scenes, index.calendar)
          : book.scenes.map((s) => s.id)),
      )
    }
  }
  const rankOf = new Map(scenes.map((id, i) => [id, i * 2 + 1]))
  const rank = (p: Position | string): number | null => {
    const pos = typeof p === 'string' ? parsePosition(p) : p
    if (!pos) return null
    const r = resolvePosition(index, pos)
    if (!r) return null
    return r.kind === 'book' ? (bookStart.get(r.book) ?? null) : (rankOf.get(r.scene) ?? null)
  }
  return {
    kind,
    scenes,
    rank,
    compare(a, b) {
      const x = rank(a)
      const y = rank(b)
      return x === null || y === null ? null : x - y
    },
  }
}

/** Orders kept per index: an index is rebuilt on each change to the book, and its orders with it. */
const cache = new WeakMap<StoryIndex, Map<OrderKind, Order>>()

/** The order of an index, built the first time it is asked for. */
export function orderOf(index: StoryIndex, kind: OrderKind = 'reading'): Order {
  let m = cache.get(index)
  if (!m) cache.set(index, (m = new Map()))
  let o = m.get(kind)
  if (!o) m.set(kind, (o = buildOrder(index, kind)))
  return o
}

/** `comparePositions(a, b, order)` of the spec: null when either is not in the index. */
export function comparePositions(
  a: Position | string,
  b: Position | string,
  order: Order,
): number | null {
  return order.compare(a, b)
}

/** Whether `p` is at or before `at` in the order: what "as of" means (section 4.2). */
export function atOrBefore(p: Position | string, at: Position | string, order: Order): boolean {
  const c = order.compare(p, at)
  return c !== null && c <= 0
}
