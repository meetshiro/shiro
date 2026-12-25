import { isHighlightColor, type HighlightColor } from '@shiro/core'
import { Mark, Node, markInputRule, mergeAttributes, textblockTypeInputRule } from '@tiptap/core'
import { DiagramView, diagramEditing, isDiagram, type DiagramOptions } from './diagrams'

/**
 * Code as Markdown writes it, kept so files from Obsidian or a Markdown folder open whole and
 * save as written: `inline code` is a mark, fenced and indented code are blocks. Styled quietly,
 * with no syntax colouring; indented code reads as an indented passage in the manuscript's face.
 */
export const InlineCode = Mark.create({
  name: 'code',
  // Code may sit inside a link or emphasis, as Markdown allows.
  excludes: '',
  code: true,
  parseHTML: () => [{ tag: 'code' }],
  renderHTML: ({ HTMLAttributes }) => [
    'code',
    mergeAttributes(HTMLAttributes, { class: 'code' }),
    0,
  ],
  addKeyboardShortcuts() {
    return { 'Mod-e': () => this.editor.commands.toggleMark(this.name) }
  },
  addInputRules() {
    return [markInputRule({ find: /(?:^|[^`])(`(?!\s+`)((?:[^`]+))`(?!\s+`))$/, type: this.type })]
  },
})

export const CodeBlock = Node.create<{ diagram: DiagramOptions }>({
  name: 'codeBlock',
  addOptions() {
    return {
      diagram: { draw: null, label: 'Diagram', editHint: '', empty: 'Empty diagram', broken: '' },
    }
  },
  addNodeView() {
    const opts = this.options.diagram
    if (!opts.draw) return null
    return ({ node, view, getPos }) => {
      if (isDiagram(node)) return new DiagramView(node, view, getPos, opts)
      // Plain code, as renderHTML writes it; a block that becomes a diagram is drawn anew.
      const indented = node.attrs.fence === null
      const dom = document.createElement('pre')
      dom.className = indented ? 'code-block indented' : 'code-block'
      dom.spellcheck = false
      const code = document.createElement('code')
      dom.append(code)
      return {
        dom,
        contentDOM: code,
        update: (next) =>
          next.type === node.type && !isDiagram(next) && (next.attrs.fence === null) === indented,
      }
    }
  },
  addProseMirrorPlugins() {
    return this.options.diagram.draw ? [diagramEditing()] : []
  },
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  addAttributes() {
    return {
      /** The info string after a fence: a language, or anything else the writer put there. */
      language: { default: null, rendered: false },
      /** The fence as written (```, ~~~~), or null for code indented by four spaces. */
      fence: { default: '```', rendered: false },
    }
  },
  parseHTML: () => [{ tag: 'pre', preserveWhitespace: 'full' }],
  renderHTML({ node }) {
    const indented = node.attrs.fence === null
    return [
      'pre',
      { class: indented ? 'code-block indented' : 'code-block', spellcheck: 'false' },
      ['code', 0],
    ]
  },
  addInputRules() {
    return [
      textblockTypeInputRule({
        find: /^```([^\s`]*)?[\s\n]$/,
        type: this.type,
        getAttributes: (m) => ({ language: m[1] || null, fence: '```' }),
      }),
    ]
  },
  addKeyboardShortcuts() {
    return {
      // Backspace at the start of an empty block turns it back into a paragraph.
      Backspace: () => {
        const { $anchor, empty } = this.editor.state.selection
        if (!empty || $anchor.parent.type.name !== this.name) return false
        if ($anchor.pos !== $anchor.start() || $anchor.parent.textContent.length) return false
        return this.editor.commands.clearNodes()
      },
      // Three Enters at the end leave the block.
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.parent.type !== this.type) return false
        const end = $from.parentOffset === $from.parent.nodeSize - 2
        if (!end || !$from.parent.textContent.endsWith('\n\n')) return false
        return editor
          .chain()
          .command(({ tr }) => {
            tr.delete($from.pos - 2, $from.pos)
            return true
          })
          .exitCode()
          .run()
      },
    }
  },
})

/**
 * HTML the writer (or another app) put in the file: blocks, comments and tags Shiro does not
 * know. Each is kept byte for byte and shown as quiet, dimmed source, never escaped on save.
 */
export const HtmlBlock = Node.create({
  name: 'htmlBlock',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return { html: { default: '', rendered: false } }
  },
  parseHTML: () => [{ tag: 'div[data-raw-html]', getAttrs: (el) => ({ html: el.textContent }) }],
  renderHTML: ({ node }) => [
    'div',
    { 'data-raw-html': '', class: 'raw-html-block', title: 'HTML', translate: 'no' },
    String(node.attrs.html),
  ],
})

export const HtmlInline = Node.create({
  name: 'htmlInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { html: { default: '', rendered: false } }
  },
  parseHTML: () => [{ tag: 'span[data-raw-html]', getAttrs: (el) => ({ html: el.textContent }) }],
  renderHTML: ({ node }) => [
    'span',
    { 'data-raw-html': '', class: 'raw-html', translate: 'no' },
    String(node.attrs.html),
  ],
  renderText: ({ node }) => String(node.attrs.html),
})

/**
 * Strikethrough, written back the way it was read: `~~text~~` (Obsidian, GitHub) or `<s>text</s>`.
 * New strikes are written with tildes.
 */
export const Strike = Mark.create({
  name: 'strike',
  addAttributes() {
    return { markup: { default: '~~', rendered: false } }
  },
  parseHTML: () => [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }],
  renderHTML: () => ['s', 0],
  addKeyboardShortcuts() {
    return { 'Mod-Shift-s': () => this.editor.commands.toggleMark(this.name) }
  },
  addInputRules() {
    return [markInputRule({ find: /(?:^|[^~{])(~~(?!\s)([^~]+)(?<!\s)~~)$/, type: this.type })]
  },
})

/**
 * Highlighted text, a marker for spots to come back to: `==yellow==`, as Obsidian writes it, or
 * `<mark class="green">` for the other colours (`HIGHLIGHT_COLORS`). `color` is null for yellow.
 */
export const Highlight = Mark.create({
  name: 'highlight',
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (el) => {
          const c =
            el.getAttribute('data-color') ?? el.className.replace(/\bhighlight\b/, '').trim()
          return isHighlightColor(c) && c !== 'yellow' ? c : null
        },
        renderHTML: (a) => (a.color ? { 'data-color': a.color } : {}),
      },
    }
  },
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: ({ HTMLAttributes }) => [
    'mark',
    mergeAttributes(HTMLAttributes, { class: 'highlight' }),
    0,
  ],
  addCommands() {
    return {
      setHighlightColor:
        (color: HighlightColor) =>
        ({ state, commands }) => {
          const attrs = { color: color === 'yellow' ? null : color }
          const { from, to, empty } = state.selection
          if (empty) return false
          // The same colour again takes it away, as the other marks toggle.
          let same = true
          state.doc.nodesBetween(from, to, (n) => {
            if (!n.isText) return
            const m = n.marks.find((x) => x.type.name === 'highlight')
            if (!m || (m.attrs.color ?? null) !== attrs.color) same = false
          })
          return same ? commands.unsetMark(this.name) : commands.setMark(this.name, attrs)
        },
    }
  },
  addKeyboardShortcuts() {
    return { 'Mod-Shift-e': () => this.editor.commands.toggleMark(this.name) }
  },
  addInputRules() {
    return [markInputRule({ find: /(?:^|[^={])(==(?!\s)([^=]+)(?<!\s)==)$/, type: this.type })]
  },
})

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    highlight: {
      /** Highlights the selection in a colour, or takes the highlight away if it is that colour. */
      setHighlightColor: (color: HighlightColor) => ReturnType
    }
  }
}

/**
 * A passage in another language than the book's (`<span lang="fr">…</span>` in the file): read
 * with that language's rules, so French dialogue in an English book is not underlined as English.
 */
export const Lang = Mark.create({
  name: 'lang',
  excludes: 'lang',
  addAttributes() {
    return {
      lang: {
        default: 'en',
        parseHTML: (el) => el.getAttribute('lang') ?? 'en',
        renderHTML: (a) => ({ lang: a.lang }),
      },
    }
  },
  parseHTML: () => [{ tag: 'span[lang]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, { class: 'other-lang' }),
    0,
  ],
})
