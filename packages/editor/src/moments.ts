import { Node } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Moments (core moments.ts): named breaks inside a scene that only the writer sees. A moment is a
 * line of its own: an eye-off mark, its name, typed in place, and a hairline. It is never in the
 * book: in the file it is a private note, `%%moment: Name%%`. The outline lists a scene's moments
 * (and its headings) under it, jumps to them and moves a moment with the text that follows it,
 * up to the next moment or the scene's end.
 */
export interface MomentOptions {
  /** What a moment says when hovered: that only the writer sees it. */
  hint: string
  /** What an unnamed moment shows. */
  placeholder: string
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    moment: {
      /**
       * A moment at the caret, the caret in its name: an empty paragraph becomes one, a caret in
       * text splits the paragraph there.
       */
      insertMoment: (name?: string) => ReturnType
    }
  }
}

export const momentKey = new PluginKey('shiroMoments')

export const Moment = Node.create<MomentOptions>({
  name: 'moment',
  // Before the base keymap, so Enter and Backspace in a moment do what a moment does.
  priority: 1000,
  group: 'block',
  content: 'text*',
  marks: '',
  defining: true,

  addOptions() {
    return { hint: '', placeholder: '' }
  },

  parseHTML() {
    return [{ tag: 'div[data-moment]', contentElement: '.moment-name' }]
  },

  renderHTML() {
    return [
      'div',
      { 'data-moment': '', class: 'shiro-moment', title: this.options.hint },
      // Its own attribute: TipTap's placeholder sets `data-placeholder` on the empty block it is in.
      ['span', { class: 'moment-name', 'data-moment-placeholder': this.options.placeholder }, 0],
    ]
  },

  addCommands() {
    return {
      insertMoment:
        (name = '') =>
        ({ state, tr, dispatch }) => {
          const type = state.schema.nodes.moment!
          const { $from } = state.selection
          // The block holding the caret: at the top, or in a continuous view's scene section.
          let depth = $from.depth
          while (depth > 1 && $from.node(depth - 1).type.name !== 'sceneSection') depth--
          if (depth < 1) return false
          const block = $from.node(depth)
          const text = name ? state.schema.text(name) : null
          const moment = type.create(null, text)
          let at: number
          if (block.type.name === 'paragraph' && !block.content.size) {
            at = $from.before(depth)
            tr.replaceWith(at, at + block.nodeSize, moment)
          } else if (!block.isTextblock || $from.parentOffset === 0) {
            at = $from.before(depth)
            tr.insert(at, moment)
          } else if ($from.depth !== depth) {
            // Deeper in (a list, a quote): before the block that holds it.
            at = $from.before(depth)
            tr.insert(at, moment)
          } else if ($from.parentOffset === block.content.size) {
            at = $from.after(depth)
            tr.insert(at, moment)
          } else {
            // Mid-paragraph: the paragraph splits at the caret and the moment goes between.
            // The spaces at the caret go: neither half keeps them at its edge.
            const text = block.textContent
            let a = $from.parentOffset
            let b = a
            while (a > 0 && text[a - 1] === ' ') a--
            while (b < text.length && text[b] === ' ') b++
            const start = $from.start()
            tr.delete(start + a, start + b)
            tr.split(start + a)
            at = start + a + 1
            tr.insert(at, moment)
          }
          tr.setSelection(TextSelection.create(tr.doc, at + 1 + moment.content.size))
          if (dispatch) dispatch(tr.scrollIntoView())
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    const inMoment = () => {
      const { $from, empty } = this.editor.state.selection
      return empty && $from.parent.type.name === 'moment' ? $from : null
    }
    return {
      // Enter leaves the name for the text below it, making a paragraph when there is none.
      Enter: () => {
        const $from = inMoment()
        if (!$from) return false
        const { state, view } = this.editor
        const after = $from.after()
        const next = state.doc.resolve(after).nodeAfter
        const tr = state.tr
        if (!next || !next.isTextblock) tr.insert(after, state.schema.nodes.paragraph!.create())
        tr.setSelection(TextSelection.create(tr.doc, after + 1))
        view.dispatch(tr.scrollIntoView())
        return true
      },
      // Backspace on an empty moment, or at the start of a named one, takes the moment away.
      Backspace: () => {
        const $from = inMoment()
        if (!$from || ($from.parent.content.size && $from.parentOffset > 0)) return false
        if ($from.parent.content.size) {
          // A named moment turns back into a paragraph of its name, as a heading does.
          this.editor.view.dispatch(
            this.editor.state.tr.setNodeMarkup($from.before(), this.editor.schema.nodes.paragraph),
          )
          return true
        }
        const { state, view } = this.editor
        const from = $from.before()
        const tr = state.tr.delete(from, from + $from.parent.nodeSize)
        tr.setSelection(TextSelection.near(tr.doc.resolve(Math.max(0, from - 1)), -1))
        view.dispatch(tr)
        return true
      },
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: momentKey,
        props: {
          // An unnamed moment shows its placeholder.
          decorations(state) {
            const decos: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (node.type.name === 'moment') {
                if (!node.content.size)
                  decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'moment-empty' }))
                return false
              }
              return node.type.name === 'doc' || node.type.name === 'sceneSection'
            })
            return decos.length ? DecorationSet.create(state.doc, decos) : DecorationSet.empty
          },
        },
      }),
    ]
  },
})

/** A moment or a heading in a scene, where the outline lists it. */
export interface SceneMark {
  kind: 'moment' | 'heading'
  /** The moment's name or the heading's text; empty for an unnamed moment. */
  title: string
  /** A heading's level; 0 for a moment. */
  level: number
  /** Where its node starts. */
  pos: number
}

/** Where a scene's blocks are: the whole document, or a section of a continuous view. */
function blocksOf(doc: PMNodeType, scene: string | null): { from: number; to: number } | null {
  if (doc.firstChild?.type.name !== 'sceneSection') return { from: 0, to: doc.content.size }
  let out: { from: number; to: number } | null = null
  doc.forEach((node, pos) => {
    if (!out && node.attrs.id === scene) out = { from: pos + 1, to: pos + node.nodeSize - 1 }
  })
  return out
}

function marksIn(doc: PMNodeType, scene: string | null): SceneMark[] {
  const r = blocksOf(doc, scene)
  if (!r) return []
  const out: SceneMark[] = []
  doc.nodesBetween(r.from, r.to, (node: PMNodeType, pos: number) => {
    if (node.type.name === 'doc' || node.type.name === 'sceneSection') return true
    if (node.type.name === 'moment')
      out.push({ kind: 'moment', title: node.textContent, level: 0, pos })
    else if (node.type.name === 'heading')
      out.push({ kind: 'heading', title: node.textContent, level: Number(node.attrs.level), pos })
    return false
  })
  return out
}

/** The moments and headings of a scene (null: the editor's one scene), in reading order. */
export function sceneMarks(state: EditorState, scene: string | null = null): SceneMark[] {
  return marksIn(state.doc, scene)
}

/**
 * Where the writer is among a scene's moments and headings, by its place in `sceneMarks`: the last
 * that starts at or before `at.pos` (the caret), or, with `at.y`, the last whose top is at or above
 * that height on screen (a reading line, once the caret is scrolled away). -1: before the first.
 */
export function markAt(
  view: EditorView,
  scene: string | null,
  at: { pos: number } | { y: number },
): number {
  const marks = sceneMarks(view.state, scene)
  let out = -1
  for (const [i, m] of marks.entries()) {
    if ('pos' in at) {
      if (m.pos > at.pos) break
    } else {
      const dom = view.nodeDOM(m.pos)
      let top: number
      if (dom instanceof HTMLElement) top = dom.getBoundingClientRect().top
      else {
        try {
          top = view.coordsAtPos(m.pos + 1).top
        } catch {
          continue
        }
      }
      if (top > at.y) break
    }
    out = i
  }
  return out
}

/** Puts the caret at a moment's or heading's end and brings it to the middle of the view. */
export function showMark(view: EditorView, scene: string | null, index: number): boolean {
  const mark = sceneMarks(view.state, scene)[index]
  if (!mark) return false
  const node = view.state.doc.nodeAt(mark.pos)!
  const tr = view.state.tr.setSelection(
    TextSelection.create(view.state.doc, mark.pos + 1 + node.content.size),
  )
  view.dispatch(tr)
  view.focus()
  const dom = view.nodeDOM(mark.pos)
  if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'center' })
  return true
}

/**
 * Moves the moment at `from` (counted among the scene's moments only) with its text, up to the
 * next moment or the scene's end, so it comes before the moment now at `to`; `to` equal to the
 * number of moments moves it to the scene's end. The text before the first moment never moves.
 * Returns false when nothing moved.
 */
export function moveMoment(
  view: EditorView,
  scene: string | null,
  from: number,
  to: number,
): boolean {
  const { state } = view
  const r = blocksOf(state.doc, scene)
  if (!r) return false
  const starts = sceneMarks(state, scene)
    .filter((m) => m.kind === 'moment')
    .map((m) => m.pos)
  const n = starts.length
  if (from < 0 || from >= n || to < 0 || to > n || to === from || to === from + 1) return false
  const end = (i: number) => (i + 1 < n ? starts[i + 1]! : r.to)
  const slice = state.doc.slice(starts[from]!, end(from))
  const target = to === n ? r.to : starts[to]!
  const tr = state.tr
  // The last passage of a scene may end without a block after it: the moved text is whole blocks.
  tr.insert(target, slice.content)
  tr.delete(tr.mapping.map(starts[from]!), tr.mapping.map(end(from)))
  const now = marksIn(tr.doc, scene).filter((m) => m.kind === 'moment')[to > from ? to - 1 : to]
  if (now) {
    const node = tr.doc.nodeAt(now.pos)!
    tr.setSelection(TextSelection.create(tr.doc, now.pos + 1 + node.content.size))
  }
  view.dispatch(tr.scrollIntoView())
  return true
}
