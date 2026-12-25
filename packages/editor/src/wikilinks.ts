import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/** The `[[words` being typed: where the brackets open, where the caret is, the words after them. */
export interface LinkQuery {
  from: number
  to: number
  query: string
}

export interface LinkMenuOptions {
  /** The query as it changes, or null when the menu closes. */
  onChange: (q: LinkQuery | null) => void
  /** Keys while the menu is open (arrows, Enter, Tab, Escape); true when the menu used it. */
  onKey: (e: KeyboardEvent) => boolean
}

export const linkMenuKey = new PluginKey<{ from: number } | null>('shiroLinkMenu')

/** The `[[words` from `from` to the caret, or null once it is no longer one. */
function queryAt(state: EditorState, from: number): LinkQuery | null {
  const { selection, doc } = state
  if (!selection.empty || from < 0 || from + 2 > doc.content.size) return null
  const $from = doc.resolve(from)
  const head = selection.head
  if (head < from + 2 || head > $from.end() || $from.parent !== selection.$head.parent) return null
  const text = doc.textBetween(from, head, '\n', '\n')
  // Closed, a heading or other words chosen by hand, a line break, or a long run of prose.
  if (!text.startsWith('[[') || /[[\]|#\n]/.test(text.slice(2)) || text.length > 64) return null
  return { from, to: head, query: text.slice(2) }
}

/** The query under the caret while the menu is open. */
export function linkQuery(state: EditorState): LinkQuery | null {
  const open = linkMenuKey.getState(state)
  return open ? queryAt(state, open.from) : null
}

/** Closes the menu and leaves what was typed in the text. */
export function closeLinkMenu(view: EditorView) {
  if (linkMenuKey.getState(view.state)) view.dispatch(view.state.tr.setMeta(linkMenuKey, 'close'))
}

/**
 * Puts the link chosen in place of the `[[words` typed (and of the `]]` right after the caret, if
 * the writer typed it first), with the caret after it.
 */
export function insertLink(view: EditorView, link: string): boolean {
  const q = linkQuery(view.state)
  if (!q) return false
  const { doc } = view.state
  const after = doc.textBetween(q.to, Math.min(q.to + 2, doc.resolve(q.to).end()), '\n', '\n')
  const to = after === ']]' ? q.to + 2 : q.to
  const tr = view.state.tr.insertText(link, q.from, to).setMeta(linkMenuKey, 'close')
  tr.setSelection(TextSelection.create(tr.doc, q.from + link.length))
  view.dispatch(tr.scrollIntoView())
  return true
}

/**
 * The link menu's trigger: typing `[[` opens it, and the words typed after the brackets filter
 * it, in the text, as in Obsidian. It closes when the caret leaves the words, the brackets are
 * deleted or closed, or the words run on into prose.
 */
export const LinkMenu = Extension.create<LinkMenuOptions>({
  name: 'shiroLinkMenu',
  addOptions() {
    return { onChange: () => {}, onKey: () => false }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    let last: LinkQuery | null = null
    return [
      new Plugin<{ from: number } | null>({
        key: linkMenuKey,
        state: {
          init: () => null,
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(linkMenuKey) as { from: number } | 'close' | undefined
            if (meta === 'close') return null
            const open = meta ?? (prev && { from: tr.mapping.map(prev.from) })
            return open && queryAt(state, open.from) ? open : null
          },
        },
        props: {
          handleTextInput(view, from, to, text) {
            if (text !== '[' || !view.editable || from !== to) return false
            const $from = view.state.doc.resolve(from)
            if (!$from.parent.isTextblock || $from.parent.type.spec.code) return false
            if ($from.parentOffset < 1) return false
            const before = view.state.doc.textBetween(from - 1, from, '\n', '\n')
            if (before !== '[') return false
            const tr = view.state.tr.insertText('[', from, to)
            tr.setSelection(TextSelection.create(tr.doc, from + 1))
            view.dispatch(tr.setMeta(linkMenuKey, { from: from - 1 }))
            return true
          },
          handleKeyDown(view, e) {
            return !!linkQuery(view.state) && opts.onKey(e)
          },
        },
        view: () => ({
          update(view) {
            const q = linkQuery(view.state)
            if (q?.from === last?.from && q?.to === last?.to && q?.query === last?.query) return
            last = q
            opts.onChange(q)
          },
          destroy() {
            if (last) opts.onChange(null)
            last = null
          },
        }),
      }),
    ]
  },
})
