import { ABBREVIATION, inscript, remington, usKey, type HindiReader } from '@shiro/core'
import { Extension } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Hindi typed on any keyboard (docs/hindi). With `phonetic`, a word is typed in
 * Latin letters, the words it can stand for show under it, and Space takes the first. With a
 * layout, each key writes its letter: InScript, or the typewriter's, on which Kruti Dev is typed.
 * Nothing is loaded or drawn until a way of typing is chosen, and nothing leaves the device.
 */
export type HindiKeys = 'off' | 'phonetic' | 'inscript' | 'remington' | 'gail'

export interface HindiTypingOptions {
  keys: () => HindiKeys
  /** Reads Latin letters as Hindi; null until its words are loaded. */
  reader: () => HindiReader | null
  /** A word was taken for what was typed, to be offered first next time. */
  onChoose: (typed: string, word: string) => void
  labels: () => { words: string; keep: string }
}

interface Pending {
  from: number
  to: number
  typed: string
  words: string[]
  /** The word Space takes. The last place, after the words, keeps the Latin letters. */
  at: number
}

type Meta = { start?: true; at?: number; end?: true }

export const hindiTypingKey = new PluginKey<Pending | null>('shiroHindiTyping')

const LATIN = /^[A-Za-z]+$/
const DEVANAGARI_END = /[\u0900-\u0963\u0966-\u097f][”’"')\]]*$/u

const textBefore = (state: EditorState, pos: number) => {
  const $p = state.doc.resolve(pos)
  return $p.parent.textBetween(Math.max(0, $p.parentOffset - 60), $p.parentOffset, '\n', '\ufffc')
}

/** Text with the look, the author and the suggestion of what it takes the place of. */
const alike = (state: EditorState, from: number, text: string) =>
  text ? state.schema.text(text, state.doc.nodeAt(from)?.marks) : []

/** Puts text in as a key does: typography and suggested changes see it first. */
function type(view: EditorView, text: string) {
  const { from, to } = view.state.selection
  const put = () => view.state.tr.insertText(text).scrollIntoView()
  if (!view.someProp('handleTextInput', (f) => f(view, from, to, text, put))) view.dispatch(put())
}

export const HindiTyping = Extension.create<HindiTypingOptions>({
  name: 'shiroHindiTyping',
  // Before typography and the keys of lists and suggestions: Enter and Tab take the word first.
  priority: 1200,
  addOptions() {
    return {
      keys: () => 'off',
      reader: () => null,
      onChoose: () => {},
      labels: () => ({ words: 'Hindi words', keep: 'Keep as typed' }),
    }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    /** The typewriter layouts: the keys struck since the word began, and where it did. */
    let run: { from: number; keys: string } | null = null
    /** A letter typed by the writer is on its way in: the word it starts is theirs to convert. */
    let typing = 0
    /** A sign on its way in as it is: no layout reads it again. */
    let passing = false

    const read = (state: EditorState, from: number, to: number, at = 0): Pending | null => {
      const typed = state.doc.textBetween(from, to)
      const reader = opts.reader()
      if (!reader || !LATIN.test(typed)) return null
      return { from, to, typed, words: reader.read(typed, 5, textBefore(state, from)), at }
    }

    const take = (view: EditorView, p: Pending, at = p.at) => {
      const word = p.words[at]
      const tr = view.state.tr.setMeta(hindiTypingKey, { end: true } satisfies Meta)
      if (word !== undefined) {
        // Undo gives back what was typed.
        closeHistory(tr)
        tr.replaceWith(p.from, p.to, alike(view.state, p.from, word))
        tr.setSelection(TextSelection.create(tr.doc, p.from + word.length))
        opts.onChoose(p.typed, word)
      }
      view.dispatch(tr.scrollIntoView())
    }

    /** A layout's own sign: no layout reads it again. */
    const pass = (view: EditorView, text: string) => {
      passing = true
      type(view, text)
      passing = false
    }

    /** One key of a layout. */
    const strike = (view: EditorView, sign: string) => {
      const keys = opts.keys()
      if (keys === 'inscript') return pass(view, inscript(sign))
      const gail = keys === 'gail'
      const { selection, doc } = view.state
      const caret = selection.from
      const was = run && remington(run.keys, gail)
      if (
        !run ||
        !was ||
        !selection.empty ||
        run.from + was.length !== caret ||
        run.from < selection.$from.start() ||
        doc.textBetween(run.from, caret) !== was
      )
        run = null
      if (!run) {
        const text = remington(sign, gail)
        if (!/[\u0900-\u097f]/.test(text)) return pass(view, text)
        pass(view, text)
        // Counted back from the caret: over a selection of the whole text, the start is not a place
        // in a line.
        run = { from: view.state.selection.from - text.length, keys: sign }
        return
      }
      const struck = run.keys + sign
      const from = run.from
      run = { from, keys: struck }
      const text = remington(struck, gail)
      const tr = view.state.tr.replaceWith(from, caret, alike(view.state, from, text))
      tr.setSelection(TextSelection.create(tr.doc, from + text.length))
      view.dispatch(tr.scrollIntoView())
      if (!/[\u0900-\u0963]$/u.test(text)) run = null
    }

    return [
      new Plugin<Pending | null>({
        key: hindiTypingKey,
        state: {
          init: () => null,
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(hindiTypingKey) as Meta | undefined
            if (meta?.end || opts.keys() !== 'phonetic') return null
            if (meta?.at !== undefined && prev) return { ...prev, at: meta.at }
            const { selection } = state
            if (!selection.empty || !selection.$from.parent.isTextblock) return null
            if (selection.$from.parent.type.spec.code) return null
            const caret = selection.from
            if (!tr.docChanged)
              return prev && tr.selectionSet && (caret < prev.from || caret !== prev.to)
                ? null
                : prev
            // Another writer's change, or an undo, moves the word but starts none.
            const from = prev ? tr.mapping.map(prev.from, -1) : typing ? caret - typing : -1
            if (from < 0 || caret <= from || from < selection.$from.start()) return null
            // Letters added to a Latin word already there are that word's.
            if (!prev && /[A-Za-z0-9@/._-]$/.test(textBefore(state, from))) return null
            return read(state, from, caret)
          },
        },
        props: {
          decorations(state) {
            const p = hindiTypingKey.getState(state)
            if (!p) return null
            return DecorationSet.create(state.doc, [
              Decoration.inline(p.from, p.to, { class: 'hindi-typed' }, { inclusiveEnd: true }),
            ])
          },
          handleTextInput(view, _from, _to, text) {
            const keys = opts.keys()
            if (keys === 'off' || view.state.selection.$from.parent.type.spec.code) return false
            if (keys !== 'phonetic') {
              // A keyboard on the screen names no key: the sign it writes stands for one.
              if (passing || view.composing || !/^[!-~]$/.test(text)) return false
              strike(view, text)
              return true
            }
            const p = hindiTypingKey.getState(view.state)
            if (LATIN.test(text)) {
              typing = text.length
              queueMicrotask(() => (typing = 0))
              return false
            }
            if (p && !/[A-Za-z]/.test(text)) {
              take(view, p)
              type(view, text)
              return true
            }
            // The full stop of a Hindi sentence is the danda; twice more, an ellipsis.
            if (text === '.' && view.state.selection.empty) {
              const before = textBefore(view.state, view.state.selection.from)
              const at = view.state.selection.from
              if (before.endsWith('।')) {
                view.dispatch(view.state.tr.insertText('..', at - 1, at))
                return true
              }
              if (DEVANAGARI_END.test(before) && !ABBREVIATION.test(before)) {
                type(view, '।')
                return true
              }
            }
            return false
          },
          handleKeyDown(view, e) {
            const keys = opts.keys()
            if (keys === 'off' || view.composing || e.isComposing) return false
            if (keys === 'phonetic') {
              const p = hindiTypingKey.getState(view.state)
              if (!p || e.ctrlKey || e.metaKey || e.altKey) return false
              const n = p.words.length + 1
              const move = (at: number) =>
                view.dispatch(view.state.tr.setMeta(hindiTypingKey, { at } satisfies Meta))
              if (e.key === 'ArrowDown') return (move((p.at + 1) % n), true)
              if (e.key === 'ArrowUp') return (move((p.at + n - 1) % n), true)
              if (e.key === 'Escape') return (take(view, p, p.words.length), true)
              if (e.key === 'Tab' && !e.shiftKey) return (take(view, p), true)
              if (/^[1-6]$/.test(e.key) && Number(e.key) <= n) {
                take(view, p, Number(e.key) - 1)
                return true
              }
              if (e.key === 'Enter') take(view, p)
              return false
            }
            if (view.state.selection.$from.parent.type.spec.code) return false
            // Kruti Dev's writers know its capitals by Caps Lock as well as Shift.
            const capital = keys !== 'inscript' && /^[A-Za-z]$/.test(e.key)
            const sign = usKey(e.code, capital ? e.key < 'a' : e.shiftKey)
            if (!sign) return false
            const third = e.altKey || e.getModifierState?.('AltGraph')
            if (e.metaKey || (e.ctrlKey && !third)) return false
            if (third) {
              // With Alt, the sign on the key: the quotes and marks a layout has no room for.
              if (/[A-Za-z]/.test(sign) || (e.ctrlKey && !e.getModifierState?.('AltGraph')))
                return false
              pass(view, sign)
              return true
            }
            strike(view, sign)
            return true
          },
        },
        view: (view) => new Words(view, opts, take),
      }),
    ]
  },
})

/** The words under what is being typed: a click or its number takes one. */
class Words {
  private box: HTMLElement | null = null
  private shown: Pending | null = null
  private readonly place = () => this.put()
  constructor(
    private view: EditorView,
    private opts: HindiTypingOptions,
    private take: (view: EditorView, p: Pending, at?: number) => void,
  ) {}
  update(view: EditorView) {
    this.view = view
    const p = hindiTypingKey.getState(view.state) ?? null
    if (p === this.shown) return
    this.shown = p
    if (!p) return this.close()
    this.draw(p)
    this.put()
  }
  private draw(p: Pending) {
    const doc = this.view.dom.ownerDocument
    if (!this.box) {
      this.box = doc.createElement('div')
      this.box.className = 'hindi-words'
      this.box.setAttribute('role', 'listbox')
      this.box.dataset.testid = 'hindi-words'
      doc.body.append(this.box)
      doc.defaultView?.addEventListener('scroll', this.place, true)
      doc.defaultView?.addEventListener('resize', this.place)
    }
    const { words, keep } = this.opts.labels()
    this.box.setAttribute('aria-label', words)
    this.box.replaceChildren(
      ...[...p.words, p.typed].map((w, i) => {
        const b = doc.createElement('button')
        b.type = 'button'
        b.tabIndex = -1
        b.setAttribute('role', 'option')
        b.setAttribute('aria-selected', String(i === p.at))
        if (i === p.words.length) {
          b.className = 'latin'
          b.title = keep
          b.lang = 'en'
        } else b.lang = 'hi'
        const n = doc.createElement('span')
        n.className = 'n'
        n.setAttribute('aria-hidden', 'true')
        n.textContent = String(i + 1)
        b.append(n, w)
        b.addEventListener('mousedown', (e) => e.preventDefault())
        b.addEventListener('click', () => {
          const now = hindiTypingKey.getState(this.view.state)
          if (now) this.take(this.view, now, i)
          this.view.focus()
        })
        return b
      }),
    )
  }
  private put() {
    if (!this.box || !this.shown || this.view.isDestroyed) return
    const win = this.view.dom.ownerDocument.defaultView
    if (!win) return
    let c: { left: number; top: number; bottom: number }
    try {
      c = this.view.coordsAtPos(this.shown.from)
    } catch {
      return
    }
    const { offsetWidth: w, offsetHeight: h } = this.box
    const below = c.bottom + 6 + h < win.innerHeight - 8
    this.box.style.left = `${Math.max(8, Math.min(c.left - 6, win.innerWidth - w - 8))}px`
    this.box.style.top = `${below ? c.bottom + 6 : Math.max(8, c.top - h - 6)}px`
  }
  private close() {
    const win = this.view.dom.ownerDocument.defaultView
    win?.removeEventListener('scroll', this.place, true)
    win?.removeEventListener('resize', this.place)
    this.box?.remove()
    this.box = null
  }
  destroy() {
    this.close()
  }
}

/**
 * The lines of verse a caret is in, or those a selection touches: lines of one paragraph parted by
 * a line break, or short paragraphs one after another when a stanza is written so.
 */
export function versesAt(state: EditorState): string[] {
  const { from, to, empty, $from } = state.selection
  const lines = (n: {
    textBetween: (a: number, b: number, c: string, d: string) => string
    content: { size: number }
  }) =>
    n
      .textBetween(0, n.content.size, '\n', '\n')
      .split('\n')
      .filter((l) => /[\u0900-\u097f]/.test(l))
      .map((l) => l.trim())
  if (!empty)
    return state.doc
      .textBetween(from, to, '\n', '\n')
      .split('\n')
      .filter((l) => /[\u0900-\u097f]/.test(l))
      .map((l) => l.trim())
  if (!$from.parent.isTextblock) return []
  const own = lines($from.parent)
  if (own.length !== 1 || $from.depth < 1) return own
  const up = $from.node($from.depth - 1)
  const at = $from.index($from.depth - 1)
  const verse = (i: number) => {
    const n = i >= 0 && i < up.childCount ? up.child(i) : null
    return n?.type.name === 'paragraph' && n.textContent.trim() && n.textContent.length <= 90
      ? n
      : null
  }
  if (!verse(at)) return own
  let a = at
  let b = at
  while (verse(a - 1) && at - a < 7) a--
  while (verse(b + 1) && b - at < 7) b++
  const out: string[] = []
  for (let i = a; i <= b; i++) out.push(...lines(up.child(i)))
  return out
}
