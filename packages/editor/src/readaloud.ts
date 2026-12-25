import { Extension } from '@tiptap/core'
import type { Node as PmNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Read aloud: a scene's text as a voice should say it, one sentence at a time, and the sentence
 * and word being spoken highlighted in the text. Nothing here speaks; the app picks the voice.
 */

/** Spoken text and, for each of its characters, the offset of that character in the source. */
export interface Speakable {
  text: string
  index: number[]
}

// Markdown that passes through the editor as text (see markdown.ts) but is not read aloud:
// %%private notes%%, CriticMarkup deletions and comments, footnote markers and Pandoc citations.
// Added and substituted text is read, highlights are read without their marks, wikilinks by label.
const SKIP = String.raw`%%[\s\S]*?%%|\{--[\s\S]*?--\}|\{>>[\s\S]*?<<\}|\[\^[^\]\s]+\]|\[[^\[\]]*-?@[\w:.#$%&+?<>~/-]+[^\[\]]*\]`
const KEEP = String.raw`\{\+\+([\s\S]*?)\+\+\}|\{==([\s\S]*?)==\}|\{~~([\s\S]*?)~>([\s\S]*?)~~\}|\[\[([^\]|]+)(?:\|([^\]]+))?\]\]`
const MARKUP = new RegExp(`(${SKIP})|${KEEP}`, 'g')

export function speakable(raw: string): Speakable {
  let text = ''
  const index: number[] = []
  const keep = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      text += raw[i]
      index.push(i)
    }
  }
  let at = 0
  for (const m of raw.matchAll(MARKUP)) {
    const start = m.index
    keep(at, start)
    at = start + m[0].length
    if (m[1] !== undefined) continue
    const [, , added, marked, old, sub, target, label] = m
    if (added !== undefined) keep(start + 3, start + 3 + added.length)
    else if (marked !== undefined) keep(start + 3, start + 3 + marked.length)
    else if (sub !== undefined) {
      const from = start + 3 + (old ?? '').length + 2
      keep(from, from + sub.length)
    } else if (label !== undefined) {
      const from = start + 2 + (target ?? '').length + 1
      keep(from, from + label.length)
    } else if (target !== undefined) keep(start + 2, start + 2 + target.length)
  }
  keep(at, raw.length)
  return { text, index }
}

/** One sentence to speak, or a pause (a scene break). */
export interface ReadingChunk {
  /** The document range the sentence covers. */
  from: number
  to: number
  text: string
  /** The document position of each character of `text`. */
  at: number[]
  pause?: boolean
}

export interface ReadingRange {
  from: number
  to: number
  /** Cut the first sentence at `from` instead of reading it whole (a selection). */
  clipStart?: boolean
  /** Cut the last sentence at `to` (a selection). */
  clipEnd?: boolean
  /** Read each footnote's text after the sentence that calls it. */
  notes?: boolean
}

const SPOKEN = /[\p{L}\p{M}\p{N}]/u

/** The sentences of a document between two positions, in reading order. */
export function readingChunks(doc: PmNode, lang: string, range?: ReadingRange): ReadingChunk[] {
  const from = range?.from ?? 0
  const to = range?.to ?? doc.content.size
  const segmenter = new Intl.Segmenter(lang, { granularity: 'sentence' })
  const out: ReadingChunk[] = []
  doc.descendants((node, pos) => {
    if (pos >= to || pos + node.nodeSize <= from) return false
    if (node.type.name === 'horizontalRule') {
      out.push({ from: pos, to: pos + node.nodeSize, text: '', at: [], pause: true })
      return false
    }
    // Moments are the writer's own marks, never part of the text read out (moments.ts).
    if (node.type.name === 'moment') return false
    if (!node.isTextblock) return true
    // One character per position: inline nodes other than text (a line break) read as spaces.
    // Text suggested out is not read, nor reviewers' notes: they read as spaces.
    let raw = ''
    const calls: { at: number; text: string }[] = []
    node.forEach((child, offset) => {
      if (child.type.name === 'footnote')
        calls.push({ at: pos + 1 + offset, text: String(child.attrs.text ?? '') })
      const out = child.isText && !child.marks.some((m) => m.type.name === 'criticDel')
      raw += out ? child.text : ' '.repeat(child.nodeSize)
    })
    const start = pos + 1
    const spoken = speakable(raw)
    for (const s of segmenter.segment(spoken.text)) {
      let a = s.index
      let b = s.index + s.segment.length
      if (range?.clipStart) while (a < b && start + spoken.index[a]! < from) a++
      if (range?.clipEnd) while (b > a && start + spoken.index[b - 1]! >= to) b--
      while (a < b && /\s/.test(spoken.text[a]!)) a++
      while (b > a && /\s/.test(spoken.text[b - 1]!)) b--
      const text = spoken.text.slice(a, b)
      if (!SPOKEN.test(text)) continue
      const at = spoken.index.slice(a, b).map((i) => start + i)
      const chunk = { from: at[0]!, to: at[at.length - 1]! + 1, text, at }
      if (chunk.to <= from || chunk.from >= to) continue
      out.push(chunk)
      // The notes this sentence calls, read after it.
      if (range?.notes)
        for (const c of calls) {
          const end = s.index + s.segment.length
          if (
            c.at < start + (spoken.index[s.index] ?? 0) ||
            c.at >= start + (spoken.index[end - 1] ?? 0) + 2
          )
            continue
          const note = c.text
            .replace(/[*_`]|\[\^[^\]]*\]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
          if (SPOKEN.test(note))
            out.push({ from: c.at, to: c.at + 1, text: note, at: Array.from(note, () => c.at) })
        }
    }
    return false
  })
  return out
}

const WORD = /[\p{L}\p{N}\p{M}'’-]+/uy

/**
 * The document range of the word a voice reports at `charIndex` of a chunk. Some engines give no
 * length, so the word runs to the next character that is not part of one.
 */
export function wordRange(
  chunk: ReadingChunk,
  charIndex: number,
  charLength?: number,
): { from: number; to: number } | null {
  if (charIndex < 0 || charIndex >= chunk.text.length) return null
  let length = charLength ?? 0
  if (!length) {
    WORD.lastIndex = charIndex
    length = WORD.exec(chunk.text)?.[0].length ?? 1
  }
  const end = Math.min(charIndex + length, chunk.text.length) - 1
  return { from: chunk.at[charIndex]!, to: chunk.at[end]! + 1 }
}

// ---------------------------------------------------------------- highlight

export interface ReadingMarks {
  sentence: { from: number; to: number } | null
  word: { from: number; to: number } | null
}

interface ReadState extends ReadingMarks {
  decos: DecorationSet
}

export const readAloudKey = new PluginKey<ReadState>('shiroReadAloud')

function decorate(doc: PmNode, m: ReadingMarks) {
  const decos: Decoration[] = []
  const size = doc.content.size
  const fit = (r: { from: number; to: number } | null) =>
    r && r.from < r.to && r.to <= size ? r : null
  const sentence = fit(m.sentence)
  const word = fit(m.word)
  if (sentence)
    decos.push(Decoration.inline(sentence.from, sentence.to, { class: 'read-sentence' }))
  if (word) decos.push(Decoration.inline(word.from, word.to, { class: 'read-word' }))
  return DecorationSet.create(doc, decos)
}

/** The sentence and word being read, shown without touching the text or its undo history. */
export const ReadAloud = Extension.create({
  name: 'shiroReadAloud',
  addProseMirrorPlugins() {
    return [
      new Plugin<ReadState>({
        key: readAloudKey,
        state: {
          init: () => ({ sentence: null, word: null, decos: DecorationSet.empty }),
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(readAloudKey) as Partial<ReadingMarks> | undefined
            if (meta) {
              const next = { sentence: old.sentence, word: old.word, ...meta }
              return { ...next, decos: decorate(state.doc, next) }
            }
            if (!tr.docChanged || (!old.sentence && !old.word)) return old
            const map = (r: { from: number; to: number } | null) =>
              r && { from: tr.mapping.map(r.from, 1), to: tr.mapping.map(r.to, -1) }
            const next = { sentence: map(old.sentence), word: map(old.word) }
            return { ...next, decos: decorate(state.doc, next) }
          },
        },
        props: { decorations: (state) => readAloudKey.getState(state)?.decos },
      }),
    ]
  },
})

/** Highlights a sentence and a word; null clears one, a missing key keeps it. */
export function setReading(view: EditorView, marks: Partial<ReadingMarks>) {
  view.dispatch(view.state.tr.setMeta(readAloudKey, marks).setMeta('addToHistory', false))
}
