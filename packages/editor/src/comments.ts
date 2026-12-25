import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { findInDoc, mapAnchors, placeAnchors, type TextRange } from './ai'

/**
 * Comments anchored to text (spec section 7, Review): each open comment highlights the passage it
 * quotes. The anchor is a range that follows every edit, found again by its quote (near where it
 * was, so a repeated phrase finds the right one) when the text changed from outside. A passage
 * rewritten past recognition, or deleted, is detached: its comment stays in the list, never
 * highlighting some other place. Quotes may run over several paragraphs.
 */
export interface CommentAnchor {
  id: string
  quote: string
  /** Where the quote was when the comment was made (or last seen), as a hint. */
  from?: number
  to?: number
}

interface CommentsState {
  anchors: CommentAnchor[]
  active: string | null
  ranges: Map<string, TextRange | null>
  decos: DecorationSet
}

export const commentsKey = new PluginKey<CommentsState>('shiroComments')

const list = (anchors: CommentAnchor[]) =>
  anchors.map((a) => ({ id: a.id, text: a.quote, from: a.from, to: a.to }))

function build(
  state: EditorState,
  anchors: CommentAnchor[],
  active: string | null,
  ranges: Map<string, TextRange | null>,
) {
  const decos: Decoration[] = []
  for (const a of anchors) {
    const r = ranges.get(a.id)
    if (!r) continue
    decos.push(
      Decoration.inline(r.from, r.to, {
        class: a.id === active ? 'comment-mark active' : 'comment-mark',
        'data-comment': a.id,
        'aria-description': 'Commented',
      }),
    )
  }
  return DecorationSet.create(state.doc, decos)
}

export interface CommentsOptions {
  onComment: (id: string) => void
  /** The comments whose passage is no longer in the text, each time that changes. */
  onDetached?: (ids: string[]) => void
}

export const ShiroComments = Extension.create<CommentsOptions>({
  name: 'shiroComments',
  addOptions() {
    return { onComment: () => {}, onDetached: undefined }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    let lastDetached = ''
    const report = (s: CommentsState) => {
      const ids = s.anchors.filter((a) => !s.ranges.get(a.id)).map((a) => a.id)
      const key = ids.join(',')
      if (key === lastDetached) return
      lastDetached = key
      queueMicrotask(() => opts.onDetached?.(ids))
    }
    return [
      new Plugin<CommentsState>({
        key: commentsKey,
        state: {
          init: () => ({
            anchors: [],
            active: null,
            ranges: new Map(),
            decos: DecorationSet.empty,
          }),
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(commentsKey) as
              Partial<Pick<CommentsState, 'anchors' | 'active'>> | undefined
            if (!meta && !tr.docChanged) return old
            const anchors = meta?.anchors ?? old.anchors
            const active = meta && meta.active !== undefined ? meta.active : old.active
            const known = tr.docChanged ? mapAnchors(old.ranges, tr.mapping) : old.ranges
            const ranges = placeAnchors(state, list(anchors), known)
            const next = { anchors, active, ranges, decos: build(state, anchors, active, ranges) }
            report(next)
            return next
          },
        },
        props: {
          decorations: (state) => commentsKey.getState(state)?.decos,
          handleClick(_view, _pos, event) {
            const el = (event.target as HTMLElement | null)?.closest?.('[data-comment]')
            const id = el?.getAttribute('data-comment')
            if (id) opts.onComment(id)
            return false
          },
        },
      }),
    ]
  },
})

export function setComments(view: EditorView, anchors: CommentAnchor[], active?: string | null) {
  view.dispatch(
    view.state.tr.setMeta(commentsKey, { anchors, ...(active !== undefined ? { active } : {}) }),
  )
}

/** Where a comment's passage is now, or null when it is detached. */
export function commentRange(state: EditorState, id: string): TextRange | null {
  return commentsKey.getState(state)?.ranges.get(id) ?? null
}

/** The comments in reading order, with where each sits (detached ones last). */
export function commentsInOrder(state: EditorState): { id: string; range: TextRange | null }[] {
  const st = commentsKey.getState(state)
  if (!st) return []
  return st.anchors
    .map((a) => ({ id: a.id, range: st.ranges.get(a.id) ?? null }))
    .sort((a, b) => (a.range?.from ?? Infinity) - (b.range?.from ?? Infinity))
}

/**
 * Scrolls a comment's passage into view: by id, else by its quote. A passage already in view stays
 * where it is, so opening its thread beside the text does not move the text. `smooth` glides there
 * instead of jumping (the caller leaves it off under Reduce motion).
 */
export function revealComment(
  view: EditorView,
  quote: string,
  id?: string,
  opts: { smooth?: boolean } = {},
): boolean {
  const r = (id ? commentRange(view.state, id) : null) ?? findInDoc(view.state, quote)
  if (!r) return false
  const node = view.domAtPos(r.from).node
  const el = node.nodeType === 1 ? (node as HTMLElement) : node.parentElement
  if (!el) return true
  if (!inView(view, r.from, r.to))
    el.scrollIntoView({ block: 'center', behavior: opts.smooth ? 'smooth' : 'auto' })
  return true
}

/** Whether a range is on screen, inside the editor's scrolling column. */
function inView(view: EditorView, from: number, to: number): boolean {
  try {
    const a = view.coordsAtPos(from)
    const b = view.coordsAtPos(to)
    let top = 0
    let bottom = globalThis.innerHeight
    for (let n = view.dom.parentElement; n; n = n.parentElement) {
      const y = getComputedStyle(n).overflowY
      if (y !== 'auto' && y !== 'scroll') continue
      const box = n.getBoundingClientRect()
      top = Math.max(top, box.top)
      bottom = Math.min(bottom, box.bottom)
      break
    }
    // A margin for the sheet's floating header and the fade at each edge.
    return a.top >= top + 56 && b.bottom <= bottom - 56
  } catch {
    return false
  }
}
