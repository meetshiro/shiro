import { canRuby, escapeRuby, rubyPieces, uprightSpans, writeRuby } from '@shiro/core'
import { Extension, InputRule, Mark, type Editor } from '@tiptap/core'
import { type Mark as PmMark, type Node as PmNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { EditorView } from '@tiptap/pm/view'
import type { PMMark, PMNode } from './markdown'

/**
 * Japanese in the text: a reading over words (ruby), dots beside them, and vertical lines
 * (docs/japanese). Both are marks on the words themselves, so the words are
 * found, counted and edited like any others; the reading goes with them.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    japanese: {
      /** Sets the reading over the selected words, or over the ones the caret is in. */
      setRuby: (reading: string) => ReturnType
      unsetRuby: () => ReturnType
      toggleDots: () => ReturnType
    }
  }
}

/** A reading's text in HTML from anywhere: what its `<rt>` say, one after the other. */
const readingOf = (el: HTMLElement) =>
  [...el.querySelectorAll('rt')].map((x) => x.textContent ?? '').join('')

export const Ruby = Mark.create({
  name: 'ruby',
  // Typing at the end of the words goes on after them.
  inclusive: false,
  excludes: 'ruby',
  // Inside every other mark, so bold or a suggestion wraps the words and their reading as one.
  priority: 40,
  addAttributes() {
    return {
      rt: { default: '' },
      /** Tells two neighbours with the same reading apart. */
      n: { default: 0 },
    }
  },
  parseHTML() {
    return [
      {
        tag: 'ruby',
        getAttrs: (el) => {
          const rt = readingOf(el).trim()
          return rt ? { rt, n: Number(el.getAttribute('data-n') ?? 0) } : false
        },
        contentElement: (node: Node) => {
          const el = (node as HTMLElement).cloneNode(true) as HTMLElement
          el.querySelectorAll('rt, rp, rtc').forEach((x) => x.remove())
          return el
        },
      },
    ]
  },
  renderHTML({ mark }) {
    return [
      'ruby',
      mark.attrs.n ? { 'data-n': String(mark.attrs.n) } : {},
      ['span', 0],
      ['rt', { contenteditable: 'false' }, String(mark.attrs.rt)],
    ]
  },
  addCommands() {
    return {
      setRuby:
        (reading) =>
        ({ state, tr, dispatch }) => {
          const at = rubyTarget(state)
          if (!at || !canRuby(at.text, reading)) return false
          if (dispatch) {
            const rt = reading.trim()
            const beside = (pos: number, side: 'nodeBefore' | 'nodeAfter') =>
              markOf(state.doc.resolve(pos)[side])?.attrs
            const near = [beside(at.from, 'nodeBefore'), beside(at.to, 'nodeAfter')]
            const n = near.some((a) => a?.rt === rt && !a.n) ? 1 : 0
            tr.removeMark(at.from, at.to, this.type)
            tr.addMark(at.from, at.to, this.type.create({ rt, n }))
            tr.setSelection(TextSelection.create(tr.doc, at.to)).removeStoredMark(this.type)
          }
          return true
        },
      unsetRuby:
        () =>
        ({ state, tr, dispatch }) => {
          const at = rubyTarget(state)
          if (!at) return false
          if (dispatch) tr.removeMark(at.from, at.to, this.type)
          return true
        },
    }
  },
  addInputRules() {
    return [notationRule(this.name)]
  },
})

export const Dots = Mark.create({
  name: 'dots',
  inclusive: false,
  priority: 45,
  parseHTML: () => [
    { tag: 'span[data-dots]' },
    { tag: 'em.dots', priority: 60 },
    { style: 'text-emphasis-style', getAttrs: (v) => (v && v !== 'none' ? {} : false) },
  ],
  renderHTML: () => ['span', { 'data-dots': '' }, 0],
  addCommands() {
    return {
      toggleDots:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
    }
  },
})

/** The notation just typed: its last sign turns it into a reading, or dots. */
const TYPED =
  /(?:(?<bar>[｜|])(?<any>[^《》\n｜|]{1,60})|(?<kanji>[\p{sc=Han}々〆ヶ〇]+))《(?<rt>[^《》\n]{1,60})》$|《《(?<dots>[^《》\n｜|]+)》》$/u

function notationRule(name: string): InputRule {
  return new InputRule({
    find: (text) => {
      const m = TYPED.exec(text)
      if (!m) return null
      const g = m.groups!
      // Without a bar only kana is a reading: 新聞《朝日》 is a title.
      if (g.kanji && !/^[\p{sc=Hiragana}\p{sc=Katakana}ー・ \u3000]+$/u.test(g.rt ?? ''))
        return null
      if (g.any && !g.any.trim()) return null
      return { index: m.index, text: m[0], data: { ...g } }
    },
    handler: ({ state, range, match }) => {
      const g = match.data as Record<string, string | undefined>
      const { tr, schema } = state
      const open = g.dots ? 2 : g.bar ? 1 : 0
      const words = (g.dots ?? g.any ?? g.kanji)!
      const from = range.from + open
      const to = from + words.length
      const mark = g.dots ? schema.marks.dots?.create() : schema.marks[name]!.create({ rt: g.rt })
      if (!mark || state.doc.textBetween(from, to, undefined, ' ') !== words) return null
      tr.delete(to, range.to)
      tr.addMark(from, to, mark)
      if (open) tr.delete(range.from, from)
      tr.setStoredMarks([])
    },
  })
}

const markOf = (n: PmNode | null | undefined): PmMark | undefined =>
  n?.marks.find((m) => m.type.name === 'ruby')

export interface RubyTarget {
  from: number
  to: number
  text: string
  /** The reading over them now, if any. */
  reading: string
}

/**
 * The words a reading would go over: the ones selected, all of those the caret is in when they
 * have one, or the run of kanji beside the caret. Null when there is none, or when they span more
 * than one paragraph.
 */
export function rubyTarget(state: EditorState): RubyTarget | null {
  const { $from, $to, empty } = state.selection
  if (!$from.sameParent($to) || !$from.parent.isTextblock || $from.parent.type.spec.code)
    return null
  const start = $from.start()
  const block = $from.parent
  const at = (from: number, to: number, reading = '') => {
    const text = block.textBetween(from - start, to - start, undefined, '\ufffc')
    return text.trim() && !text.includes('\ufffc') ? { from, to, text, reading } : null
  }
  // The whole of a reading's words, when the selection is within them.
  let found: RubyTarget | null = null
  let run: { from: number; to: number; mark: PmMark } | null = null
  const done = () => {
    if (
      run &&
      run.from <= $from.pos &&
      $to.pos <= run.to &&
      (!empty || run.from < $from.pos || !found)
    )
      found = at(run.from, run.to, String(run.mark.attrs.rt)) ?? found
  }
  block.forEach((child, offset) => {
    const mark = markOf(child)
    const from = start + offset
    if (run && mark && run.mark.eq(mark)) run.to = from + child.nodeSize
    else {
      done()
      run = mark ? { from, to: from + child.nodeSize, mark } : null
    }
  })
  done()
  if (found) return found
  if (!empty) return at($from.pos, $to.pos)
  const kanji = /[\p{sc=Han}々〆ヶ]+/gu
  const text = block.textBetween(0, block.content.size, undefined, '\ufffc')
  // Offsets match only while every node is as long as its text.
  if (text.length !== block.content.size) return null
  for (const m of text.matchAll(kanji)) {
    const from = start + m.index
    if (from <= $from.pos && $from.pos <= from + m[0].length) return at(from, from + m[0].length)
  }
  return null
}

/** The readings a text already gives a word, the most used first: offered for the next one. */
export function readingsFor(doc: PmNode, words: string): string[] {
  const seen = new Map<string, number>()
  doc.descendants((n) => {
    const m = markOf(n)
    if (m && n.text === words) seen.set(m.attrs.rt, (seen.get(m.attrs.rt) ?? 0) + 1)
  })
  return [...seen].sort((a, b) => b[1] - a[1]).map(([r]) => r)
}

// ---------------------------------------------------------------- Markdown

const key = (n: PMNode | undefined, type: string) => {
  const m = n?.type === 'text' ? n.marks?.find((x) => x.type === type) : undefined
  return m ? JSON.stringify([m.attrs?.rt ?? '', m.attrs?.n ?? 0]) : null
}
const without = (n: PMNode, ...types: string[]) => n.marks?.filter((m) => !types.includes(m.type))
const TOUCHING = ['bold', 'italic', 'strike']

/**
 * A paragraph's words with their readings and dots written in the notation (`｜漢字《かんじ》`,
 * `《《言葉》》`), and everything else kept from reading as it. The nodes come out without the
 * two marks, ready for the rest of the Markdown.
 */
export function writeJapanese(nodes: PMNode[]): PMNode[] {
  if (
    !nodes.some(
      (n) => n.type === 'text' && (n.text?.includes('《') || key(n, 'ruby') || key(n, 'dots')),
    )
  )
    return nodes
  // 1. The words under one reading as one piece: a mark on part of them goes over all, but a
  // suggestion that touches only some of them keeps its place, and the reading goes to the last.
  const whole: PMNode[] = []
  for (let i = 0; i < nodes.length;) {
    const k = key(nodes[i], 'ruby')
    if (!k) {
      whole.push(nodes[i++]!)
      continue
    }
    let j = i
    while (key(nodes[j], 'ruby') === k) j++
    const run = nodes.slice(i, j)
    i = j
    const critic = (n: PMNode) =>
      JSON.stringify(n.marks?.filter((m) => m.type.startsWith('critic')) ?? [])
    if (run.some((n) => critic(n) !== critic(run[0]!))) {
      run.forEach((n, x) =>
        whole.push(x < run.length - 1 ? { ...n, marks: without(n, 'ruby') } : n),
      )
      continue
    }
    const marks: PMMark[] = []
    for (const m of run.flatMap((n) => n.marks ?? []))
      if (!marks.some((x) => x.type === m.type)) marks.push(m)
    whole.push({ type: 'text', text: run.map((n) => n.text ?? '').join(''), marks })
  }
  // 2. Written out.
  const out: PMNode[] = []
  whole.forEach((n, i) => {
    if (n.type !== 'text' || n.marks?.some((m) => m.type === 'code')) {
      out.push(n)
      return
    }
    const rt = n.marks?.find((m) => m.type === 'ruby')?.attrs?.rt as string | undefined
    const dots = !!n.marks?.some((m) => m.type === 'dots')
    const text = n.text ?? ''
    if (!rt && !dots) {
      out.push({ ...n, text: escapeRuby(text) })
      return
    }
    let marks = without(n, 'ruby', 'dots') ?? []
    if (!canRuby(text.slice(0, 60), rt ?? 'x') || (rt && text.length > 60)) {
      out.push({ ...n, text: escapeRuby(text), marks })
      return
    }
    // Emphasis is not read between a Latin letter and the notation's own signs.
    const latin = (s: string | undefined) => !!s && /[a-zA-Z0-9]/.test(s)
    if (latin(whole[i - 1]?.text?.slice(-1)) || latin(whole[i + 1]?.text?.[0]))
      marks = marks.filter((m) => !TOUCHING.includes(m.type))
    const written = writeRuby({ text, ...(rt ? { ruby: rt } : {}), ...(dots ? { dots } : {}) })
    // Dots that go on over the next words are one run of dots.
    const prev = out[out.length - 1]
    if (
      dots &&
      key(whole[i - 1], 'dots') &&
      prev?.text?.endsWith('》》') &&
      JSON.stringify(prev.marks ?? []) === JSON.stringify(marks)
    )
      prev.text = prev.text.slice(0, -2) + written.slice(2)
    else out.push({ type: 'text', text: written, marks })
  })
  return out
}

/** Text as the editor holds it: its pieces, each with the marks the notation gives it. */
export function readJapanese(text: string, before?: PMNode): { text: string; marks: PMMark[] }[] {
  let last: string | null = key(before, 'ruby')
  return rubyPieces(text).map((p) => {
    const marks: PMMark[] = []
    if (p.dots) marks.push({ type: 'dots' })
    if (p.ruby) {
      const n = last === JSON.stringify([p.ruby, 0]) ? 1 : 0
      marks.push({ type: 'ruby', attrs: { rt: p.ruby, n } })
      last = JSON.stringify([p.ruby, n])
    } else last = null
    return { text: p.text, marks }
  })
}

// ---------------------------------------------------------------- vertical lines

interface Vertical {
  on: boolean
  decos: DecorationSet
}
export const verticalKey = new PluginKey<Vertical>('shiroVertical')

/** Whether an editor's lines run down the page. */
export const isVertical = (state: EditorState): boolean => !!verticalKey.getState(state)?.on

/** The editor's lines down the page, right to left, or across it. */
export function setVertical(view: EditorView, on: boolean) {
  if (isVertical(view.state) === on) return
  view.dispatch(view.state.tr.setMeta(verticalKey, on).setMeta('addToHistory', false))
}

const upright = new WeakMap<PmNode, { from: number; to: number }[]>()
function uprightIn(block: PmNode) {
  let spans = upright.get(block)
  if (!spans) {
    // One sign per position, so offsets in the text are offsets in the block.
    let text = ''
    block.forEach((c) => (text += c.isText ? c.text : '　'.repeat(c.nodeSize)))
    upright.set(block, (spans = uprightSpans(text)))
  }
  return spans
}
function uprightDecos(doc: PmNode): DecorationSet {
  const decos: Decoration[] = []
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true
    if (!n.type.spec.code)
      for (const s of uprightIn(n))
        decos.push(Decoration.inline(pos + 1 + s.from, pos + 1 + s.to, { class: 'tcy' }))
    return false
  })
  return DecorationSet.create(doc, decos)
}

const ARROWS: Record<string, ['forward' | 'backward', 'character' | 'line']> = {
  ArrowDown: ['forward', 'character'],
  ArrowUp: ['backward', 'character'],
  ArrowLeft: ['forward', 'line'],
  ArrowRight: ['backward', 'line'],
}

/**
 * Lines that run down the page. Figures of two digits stand upright in one square, and the arrow
 * keys go where they point: down and up along the line, left and right from line to line. WebKit
 * keeps them for horizontal text, and ProseMirror takes a column for a line, so they are moved
 * here in every browser.
 */
export const VerticalWriting = Extension.create({
  name: 'shiroVertical',
  // After the menus that open in the text (a slash, a link), which take the arrows for themselves.
  priority: 90,
  addProseMirrorPlugins() {
    return [
      new Plugin<Vertical>({
        key: verticalKey,
        state: {
          init: () => ({ on: false, decos: DecorationSet.empty }),
          apply(tr, old) {
            const on = (tr.getMeta(verticalKey) as boolean | undefined) ?? old.on
            if (on === old.on && !tr.docChanged) return old
            return { on, decos: on ? uprightDecos(tr.doc) : DecorationSet.empty }
          },
        },
        props: {
          decorations: (state) => verticalKey.getState(state)?.decos,
          attributes: (state): Record<string, string> =>
            isVertical(state) ? { class: 'vertical' } : {},
          handleScrollToSelection(view) {
            if (isVertical(view.state))
              requestAnimationFrame(() => !view.isDestroyed && revealCaret(view))
            return false
          },
          handleKeyDown(view, event) {
            const move = ARROWS[event.key]
            if (!move || !isVertical(view.state) || view.composing) return false
            if (event.ctrlKey || event.metaKey || event.altKey) return false
            const dom = view.dom.ownerDocument.getSelection()
            if (!dom?.focusNode || !view.dom.contains(dom.focusNode)) return false
            // A selected image or break: the caret leaves it by the browser's own move.
            if (!(view.state.selection instanceof TextSelection)) return false
            dom.modify(event.shiftKey ? 'extend' : 'move', move[0], move[1])
            // Read at once: a second key may come before the browser says the selection changed.
            ;(view as unknown as { domObserver: { flush(): void } }).domObserver.flush()
            event.preventDefault()
            requestAnimationFrame(() => !view.isDestroyed && revealCaret(view))
            return true
          },
        },
      }),
    ]
  },
})

/** Scrolls what holds a vertical text so the caret's line is in view, with room on both sides. */
export function revealCaret(view: EditorView, room = 56) {
  const box = caretBox(view)
  // The text is its own strip, scrolled sideways.
  const scroller = view.dom
  if (!box) return
  const s = scroller.getBoundingClientRect()
  if (box.left < s.left + room) scroller.scrollLeft -= s.left + room - box.left
  else if (box.right > s.right - room) scroller.scrollLeft += box.right - (s.right - room)
}

/** Where the caret is on screen. WebKit gives none at a paragraph's end: the place before is. */
export function caretBox(view: EditorView) {
  const { head } = view.state.selection
  for (const side of [1, -1] as const) {
    try {
      const b = view.coordsAtPos(head, side)
      if (b.left || b.top || b.right || b.bottom) return b
    } catch {
      return null
    }
  }
  return null
}

// ---------------------------------------------------------------- 字下げ

/** Marks a line that opens on one of these takes no indent. */
const NO_INDENT = /^\u3000[「『（〔［【〈《“―—]/u

const indentKey = new PluginKey<boolean>('shiroJapaneseIndent')

/**
 * The full-width space a Japanese paragraph starts with. Return after an indented paragraph
 * starts the next with one; a line of speech drops it as its bracket is typed; Return on a line
 * with nothing else leaves it there, a blank line that Markdown keeps.
 */
export const JapaneseIndent = Extension.create<{ on: () => boolean }>({
  name: 'shiroJapaneseIndent',
  priority: 900,
  addOptions() {
    return { on: () => true }
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { state } = editor
        const { $from, empty } = state.selection
        if (editor.view.composing || $from.parent.type.name !== 'paragraph' || !empty) return false
        // In a list or a quote, the next line is theirs.
        const holder = $from.node($from.depth - 1).type.name
        if (holder !== 'doc' && holder !== 'sceneSection') return false
        const next = this.options.on() && indents($from)
        const blank = !$from.parent.content.size
        if (!next && !blank) return false
        return editor
          .chain()
          .splitBlock()
          .command(({ tr }) => {
            if (blank) {
              const above = tr.doc.resolve(tr.selection.$from.before() - 1)
              if (above.parent.isTextblock && !above.parent.content.size)
                tr.insertText('　', above.pos)
            }
            if (next && !tr.selection.$from.parent.textContent.startsWith('　'))
              tr.insertText('　', tr.selection.$from.start()).setMeta(indentKey, true)
            tr.scrollIntoView()
            return true
          })
          .run()
      },
    }
  },
  addProseMirrorPlugins() {
    const on = () => this.options.on()
    return [
      new Plugin({
        key: indentKey,
        state: {
          init: () => false,
          // The indent was just written, and nothing since.
          apply: (tr, fresh) =>
            tr.docChanged ? tr.getMeta(indentKey) === true : fresh && !tr.selectionSet,
        },
        // After the text is in, by keyboard or an input method alike.
        appendTransaction(trs, old, state) {
          if (!on() || !trs.some((t) => t.docChanged) || trs.some((t) => t.getMeta('history$')))
            return null
          const { $from, empty } = state.selection
          if (!empty || $from.parent.type.name !== 'paragraph') return null
          const text = $from.parent.textContent
          // A writer who types the indent from habit has the one Return wrote.
          if (text === '　　' && $from.parentOffset === 2 && indentKey.getState(old))
            return state.tr.delete($from.start(), $from.start() + 1)
          // Only as the bracket is typed, right after the indent: a writer who puts one back has it.
          if (!NO_INDENT.test(text) || $from.parentOffset < 2 || $from.parentOffset > 3) return null
          const was = old.selection.$from
          if (was.parent.textContent !== '　') return null
          return state.tr.delete($from.start(), $from.start() + 1)
        },
      }),
    ]
  },
})

/**
 * Whether the text indents its paragraphs: what this one does, or the last one that is not speech
 * nor a blank line. A text that starts with speech does.
 */
function indents($from: EditorState['selection']['$from']): boolean {
  const holder = $from.node($from.depth - 1)
  for (let i = $from.index($from.depth - 1), n = 0; i >= 0 && n < 40; i--, n++) {
    const text = holder.child(i).textContent
    if (!text.trim() || holder.child(i).type.name !== 'paragraph') continue
    if (text.startsWith('　')) return true
    if (!/^[「『（〔［【〈《“―—]/u.test(text)) return false
  }
  return true
}

/** Sets or clears a reading from outside the text (a dialog). */
export function applyRuby(editor: Editor, reading: string): boolean {
  return reading.trim()
    ? editor.chain().focus().setRuby(reading).run()
    : editor.chain().focus().unsetRuby().run()
}
