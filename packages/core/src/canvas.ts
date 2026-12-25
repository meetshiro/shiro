import { parseFile } from './vault/frontmatter'
import { whiteboardFile, type Entry, type World } from './world/world'
import type { VaultFs } from './vault/fs'
import { newId } from './vault/ids'
import { trashFile } from './vault/trash'
import type { BinderNode, Vault } from './vault/vault'

/**
 * Whiteboards: freeform boards of scene cards, notes, World entries, images and arrows. Each is a
 * page of the World or Research (`World/Whiteboards/<name>.md`, `type: whiteboard`) whose cards
 * are a JSON Canvas file beside it (jsoncanvas.org, version 1.0), so Obsidian opens the same
 * board. Scenes, notes, entries and images are `file` nodes pointing at their path; Shiro adds
 * `shiroId`, the document's id, so a card follows its scene when the scene is renamed or moved.
 * Keys Shiro does not know are kept as they are.
 */
/** Where the Board kept its one canvas before whiteboards; `adoptBoardCanvas` moves it. */
export const BOARD_CANVAS = 'Board.canvas'

/** A preset colour (`'1'` to `'6'`: red, orange, yellow, green, cyan, purple) or `#rrggbb`. */
export type CanvasColor = string
export type CanvasSide = 'top' | 'right' | 'bottom' | 'left'

interface NodeBase {
  id: string
  x: number
  y: number
  width: number
  height: number
  color?: CanvasColor
  [key: string]: unknown
}
export interface CanvasTextNode extends NodeBase {
  type: 'text'
  /** Markdown. */
  text: string
}
export interface CanvasFileNode extends NodeBase {
  type: 'file'
  /** Path from the vault root. */
  file: string
  subpath?: string
  /** Shiro's id for the scene, note or entry, which survives renames and moves. */
  shiroId?: string
}
export interface CanvasLinkNode extends NodeBase {
  type: 'link'
  url: string
}
export interface CanvasGroupNode extends NodeBase {
  type: 'group'
  label?: string
}
export type CanvasNode = CanvasTextNode | CanvasFileNode | CanvasLinkNode | CanvasGroupNode

export interface CanvasEdge {
  id: string
  fromNode: string
  toNode: string
  fromSide?: CanvasSide
  toSide?: CanvasSide
  fromEnd?: 'none' | 'arrow'
  toEnd?: 'none' | 'arrow'
  color?: CanvasColor
  label?: string
  [key: string]: unknown
}

export interface JsonCanvas {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  [key: string]: unknown
}

export type Rect = Pick<NodeBase, 'x' | 'y' | 'width' | 'height'>

const TYPES = new Set(['text', 'file', 'link', 'group'])
const SIDES = new Set(['top', 'right', 'bottom', 'left'])
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i
const MD = /\.md$/i

export function emptyCanvas(): JsonCanvas {
  return { nodes: [], edges: [] }
}

/**
 * Reads a JSON Canvas leniently: nodes without an id, a known type or numeric bounds are left out,
 * and so are edges between nodes that are not there.
 */
export function parseCanvas(text: string): JsonCanvas {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return emptyCanvas()
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyCanvas()
  const { nodes: rawNodes, edges: rawEdges, ...rest } = raw as Record<string, unknown>
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
  const nodes: CanvasNode[] = []
  const seen = new Set<string>()
  for (const n of Array.isArray(rawNodes) ? rawNodes : []) {
    if (!n || typeof n !== 'object') continue
    const o = n as Record<string, unknown>
    if (typeof o.id !== 'string' || !o.id || seen.has(o.id) || !TYPES.has(o.type as string))
      continue
    if (!num(o.x) || !num(o.y) || !num(o.width) || !num(o.height)) continue
    if (o.type === 'text' && typeof o.text !== 'string') o.text = ''
    if (o.type === 'file' && typeof o.file !== 'string') continue
    if (o.type === 'link' && typeof o.url !== 'string') continue
    seen.add(o.id)
    nodes.push(o as CanvasNode)
  }
  const edges: CanvasEdge[] = []
  for (const e of Array.isArray(rawEdges) ? rawEdges : []) {
    if (!e || typeof e !== 'object') continue
    const o = e as Record<string, unknown>
    if (typeof o.id !== 'string' || !seen.has(o.fromNode as string)) continue
    if (!seen.has(o.toNode as string)) continue
    if (o.fromSide !== undefined && !SIDES.has(o.fromSide as string)) delete o.fromSide
    if (o.toSide !== undefined && !SIDES.has(o.toSide as string)) delete o.toSide
    edges.push(o as CanvasEdge)
  }
  return { nodes, edges, ...rest }
}

/** Writes a canvas the way Obsidian does, indented with tabs. */
export function serializeCanvas(c: JsonCanvas): string {
  return `${JSON.stringify(c, null, '\t')}\n`
}

/** The board's canvas, or an empty one when there is none yet or it cannot be read. */
export async function readCanvas(fs: VaultFs, path = BOARD_CANVAS): Promise<JsonCanvas> {
  if (!(await fs.exists(path))) return emptyCanvas()
  try {
    return parseCanvas(await fs.read(path))
  } catch {
    return emptyCanvas()
  }
}

export async function writeCanvas(fs: VaultFs, c: JsonCanvas, path = BOARD_CANVAS): Promise<void> {
  await fs.write(path, serializeCanvas(c))
}

/** A whiteboard's cards and arrows, from its own file in the World. */
export async function readWhiteboard(world: World, e: Entry): Promise<JsonCanvas> {
  return readCanvas(world.fs, whiteboardFile(e))
}

/** Writes a whiteboard's cards and arrows, and records the change in the book's history. */
export async function writeWhiteboard(world: World, e: Entry, c: JsonCanvas): Promise<void> {
  const path = whiteboardFile(e)
  let before = serializeCanvas(emptyCanvas())
  try {
    if (await world.fs.exists(path)) before = await world.fs.read(path)
  } catch {
    // Nothing to compare with: the whole canvas is the change.
  }
  const after = serializeCanvas(c)
  await world.fs.write(path, after)
  await world.history?.whiteboard(e.id, e.name, path, before, after)
}

/**
 * The Board had one canvas, `Board.canvas` at the book's root, before whiteboards were pages of
 * their own. Opening the book makes it a whiteboard named `name`, with the same cards and arrows,
 * and puts the old file in the trash. Paths on it already start where the World's do. Returns the
 * whiteboard, or null when there was nothing to move (an empty canvas only goes to the trash).
 */
export async function adoptBoardCanvas(
  fs: VaultFs,
  world: World,
  name: string,
): Promise<Entry | null> {
  if (!(await fs.exists(BOARD_CANVAS))) return null
  const text = await fs.read(BOARD_CANVAS)
  const c = parseCanvas(text)
  let made: Entry | null = null
  if (c.nodes.length || c.edges.length) {
    made = await world.create('whiteboard', name)
    await world.fs.write(whiteboardFile(made), text.endsWith('\n') ? text : `${text}\n`)
    // Only once the cards are safe in the whiteboard does the old file go.
    if ((await world.fs.read(whiteboardFile(made))).trim() !== text.trim()) return made
  }
  await trashFile(fs, BOARD_CANVAS)
  return made
}

const fold = (s: string) => s.trim().toLocaleLowerCase()

export function canvasNodeId(): string {
  return newId().replace(/-/g, '').slice(0, 16)
}

// ---------------------------------------------------------------- where cards point

/**
 * What a canvas's paths are read against. A book in a series or universe keeps its World in the
 * outermost folder, so its canvas's paths start there: `prefix` is the book's folder from that
 * root (`Salt and Silence`, or `Tide Keepers/Salt and Silence`), and Obsidian opened on the series
 * finds every card. A standalone book has no prefix.
 */
export interface CanvasScope {
  vault: Vault
  world?: World | null
  prefix?: string
}

/** A path in the book as the canvas writes it. */
export function canvasPath(scope: CanvasScope, vaultPath: string): string {
  return scope.prefix ? `${scope.prefix}/${vaultPath}` : vaultPath
}

/** Where a canvas path points: in the book, or in the series' or universe's own folder. */
export function resolvePath(
  scope: CanvasScope,
  file: string,
): { root: 'vault' | 'world'; path: string } {
  const p = scope.prefix
  if (p && file.startsWith(`${p}/`)) return { root: 'vault', path: file.slice(p.length + 1) }
  const shared = !!p && !!scope.world && scope.world.fs !== scope.vault.fs
  // Canvases written before the prefix, or by hand, may give the book's own paths.
  if (shared && !scope.vault.documents().some((d) => d.path === file))
    return { root: 'world', path: file }
  return { root: 'vault', path: file }
}

/** The canvas path of a file of the World (an entry, an image copied beside the whiteboards). */
export function worldPath(scope: CanvasScope, path: string): string {
  return scope.world && scope.world.fs !== scope.vault.fs ? path : canvasPath(scope, path)
}

/** The canvas path of a World entry. */
export function entryPath(scope: CanvasScope, e: Entry): string {
  return worldPath(scope, e.path)
}

export type CanvasItem =
  | { kind: 'doc'; node: BinderNode; subpath?: string }
  | { kind: 'entry'; entry: Entry }
  | { kind: 'image'; path: string; root: 'vault' | 'world' }
  /** A Markdown file outside the binder and the World, such as one written in Obsidian. */
  | { kind: 'markdown'; path: string; root: 'vault' | 'world'; subpath?: string }
  | { kind: 'missing'; path: string }
  | { kind: 'text' }
  | { kind: 'link' }
  | { kind: 'group' }

export function isImagePath(path: string): boolean {
  return IMAGE.test(path)
}

/** Lookups for many cards at once: one pass over the binder and the World, not one per card. */
class CanvasIndex {
  private docs = new Map<string, BinderNode>()
  private entries = new Map<string, Entry>()
  constructor(readonly scope: CanvasScope) {
    for (const d of scope.vault.documents()) this.docs.set(d.path, d)
    for (const e of scope.world?.list() ?? []) this.entries.set(e.path, e)
  }
  doc(n: CanvasFileNode): BinderNode | undefined {
    const byId = n.shiroId ? this.scope.vault.node(n.shiroId) : undefined
    if (byId && byId.kind !== 'folder') return byId
    const r = resolvePath(this.scope, n.file)
    return r.root === 'vault' ? this.docs.get(r.path) : undefined
  }
  entry(n: CanvasFileNode): Entry | undefined {
    const w = this.scope.world
    if (!w) return undefined
    const byId = n.shiroId ? w.get(n.shiroId) : undefined
    if (byId) return byId
    const r = resolvePath(this.scope, n.file)
    const own = w.fs === this.scope.vault.fs
    if (own ? r.root === 'vault' : r.root === 'world') return this.entries.get(r.path)
    return undefined
  }
  item(n: CanvasNode): CanvasItem {
    if (n.type !== 'file') return { kind: n.type }
    const doc = this.doc(n)
    if (doc) return { kind: 'doc', node: doc, ...(n.subpath ? { subpath: n.subpath } : {}) }
    const entry = this.entry(n)
    if (entry) return { kind: 'entry', entry }
    const r = resolvePath(this.scope, n.file)
    if (isImagePath(r.path)) return { kind: 'image', ...r }
    if (MD.test(r.path))
      return { kind: 'markdown', ...r, ...(n.subpath ? { subpath: n.subpath } : {}) }
    return { kind: 'missing', path: n.file }
  }
}

/** The scene, note, entry, image or file a node stands for. */
export function canvasItem(n: CanvasNode, scope: CanvasScope): CanvasItem {
  return new CanvasIndex(scope).item(n)
}

/** What every node stands for, by node id. */
export function canvasItems(c: JsonCanvas, scope: CanvasScope): Map<string, CanvasItem> {
  const index = new CanvasIndex(scope)
  return new Map(c.nodes.map((n) => [n.id, index.item(n)]))
}

/**
 * Points every scene, note and entry card at the file as it is now, after renames and moves made
 * elsewhere, and gives cards found by path their id. Returns whether anything changed.
 */
export function healCanvas(c: JsonCanvas, scope: CanvasScope): boolean {
  const index = new CanvasIndex(scope)
  let changed = false
  for (const n of c.nodes) {
    if (n.type !== 'file') continue
    const item = index.item(n)
    let id: string | undefined
    let path: string | undefined
    if (item.kind === 'doc') {
      id = item.node.id
      path = canvasPath(scope, item.node.path)
    } else if (item.kind === 'entry') {
      id = item.entry.id
      path = entryPath(scope, item.entry)
    } else continue
    if (n.file !== path) {
      n.file = path
      changed = true
    }
    if (!id.startsWith('path:') && n.shiroId !== id) {
      n.shiroId = id
      changed = true
    }
  }
  return changed
}

/** A file node for a scene, note or entry at canvas path `file`, with its id. */
export function docNode(doc: { id: string }, at: Rect, file: string): CanvasFileNode {
  const node: CanvasFileNode = { id: canvasNodeId(), type: 'file', file, ...at }
  if (!doc.id.startsWith('path:')) node.shiroId = doc.id
  return node
}
export function docCard(scope: CanvasScope, doc: BinderNode, at: Rect): CanvasFileNode {
  return docNode(doc, at, canvasPath(scope, doc.path))
}
export function entryCard(scope: CanvasScope, e: Entry, at: Rect): CanvasFileNode {
  return docNode(e, at, entryPath(scope, e))
}

/**
 * The part of a Markdown text a link's subpath names: `#Heading` is that heading and what follows
 * it up to the next heading of the same level or above, `#^id` the paragraph marked `^id`.
 * Front matter is left out. The whole text when there is no subpath or it is not found.
 */
export function markdownSection(text: string, subpath?: string): string {
  const body = parseFile(text).body
  const want = subpath?.replace(/^#/, '').trim()
  if (!want) return body
  const lines = body.split('\n')
  if (want.startsWith('^')) {
    const id = want.slice(1).replace(/[^\w-]/g, '')
    const para = body.split(/\n\s*\n/).find((p) => new RegExp(`\\s\\^${id}\\s*$`).test(p))
    return para ? para.replace(/\s\^[\w-]+\s*$/, '') : body
  }
  // Obsidian joins nested headings with '#': the last one is the heading to show.
  const name = fold(want.split('#').pop()!)
  const at = lines.findIndex((l) => {
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l)
    return !!m && fold(m[2]!) === name
  })
  if (at < 0) return body
  const level = /^#+/.exec(lines[at]!)![0].length
  let end = lines.length
  for (let i = at + 1; i < lines.length; i++) {
    const m = /^(#{1,6})\s/.exec(lines[i]!)
    if (m && m[1]!.length <= level) {
      end = i
      break
    }
  }
  return lines.slice(at, end).join('\n').trim()
}

/** The bounds around every node, or null for an empty canvas. */
export function canvasBounds(nodes: Rect[]): Rect | null {
  if (!nodes.length) return null
  const x = Math.min(...nodes.map((n) => n.x))
  const y = Math.min(...nodes.map((n) => n.y))
  const right = Math.max(...nodes.map((n) => n.x + n.width))
  const bottom = Math.max(...nodes.map((n) => n.y + n.height))
  return { x, y, width: right - x, height: bottom - y }
}

/** The side of `a` facing `b`, where an arrow between them leaves or arrives. */
export function facingSide(a: Rect, b: Rect): CanvasSide {
  const dx = b.x + b.width / 2 - (a.x + a.width / 2)
  const dy = b.y + b.height / 2 - (a.y + a.height / 2)
  if (Math.abs(dx) * a.height >= Math.abs(dy) * a.width) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

export function sidePoint(r: Rect, side: CanvasSide): { x: number; y: number } {
  if (side === 'top') return { x: r.x + r.width / 2, y: r.y }
  if (side === 'bottom') return { x: r.x + r.width / 2, y: r.y + r.height }
  if (side === 'left') return { x: r.x, y: r.y + r.height / 2 }
  return { x: r.x + r.width, y: r.y + r.height / 2 }
}

// ---------------------------------------------------------------- reading order

/**
 * How cards are read: in rows, left to right then down; in columns, top to bottom then right; or
 * along the arrows.
 */
export type ReadingDirection = 'rows' | 'columns' | 'arrows'

/**
 * Cards in lines. In rows, a card belongs to the row of the first card whose height its centre
 * falls within, so cards a little out of line still read as one row; columns likewise.
 */
export function readingLines<T extends Rect>(items: T[], dir: 'rows' | 'columns' = 'rows'): T[][] {
  const along = dir === 'rows' ? ('y' as const) : ('x' as const)
  const across = dir === 'rows' ? ('x' as const) : ('y' as const)
  const size = dir === 'rows' ? ('height' as const) : ('width' as const)
  const sorted = [...items].sort((a, b) => a[along] - b[along] || a[across] - b[across])
  const lines: { start: number; end: number; items: T[] }[] = []
  for (const it of sorted) {
    const centre = it[along] + it[size] / 2
    const line = lines.find((l) => centre >= l.start && centre < l.end)
    if (line) line.items.push(it)
    else lines.push({ start: it[along], end: it[along] + it[size], items: [it] })
  }
  lines.sort((a, b) => a.start - b.start)
  return lines.map((l) => l.items.sort((a, b) => a[across] - b[across]))
}

export function readingOrder<T extends Rect>(items: T[], dir: 'rows' | 'columns' = 'rows'): T[] {
  return readingLines(items, dir).flat()
}

/**
 * Node ids along the arrows: a card comes after every card with an arrow to it. The next card is
 * the first one left in reading order (in rows), or rather the start of the chain of arrows that
 * leads to it; in a loop, the first card of the loop in reading order.
 */
export function arrowOrder(c: JsonCanvas): string[] {
  const ids = readingOrder(c.nodes.filter((n) => n.type !== 'group')).map((n) => n.id)
  const rank = new Map(ids.map((id, i) => [id, i]))
  const before = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const e of c.edges) {
    if (e.fromNode === e.toNode || !rank.has(e.fromNode) || !rank.has(e.toNode)) continue
    // An arrow drawn backwards (its head at the start) reads the other way.
    const back = e.fromEnd === 'arrow' && e.toEnd === 'none'
    const [a, b] = back ? [e.toNode, e.fromNode] : [e.fromNode, e.toNode]
    before.get(b)!.push(a)
  }
  for (const list of before.values()) list.sort((a, b) => rank.get(a)! - rank.get(b)!)
  const done = new Set<string>()
  const out: string[] = []
  for (const first of ids) {
    while (!done.has(first)) {
      // Walk back from `first` to a card nothing undone points to, or round a loop.
      const path = [first]
      let at = first
      for (;;) {
        const prev = before.get(at)!.find((p) => !done.has(p))
        if (!prev) break
        const loop = path.indexOf(prev)
        if (loop >= 0) {
          at = path.slice(loop).sort((a, b) => rank.get(a)! - rank.get(b)!)[0]!
          break
        }
        path.push(prev)
        at = prev
      }
      done.add(at)
      out.push(at)
    }
  }
  return out
}

function inside(r: Rect, g: Rect): boolean {
  const cx = r.x + r.width / 2
  const cy = r.y + r.height / 2
  return cx >= g.x && cx <= g.x + g.width && cy >= g.y && cy <= g.y + g.height
}

/** The smallest group a node sits in, by its centre, or null. */
export function groupOf(
  n: Rect & { id: string },
  groups: CanvasGroupNode[],
): CanvasGroupNode | null {
  let best: CanvasGroupNode | null = null
  for (const g of groups) {
    if (g.id === n.id || !inside(n, g)) continue
    if (!best || g.width * g.height < best.width * best.height) best = g
  }
  return best
}

/** Every node whose centre sits inside the group, nested groups and their cards included. */
export function groupContents(c: JsonCanvas, g: Rect & { id: string }): string[] {
  return c.nodes.filter((n) => n.id !== g.id && inside(n, g)).map((n) => n.id)
}

// ---------------------------------------------------------------- manuscript order

export interface CommitFolder {
  /** The chapter or folder; null for a chapter the commit creates. */
  id: string | null
  title: string
  /** Every child of the folder after the commit, scenes and sub-folders, in order. */
  children: string[]
}

export interface CommitPlan {
  /** Scenes on the canvas, in reading order. */
  order: string[]
  /** Folders whose order changes, and chapters to create. */
  folders: CommitFolder[]
  /** Scenes that end up somewhere else. */
  moved: string[]
}

/**
 * What committing the canvas to the manuscript does. Scene cards are read in order, a group
 * counting as one block. A group's label names a chapter: its scenes go to the start of that
 * chapter, which is created when no chapter has that title. Scenes outside any labelled group
 * swap places among themselves: in reading order, they take the places these scenes hold in the
 * manuscript. Scenes not on the canvas stay where they are. Along the arrows, a group comes where
 * its first scene does.
 */
export function planCanvasOrder(
  c: JsonCanvas,
  scope: CanvasScope,
  dir: ReadingDirection = 'rows',
): CommitPlan {
  const vault = scope.vault
  const index = new CanvasIndex(scope)
  const groups = c.nodes.filter(
    (n): n is CanvasGroupNode => n.type === 'group' && !!n.label?.trim(),
  )
  const byId = new Map(c.nodes.map((n) => [n.id, n]))
  const read =
    dir === 'arrows' ? arrowOrder(c).map((id) => byId.get(id)!) : readingOrder(c.nodes, dir)
  const cards: { rect: CanvasNode; scene: BinderNode }[] = []
  const placed = new Set<string>()
  for (const n of read) {
    if (n.type !== 'file') continue
    const doc = index.doc(n)
    if (!doc || doc.kind !== 'scene' || placed.has(doc.id) || !vault.parentOf(doc.id)) continue
    placed.add(doc.id)
    cards.push({ rect: n, scene: doc })
  }

  // Blocks: each labelled group with its scenes, and each loose scene.
  interface Block extends Rect {
    group: CanvasGroupNode | null
    scenes: BinderNode[]
  }
  const blocks: Block[] = []
  const byGroup = new Map<string, Block>()
  for (const card of cards) {
    const g = groupOf(card.rect, groups)
    if (!g) {
      blocks.push({ ...pick(card.rect), group: null, scenes: [card.scene] })
      continue
    }
    let b = byGroup.get(g.id)
    if (!b) {
      b = { ...pick(g), group: g, scenes: [] }
      byGroup.set(g.id, b)
      blocks.push(b)
    }
    b.scenes.push(card.scene)
  }
  // Blocks are already in the order of their first scene; in rows or columns, groups read by place.
  const ordered = dir === 'arrows' ? blocks : readingOrder(blocks, dir)
  const order = ordered.flatMap((b) => b.scenes.map((s) => s.id))

  // Children of every folder in the manuscript, before.
  const before = new Map<string, string[]>()
  const folders = new Map<string, BinderNode>()
  const walk = (f: BinderNode) => {
    folders.set(f.id, f)
    before.set(
      f.id,
      f.children.map((ch) => ch.id),
    )
    f.children.filter((ch) => ch.kind === 'folder').forEach(walk)
  }
  walk(vault.manuscript)

  const loose = ordered.filter((b) => !b.group).flatMap((b) => b.scenes.map((s) => s.id))
  const grouped = new Set(ordered.filter((b) => b.group).flatMap((b) => b.scenes.map((s) => s.id)))
  const looseSet = new Set(loose)
  // Loose scenes take, in reading order, the places loose scenes held in the manuscript's
  // reading order; grouped ones leave.
  const slots = vault.scenes().filter((s) => looseSet.has(s.id))
  const swap = new Map(slots.map((s, i) => [s.id, loose[i]!]))
  const after = new Map<string, string[]>()
  for (const [id, kids] of before)
    after.set(
      id,
      kids.flatMap((k) => (grouped.has(k) ? [] : [swap.get(k) ?? k])),
    )

  // Each label's chapter, in the order its first group is read: any chapter, those in parts too.
  const chapters = vault.outline().chapters
  const created: CommitFolder[] = []
  const heads = new Map<string, string[]>()
  for (const b of ordered) {
    if (!b.group) continue
    const label = b.group.label!.trim()
    const existing = chapters.find((ch) => fold(ch.title) === fold(label))
    const key = existing ? existing.id : `new:${fold(label)}`
    if (!existing && !heads.has(key)) created.push({ id: null, title: label, children: [] })
    heads.set(key, [...(heads.get(key) ?? []), ...b.scenes.map((s) => s.id)])
  }
  for (const [key, ids] of heads) {
    if (key.startsWith('new:')) created.find((f) => `new:${fold(f.title)}` === key)!.children = ids
    else after.set(key, [...ids, ...after.get(key)!])
  }

  const changed: CommitFolder[] = []
  for (const [id, kids] of after) {
    const was = before.get(id)!
    if (kids.length === was.length && kids.every((k, i) => k === was[i])) continue
    changed.push({ id, title: folders.get(id)!.title, children: kids })
  }
  const where = (id: string) => {
    const p = vault.parentOf(id)
    return p ? `${p.id}#${p.children.findIndex((ch) => ch.id === id)}` : ''
  }
  const target = new Map<string, string>()
  for (const f of changed) f.children.forEach((k, i) => target.set(k, `${f.id}#${i}`))
  for (const f of created) f.children.forEach((k, i) => target.set(k, `new:${f.title}#${i}`))
  const moved = order.filter((id) => target.has(id) && target.get(id) !== where(id))
  return { order, folders: [...changed, ...created], moved }
}

function pick(r: Rect): Rect {
  return { x: r.x, y: r.y, width: r.width, height: r.height }
}

/**
 * Moves the scenes as planned, creating chapters as needed, then points the canvas's cards at the
 * files' new paths.
 */
export async function applyCanvasOrder(
  scope: CanvasScope,
  plan: CommitPlan,
  canvas?: JsonCanvas,
): Promise<void> {
  const vault = scope.vault
  const index = new CanvasIndex(scope)
  // Renumbering renames files and folders, and a folder's id is its path: hold the nodes.
  const nodes = new Map<string, BinderNode>()
  for (const f of plan.folders) {
    if (f.id) nodes.set(f.id, vault.node(f.id)!)
    for (const k of f.children) nodes.set(k, vault.node(k)!)
  }
  const cards = new Map<CanvasFileNode, BinderNode>()
  for (const n of canvas?.nodes ?? []) {
    if (n.type !== 'file') continue
    const doc = index.doc(n)
    if (doc) cards.set(n, doc)
  }
  for (const f of plan.folders) {
    const folder = f.id ? nodes.get(f.id)! : await vault.createFolder(vault.manuscript.id, f.title)
    for (const [i, k] of f.children.entries()) {
      const n = nodes.get(k)
      if (!n) continue
      const parent = vault.parentOf(n.id)
      if (parent?.id === folder.id && parent.children[i] === n) continue
      await vault.move(n.id, folder.id, i)
    }
  }
  for (const [card, doc] of cards) {
    card.file = canvasPath(scope, doc.path)
    if (!doc.id.startsWith('path:')) card.shiroId = doc.id
  }
}

// ---------------------------------------------------------------- notes into scenes

/** A title and a synopsis from a note: its first line, without Markdown marks, and the rest. */
export function sceneFromNote(text: string): { title: string; synopsis: string } {
  const lines = text.split('\n').map((l) => l.trim())
  const first = lines.findIndex((l) => l)
  if (first < 0) return { title: '', synopsis: '' }
  const title = lines[first]!.replace(/^(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, '')
    .replace(/[*_`]/g, '')
    .trim()
  const synopsis = lines
    .slice(first + 1)
    .filter(Boolean)
    .join(' ')
    .trim()
  return { title, synopsis }
}

/**
 * The chapter a note most likely belongs to: the one its group is named after, else the chapter of
 * the nearest scene card, else the last chapter.
 */
export function chapterForNode(c: JsonCanvas, scope: CanvasScope, nodeId: string): BinderNode {
  const vault = scope.vault
  const n = c.nodes.find((x) => x.id === nodeId)
  const chapters = vault.outline().chapters
  if (!n) return chapters[chapters.length - 1] ?? vault.manuscript
  const groups = c.nodes.filter((x): x is CanvasGroupNode => x.type === 'group' && !!x.label)
  const g = groupOf(n, groups)
  const named = g && chapters.find((ch) => fold(ch.title) === fold(g.label!))
  if (named) return named
  const index = new CanvasIndex(scope)
  let best: { d: number; parent: BinderNode } | null = null
  const cx = n.x + n.width / 2
  const cy = n.y + n.height / 2
  for (const m of c.nodes) {
    if (m.type !== 'file' || m.id === n.id) continue
    const doc = index.doc(m)
    const parent = doc?.kind === 'scene' ? vault.parentOf(doc.id) : undefined
    if (!parent) continue
    const d = Math.hypot(m.x + m.width / 2 - cx, m.y + m.height / 2 - cy)
    if (!best || d < best.d) best = { d, parent }
  }
  return best?.parent ?? chapters[chapters.length - 1] ?? vault.manuscript
}

/**
 * Turns a written note into a scene: the scene is created at the end of the chapter, and the card
 * becomes that scene's card in the same place, keeping its id, so its arrows stay.
 */
export async function noteToScene(
  scope: CanvasScope,
  c: JsonCanvas,
  nodeId: string,
  opts: { chapter: string; title: string; synopsis?: string },
): Promise<BinderNode> {
  const i = c.nodes.findIndex((x) => x.id === nodeId)
  const n = c.nodes[i]
  if (!n || n.type !== 'text') throw new Error(`Not a note on the canvas: ${nodeId}`)
  const v = scope.vault
  let scene = await v.createScene(opts.chapter, opts.title.trim() || 'Untitled')
  if (opts.synopsis?.trim())
    scene = await v.updateMeta(scene.id, { synopsis: opts.synopsis.trim() })
  const { text: _text, type: _type, ...rest } = n
  void _text
  void _type
  c.nodes[i] = { ...rest, type: 'file', file: canvasPath(scope, scene.path), shiroId: scene.id }
  return scene
}

// ---------------------------------------------------------------- two versions of one canvas

/** The same JSON whatever the order of its keys. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object')
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`
  return JSON.stringify(v)
}

function mergeById<T extends { id: string }>(base: T[], ours: T[], theirs: T[]): T[] {
  const b = new Map(base.map((x) => [x.id, stable(x)]))
  const o = new Map(ours.map((x) => [x.id, x]))
  const t = new Map(theirs.map((x) => [x.id, x]))
  const mine = (id: string) => {
    const x = o.get(id)
    return (x ? stable(x) : undefined) !== b.get(id)
  }
  const out: T[] = []
  for (const x of theirs) {
    if (!mine(x.id)) out.push(x)
    else if (o.has(x.id)) out.push(o.get(x.id)!)
  }
  // What only we added, in our order.
  for (const x of ours) if (!t.has(x.id) && mine(x.id)) out.push(x)
  return out
}

/**
 * Joins two versions of a canvas made from the same one, card by card: what we changed, added or
 * removed wins, and every other card is taken as they left it. Two people moving different cards
 * both keep their move; when both changed the same card, ours stands.
 */
export function mergeCanvas(base: JsonCanvas, ours: JsonCanvas, theirs: JsonCanvas): JsonCanvas {
  const nodes = mergeById(base.nodes, ours.nodes, theirs.nodes)
  const ids = new Set(nodes.map((n) => n.id))
  const edges = mergeById(base.edges, ours.edges, theirs.edges).filter(
    (e) => ids.has(e.fromNode) && ids.has(e.toNode),
  )
  const strip = (c: JsonCanvas) => {
    const { nodes: _n, edges: _e, ...rest } = c
    void _n
    void _e
    return rest
  }
  const rest = stable(strip(ours)) !== stable(strip(base)) ? strip(ours) : strip(theirs)
  return { nodes, edges, ...rest }
}

// ---------------------------------------------------------------- arranging cards

export type Align = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom'
type Placed = Rect & { id: string }

/** New positions that line the cards up on one edge or centre line of the set. */
export function alignRects(items: Placed[], how: Align): Map<string, { x: number; y: number }> {
  const b = canvasBounds(items)
  const out = new Map<string, { x: number; y: number }>()
  if (!b) return out
  for (const r of items) {
    let { x, y } = r
    if (how === 'left') x = b.x
    else if (how === 'right') x = b.x + b.width - r.width
    else if (how === 'centre') x = b.x + (b.width - r.width) / 2
    else if (how === 'top') y = b.y
    else if (how === 'bottom') y = b.y + b.height - r.height
    else y = b.y + (b.height - r.height) / 2
    out.set(r.id, { x: Math.round(x), y: Math.round(y) })
  }
  return out
}

/** New positions with equal gaps between the cards, the first and last staying where they are. */
export function distributeRects(
  items: Placed[],
  axis: 'horizontal' | 'vertical',
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>()
  if (items.length < 3) return out
  const [pos, size] = axis === 'horizontal' ? (['x', 'width'] as const) : (['y', 'height'] as const)
  const sorted = [...items].sort((a, b) => a[pos] - b[pos])
  const first = sorted[0]!
  const last = sorted[sorted.length - 1]!
  const span = last[pos] + last[size] - first[pos]
  const used = sorted.reduce((s, r) => s + r[size], 0)
  const gap = (span - used) / (sorted.length - 1)
  let at = first[pos]
  for (const r of sorted) {
    out.set(r.id, { x: r.x, y: r.y, [pos]: Math.round(at) } as { x: number; y: number })
    at += r[size] + gap
  }
  return out
}

/**
 * Tidies cards into clean rows, keeping how they read: each row of the reading order becomes a
 * straight row with even gaps, starting where the set starts.
 */
export function tidyRects(items: Placed[], gap = 40): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>()
  const b = canvasBounds(items)
  if (!b) return out
  let y = b.y
  for (const line of readingLines(items)) {
    let x = b.x
    for (const r of line) {
      out.set(r.id, { x, y })
      x += r.width + gap
    }
    y += Math.max(...line.map((r) => r.height)) + gap
  }
  return out
}

/**
 * Places for `count` new cards around one card: right, below, left, above, then the corners, then
 * a ring further out, skipping places other cards cover.
 */
export function ringAround(
  c: JsonCanvas,
  focusId: string,
  count: number,
  size: { width: number; height: number },
  gap = 60,
): Rect[] {
  const f = c.nodes.find((n) => n.id === focusId)
  if (!f) return []
  const taken: Rect[] = c.nodes.filter((n) => n.type !== 'group')
  const free = (r: Rect) =>
    taken.every(
      (t) =>
        r.x + r.width + gap / 2 <= t.x ||
        t.x + t.width + gap / 2 <= r.x ||
        r.y + r.height + gap / 2 <= t.y ||
        t.y + t.height + gap / 2 <= r.y,
    )
  const out: Rect[] = []
  const cx = f.x + f.width / 2
  const cy = f.y + f.height / 2
  for (let ring = 1; ring <= 6 && out.length < count; ring++) {
    const dx = (f.width / 2 + gap + size.width / 2) * ring
    const dy = (f.height / 2 + gap + size.height / 2) * ring
    const spots: [number, number][] = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ]
    for (const [sx, sy] of spots) {
      if (out.length >= count) break
      const r = {
        x: Math.round((cx + sx * dx - size.width / 2) / 10) * 10,
        y: Math.round((cy + sy * dy - size.height / 2) / 10) * 10,
        ...size,
      }
      if (!free(r)) continue
      out.push(r)
      taken.push(r)
    }
  }
  return out
}
