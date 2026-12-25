import type { HighlightColor } from '@shiro/core'
import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { touchedBlocks } from './touched'

/**
 * Spots the writer flagged to come back to: `TK` (to come) and `[[TK: check the date]]`, drawn
 * quietly in the text. `==highlights==` are a mark of their own; both are listed by `markersIn`
 * and counted before publishing. Paragraphs and headings also read their direction from their
 * first strong letter (`dir="auto"`), so a line in Arabic or Hebrew reads right to left.
 */
export const markersKey = new PluginKey<DecorationSet>('shiroMarkers')

const TK = /\bTK\b|\[\[TK[^\]]*\]\]/g

function blockMarkers(node: PMNode, pos: number): Decoration[] {
  const text = node.textBetween(0, node.content.size, undefined, '￼')
  return [...text.matchAll(TK)].map((m) =>
    Decoration.inline(pos + 1 + m.index, pos + 1 + m.index + m[0].length, {
      class: 'tk-marker',
      'aria-description': 'To come',
    }),
  )
}

function build(state: EditorState) {
  const decos: Decoration[] = []
  state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    decos.push(...blockMarkers(node, pos))
    return false
  })
  return DecorationSet.create(state.doc, decos)
}

/** A spot flagged in the text: a TK placeholder or a highlight, with its colour. */
export interface TextMarker {
  from: number
  to: number
  text: string
  kind: 'tk' | 'highlight'
  /** A highlight's colour (`HIGHLIGHT_COLORS`). */
  color?: HighlightColor
}

/**
 * Every flagged spot in the text, in reading order: TK placeholders, and highlights (one per run
 * of the same colour, bold or links inside it included). A highlight comes before a placeholder
 * it holds, as `findMarkers` lists them from the file.
 */
export function markersIn(state: EditorState): TextMarker[] {
  const out: TextMarker[] = []
  for (const d of markersKey.getState(state)?.find() ?? [])
    out.push({ from: d.from, to: d.to, text: state.doc.textBetween(d.from, d.to), kind: 'tk' })
  let run: TextMarker | null = null
  state.doc.descendants((n, pos) => {
    if (n.isBlock && run) run = null
    if (!n.isText) return true
    const m = n.marks.find((x) => x.type.name === 'highlight')
    const color = (m?.attrs.color as HighlightColor | null) ?? 'yellow'
    if (m && run && run.to === pos && run.color === color) {
      run.to = pos + n.nodeSize
      run.text += n.text ?? ''
    } else if (m)
      out.push(
        (run = { from: pos, to: pos + n.nodeSize, text: n.text ?? '', kind: 'highlight', color }),
      )
    else run = null
    return false
  })
  return out.sort((a, b) => a.from - b.from || (a.kind === 'tk' ? 1 : b.kind === 'tk' ? -1 : 0))
}

/** Text as lists compare it: spaces folded. */
const fold = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * The marker a list of the whole book points at (`bookMarkers`): the `nth` of the scene's markers
 * that show `text`. Null when the text no longer holds it.
 */
export function findMarker(
  state: EditorState,
  text: string,
  nth = 0,
  /** Only this stretch of the text: one scene of the continuous view. */
  within?: { from: number; to: number } | null,
): TextMarker | null {
  const want = fold(text)
  return (
    markersIn(state).filter(
      (m) => fold(m.text) === want && (!within || (m.from >= within.from && m.to <= within.to)),
    )[nth] ?? null
  )
}

export const ShiroMarkers = Extension.create({
  name: 'shiroMarkers',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          dir: { default: 'auto', rendered: true, renderHTML: () => ({ dir: 'auto' }) },
        },
      },
    ]
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: markersKey,
        state: {
          init: (_, state) => build(state),
          apply(tr, old, _prev, state) {
            if (!tr.docChanged) return old
            let set = old.map(tr.mapping, tr.doc)
            for (const { node, pos } of touchedBlocks(tr))
              set = set
                .remove(set.find(pos, pos + node.nodeSize))
                .add(state.doc, blockMarkers(node, pos))
            return set
          },
        },
        props: { decorations: (state) => markersKey.getState(state) },
      }),
    ]
  },
})
