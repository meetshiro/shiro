import { mergeAttributes, Node } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Footnotes in the text. A note is one inline node holding its text as inline Markdown; the
 * scene's file keeps Markdown footnotes (`[^1]` in the text, `[^1]: text` at the end), which
 * compile already turns into notes at the foot of the page, the end of the chapter or the book.
 * Numbers follow reading order and are shown, never stored in the text.
 */
export interface FootnoteOptions {
  /** A note to edit: a click on its number, Enter on it, or one just inserted. */
  onOpen: (pos: number) => void
  /** What a screen reader says for note `n`. */
  label: (n: number) => string
  /** The keys that insert a note, in ProseMirror's form; null leaves them to the host. */
  keys: string | null
}

export interface FootnoteView {
  pos: number
  n: number
  id: string
  text: string
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    footnote: {
      /** A new, empty note after the selection, opened for its text. */
      insertFootnote: () => ReturnType
    }
  }
}

interface FootnoteState {
  decos: DecorationSet
  /** A note just inserted, to open for its text. */
  open: number | null
}

export const footnoteKey = new PluginKey<FootnoteState>('shiroFootnotes')

/** Every note in reading order, numbered from 1. */
export function footnotes(doc: PMNodeType): FootnoteView[] {
  const out: FootnoteView[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'footnote') return true
    out.push({
      pos,
      n: out.length + 1,
      id: String(node.attrs.id ?? ''),
      text: String(node.attrs.text ?? ''),
    })
    return false
  })
  return out
}

/** The note at `pos`, if there is one. */
export function footnoteAt(state: EditorState, pos: number): FootnoteView | null {
  return footnotes(state.doc).find((f) => f.pos === pos) ?? null
}

/** Changes a note's text (inline Markdown), as an edit of the scene that undo reverts. */
export function setFootnoteText(view: EditorView, pos: number, text: string): boolean {
  const node = view.state.doc.nodeAt(pos)
  if (node?.type.name !== 'footnote') return false
  if (node.attrs.text === text) return true
  view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, text }))
  return true
}

/** Removes a note and its number. */
export function removeFootnote(view: EditorView, pos: number): boolean {
  const node = view.state.doc.nodeAt(pos)
  if (node?.type.name !== 'footnote') return false
  view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize))
  return true
}

function nextId(doc: PMNodeType): string {
  let max = 0
  for (const f of footnotes(doc)) if (/^\d+$/.test(f.id)) max = Math.max(max, Number(f.id))
  return String(max + 1)
}

export const Footnote = Node.create<FootnoteOptions>({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  marks: '',

  addOptions() {
    return { onOpen: () => {}, label: (n) => `Note ${n}`, keys: 'Mod-Alt-f' }
  },

  addAttributes() {
    return {
      id: {
        default: '1',
        parseHTML: (el) => el.getAttribute('data-footnote') ?? '1',
        renderHTML: (a) => ({ 'data-footnote': a.id }),
      },
      text: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-text') ?? '',
        renderHTML: (a) => ({ 'data-text': a.text }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'sup[data-footnote]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['sup', mergeAttributes(HTMLAttributes, { class: 'footnote-ref', role: 'doc-noteref' })]
  },

  renderText() {
    return ''
  },

  addCommands() {
    return {
      insertFootnote:
        () =>
        ({ state, dispatch }) => {
          const type = state.schema.nodes.footnote
          const { $to } = state.selection
          if (!type || !$to.parent.inlineContent || $to.parent.type.spec.code) return false
          if (dispatch) {
            const at = state.selection.to
            const tr = state.tr.insert(at, type.create({ id: nextId(state.doc), text: '' }))
            tr.setSelection(NodeSelection.create(tr.doc, at))
            dispatch(tr.setMeta(footnoteKey, { open: at }).scrollIntoView())
          }
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    const keys = this.options.keys
    return keys ? { [keys]: () => this.editor.commands.insertFootnote() } : {}
  },

  addProseMirrorPlugins() {
    const opts = this.options
    const numbers = (doc: PMNodeType) =>
      DecorationSet.create(
        doc,
        footnotes(doc).map((f) =>
          Decoration.node(f.pos, f.pos + 1, {
            'data-n': String(f.n),
            'aria-label': opts.label(f.n),
            title: f.text || opts.label(f.n),
          }),
        ),
      )
    let opened: number | null = null
    return [
      new Plugin<FootnoteState>({
        key: footnoteKey,
        state: {
          init: (_, state) => ({ decos: numbers(state.doc), open: null }),
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(footnoteKey) as { open: number } | undefined
            const decos = tr.docChanged ? numbers(state.doc) : old.decos
            return { decos, open: meta ? meta.open : null }
          },
        },
        props: {
          decorations: (state) => footnoteKey.getState(state)?.decos,
          handleClickOn(_view, _pos, node, nodePos) {
            if (node.type.name !== 'footnote') return false
            opts.onOpen(nodePos)
            return true
          },
          handleKeyDown(view, e) {
            const sel = view.state.selection
            if (
              e.key !== 'Enter' ||
              !(sel instanceof NodeSelection) ||
              sel.node.type.name !== 'footnote'
            )
              return false
            opts.onOpen(sel.from)
            return true
          },
        },
        view: () => ({
          update(view) {
            const open = footnoteKey.getState(view.state)?.open ?? null
            if (open !== null && open !== opened) opts.onOpen(open)
            opened = open
          },
        }),
      }),
    ]
  },
})
