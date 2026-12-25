import { sceneInfo } from './meta'
import type { BinderNode, Vault } from './vault/vault'
import { factAt, isPerBook } from './world/facts'
import type { World } from './world/world'

/**
 * Continuity checks that need no model (spec section 8, Continuity checks): one character in two
 * places at the same story time, a character on stage after the book their death was recorded
 * in, and an age that goes down from one book to the next. Shiro's own pass adds findings from
 * the text. A finding's id is stable, so dismissing it holds for good.
 */

export interface ContinuityPassage {
  scene: string
  title: string
  /** For findings from the text: the sentence, quoted exactly. */
  quote?: string
}

export type ContinuityFinding =
  | {
      id: string
      kind: 'place'
      who: string
      time: string
      places: [string, string]
      passages: ContinuityPassage[]
    }
  | { id: string; kind: 'death'; who: string; diedIn: number; passages: ContinuityPassage[] }
  | {
      id: string
      kind: 'age'
      who: string
      books: [number, number]
      ages: [number, number]
      passages: ContinuityPassage[]
    }
  | { id: string; kind: 'text'; message: string; passages: ContinuityPassage[] }

export const CONTINUITY_FILE = '.shiro/continuity.json'

export interface ContinuityFile {
  /** Ids of findings the writer dismissed for good. */
  dismissed: string[]
  /** Findings from Shiro's last pass over the text, kept until the next one. */
  found: ContinuityFinding[]
}

const DEAD = /^(dead|deceased|died|killed|mort|morte|décédée?|tuée?)$/i
const clean = (s: string) => s.replace(/\[\[|\]\]/g, '').trim()

function hash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

/** A finding's id from what it is about, so the same problem keeps the same id. */
export const findingId = (...parts: (string | number)[]) => hash(parts.join('\u0000'))

/** The book in which an entry's death is recorded, from `life` or `died`, or null. */
export function deathBook(data: Record<string, unknown>, book: number | null): number | null {
  for (const field of ['life', 'died']) {
    const v = data[field]
    if (v === undefined || v === null || v === '') continue
    const dead = (x: unknown) =>
      field === 'died' ? x !== null && x !== '' && x !== false : DEAD.test(String(x ?? '').trim())
    if (isPerBook(v)) {
      const first = Object.entries(v)
        .map(([k, x]) => ({ book: Number(k), x }))
        .sort((a, b) => a.book - b.book)
        .find((s) => dead(s.x))
      if (first) return first.book
    } else if (dead(factAt(v, book).value)) return 0
  }
  return null
}

export function continuityFindings(
  scenes: BinderNode[],
  world: World | null,
  book: number | null,
): ContinuityFinding[] {
  const out: ContinuityFinding[] = []
  const resolve = (name: string) => world?.find(clean(name))?.name ?? clean(name)

  // One character in two places at the same story time.
  const seen = new Map<string, { place: string; scene: BinderNode }>()
  for (const s of scenes) {
    const info = sceneInfo(s)
    const time = info.storyTime?.trim()
    const place = info.location ? resolve(info.location) : ''
    if (!time || !place) continue
    for (const c of info.cast) {
      const who = resolve(c)
      const k = `${who.toLowerCase()}@${time.toLowerCase()}`
      const prev = seen.get(k)
      if (prev && prev.place !== place)
        out.push({
          id: findingId('place', who, time, prev.scene.id, s.id),
          kind: 'place',
          who,
          time,
          places: [prev.place, place],
          passages: [
            { scene: prev.scene.id, title: prev.scene.title },
            { scene: s.id, title: s.title },
          ],
        })
      else seen.set(k, { place, scene: s })
    }
  }

  if (!world) return out
  // On stage in a book after the one their death is recorded in. A death without a book (a
  // standalone, or a plain value) cannot be placed, so it only counts in a later book.
  if (book !== null) {
    for (const e of world.list()) {
      const died = deathBook(e.data, book)
      if (died === null || died === 0 || died >= book) continue
      const names = [e.name, ...e.aliases].map((n) => n.toLowerCase())
      const on = scenes.filter((s) =>
        sceneInfo(s).cast.some((c) => names.includes(clean(c).toLowerCase())),
      )
      if (on.length)
        out.push({
          id: findingId('death', e.id, book),
          kind: 'death',
          who: e.name,
          diedIn: died,
          passages: on.map((s) => ({ scene: s.id, title: s.title })),
        })
    }
  }

  // An age that goes down from one book to the next.
  for (const e of world.list()) {
    const v = e.data.age
    if (!isPerBook(v)) continue
    const steps = Object.entries(v)
      .map(([k, x]) => ({ book: Number(k), age: Number.parseInt(String(x), 10) }))
      .filter((s) => Number.isFinite(s.age))
      .sort((a, b) => a.book - b.book)
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1]!
      const b = steps[i]!
      if (b.age < a.age)
        out.push({
          id: findingId('age', e.id, a.book, b.book),
          kind: 'age',
          who: e.name,
          books: [a.book, b.book],
          ages: [a.age, b.age],
          passages: [],
        })
    }
  }
  return out
}

export function readContinuity(text: string | null): ContinuityFile {
  try {
    const j = JSON.parse(text ?? '') as Partial<ContinuityFile>
    return {
      dismissed: Array.isArray(j.dismissed) ? j.dismissed.filter((x) => typeof x === 'string') : [],
      found: Array.isArray(j.found) ? j.found : [],
    }
  } catch {
    return { dismissed: [], found: [] }
  }
}

/** A book in a few lines for later books: its scene synopses, else each scene's first sentence. */
export function bookSummary(v: Vault, max = 1500): string {
  const lines: string[] = []
  for (const s of v.scenes()) {
    const syn = sceneInfo(s).synopsis.trim()
    const first =
      syn ||
      (
        v
          .bodyOf(s.id)
          .trim()
          .split(/(?<=[.!?…])\s/)[0] ?? ''
      ).trim()
    if (first) lines.push(first)
  }
  const out = lines.join(' ')
  return out.length > max ? `${out.slice(0, max).replace(/\s\S*$/, '')}…` : out
}
