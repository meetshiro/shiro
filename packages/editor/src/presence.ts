import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { keepDomSelection } from './domSelection'

/**
 * Presence in a shared cloud project (spec section 12): the paragraph each other writer is in,
 * shown as a bar in the margin beside it in their colour, with their name on hover. A place is a
 * top-level block by its index, within its scene in a continuous view: every device parses a
 * scene's Markdown the same way, so an index means the same paragraph everywhere. Writers on a
 * build with live editing also share their caret and selection (cursors.ts), drawn instead; the
 * bar stays for writers on an older build, who share only the paragraph.
 */
export interface BlockSpot {
  /** The scene, in a continuous view; null in a single scene. */
  scene: string | null
  block: number
}

export interface PeerMark {
  /** In a continuous view, the scene the block is in; a single scene ignores it. */
  scene?: string | null
  block: number
  /** A CSS colour from the design tokens, as `var(--peer-2)`. */
  color: string
  name: string
  /** Typed in the last few seconds: the bar shows at full strength. */
  typing?: boolean
}

interface PeersState {
  marks: readonly PeerMark[]
  set: DecorationSet
}

export const peersKey = new PluginKey<PeersState>('shiroPeers')

const isSections = (doc: PMNode) => doc.firstChild?.type.name === 'sceneSection'

/** The block holding the caret: its index, and its scene in a continuous view. */
export function blockSpot(state: EditorState): BlockSpot | null {
  const { $head } = state.selection
  if (isSections(state.doc)) {
    if ($head.depth < 2) return null
    return { scene: String($head.node(1).attrs.id), block: $head.index(1) }
  }
  if ($head.depth < 1) return null
  return { scene: null, block: $head.index(0) }
}

/**
 * Where a block starts, by its index (in `scene`, in a continuous view). An index past the end,
 * from a device a paragraph ahead, lands on the last block.
 */
export function blockAt(
  doc: PMNode,
  spot: { scene?: string | null; block: number },
): { from: number; node: PMNode } | null {
  let parent: PMNode = doc
  let start = 0
  if (isSections(doc)) {
    let found: { node: PMNode; pos: number } | null = null
    doc.forEach((node, pos) => {
      if (!found && spot.scene && node.attrs.id === spot.scene) found = { node, pos }
    })
    if (!found) return null
    parent = (found as { node: PMNode }).node
    start = (found as { pos: number }).pos + 1
  }
  if (!parent.childCount || !Number.isInteger(spot.block) || spot.block < 0) return null
  const index = Math.min(spot.block, parent.childCount - 1)
  let pos = start
  for (let i = 0; i < index; i++) pos += parent.child(i).nodeSize
  return { from: pos, node: parent.child(index) }
}

function build(doc: PMNode, marks: readonly PeerMark[]): DecorationSet {
  if (!marks.length) return DecorationSet.empty
  // Two writers in one paragraph share one bar, in the first one's colour, with both names.
  const byBlock = new Map<number, { node: PMNode; marks: PeerMark[] }>()
  for (const m of marks) {
    const at = blockAt(doc, m)
    if (!at) continue
    const here = byBlock.get(at.from) ?? { node: at.node, marks: [] }
    here.marks.push(m)
    byBlock.set(at.from, here)
  }
  const decos = [...byBlock].map(([from, { node, marks: here }]) =>
    Decoration.node(from, from + node.nodeSize, {
      class: here.some((m) => m.typing) ? 'peer-here peer-typing' : 'peer-here',
      style: `--peer: ${here[0]!.color}`,
      'data-peer': here.map((m) => m.name).join(', '),
    }),
  )
  return DecorationSet.create(doc, decos)
}

/** Shows where the other writers are; `marks` replaces the last ones. Not an edit: no undo step. */
export function setPeerMarks(view: EditorView, marks: readonly PeerMark[]) {
  const now = peersKey.getState(view.state)?.marks ?? []
  if (!now.length && !marks.length) return
  const tr = view.state.tr.setMeta(peersKey, marks).setMeta('addToHistory', false)
  view.dispatch(keepDomSelection(view, tr))
}

/** The other writers' paragraphs, drawn over the text (see `setPeerMarks`). */
export const PeerMarks = Extension.create({
  name: 'shiroPeerMarks',
  addProseMirrorPlugins() {
    return [
      new Plugin<PeersState>({
        key: peersKey,
        state: {
          init: () => ({ marks: [], set: DecorationSet.empty }),
          apply(tr, old) {
            const marks = tr.getMeta(peersKey) as readonly PeerMark[] | undefined
            if (!marks && !tr.docChanged) return old
            // Places are paragraph indexes, so they are found again rather than mapped.
            const next = marks ?? old.marks
            return { marks: next, set: build(tr.doc, next) }
          },
        },
        props: {
          decorations: (state) => peersKey.getState(state)?.set ?? DecorationSet.empty,
        },
      }),
    ]
  },
})
