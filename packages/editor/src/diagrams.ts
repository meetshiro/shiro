import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import {
  Decoration,
  DecorationSet,
  type EditorView,
  type NodeView,
  type ViewMutationRecord,
} from '@tiptap/pm/view'

/**
 * A fenced ```mermaid block as a diagram (option D2 B): at rest only the drawing shows; a click on
 * it opens its code under it, with the drawing kept live above, and leaving the block closes it.
 * The file keeps the block as written, so Obsidian and GitHub draw the same text.
 */

export interface DiagramOptions {
  /** Draws the code as SVG; null leaves the block as plain code (tests, the CLI). */
  draw: ((code: string) => Promise<{ svg?: string; error?: string }>) | null
  /** Accessible name of the drawing, and the hint under the code. */
  label: string
  editHint: string
  empty: string
  /** The words for a block whose code does not draw. */
  broken: string
}

export const DIAGRAM_LANGS = new Set(['mermaid'])
export const isDiagram = (n: PMNode) =>
  n.type.name === 'codeBlock' && DIAGRAM_LANGS.has(String(n.attrs.language ?? '').toLowerCase())

export const diagramKey = new PluginKey('shiroDiagramEditing')

/** Marks the diagram the caret is in, so its code shows. */
export function diagramEditing() {
  return new Plugin({
    key: diagramKey,
    props: {
      decorations(state) {
        const { $from } = state.selection
        for (let d = $from.depth; d > 0; d--) {
          const n = $from.node(d)
          if (isDiagram(n)) {
            const at = $from.before(d)
            return DecorationSet.create(state.doc, [
              Decoration.node(at, at + n.nodeSize, { class: 'editing' }),
            ])
          }
        }
        return DecorationSet.empty
      },
    },
  })
}

export class DiagramView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private drawing: HTMLElement
  private status: HTMLElement
  private timer: ReturnType<typeof setTimeout> | null = null
  private drawn = ''
  private ticket = 0

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private opts: DiagramOptions,
  ) {
    this.dom = document.createElement('div')
    this.dom.className = 'diagram-block'
    this.drawing = document.createElement('div')
    this.drawing.className = 'diagram-drawing'
    this.drawing.contentEditable = 'false'
    this.drawing.setAttribute('role', 'img')
    this.drawing.setAttribute('aria-label', opts.label)
    this.drawing.tabIndex = 0
    this.drawing.addEventListener('mousedown', (e) => {
      e.preventDefault()
      this.openCode()
    })
    this.drawing.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.openCode()
      }
    })
    const pre = document.createElement('pre')
    pre.className = 'code-block diagram-code'
    pre.spellcheck = false
    this.contentDOM = document.createElement('code')
    pre.append(this.contentDOM)
    this.status = document.createElement('p')
    this.status.className = 'diagram-status'
    this.status.contentEditable = 'false'
    this.status.textContent = opts.editHint
    this.dom.append(this.drawing, pre, this.status)
    this.draw()
  }

  /** Puts the caret at the end of the code, which opens it. */
  private openCode() {
    const pos = this.getPos()
    if (pos === undefined || !this.view.editable) return
    const end = pos + this.node.nodeSize - 1
    this.view.dispatch(
      this.view.state.tr.setSelection(TextSelection.create(this.view.state.doc, end)),
    )
    this.view.focus()
  }

  private draw() {
    const code = this.node.textContent
    if (code === this.drawn) return
    this.drawn = code
    if (!code.trim()) {
      this.drawing.replaceChildren()
      this.drawing.dataset.empty = 'true'
      this.drawing.textContent = this.opts.empty
      return
    }
    delete this.drawing.dataset.empty
    const ticket = ++this.ticket
    void this.opts.draw?.(code).then((r) => {
      if (ticket !== this.ticket) return
      if (r.svg) {
        // Mermaid's own output, sanitized by it (securityLevel strict).
        this.drawing.innerHTML = r.svg
        this.dom.classList.remove('broken')
        this.status.textContent = this.opts.editHint
      } else if (r.error) {
        this.dom.classList.add('broken')
        // The last drawing that worked stays; the error says what to fix.
        if (!this.drawing.querySelector('svg')) this.drawing.textContent = this.opts.broken
        this.status.textContent = r.error
      }
    })
  }

  update(node: PMNode) {
    if (node.type !== this.node.type || !isDiagram(node)) return false
    this.node = node
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.draw(), 300)
    return true
  }

  ignoreMutation(m: ViewMutationRecord) {
    if (m.type === 'selection') return false
    // The drawing, the status line and the block's own classes are the view's, not the text's.
    if (m.type === 'attributes' && m.target === this.dom) return true
    return this.drawing.contains(m.target) || this.status.contains(m.target)
  }

  stopEvent(e: Event) {
    return this.drawing.contains(e.target as Node)
  }

  destroy() {
    if (this.timer) clearTimeout(this.timer)
    this.ticket++
  }
}
