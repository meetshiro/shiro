import { sceneInfo } from '../../meta'
import { fold } from '../../search'
import type { Calendar } from '../../calendar'
import { relationTypeOf } from '../../world/relations'
import { parseStoryTime } from '../../timeline'
import {
  displayValue,
  entryValueAt,
  factsOf,
  lookups,
  normalizeValue,
  type Fact,
  type StoryData,
  type StoryEntry,
  type StoryScene,
} from '../data'
import { factTypeOf } from '../facts'
import { frameOf, marksIn, overlaps } from '../marks'
import type { Order, OrderKind } from '../order'
import { parsePosition } from '../position'
import type { Cond, Expr, Query, Source } from './types'

/**
 * Runs queries (docs/analysis section 9) on data already loaded. Read-only, no loops: a query
 * stops after 200 ms or 50,000 items, with a note saying so.
 */

export const QUERY_LIMITS = { ms: 200, items: 50_000 }

export type Item =
  | { source: 'scenes'; id: string; scene: StoryScene }
  | {
      source: 'chapters'
      id: string
      title: string
      book: string
      scenes: StoryScene[]
      index: number
    }
  | { source: 'books'; id: string; title: string; number: number; scenes: StoryScene[] }
  | { source: 'entries'; id: string; entry: StoryEntry }
  | { source: 'facts'; id: string; fact: Fact }
  | { source: 'marks'; id: string; scene: string; kind: string; quote: string; by: string }
  | { source: 'findings'; id: string; finding: NonNullable<StoryData['findings']>[number] }
  | {
      source: 'relations'
      id: string
      from: string
      to: string
      kind: string
      type: string
      since?: string
      until?: string
    }

export interface QueryGroup {
  key: string
  label: string
  items: Item[]
  value?: unknown
}

export interface QueryResult {
  source: Source
  items: Item[]
  groups?: QueryGroup[]
  /** The measure over all items, when the query shows one without grouping. */
  value?: unknown
  /** Why the result is short. */
  note?: 'too-slow' | 'too-many'
}

export interface RunOptions {
  /** The position `here` names: the open scene, the scene a check looks at, a view's slider. */
  here?: string | null
  /** `$`, for a check's `expect` and sub-queries. */
  item?: Item
  /** Group by this regardless of the query (a view's x axis). */
  by?: string
}

class Budget {
  private start = Date.now()
  private n = 0
  note: QueryResult['note']
  tick(): boolean {
    if (this.note) return false
    this.n++
    if (this.n > QUERY_LIMITS.items) this.note = 'too-many'
    else if ((this.n & 255) === 0 && Date.now() - this.start > QUERY_LIMITS.ms)
      this.note = 'too-slow'
    return !this.note
  }
}

interface Ctx {
  d: StoryData
  order: Order
  here: string | null
  asOf: string | null
  item?: Item
  budget: Budget
  /** Each scene's place in the order, for previous and next. */
  place: Map<string, number>
}

const isEmpty = (v: unknown) =>
  v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)

function resolvePos(c: Ctx, p: string | undefined | null): string | null {
  if (!p) return null
  if (p === 'here') return c.here
  if (p === 'end') return null
  if (p === 'start') return c.d.books[0] ? `book:${c.d.books[0].id}` : null
  return p
}

// ---------------------------------------------------------------- paths

function scenePath(c: Ctx, s: StoryScene, path: string): unknown {
  const [head, ...rest] = path.split('.')
  const tail = rest.join('.')
  if (head === 'previous' || head === 'next') {
    const i = c.place.get(s.id)
    if (i === undefined) return null
    const id = c.order.scenes[i + (head === 'previous' ? -1 : 1)]
    const n = id ? lookups(c.d).scene.get(id) : undefined
    return n ? scenePath(c, n, tail) : null
  }
  if (head === 'shiro') {
    const r = [...c.d.readings(s.id)]
      .reverse()
      .find((x) => x.key === tail && x.subject === 'scene' && x.state !== 'rejected')
    return r ? normalizeValue(c.d, r.value ?? r.raw) : null
  }
  if (head === 'data') {
    const [key, ...inner] = rest
    const r = c.d.readings(s.id).find((x) => x.key === key && x.state !== 'rejected')
    let v: unknown = r?.value
    for (const k of inner)
      v = v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined
    return v ?? null
  }
  switch (path) {
    case 'id':
    case 'scene':
      return s.id
    case 'title':
      return s.title
    case 'words':
      return s.words
    case 'index':
      return (c.place.get(s.id) ?? -1) + 1
    case 'chapter':
      return s.chapterTitle
    case 'book':
      return c.d.books.find((b) => b.id === s.book)?.title ?? ''
    case 'text':
      return s.body
    case 'story_time':
      return sceneInfo({ meta: s.meta }).storyTime
    case 'beat':
      return s.meta.structure_beat ?? s.meta.beats ?? null
  }
  return normalizeValue(c.d, s.meta[path] ?? null)
}

function itemPath(c: Ctx, it: Item, path: string): unknown {
  switch (it.source) {
    case 'scenes':
      return scenePath(c, it.scene, path)
    case 'chapters':
      if (path === 'title') return it.title
      if (path === 'book') return c.d.books.find((b) => b.id === it.book)?.title ?? ''
      if (path === 'index') return it.index
      if (path === 'words') return it.scenes.reduce((n, s) => n + s.words, 0)
      if (path === 'scenes') return it.scenes.length
      return null
    case 'books':
      if (path === 'title') return it.title
      if (path === 'number' || path === 'index') return it.number
      if (path === 'words') return it.scenes.reduce((n, s) => n + s.words, 0)
      if (path === 'scenes') return it.scenes.length
      return null
    case 'entries': {
      const e = it.entry
      if (path === 'id') return `entry:${e.id}`
      if (path === 'name') return e.name
      if (path === 'kind') return e.kind
      if (path === 'shelf') return e.shelf ?? ''
      if (path === 'aliases') return e.aliases
      return entryValueAt(c.d, e, path, c.asOf)
    }
    case 'facts': {
      const f = it.fact
      if (path.startsWith('scene.')) {
        const s = f.scene ? lookups(c.d).scene.get(f.scene) : undefined
        return s ? scenePath(c, s, path.slice(6)) : null
      }
      switch (path) {
        case 'subject':
          return f.subject === 'reader' ? 'reader' : `entry:${f.subject}`
        case 'type':
          return f.type
        case 'value':
          return f.value
        case 'scene':
          return f.scene ?? null
        default:
          return (f as unknown as Record<string, unknown>)[path] ?? null
      }
    }
    case 'findings': {
      const x = it.finding
      if (path === 'scene') return x.passages[0]?.scene ?? null
      if (path === 'scenes') return x.passages.map((p) => p.scene)
      if (path === 'subjects') return (x.subjects ?? []).map((s) => `entry:${s}`)
      return (x as unknown as Record<string, unknown>)[path] ?? null
    }
    case 'relations':
      return path === 'from' || path === 'subject'
        ? `entry:${it.from}`
        : path === 'to'
          ? `entry:${it.to}`
          : path === 'kind' || path === 'label'
            ? it.kind
            : path === 'type'
              ? it.type
              : path === 'since'
                ? (it.since ?? null)
                : path === 'until'
                  ? (it.until ?? null)
                  : null
    case 'marks':
      return path === 'scene'
        ? it.scene
        : path === 'kind' || path === 'type'
          ? it.kind
          : path === 'quote'
            ? it.quote
            : path === 'by'
              ? it.by
              : null
  }
}

/** The position an item stands at, for "as of", before() and after(). */
function itemPosition(it: Item): string | null {
  if (it.source === 'scenes') return it.scene.id
  if (it.source === 'facts') return it.fact.from ?? it.fact.scene ?? null
  if (it.source === 'findings') return it.finding.passages[0]?.scene ?? null
  if (it.source === 'marks') return it.scene
  if (it.source === 'relations') return it.since ?? null
  if (it.source === 'chapters') return it.scenes[0]?.id ?? null
  if (it.source === 'books') return `book:${it.id}`
  return null
}

// ---------------------------------------------------------------- values

function evalExpr(c: Ctx, e: Expr, it: Item | undefined): unknown {
  if ('value' in e) return e.value
  if ('path' in e) return it ? itemPath(c, it, e.path) : null
  if ('item' in e) {
    if (!c.item) return null
    return e.item ? itemPath(c, c.item, e.item) : c.item.id
  }
  if ('position' in e) return resolvePos(c, e.position)
  if ('reader' in e) return 'reader'
  if ('duration' in e) return { minutes: e.duration }
  if ('minus' in e || 'plus' in e) {
    const [a, b] = 'minus' in e ? e.minus : e.plus
    const x = evalExpr(c, a, it)
    const y = evalExpr(c, b, it)
    const mx = minutes(x, c.d.index.calendar)
    const my = minutes(y, c.d.index.calendar)
    if (mx === null || my === null) {
      const nx = num(x)
      const ny = num(y)
      if (nx === null || ny === null) return null
      return 'minus' in e ? nx - ny : nx + ny
    }
    return { minutes: 'minus' in e ? mx - my : mx + my }
  }
  // fact(entry, type): the entry's fact as of the item, else as of here.
  const who = evalExpr(c, e.fact[0], it)
  const id = typeof who === 'string' && who.startsWith('entry:') ? who.slice(6) : null
  const ent = id
    ? lookups(c.d).entry.get(id)
    : typeof who === 'string'
      ? lookups(c.d).byName(who)
      : null
  if (!ent) return null
  const at = (it ? itemPosition(it) : null) ?? c.here
  return entryValueAt(c.d, ent, e.fact[1], at)
}

/** A story time or a duration in minutes; null for anything else. */
function minutes(v: unknown, calendar?: Calendar | null): number | null {
  if (v && typeof v === 'object' && 'minutes' in v) return (v as { minutes: number }).minutes
  if (typeof v === 'string') {
    const t = parseStoryTime(v, { calendar })
    if (t) return t.start
  }
  return null
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v)
  return null
}

function entryNames(c: Ctx, v: string): string[] {
  const e = lookups(c.d).entry.get(v.slice(6))
  return e ? [e.name, ...e.aliases].map((x) => x.toLowerCase()) : []
}

/** Equality as the writer means it: entries by id or by any of their names, text without case. */
function eq(c: Ctx, a: unknown, b: unknown): boolean {
  if (a === null || a === undefined || b === null || b === undefined)
    return (a ?? null) === (b ?? null)
  if (typeof a === 'string' && typeof b === 'string') {
    const ea = a.startsWith('entry:')
    const eb = b.startsWith('entry:')
    if (ea && eb) return a === b
    if (ea || eb) {
      const [ref, text] = ea ? [a, b] : [b, a]
      const e = lookups(c.d).byName(text)
      return e ? `entry:${e.id}` === ref : entryNames(c, ref).includes(text.trim().toLowerCase())
    }
    const na = num(a)
    const nb = num(b)
    if (na !== null && nb !== null) return na === nb
    return a.trim().toLowerCase() === b.trim().toLowerCase()
  }
  const na = num(a)
  const nb = num(b)
  if (na !== null && nb !== null) return na === nb
  return JSON.stringify(a) === JSON.stringify(b)
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : isEmpty(v) ? [] : [v])

function compare(c: Ctx, a: unknown, b: unknown): number | null {
  // Positions compare in the query's order: `from <= $.from` is "at or before".
  if (typeof a === 'string' && typeof b === 'string' && num(a) === null && num(b) === null) {
    const pa = parsePosition(a)
    const pb = parsePosition(b)
    if (pa && pb && pa.kind !== 'title' && pb.kind !== 'title') {
      const r = c.order.compare(pa, pb)
      if (r !== null) return r
    }
  }
  const ma = minutes(a, c.d.index.calendar)
  const mb = minutes(b, c.d.index.calendar)
  if (ma !== null && mb !== null) return ma - mb
  const na = num(a)
  const nb = num(b)
  if (na !== null && nb !== null) return na - nb
  if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b)
  return null
}

function test(c: Ctx, cond: Cond, it: Item | undefined): boolean {
  if (!c.budget.tick()) return false
  if ('all' in cond) return cond.all.every((x) => test(c, x, it))
  if ('any' in cond) return cond.any.some((x) => test(c, x, it))
  if ('not' in cond) return !test(c, cond.not, it)
  if ('exists' in cond)
    return (
      run(c.d, cond.exists, { here: c.here, ...(it ? { item: it } : {}) }, c.budget).items.length >
      0
    )
  if ('truthy' in cond) {
    const v = evalExpr(c, cond.truthy, it)
    return !isEmpty(v) && v !== false
  }
  if ('marked' in cond) {
    // A scene framed so, or one with a mark of that kind; a fact or mark at a marked passage (14).
    const pos = it ? itemPosition(it) : null
    const s = pos ? lookups(c.d).scene.get(pos) : undefined
    if (!s) return false
    const want = cond.marked.toLowerCase()
    if (frameOf(s.meta) === want || String(s.meta.frame ?? '').toLowerCase() === want) return true
    const marks = marksIn(c.d.readings(s.id)).filter((m) => m.kind.toLowerCase() === want)
    if (it?.source === 'marks') return it.kind.toLowerCase() === want
    if (it?.source === 'facts') {
      const q = it.fact.quote
      return !!q && marks.some((m) => overlaps(m.quote, q))
    }
    return marks.length > 0
  }
  if ('knows' in cond) {
    const who = evalExpr(c, cond.knows[0], it)
    const what = evalExpr(c, cond.knows[1], it)
    const at = (it ? itemPosition(it) : null) ?? c.here
    return factsOf(c.d, 'knows').some(
      (f) =>
        eq(c, f.subject === 'reader' ? 'reader' : `entry:${f.subject}`, who) &&
        eq(c, f.value, what) &&
        f.stance !== 'pretends' &&
        (!at || !f.from || (c.order.compare(f.from, at) ?? 1) <= 0),
    )
  }
  if ('before' in cond || 'after' in cond) {
    const target = resolvePos(
      c,
      String(evalExpr(c, 'before' in cond ? cond.before : cond.after, it) ?? ''),
    )
    const pos = it ? itemPosition(it) : null
    if (!pos) return false
    if (target === null) return 'before' in cond
    const r = c.order.compare(pos, target)
    return r !== null && ('before' in cond ? r < 0 : r > 0)
  }
  const left =
    'path' in cond ? (it ? itemPath(c, it, cond.path) : null) : evalExpr(c, cond.left, it)
  const right = 'path' in cond ? cond.value : cond.right ? evalExpr(c, cond.right, it) : undefined
  switch (cond.op) {
    case 'is empty':
      return isEmpty(left)
    case 'is not empty':
      return !isEmpty(left)
    case '=':
      return Array.isArray(left) && !Array.isArray(right)
        ? left.some((x) => eq(c, x, right))
        : eq(c, left, right)
    case '!=':
      return Array.isArray(left) && !Array.isArray(right)
        ? !left.some((x) => eq(c, x, right))
        : !eq(c, left, right)
    case 'has':
      return list(left).some((x) => list(right).some((y) => eq(c, x, y)))
    case 'has any':
      return list(right).some((y) => list(left).some((x) => eq(c, x, y)))
    case 'has all':
      return list(right).every((y) => list(left).some((x) => eq(c, x, y)))
    case 'in':
      return list(left).some((x) => list(right).some((y) => eq(c, x, y)))
    case 'contains':
      return fold(displayValue(c.d, left)).includes(fold(displayValue(c.d, right)))
    default: {
      const r = compare(c, left, right)
      if (r === null) return false
      return cond.op === '<' ? r < 0 : cond.op === '<=' ? r <= 0 : cond.op === '>' ? r > 0 : r >= 0
    }
  }
}

// ---------------------------------------------------------------- sources

function itemsOf(c: Ctx, q: Query): Item[] {
  const l = lookups(c.d)
  const inOrder = c.order.scenes.map((id) => l.scene.get(id)).filter((s): s is StoryScene => !!s)
  const asOf = c.asOf ? c.order.rank(c.asOf) : null
  const upTo = (pos: string | null | undefined) => {
    if (asOf === null || !pos) return true
    const r = c.order.rank(pos)
    return r === null || r <= asOf
  }
  switch (q.source) {
    case 'scenes':
      return inOrder
        .filter((s) => upTo(s.id))
        .map((s) => ({ source: 'scenes', id: s.id, scene: s }))
    case 'chapters': {
      const out: Item[] = []
      for (const b of c.d.books) {
        const scenes = inOrder.filter((s) => s.book === b.id)
        const seen = new Map<string, StoryScene[]>()
        for (const s of scenes) {
          const k = s.chapter ?? ''
          seen.set(k, [...(seen.get(k) ?? []), s])
        }
        for (const [id, list] of seen) {
          const ch = b.chapters.find((x) => x.id === id)
          out.push({
            source: 'chapters',
            id: id || `book:${b.id}`,
            title: ch?.title ?? b.title,
            book: b.id,
            scenes: list,
            index: out.length + 1,
          })
        }
      }
      return out.filter((x) => x.source === 'chapters' && upTo(x.scenes[0]?.id))
    }
    case 'books':
      return c.d.books.map((b) => ({
        source: 'books',
        id: b.id,
        title: b.title,
        number: b.number,
        scenes: b.scenes,
      }))
    case 'entries':
      return c.d.entries
        .filter((e) => !q.type || e.kind === q.type)
        .map((e) => ({ source: 'entries', id: e.id, entry: e }))
    case 'facts': {
      let facts = factsOf(c.d, q.type)
      if (asOf !== null) {
        // As of a position: what holds there. A single value is the latest step at or before it.
        const holds = facts.filter((f) => {
          const r = f.from ? c.order.rank(f.from) : -Infinity
          const u = f.until ? c.order.rank(f.until) : null
          return r !== null && r <= asOf && (u === null || u > asOf)
        })
        const latest = new Map<string, Fact>()
        const many: Fact[] = []
        for (const f of holds) {
          const t = factTypeOf(c.d.types, f.type)
          if (t.many || t.held || f.derived) {
            many.push(f)
            continue
          }
          const k = `${f.subject}\u0000${f.type}`
          const was = latest.get(k)
          const rf = f.from ? (c.order.rank(f.from) ?? -Infinity) : -Infinity
          const rw = was?.from ? (c.order.rank(was.from) ?? -Infinity) : -Infinity
          if (!was || rf >= rw) latest.set(k, f)
        }
        facts = [...latest.values(), ...many]
      }
      const rank = (f: Fact) => (f.from ? (c.order.rank(f.from) ?? Infinity) : -Infinity)
      return facts
        .map((f, i) => ({ f, i, r: rank(f) }))
        .sort((a, b) => a.r - b.r || a.i - b.i)
        .map(({ f, i }) => ({
          source: 'facts',
          id: f.reading ?? `${f.subject}:${f.type}:${f.from ?? ''}:${i}`,
          fact: f,
        }))
    }
    case 'findings':
      return (c.d.findings ?? []).map((f) => ({ source: 'findings', id: f.id, finding: f }))
    case 'relations': {
      // Relations over time (17.2): as of a position, those that started and have not ended.
      const out: Item[] = []
      for (const e of c.d.entries) {
        const raw = Array.isArray(e.data.relations) ? (e.data.relations as unknown[]) : []
        raw.forEach((r, i) => {
          const o = (r ?? {}) as Record<string, unknown>
          const other = typeof o.to === 'string' ? l.byName(o.to) : null
          if (!other) return
          const kind = typeof o.kind === 'string' ? o.kind : ''
          const since =
            typeof o.from === 'string' ? o.from : typeof o.since === 'string' ? o.since : undefined
          const until = typeof o.until === 'string' ? o.until : undefined
          const type = relationTypeOf(c.d.relations ?? null, kind)
          if (q.type && type !== q.type && kind.toLowerCase() !== q.type.toLowerCase()) return
          if (asOf !== null) {
            const f = since ? c.order.rank(since) : null
            const u = until ? c.order.rank(until) : null
            if ((f !== null && f > asOf) || (u !== null && u <= asOf)) return
          }
          out.push({
            source: 'relations',
            id: `${e.id}:${i}`,
            from: e.id,
            to: other.id,
            kind,
            type,
            ...(since ? { since } : {}),
            ...(until ? { until } : {}),
          })
        })
      }
      return out
    }
    case 'marks':
      return lookups(c.d).scenes.flatMap((sc) =>
        marksIn(c.d.readings(sc.id))
          .filter((m) => !q.type || m.kind === q.type)
          .map((m): Item => ({
            source: 'marks',
            id: m.id,
            scene: sc.id,
            kind: m.kind,
            quote: m.quote,
            by: m.by,
          })),
      )
  }
}

function groupKey(c: Ctx, it: Item, by: string): { key: string; label: string }[] {
  if (by === 'chapter') {
    const s =
      it.source === 'scenes'
        ? it.scene
        : it.source === 'facts' && it.fact.scene
          ? lookups(c.d).scene.get(it.fact.scene)
          : undefined
    if (it.source === 'chapters') return [{ key: it.id, label: it.title }]
    return s
      ? [
          {
            key: s.chapter ?? `book:${s.book}`,
            label: s.chapterTitle || (c.d.books.find((b) => b.id === s.book)?.title ?? ''),
          },
        ]
      : []
  }
  if (by === 'book') {
    const pos = itemPosition(it)
    const s = pos ? lookups(c.d).scene.get(pos) : undefined
    const b = s
      ? c.d.books.find((x) => x.id === s.book)
      : it.source === 'books'
        ? c.d.books.find((x) => x.id === it.id)
        : undefined
    return b ? [{ key: b.id, label: b.title }] : []
  }
  if (by === 'scene') {
    const pos = itemPosition(it)
    const s = pos ? lookups(c.d).scene.get(pos) : undefined
    return s ? [{ key: s.id, label: s.title }] : []
  }
  const v = itemPath(c, it, by)
  return list(v).map((x) => ({ key: String(x), label: displayValue(c.d, x) }))
}

function measure(c: Ctx, items: Item[], show: NonNullable<Query['show']>): unknown {
  if (show.measure === 'count') return items.length
  const vals = items.map((it) => itemPath(c, it, show.path ?? '')).filter((v) => !isEmpty(v))
  const nums = vals.map(num).filter((x): x is number => x !== null)
  switch (show.measure) {
    case 'sum':
      return nums.reduce((a, b) => a + b, 0)
    case 'avg':
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null
    case 'min':
      return nums.length ? Math.min(...nums) : null
    case 'max':
      return nums.length ? Math.max(...nums) : null
    case 'first':
      return vals[0] ?? null
    case 'last':
      return vals[vals.length - 1] ?? null
    case 'list':
      return vals.flat()
  }
  return null
}

function run(d: StoryData, q: Query, opts: RunOptions, budget: Budget): QueryResult {
  const l = lookups(d)
  const kind: OrderKind =
    q.order ??
    (q.source === 'facts' ? (q.type ? factTypeOf(d.types, q.type).order : 'story') : 'reading')
  const order = l.order(kind)
  const c: Ctx = {
    d,
    order,
    here: opts.here ?? null,
    asOf: null,
    ...(opts.item ? { item: opts.item } : {}),
    budget,
    place: new Map(order.scenes.map((id, i) => [id, i])),
  }
  c.asOf = q.asOf ? resolvePos(c, q.asOf) : null
  let items = itemsOf(c, q)
  if (q.where) {
    const out: Item[] = []
    for (const it of items) {
      if (!budget.tick()) break
      if (test(c, q.where, it)) out.push(it)
    }
    items = out
  }
  if (q.sort) {
    const p = q.sort.path
    const desc = q.sort.desc ? -1 : 1
    items = items
      .map((it, i) => ({ it, i, v: itemPath(c, it, p) }))
      // Items without the value come last, in their own order. Compared with the others they
      // are neither before nor after, which left the whole list unsorted.
      .sort((a, b) => {
        const [ea, eb] = [a.v, b.v].map((v) => v === null || v === undefined || v === '')
        if (ea || eb) return ea === eb ? a.i - b.i : ea ? 1 : -1
        return (compare(c, a.v, b.v) ?? 0) * desc || a.i - b.i
      })
      .map((x) => x.it)
  }
  if (q.limit !== undefined) items = items.slice(0, q.limit)
  const result: QueryResult = { source: q.source, items }
  const by = opts.by ?? q.by
  if (by) {
    const groups = new Map<string, QueryGroup>()
    for (const it of items)
      for (const g of groupKey(c, it, by)) {
        const was = groups.get(g.key)
        if (was) was.items.push(it)
        else groups.set(g.key, { key: g.key, label: g.label, items: [it] })
      }
    result.groups = [...groups.values()]
    if (q.show) for (const g of result.groups) g.value = measure(c, g.items, q.show)
  } else if (q.show) result.value = measure(c, items, q.show)
  if (budget.note) result.note = budget.note
  return result
}

/** Runs a query on story data. */
export function runQuery(d: StoryData, q: Query, opts: RunOptions = {}): QueryResult {
  return run(d, q, opts, new Budget())
}

/** Whether a condition holds of an item, with `$` the item: a check's `expect` (13.4). */
export function holds(
  d: StoryData,
  cond: Cond,
  item: Item,
  opts: { here?: string | null; order?: OrderKind } = {},
): boolean {
  const order = lookups(d).order(opts.order ?? 'story')
  const c: Ctx = {
    d,
    order,
    here: opts.here ?? itemPosition(item),
    asOf: null,
    item,
    budget: new Budget(),
    place: new Map(order.scenes.map((id, i) => [id, i])),
  }
  return test(c, cond, item)
}

/** A path of an item, for messages (`{{subject}}`) and views. */
export function valueAt(
  d: StoryData,
  item: Item,
  path: string,
  order: OrderKind = 'reading',
): unknown {
  const o = lookups(d).order(order)
  const c: Ctx = {
    d,
    order: o,
    here: itemPosition(item),
    asOf: null,
    budget: new Budget(),
    place: new Map(o.scenes.map((id, i) => [id, i])),
  }
  return itemPath(c, item, path)
}

export { itemPosition }
