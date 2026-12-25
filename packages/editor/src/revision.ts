import { normaliseRevisionRuns, type DeletedText, type RevisionRun } from '@shiro/core'
import { Extension } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { plainSegments } from './authorship'
import { same } from './same'

/**
 * Revision colours in the editor (Write's Revise posture). While a pass is active, text the
 * writer types, pastes or accepts from Shiro is remembered as written in that pass, and text
 * they delete is kept beside the text as a struck-through passage they can click to put back.
 * Nothing here is a mark: the colours are decorations that follow the text through edits, so
 * the document, the Markdown and the undo history never see them. The Write lens saves them
 * beside the scene with `readRevisionRuns` and puts them back with `loadRevisionRuns`.
 */

/** How much of the colours show: every pass, only the active one, or none (never deleted). */
export type RevisionShow = 'all' | 'current' | 'hidden'

/** A run or a deleted passage at document positions. */
interface DocRun {
  from: number
  to: number
  pass: string
}
interface DocDeleted {
  id: string
  pos: number
  text: string
  pass: string
}

export interface RevisionPluginState {
  /** The pass new text is written in; null outside Revise. */
  active: string | null
  /** Each pass's colour, a label colour name. */
  colors: Record<string, string>
  show: RevisionShow
  /** Deleted text shows struck through (when the colours show). */
  deletions: boolean
  runs: DocRun[]
  deleted: DocDeleted[]
  decos: DecorationSet
}

interface Meta {
  set?: Partial<Pick<RevisionPluginState, 'active' | 'colors' | 'show' | 'deletions'>>
  load?: { runs: DocRun[]; deleted: DocDeleted[]; ranges: { from: number; to: number }[] }
  /** Clears one pass's colours, or every pass's with null. */
  clear?: string | null
  /** A deleted passage being put back: its text arrives uncoloured. */
  restore?: string
}

export const revisionKey = new PluginKey<RevisionPluginState>('shiroRevision')

let seq = 0
const newId = () => `d${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}`

/**
 * The text a step deleted between `a` and `b`, without what the active pass wrote (deleting
 * your own new words leaves nothing behind), with the pass's deleted passages inside it joined in.
 */
function deletedText(
  doc: PMNodeType,
  a: number,
  b: number,
  runs: DocRun[],
  pass: string,
  inside: DocDeleted[],
): string {
  const mine = runs.filter((r) => r.pass === pass && r.to > a && r.from < b)
  const ghosts = inside.filter((d) => d.pos >= a && d.pos <= b).sort((x, y) => x.pos - y.pos)
  let out = ''
  let g = 0
  let lastBlock = -1
  const flush = (upTo: number) => {
    while (g < ghosts.length && ghosts[g]!.pos <= upTo) out += ghosts[g++]!.text
  }
  doc.nodesBetween(a, b, (node, pos) => {
    if (node.isTextblock) {
      if (lastBlock >= 0 && out) out += '\n'
      lastBlock = pos
      return true
    }
    if (!node.isText) return true
    const from = Math.max(a, pos)
    const to = Math.min(b, pos + node.nodeSize)
    for (let p = from; p < to; p++) {
      flush(p)
      if (mine.some((r) => r.from <= p && p < r.to)) continue
      out += node.text![p - pos]
    }
    return false
  })
  flush(b)
  return out
}

function decorate(
  doc: PMNodeType,
  s: Omit<RevisionPluginState, 'decos'>,
  label: (text: string) => string,
): DecorationSet {
  if (s.show === 'hidden') return DecorationSet.empty
  const decos: Decoration[] = []
  const wanted = (pass: string) => s.show === 'all' || pass === s.active
  for (const r of s.runs) {
    if (!wanted(r.pass)) continue
    const old = s.active !== null && r.pass !== s.active
    decos.push(
      Decoration.inline(r.from, r.to, {
        class: old ? 'rv rv-old' : 'rv',
        'data-rv': s.colors[r.pass] ?? 'slate',
        'data-rv-pass': r.pass,
      }),
    )
  }
  if (s.deletions)
    for (const d of s.deleted) {
      if (!wanted(d.pass) || !d.text.trim()) continue
      const color = s.colors[d.pass] ?? 'slate'
      decos.push(
        Decoration.widget(
          d.pos,
          () => {
            const el = document.createElement('del')
            el.className = 'rv-del'
            el.dataset.rv = color
            el.dataset.rvDel = d.id
            el.contentEditable = 'false'
            el.textContent = d.text.replace(/\n/g, ' ¶ ')
            el.title = label(d.text)
            el.setAttribute('role', 'button')
            el.setAttribute('aria-label', label(d.text))
            return el
          },
          { side: -1, key: `${d.id}:${d.text.length}:${color}`, ignoreSelection: true },
        ),
      )
    }
  return DecorationSet.create(doc, decos)
}

/** Whether a change came from the writer (or Shiro on their behalf) and should be coloured. */
function colours(tr: Transaction, meta: Meta | undefined): boolean {
  return !(
    meta?.load ||
    meta?.restore ||
    tr.getMeta('shiroReplace') ||
    tr.getMeta('history$') ||
    tr.getMeta('y-sync$')
  )
}

function apply(
  tr: Transaction,
  prev: RevisionPluginState,
  label: (text: string) => string,
): RevisionPluginState {
  const meta = tr.getMeta(revisionKey) as Meta | undefined
  let { runs, deleted } = prev
  const s = { ...prev, ...meta?.set }
  if (tr.docChanged) {
    const pass = colours(tr, meta) ? prev.active : null
    const undo = !!tr.getMeta('history$')
    tr.mapping.maps.forEach((map, i) => {
      const before = tr.docs[i]!
      const made: (DocDeleted & { end: number })[] = []
      const inserted: { from: number; to: number }[] = []
      map.forEach((oldStart, oldEnd, newStart, newEnd) => {
        if (newEnd > newStart) inserted.push({ from: newStart, to: newEnd })
        if (!pass || oldEnd <= oldStart) return
        const mine = deleted.filter((d) => d.pass === pass)
        const text = deletedText(before, oldStart, oldEnd, runs, pass, mine)
        if (text) made.push({ id: newId(), pos: oldStart, end: oldEnd, text, pass })
      })
      // Passages swallowed by a new deletion are part of it now.
      const swallowed = (d: DocDeleted) =>
        made.some((m) => d.pass === m.pass && d.pos >= m.pos && d.pos <= m.end)
      deleted = deleted.filter((d) => !swallowed(d)).map((d) => ({ ...d, pos: map.map(d.pos, -1) }))
      for (const m of made)
        deleted.push({ id: m.id, pos: map.map(m.pos, -1), text: m.text, pass: m.pass })
      runs = runs
        .map((r) => ({ ...r, from: map.map(r.from, 1), to: map.map(r.to, -1) }))
        .filter((r) => r.to > r.from)
      if (pass) for (const x of inserted) runs.push({ ...x, pass })
      // Undo that puts deleted text back takes its struck copy away.
      if (undo)
        for (const x of inserted) {
          const back = tr.docs[i + 1] ?? tr.doc
          const t = back.textBetween(x.from, x.to, '\n')
          deleted = deleted.filter((d) => !(d.pos === x.from && d.text === t))
        }
    })
    runs = normaliseRevisionRuns(runs)
  }
  if (meta?.restore) deleted = deleted.filter((d) => d.id !== meta.restore)
  if (meta?.load) {
    const inside = (p: number) => meta.load!.ranges.some((r) => p >= r.from && p <= r.to)
    runs = normaliseRevisionRuns([...runs.filter((r) => !inside(r.from)), ...meta.load.runs])
    deleted = [...deleted.filter((d) => !inside(d.pos)), ...meta.load.deleted]
  }
  if (meta && 'clear' in meta) {
    const c = meta.clear
    runs = c === null ? [] : runs.filter((r) => r.pass !== c)
    deleted = c === null ? [] : deleted.filter((d) => d.pass !== c)
  }
  const next = { ...s, runs, deleted }
  if (!tr.docChanged && !meta) return prev
  return { ...next, decos: decorate(tr.doc, next, label) }
}

export interface RevisionOptions {
  /** A struck passage was clicked: put it back (the default) or ask first. */
  onDeletedClick?: (id: string) => boolean | void
  /** What a struck passage says it does, for the tooltip and screen readers. */
  restoreLabel?: (text: string) => string
}

export const RevisionColours = Extension.create<RevisionOptions>({
  name: 'shiroRevision',
  addOptions() {
    return { onDeletedClick: undefined, restoreLabel: undefined }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    const label = opts.restoreLabel ?? ((text: string) => `Deleted: ${text}. Click to put it back.`)
    return [
      new Plugin<RevisionPluginState>({
        key: revisionKey,
        state: {
          init: () => ({
            active: null,
            colors: {},
            show: 'all',
            deletions: true,
            runs: [],
            deleted: [],
            decos: DecorationSet.empty,
          }),
          apply: (tr, prev) => apply(tr, prev, label),
        },
        props: {
          decorations: (state) => revisionKey.getState(state)?.decos,
          attributes: (state): Record<string, string> => {
            const s = revisionKey.getState(state)
            return s?.active ? { 'data-revise': s.active } : {}
          },
          handleDOMEvents: {
            mousedown(view, event) {
              const el = (event.target as HTMLElement | null)?.closest?.('[data-rv-del]')
              if (!(el instanceof HTMLElement) || !el.dataset.rvDel) return false
              event.preventDefault()
              if (opts.onDeletedClick?.(el.dataset.rvDel) === false) return true
              restoreDeleted(view, el.dataset.rvDel)
              return true
            },
          },
        },
      }),
    ]
  },
})

// ---------------------------------------------------------------- commands

/** Sets the pass new text is written in, and the passes' colours. */
export function setRevisionPass(
  view: EditorView,
  active: string | null,
  colors?: Record<string, string>,
) {
  // Told again as it is (after every save): nothing changes, nothing is dispatched.
  const now = revisionKey.getState(view.state)
  if (now && now.active === active && (!colors || same(now.colors, colors))) return
  view.dispatch(
    view.state.tr.setMeta(revisionKey, {
      set: { active, ...(colors ? { colors } : {}) },
    } satisfies Meta),
  )
}

/** How much of the colours show; hiding never forgets them. */
export function showRevisions(view: EditorView, show: RevisionShow, deletions?: boolean) {
  const now = revisionKey.getState(view.state)
  if (now && now.show === show && (deletions === undefined || now.deletions === deletions)) return
  view.dispatch(
    view.state.tr.setMeta(revisionKey, {
      set: { show, ...(deletions === undefined ? {} : { deletions }) },
    } satisfies Meta),
  )
}

/** Forgets one pass's colours and deleted text in this editor, or every pass's. */
export function clearRevisionPass(view: EditorView, pass: string | null) {
  view.dispatch(view.state.tr.setMeta(revisionKey, { clear: pass } satisfies Meta))
}

/** Puts a deleted passage back where it was, uncoloured, as one step the writer can undo. */
export function restoreDeleted(view: EditorView, id: string): boolean {
  const s = revisionKey.getState(view.state)
  const d = s?.deleted.find((x) => x.id === id)
  if (!d) return false
  const tr = view.state.tr
  try {
    const parts = d.text.split('\n')
    let pos = d.pos
    parts.forEach((part, i) => {
      if (i > 0) {
        tr.split(pos)
        pos += 2
      }
      if (part) {
        tr.insertText(part, pos)
        pos += part.length
      }
    })
  } catch {
    return false
  }
  view.dispatch(tr.setMeta(revisionKey, { restore: id } satisfies Meta))
  return true
}

/** The pass that wrote the text at a position, if any. */
export function revisionAt(state: EditorState, pos: number): string | null {
  return revisionKey.getState(state)?.runs.find((r) => r.from <= pos && pos < r.to)?.pass ?? null
}

// ---------------------------------------------------------------- saving

function nodeFor(state: EditorState, range?: { from: number; to: number }) {
  return range ? state.doc.nodeAt(range.from - 1) : state.doc
}

/** The colours in a document, or one scene's section of it, over its plain text. */
export function readRevisionRuns(
  state: EditorState,
  range?: { from: number; to: number },
): { text: string; runs: RevisionRun[]; deleted: DeletedText[] } {
  const s = revisionKey.getState(state)
  const node = nodeFor(state, range)
  if (!node) return { text: '', runs: [], deleted: [] }
  const { text, segments } = plainSegments(node, range?.from ?? 0)
  const lo = range?.from ?? 0
  const hi = range?.to ?? state.doc.content.size
  const runs: RevisionRun[] = []
  for (const r of s?.runs ?? []) {
    if (r.to <= lo || r.from >= hi) continue
    for (const seg of segments) {
      const a = Math.max(r.from, seg.pos)
      const b = Math.min(r.to, seg.pos + seg.len)
      if (b > a) runs.push({ from: seg.at + a - seg.pos, to: seg.at + b - seg.pos, pass: r.pass })
    }
  }
  const toPlain = (pos: number) => {
    for (const seg of segments) {
      if (pos < seg.pos) return seg.at
      if (pos <= seg.pos + seg.len) return seg.at + pos - seg.pos
    }
    return text.length
  }
  const deleted: DeletedText[] = (s?.deleted ?? [])
    .filter((d) => d.pos >= lo && d.pos <= hi && d.text.trim())
    .map((d) => ({ id: d.id, at: toPlain(d.pos), text: d.text, pass: d.pass }))
  return { text, runs: normaliseRevisionRuns(runs), deleted }
}

/**
 * Puts saved colours back on a freshly loaded text: for the whole document, or per scene in the
 * continuous view. Offsets must be over the text as it is now (see `carryRevisions`).
 */
export function loadRevisionRuns(
  view: EditorView,
  parts: { range?: { from: number; to: number }; runs: RevisionRun[]; deleted: DeletedText[] }[],
) {
  const { state } = view
  const runs: DocRun[] = []
  const deleted: DocDeleted[] = []
  const ranges: { from: number; to: number }[] = []
  for (const part of parts) {
    const node = nodeFor(state, part.range)
    if (!node) continue
    const base = part.range?.from ?? 0
    ranges.push(part.range ?? { from: 0, to: state.doc.content.size })
    const { segments } = plainSegments(node, base)
    for (const r of normaliseRevisionRuns(part.runs))
      for (const seg of segments) {
        const a = Math.max(r.from, seg.at)
        const b = Math.min(r.to, seg.at + seg.len)
        if (b > a) runs.push({ from: seg.pos + a - seg.at, to: seg.pos + b - seg.at, pass: r.pass })
      }
    const last = segments[segments.length - 1]
    const toPos = (at: number) => {
      for (const seg of segments)
        if (at <= seg.at + seg.len) return seg.pos + Math.max(0, at - seg.at)
      return last ? last.pos + last.len : base + 1
    }
    for (const d of part.deleted)
      deleted.push({ id: d.id || newId(), pos: toPos(d.at), text: d.text, pass: d.pass })
  }
  view.dispatch(
    state.tr
      .setMeta(revisionKey, { load: { runs, deleted, ranges } } satisfies Meta)
      .setMeta('addToHistory', false),
  )
}
