/**
 * Facts that change from book to book. A field holds either one value, or a map from book number
 * to the value that holds from that book on:
 *
 *     age: { 1: 27, 2: 29 }
 *     role: { 2: Keeper of the north light }
 *
 * The World shows a fact as of one book and hides what later books say, for the writer and for
 * Shiro (spec section 9, "State over time").
 */
export interface FactAt {
  /** The value as of the book, or null when nothing is known yet at that book. */
  value: unknown
  /** The book this value starts at, when the fact changes over the series. */
  since?: number
  /** The value just before, so the interface can say "27 in book 1". */
  before?: { book: number; value: unknown }
  /** True when a later book changes this fact (hidden while writing this book). */
  changesLater: boolean
}

/** True for a per-book map: an object whose keys are all book numbers. */
export function isPerBook(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v) || v instanceof Date) return false
  const keys = Object.keys(v)
  return keys.length > 0 && keys.every((k) => /^\d+$/.test(k))
}

/** A list of steps (docs/analysis 7.2): maps that each hold a `value`. */
const isStepList = (v: unknown): v is { value: unknown; from?: unknown; until?: unknown }[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((x) => !!x && typeof x === 'object' && !Array.isArray(x) && 'value' in x)

/**
 * A fact as of a book. A progression (steps from scenes) needs the story's index to be placed;
 * `factAtPosition` in `story/facts.ts` does that. Without it, a progression reads as the steps
 * that hold from the start, so a value from a later scene never shows early.
 */
export function factAt(v: unknown, book: number | null): FactAt {
  if (isStepList(v)) {
    const first = v.filter((s) => !s.from)
    const cur = first[first.length - 1]
    return { value: cur ? cur.value : null, changesLater: v.some((s) => !!s.from) }
  }
  if (!isPerBook(v)) return { value: v ?? null, changesLater: false }
  const steps = Object.entries(v)
    .map(([k, value]) => ({ book: Number(k), value }))
    .sort((a, b) => a.book - b.book)
  // Without a book (a standalone), the latest value stands.
  const at = book ?? steps[steps.length - 1]!.book
  let i = -1
  for (let j = 0; j < steps.length; j++) if (steps[j]!.book <= at) i = j
  const changesLater = steps.some((s) => s.book > at)
  if (i < 0) return { value: null, changesLater }
  const cur = steps[i]!
  const prev = i > 0 ? steps[i - 1] : undefined
  return {
    value: cur.value,
    since: steps.length > 1 && cur.book > steps[0]!.book ? cur.book : undefined,
    before: prev ? { book: prev.book, value: prev.value } : undefined,
    changesLater,
  }
}

/**
 * Sets a fact as of a book. Without a book, or when the field never changed, it is a plain value;
 * in a series, writing a different value at a later book turns it into a per-book map.
 */
export function setFactAt(old: unknown, value: unknown, book: number | null): unknown {
  // A progression is changed step by step (story/facts.ts, addStep), never replaced here.
  if (isStepList(old)) {
    const steps = old.map((s) => ({ ...s }))
    const i = steps.findIndex((s) => !s.from)
    if (i >= 0) steps[i] = { ...steps[i]!, value }
    else steps.unshift({ value })
    return steps
  }
  if (book === null) return value
  if (isPerBook(old)) {
    const next = { ...old, [String(book)]: value }
    return next
  }
  if (
    old === undefined ||
    old === null ||
    old === '' ||
    JSON.stringify(old) === JSON.stringify(value)
  )
    return value
  // The old value held before; it now holds up to this book.
  const first = book > 1 ? 1 : book
  return first === book ? value : { [String(first)]: old, [String(book)]: value }
}

/** A value for display: lists joined, dates as ISO days, wikilinks without brackets. */
export function factText(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (Array.isArray(v)) return v.map(factText).filter(Boolean).join(', ')
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') return ''
  return String(v).replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, '$1')
}
