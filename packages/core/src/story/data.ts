import { linkTarget, sceneInfo } from '../meta'
import { fromMinutes, type Calendar } from '../calendar'
import type { MapBoard, TravelSpeeds } from '../world/maps'
import type { RelationVocab } from '../world/relations'
import { parseStoryTime, storyTimes, type StoryTime } from '../timeline'
import type { Vault } from '../vault/vault'
import { factAtPosition, factTypeOf, isProgression, stepsOf, type FactType } from './facts'
import type { Reading } from './ledger'
import { asRecorded, BUILTIN_MARKS, marksIn, readingRuleAt, type MarkKind } from './marks'
import { orderOf, type Order, type OrderKind } from './order'
import { parsePosition, resolvePosition, type IndexedBook, type StoryIndex } from './position'

/**
 * What queries, checks and views read (docs/analysis sections 7, 9, 13, 16): the books' scenes
 * with their fields, the World's entries, and facts from three places, never counted twice: kept
 * facts in entry front matter, found facts and observations in the ledger, and facts derived from
 * what is already written (who appears, where, how old, alive). Readings of found facts are never
 * an input to an analyzer; this is read by checks, views and the writer's own queries.
 */

export interface StoryEntry {
  id: string
  name: string
  kind: string
  aliases: string[]
  shelf?: string
  data: Record<string, unknown>
}

export interface StoryScene {
  id: string
  title: string
  /** The book's project id. */
  book: string
  chapter: string | null
  chapterTitle: string
  meta: Record<string, unknown>
  words: number
  /** Title, synopsis and body, for `text contains`. Absent for a hidden scene's body. */
  body: string
}

export interface StoryBook {
  id: string
  title: string
  /** Its place in the series, from 1. */
  number: number
  chapters: { id: string; title: string }[]
  scenes: StoryScene[]
}

export interface Fact {
  /** The entry it is about, by id; `reader` for what the reader knows. */
  subject: string
  type: string
  value: unknown
  stance?: string
  how?: string
  from?: string
  until?: string
  /** The scene it was read in or starts at. */
  scene?: string
  quote?: string
  note?: string
  state: 'kept' | 'found'
  by: string
  /** The reading's id, for Keep and Reject. */
  reading?: string
  derived?: boolean
}

export interface StoryData {
  index: StoryIndex
  books: StoryBook[]
  entries: StoryEntry[]
  types: FactType[]
  /** A scene's live readings: found and kept, never rejected ones or stubs. */
  readings: (scene: string) => Reading[]
  /** Scene field keys, so readings of fields are not read as facts. */
  fieldKeys: Set<string>
  /** Mark kinds: Shiro's, the series' and the project's (14.1). */
  marks: MarkKind[]
  /** The World's relation vocabulary (17.1). */
  relations?: RelationVocab
  /** The World's media boards that are maps (19), and the speeds of `travel`. */
  maps?: MapBoard[]
  travel?: TravelSpeeds
  findings?: {
    check: string
    severity: string
    message: string
    passages: { scene: string }[]
    subjects?: string[]
    id: string
  }[]
}

/** Front matter that is the entry's own record, not a fact. */
const NOT_FACTS = new Set([
  'id',
  'type',
  'name',
  'aliases',
  'include',
  'relations',
  'media',
  'locked',
  'csl',
  'key',
  'highlights',
  'image_view',
  'cover_image',
  'cover_y',
  'ai_filled',
  // Which template made it, and what it offers to try in empty fields.
  'template',
  'suggestions',
  'created',
  'check',
  'first_book',
  // Where an entry made from the book's text came from (dragged out of Write).
  'moved_from',
  'from_book',
])

/** Builds what queries read from open vaults and their ledgers. Books in reading order. */
export function buildStoryData(input: {
  books: { vault: Vault; readings?: Map<string, Reading[]> }[]
  entries: StoryEntry[]
  types: FactType[]
  fieldKeys?: Iterable<string>
  chronology?: string[]
  release?: string[]
  findings?: StoryData['findings']
  marks?: MarkKind[]
  /** The calendar story times are read in; the first book's by default. */
  calendar?: Calendar | null
  relations?: RelationVocab
  maps?: MapBoard[]
  travel?: TravelSpeeds
}): StoryData {
  const readings = new Map<string, Reading[]>()
  const books: StoryBook[] = input.books.map(({ vault, readings: r }, i) => {
    for (const [k, v] of r ?? []) readings.set(k, v)
    const chapters = new Map<string, string>()
    const scenes = vault.scenes().map((n) => {
      const parent = vault.parentOf(n.id)
      const ch =
        parent && parent.kind === 'folder' && parent.id !== vault.manuscript.id ? parent : null
      if (ch) chapters.set(ch.id, ch.title)
      const info = sceneInfo(n)
      const body = vault.bodyOf(n.id)
      return {
        id: n.id,
        title: n.title,
        book: vault.project.id,
        chapter: ch?.id ?? null,
        chapterTitle: ch?.title ?? '',
        meta: n.meta,
        // The vault counts a scene when it reads or saves it: a whole book is not counted again.
        words: n.words,
        body: `${n.title}\n${info.synopsis}\n${n.meta.ai === 'never' ? '' : body}`,
      }
    })
    return {
      id: vault.project.id,
      title: vault.project.title,
      number: i + 1,
      chapters: [...chapters].map(([id, title]) => ({ id, title })),
      scenes,
    }
  })
  const index: StoryIndex = {
    books: books.map((b): IndexedBook => ({
      id: b.id,
      title: b.title,
      scenes: b.scenes.map((s) => {
        const t = sceneInfo({ meta: s.meta }).storyTime
        return { id: s.id, title: s.title, ...(t ? { storyTime: t } : {}), fields: s.meta }
      }),
    })),
    ...(input.chronology ? { chronology: input.chronology } : {}),
    ...(input.release ? { release: input.release } : {}),
  }
  const calendar =
    input.calendar !== undefined ? input.calendar : (input.books[0]?.vault.calendar ?? null)
  if (calendar) index.calendar = calendar
  return {
    index,
    books,
    entries: input.entries,
    types: input.types,
    readings: (s) => readings.get(s) ?? [],
    fieldKeys: new Set([
      'synopsis',
      'pov',
      'cast',
      'mentioned',
      'location',
      'story_time',
      'beats',
      'frame',
      ...(input.fieldKeys ?? []),
    ]),
    marks: input.marks ?? [...BUILTIN_MARKS],
    ...(input.relations ? { relations: input.relations } : {}),
    ...(input.maps ? { maps: input.maps } : {}),
    ...(input.travel ? { travel: input.travel } : {}),
    ...(input.findings ? { findings: input.findings } : {}),
  }
}

/** The fact types of knowledge (8.2), which marks turn into beliefs rather than drop. */
export const KNOWLEDGE_TYPES = new Set(['knows', 'uses'])

// ---------------------------------------------------------------- lookups

export interface Lookups {
  scenes: StoryScene[]
  scene: Map<string, StoryScene>
  entry: Map<string, StoryEntry>
  byName: (name: string) => StoryEntry | null
  order: (kind: OrderKind) => Order
  /** A scene's story time, read in the book's calendar with the year of the scene before. */
  time: (scene: string) => StoryTime | null
}

const cache = new WeakMap<StoryData, Lookups>()

export function lookups(d: StoryData): Lookups {
  let l = cache.get(d)
  if (l) return l
  const scenes = d.books.flatMap((b) => b.scenes)
  const names = new Map<string, StoryEntry>()
  for (const e of d.entries)
    for (const n of [e.name, ...e.aliases]) {
      const k = n.trim().toLowerCase()
      if (k && !names.has(k)) names.set(k, e)
    }
  const times = new Map<string, StoryTime | null>()
  for (const b of d.books) {
    const t = storyTimes(
      b.scenes.map((s) => sceneInfo({ meta: s.meta }).storyTime),
      d.index.calendar,
    )
    b.scenes.forEach((s, i) => times.set(s.id, t[i]!))
  }
  const firsts = new Map<string, StoryEntry | null>()
  l = {
    scenes,
    time: (id) => times.get(id) ?? null,
    scene: new Map(scenes.map((s) => [s.id, s])),
    entry: new Map(d.entries.map((e) => [e.id, e])),
    byName(name) {
      const n = linkTarget(name)?.toLowerCase() ?? ''
      if (!n) return null
      const exact = names.get(n)
      if (exact) return exact
      // A first name finds the entry when only one carries it: "Mara" is Mara Vey. Looked for
      // once per name: the cast of every scene asks, and the search reads every entry.
      let found = firsts.get(n)
      if (found === undefined) {
        const some = d.entries.filter((e) =>
          [e.name, ...e.aliases].some((x) => x.toLowerCase().startsWith(`${n} `)),
        )
        found = some.length === 1 ? some[0]! : null
        firsts.set(n, found)
      }
      return found
    },
    order: (kind) => orderOf(d.index, kind),
  }
  cache.set(d, l)
  return l
}

/** A story time written on an entry or in a query, read in the book's calendar. */
export function timeOf(d: StoryData, v: unknown): StoryTime | null {
  return typeof v === 'string' ? parseStoryTime(v, { calendar: d.index.calendar }) : null
}

/** A value as queries compare it: wikilinks and names of entries as `entry:<id>`. */
export function normalizeValue(d: StoryData, v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => normalizeValue(d, x))
  if (typeof v !== 'string') return v
  if (v.startsWith('entry:')) return v
  if (!/^\s*\[\[/.test(v)) return v
  const e = lookups(d).byName(v)
  return e ? `entry:${e.id}` : (linkTarget(v) ?? v)
}

/** An `entry:<id>` (or a name) as the entry's name, for messages and labels. */
export function displayValue(d: StoryData, v: unknown): string {
  if (Array.isArray(v)) return v.map((x) => displayValue(d, x)).join(', ')
  if (v === null || v === undefined) return ''
  if (typeof v === 'string' && v.startsWith('entry:'))
    return lookups(d).entry.get(v.slice(6))?.name ?? v.slice(6)
  if (typeof v === 'string' && v === 'reader') return 'the reader'
  if (typeof v === 'string') return linkTarget(v) ?? v
  return String(v)
}

// ---------------------------------------------------------------- facts

const DEAD = /^(dead|deceased|died|killed|mort|morte|décédée?|tuée?)$/i
export const meansDead = (v: unknown) => typeof v === 'string' && DEAD.test(v.trim())

/** The derived facts (7.5), computed, never stored. */
export const DERIVED = ['appears', 'located', 'age', 'alive'] as const

/** Kept facts from entries' front matter: each step one fact. */
function keptFacts(d: StoryData, type?: string): Fact[] {
  const out: Fact[] = []
  for (const e of d.entries)
    for (const [k, raw] of Object.entries(e.data)) {
      if (NOT_FACTS.has(k) || (type && k !== type)) continue
      const t = factTypeOf(d.types, k, e.kind)
      const steps = stepsOf(raw, { index: d.index }, t)
      for (const s of steps) {
        const vals =
          Array.isArray(s.value) && !isProgression(raw, t) && t.many ? s.value : [s.value]
        for (const v of vals) {
          const from = s.from
          // A scene's title as a wikilink counts as that scene when exactly one scene has it.
          const pos = from ? parsePosition(from) : null
          const at = pos ? resolvePosition(d.index, pos) : null
          const scene = at?.kind === 'scene' ? at.scene : undefined
          out.push({
            subject: e.id,
            type: k,
            value: normalizeValue(d, v),
            ...(from ? { from } : {}),
            ...(s.until ? { until: s.until } : {}),
            ...(scene ? { scene } : {}),
            ...(s.source ? { quote: s.source } : {}),
            ...(s.note ? { note: s.note } : {}),
            state: 'kept',
            by: 'writer',
          })
        }
      }
    }
  return out
}

/** Found facts and observations in the ledger: readings about an entry or the reader. */
function ledgerFacts(d: StoryData, type?: string): Fact[] {
  const out: Fact[] = []
  for (const s of lookups(d).scenes) {
    const all = d.readings(s.id)
    const marks = marksIn(all)
    for (const r of all) {
      if (r.state === 'rejected' || r.kept === 'entry') continue
      if (!(r.subject.startsWith('entry:') || r.subject === 'reader')) continue
      if (d.fieldKeys.has(r.key) || (type && r.key !== type)) continue
      // A fact read inside a marked passage or a framed scene is recorded as the mark says (14).
      const rule = readingRuleAt(
        { meta: s.meta, marks, ...(r.quote ? { quote: r.quote } : {}) },
        d.marks,
      )
      const f = asRecorded({ type: r.key, ...(r.stance ? { stance: r.stance } : {}) }, rule, (t) =>
        KNOWLEDGE_TYPES.has(t),
      )
      if (!f) continue
      out.push({
        subject: r.subject === 'reader' ? 'reader' : r.subject.slice(6),
        type: r.key,
        value: r.value,
        ...(f.stance ? { stance: f.stance } : {}),
        ...(r.how ? { how: r.how } : {}),
        from: r.from ?? s.id,
        ...(r.until ? { until: r.until } : {}),
        scene: s.id,
        ...(r.quote ? { quote: r.quote } : {}),
        ...(r.note ? { note: r.note } : {}),
        state: r.state === 'kept' ? 'kept' : 'found',
        by: r.by,
        reading: r.id,
      })
    }
  }
  return out
}

function entriesIn(d: StoryData, v: unknown): StoryEntry[] {
  const l = lookups(d)
  const list = Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]
  return list
    .map((x) => (typeof x === 'string' ? l.byName(x) : null))
    .filter((e): e is StoryEntry => !!e)
}

/** `appears` and `located`, from the scenes' fields. */
function sceneFacts(d: StoryData, type: 'appears' | 'located'): Fact[] {
  const out: Fact[] = []
  for (const s of lookups(d).scenes) {
    const m = s.meta
    if (type === 'appears') {
      const seen = new Set<string>()
      const add = (list: StoryEntry[], role: string) => {
        for (const e of list) {
          if (seen.has(e.id)) continue
          seen.add(e.id)
          out.push({
            subject: e.id,
            type,
            value: role,
            from: s.id,
            scene: s.id,
            state: 'kept',
            by: 'shiro',
            derived: true,
          })
        }
      }
      add(entriesIn(d, m.pov), 'pov')
      add(entriesIn(d, m.cast), 'cast')
      add(entriesIn(d, m.mentioned), 'mentioned')
    } else {
      const place = entriesIn(d, m.location)[0]
      if (!place) continue
      const cast = [...entriesIn(d, m.pov), ...entriesIn(d, m.cast)]
      const seen = new Set<string>()
      for (const e of cast) {
        if (seen.has(e.id)) continue
        seen.add(e.id)
        out.push({
          subject: e.id,
          type,
          value: `entry:${place.id}`,
          from: s.id,
          scene: s.id,
          state: 'kept',
          by: 'shiro',
          derived: true,
        })
      }
    }
  }
  return out
}

/**
 * Whole years from `born` to a scene's story time (18.2): ISO dates, or dates in the book's
 * calendar. Null when either is missing or they are not the same kind of time.
 */
function yearsBetween(d: StoryData, born: unknown, scene: string): number | null {
  const b = timeOf(d, born)
  const a = lookups(d).time(scene)
  if (!b || !a || b.kind !== a.kind || b.kind === 'day') return null
  // A plugin's calendar gives no years.
  if (b.kind === 'calendar' && d.index.calendar?.engine) return null
  const parts = (t: StoryTime) => {
    if (t.kind === 'calendar') {
      const c = fromMinutes(d.index.calendar!, t.start)
      return { y: c.year, m: c.month, day: c.day }
    }
    const x = new Date(t.start * 60000)
    return { y: x.getUTCFullYear(), m: x.getUTCMonth(), day: x.getUTCDate() }
  }
  const x = parts(b)
  const y = parts(a)
  let years = y.y - x.y
  if (y.m < x.m || (y.m === x.m && y.day < x.day)) years--
  return years
}

/** Whether an entry is alive at a scene (7.5): not from where `life` means dead or `died` is reached. */
export function aliveAt(d: StoryData, e: StoryEntry, scene: string | null): boolean {
  const status = factAtPosition(
    e.data.life,
    scene,
    { index: d.index, order: 'story' },
    factTypeOf(d.types, 'life', e.kind),
  )
  if (meansDead(status.value)) return false
  const died = e.data.died
  if (died !== undefined && died !== null && died !== '' && died !== false) {
    const dt = timeOf(d, died)
    const st = scene ? lookups(d).time(scene) : null
    if (dt && st && dt.kind === st.kind) return st.start < dt.start
    // A death without a story time can't be placed in a scene: only "now" knows it.
    if (!scene) return false
  }
  return true
}

/** Every fact of a type (or of every type), kept, found and derived. */
export function factsOf(d: StoryData, type?: string): Fact[] {
  if (type === 'appears' || type === 'located') return sceneFacts(d, type)
  if (type === 'alive' || type === 'age') {
    const out: Fact[] = []
    // Who is in each scene, worked out once: asked again for each entry, a long book with a
    // large cast took seconds on every change.
    const present = lookups(d).scenes.map((s) => ({
      s,
      ids: new Set(
        entriesIn(d, [s.meta.pov, ...(Array.isArray(s.meta.cast) ? s.meta.cast : [])]).map(
          (x) => x.id,
        ),
      ),
    }))
    for (const e of d.entries)
      for (const { s, ids } of present) {
        if (!ids.has(e.id)) continue
        if (type === 'alive')
          out.push({
            subject: e.id,
            type,
            value: aliveAt(d, e, s.id),
            from: s.id,
            scene: s.id,
            state: 'kept',
            by: 'shiro',
            derived: true,
          })
        else {
          if (e.data.age !== undefined && e.data.age !== '') continue
          const y = yearsBetween(d, e.data.born, s.id)
          if (y !== null)
            out.push({
              subject: e.id,
              type,
              value: y,
              from: s.id,
              scene: s.id,
              state: 'kept',
              by: 'shiro',
              derived: true,
            })
        }
      }
    if (type === 'age') out.push(...keptFacts(d, 'age'), ...ledgerFacts(d, 'age'))
    return out
  }
  return [...keptFacts(d, type), ...ledgerFacts(d, type)]
}

/** An entry's field as of a position, in its fact type's order. */
export function entryValueAt(d: StoryData, e: StoryEntry, key: string, at: string | null): unknown {
  if (key === 'alive') return aliveAt(d, e, at)
  if (key === 'age' && (e.data.age === undefined || e.data.age === '')) {
    return at && lookups(d).scene.has(at) ? yearsBetween(d, e.data.born, at) : null
  }
  const t = factTypeOf(d.types, key, e.kind)
  return normalizeValue(d, factAtPosition(e.data[key], at, { index: d.index }, t).value)
}

/**
 * The values of a fact that hold for one entry at a scene, kept and found alike, in the type's
 * order: a value from an earlier scene that no reading has ended (`until`) at or before this one.
 * A fact that starts in this very scene does not count yet: it happens here. A type with one value
 * gives only the latest.
 */
export function heldAt(
  d: StoryData,
  type: string,
  subject: string,
  scene: string,
  order?: OrderKind,
): Fact[] {
  const t = factTypeOf(d.types, type)
  const o = lookups(d).order(order ?? t.order)
  const here = o.rank(scene)
  if (here === null) return []
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(normalizeValue(d, a)).toLowerCase() ===
    JSON.stringify(normalizeValue(d, b)).toLowerCase()
  const all = factsOf(d, type).filter((f) => f.subject === subject)
  const rankOf = (p: string | undefined) => (p ? o.rank(p) : -Infinity)
  const held = all.filter((f) => {
    const from = rankOf(f.from)
    if (from === null || from >= here) return false
    const until = f.until ? o.rank(f.until) : null
    if (until !== null && until <= here) return false
    // Ended by a later reading of the same value with `until` (a wound that heals).
    return !all.some((g) => {
      if (g === f || !g.until || !same(g.value, f.value)) return false
      const end = o.rank(g.until)
      const gFrom = rankOf(g.from)
      return end !== null && end <= here && gFrom !== null && gFrom >= from
    })
  })
  if (t.many) return held
  const latest = held.sort((a, b) => (rankOf(b.from) ?? 0) - (rankOf(a.from) ?? 0))[0]
  return latest ? [latest] : []
}
