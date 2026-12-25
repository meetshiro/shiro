import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import {
  blocksIn,
  carryTouched,
  composing,
  holdsAll,
  touchedBlocks,
  wholeDoc,
  type Stretch,
} from './touched'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/** Checks words off the main thread. Returns the words that are misspelled. */
export interface SpellChecker {
  check(words: string[]): Promise<string[]>
  suggest(word: string): Promise<string[]>
}

export interface SpellcheckOptions {
  checker: SpellChecker | null
  /** Wait this long after typing stops before checking. */
  delay: number
  /** What a screen reader hears on a misspelled word. */
  label: (word: string) => string
  /**
   * The book's invented languages: whether a word is in the lexicon of the language a passage is
   * marked with (`x-salt`), or null when no language has that code. Passages in an invented
   * language are checked against its lexicon instead of being left out.
   */
  lexicon: ((lang: string, word: string) => boolean | null) | null
}

export const spellcheckKey = new PluginKey<DecorationSet>('shiroSpellcheck')

// Letters with inner apostrophes and hyphens: "didn't", "l’instant", "dit-elle".
const WORD = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu
const DEVANAGARI = /\p{sc=Devanagari}/u
// Text that is never prose: wikilinks, private notes, CriticMarkup, citations and URLs.
const SKIP =
  /\[\[[^\]]*\]\]|%%[\s\S]*?%%|\{(?:==|>>|\+\+|--|~~)[\s\S]*?(?:==|<<|\+\+|--|~~)\}|\[@[^\]]*\]|\bhttps?:\/\/\S+|\S+@\S+\.\w+/g

interface Hit {
  from: number
  to: number
  word: string
  /** The invented language the word is marked with, checked against its lexicon. */
  lang?: string
}

/** A language code of the writer's own: BCP 47 private use, as invented languages are marked. */
export const isInventedLang = (lang: unknown): lang is string =>
  typeof lang === 'string' && lang.startsWith('x-')

/**
 * A paragraph's text with what is never prose blanked out, one character per position, so an
 * offset in it is `pos + 1 + offset` in the document.
 */
export function proseText(block: PMNode): string {
  return block
    .textBetween(0, block.content.size, undefined, '￼')
    .replace(SKIP, (m) => ' '.repeat(m.length))
}

/**
 * The checkable words of one text block at `pos`. Passages marked as another real language are not
 * checked against this one; passages in an invented language are kept, tagged with its code.
 */
function wordsInBlock(node: PMNode, pos: number, out: Hit[] = []): Hit[] {
  if (node.type.spec.code) return out
  let skipped = proseText(node)
  const invented: { from: number; to: number; lang: string }[] = []
  node.forEach((child, offset) => {
    const lang = child.isText ? child.marks.find((m) => m.type.name === 'lang') : undefined
    if (!lang) return
    if (isInventedLang(lang.attrs.lang))
      invented.push({ from: offset, to: offset + child.nodeSize, lang: lang.attrs.lang })
    else
      skipped =
        skipped.slice(0, offset) +
        ' '.repeat(child.nodeSize) +
        skipped.slice(offset + child.nodeSize)
  })
  for (const m of skipped.matchAll(WORD)) {
    const word = m[0]
    const lang = invented.find((r) => m.index >= r.from && m.index < r.to)?.lang
    // Single letters and words in capitals (acronyms) are left alone. Devanagari has no capitals:
    // its words are all checked, by a dictionary that knows them.
    if (!lang && (word.length < 2 || (word === word.toUpperCase() && !DEVANAGARI.test(word))))
      continue
    out.push({
      from: pos + 1 + m.index,
      to: pos + 1 + m.index + word.length,
      word,
      ...(lang ? { lang } : {}),
    })
  }
  return out
}

/** Every checkable word in the document, with its position. */
export function wordsIn(doc: PMNode): Hit[] {
  const out: Hit[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    wordsInBlock(node, pos, out)
    return false
  })
  return out
}

/** More blocks than this waiting at a pause: the marks are all drawn again, in one go. */
const MANY = 200

/**
 * Underlines misspelled words. Checking is asynchronous: known answers are cached per editor, and
 * new words are sent to the checker in one batch after typing pauses. The word under the caret is
 * not marked while it is being typed.
 *
 * A pause reads only the paragraphs touched since the last check (the whole text once, when the
 * editor opens), and draws only their marks again: reading a whole book after every word took a
 * tenth of a second each time.
 */
export const Spellcheck = Extension.create<SpellcheckOptions>({
  name: 'shiroSpellcheck',
  addOptions() {
    return { checker: null, delay: 400, label: () => 'Misspelled', lexicon: null }
  },
  addProseMirrorPlugins() {
    const checker = this.options.checker
    const delay = this.options.delay
    const label = this.options.label
    const lexicon = this.options.lexicon
    if (!checker && !lexicon) return []
    const known = new Map<string, boolean>()
    // Words accepted in this editor win over answers to checks that were already on their way.
    const accepted = new Set<string>()
    let timer: ReturnType<typeof setTimeout> | undefined
    let typingAt = -1
    let rechecking = false
    /** Counts the pauses waited for: a check that comes back after a newer one started is dropped. */
    let asked = 0
    /** The paragraphs touched since the last check, kept with the state so they move with the text. */
    const waitingKey = new PluginKey<readonly Stretch[]>('shiroSpellcheckWaiting')

    const deco = (h: Hit) =>
      Decoration.inline(h.from, h.to, {
        class: 'spell-error',
        'data-word': h.word,
        'aria-invalid': 'spelling',
        'aria-description': label(h.word),
        ...(h.lang ? { 'data-lang': h.lang, lang: h.lang } : {}),
      })
    const wrong = (h: Hit) =>
      h.lang
        ? !accepted.has(h.word) && lexicon?.(h.lang, h.word) === false
        : known.get(h.word) === false
    const wrongIn = (hits: Hit[], head: number) =>
      hits.filter((h) => wrong(h) && !(h.to === head && head === typingAt))
    const build = (state: EditorState) =>
      DecorationSet.create(state.doc, wrongIn(wordsIn(state.doc), state.selection.head).map(deco))
    /** Only the paragraphs a change touched are looked at again; the rest move with the text. */
    const update = (tr: Transaction, old: DecorationSet, state: EditorState) => {
      let set = old.map(tr.mapping, tr.doc)
      for (const { node, pos } of touchedBlocks(tr)) {
        set = set.remove(set.find(pos, pos + node.nodeSize))
        set = set.add(state.doc, wrongIn(wordsInBlock(node, pos), state.selection.head).map(deco))
      }
      return set
    }

    /**
     * After a check: the paragraphs that waited for it are drawn again, and the one the caret is
     * in, where a word was held back while it was typed. The others keep their marks.
     */
    const checked = (old: DecorationSet, waiting: readonly Stretch[], state: EditorState) => {
      if (holdsAll(state.doc, waiting)) return build(state)
      const head = state.selection.head
      const blocks = blocksIn(state.doc, [...waiting, { from: head, to: head }])
      if (blocks.length > MANY) return build(state)
      const gone: Decoration[] = []
      const fresh: Decoration[] = []
      for (const { node, pos } of blocks) {
        gone.push(...old.find(pos, pos + node.nodeSize))
        fresh.push(...wrongIn(wordsInBlock(node, pos), head).map(deco))
      }
      return old.remove(gone).add(state.doc, fresh)
    }

    const schedule = (view: EditorView) => {
      clearTimeout(timer)
      const mine = ++asked
      timer = setTimeout(async () => {
        // An input method is composing: drawing under it would break what it is writing. Looked
        // at again after the same wait, with nothing sent to the view until then.
        if (view.composing) return schedule(view)
        const waiting = waitingKey.getState(view.state) ?? []
        const words = new Set<string>()
        for (const { node, pos } of blocksIn(view.state.doc, waiting))
          for (const h of wordsInBlock(node, pos)) if (!h.lang) words.add(h.word)
        const fresh = [...words].filter((w) => !known.has(w))
        if (fresh.length && checker) {
          try {
            const wrong = new Set(await checker.check(fresh))
            for (const w of fresh) known.set(w, accepted.has(w) || !wrong.has(w))
          } catch {
            // The checker is not ready: what waited still waits, for the pause after the next key.
            return
          }
        }
        // The writer typed on, or asked for everything again, while the checker worked: the pause
        // after that draws the answers, and the word now being typed stays unmarked until then.
        if (view.isDestroyed || mine !== asked) return
        if (view.composing) return schedule(view)
        typingAt = -1
        view.dispatch(view.state.tr.setMeta(spellcheckKey, 'checked'))
      }, delay)
    }

    return [
      new Plugin<readonly Stretch[]>({
        key: waitingKey,
        state: {
          init: (_, state) => wholeDoc(state.doc),
          apply(tr, old) {
            const meta = tr.getMeta(spellcheckKey) as unknown
            if (meta === 'recheck') return wholeDoc(tr.doc)
            if (meta === 'checked') return []
            // With the marks: a passage marked as another language is read differently.
            return carryTouched(old, tr, true)
          },
        },
      }),
      new Plugin<DecorationSet>({
        key: spellcheckKey,
        state: {
          init: (_, state) => build(state),
          apply(tr, old, prev, state) {
            const meta = tr.getMeta(spellcheckKey) as string | { accept: string } | undefined
            if (meta === 'recheck') rechecking = true
            if (meta && typeof meta === 'object') {
              accepted.add(meta.accept)
              known.set(meta.accept, true)
            }
            if (meta === 'recheck') {
              for (const [w, ok] of known) if (!ok && !accepted.has(w)) known.delete(w)
              return build(state)
            }
            if (tr.docChanged) typingAt = state.selection.head
            if (meta === 'checked') return checked(old, waitingKey.getState(prev) ?? [], state)
            if (meta) return build(state)
            // While an input method composes, nothing near the caret is redrawn.
            if (tr.docChanged && composing(tr)) return old.map(tr.mapping, tr.doc)
            if (tr.docChanged) return update(tr, old, state)
            return old
          },
        },
        props: {
          decorations: (state) => spellcheckKey.getState(state),
        },
        view(view) {
          schedule(view)
          return {
            update(v, prev) {
              if (!v.state.doc.eq(prev.doc) || rechecking) schedule(v)
              rechecking = false
            },
            destroy: () => clearTimeout(timer),
          }
        },
      }),
    ]
  },
})

/** Marks a word as correct from now on in this editor (after it is added to the dictionary). */
export function acceptWord(view: EditorView, word: string) {
  view.dispatch(view.state.tr.setMeta(spellcheckKey, { accept: word }))
}

/**
 * Forgets the words found wrong and checks them again: new World names and dictionary words are
 * known at once, without opening the scene again.
 */
export function recheckSpelling(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(spellcheckKey, 'recheck'))
}

/** The misspelled word at a position, if there is one. */
export function spellingAt(state: EditorState, pos: number) {
  const d = spellcheckKey
    .getState(state)
    ?.find(pos, pos)
    .find((x) => x.from <= pos && x.to >= pos)
  if (!d) return null
  return {
    from: d.from,
    to: d.to,
    word: state.doc.textBetween(d.from, d.to),
    lang: langAt(state, d.from),
  }
}

/** The invented language a position is marked with, or null. */
export function langAt(state: EditorState, pos: number): string | null {
  const l = state.doc
    .resolve(Math.min(pos + 1, state.doc.content.size))
    .marks()
    .find((k) => k.type.name === 'lang')?.attrs.lang
  return isInventedLang(l) ? l : null
}

/**
 * The word at a position, for looking it up: letters with inner apostrophes and hyphens, never
 * inside a wikilink, a note, CriticMarkup or a URL. A passage marked as another language says so.
 */
export function wordAt(state: EditorState, pos: number) {
  const $pos = state.doc.resolve(pos)
  const block = $pos.parent
  if (!block.isTextblock || block.type.spec.code) return null
  const start = $pos.start()
  const offset = pos - start
  for (const m of proseText(block).matchAll(WORD)) {
    if (m.index > offset) break
    if (m.index + m[0].length < offset) continue
    const from = start + m.index
    const lang = state.doc
      .resolve(from + 1)
      .marks()
      .find((k) => k.type.name === 'lang')?.attrs.lang as string | undefined
    return { from, to: from + m[0].length, word: m[0], lang: lang ?? null }
  }
  return null
}
