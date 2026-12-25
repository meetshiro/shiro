import {
  editedPassages,
  normalisePeople,
  normaliseRuns,
  type PersonRun,
  type AuthorEvent,
  type AuthorOrigin,
  type AuthorRun,
} from '@shiro/core'
import { Extension, Mark, mergeAttributes } from '@tiptap/core'
import { Mark as PMMark, type Node as PMNodeType, type ResolvedPos } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { AddMarkStep } from '@tiptap/pm/transform'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { markdownToDoc, type PMNode } from './markdown'

/**
 * The authorship record in the editor: every character carries how it arrived, as an
 * `authorship` mark (typed, pasted, or accepted from Shiro). The mark never reaches the Markdown;
 * the Write lens saves it beside the scene with `readRuns` and puts it back with `loadRuns`. Text
 * with no mark predates the record, or was changed outside Shiro. Copying within Shiro keeps the
 * origin; pasting from anywhere else makes it pasted, whatever the clipboard claims.
 */

/** Who wrote a change that is not the writer's typing: set as meta on Shiro's transactions. */
export interface AuthoredBy {
  o: AuthorOrigin
  src?: string
  via?: AuthorEvent['via']
}

interface Meta {
  /** Marks put back from the record: not an edit, not in the undo history. */
  load?: true
  /** Our own marking of what a change inserted. */
  self?: true
  events?: Record<string, AuthorEvent>
  show?: boolean
  by?: AuthoredBy
  /** The text composed during the last composition is marked now. */
  composed?: true
}

interface AuthorshipState {
  show: boolean
  events: Record<string, AuthorEvent>
  /** Shiro's passages the writer has changed, while the overlay shows. */
  edited: Set<string>
  decos: DecorationSet
  /**
   * Text typed through an input method (a dead key: `^` then `e` for `ê`), not marked until the
   * composition ends: any change to the marks or the stored marks meanwhile ends it, and the
   * writer gets `^e`.
   */
  composed: { from: number; to: number }[]
}

/** Where a change inserted text, in the document after it. */
function insertedRanges(tr: Transaction): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = []
  tr.mapping.maps.forEach((map, i) =>
    map.forEach((_a, _b, from, to) => {
      if (to <= from) return
      const rest = tr.mapping.slice(i + 1)
      out.push({ from: rest.map(from, 1), to: rest.map(to, -1) })
    }),
  )
  return out
}

export const authorshipKey = new PluginKey<AuthorshipState>('shiroAuthorship')

// ---------------------------------------------------------------- plain text

/** One text node's place in the plain text. */
interface Segment {
  at: number
  pos: number
  len: number
  node: PMNodeType
}

const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock'])
const LEAF_BLOCKS = new Set(['horizontalRule'])

/**
 * A scene's plain text, as authorship offsets count it: blocks joined by a newline, a hard break
 * as a newline, footnote markers as nothing. Empty blocks at the end are left out, as the
 * Markdown leaves them out.
 */
function finish(blocks: string[]): string {
  let n = blocks.length
  while (n > 0 && !blocks[n - 1]) n--
  return blocks.slice(0, n).join('\n')
}

/** The plain text of a document or a scene's section, and where each text node sits in it. */
export function plainSegments(node: PMNodeType, base = 0): { text: string; segments: Segment[] } {
  const blocks: string[] = []
  const segments: Segment[] = []
  let at = 0
  node.descendants((child, offset) => {
    if (child.isTextblock) {
      let s = ''
      if (blocks.length) at++
      child.forEach((inline, o) => {
        if (inline.isText) {
          segments.push({
            at: at + s.length,
            pos: base + offset + 1 + o,
            len: inline.text!.length,
            node: inline,
          })
          s += inline.text
        } else if (inline.type.name === 'hardBreak') s += '\n'
      })
      blocks.push(s)
      at += s.length
      return false
    }
    if (child.isBlock && child.isLeaf) {
      if (blocks.length) at++
      blocks.push('')
    }
    return true
  })
  return { text: finish(blocks), segments }
}

function jsonInline(nodes: PMNode[] = []): string {
  return nodes
    .map((n) => (n.type === 'text' ? (n.text ?? '') : n.type === 'hardBreak' ? '\n' : ''))
    .join('')
}

/** The same plain text from Markdown, as a scene's file holds it. */
export function markdownPlainText(markdown: string): string {
  const blocks: string[] = []
  const walk = (n: PMNode) => {
    if (TEXTBLOCKS.has(n.type)) blocks.push(jsonInline(n.content))
    else if (LEAF_BLOCKS.has(n.type)) blocks.push('')
    else for (const c of n.content ?? []) walk(c)
  }
  walk(markdownToDoc(markdown))
  return finish(blocks)
}

/**
 * Who wrote what (cloud books), as runs over the same plain text: `ranges` are each member's
 * stretches in editor positions (live.ts `memberRanges`).
 */
export function readPeople(
  state: EditorState,
  ranges: readonly { from: number; to: number; by: string }[],
  range?: { from: number; to: number },
): PersonRun[] {
  const node = range ? state.doc.nodeAt(range.from - 1) : state.doc
  if (!node || !ranges.length) return []
  const { segments } = plainSegments(node, range?.from ?? 0)
  const out: PersonRun[] = []
  for (const s of segments)
    for (const r of ranges) {
      const from = Math.max(r.from, s.pos)
      const to = Math.min(r.to, s.pos + s.len)
      if (to > from) out.push({ from: s.at + from - s.pos, to: s.at + to - s.pos, by: r.by })
    }
  return normalisePeople(out)
}

/** The origins in a document, or in one scene's section of it, as runs over its plain text. */
export function readRuns(
  state: EditorState,
  range?: { from: number; to: number },
): { text: string; runs: AuthorRun[]; events: Record<string, AuthorEvent> } {
  const node = range ? state.doc.nodeAt(range.from - 1) : state.doc
  if (!node) return { text: '', runs: [], events: {} }
  const { text, segments } = plainSegments(node, range?.from ?? 0)
  const runs: AuthorRun[] = []
  for (const s of segments) {
    const mark = s.node.marks.find((m) => m.type.name === 'authorship')
    if (!mark) continue
    const id = mark.attrs.id as string | null
    runs.push({
      from: s.at,
      to: s.at + s.len,
      o: mark.attrs.o as AuthorOrigin,
      ...(id ? { id } : {}),
    })
  }
  const all = authorshipKey.getState(state)?.events ?? {}
  const events: Record<string, AuthorEvent> = {}
  for (const r of runs) if (r.id && all[r.id]) events[r.id] = all[r.id]!
  return { text, runs: normaliseRuns(runs), events }
}

/**
 * Puts saved origins back on a freshly loaded text: for the whole document, or per scene in the
 * continuous view. Runs must be over the text as it is now (see `carryRuns`).
 */
export function loadRuns(
  view: EditorView,
  parts: {
    range?: { from: number; to: number }
    runs: AuthorRun[]
    events: Record<string, AuthorEvent>
  }[],
) {
  const { state } = view
  const type = state.schema.marks.authorship
  if (!type) return
  const tr = state.tr
  const events: Record<string, AuthorEvent> = {}
  for (const part of parts) {
    Object.assign(events, part.events)
    const node = part.range ? state.doc.nodeAt(part.range.from - 1) : state.doc
    if (!node) continue
    const { segments } = plainSegments(node, part.range?.from ?? 0)
    let i = 0
    for (const r of normaliseRuns(part.runs)) {
      while (i < segments.length && segments[i]!.at + segments[i]!.len <= r.from) i++
      for (let j = i; j < segments.length && segments[j]!.at < r.to; j++) {
        const s = segments[j]!
        const a = Math.max(r.from, s.at) - s.at
        const b = Math.min(r.to, s.at + s.len) - s.at
        if (b > a) tr.addMark(s.pos + a, s.pos + b, type.create({ o: r.o, id: r.id ?? null }))
      }
    }
  }
  tr.setMeta(authorshipKey, { load: true, events } satisfies Meta).setMeta('addToHistory', false)
  view.dispatch(tr)
}

export function isAuthorshipLoad(tr: Transaction): boolean {
  return !!(tr.getMeta(authorshipKey) as Meta | undefined)?.load
}

/** Shows or hides the provenance overlay. */
export function showAuthorship(view: EditorView, show: boolean) {
  view.dispatch(view.state.tr.setMeta(authorshipKey, { show } satisfies Meta))
}

/** What the overlay says about one passage. */
export function authorshipInfo(
  state: EditorState,
  id: string,
): { event: AuthorEvent | null; edited: boolean } {
  const s = authorshipKey.getState(state)
  return { event: s?.events[id] ?? null, edited: !!s?.edited.has(id) }
}

/** Marks a transaction as Shiro's (or another author's) rather than the writer's typing. */
export function authoredBy(tr: Transaction, by: AuthoredBy): Transaction {
  return tr.setMeta(authorshipKey, { by } satisfies Meta)
}

// ---------------------------------------------------------------- the clipboard

/**
 * Where pasted text came from, from what apps put on the clipboard: Google Docs and Word leave
 * their marks in the HTML, others a generator tag. 'plain' is text with no formatting at all.
 */
export function pasteSource(html: string | undefined | null): string {
  if (!html?.trim()) return 'plain'
  if (/id="docs-internal-guid-/.test(html)) return 'gdocs'
  if (/urn:schemas-microsoft-com:office:word|class="?Mso/i.test(html)) return 'word'
  if (/name="?generator"?[^>]*content="?LibreOffice/i.test(html)) return 'libreoffice'
  if (/Cocoa HTML Writer/i.test(html)) return 'cocoa'
  if (/data-pm-slice/.test(html)) return 'editor'
  const gen = /name="?generator"?[^>]*content="([^"]{1,40})"/i.exec(html)?.[1]
  return gen?.trim() || 'web'
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

/** The last text copied or cut from any Shiro editor, to recognise it when it is pasted. */
let clip: { text: string; events: Record<string, AuthorEvent> } | null = null
/** What the paste or drop being handled is. */
let pending: { src: string; internal: boolean; via: 'paste' | 'drop' } | null = null

let seq = 0
const newId = () => `${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}`

// ---------------------------------------------------------------- the overlay

function overlay(doc: PMNodeType, events: Record<string, AuthorEvent>) {
  const runs: AuthorRun[] = []
  const decos: Decoration[] = []
  doc.descendants((node, pos) => {
    if (!node.isText) return true
    const mark = node.marks.find((m) => m.type.name === 'authorship')
    const to = pos + node.nodeSize
    if (!mark) decos.push(Decoration.inline(pos, to, { class: 'au-none' }))
    else
      runs.push({
        from: pos,
        to,
        o: mark.attrs.o as AuthorOrigin,
        ...(mark.attrs.id ? { id: String(mark.attrs.id) } : {}),
      })
    return false
  })
  const edited = editedPassages(runs, events)
  for (const r of runs)
    if (r.id && edited.has(r.id))
      decos.push(Decoration.inline(r.from, r.to, { class: 'au-edited' }))
  return { edited, decos: DecorationSet.create(doc, decos) }
}

// ---------------------------------------------------------------- the extension

export const AuthorshipMark = Mark.create({
  name: 'authorship',
  inclusive: false,
  // After the formatting marks, so emphasis and links stay one element around it.
  priority: 50,
  addAttributes() {
    return {
      o: {
        default: 'typed',
        parseHTML: (el) => el.getAttribute('data-o') ?? 'typed',
        renderHTML: (a) => ({ 'data-o': a.o }),
      },
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-a'),
        renderHTML: (a) => (a.id ? { 'data-a': a.id } : {}),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-o]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'au' }), 0]
  },
})

export interface AuthorshipOptions {
  /** Off: nothing is marked (the writer turned the record off). */
  record: boolean
}

export const Authorship = Extension.create<AuthorshipOptions>({
  name: 'shiroAuthorship',
  addOptions() {
    return { record: true }
  },
  addExtensions() {
    return [AuthorshipMark]
  },
  addProseMirrorPlugins() {
    const record = this.options.record
    let editorView: EditorView | null = null
    return [
      new Plugin<AuthorshipState>({
        key: authorshipKey,
        state: {
          init: () => ({
            show: false,
            events: {},
            edited: new Set(),
            decos: DecorationSet.empty,
            composed: [],
          }),
          apply(tr, prev, _old, next) {
            const meta = tr.getMeta(authorshipKey) as Meta | undefined
            const events = meta?.events ? { ...prev.events, ...meta.events } : prev.events
            const show = meta?.show ?? prev.show
            let composed = prev.composed
            if (meta?.composed) composed = []
            else if (tr.docChanged && (composed.length || tr.getMeta('composition'))) {
              composed = composed
                .map((r) => ({ from: tr.mapping.map(r.from, 1), to: tr.mapping.map(r.to, -1) }))
                .filter((r) => r.to > r.from)
              if (record && tr.getMeta('composition')) composed.push(...insertedRanges(tr))
            }
            if (!show)
              return { show, events, edited: new Set(), decos: DecorationSet.empty, composed }
            if (!tr.docChanged && meta?.show === undefined && !meta?.events)
              return { ...prev, events, composed }
            return { show, events, ...overlay(next.doc, events), composed }
          },
        },
        view(view) {
          editorView = view
          return {
            destroy() {
              editorView = null
            },
          }
        },
        props: {
          decorations: (state) => authorshipKey.getState(state)?.decos,
          attributes: (state): Record<string, string> =>
            authorshipKey.getState(state)?.show ? { 'data-provenance': 'on' } : {},
          handlePaste(view, event) {
            const data = event.clipboardData
            const text = data?.getData('text/plain') ?? ''
            pending = {
              src: pasteSource(data?.getData('text/html')),
              internal: !!clip && !!text && flat(text) === flat(clip.text),
              via: 'paste',
            }
            return false
          },
          handleDrop(view, event, _slice, moved) {
            const text = event.dataTransfer?.getData('text/plain') ?? ''
            pending = {
              src: pasteSource(event.dataTransfer?.getData('text/html')),
              internal: moved || (!!clip && !!text && flat(text) === flat(clip.text)),
              via: 'drop',
            }
            return false
          },
          handleDOMEvents: {
            copy: (view) => remember(view),
            cut: (view) => remember(view),
            dragstart: (view) => remember(view),
          },
        },
        appendTransaction(trs, _old, state) {
          if (!record) return null
          const type = state.schema.marks.authorship
          if (!type) return null
          // While an input method composes, its text waits (see `composed`), and so does the caret.
          const composing = !!editorView?.composing
          // What each change inserted, carried through the changes after it.
          const parts: { from: number; to: number; tr: Transaction }[] = []
          for (const tr of trs) {
            if (!tr.docChanged) continue
            for (const p of parts) {
              p.from = tr.mapping.map(p.from, 1)
              p.to = tr.mapping.map(p.to, -1)
            }
            const meta = tr.getMeta(authorshipKey) as Meta | undefined
            // Undo puts back text with the marks it had; marks we add or load are no edit.
            if (meta?.load || meta?.self || tr.getMeta('history$') || tr.getMeta('shiroReplace'))
              continue
            if (composing && tr.getMeta('composition')) continue
            for (const r of insertedRanges(tr)) parts.push({ ...r, tr })
          }
          const composed = composing ? [] : (authorshipKey.getState(state)?.composed ?? [])
          const out = state.tr
          const events: Record<string, AuthorEvent> = {}
          const at = new Date().toISOString()
          const ids = new Map<Transaction, string>()
          for (const p of parts) {
            if (p.to <= p.from) continue
            const meta = p.tr.getMeta(authorshipKey) as Meta | undefined
            const pasted = !!p.tr.getMeta('paste') || p.tr.getMeta('uiEvent') === 'drop'
            // Text copied within Shiro keeps the origin it had.
            if (pasted && pending?.internal) {
              if (clip) Object.assign(events, clip.events)
              continue
            }
            let by: AuthoredBy = { o: 'typed' }
            if (meta?.by) by = meta.by
            else if (pasted)
              by = { o: 'pasted', src: pending?.src ?? 'plain', via: pending?.via ?? 'paste' }
            let id: string | null = null
            if (by.o !== 'typed') {
              id = ids.get(p.tr) ?? newId()
              ids.set(p.tr, id)
              const e = (events[id] ??= {
                at,
                o: by.o,
                chars: 0,
                ...(by.src ? { src: by.src } : {}),
                ...(by.via ? { via: by.via } : {}),
              })
              state.doc.nodesBetween(p.from, p.to, (n, pos) => {
                if (n.isText) e.chars += Math.min(p.to, pos + n.nodeSize) - Math.max(p.from, pos)
              })
            }
            // Only text whose origin is wrong changes: typing already carries "typed" (below),
            // so a keystroke adds no step, which input rules (smart quotes) rely on.
            const mark = type.create({ o: by.o, id })
            if (p.to - p.from > BULK) {
              // A long paste (a whole book): one step for the range. A step per text run copies
              // the document each time, which a book's thousands of runs make take minutes.
              // A mark step, not a replace: other plugins take it as no new text.
              out.step(new AddMarkStep(p.from, p.to, mark))
              continue
            }
            state.doc.nodesBetween(p.from, p.to, (n, pos) => {
              if (n.isText && !mark.isInSet(n.marks))
                out.addMark(Math.max(p.from, pos), Math.min(p.to, pos + n.nodeSize), mark)
            })
          }
          if (parts.length) pending = null
          // Typed through an input method: marked once the composition is over.
          for (const r of composed) {
            const mark = type.create({ o: 'typed', id: null })
            out.doc.nodesBetween(r.from, r.to, (n, pos) => {
              if (n.isText && !n.marks.some((m) => m.type === type))
                out.addMark(Math.max(r.from, pos), Math.min(r.to, pos + n.nodeSize), mark)
            })
          }
          // The caret carries "typed", so what the writer types next arrives with its origin. Not
          // while composing: ProseMirror ends a composition when the stored marks are set.
          const $cursor = (out.selection as { $cursor?: ResolvedPos }).$cursor
          if (!composing && $cursor && $cursor.parent.inlineContent) {
            const base = out.storedMarks ?? $cursor.marks()
            const want = type.create({ o: 'typed', id: null }).addToSet(base)
            if (!out.storedMarks || !PMMark.sameSet(want, out.storedMarks)) out.setStoredMarks(want)
          }
          if (
            !out.docChanged &&
            !out.storedMarksSet &&
            !Object.keys(events).length &&
            !composed.length
          )
            return null
          return out.setMeta(authorshipKey, {
            self: true,
            events,
            ...(composed.length ? { composed: true as const } : {}),
          } satisfies Meta)
        },
      }),
    ]
  },
})

/** Inserted ranges longer than this are marked in one step (see appendTransaction). */
const BULK = 20_000

function remember(view: EditorView): boolean {
  const { from, to, empty } = view.state.selection
  if (empty) return false
  const all = authorshipKey.getState(view.state)?.events ?? {}
  const events: Record<string, AuthorEvent> = {}
  view.state.doc.nodesBetween(from, to, (n) => {
    const id = n.marks.find((m) => m.type.name === 'authorship')?.attrs.id as string | undefined
    if (id && all[id]) events[id] = all[id]
  })
  clip = { text: view.state.doc.textBetween(from, to, '\n\n'), events }
  return false
}
