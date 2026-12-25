import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/** The `/word` being typed: where its slash sits, where the caret is, and the word after it. */
export interface SlashQuery {
  from: number
  to: number
  query: string
}

export interface SlashMenuOptions {
  /** The query as it changes, or null when the menu closes. */
  onChange: (q: SlashQuery | null) => void
  /** Keys while the menu is open (arrows, Enter, Tab, Escape); true when the menu used it. */
  onKey: (e: KeyboardEvent) => boolean
}

export const slashMenuKey = new PluginKey<{ from: number } | null>('shiroSlashMenu')

/** The `/word` from `from` to the caret, or null once it is no longer one. */
function queryAt(state: EditorState, from: number): SlashQuery | null {
  const { selection, doc } = state
  if (!selection.empty || from < 0 || from >= doc.content.size) return null
  const $from = doc.resolve(from)
  const head = selection.head
  if (head <= from || head > $from.end() || $from.parent !== selection.$head.parent) return null
  const text = doc.textBetween(from, head, '\n', '\n')
  // A space right after the slash, a line break or a long run of words means prose, not a command.
  if (!text.startsWith('/') || /^\/\s|\n/.test(text) || text.length > 32) return null
  return { from, to: head, query: text.slice(1) }
}

/** The query under the caret while the menu is open. */
export function slashQuery(state: EditorState): SlashQuery | null {
  const open = slashMenuKey.getState(state)
  return open ? queryAt(state, open.from) : null
}

/** Closes the menu and leaves what was typed in the text. */
export function closeSlashMenu(view: EditorView) {
  if (slashMenuKey.getState(view.state)) view.dispatch(view.state.tr.setMeta(slashMenuKey, 'close'))
}

/**
 * Opens the menu from a key rather than a typed slash (the phone's keyboard bar: on an iPhone the
 * slash is on the second layer of keys). The slash goes into the text at the caret, after a space
 * when the caret follows a word, so the word typed next filters the menu as usual.
 */
export function openSlashMenu(view: EditorView): boolean {
  const { from, to, $from } = view.state.selection
  if (!view.editable || !$from.parent.isTextblock || $from.parent.type.spec.code) return false
  const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n')
  const lead = before && !/\s$/.test(before) ? ' ' : ''
  const at = from + lead.length
  const tr = view.state.tr.insertText(`${lead}/`, from, to)
  tr.setSelection(TextSelection.create(tr.doc, at + 1))
  view.dispatch(tr.setMeta(slashMenuKey, { from: at }).scrollIntoView())
  view.focus()
  return true
}

/** Removes the `/word` the menu was opened with, ready for the command picked. */
export function clearSlashQuery(view: EditorView): boolean {
  const q = slashQuery(view.state)
  if (!q) return false
  view.dispatch(view.state.tr.delete(q.from, q.to).setMeta(slashMenuKey, 'close'))
  return true
}

/**
 * The slash menu's trigger. Typing `/` at the start of a line or after a space opens it; the
 * word typed after the slash filters it, in the text, as in most editors. It closes when the caret
 * leaves the word, the slash is deleted, or the word turns into prose.
 */
export const SlashMenu = Extension.create<SlashMenuOptions>({
  name: 'shiroSlashMenu',
  addOptions() {
    return { onChange: () => {}, onKey: () => false }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    let last: SlashQuery | null = null
    return [
      new Plugin<{ from: number } | null>({
        key: slashMenuKey,
        state: {
          init: () => null,
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(slashMenuKey) as { from: number } | 'close' | undefined
            if (meta === 'close') return null
            const open = meta ?? (prev && { from: tr.mapping.map(prev.from) })
            return open && queryAt(state, open.from) ? open : null
          },
        },
        props: {
          handleTextInput(view, from, to, text) {
            if (text !== '/' || !view.editable || from !== to) return false
            // Where the text goes, not the state's selection: after Home or a click, the browser's
            // caret can be ahead of it.
            const $from = view.state.doc.resolve(from)
            if (!$from.parent.isTextblock || $from.parent.type.spec.code) return false
            const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n')
            if (before && !/\s$/.test(before)) return false
            const tr = view.state.tr.insertText('/', from, to)
            tr.setSelection(TextSelection.create(tr.doc, from + 1))
            view.dispatch(tr.setMeta(slashMenuKey, { from }))
            return true
          },
          handleKeyDown(view, e) {
            return !!slashQuery(view.state) && opts.onKey(e)
          },
        },
        view: () => ({
          update(view) {
            const q = slashQuery(view.state)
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
