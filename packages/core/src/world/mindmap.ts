/**
 * Mind maps (docs/world/README.md, "Diagrams and mind maps"): a page of World or Research whose
 * notes are a Markdown list under one heading. The heading is the centre, each indent a branch, so
 * any text editor reads the file and Obsidian's Markmap draws it. `[[Name]]` in an idea links it
 * to an entry. Lines that are neither the heading nor the list are kept as they are, after it.
 */

export interface MindNode {
  text: string
  children: MindNode[]
}

export interface MindMap {
  root: MindNode
  /** Whatever else the notes hold, kept byte for byte at the end. */
  rest: string
}

const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/
const HEADING = /^#{1,6}\s+(.*?)\s*#*\s*$/

/** Reads a mind map's notes; `name` is the centre when the notes have no heading. */
export function parseMindMap(body: string, name: string): MindMap {
  const root: MindNode = { text: name, children: [] }
  const rest: string[] = []
  let seenHeading = false
  // The open items by indent: each new item goes under the last one less indented than it.
  const stack: { indent: number; node: MindNode }[] = []
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const item = ITEM.exec(raw)
    if (item) {
      const indent = item[1]!.replace(/\t/g, '    ').length
      while (stack.length && stack[stack.length - 1]!.indent >= indent) stack.pop()
      const node: MindNode = { text: item[2]!.trim(), children: [] }
      ;(stack[stack.length - 1]?.node ?? root).children.push(node)
      stack.push({ indent, node })
      continue
    }
    const h = HEADING.exec(raw)
    if (h && !seenHeading && !root.children.length) {
      seenHeading = true
      if (h[1]!.trim()) root.text = h[1]!.trim()
      continue
    }
    if (!raw.trim() && !rest.length) continue
    rest.push(raw)
  }
  while (rest.length && !rest[rest.length - 1]!.trim()) rest.pop()
  return { root, rest: rest.join('\n') }
}

/** Writes a mind map back as its notes: the heading, the list indented by two spaces, the rest. */
export function serializeMindMap(m: MindMap): string {
  const lines = [`# ${m.root.text}`, '']
  const walk = (n: MindNode, depth: number) => {
    for (const c of n.children) {
      lines.push(`${'  '.repeat(depth)}- ${c.text.replace(/\n+/g, ' ')}`)
      walk(c, depth + 1)
    }
  }
  walk(m.root, 0)
  if (m.rest.trim()) lines.push('', m.rest)
  return `${lines.join('\n')}\n`
}

/** A starter map for a new page. */
export function starterMindMap(
  name: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): string {
  const ideas = {
    en: ['Who', 'Where', 'Why', 'What if…'],
    fr: ['Qui', 'Où', 'Pourquoi', 'Et si…'],
    de: ['Wer', 'Wo', 'Warum', 'Was wäre, wenn…'],
    es: ['Quién', 'Dónde', 'Por qué', '¿Y si…?'],
    hi: ['कौन', 'कहाँ', 'क्यों', 'अगर ऐसा हो तो…'],
    ja: ['誰が', 'どこで', 'なぜ', 'もしも…'],
  }[lang]
  return serializeMindMap({
    root: { text: name, children: ideas.map((text) => ({ text, children: [] })) },
    rest: '',
  })
}

/** The entries an idea links to, by name: `[[Name]]` or `[[Name|shown]]`. */
export function mindLinks(text: string): string[] {
  return [...text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]!.trim())
}

/** An idea as it reads on the map: links shown by their name, or the text after `|`. */
export function mindLabel(text: string): string {
  return text.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, a: string, b?: string) =>
    (b ?? a).trim(),
  )
}

// ---------------------------------------------------------------- paths

/** Where a node sits: the indexes from the root (`[]` is the root). */
export type MindPath = number[]

export function nodeAt(root: MindNode, path: MindPath): MindNode | null {
  let n: MindNode | undefined = root
  for (const i of path) n = n?.children[i]
  return n ?? null
}

const clone = (n: MindNode): MindNode => ({ text: n.text, children: n.children.map(clone) })

/** A copy of the tree with `fn` applied at `path`. */
function edit(root: MindNode, path: MindPath, fn: (n: MindNode) => void): MindNode {
  const out = clone(root)
  const n = nodeAt(out, path)
  if (n) fn(n)
  return out
}

export const setIdea = (root: MindNode, path: MindPath, text: string) =>
  edit(root, path, (n) => (n.text = text))

/** Adds an idea under `path`, last; returns the tree and the new idea's path. */
export function addChild(root: MindNode, path: MindPath, text = ''): [MindNode, MindPath] {
  let at = 0
  const out = edit(root, path, (n) => (at = n.children.push({ text, children: [] }) - 1))
  return [out, [...path, at]]
}

/** Adds an idea right after `path`, beside it (under the root for the root itself). */
export function addSibling(root: MindNode, path: MindPath, text = ''): [MindNode, MindPath] {
  if (!path.length) return addChild(root, path, text)
  const parent = path.slice(0, -1)
  const i = path[path.length - 1]! + 1
  return [
    edit(root, parent, (n) => n.children.splice(i, 0, { text, children: [] })),
    [...parent, i],
  ]
}

export function removeNode(root: MindNode, path: MindPath): MindNode {
  if (!path.length) return root
  const i = path[path.length - 1]!
  return edit(root, path.slice(0, -1), (n) => n.children.splice(i, 1))
}

/** Whether `inner` is `outer` or inside it. */
export const isWithin = (inner: MindPath, outer: MindPath) =>
  outer.length <= inner.length && outer.every((x, i) => inner[i] === x)

/**
 * Moves the idea at `from` under `to`, last, or before `to`'s child `index`. Nothing happens when
 * `to` is inside `from`. Returns the tree and the idea's new path.
 */
export function moveNode(
  root: MindNode,
  from: MindPath,
  to: MindPath,
  index?: number,
): [MindNode, MindPath] {
  if (!from.length || isWithin(to, from)) return [root, from]
  const node = nodeAt(root, from)
  if (!node) return [root, from]
  const out = clone(root)
  const fromParent = nodeAt(out, from.slice(0, -1))!
  const fi = from[from.length - 1]!
  fromParent.children.splice(fi, 1)
  // Taking it out shifts the later siblings of its old parent, `to` among them.
  const target = [...to]
  const p = from.length - 1
  if (target.length > p && from.slice(0, p).every((x, i) => target[i] === x) && target[p]! > fi)
    target[p]!--
  const dest = nodeAt(out, target)!
  let i = index ?? dest.children.length
  if (index !== undefined && target.length === p && target.every((x, k) => from[k] === x) && i > fi)
    i--
  dest.children.splice(Math.min(i, dest.children.length), 0, clone(node))
  return [out, [...target, Math.min(i, dest.children.length - 1)]]
}

/** Tab in the outline: the idea goes under the one before it. */
export function indent(root: MindNode, path: MindPath): [MindNode, MindPath] {
  const i = path[path.length - 1]
  if (!path.length || !i) return [root, path]
  const before = [...path.slice(0, -1), i - 1]
  return moveNode(root, path, before)
}

/** Shift+Tab: the idea comes out to its parent's level, right after it. */
export function outdent(root: MindNode, path: MindPath): [MindNode, MindPath] {
  if (path.length < 2) return [root, path]
  const parent = path.slice(0, -1)
  const grand = parent.slice(0, -1)
  return moveNode(root, path, grand, parent[parent.length - 1]! + 1)
}

// ---------------------------------------------------------------- layout

export interface MindBox {
  path: MindPath
  text: string
  depth: number
  /** The main branch it grows from, 0 up; -1 for the centre. */
  branch: number
  side: 'left' | 'right' | 'centre'
  x: number
  /** The middle of its line. */
  y: number
  w: number
  folded: boolean
  /** Ideas under it, hidden or not. */
  count: number
}

export interface MindEdge {
  from: MindPath
  to: MindPath
  branch: number
  depth: number
  /** Start and end of the branch line. */
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface MindLayout {
  boxes: MindBox[]
  edges: MindEdge[]
  /** The drawing's bounds. */
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface MindLayoutOptions {
  /** The width an idea's label takes at a depth (0 is the centre). */
  measure: (text: string, depth: number) => number
  /** Height of one row of ideas. */
  row?: number
  /** Gap between a parent and its children. */
  gap?: number
  /** Paths of folded ideas, as `0.2.1`. */
  folded?: ReadonlySet<string>
}

export const pathKey = (p: MindPath) => p.join('.')

const leaves = (n: MindNode, path: MindPath, folded: ReadonlySet<string>): number =>
  !n.children.length || folded.has(pathKey(path))
    ? 1
    : n.children.reduce((s, c, i) => s + leaves(c, [...path, i], folded), 0)

/**
 * Lays a mind map out on both sides of its centre (option M2 A): the main branches split into a
 * right and a left half of about the same size, the right side first in the file's order, and the
 * left side reading top to bottom too. Each idea sits centred on the ideas under it.
 */
export function layoutMindMap(root: MindNode, opts: MindLayoutOptions): MindLayout {
  const row = opts.row ?? 30
  const gap = opts.gap ?? 36
  const folded = opts.folded ?? new Set<string>()
  const boxes: MindBox[] = []
  const edges: MindEdge[] = []
  const count = (n: MindNode): number => n.children.reduce((s, c) => s + 1 + count(c), 0)
  const rootW = opts.measure(root.text, 0)
  boxes.push({
    path: [],
    text: root.text,
    depth: 0,
    branch: -1,
    side: 'centre',
    x: -rootW / 2,
    y: 0,
    w: rootW,
    folded: false,
    count: count(root),
  })
  // Split the main branches by leaves: the right side takes them until it holds half.
  const sizes = root.children.map((c, i) => leaves(c, [i], folded))
  const total = sizes.reduce((a, b) => a + b, 0)
  let right = 0
  let split = 0
  while (split < sizes.length && (right + sizes[split]! / 2 <= total / 2 || split === 0)) {
    right += sizes[split]!
    split++
  }
  if (root.children.length === 1) split = 1
  const sides: { side: 'right' | 'left'; items: number[] }[] = [
    { side: 'right', items: root.children.map((_, i) => i).slice(0, split) },
    { side: 'left', items: root.children.map((_, i) => i).slice(split) },
  ]
  const place = (
    n: MindNode,
    path: MindPath,
    depth: number,
    branch: number,
    side: 'left' | 'right',
    anchor: number,
    top: number,
  ): number => {
    const w = opts.measure(n.text, depth)
    const isFolded = folded.has(pathKey(path)) && n.children.length > 0
    const x = side === 'right' ? anchor : anchor - w
    let y: number
    if (!n.children.length || isFolded) y = top + row / 2
    else {
      let t = top
      const mids: number[] = []
      n.children.forEach((c, i) => {
        const h = leaves(c, [...path, i], folded) * row
        mids.push(
          place(
            c,
            [...path, i],
            depth + 1,
            branch,
            side,
            side === 'right' ? x + w + gap : x - gap,
            t,
          ),
        )
        t += h
      })
      y = (mids[0]! + mids[mids.length - 1]!) / 2
      n.children.forEach((_, i) => {
        const child = boxes.find((b) => pathKey(b.path) === pathKey([...path, i]))!
        edges.push({
          from: path,
          to: [...path, i],
          branch,
          depth: depth + 1,
          x1: side === 'right' ? x + w : x,
          y1: y,
          x2: side === 'right' ? child.x : child.x + child.w,
          y2: child.y,
        })
      })
    }
    boxes.push({
      path,
      text: n.text,
      depth,
      branch,
      side,
      x,
      y,
      w,
      folded: isFolded,
      count: count(n),
    })
    return y
  }
  for (const s of sides) {
    const height = s.items.reduce((h, i) => h + sizes[i]! * row, 0)
    let top = -height / 2
    for (const i of s.items) {
      const c = root.children[i]!
      const anchor = s.side === 'right' ? rootW / 2 + gap * 1.5 : -rootW / 2 - gap * 1.5
      const y = place(c, [i], 1, i, s.side, anchor, top)
      const child = boxes.find((b) => pathKey(b.path) === String(i))!
      edges.push({
        from: [],
        to: [i],
        branch: i,
        depth: 1,
        x1: s.side === 'right' ? rootW / 2 : -rootW / 2,
        y1: 0,
        x2: s.side === 'right' ? child.x : child.x + child.w,
        y2: y,
      })
      top += sizes[i]! * row
    }
  }
  const minX = Math.min(...boxes.map((b) => b.x))
  const maxX = Math.max(...boxes.map((b) => b.x + b.w))
  const minY = Math.min(...boxes.map((b) => b.y)) - row / 2
  const maxY = Math.max(...boxes.map((b) => b.y)) + row / 2
  return { boxes, edges, minX, minY, maxX, maxY }
}
