import type { SceneFieldDef } from '../fields'
import { linkTarget, sceneInfo } from '../meta'
import { lookups, type StoryData, type StoryEntry, type StoryScene } from './data'
import type { OrderKind } from './order'
import { entryIds as entryIdsOf } from './checks'
import { readQuery, runQuery, valueAt, type Item, type Measure, type ParseOptions } from './query'

/**
 * Views (docs/analysis 16): a view file (`.shiro/views/<id>.json`) or one Shiro ships, worked out
 * into what a chart draws. The app draws it in SVG with a table beside it for screen readers;
 * this module only computes. Points that rest on found readings (Shiro read them and the writer
 * has not kept them) are flagged, and drawn hollow.
 */

export type ViewType = 'line' | 'bar' | 'stacked' | 'matrix' | 'heatmap' | 'share' | 'strip'
export type ViewX = 'scenes' | 'chapters' | 'books'

export interface ViewSeries {
  name: string
  query: unknown
  dashed?: boolean
}

export interface ViewDef {
  v?: 1
  id: string
  name: string
  name_fr?: string
  name_de?: string
  name_es?: string
  name_hi?: string
  name_ja?: string
  type: ViewType
  x?: ViewX
  series?: ViewSeries[]
  /** A matrix or heatmap: `entries character`, and a cell: `appears`, `count <query>`. */
  rows?: unknown
  columns?: ViewX
  cell?: string
  /** One of Shiro's views, worked out by Shiro rather than from queries. */
  shipped?: ShippedView
  books?: string[]
  /** Where the file came from. */
  from?: string
}

export type ShippedView =
  'ratings' | 'cast' | 'appearances' | 'pov' | 'places' | 'plotlines' | 'words'

export const SHIPPED_VIEWS: readonly ViewDef[] = [
  {
    id: 'ratings',
    name: 'Ratings',
    name_fr: 'Notes',
    name_de: 'Bewertungen',
    name_es: 'Valoraciones',
    name_hi: 'रेटिंग',
    name_ja: '評価',
    type: 'line',
    x: 'scenes',
    shipped: 'ratings',
  },
  {
    id: 'cast',
    name: 'Cast by scene',
    name_fr: 'Personnages par scène',
    name_de: 'Figuren pro Szene',
    name_es: 'Personajes por escena',
    name_hi: 'दृश्य के अनुसार पात्र',
    name_ja: 'シーン別の登場人物',
    type: 'matrix',
    columns: 'scenes',
    shipped: 'cast',
  },
  {
    id: 'appearances',
    name: 'Appearances by chapter',
    name_fr: 'Apparitions par chapitre',
    name_de: 'Auftritte pro Kapitel',
    name_es: 'Apariciones por capítulo',
    name_hi: 'अध्याय के अनुसार उपस्थिति',
    name_ja: '章別の登場回数',
    type: 'heatmap',
    columns: 'chapters',
    shipped: 'appearances',
  },
  {
    id: 'pov',
    name: 'POV share',
    name_fr: 'Part des points de vue',
    name_de: 'Anteil der Perspektiven',
    name_es: 'Reparto de puntos de vista',
    name_hi: 'दृष्टिकोण का हिस्सा',
    name_ja: '視点の割合',
    type: 'share',
    x: 'chapters',
    shipped: 'pov',
  },
  {
    id: 'places',
    name: 'Places by scene',
    name_fr: 'Lieux par scène',
    name_de: 'Orte pro Szene',
    name_es: 'Lugares por escena',
    name_hi: 'दृश्य के अनुसार स्थान',
    name_ja: 'シーン別の場所',
    type: 'matrix',
    columns: 'scenes',
    shipped: 'places',
  },
  {
    id: 'plotlines',
    name: 'Plotlines by scene',
    name_fr: 'Intrigues par scène',
    name_de: 'Handlungsstränge pro Szene',
    name_es: 'Tramas por escena',
    name_hi: 'दृश्य के अनुसार प्लॉटलाइन',
    name_ja: 'シーン別のプロットライン',
    type: 'matrix',
    columns: 'scenes',
    shipped: 'plotlines',
  },
  {
    id: 'words',
    name: 'Words',
    name_fr: 'Mots',
    name_de: 'Wörter',
    name_es: 'Palabras',
    name_hi: 'शब्द',
    name_ja: '語数',
    type: 'bar',
    x: 'scenes',
    shipped: 'words',
  },
]

/** A point on the x axis, or a column: a scene, a chapter or a book. */
export interface ViewPoint {
  id: string
  label: string
  /** The scene it opens. */
  scene?: string
}

export interface LineData {
  type: 'line' | 'bar' | 'stacked'
  x: ViewPoint[]
  series: {
    name: string
    key?: string
    values: (number | null)[]
    found: boolean[]
    dashed?: boolean
    max?: number
  }[]
  /** Word targets, per point, for Words. */
  targets?: (number | null)[]
}

export type CellMark = 'pov' | 'cast' | 'mentioned' | 'here'

export interface MatrixData {
  type: 'matrix' | 'heatmap'
  x: ViewPoint[]
  rows: { id: string; label: string; entry?: string }[]
  /** A matrix: each cell's mark; a heatmap: each cell's count. */
  cells: (CellMark | number | null)[][]
  found?: boolean[][]
  /** Heatmap: empty runs of more than a quarter of the columns between appearances. */
  gaps?: { row: number; from: number; to: number }[]
  max?: number
}

export interface ShareData {
  type: 'share'
  x: ViewPoint[]
  values: string[]
  /** For each point, the count of each value. */
  counts: number[][]
}

export type ViewData = LineData | MatrixData | ShareData

export interface ViewOptions {
  /** The book to draw; every book of the series when absent. */
  book?: string | null
  /** Scenes the Board's filter and collection let through; every scene when absent. */
  scenes?: Set<string>
  order?: OrderKind
  /** Scene fields, for Ratings. */
  fields?: SceneFieldDef[]
  lang?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /**
   * Only what the writer has: readings Shiro found and the writer has not kept are left out, as
   * the Board's views read the scenes' properties alone (docs/board, "What the Board shows"). A
   * value in a scene's front matter counts, whoever filled it in.
   */
  kept?: boolean
}

/** A fact Shiro found that the writer has not kept. */
const unkept = (it: Item) => it.source === 'facts' && it.fact.state === 'found'

export const viewName = (v: ViewDef, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  (lang !== 'en' && v[`name_${lang}`]) || v.name

/** Reads a view file; null when it is not one. */
export function parseView(x: unknown, from?: string): ViewDef | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const types: ViewType[] = ['line', 'bar', 'stacked', 'matrix', 'heatmap', 'share', 'strip']
  if (typeof o.id !== 'string' || !o.id || !types.includes(o.type as ViewType)) return null
  return {
    v: 1,
    id: o.id,
    name: typeof o.name === 'string' && o.name ? o.name : o.id,
    ...(typeof o.name_fr === 'string' ? { name_fr: o.name_fr } : {}),
    ...(typeof o.name_de === 'string' ? { name_de: o.name_de } : {}),
    ...(typeof o.name_es === 'string' ? { name_es: o.name_es } : {}),
    ...(typeof o.name_hi === 'string' ? { name_hi: o.name_hi } : {}),
    ...(typeof o.name_ja === 'string' ? { name_ja: o.name_ja } : {}),
    type: o.type as ViewType,
    ...(o.x === 'scenes' || o.x === 'chapters' || o.x === 'books' ? { x: o.x } : {}),
    ...(Array.isArray(o.series)
      ? {
          series: o.series
            .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
            .map((s) => ({
              name: String(s.name ?? ''),
              query: s.query,
              ...(s.dashed ? { dashed: true } : {}),
            })),
        }
      : {}),
    ...(o.rows !== undefined ? { rows: o.rows } : {}),
    ...(o.columns === 'scenes' || o.columns === 'chapters' || o.columns === 'books'
      ? { columns: o.columns }
      : {}),
    ...(typeof o.cell === 'string' ? { cell: o.cell } : {}),
    ...(Array.isArray(o.books) ? { books: o.books.map(String) } : {}),
    ...(from ? { from } : {}),
  }
}

// ---------------------------------------------------------------- points

/** The scenes drawn, in the order in use, of the book (or every book). */
function scenesDrawn(d: StoryData, opts: ViewOptions): StoryScene[] {
  const l = lookups(d)
  const order = l.order(opts.order ?? 'reading')
  return order.scenes
    .map((id) => l.scene.get(id))
    .filter(
      (s): s is StoryScene =>
        !!s && (!opts.book || s.book === opts.book) && (!opts.scenes || opts.scenes.has(s.id)),
    )
}

interface Group {
  point: ViewPoint
  scenes: StoryScene[]
}

function groupsOf(d: StoryData, x: ViewX, opts: ViewOptions): Group[] {
  const scenes = scenesDrawn(d, opts)
  if (x === 'scenes')
    return scenes.map((s) => ({ point: { id: s.id, label: s.title, scene: s.id }, scenes: [s] }))
  const out = new Map<string, Group>()
  for (const s of scenes) {
    const key = x === 'books' ? s.book : (s.chapter ?? `book:${s.book}`)
    const label =
      x === 'books'
        ? (d.books.find((b) => b.id === s.book)?.title ?? s.book)
        : s.chapterTitle || (d.books.find((b) => b.id === s.book)?.title ?? '')
    const g = out.get(key) ?? { point: { id: key, label, scene: s.id }, scenes: [] }
    g.scenes.push(s)
    out.set(key, g)
  }
  return [...out.values()]
}

const names = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : [])
    .filter((x): x is string => typeof x === 'string' && !!x.trim())
    .map((x) => linkTarget(x) ?? x.replace(/\[\[|\]\]/g, '').trim())

/** An entry by name, else the name as written: a row for it either way. */
function rowOf(d: StoryData, name: string): { id: string; label: string; entry?: string } {
  const e = lookups(d).byName(name)
  return e
    ? { id: e.id, label: e.name, entry: e.id }
    : { id: `name:${name.toLowerCase()}`, label: name }
}

/** Fields of a scene Shiro filled and the writer has not confirmed (`ai_filled`). */
const aiFilled = (s: StoryScene) =>
  new Set(Array.isArray(s.meta.ai_filled) ? s.meta.ai_filled.map(String) : [])

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}

// ---------------------------------------------------------------- shipped views

function ratings(d: StoryData, opts: ViewOptions): LineData {
  const groups = groupsOf(d, 'scenes', opts)
  const fields = (opts.fields ?? []).filter((f) => f.type === 'rating' || f.type === 'number')
  return {
    type: 'line',
    x: groups.map((g) => g.point),
    series: fields.map((f) => {
      const values: (number | null)[] = []
      const found: boolean[] = []
      for (const g of groups) {
        const s = g.scenes[0]!
        let v = num(s.meta[f.key])
        let isFound = !opts.kept && v !== null && aiFilled(s).has(f.key)
        // A value only in the ledger (a `store: ledger` field, or one not mirrored yet).
        if (v === null) {
          const r = d.readings(s.id).find((x) => x.subject === 'scene' && x.key === f.key)
          const left = !!r && r.state === 'found' && !!opts.kept
          v = r && !left ? num(r.value) : null
          isFound = !!r && !left && r.state === 'found'
        }
        values.push(v)
        found.push(isFound)
      }
      return {
        name: f.name,
        key: f.key,
        values,
        found,
        ...(f.type === 'rating' ? { max: 10 } : {}),
      }
    }),
  }
}

function cast(d: StoryData, opts: ViewOptions): MatrixData {
  const groups = groupsOf(d, 'scenes', opts)
  const rows: MatrixData['rows'] = []
  const at = new Map<string, number>()
  const cells: (CellMark | null)[][] = []
  const mark = (row: { id: string; label: string; entry?: string }, col: number, m: CellMark) => {
    let i = at.get(row.id)
    if (i === undefined) {
      i = rows.length
      at.set(row.id, i)
      rows.push(row)
      cells.push(groups.map(() => null))
    }
    const rank: Record<CellMark, number> = { pov: 3, cast: 2, here: 2, mentioned: 1 }
    const cur = cells[i]![col]
    if (!cur || rank[m] > rank[cur]) cells[i]![col] = m
  }
  groups.forEach((g, col) => {
    const s = g.scenes[0]!
    const info = sceneInfo({ meta: s.meta })
    if (info.pov) mark(rowOf(d, linkTarget(info.pov) ?? info.pov), col, 'pov')
    for (const n of names(s.meta.cast)) mark(rowOf(d, n), col, 'cast')
    for (const n of names(s.meta.mentioned)) mark(rowOf(d, n), col, 'mentioned')
  })
  // Characters only: rows that are entries of another kind leave.
  const keep = rows.map((r) => !r.entry || lookups(d).entry.get(r.entry)?.kind === 'character')
  return {
    type: 'matrix',
    x: groups.map((g) => g.point),
    rows: rows.filter((_, i) => keep[i]),
    cells: cells.filter((_, i) => keep[i]),
  }
}

/** Empty runs of more than a quarter of the columns, between a row's first and last mark. */
export function absences(counts: number[], share = 0.25): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = []
  const first = counts.findIndex((c) => c > 0)
  const last = counts.length - 1 - [...counts].reverse().findIndex((c) => c > 0)
  if (first < 0) return out
  let start = -1
  for (let i = first; i <= last; i++) {
    if (counts[i] === 0 && start < 0) start = i
    if (counts[i]! > 0 && start >= 0) {
      if (i - start > counts.length * share) out.push({ from: start, to: i - 1 })
      start = -1
    }
  }
  return out
}

function appearances(d: StoryData, opts: ViewOptions): MatrixData {
  const groups = groupsOf(d, 'chapters', opts)
  const rows: MatrixData['rows'] = []
  const at = new Map<string, number>()
  const cells: number[][] = []
  groups.forEach((g, col) => {
    for (const s of g.scenes) {
      const info = sceneInfo({ meta: s.meta })
      const here = new Set<string>()
      for (const n of [
        ...(info.pov ? [linkTarget(info.pov) ?? info.pov] : []),
        ...names(s.meta.cast),
        ...names(s.meta.mentioned),
      ]) {
        const r = rowOf(d, n)
        if (r.entry && lookups(d).entry.get(r.entry)?.kind !== 'character') continue
        if (here.has(r.id)) continue
        here.add(r.id)
        let i = at.get(r.id)
        if (i === undefined) {
          i = rows.length
          at.set(r.id, i)
          rows.push(r)
          cells.push(groups.map(() => 0))
        }
        cells[i]![col]!++
      }
    }
  })
  const gaps = cells.flatMap((c, row) => absences(c).map((g) => ({ row, ...g })))
  return {
    type: 'heatmap',
    x: groups.map((g) => g.point),
    rows,
    cells,
    gaps,
    max: Math.max(1, ...cells.flat()),
  }
}

function pov(d: StoryData, opts: ViewOptions): ShareData {
  const groups = groupsOf(d, 'chapters', opts)
  const values: string[] = []
  const counts: number[][] = groups.map(() => [])
  groups.forEach((g, col) => {
    for (const s of g.scenes) {
      const p = sceneInfo({ meta: s.meta }).pov
      if (!p) continue
      const label = rowOf(d, linkTarget(p) ?? p).label
      let i = values.indexOf(label)
      if (i < 0) {
        i = values.length
        values.push(label)
        for (const c of counts) c.push(0)
      }
      counts[col]![i]!++
    }
  })
  for (const c of counts) while (c.length < values.length) c.push(0)
  return { type: 'share', x: groups.map((g) => g.point), values, counts }
}

function byNames(
  d: StoryData,
  opts: ViewOptions,
  of: (s: StoryScene) => string[],
  entries = true,
): MatrixData {
  const groups = groupsOf(d, 'scenes', opts)
  const rows: MatrixData['rows'] = []
  const at = new Map<string, number>()
  const cells: (CellMark | null)[][] = []
  groups.forEach((g, col) => {
    for (const n of of(g.scenes[0]!)) {
      const r = entries ? rowOf(d, n) : { id: `name:${n.toLowerCase()}`, label: n }
      let i = at.get(r.id)
      if (i === undefined) {
        i = rows.length
        at.set(r.id, i)
        rows.push(r)
        cells.push(groups.map(() => null))
      }
      cells[i]![col] = 'here'
    }
  })
  return { type: 'matrix', x: groups.map((g) => g.point), rows, cells }
}

function words(d: StoryData, opts: ViewOptions): LineData {
  const groups = groupsOf(d, 'scenes', opts)
  return {
    type: 'bar',
    x: groups.map((g) => g.point),
    series: [
      {
        name: viewName(
          SHIPPED_VIEWS.find((v) => v.id === 'words')!,
          opts.lang,
        ),
        values: groups.map((g) => g.scenes.reduce((n, s) => n + s.words, 0)),
        found: groups.map(() => false),
      },
    ],
    targets: groups.map((g) => num(g.scenes[0]!.meta.target) ?? num(g.scenes[0]!.meta.word_target)),
  }
}

// ---------------------------------------------------------------- views from files

function measure(m: Measure, values: unknown[]): number | null {
  const nums = values.map(num).filter((x): x is number => x !== null)
  if (m === 'count') return values.length
  if (!nums.length) return null
  if (m === 'sum') return nums.reduce((a, b) => a + b, 0)
  if (m === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length
  if (m === 'min') return Math.min(...nums)
  if (m === 'max') return Math.max(...nums)
  if (m === 'last') return nums[nums.length - 1]!
  return nums[0]!
}

const sceneOfItem = (it: Item): string | null =>
  it.source === 'scenes'
    ? it.id
    : it.source === 'facts'
      ? (it.fact.scene ?? it.fact.from ?? null)
      : it.source === 'marks'
        ? it.scene
        : null

function fromSeries(d: StoryData, v: ViewDef, opts: ViewOptions, entryIds: ParseOptions): LineData {
  const x = v.x ?? 'scenes'
  const groups = groupsOf(d, x, opts)
  return {
    type: v.type === 'bar' || v.type === 'stacked' ? v.type : 'line',
    x: groups.map((g) => g.point),
    series: (v.series ?? []).map((s) => {
      const q = readQuery(s.query, entryIds)
      if (!q)
        return { name: s.name, values: groups.map(() => null), found: groups.map(() => false) }
      const all = runQuery(d, { ...q, show: undefined }).items
      const items = opts.kept ? all.filter((it) => !unkept(it)) : all
      const m = q.show?.measure ?? 'count'
      const path = q.show?.path
      const values = groups.map((g) => {
        const ids = new Set(g.scenes.map((x) => x.id))
        const sub = items.filter((it) => {
          const sc = sceneOfItem(it)
          return sc !== null && ids.has(sc)
        })
        return measure(m, path ? sub.map((it) => valueAt(d, it, path)) : sub)
      })
      const found = groups.map((g) => {
        const ids = new Set(g.scenes.map((x) => x.id))
        return items.some(
          (it) =>
            it.source === 'facts' && it.fact.state === 'found' && ids.has(sceneOfItem(it) ?? ''),
        )
      })
      return { name: s.name, values, found, ...(s.dashed ? { dashed: true } : {}) }
    }),
  }
}

function fromMatrix(
  d: StoryData,
  v: ViewDef,
  opts: ViewOptions,
  entryIds: ParseOptions,
): MatrixData {
  const groups = groupsOf(d, v.columns ?? 'scenes', opts)
  const rq = readQuery(v.rows ?? 'entries character', entryIds)
  const rowItems = rq
    ? runQuery(d, rq).items.filter(
        (it): it is Extract<Item, { source: 'entries' }> => it.source === 'entries',
      )
    : []
  const rows = rowItems.map((it) => ({ id: it.entry.id, label: it.entry.name, entry: it.entry.id }))
  const cell = (v.cell ?? 'appears').trim()
  const cells: (CellMark | number | null)[][] = rowItems.map((it) =>
    groups.map((g) => {
      if (cell === 'appears') {
        let best: CellMark | null = null
        for (const s of g.scenes) {
          const m = appearsAs(d, it.entry, s)
          if (m === 'pov' || (m === 'cast' && best !== 'pov') || (m === 'mentioned' && !best))
            best = m
        }
        return v.type === 'heatmap'
          ? g.scenes.filter((s) => appearsAs(d, it.entry, s)).length
          : best
      }
      const fm = /^facts\s+([\w-]+)$/.exec(cell)
      if (fm) {
        const ids = new Set(g.scenes.map((s) => s.id))
        const facts = runQuery(d, { source: 'facts', type: fm[1]! }).items.filter(
          (f) =>
            f.source === 'facts' &&
            !(opts.kept && unkept(f)) &&
            f.fact.subject === it.entry.id &&
            ids.has(f.fact.scene ?? f.fact.from ?? ''),
        )
        return v.type === 'heatmap' ? facts.length : facts.length ? 'here' : null
      }
      return null
    }),
  )
  return {
    type: v.type === 'heatmap' ? 'heatmap' : 'matrix',
    x: groups.map((g) => g.point),
    rows,
    cells,
    ...(v.type === 'heatmap'
      ? {
          max: Math.max(1, ...cells.flat().map((c) => (typeof c === 'number' ? c : 0))),
          gaps: cells.flatMap((c, row) =>
            absences(c.map((x) => (typeof x === 'number' ? x : 0))).map((g) => ({ row, ...g })),
          ),
        }
      : {}),
  }
}

function appearsAs(d: StoryData, e: StoryEntry, s: StoryScene): CellMark | null {
  const is = (n: string) => rowOf(d, n).entry === e.id
  const info = sceneInfo({ meta: s.meta })
  if (info.pov && is(linkTarget(info.pov) ?? info.pov)) return 'pov'
  if (names(s.meta.cast).some(is)) return 'cast'
  if (names(s.meta.mentioned).some(is)) return 'mentioned'
  return null
}

/** What a view draws. */
export function computeView(d: StoryData, v: ViewDef, opts: ViewOptions = {}): ViewData {
  const entryIds = entryIdsOf(d)
  switch (v.shipped) {
    case 'ratings':
      return ratings(d, opts)
    case 'cast':
      return cast(d, opts)
    case 'appearances':
      return appearances(d, opts)
    case 'pov':
      return pov(d, opts)
    case 'places':
      return byNames(d, opts, (s) => {
        const l = sceneInfo({ meta: s.meta }).location
        return l ? [linkTarget(l) ?? l] : []
      })
    case 'plotlines':
      return byNames(
        d,
        opts,
        (s) => [...names(s.meta.label), ...names(s.meta.labels), ...names(s.meta.keywords)],
        false,
      )
    case 'words':
      return words(d, opts)
  }
  if (v.type === 'matrix' || v.type === 'heatmap') return fromMatrix(d, v, opts, entryIds)
  if (v.type === 'share') {
    const groups = groupsOf(d, v.x ?? 'chapters', opts)
    return {
      type: 'share',
      x: groups.map((g) => g.point),
      values: [],
      counts: groups.map(() => []),
    }
  }
  return fromSeries(d, v, opts, entryIds)
}
