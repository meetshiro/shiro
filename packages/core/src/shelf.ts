// Home's shelf: how the writer keeps their books there, apart from what is in the books. The
// books pinned to the top, and the cloth colour picked for a book whose cover has no picture. Kept with the account, so every device of the writer's shows the same
// shelf; a book only one device knows (a folder on that computer) is kept by its id all the same,
// and the others pass over it.

/** The cloth colours a cover without a picture can have: the label colours. */
export const SHELF_TONES = ['slate', 'plum', 'moss', 'indigo', 'ochre', 'vermilion'] as const
export type ShelfTone = (typeof SHELF_TONES)[number]

export interface Shelf {
  /** The books pinned to the top of Home, by project id, the one pinned last first. */
  pinned?: string[]
  /** A cloth colour the writer picked, by project id. A book left out has the one its id gives. */
  tones?: Record<string, ShelfTone>
}

/** At most this many books pinned, and as many colours picked. */
export const SHELF_MAX = 500

export const isShelfTone = (t: unknown): t is ShelfTone =>
  typeof t === 'string' && (SHELF_TONES as readonly string[]).includes(t)

/** A project id as the shelf keeps it: a short line of printable characters. */
const isId = (id: unknown): id is string =>
  typeof id === 'string' &&
  id.length > 0 &&
  id.length <= 200 &&
  ![...id].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f)

/** The cloth a book's id gives it when none was picked: the same on every device. */
export function shelfToneOf(id: string): ShelfTone {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return SHELF_TONES[h % SHELF_TONES.length]!
}

/** A shelf as stored or sent: ids unique, colours known, both at most `SHELF_MAX`. */
export function cleanShelf(raw: unknown): Shelf {
  const r =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const out: Shelf = {}
  if (Array.isArray(r.pinned)) {
    const pinned = [...new Set(r.pinned.filter(isId))].slice(0, SHELF_MAX)
    if (pinned.length) out.pinned = pinned
  }
  if (r.tones && typeof r.tones === 'object' && !Array.isArray(r.tones)) {
    const tones: Record<string, ShelfTone> = {}
    let n = 0
    for (const [id, tone] of Object.entries(r.tones)) {
      if (n >= SHELF_MAX) break
      if (!isId(id) || !isShelfTone(tone)) continue
      tones[id] = tone
      n++
    }
    if (n) out.tones = tones
  }
  return out
}

/** The shelf with a book pinned (to the top) or not. */
export function pinOnShelf(s: Shelf, id: string, on: boolean): Shelf {
  const rest = (s.pinned ?? []).filter((x) => x !== id)
  const pinned = on ? [id, ...rest].slice(0, SHELF_MAX) : rest
  const others = { ...s }
  delete others.pinned
  return pinned.length ? { ...others, pinned } : others
}

/** The shelf with a book's cloth picked, or back to the one its id gives (`null`). */
export function toneOnShelf(s: Shelf, id: string, tone: ShelfTone | null): Shelf {
  const tones = { ...s.tones }
  delete tones[id]
  if (tone) tones[id] = tone
  const others = { ...s }
  delete others.tones
  return Object.keys(tones).length ? { ...others, tones } : others
}

/**
 * Books in Home's order with the pinned ones first, the one pinned last at the top; the others
 * keep the order they came in.
 */
export function shelfOrder<T>(items: readonly T[], idOf: (x: T) => string, s: Shelf): T[] {
  const pinned = s.pinned ?? []
  if (!pinned.length) return [...items]
  const at = new Map(pinned.map((id, i) => [id, i]))
  const top = items.filter((x) => at.has(idOf(x)))
  top.sort((a, b) => at.get(idOf(a))! - at.get(idOf(b))!)
  return [...top, ...items.filter((x) => !at.has(idOf(x)))]
}
