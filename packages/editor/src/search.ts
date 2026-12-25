import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { devanagariPattern, expandReplacement, foldMapped } from '@shiro/core'
import { touchedBlocks } from './touched'

/**
 * Find in the text (Mod-F): every match highlighted, one of them current, on the text as it reads,
 * across bold, italics and links, never in Markdown syntax. Curly and straight quotes match each
 * other. Replacing keeps the marks around a match; Replace all is one step, undone at once.
 */
export interface SearchQuery {
  query: string
  caseSensitive?: boolean
  wholeWord?: boolean
  regex?: boolean
}

export interface SearchMatch {
  from: number
  to: number
  /**
   * With a regular expression: the whole match and each group as the text holds them (`$&`,
   * `$1`…), and the named groups. Kept from the search itself: the match alone, read again,
   * has neither its curly quotes made straight nor the text a lookbehind looked at.
   */
  groups?: (string | undefined)[]
  named?: Record<string, string | undefined>
}

interface SearchState {
  q: SearchQuery | null
  matches: SearchMatch[]
  current: number
  /** The query could not be read (a regular expression with a mistake). */
  invalid: boolean
  decos: DecorationSet
}

export const searchKey = new PluginKey<SearchState>('shiroSearch')

/** More than this many matches are not drawn or counted further. */
const MAX_MATCHES = 5000

const flatQuote = (c: string) => (/[‘’]/.test(c) ? "'" : /[“”«»]/.test(c) ? '"' : c)

/** The pattern a query stands for, or null when it cannot be read. */
export function searchPattern(q: SearchQuery): RegExp | null {
  if (!q.query) return null
  const hindi =
    q.regex || q.caseSensitive ? null : devanagariPattern([...q.query].map(flatQuote).join(''))
  let source = q.regex
    ? q.query
    : (hindi ??
      [...q.query].map((c) => flatQuote(c).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(''))
  if (q.wholeWord) source = `(?<![\\p{L}\\p{M}\\p{N}_])(?:${source})(?![\\p{L}\\p{M}\\p{N}_])`
  try {
    return new RegExp(source, `gu${q.caseSensitive ? '' : 'i'}`)
  } catch {
    return null
  }
}

interface BlockText {
  text: string
  raw: string
  map: number[]
  gap: boolean[]
}

/**
 * A text block's text as it reads (quotes made straight), with each character's position, the
 * text as written, and where a character stands for something that is not text.
 */
function blockText(node: PMNode, pos: number): BlockText {
  let text = ''
  let written = ''
  const map: number[] = []
  const gap: boolean[] = []
  node.descendants((child, offset) => {
    if (child.isText) {
      const raw = child.text ?? ''
      for (let i = 0; i < raw.length; i++) {
        text += flatQuote(raw[i]!)
        written += raw[i]!
        map.push(pos + 1 + offset + i)
        gap.push(false)
      }
    } else if (child.isLeaf) {
      // A line break, a footnote: a gap no match runs over.
      text += '\n'
      written += '\n'
      map.push(pos + 1 + offset)
      gap.push(true)
    }
    return false
  })
  map.push((map[map.length - 1] ?? pos) + 1)
  return { text, raw: written, map, gap }
}

/** Every text block of a document, read as `blockText` does. */
function blocks(doc: PMNode): BlockText[] {
  const out: BlockText[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    out.push(blockText(node, pos))
    return false
  })
  return out
}

/**
 * What finds a query's matches in one text block, adding them to `out` (it stops once `out` holds
 * `MAX_MATCHES`); null when the query cannot be read. A match never leaves its block: the pattern
 * is run on each block's text alone, and a lookbehind sees no further than the block's start.
 */
function searcher(q: SearchQuery): ((b: BlockText, out: SearchMatch[]) => void) | null {
  const re = searchPattern(q)
  if (!re) return null
  // With a regular expression, each group's place too (`d`), to read it from the text as written.
  const places = q.regex ? withIndices(re) : re
  // The same pattern on a piece alone: what is left of a match cut at a footnote or a line break.
  const alone = q.regex ? new RegExp(`^(?:${re.source})$`, places.flags.replace('g', '')) : null
  return (b, out) => {
    const add = (m: RegExpExecArray, at: number) => {
      const match: SearchMatch = {
        from: b.map[at + m.index]!,
        to: b.map[at + m.index + m[0].length - 1]! + 1,
      }
      if (q.regex) {
        const ix = (m as RegExpExecArray & { indices?: ([number, number] | undefined)[] }).indices
        match.groups = [...m].map((g, i) => {
          const r = ix?.[i]
          return g === undefined ? undefined : r ? b.raw.slice(at + r[0], at + r[1]) : g
        })
        if (m.groups) match.named = { ...m.groups }
      }
      out.push(match)
    }
    places.lastIndex = 0
    for (let m = places.exec(b.text); m; m = places.exec(b.text)) {
      if (!m[0].length) {
        places.lastIndex++
        continue
      }
      const end = m.index + m[0].length
      if (!b.gap.slice(m.index, end).some(Boolean)) add(m, 0)
      else if (alone) {
        // `\s`, `\W` and the like also match the stand-in of a footnote, a comment or a line
        // break. Replacing over it would delete it: each piece of text between them that still
        // reads as the pattern is a match, the rest is left alone.
        for (let from = m.index; from < end;) {
          if (b.gap[from]) {
            from++
            continue
          }
          let to = from
          while (to < end && !b.gap[to]) to++
          const piece = alone.exec(b.text.slice(from, to))
          if (piece) add(piece, from)
          from = to
        }
      }
      if (out.length >= MAX_MATCHES) return
    }
  }
}

/** Every match of a query in a document, in reading order. */
export function findMatches(doc: PMNode, q: SearchQuery): SearchMatch[] | null {
  const find = searcher(q)
  if (!find) return q.query ? null : []
  const out: SearchMatch[] = []
  for (const b of blocks(doc)) {
    find(b, out)
    if (out.length >= MAX_MATCHES) return out
  }
  return out
}

/** The pattern with the place of each group in its matches, where the engine gives them. */
function withIndices(re: RegExp): RegExp {
  try {
    return new RegExp(re.source, `${re.flags}d`)
  } catch {
    return re
  }
}

/**
 * Every place `query` reads in the document, ignoring case and accents as search across the
 * project does (`searchVault`), in reading order. `within`: only inside that range.
 */
export function findFolded(doc: PMNode, query: string, within?: SearchMatch | null): SearchMatch[] {
  const q = foldMapped(query.trim()).text
  if (!q) return []
  const out: SearchMatch[] = []
  for (const b of blocks(doc)) {
    const f = foldMapped(b.text)
    for (let i = f.text.indexOf(q); i >= 0; i = f.text.indexOf(q, i + 1)) {
      const from = b.map[f.map[i]!]!
      const to = b.map[f.map[i + q.length - 1]!]! + 1
      if (within && (from < within.from || to > within.to)) continue
      out.push({ from, to })
    }
  }
  return out
}

const draw = (m: SearchMatch, current: boolean) =>
  Decoration.inline(m.from, m.to, { class: current ? 'search-match current' : 'search-match' })

function build(doc: PMNode, matches: SearchMatch[], current: number): DecorationSet {
  return DecorationSet.create(
    doc,
    matches.map((m, i) => draw(m, i === current)),
  )
}

/** Draws `was` as any match and `now` as the current one, leaving every other highlight alone. */
function point(
  decos: DecorationSet,
  doc: PMNode,
  was: SearchMatch | undefined,
  now: SearchMatch | undefined,
): DecorationSet {
  if (was && now && was.from === now.from && was.to === now.to) return decos
  const of = (m: SearchMatch) =>
    decos.find(m.from, m.to).filter((d) => d.from === m.from && d.to === m.to)
  const gone = [...(was ? of(was) : []), ...(now ? of(now) : [])]
  const fresh = [...(was ? [draw(was, false)] : []), ...(now ? [draw(now, true)] : [])]
  return decos.remove(gone).add(doc, fresh)
}

/** Steps or paragraphs in one change past which the whole text is searched again. */
const MANY = 16

/**
 * The matches after a change, from those before it: the paragraphs the change touched are
 * searched again, and the matches elsewhere move with the text. A key typed while Find is open
 * searched the whole book before (a tenth of a second in a long one). Returns the matches, their
 * highlights with none drawn as current but `was` (the match that was current, if its highlight
 * was left alone), or null when the whole text has to be searched: many steps at once, as in
 * Replace all.
 *
 * The search stops at `MAX_MATCHES`, in the middle of a paragraph if need be, and what comes after
 * is not known. So at the limit the paragraph of the last match is searched again too, and then
 * the list is cut where a search of the whole text would stop, or carried on into the paragraphs
 * after it until it is full.
 */
function carry(
  old: SearchState,
  tr: Transaction,
  doc: PMNode,
): { matches: SearchMatch[]; decos: DecorationSet; was: SearchMatch | undefined } | null {
  const maps = tr.mapping.maps
  if (maps.length > MANY) return null
  const find = old.q && searcher(old.q)
  if (!find) return null
  const again = new Map<number, PMNode>()
  for (const { node, pos } of touchedBlocks(tr)) again.set(pos, node)
  if (again.size > MANY) return null
  // Up to `known`, every match is in the old list or in a paragraph searched again.
  let known = doc.content.size
  const last = old.matches[old.matches.length - 1]
  if (last && old.matches.length >= MAX_MATCHES) {
    const $last = doc.resolve(tr.mapping.map(last.to, 1))
    known = $last.pos
    if ($last.parent.isTextblock) {
      again.set($last.before(), $last.parent)
      known = $last.after()
    }
  }
  const touched = [...again]
    .map(([pos, node]) => ({ pos, end: pos + node.nodeSize, node }))
    .filter((b) => b.pos < known)
    .sort((a, b) => a.pos - b.pos)

  // Nothing before the first place a step changed has moved: those matches are kept as they are.
  let first = Infinity
  for (const map of maps) map.forEach((from) => (first = Math.min(first, from)))
  const kept: SearchMatch[] = []
  let current: SearchMatch | undefined
  let t = 0
  old.matches.forEach((m, i) => {
    let moved = m
    if (m.to >= first) {
      const from = tr.mapping.map(m.from, 1)
      const to = tr.mapping.map(m.to, -1)
      // Deleted, with its paragraph or a part of it.
      if (to - from !== m.to - m.from) return
      if (from !== m.from) moved = { ...m, from, to }
    }
    // In a paragraph searched again below.
    while (t < touched.length && touched[t]!.end < moved.from) t++
    if (t < touched.length && touched[t]!.pos <= moved.to) return
    kept.push(moved)
    if (i === old.current) current = moved
  })
  const found: SearchMatch[] = []
  for (const b of touched) find(blockText(b.node, b.pos), found)
  // Both are in reading order, and no kept match is in a paragraph searched again.
  let matches: SearchMatch[] = []
  let k = 0
  for (const m of found) {
    while (k < kept.length && kept[k]!.from < m.from) matches.push(kept[k++]!)
    matches.push(m)
  }
  while (k < kept.length) matches.push(kept[k++]!)

  // From `redo` on, the highlights are drawn again: where the list is cut, or carried on.
  let redo = Infinity
  if (matches.length >= MAX_MATCHES) {
    // Cut as the search cuts it: in the paragraph where the count is reached, at the same match.
    const $cut = doc.resolve(matches[MAX_MATCHES - 1]!.from)
    redo = $cut.before()
    matches = matches.slice(
      0,
      matches.findIndex((m) => m.from > redo),
    )
    find(blockText($cut.parent, redo), matches)
  } else if (known < doc.content.size) {
    redo = known
    doc.nodesBetween(known, doc.content.size, (node, pos) => {
      if (!node.isTextblock) return matches.length < MAX_MATCHES
      if (pos >= known && matches.length < MAX_MATCHES) find(blockText(node, pos), matches)
      return false
    })
  }

  let decos = old.decos.map(tr.mapping, doc)
  const gone = new Set<Decoration>()
  for (const b of touched) for (const d of decos.find(b.pos, b.end)) gone.add(d)
  if (redo < Infinity)
    for (const d of decos.find(redo, doc.content.size)) if (d.from >= redo) gone.add(d)
  const fresh = found.filter((m) => m.from < redo)
  if (redo < Infinity) for (const m of matches) if (m.from >= redo) fresh.push(m)
  decos = decos.remove([...gone]).add(
    doc,
    fresh.map((m) => draw(m, false)),
  )
  return { matches, decos, was: current && current.from < redo ? current : undefined }
}

function nearest(matches: SearchMatch[], pos: number): number {
  const i = matches.findIndex((m) => m.to >= pos)
  return i < 0 ? (matches.length ? 0 : -1) : i
}

/**
 * The words a search across the project opened the text at, lit until the writer moves the caret
 * or types.
 */
export const spotKey = new PluginKey<SearchMatch | null>('shiroSpot')

const spotPlugin = () =>
  new Plugin<SearchMatch | null>({
    key: spotKey,
    state: {
      init: () => null,
      apply(tr, old) {
        const meta = tr.getMeta(spotKey) as SearchMatch | null | undefined
        if (meta !== undefined) return meta
        if (!old || tr.selectionSet) return null
        if (!tr.docChanged) return old
        // A change from elsewhere (a collaborator) leaves the caret, and the light, where they are.
        const from = tr.mapping.map(old.from, 1)
        const to = tr.mapping.map(old.to, -1)
        return to > from ? { from, to } : null
      },
    },
    props: {
      decorations(state) {
        const r = spotKey.getState(state)
        return r
          ? DecorationSet.create(state.doc, [
              Decoration.inline(r.from, r.to, { class: 'search-spot' }),
            ])
          : null
      },
    },
  })

/** Lights `range` and puts the caret at its end, so a key pressed after does not type over it. */
export function spotlight(view: EditorView, range: SearchMatch) {
  const tr = view.state.tr
    .setSelection(TextSelection.create(view.state.doc, range.to))
    .setMeta(spotKey, range)
  view.dispatch(tr.scrollIntoView())
}

/** The range lit by `spotlight`, if it still is. */
export function getSpot(state: EditorState): SearchMatch | null {
  return spotKey.getState(state) ?? null
}

export const ShiroSearch = Extension.create({
  name: 'shiroSearch',
  addProseMirrorPlugins() {
    return [
      spotPlugin(),
      new Plugin<SearchState>({
        key: searchKey,
        state: {
          init: () => ({
            q: null,
            matches: [],
            current: -1,
            invalid: false,
            decos: DecorationSet.empty,
          }),
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(searchKey) as
              { q?: SearchQuery | null; current?: number } | undefined
            if (!meta && (!tr.docChanged || !old.q)) return old
            const fresh = !!meta && 'q' in meta
            const q = fresh ? (meta!.q ?? null) : old.q
            if (!q?.query)
              return { q, matches: [], current: -1, invalid: false, decos: DecorationSet.empty }
            // A pattern that cannot be read stays so whatever is typed.
            if (!fresh && old.invalid) return old
            const carried = !fresh && tr.docChanged ? carry(old, tr, state.doc) : null
            const found = carried
              ? carried.matches
              : fresh || tr.docChanged
                ? findMatches(state.doc, q)
                : old.matches
            const matches = found ?? []
            let current =
              meta?.current ??
              (fresh
                ? nearest(matches, state.selection.from)
                : Math.min(old.current, matches.length - 1))
            if (current >= matches.length) current = matches.length - 1
            if (current < 0 && matches.length) current = 0
            // Only the highlights that change are drawn again: the paragraphs searched, and the
            // match that stops or starts being the current one.
            const decos = carried
              ? point(carried.decos, state.doc, carried.was, matches[current])
              : !fresh && !tr.docChanged
                ? point(old.decos, state.doc, old.matches[old.current], matches[current])
                : build(state.doc, matches, current)
            return { q, matches, current, invalid: found === null, decos }
          },
        },
        props: { decorations: (state) => searchKey.getState(state)?.decos },
      }),
    ]
  },
})

export function getSearch(state: EditorState) {
  const s = searchKey.getState(state)
  return {
    count: s?.matches.length ?? 0,
    current: s?.current ?? -1,
    invalid: !!s?.invalid,
    capped: (s?.matches.length ?? 0) >= MAX_MATCHES,
    matches: s?.matches ?? [],
  }
}

/** Sets what to look for (null clears the highlights). */
export function setSearch(view: EditorView, q: SearchQuery | null) {
  view.dispatch(view.state.tr.setMeta(searchKey, { q }))
}

/** Moves to the next (1) or previous (-1) match, selecting it and scrolling to it. */
export function searchStep(view: EditorView, step: 1 | -1, select = true): boolean {
  const s = searchKey.getState(view.state)
  if (!s?.matches.length) return false
  const n = s.matches.length
  const current = s.current < 0 ? (step > 0 ? 0 : n - 1) : (s.current + step + n) % n
  const m = s.matches[current]!
  const tr = view.state.tr.setMeta(searchKey, { current })
  if (select) tr.setSelection(TextSelection.create(tr.doc, m.from, m.to))
  view.dispatch(tr.scrollIntoView())
  revealSearch(view)
  return true
}

/** The scrolling box the text sits in: the closest ancestor that scrolls up and down. */
function scroller(view: EditorView): HTMLElement | null {
  for (let el = view.dom.parentElement; el; el = el.parentElement) {
    const y = getComputedStyle(el).overflowY
    if ((y === 'auto' || y === 'scroll') && el.scrollHeight > el.clientHeight) return el
  }
  return null
}

/** Space kept clear at the top (the header, the find bar) and the bottom (the bottom bar). */
const MARGIN = { top: 96, bottom: 96 }

/**
 * Lays out the boxes around `pos` that the page skips while they are far from the screen
 * (content-visibility: auto, the whole book's scenes), so the match can be measured. WebKit (the
 * Mac app) measures text in a skipped box as an empty box at the top of the window, and the text
 * jumped up to the title page. Returns what puts them back.
 */
function layOut(view: EditorView, pos: number): () => void {
  const shown: HTMLElement[] = []
  try {
    const at = view.domAtPos(pos).node
    for (let el = at instanceof HTMLElement ? at : at.parentElement; el; el = el.parentElement) {
      if (getComputedStyle(el).contentVisibility === 'auto') {
        el.style.contentVisibility = 'visible'
        shown.push(el)
      }
      if (el === view.dom) break
    }
  } catch {
    // A position the view no longer has: nothing to lay out.
  }
  return () => shown.forEach((el) => (el.style.contentVisibility = ''))
}

/**
 * Scrolls the text so the current match shows, in the middle of the sheet when it has to move.
 * ProseMirror scrolls to the selection only when the text holds the focus, and while the find bar
 * is open its field holds it. Checked again a frame later: in the whole book, scenes far from the
 * screen are laid out only when they come near, and the page settles once they are.
 */
export function revealSearch(view: EditorView) {
  let restore = () => {}
  const place = () => {
    if (view.isDestroyed) return
    const s = searchKey.getState(view.state)
    const m = s && s.current >= 0 ? s.matches[s.current] : null
    if (!m) return
    restore()
    restore = layOut(view, m.from)
    let c: { top: number; bottom: number }
    try {
      c = view.coordsAtPos(m.from, 1)
    } catch {
      return
    }
    // Not measured (an empty box): better to stay than to jump somewhere wrong.
    if (c.top === 0 && c.bottom === 0) return
    const box = scroller(view)
    const r = box?.getBoundingClientRect()
    const top = Math.max(r?.top ?? 0, 0)
    const bottom = Math.min(r?.bottom ?? window.innerHeight, window.innerHeight)
    if (c.top >= top + MARGIN.top && c.bottom <= bottom - MARGIN.bottom) return
    const delta = (c.top + c.bottom) / 2 - (top + bottom) / 2
    if (box) box.scrollTop += delta
    else window.scrollBy(0, delta)
  }
  place()
  if (typeof requestAnimationFrame !== 'function') return restore()
  // Put the skipping back once the match is on screen, where it is laid out anyway.
  requestAnimationFrame(() => {
    place()
    requestAnimationFrame(() => restore())
  })
}

/**
 * The replacement for one match: with a regular expression, `$1`, `$&`, `$<name>` and `$$` are
 * filled in from what the search found.
 */
function replacement(q: SearchQuery, m: SearchMatch, text: string): string {
  return q.regex && m.groups ? expandReplacement(text, m.groups, m.named) : text
}

/** Puts `text` over a match with the marks its first character had. */
function put(tr: Transaction, m: SearchMatch, text: string) {
  if (!text) return tr.delete(m.from, m.to)
  const marks = tr.doc.nodeAt(m.from)?.marks ?? []
  return tr.replaceWith(m.from, m.to, tr.doc.type.schema.text(text, marks))
}

/** Replaces the current match, keeping its marks, and moves to the next. */
export function replaceCurrent(view: EditorView, text: string): boolean {
  const s = searchKey.getState(view.state)
  if (!s?.q || s.current < 0 || !view.editable) return false
  const m = s.matches[s.current]!
  const tr = put(view.state.tr, m, replacement(s.q, m, text))
  view.dispatch(tr.scrollIntoView())
  const after = searchKey.getState(view.state)!
  const next = nearest(after.matches, tr.mapping.map(m.to))
  if (next >= 0) view.dispatch(view.state.tr.setMeta(searchKey, { current: next }))
  revealSearch(view)
  return true
}

/** Replaces every match in one step, undone at once. Returns how many were replaced. */
export function replaceAll(view: EditorView, text: string): number {
  const s = searchKey.getState(view.state)
  if (!s?.q || !s.matches.length || !view.editable) return 0
  const tr = view.state.tr
  // From the end, so earlier positions stay where they are.
  for (const m of [...s.matches].reverse()) put(tr, m, replacement(s.q, m, text))
  view.dispatch(tr.scrollIntoView())
  return s.matches.length
}
