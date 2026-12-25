import { Extension, InputRule } from '@tiptap/core'
import { isVertical } from './ruby'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import {
  autocorrectRules,
  typographyRules,
  type AutocorrectOptions,
  type TypographyLang,
  type TypographyOptions,
} from './typography'

export interface TypographyExtensionOptions extends TypographyOptions {
  lang: TypographyLang
  /** Common slips, capitals and the writer's own replacements (off unless set). */
  autocorrect?: AutocorrectOptions
}

/** Smart typography as the writer types, by document language. Backspace undoes a replacement. */
export const ShiroTypography = Extension.create<TypographyExtensionOptions>({
  name: 'shiroTypography',
  // Runs before the list input rules, so "- " starts a French dialogue line, not a bullet.
  priority: 1000,
  addOptions() {
    return { lang: 'en', dashes: true }
  },
  addInputRules() {
    return [
      ...autocorrectRules(this.options.lang, this.options.autocorrect ?? {}),
      ...typographyRules(this.options.lang, this.options),
    ].map(
      (rule) =>
        new InputRule({
          find: rule.find,
          handler: ({ state, range, match }) => {
            state.tr.insertText(rule.replace(match), range.from, range.to)
          },
        }),
    )
  },
})

export const currentBlockKey = new PluginKey('shiroCurrentBlock')

/** The sentence around a point of a paragraph's text: its start and end offsets. */
export function sentenceAround(text: string, at: number): { from: number; to: number } {
  // Japanese ends a sentence without a space after it; inside 「」 it goes on.
  const ends = /[.!?…]+["”»’)]*\s+|[。！？]+(?:[」』）]+(?![とっ])|(?![」』）！？!?]))\u3000?/g
  let from = 0
  for (let m = ends.exec(text); m; m = ends.exec(text)) {
    const end = m.index + m[0].length
    if (end > at) return { from, to: m.index + m[0].trimEnd().length }
    from = end
  }
  return { from, to: text.length }
}

/**
 * Marks the top-level block holding the cursor with `is-current`, so Focus can dim the others.
 * With `sentence`, the rest of that block is marked `dim-out` around the sentence being written.
 */
export const CurrentBlock = Extension.create<{ sentence: () => boolean }>({
  name: 'shiroCurrentBlock',
  addOptions() {
    return { sentence: () => false }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    return [
      new Plugin({
        key: currentBlockKey,
        props: {
          decorations(state) {
            const { $head } = state.selection
            // In a continuous view, the blocks sit inside each scene's section.
            const depth = $head.depth >= 1 && $head.node(1).type.name === 'sceneSection' ? 2 : 1
            if ($head.depth < depth) return DecorationSet.empty
            const from = $head.before(depth)
            const node = state.doc.nodeAt(from)
            if (!node) return DecorationSet.empty
            const decos = [Decoration.node(from, from + node.nodeSize, { class: 'is-current' })]
            const tb = $head.parent
            if (opts.sentence() && tb.isTextblock && tb.textContent) {
              const start = $head.start()
              const s = sentenceAround(tb.textContent, $head.parentOffset)
              if (s.from > 0)
                decos.push(Decoration.inline(start, start + s.from, { class: 'dim-out' }))
              if (s.to < tb.content.size)
                decos.push(
                  Decoration.inline(start + s.to, start + tb.content.size, { class: 'dim-out' }),
                )
            }
            return DecorationSet.create(state.doc, decos)
          },
        },
      }),
    ]
  },
})

export const verticalCaretKey = new PluginKey('shiroVerticalCaret')

type Box = { top: number; bottom: number; left: number }

/**
 * ArrowUp and ArrowDown over a word the browser hyphenated at the end of a line. There, the start
 * of the lower line and the end of the upper one are the same position, and Chrome shows the caret
 * at the end of the upper line, so ArrowDown lands on it again and again. When the browser's own
 * move leaves the caret on the same line, the caret goes to the next line here, one character in
 * if that is what it takes to show it there.
 */
export const VerticalCaret = Extension.create({
  name: 'shiroVerticalCaret',
  addProseMirrorPlugins() {
    // The check after the last arrow key, run at once if another key comes first (a held key).
    let pending: { timer: ReturnType<typeof setTimeout>; run: () => void } | null = null
    const flush = () => {
      if (!pending) return
      clearTimeout(pending.timer)
      const { run } = pending
      pending = null
      run()
    }
    return [
      new Plugin({
        key: verticalCaretKey,
        view: () => ({ destroy: () => pending && clearTimeout(pending.timer) }),
        props: {
          handleKeyDown(view, event) {
            flush()
            if (isVertical(view.state)) return false
            const dir = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
            if (!dir || event.altKey || event.ctrlKey || event.metaKey || view.composing)
              return false
            const { selection } = view.state
            if (!(selection instanceof TextSelection)) return false
            const before = view.coordsAtPos(selection.head)
            const at = view.domAtPos(selection.head).node
            const block = at instanceof HTMLElement ? at : at.parentElement
            const line =
              (block && parseFloat(getComputedStyle(block).lineHeight)) ||
              before.bottom - before.top
            const anchor = event.shiftKey ? selection.anchor : null
            // The browser moves the caret once this event is over; check where it went after that.
            const run = () => settle(view, dir, before, line, anchor)
            pending = { timer: setTimeout(flush), run }
            return false
          },
        },
      }),
    ]
  },
})

function settle(view: EditorView, dir: 1 | -1, before: Box, line: number, anchor: number | null) {
  if (view.isDestroyed || !(view.state.selection instanceof TextSelection)) return
  const dom = view.dom.ownerDocument.getSelection()
  if (!dom?.focusNode || !view.dom.contains(dom.focusNode)) return
  const moved = (b: Box) => (dir > 0 ? b.top >= before.bottom - 1 : b.bottom <= before.top + 1)
  if (moved(view.coordsAtPos(view.posAtDOM(dom.focusNode, dom.focusOffset)))) return
  const hit = view.posAtCoords({
    left: before.left,
    top: (before.top + before.bottom) / 2 + dir * line,
  })
  if (!hit) return
  const { doc } = view.state
  for (const pos of [hit.pos, hit.pos + 1]) {
    if (pos > doc.content.size || !doc.resolve(pos).parent.inlineContent) continue
    if (!moved(view.coordsAtPos(pos))) continue
    const selection = TextSelection.create(doc, anchor ?? pos, pos)
    view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
    return
  }
}
