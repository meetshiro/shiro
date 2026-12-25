import { mergeAttributes, Node } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { changedSpan } from './touched'

/**
 * Prompts (docs/templates): the questions a template leaves in a scene, shown as faint italic text
 * in the manuscript's typeface. A prompt is an empty block that shows its question; the moment the
 * writer types in it, it becomes an ordinary paragraph holding what they typed, and the question
 * is gone. Enter on a prompt leaves it and starts a paragraph below; Backspace or Delete on it
 * removes it. In the file a prompt is `%%? question%%`, a private note, so word counts, Compile,
 * exports and read-aloud skip it as they skip every private note.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    prompt: {
      /** Inserts prompts (one per question) after the block holding the selection. */
      insertPrompts: (questions: string[]) => ReturnType
    }
  }
}

export const promptKey = new PluginKey('shiroPrompts')

/**
 * A prompt that opens on a short name and a colon ("Must do: …", "À faire : …") as its name and
 * the rest, so a narrow place (the pane beside the text) can show the name above the guidance.
 */
export function promptParts(text: unknown): { 'data-label'?: string; 'data-rest'?: string } {
  if (typeof text !== 'string') return {}
  const m = /^([^:?.!\n]{1,32}?)\s?:\s+(\S[\s\S]*)$/.exec(text.trim())
  return m ? { 'data-label': m[1]!.trim(), 'data-rest': m[2]! } : {}
}

export const Prompt = Node.create({
  name: 'prompt',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      text: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-prompt') ?? '',
        renderHTML: (attrs) => ({ 'data-prompt': attrs.text, ...promptParts(attrs.text) }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'p[data-prompt]', priority: 60 }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['p', mergeAttributes(HTMLAttributes, { class: 'shiro-prompt' }), 0]
  },

  addCommands() {
    return {
      insertPrompts:
        (questions) =>
        ({ state, tr, dispatch }) => {
          const list = questions.map((q) => q.trim()).filter(Boolean)
          if (!list.length) return false
          const { $from } = state.selection
          // After the top-level block (or the scene section's block) holding the caret.
          let depth = $from.depth
          while (depth > 1 && $from.node(depth - 1).type.name !== 'sceneSection') depth--
          const at = depth >= 1 ? $from.after(depth) : state.doc.content.size
          const type = state.schema.nodes.prompt!
          const nodes = list.map((text) => type.create({ text }))
          if (dispatch) dispatch(tr.insert(at, nodes).scrollIntoView())
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    const removeEmpty = () => {
      const { state, view } = this.editor
      const { $from, empty } = state.selection
      if (!empty || $from.parent.type.name !== 'prompt' || $from.parent.content.size) return false
      const from = $from.before()
      view.dispatch(state.tr.delete(from, from + $from.parent.nodeSize))
      return true
    }
    return { Backspace: removeEmpty, Delete: removeEmpty }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: promptKey,
        // Typing in a prompt makes it a paragraph: the question goes, the writer's words stay.
        appendTransaction: (trs, _old, state) => {
          // Only where the text changed: a prompt gets text by being typed or pasted in.
          const span = changedSpan(trs, state.doc)
          if (!span) return null
          const para = state.schema.nodes.paragraph!
          let tr = null as ReturnType<typeof state.tr.setNodeMarkup> | null
          state.doc.nodesBetween(span.from, span.to, (node, pos) => {
            if (node.type.name !== 'prompt') return node.isBlock && !node.isTextblock
            if (node.content.size) tr = (tr ?? state.tr).setNodeMarkup(pos, para)
            return false
          })
          return tr
        },
      }),
    ]
  },
})

/** The questions of every prompt left in a document. */
export function promptsLeft(doc: PMNodeType): string[] {
  const out: string[] = []
  doc.descendants((n) => {
    if (n.type.name === 'prompt') out.push(String(n.attrs.text ?? ''))
  })
  return out
}
