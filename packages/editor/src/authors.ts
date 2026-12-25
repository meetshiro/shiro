import { Extension } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Who wrote what, over the text of a shared cloud book (docs/coediting/README.md): recent edits by
 * co-authors underlined in each one's colour, the name on hover. The stretches come from the
 * scene's `Y.Text` (live.ts `memberRanges`); between two readings of it they follow the text.
 * Not an edit: no undo step, nothing saved.
 */
export interface AuthorMark {
  from: number
  to: number
  /** A CSS colour from the design tokens, as `var(--peer-2)`. */
  color: string
  name: string
}

interface AuthorsState {
  marks: readonly AuthorMark[]
  set: DecorationSet
}

export const authorMarksKey = new PluginKey<AuthorsState>('shiroAuthorMarks')

function build(doc: PMNodeType, marks: readonly AuthorMark[]): DecorationSet {
  if (!marks.length) return DecorationSet.empty
  const max = doc.content.size
  const decos: Decoration[] = []
  for (const m of marks) {
    const from = Math.max(0, Math.min(m.from, max))
    const to = Math.max(0, Math.min(m.to, max))
    if (to > from)
      decos.push(
        Decoration.inline(from, to, {
          class: 'by-peer',
          style: `--peer: ${m.color}`,
          'data-by': m.name,
          title: m.name,
        }),
      )
  }
  return DecorationSet.create(doc, decos)
}

/** Shows who wrote what; `marks` replaces the last ones. */
export function setAuthorMarks(view: EditorView, marks: readonly AuthorMark[]) {
  const now = authorMarksKey.getState(view.state)?.marks ?? []
  if (!now.length && !marks.length) return
  if (JSON.stringify(now) === JSON.stringify(marks)) return
  view.dispatch(view.state.tr.setMeta(authorMarksKey, marks).setMeta('addToHistory', false))
}

/** The author colours over the text (see `setAuthorMarks`). */
export const AuthorMarks = Extension.create({
  name: 'shiroAuthorMarks',
  addProseMirrorPlugins() {
    return [
      new Plugin<AuthorsState>({
        key: authorMarksKey,
        state: {
          init: () => ({ marks: [], set: DecorationSet.empty }),
          apply(tr, old) {
            const next = tr.getMeta(authorMarksKey) as readonly AuthorMark[] | undefined
            if (next) return { marks: next, set: build(tr.doc, next) }
            if (!tr.docChanged || !old.marks.length) return old
            const marks = old.marks.map((m) => ({
              ...m,
              from: tr.mapping.map(m.from, 1),
              to: tr.mapping.map(m.to, -1),
            }))
            return { marks, set: old.set.map(tr.mapping, tr.doc) }
          },
        },
        props: {
          decorations: (state) => authorMarksKey.getState(state)?.set ?? DecorationSet.empty,
        },
      }),
    ]
  },
})
