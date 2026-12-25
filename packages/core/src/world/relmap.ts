import { findMentions, type MentionMatcher } from './mentions'
import { pairKey, type MapEdge, type Positions, type RelationMap } from './graph'

/**
 * What the relationship map reads from the manuscript (docs/world/relationship-map.md): who is in
 * each scene, the scenes two people share, the pairs the map has not named, what begins and ends
 * at each scene, and the checks on relations that cannot both be true.
 */

export interface PresenceScene {
  id: string
  meta: Record<string, unknown>
  body: string
}

/**
 * For each entry, the scenes it is in, in the order given: the scene's POV, its cast, or its text
 * naming it. `resolve` turns a name from a scene field into an entry id.
 */
export function scenePresence(
  scenes: PresenceScene[],
  matcher: MentionMatcher,
  resolve: (name: string) => string | null,
): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const names = (v: unknown) =>
    (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).filter(
      (x): x is string => typeof x === 'string',
    )
  for (const s of scenes) {
    const here = new Set<string>()
    for (const n of [...names(s.meta.pov), ...names(s.meta.cast)]) {
      const id = resolve(n)
      if (id) here.add(id)
    }
    for (const m of findMentions(s.body, matcher)) here.add(m.id)
    for (const id of here) {
      const list = out.get(id)
      if (list) list.push(s.id)
      else out.set(id, [s.id])
    }
  }
  return out
}

/** The scenes both are in, in the order of `a`'s. */
export function sharedScenes(presence: Map<string, string[]>, a: string, b: string): string[] {
  const other = new Set(presence.get(b) ?? [])
  return (presence.get(a) ?? []).filter((s) => other.has(s))
}

export interface RelationSuggestion {
  a: string
  b: string
  scenes: string[]
}

/**
 * Two characters on the map who share at least `min` scenes and have no relationship, most
 * scenes first. Pairs the writer said are not related are left out.
 */
export function relationSuggestions(
  map: RelationMap,
  presence: Map<string, string[]>,
  opts: { min?: number; max?: number; dismissed?: Iterable<string>; related?: MapEdge[] } = {},
): RelationSuggestion[] {
  const min = opts.min ?? 3
  const max = opts.max ?? 5
  const dismissed = new Set(opts.dismissed ?? [])
  const related = new Set((opts.related ?? map.edges).map((e) => pairKey(e.from, e.to)))
  const people = map.nodes.filter((n) => n.kind === 'character').map((n) => n.id)
  const out: RelationSuggestion[] = []
  for (let i = 0; i < people.length; i++)
    for (let j = i + 1; j < people.length; j++) {
      const a = people[i]!
      const b = people[j]!
      const key = pairKey(a, b)
      if (related.has(key) || dismissed.has(key)) continue
      const scenes = sharedScenes(presence, a, b)
      if (scenes.length >= min) out.push({ a, b, scenes })
    }
  return out.sort((x, y) => y.scenes.length - x.scenes.length).slice(0, max)
}

export interface RelationCheck {
  kind: 'born' | 'span'
  /** The relation's ends as the map draws it. */
  from: string
  to: string
  edge: MapEdge
  /** For `born`: the parent and the child. */
  parent?: string
  child?: string
}

/**
 * Relations that cannot be true as written: a parent born after their child (both `born` known),
 * or a relation that ends at or before the position it begins at.
 */
export function relationChecks(
  edges: MapEdge[],
  opts: {
    /** When someone was born, on a scale: story time and reading order are never compared. */
    born?: (id: string) => { scale: string; value: number } | null
    rank?: (position: string) => number | null
  },
): RelationCheck[] {
  const out: RelationCheck[] = []
  for (const e of edges) {
    const pair =
      e.type === 'parent'
        ? { parent: e.from, child: e.to }
        : e.type === 'child'
          ? { parent: e.to, child: e.from }
          : null
    if (pair && opts.born) {
      const p = opts.born(pair.parent)
      const c = opts.born(pair.child)
      if (p && c && p.scale === c.scale && p.value >= c.value)
        out.push({ kind: 'born', from: e.from, to: e.to, edge: e, ...pair })
    }
    if (e.since && e.until && opts.rank) {
      const f = opts.rank(e.since)
      const u = opts.rank(e.until)
      if (f !== null && u !== null && u <= f)
        out.push({ kind: 'span', from: e.from, to: e.to, edge: e })
    }
  }
  return out
}

export interface SceneChanges {
  began: MapEdge[]
  ended: MapEdge[]
}

/**
 * What begins and ends at each scene of a book: a relation's `from` or `until` falls on the first
 * scene at or after its position. Positions before the book's first scene or after its last are
 * not in this book. `scenes` are the book's, in order, with their ranks in reading order.
 */
export function changesByScene(
  edges: MapEdge[],
  scenes: { id: string; rank: number | null }[],
  rank: (position: string) => number | null,
): Map<string, SceneChanges> {
  const ranked = scenes.filter((s): s is { id: string; rank: number } => s.rank !== null)
  const out = new Map<string, SceneChanges>()
  // A book's start ranks just before its first scene (docs/analysis 4), so it falls on that scene.
  const at = (p?: string): string | null => {
    if (!p || !ranked.length) return null
    const r = rank(p)
    if (r === null || r < ranked[0]!.rank - 1 || r > ranked[ranked.length - 1]!.rank) return null
    return ranked.find((s) => s.rank >= r)?.id ?? null
  }
  const slot = (id: string) => {
    let c = out.get(id)
    if (!c) out.set(id, (c = { began: [], ended: [] }))
    return c
  }
  for (const e of edges) {
    const b = at(e.since)
    if (b) slot(b).began.push(e)
    const u = at(e.until)
    if (u) slot(u).ended.push(e)
  }
  return out
}

export type FocusDepth = 1 | 2 | 'all'

export interface FocusLayout {
  positions: Positions
  /** The focused person's people, then the people of their people, then everyone else. */
  near: string[]
  far: string[]
  rest: string[]
}

/**
 * Rings around one person: their people on the first ring, the people of their people on a
 * second (depth 2 and `all`), everyone else on the outer ring (`all` only). Each ring starts at
 * the top and goes clockwise, in the order given by `order` (busiest first, for instance).
 */
export function focusLayout(
  map: RelationMap,
  focus: string,
  opts: {
    depth?: FocusDepth
    width?: number
    height?: number
    edges?: MapEdge[]
    order?: (a: string, b: string) => number
  } = {},
): FocusLayout {
  const depth = opts.depth ?? 1
  const W = opts.width ?? 640
  const H = opts.height ?? 440
  const edges = opts.edges ?? map.edges
  const ids = new Set(map.nodes.map((n) => n.id))
  const neighbours = (id: string) => {
    const out = new Set<string>()
    for (const e of edges) {
      if (e.from === id && ids.has(e.to)) out.add(e.to)
      if (e.to === id && ids.has(e.from)) out.add(e.from)
    }
    out.delete(id)
    return out
  }
  const sort = (list: string[]) =>
    opts.order ? [...list].sort(opts.order) : [...list].sort((a, b) => a.localeCompare(b))
  const near = sort([...neighbours(focus)])
  const nearSet = new Set([focus, ...near])
  const farSet = new Set<string>()
  if (depth !== 1)
    for (const n of near) for (const m of neighbours(n)) if (!nearSet.has(m)) farSet.add(m)
  const far = sort([...farSet])
  const rest =
    depth === 'all'
      ? sort(map.nodes.map((n) => n.id).filter((id) => !nearSet.has(id) && !farSet.has(id)))
      : []
  const cx = W / 2
  const cy = H / 2
  const rings: string[][] = [near, far, rest].filter((r) => r.length)
  const positions: Positions = { [focus]: { x: Math.round(cx), y: Math.round(cy) } }
  const outer = rings.length
  rings.forEach((ring, i) => {
    // Rings share the space out to the edges, the first one never too close to the middle.
    const f = outer === 1 ? 1 : 0.5 + (0.5 * i) / (outer - 1)
    const rx = (W / 2 - 70) * f
    const ry = (H / 2 - 50) * f
    // An outer ring starts half a step round, so its people sit between those of the inner one.
    const offset = i % 2 ? Math.PI / Math.max(1, ring.length) : 0
    ring.forEach((id, k) => {
      const a = -Math.PI / 2 + offset + (2 * Math.PI * k) / ring.length
      positions[id] = { x: Math.round(cx + rx * Math.cos(a)), y: Math.round(cy + ry * Math.sin(a)) }
    })
  })
  return { positions, near, far, rest }
}

export interface GridCell {
  /** What the row's person is to the column's, as the row names it. */
  label: string
  edge: MapEdge
  /** The label is the other side's, read backwards: the column names the row. */
  reverse: boolean
}

/**
 * Who is what to whom, row by column: for each pair the label the row's person carries towards
 * the column's. A relation only the column names, with no wording for the other side, is given as
 * the column's label, read backwards.
 */
export function relationGrid(
  edges: MapEdge[],
  order: string[],
  /** The other side's wording of a label, from the vocabulary: "rival of" for "rival of". */
  inverse?: (kind: string) => string | null,
): Map<string, Map<string, GridCell[]>> {
  const out = new Map<string, Map<string, GridCell[]>>(order.map((id) => [id, new Map()]))
  const put = (row: string, col: string, cell: GridCell) => {
    const r = out.get(row)
    if (!r || !out.has(col)) return
    const list = r.get(col)
    if (list) list.push(cell)
    else r.set(col, [cell])
  }
  for (const e of edges) {
    put(e.from, e.to, { label: e.kind, edge: e, reverse: false })
    if (e.mutual && !e.back) put(e.to, e.from, { label: e.kind, edge: e, reverse: false })
    else if (e.back) put(e.to, e.from, { label: e.back, edge: e, reverse: false })
    else {
      const back = inverse?.(e.kind)
      if (back) put(e.to, e.from, { label: back, edge: e, reverse: false })
      else put(e.to, e.from, { label: e.kind, edge: e, reverse: true })
    }
  }
  return out
}

export interface RelationSentence {
  from: string | null
  to: string | null
  kind: string
  /** A name at the end the World does not know: a new character to make. */
  newName?: string
}

export interface SentenceEntry {
  id: string
  name: string
  aliases: string[]
}

const fold = (s: string) => s.normalize('NFC').toLowerCase()

/**
 * Reads "Mara is mentor of Old Pell", or "mentor of Pell" with `focus` as the subject, into the
 * two people and the label. Names are read as the World reads them: a name, an alias, or a first
 * name only one entry has. A capitalised name at the end that no entry has is `newName`.
 */
export function parseRelationSentence(
  text: string,
  entries: SentenceEntry[],
  focus?: string | null,
): RelationSentence | null {
  const src = text.trim().replace(/\s+/g, ' ')
  if (!src) return null
  const names: { text: string; id: string }[] = []
  const firsts = new Map<string, string[]>()
  for (const e of entries) {
    for (const n of [e.name, ...e.aliases]) if (n.trim()) names.push({ text: n.trim(), id: e.id })
    const first = e.name.trim().split(' ')[0]
    if (first && first !== e.name.trim())
      firsts.set(fold(first), [...(firsts.get(fold(first)) ?? []), e.id])
  }
  for (const [first, ids] of firsts)
    if (ids.length === 1 && !names.some((n) => fold(n.text) === first))
      names.push({ text: entries.find((e) => e.id === ids[0])!.name.split(' ')[0]!, id: ids[0]! })
  names.sort((a, b) => b.text.length - a.text.length)
  const boundary = (s: string, at: number) =>
    at <= 0 || at >= s.length || !/[\p{L}\p{M}\p{N}]/u.test(s[at]!)
  const atStart = (s: string) =>
    names.find((n) => fold(s).startsWith(fold(n.text)) && boundary(s, n.text.length))
  const atEnd = (s: string) =>
    names.find((n) => fold(s).endsWith(fold(n.text)) && boundary(s, s.length - n.text.length - 1))
  // A name alone says nobody's relationship.
  if (names.some((n) => fold(n.text) === fold(src))) return null
  let rest = src
  const head = atStart(rest)
  const from = head && rest.length > head.text.length ? head.id : (focus ?? null)
  if (head && rest.length > head.text.length) rest = rest.slice(head.text.length).trim()
  rest = rest.replace(/^(is|was|est|était)\s+/i, '')
  let to: string | null = null
  let newName: string | undefined
  const tail = atEnd(rest)
  if (tail && rest.length > tail.text.length) {
    to = tail.id
    rest = rest.slice(0, rest.length - tail.text.length).trim()
  } else {
    const m = /(?:^|\s)((?:\p{Lu}[\p{L}'’-]*)(?:\s+\p{Lu}[\p{L}'’-]*)*)$/u.exec(rest)
    if (m && m.index + m[0].length === rest.length && m[0].trim() !== rest.trim()) {
      newName = m[1]!
      rest = rest.slice(0, m.index).trim()
    }
  }
  const kind = rest.replace(/[.,;:]+$/, '').trim()
  if (!kind) return null
  return { from, to, kind, ...(newName ? { newName } : {}) }
}
