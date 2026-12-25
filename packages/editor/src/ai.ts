import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { authoredBy, type AuthoredBy } from './authorship'
import { insertProse } from './ghost'

/**
 * Shiro's marks in the manuscript (AI System section 11). Text Shiro just wrote keeps the `ai`
 * underline until the next keystroke; a Manual proposal shows as a tracked change: the old text
 * struck through, the new text after it. Both are decorations only; the text itself is untouched
 * until the writer applies.
 */
export interface AiProposal {
  id: string
  old: string
  new: string
  /** An insertion: `old` is the text it follows, which stays as it is. */
  insert?: boolean
  /** Where `old` was when the proposal was made: it follows every edit from there. */
  from?: number
  to?: number
  /** What a screen reader hears on the new text. */
  label?: string
  /**
   * A rewrite read in place: the old passage is hidden and the new text stands in its place on
   * Shiro's wash, the whole of it (not only what follows `old`). The editor's `peek-original`
   * class shows the old passage instead, while the writer holds the key for it.
   */
  inPlace?: boolean
}

interface AiState {
  marks: string[]
  /** A class the marks take besides `ai-mark`: `ai-kept` for a rewrite just kept. */
  markClass: string
  proposals: AiProposal[]
  ranges: Map<string, TextRange | null>
  decos: DecorationSet
}

export const aiKey = new PluginKey<AiState>('shiroAi')

const norm = (s: string) =>
  s
    .replace(/[*_]|\[\[|\]\]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** A passage of the text, as document positions. */
export interface TextRange {
  from: number
  to: number
}

/**
 * A text block as it reads: what a passage is looked for in. One space for any run of spaces,
 * straight quotes, without the signs of emphasis or a link's brackets (`norm`). `rel` is each
 * character's position from the block's own. Kept for as long as the block stands: a change
 * makes new nodes for the blocks it touched and keeps the others, so a key reads one paragraph
 * again, not the book.
 */
interface FlatBlock {
  text: string
  rel: number[]
}
const flatBlocks = new WeakMap<object, FlatBlock>()

/** The text as it reads, every block joined by a space. */
interface FlatText {
  flat: string
  /** The document position of the character at an offset of `flat`. */
  pos(at: number): number
}
const flats = new WeakMap<object, FlatText>()

/** `\s`, and the no-break spaces a passage is looked for without. */
const isSpace = (c: number) =>
  c === 0x20 ||
  (c >= 0x09 && c <= 0x0d) ||
  c === 0xa0 ||
  c === 0x1680 ||
  (c >= 0x2000 && c <= 0x200a) ||
  c === 0x2028 ||
  c === 0x2029 ||
  c === 0x202f ||
  c === 0x205f ||
  c === 0x3000 ||
  c === 0xfeff

function flattenBlock(node: EditorState['doc']): FlatBlock {
  const hit = flatBlocks.get(node)
  if (hit) return hit
  const chars: string[] = []
  const rel: number[] = []
  let space = false
  const put = (c: string, at: number) => {
    if (c === ' ') {
      if (space) return
      space = true
    } else space = false
    chars.push(c)
    rel.push(at)
  }
  node.descendants((child, offset) => {
    if (child.type.name === 'hardBreak') put(' ', 1 + offset)
    if (!child.isText) return true
    const raw = child.text ?? ''
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i)
      // What a passage is looked for without (`norm`): the signs of emphasis and a link's
      // brackets. The text is read without them too, or no passage that holds a link, a
      // name_with_underscores or "2 * 3" would ever be found.
      if (c === 0x2a || c === 0x5f) continue
      if ((c === 0x5b || c === 0x5d) && raw.charCodeAt(i + 1) === c) {
        i++
        continue
      }
      const at = 1 + offset + i
      if (c === 0x2018 || c === 0x2019) put("'", at)
      else if (c === 0x201c || c === 0x201d || c === 0xab || c === 0xbb) put('"', at)
      else if (isSpace(c)) put(' ', at)
      else put(raw[i]!, at)
    }
    return false
  })
  const out = { text: chars.join(''), rel }
  flatBlocks.set(node, out)
  return out
}

/**
 * The whole text as it reads. Asked at every key while a comment, a proposal or a mark is off
 * the words it quotes, so it is put together from the blocks as they were last read
 * (`flattenBlock`) and positions are worked out only for the places found. Built a character at
 * a time over the whole document, it cost a tenth of a second per key in a long scene, and
 * seconds in a book.
 */
function flatten(doc: EditorState['doc']): FlatText {
  const cached = flats.get(doc)
  if (cached) return cached
  const parts: string[] = []
  // Each part's start in `flat`, the block it is of with its position, and how many of the
  // block's characters were left out before it (a space the text already ended with).
  const starts: number[] = []
  const from: { block: FlatBlock | null; pos: number; skip: number }[] = []
  let length = 0
  let endsWithSpace = false
  const add = (text: string, block: FlatBlock | null, pos: number, skip: number) => {
    parts.push(text)
    starts.push(length)
    from.push({ block, pos, skip })
    length += text.length
    endsWithSpace = text.charCodeAt(text.length - 1) === 0x20
  }
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    // Between blocks, one space: a quote that runs over a paragraph break still matches.
    if (length && !endsWithSpace) add(' ', null, pos, 0)
    const block = flattenBlock(node)
    // A space the text already ends with, or would start with, is not said twice.
    const skip = block.text.charCodeAt(0) === 0x20 && (endsWithSpace || !length) ? 1 : 0
    if (block.text.length > skip) add(skip ? block.text.slice(1) : block.text, block, pos, skip)
    return false
  })
  const out: FlatText = {
    flat: parts.join(''),
    pos(at) {
      // The part that holds the offset: the last one that starts at or before it.
      let lo = 0
      let hi = starts.length - 1
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if (starts[mid]! <= at) lo = mid
        else hi = mid - 1
      }
      const part = from[lo]!
      return part.block ? part.pos + part.block.rel[at - starts[lo]! + part.skip]! : part.pos
    },
  }
  flats.set(doc, out)
  return out
}

/** Every place `text` occurs in the document, across paragraphs, in reading order. */
export function findAllInDoc(state: EditorState, text: string): TextRange[] {
  const q = norm(text)
  if (!q) return []
  const { flat, pos } = flatten(state.doc)
  const out: TextRange[] = []
  for (let at = flat.indexOf(q); at >= 0; at = flat.indexOf(q, at + 1))
    out.push(withBrackets(state.doc, { from: pos(at), to: pos(at + q.length - 1) + 1 }))
  return out
}

/**
 * A passage that starts or ends at a link, with the link's brackets: they belong with its name,
 * and a replacement over the name alone would leave half a link in the text.
 */
function withBrackets(doc: EditorState['doc'], r: TextRange): TextRange {
  const raw = doc.textBetween(r.from, r.to, ' ', ' ')
  const opened = raw.split('[[').length - 1
  const closed = raw.split(']]').length - 1
  let { from, to } = r
  if (opened > closed && doc.textBetween(to, Math.min(to + 2, doc.content.size)) === ']]') to += 2
  if (closed > opened && from >= 2 && doc.textBetween(from - 2, from) === '[[') from -= 2
  return { from, to }
}

/**
 * Finds `text` in the document as positions, across paragraph breaks. With `near`, the
 * occurrence closest to that position (a repeated phrase finds the one meant), else the first.
 */
export function findInDoc(
  state: EditorState,
  text: string,
  near?: number,
): { from: number; to: number } | null {
  const all = findAllInDoc(state, text)
  if (!all.length) return null
  if (near === undefined) return all[0]!
  return all.reduce((best, r) => (Math.abs(r.from - near) < Math.abs(best.from - near) ? r : best))
}

/** Whether the text at `range` still reads as `text`. */
export function rangeReads(state: EditorState, range: TextRange, text: string): boolean {
  if (range.from < 0 || range.to > state.doc.content.size || range.to <= range.from) return false
  return norm(state.doc.textBetween(range.from, range.to, ' ', ' ')) === norm(text)
}

/**
 * Where each anchored passage sits now: its range mapped through every change, else found
 * again by its text near where it was (or, among several with the same text, the next one not
 * taken), else nowhere. A passage is taken as a whole, from its start to its end: one that only
 * starts where another does is still free. When every place the text reads is taken, the passage
 * is shared, as the place it was made on is: two readers' comments on the same words both stay
 * on them, and neither is told its passage is gone.
 */
export function placeAnchors<T extends { id: string; text: string; from?: number; to?: number }>(
  state: EditorState,
  list: T[],
  known: Map<string, TextRange | null>,
): Map<string, TextRange | null> {
  const out = new Map<string, TextRange | null>()
  const taken = new Set<string>()
  const key = (r: TextRange) => `${r.from}:${r.to}`
  for (const a of list) {
    const was = known.get(a.id)
    if (was && rangeReads(state, was, a.text)) {
      out.set(a.id, was)
      taken.add(key(was))
      continue
    }
    if (!was && a.from !== undefined && a.to !== undefined) {
      const r = { from: a.from, to: a.to }
      if (rangeReads(state, r, a.text)) {
        out.set(a.id, r)
        taken.add(key(r))
        continue
      }
    }
    if (!a.text.trim()) {
      out.set(a.id, null)
      continue
    }
    const near = was?.from ?? a.from
    const all = findAllInDoc(state, a.text)
    const free = all.filter((r) => !taken.has(key(r)))
    const among = free.length ? free : all
    let pick: TextRange | null = null
    if (among.length)
      pick =
        near === undefined
          ? among[0]!
          : // The place it was made on is the one meant, whoever else is on it.
            (all.find((r) => r.from === near) ??
            among.reduce((b, r) => (Math.abs(r.from - near) < Math.abs(b.from - near) ? r : b)))
    // Edited inside since: the mapped range still holds the passage the writer meant.
    if (!pick && was && was.to > was.from) pick = was
    if (pick) taken.add(key(pick))
    out.set(a.id, pick)
  }
  return out
}

/** Maps ranges through a change; a range wholly deleted is gone. */
export function mapAnchors(
  known: Map<string, TextRange | null>,
  mapping: { mapResult: (pos: number, assoc?: number) => { pos: number; deleted: boolean } },
): Map<string, TextRange | null> {
  const out = new Map<string, TextRange | null>()
  for (const [id, r] of known) {
    if (!r) {
      out.set(id, null)
      continue
    }
    const from = mapping.mapResult(r.from, 1).pos
    const to = mapping.mapResult(r.to, -1).pos
    out.set(id, to > from ? { from, to } : null)
  }
  return out
}

function build(
  state: EditorState,
  marks: string[],
  proposals: AiProposal[],
  ranges: Map<string, TextRange | null>,
  markClass = '',
): DecorationSet {
  const decos: Decoration[] = []
  const cls = markClass ? `ai-mark ${markClass}` : 'ai-mark'
  for (const t of marks) {
    // Several paragraphs: mark each one.
    for (const part of t.split(/\n\s*\n/)) {
      const r = findInDoc(state, part)
      if (r) decos.push(Decoration.inline(r.from, r.to, { class: cls }))
    }
  }
  for (const p of proposals) {
    const r = ranges.get(p.id) ?? null
    const at = r?.to ?? state.doc.content.size - 1
    const inPlace = !!p.inPlace && !!r && !p.insert
    if (r && !p.insert)
      decos.push(
        Decoration.inline(r.from, r.to, {
          class: inPlace ? 'ai-old ai-in-place' : 'ai-old',
          'data-proposal': p.id,
          'aria-description': 'Proposed for removal',
        }),
      )
    const added =
      !inPlace && !p.insert && p.old && p.new.startsWith(p.old) ? p.new.slice(p.old.length) : p.new
    decos.push(
      Decoration.widget(
        at,
        () => {
          const el = document.createElement('span')
          el.className = inPlace ? 'ai-new ai-in-place' : r ? 'ai-new' : 'ai-new detached'
          el.dataset.proposal = p.id
          // Paragraph breaks in the new text read as line breaks here.
          el.textContent = added.replace(/[*_]|\[\[|\]\]/g, '').replace(/\n\s*\n/g, '\n')
          el.contentEditable = 'false'
          el.setAttribute('role', 'button')
          el.setAttribute('tabindex', '-1')
          el.setAttribute('aria-label', p.label ?? 'Proposed text')
          return el
        },
        { side: 1, key: `p-${p.id}-${added.length}-${r ? 1 : 0}-${inPlace ? 1 : 0}` },
      ),
    )
  }
  return DecorationSet.create(state.doc, decos)
}

/** Where a proposal's passage is now, or null if it is no longer in the text. */
export function proposalRange(state: EditorState, id: string): TextRange | null {
  return aiKey.getState(state)?.ranges.get(id) ?? null
}

/** The proposals in reading order, with where each sits. */
export function proposalsInOrder(state: EditorState): { id: string; range: TextRange | null }[] {
  const st = aiKey.getState(state)
  if (!st) return []
  return st.proposals
    .map((p) => ({ id: p.id, range: st.ranges.get(p.id) ?? null }))
    .sort((a, b) => (a.range?.from ?? Infinity) - (b.range?.from ?? Infinity))
}

const anchorList = (proposals: AiProposal[]) =>
  proposals.map((p) => ({ id: p.id, text: p.old, from: p.from, to: p.to }))

export const ShiroAi = Extension.create<{ onProposal: (id: string) => void }>({
  name: 'shiroAi',
  addOptions() {
    return { onProposal: () => {} }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    return [
      new Plugin<AiState>({
        key: aiKey,
        state: {
          init: () => ({
            marks: [],
            markClass: '',
            proposals: [],
            ranges: new Map(),
            decos: DecorationSet.empty,
          }),
          apply(tr, old, _prev, state) {
            const meta = tr.getMeta(aiKey) as
              Partial<Pick<AiState, 'marks' | 'markClass' | 'proposals'>> | undefined
            if (meta) {
              const marks = meta.marks ?? old.marks
              const markClass = meta.marks ? (meta.markClass ?? '') : old.markClass
              const proposals = meta.proposals ?? old.proposals
              const known = tr.docChanged ? mapAnchors(old.ranges, tr.mapping) : old.ranges
              const ranges = placeAnchors(state, anchorList(proposals), known)
              return {
                marks,
                markClass,
                proposals,
                ranges,
                decos: build(state, marks, proposals, ranges, markClass),
              }
            }
            // The next keystroke clears Shiro's underline; proposals follow the text.
            if (tr.docChanged) {
              const ranges = placeAnchors(
                state,
                anchorList(old.proposals),
                mapAnchors(old.ranges, tr.mapping),
              )
              return {
                marks: [],
                markClass: '',
                proposals: old.proposals,
                ranges,
                decos: build(state, [], old.proposals, ranges),
              }
            }
            return old
          },
        },
        props: {
          decorations: (state) => aiKey.getState(state)?.decos,
          handleClick(_view, _pos, event) {
            const el = (event.target as HTMLElement | null)?.closest?.('[data-proposal]')
            const id = el?.getAttribute('data-proposal')
            if (!id) return false
            opts.onProposal(id)
            return true
          },
        },
      }),
    ]
  },
})

/** Shiro's underline on text it just wrote; `markClass` adds a look (`ai-kept`: a kept rewrite). */
export function setAiMarks(view: EditorView, marks: string[], markClass = '') {
  view.dispatch(view.state.tr.setMeta(aiKey, { marks, markClass }))
}

export function setAiProposals(view: EditorView, proposals: AiProposal[]) {
  view.dispatch(view.state.tr.setMeta(aiKey, { proposals }))
}

/** The text of the cursor's paragraph up to the cursor, or the paragraph before when at its start. */
export function textBeforeCursor(state: EditorState): string {
  const { $from } = state.selection
  // An image or a rule selected at the top of the text: no paragraph to read.
  if (!$from.parent.isTextblock) return ''
  const here = $from.parent.textBetween(0, $from.parentOffset, ' ', ' ')
  if (here.trim()) return here
  const before = state.doc.resolve(Math.max(0, $from.before() - 1))
  return before.parent.isTextblock ? before.parent.textContent : ''
}

export function selectedText(state: EditorState): string {
  const { from, to } = state.selection
  return from === to ? '' : state.doc.textBetween(from, to, '\n\n', ' ')
}

/**
 * Replaces the passage `old` with Markdown prose, in one transaction, as the writer's own edit
 * (or, with `by`, as text from Shiro in the authorship record). False when the passage is no
 * longer in the text.
 */
export function replaceInDoc(
  view: EditorView,
  old: string,
  markdown: string,
  by?: AuthoredBy,
  at?: TextRange | null,
): boolean {
  const r = at && rangeReads(view.state, at, old) ? at : findInDoc(view.state, old, at?.from)
  if (!r) return false
  const tr = view.state.tr.delete(r.from, r.to)
  const ins = insertProse(view.state.apply(tr), r.from, markdown)
  for (const step of ins.steps) tr.step(step)
  if (by) authoredBy(tr, by)
  view.dispatch(tr.scrollIntoView())
  return true
}
