import { TextSelection, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/**
 * Takes the selection as the page has it into a change that is not the writer's: a co-author's
 * caret drawn, their words put in.
 *
 * The browser tells the editor of a click a frame later, or more on a busy page. A change drawn in
 * between put the editor's own selection back, still the one before the click: the word the writer
 * had just double-clicked was let go, and the caret went back where it was.
 */
export function keepDomSelection(view: EditorView, tr: Transaction): Transaction {
  // An editor being made again is not on the page: Tiptap stands in for its view, with no `dom`.
  if (!('dom' in view)) return tr
  if (tr.selectionSet || view.composing || !view.editable || !view.hasFocus()) return tr
  const now = view.state.selection
  if (!(now instanceof TextSelection)) return tr
  const dom = view.dom.ownerDocument.getSelection()
  if (!dom?.anchorNode || !dom.focusNode) return tr
  if (!view.dom.contains(dom.anchorNode) || !view.dom.contains(dom.focusNode)) return tr
  let anchor: number
  let head: number
  try {
    anchor = view.posAtDOM(dom.anchorNode, dom.anchorOffset)
    head = view.posAtDOM(dom.focusNode, dom.focusOffset)
  } catch {
    return tr
  }
  if (anchor === now.anchor && head === now.head) return tr
  const inText = (pos: number) => tr.before.resolve(pos).parent.inlineContent
  if (!inText(anchor) || !inText(head)) return tr
  const at = (pos: number) => tr.doc.resolve(tr.mapping.map(pos))
  return tr.setSelection(TextSelection.between(at(anchor), at(head)))
}
