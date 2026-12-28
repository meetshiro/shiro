import { Extension } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { afterComposition } from './composition'
import { keepDomSelection } from './domSelection'

/**
 * Other writers' carets and selections in a shared cloud book (docs/coediting/README.md): a thin
 * line in each one's colour with their name on a small label (drawn from `data-peer`), which
 * fades a few seconds after they stop, and their selection as a tint of their colour. Positions come from each writer's
 * relative positions on the scene's `Y.Text` (live.ts `decodeCursor`); between two updates of
 * them they follow the text through each change. Not an edit: no undo step.
 */
export interface PeerCursor {
  user: string
  name: string
  /** A CSS colour from the design tokens, as `var(--peer-2)`. */
  color: string
  anchor: number
  head: number
  /** When it last moved (ms): the label shows again on each move. */
  at: number
  /** Their picture's address (a `blob:` URL), drawn small beside the name. */
  photo?: string
}

interface CursorsState {
  cursors: readonly PeerCursor[]
  set: DecorationSet
}

export const peerCursorsKey = new PluginKey<CursorsState>('shiroPeerCursors')

function caret(c: PeerCursor): HTMLElement {
  const el = document.createElement('span')
  const photo = c.photo && /^(blob:|data:image\/)[^"\\)\s]*$/.test(c.photo) ? c.photo : null
  el.className = photo ? 'peer-caret has-photo' : 'peer-caret'
  el.setAttribute('style', `--peer: ${c.color}${photo ? `; --peer-photo: url("${photo}")` : ''}`)
  el.setAttribute('data-peer', c.name)
  el.setAttribute('data-user', c.user)
  el.setAttribute('aria-hidden', 'true')
  // The name is drawn by CSS from `data-peer` (`::after`): never part of the text, its
  // copies, find or what a screen reader reads.
  return el
}

function build(doc: PMNodeType, list: readonly PeerCursor[]): DecorationSet {
  if (!list.length) return DecorationSet.empty
  const max = doc.content.size
  const decos: Decoration[] = []
  for (const c of list) {
    const head = Math.max(0, Math.min(c.head, max))
    const anchor = Math.max(0, Math.min(c.anchor, max))
    const from = Math.min(head, anchor)
    const to = Math.max(head, anchor)
    if (to > from)
      decos.push(
        Decoration.inline(
          from,
          to,
          { class: 'peer-selection', style: `--peer: ${c.color}`, 'data-peer': c.name },
          { inclusiveStart: false, inclusiveEnd: false },
        ),
      )
    decos.push(
      Decoration.widget(head, () => caret(c), {
        side: -1,
        // A new label (shown again, then fading) each time the writer moves.
        key: `peer-${c.user}-${c.at}-${c.color}-${c.photo ?? ''}`,
        ignoreSelection: true,
      }),
    )
  }
  return DecorationSet.create(doc, decos)
}

/** Shows the other writers' cursors; `list` replaces the last ones. */
export function setPeerCursors(view: EditorView, list: readonly PeerCursor[]) {
  // Not while the writer composes: a caret drawn at their own ends the composition in WebKit.
  afterComposition(view, peerCursorsKey, () => {
    if (view.isDestroyed) return
    const now = peerCursorsKey.getState(view.state)?.cursors ?? []
    if (!now.length && !list.length) return
    if (JSON.stringify(now) === JSON.stringify(list)) return
    const tr = view.state.tr.setMeta(peerCursorsKey, list).setMeta('addToHistory', false)
    view.dispatch(keepDomSelection(view, tr))
  })
}

/** The other writers' cursors drawn over the text (see `setPeerCursors`). */
export const PeerCursors = Extension.create({
  name: 'shiroPeerCursors',
  addProseMirrorPlugins() {
    return [
      new Plugin<CursorsState>({
        key: peerCursorsKey,
        state: {
          init: () => ({ cursors: [], set: DecorationSet.empty }),
          apply(tr, old) {
            const next = tr.getMeta(peerCursorsKey) as readonly PeerCursor[] | undefined
            if (next) return { cursors: next, set: build(tr.doc, next) }
            if (!tr.docChanged || !old.cursors.length) return old
            // Until the next update, each cursor follows the text around it.
            const cursors = old.cursors.map((c) => ({
              ...c,
              anchor: tr.mapping.map(c.anchor, -1),
              head: tr.mapping.map(c.head, -1),
            }))
            return { cursors, set: old.set.map(tr.mapping, tr.doc) }
          },
        },
        props: {
          decorations: (state) => peerCursorsKey.getState(state)?.set ?? DecorationSet.empty,
        },
      }),
    ]
  },
})
