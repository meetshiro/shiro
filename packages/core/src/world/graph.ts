import { join } from '../vault/fs'
import { linkTarget } from '../meta'
import type { EntryKind } from './kinds'
import {
  inverseOf,
  relationTypeOf,
  sameRelation,
  type RelationType,
  type RelationVocab,
} from './relations'
import type { Entry, Relation, World } from './world'

/**
 * The relationship map (spec 6.10, World Map mode): characters and groups as nodes, their
 * relations as labelled edges. Positions the writer arranges are kept in `<World>/.map.json`.
 */
export interface MapNode {
  id: string
  name: string
  kind: EntryKind
}

export interface MapEdge {
  from: string
  to: string
  /** The label as `from` names it. */
  kind: string
  /** Its type in the World's vocabulary (17.1). */
  type: RelationType
  /** How it is drawn: the family of its type. */
  line: RelationLine
  /** Both entries name the relation (or its inverse): drawn once. */
  mutual: boolean
  /** The label as `to` names it, when it differs ("child of" for "mother of"). */
  back?: string
  /** The position it holds from, and the one it ends at (17.2). */
  since?: string
  until?: string
}

export interface RelationMap {
  nodes: MapNode[]
  edges: MapEdge[]
  /** Relationship kinds in use, for the filter. */
  kinds: string[]
  /**
   * Each group on the map with its members and leaders: a `member`, `leads` or `serves` relation
   * between a person and the group, or the group's `members` field.
   */
  groups: { id: string; members: string[]; leaders: string[] }[]
}

/**
 * The families a relation type is drawn in (docs/world/relationship-map.md): each has its own
 * colour and dash, and its own chip in the filter.
 */
export const RELATION_LINES = ['kin', 'love', 'allies', 'enemies', 'groups', 'other'] as const
export type RelationLine = (typeof RELATION_LINES)[number]

export function lineOf(type: RelationType): RelationLine {
  switch (type) {
    case 'parent':
    case 'child':
    case 'sibling':
      return 'kin'
    case 'spouse':
    case 'partner':
      return 'love'
    case 'ally':
      return 'allies'
    case 'enemy':
      return 'enemies'
    case 'member':
    case 'leads':
    case 'serves':
      return 'groups'
    default:
      return 'other'
  }
}

export const MAP_KINDS: EntryKind[] = ['character', 'group']

export interface MapOptions {
  /** The manuscript order, by scene id, and the index of the scene on the slider. */
  scenes?: string[]
  at?: number
  /**
   * Ranks positions (scene ids, `book:<id>`) in reading order across the series, with `now` the
   * rank of the point the map is shown as of. It wins over `scenes` and `at` when given.
   */
  rank?: (position: string) => number | null
  now?: number | null
  vocab?: RelationVocab | null
}

/**
 * The map as of a point in the story: relations that start later, or have ended, are left out.
 * "mother of" on one side and "child of" on the other are one edge.
 */
export function relationMap(world: World, opts: MapOptions = {}): RelationMap {
  const nodes = world.list().filter((e) => MAP_KINDS.includes(e.kind))
  const ids = new Set(nodes.map((n) => n.id))
  const edges: MapEdge[] = []
  const vocab = opts.vocab ?? null
  const rankOf = (p?: string): number | null => {
    if (!p) return null
    if (opts.rank) return opts.rank(p)
    if (!opts.scenes) return null
    const i = opts.scenes.indexOf(p)
    return i < 0 ? null : i
  }
  const now = opts.rank ? (opts.now ?? null) : opts.scenes && opts.at !== undefined ? opts.at : null
  const visible = (r: Relation) => {
    if (now === null) return true
    const f = rankOf(r.from)
    if (f !== null && f > now) return false
    const u = rankOf(r.until)
    return u === null || u > now
  }
  for (const e of nodes)
    for (const r of e.relations) {
      const other = world.find(r.to)
      if (!other || !ids.has(other.id) || other.id === e.id || !visible(r)) continue
      const back = edges.find(
        (x) => x.from === other.id && x.to === e.id && sameRelation(vocab, x.kind, r.kind),
      )
      if (back) {
        back.mutual = true
        if (back.kind.toLowerCase() !== r.kind.toLowerCase()) back.back = r.kind
      } else if (!edges.some((x) => x.from === e.id && x.to === other.id && x.kind === r.kind)) {
        const inverse = inverseOf(vocab, r.kind)
        const type = relationTypeOf(vocab, r.kind)
        edges.push({
          from: e.id,
          to: other.id,
          kind: r.kind,
          type,
          line: lineOf(type),
          mutual: false,
          ...(inverse && inverse.toLowerCase() !== r.kind.toLowerCase() ? { back: inverse } : {}),
          ...(r.from ? { since: r.from } : {}),
          ...(r.until ? { until: r.until } : {}),
        })
      }
    }
  const kindOf = new Map(nodes.map((n) => [n.id, n.kind]))
  const groups = nodes
    .filter((n) => n.kind === 'group')
    .map((g) => {
      const members = new Set<string>()
      const leaders = new Set<string>()
      const listed = Array.isArray(g.data.members) ? g.data.members : []
      for (const m of listed) {
        const name = linkTarget(m)
        const who = name ? world.find(name) : undefined
        if (who && ids.has(who.id) && who.id !== g.id) members.add(who.id)
      }
      for (const x of edges) {
        if (x.line !== 'groups') continue
        const person = x.to === g.id ? x.from : x.from === g.id ? x.to : null
        if (!person || kindOf.get(person) === 'group') continue
        members.add(person)
        if (x.type === 'leads' && x.from === person) leaders.add(person)
      }
      return { id: g.id, members: [...members], leaders: [...leaders] }
    })
  return {
    nodes: nodes.map((n) => ({ id: n.id, name: n.name, kind: n.kind })),
    edges,
    kinds: [...new Set(edges.map((e) => e.kind).filter(Boolean))].sort(),
    groups,
  }
}

// ---------------------------------------------------------------- the family tree (17.3)

export interface TreePerson {
  id: string
  name: string
  generation: number
  x: number
  y: number
  /** Whether the person has children on the tree, so the branch can fold. */
  parent: boolean
  folded: boolean
}

export interface FamilyTree {
  people: TreePerson[]
  /** Spouses and partners side by side, with a line between them. */
  couples: { a: string; b: string; type: 'spouse' | 'partner' }[]
  /** An unknown parent: an empty slot beside the one parent the tree knows. */
  slots: { id: string; beside: string; x: number; y: number }[]
  /** From a parent (or the middle of a couple) down to a child. */
  links: {
    from: { x: number; y: number }
    to: string
    x1: number
    y1: number
    x2: number
    y2: number
  }[]
  width: number
  height: number
}

export interface TreeOptions {
  /** People not on the tree as of the point shown: born later, by book or story time. */
  hide?: Set<string>
  /** Sorts siblings: a rank for each person's `born`, earlier first; unknown last. */
  born?: (id: string) => number | null
  /** People whose descendants are folded away. */
  folded?: Set<string>
  spacing?: { x: number; y: number }
}

/**
 * Generations in rows from `parent` and `child` relations (17.3): spouses and partners side by
 * side, siblings ordered by `born` when known, an empty slot for a parent the tree does not know.
 * Only people with a family relation are on it.
 */
export function familyTree(map: RelationMap, opts: TreeOptions = {}): FamilyTree {
  const hide = opts.hide ?? new Set<string>()
  const gapX = opts.spacing?.x ?? 120
  const gapY = opts.spacing?.y ?? 110
  const people = new Map(map.nodes.filter((n) => n.kind === 'character').map((n) => [n.id, n]))
  for (const id of hide) people.delete(id)
  const parents = new Map<string, Set<string>>()
  const partners = new Map<string, { id: string; type: 'spouse' | 'partner' }[]>()
  const siblings = new Map<string, Set<string>>()
  const add = <T>(m: Map<string, Set<T>>, k: string, v: T) => {
    const s = m.get(k) ?? new Set<T>()
    s.add(v)
    m.set(k, s)
  }
  for (const e of map.edges) {
    if (!people.has(e.from) || !people.has(e.to)) continue
    if (e.type === 'parent') add(parents, e.to, e.from)
    else if (e.type === 'child') add(parents, e.from, e.to)
    else if (e.type === 'spouse' || e.type === 'partner') {
      const a = partners.get(e.from) ?? []
      if (!a.some((x) => x.id === e.to)) a.push({ id: e.to, type: e.type })
      partners.set(e.from, a)
      const b = partners.get(e.to) ?? []
      if (!b.some((x) => x.id === e.from)) b.push({ id: e.from, type: e.type })
      partners.set(e.to, b)
    } else if (e.type === 'sibling') {
      add(siblings, e.from, e.to)
      add(siblings, e.to, e.from)
    }
  }
  const childrenOf = new Map<string, Set<string>>()
  for (const [child, ps] of parents) for (const p of ps) add(childrenOf, p, child)
  // Folded branches: their descendants leave the tree.
  const gone = new Set<string>()
  const fold = (id: string) => {
    for (const c of childrenOf.get(id) ?? []) {
      if (gone.has(c)) continue
      gone.add(c)
      fold(c)
    }
  }
  for (const id of opts.folded ?? []) fold(id)
  const onTree = [...people.keys()].filter(
    (id) =>
      !gone.has(id) &&
      (parents.has(id) || childrenOf.has(id) || partners.has(id) || siblings.has(id)),
  )
  const on = new Set(onTree)
  // Generations: a child is one row below its lowest parent; partners and siblings share a row.
  const gen = new Map(onTree.map((id) => [id, 0]))
  for (let pass = 0; pass < onTree.length + 2; pass++) {
    let moved = false
    for (const id of onTree) {
      let g = gen.get(id)!
      for (const p of parents.get(id) ?? []) if (on.has(p)) g = Math.max(g, gen.get(p)! + 1)
      for (const x of partners.get(id) ?? []) if (on.has(x.id)) g = Math.max(g, gen.get(x.id)!)
      for (const x of siblings.get(id) ?? []) if (on.has(x)) g = Math.max(g, gen.get(x)!)
      if (g !== gen.get(id)) {
        gen.set(id, g)
        moved = true
      }
    }
    if (!moved) break
  }
  const born = (id: string) => opts.born?.(id) ?? Infinity
  const name = (id: string) => people.get(id)?.name ?? id
  const bySibling = (a: string, b: string) => born(a) - born(b) || name(a).localeCompare(name(b))
  const x = new Map<string, number>()
  const rows = Math.max(0, ...gen.values()) + 1
  const slots: FamilyTree['slots'] = []
  for (let g = 0; g < rows; g++) {
    const row = onTree.filter((id) => gen.get(id) === g)
    // Units: a person with their partners beside them.
    const units: string[][] = []
    const placed = new Set<string>()
    const anchor = (id: string) => {
      const ps = [...(parents.get(id) ?? [])].filter((p) => x.has(p))
      return ps.length ? ps.reduce((n, p) => n + x.get(p)!, 0) / ps.length : null
    }
    const ordered = [...row].sort((a, b) => {
      const xa = anchor(a)
      const xb = anchor(b)
      if (xa !== null && xb !== null && xa !== xb) return xa - xb
      if (xa === null && xb !== null) return 1
      if (xb === null && xa !== null) return -1
      return bySibling(a, b)
    })
    for (const id of ordered) {
      if (placed.has(id)) continue
      const unit = [id]
      placed.add(id)
      for (const p of partners.get(id) ?? [])
        if (on.has(p.id) && gen.get(p.id) === g && !placed.has(p.id)) {
          unit.push(p.id)
          placed.add(p.id)
        }
      units.push(unit)
    }
    let cursor = 0
    for (const unit of units) {
      // A unit sits under its parents when there is room.
      const want = anchor(unit[0]!)
      const width = (unit.length - 1) * gapX
      const start = want === null ? cursor : Math.max(cursor, want - width / 2)
      unit.forEach((id, i) => x.set(id, start + i * gapX))
      cursor = start + width + gapX
      // One known parent and no partner of theirs on the tree: an empty slot beside them.
      for (const id of unit) {
        const ps = [...(parents.get(id) ?? [])].filter((p) => on.has(p))
        if (ps.length !== 1) continue
        const p = ps[0]!
        if ((partners.get(p) ?? []).some((q) => on.has(q.id))) continue
        if (slots.some((s) => s.beside === p)) continue
        slots.push({ id: `slot:${p}`, beside: p, x: 0, y: 0 })
      }
    }
  }
  // Slots go to the right of their parent, pushing nothing: they sit in the gap.
  for (const s of slots) {
    s.x = x.get(s.beside)! + gapX / 2
    s.y = gen.get(s.beside)! * gapY
  }
  const minX = Math.min(0, ...x.values())
  const shift = -minX + gapX / 2
  const out: TreePerson[] = onTree.map((id) => ({
    id,
    name: name(id),
    generation: gen.get(id)!,
    x: x.get(id)! + shift,
    y: gen.get(id)! * gapY + gapY / 2,
    parent: (childrenOf.get(id)?.size ?? 0) > 0,
    folded: !!opts.folded?.has(id),
  }))
  for (const s of slots) {
    s.x += shift
    s.y += gapY / 2
  }
  const at = new Map(out.map((p) => [p.id, p]))
  const couples: FamilyTree['couples'] = []
  for (const [a, list] of partners)
    for (const p of list)
      if (a < p.id && at.has(a) && at.has(p.id)) couples.push({ a, b: p.id, type: p.type })
  const links: FamilyTree['links'] = []
  for (const child of out) {
    const ps = [...(parents.get(child.id) ?? [])].filter((p) => at.has(p))
    if (!ps.length) continue
    const slot = ps.length === 1 ? slots.find((s) => s.beside === ps[0]) : undefined
    const xs = ps.map((p) => at.get(p)!.x)
    const top = at.get(ps[0]!)!.y
    const fromX = slot ? (xs[0]! + slot.x) / 2 : xs.reduce((n, v) => n + v, 0) / xs.length
    links.push({
      from: { x: fromX, y: top },
      to: child.id,
      x1: fromX,
      y1: top,
      x2: child.x,
      y2: child.y,
    })
  }
  const width = Math.max(
    gapX,
    ...out.map((p) => p.x + gapX / 2),
    ...slots.map((s) => s.x + gapX / 2),
  )
  return { people: out, couples, slots, links, width, height: rows * gapY }
}

export type Positions = Record<string, { x: number; y: number }>

/**
 * Places nodes with a small force layout (springs on edges, repulsion between nodes), starting
 * from a circle so the result is the same each time. Saved positions stay where they are.
 */
export function layoutMap(
  map: RelationMap,
  saved: Positions = {},
  size = { width: 640, height: 440 },
  iterations = 240,
): Positions {
  const n = map.nodes.length
  const pos: Positions = {}
  const cx = size.width / 2
  const cy = size.height / 2
  const r = Math.min(size.width, size.height) * 0.38
  map.nodes.forEach((node, i) => {
    pos[node.id] = saved[node.id]
      ? { ...saved[node.id]! }
      : {
          x: cx + r * Math.cos((2 * Math.PI * i) / Math.max(1, n)),
          y: cy + r * Math.sin((2 * Math.PI * i) / Math.max(1, n)),
        }
  })
  const free = map.nodes.filter((x) => !saved[x.id]).map((x) => x.id)
  if (!free.length) return pos
  const k = Math.sqrt((size.width * size.height) / Math.max(1, n)) * 0.6
  let temp = size.width / 10
  for (let it = 0; it < iterations; it++) {
    const disp: Positions = Object.fromEntries(map.nodes.map((x) => [x.id, { x: 0, y: 0 }]))
    for (const a of map.nodes)
      for (const b of map.nodes) {
        if (a.id === b.id) continue
        const dx = pos[a.id]!.x - pos[b.id]!.x
        const dy = pos[a.id]!.y - pos[b.id]!.y
        const d = Math.max(0.01, Math.hypot(dx, dy))
        const f = (k * k) / d
        disp[a.id]!.x += (dx / d) * f
        disp[a.id]!.y += (dy / d) * f
      }
    for (const e of map.edges) {
      const dx = pos[e.from]!.x - pos[e.to]!.x
      const dy = pos[e.from]!.y - pos[e.to]!.y
      const d = Math.max(0.01, Math.hypot(dx, dy))
      const f = (d * d) / k
      disp[e.from]!.x -= (dx / d) * f
      disp[e.from]!.y -= (dy / d) * f
      disp[e.to]!.x += (dx / d) * f
      disp[e.to]!.y += (dy / d) * f
    }
    // A light pull to the centre keeps nodes without relations off the edges.
    for (const id of free) {
      disp[id]!.x += (cx - pos[id]!.x) * 0.6
      disp[id]!.y += (cy - pos[id]!.y) * 0.6
    }
    for (const id of free) {
      const d = disp[id]!
      const len = Math.max(0.01, Math.hypot(d.x, d.y))
      const p = pos[id]!
      p.x = Math.min(size.width - 60, Math.max(60, p.x + (d.x / len) * Math.min(len, temp)))
      p.y = Math.min(size.height - 50, Math.max(30, p.y + (d.y / len) * Math.min(len, temp)))
    }
    temp *= 0.98
  }
  for (const id of free) {
    pos[id]!.x = Math.round(pos[id]!.x)
    pos[id]!.y = Math.round(pos[id]!.y)
  }
  return pos
}

const mapFile = (w: World) => join(w.root, '.map.json')

export async function readMapPositions(w: World): Promise<Positions> {
  try {
    if (!(await w.fs.exists(mapFile(w)))) return {}
    const v = JSON.parse(await w.fs.read(mapFile(w))) as { positions?: Positions }
    return v.positions ?? {}
  } catch {
    return {}
  }
}

export async function saveMapPositions(w: World, positions: Positions) {
  const was = await readMapState(w)
  await saveMapState(w, { ...was, positions })
}

/**
 * Everything `.map.json` keeps: the positions the writer arranged, and the pairs kept out of
 * suggestions, each as the two ids sorted and joined by `|`.
 */
export interface MapState {
  positions: Positions
  dismissed: string[]
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

export async function readMapState(w: World): Promise<MapState> {
  try {
    if (!(await w.fs.exists(mapFile(w)))) return { positions: {}, dismissed: [] }
    const v = JSON.parse(await w.fs.read(mapFile(w))) as Partial<MapState>
    return {
      positions: v.positions && typeof v.positions === 'object' ? v.positions : {},
      dismissed: Array.isArray(v.dismissed)
        ? v.dismissed.filter((x): x is string => typeof x === 'string')
        : [],
    }
  } catch {
    return { positions: {}, dismissed: [] }
  }
}

export async function saveMapState(w: World, state: MapState) {
  const out: Partial<MapState> = { positions: state.positions }
  if (state.dismissed.length) out.dismissed = [...new Set(state.dismissed)].sort()
  await w.fs.write(mapFile(w), `${JSON.stringify(out, null, 2)}\n`)
}

/** Adds a relation on `from`, written the way entries store them: `{ to: "[[Name]]", kind }`. */
export async function addRelation(
  w: World,
  from: Entry,
  to: Entry,
  kind: string,
  since?: string,
  until?: string,
) {
  const raw = Array.isArray(from.data.relations) ? [...(from.data.relations as unknown[])] : []
  raw.push({
    to: `[[${to.name}]]`,
    kind: kind.trim(),
    ...(since ? { from: since } : {}),
    ...(until ? { until } : {}),
  })
  return w.update(from.id, { relations: raw })
}

/** Removes the relations from `from` to `to` of that kind. */
export async function removeRelation(w: World, from: Entry, to: Entry, kind: string) {
  const raw = Array.isArray(from.data.relations) ? (from.data.relations as unknown[]) : []
  const keep = raw.filter((r) => {
    const o = (r ?? {}) as { to?: unknown; kind?: unknown }
    const name = typeof o.to === 'string' ? o.to.replace(/^\[\[|\]\]$/g, '') : ''
    return !(w.find(name)?.id === to.id && (o.kind ?? '') === kind)
  })
  return w.update(from.id, { relations: keep.length ? keep : undefined })
}
