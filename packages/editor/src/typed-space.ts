import { Fragment } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'

/**
 * The spaces the writer has just typed at the end of a block, put back on that block as it was
 * read from Markdown. Markdown does not keep the spaces that end a paragraph, so the text a block
 * is read from (the shared text of a live scene, the file of a scene reloaded in place) has none
 * until the next word is typed. Without this, a co-author's keystroke in the same paragraph, or a
 * change to the file from outside, took them away, and the writer's next word joined the one
 * before.
 *
 * `now` is what the document holds between `from` and `to`, `next` what is about to replace it.
 * Returns `next`, with the spaces added when the caret sits right after them in a block that is
 * still there.
 */
export function keepTypedSpace(
  state: EditorState,
  from: number,
  to: number,
  now: Fragment,
  next: Fragment,
): Fragment {
  const { selection, doc, schema } = state
  const $head = selection.$head
  const block = $head.parent
  if (!selection.empty || $head.pos <= from || $head.pos >= to) return next
  if (!block.isTextblock || $head.parentOffset !== block.content.size) return next
  const spaces = /[ \t]+$/.exec(block.lastChild?.isText ? (block.lastChild.text ?? '') : '')?.[0]
  if (!spaces) return next
  // The same block in what was read: the same place at each depth, in a node of the same type.
  const $from = doc.resolve(from)
  const top = $from.depth
  if ($head.depth <= top) return next
  const path: number[] = []
  for (let d = top; d < $head.depth; d++)
    path.push($head.index(d) - (d === top ? $from.index(top) : 0))
  const put = (nodes: Fragment, depth: number, exact: boolean): Fragment | null => {
    const i = path[depth]!
    const node = i >= 0 && i < nodes.childCount ? nodes.child(i) : null
    if (!node || node.type !== $head.node(top + depth + 1).type) return null
    if (depth < path.length - 1) {
      const inner = put(node.content, depth + 1, exact)
      return inner && nodes.replaceChild(i, node.copy(inner))
    }
    if (!node.isTextblock || /\s$/.test(node.textContent)) return null
    // Found by counting from one end, among blocks that came or went: only the very same text.
    if (exact && node.textContent !== block.textContent.slice(0, -spaces.length)) return null
    const marks = node.lastChild?.isText ? node.lastChild.marks : []
    const typed = Fragment.from(schema.text(spaces, marks))
    return nodes.replaceChild(i, node.copy(node.content.append(typed)))
  }
  // As many blocks as before: the block is where it was, whatever a co-author changed in it.
  if (now.childCount === next.childCount) return put(next, 0, false) ?? next
  // Blocks were added or removed around it: it is as far from the start as before, or from the
  // end, and is taken only when it reads the same.
  const first = path[0]!
  const atStart = put(next, 0, true)
  if (atStart) return atStart
  path[0] = next.childCount - (now.childCount - first)
  const atEnd = put(next, 0, true)
  path[0] = first
  return atEnd ?? next
}
