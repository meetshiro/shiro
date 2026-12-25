import type { Node as PMNode } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'
import { docToMarkdown, markdownToDoc, type PMNode as JSONNode } from './markdown'
import { fixTypographyText, type TypographyLang, type TypographyOptions } from './typography'

/** Characters the fixer may put in, counted to say how much it changed. */
const TYPO = /[‘’“”«»…–—\u00a0\u202f]/g
const typoCount = (s: string) => s.match(TYPO)?.length ?? 0

/**
 * What changes one text into another, as small edits: `del` characters at `at` give way to `ins`.
 * The fixer changes a few characters here and there, so the two texts are walked side by side
 * and brought back in step a few characters after each difference.
 */
function textEdits(a: string, b: string): { at: number; del: number; ins: string }[] {
  const out: { at: number; del: number; ins: string }[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++
      j++
      continue
    }
    let step: [number, number] | null = null
    for (let total = 1; total <= 12 && !step; total++)
      for (let di = 0; di <= total && !step; di++) {
        const x = i + di
        const y = j + total - di
        if (x > a.length || y > b.length) continue
        const ended = x === a.length && y === b.length
        if (ended || (x < a.length && y < b.length && a[x] === b[y] && a[x + 1] === b[y + 1]))
          step = [di, total - di]
      }
    if (!step) {
      out.push({ at: i, del: a.length - i, ins: b.slice(j) })
      break
    }
    out.push({ at: i, del: step[0], ins: b.slice(j, j + step[1]) })
    i += step[0]
    j += step[1]
  }
  return out
}

/** What is not prose stands as this in a block's text: code, a footnote, a line break. */
const GAP = '\n'

/**
 * Fixes the typography of one block: its runs of text in reading order, `null` for what is not
 * prose. The block is fixed as one text, so a quote that opens in one run and closes in another
 * (around italics) is paired, and a mark already right at the edge of a run is not put in again.
 * `within`: only changes inside that part of the text. Null when nothing changes.
 */
function fixRuns(
  runs: (string | null)[],
  lang: TypographyLang,
  opts: TypographyOptions,
  within?: { from: number; to: number },
): { runs: (string | null)[]; count: number } | null {
  const text = runs.map((r) => r ?? GAP).join('')
  const fixed = fixTypographyText(text, lang, opts)
  if (fixed === text) return null
  const gone = new Set<number>()
  const before = new Map<number, string>()
  const after = new Map<number, string>()
  let changed = false
  for (const e of textEdits(text, fixed)) {
    // Never over a footnote or a piece of code, and never outside the range asked for.
    if (text.slice(e.at, e.at + e.del).includes(GAP) || e.ins.includes(GAP)) continue
    if (within && (e.at < within.from || e.at + e.del > within.to)) continue
    for (let k = e.at; k < e.at + e.del; k++) gone.add(k)
    if (e.ins) {
      // What replaces a character takes its place, in its run. What is put in between two
      // characters goes with the one before it, so it takes that run's marks.
      const here = e.at < text.length && text[e.at] !== GAP
      if (e.del && here) before.set(e.at, (before.get(e.at) ?? '') + e.ins)
      else if (e.at > 0 && text[e.at - 1] !== GAP)
        after.set(e.at - 1, (after.get(e.at - 1) ?? '') + e.ins)
      else if (here) before.set(e.at, (before.get(e.at) ?? '') + e.ins)
      else continue
    }
    changed = true
  }
  if (!changed) return null
  let at = 0
  const out = runs.map((r) => {
    if (r === null) {
      at += GAP.length
      return null
    }
    let s = ''
    for (let k = at; k < at + r.length; k++)
      s += (before.get(k) ?? '') + (gone.has(k) ? '' : text[k]!) + (after.get(k) ?? '')
    at += r.length
    return s
  })
  const done = out.map((r) => r ?? GAP).join('')
  return { runs: out, count: Math.max(1, typoCount(done) - typoCount(text)) }
}

/**
 * Fixes typography over a range of an open editor (the selection, or the whole text): each block
 * as one text, code left alone, marks kept. One step, undone at once. Returns how many marks it
 * put in.
 */
export function fixTypographyRange(
  view: EditorView,
  lang: TypographyLang,
  opts: TypographyOptions & { from?: number; to?: number } = {},
): number {
  const { state } = view
  const from = opts.from ?? 0
  const to = opts.to ?? state.doc.content.size
  const edits: { from: number; to: number; text: string; node: PMNode }[] = []
  let count = 0
  state.doc.nodesBetween(from, to, (block, pos) => {
    if (block.type.spec.code) return false
    if (!block.isTextblock) return true
    const kids: { node: PMNode; pos: number }[] = []
    block.forEach((node, offset) => kids.push({ node, pos: pos + 1 + offset }))
    const prose = (n: PMNode) => n.isText && !n.marks.some((m) => m.type.name === 'code')
    const runs = kids.map((k) => (prose(k.node) ? k.node.text! : null))
    // Where the range asked for falls in the block's text.
    let at = 0
    let lo = 0
    let hi = 0
    for (const [i, k] of kids.entries()) {
      const size = runs[i]?.length ?? GAP.length
      const span = runs[i] === null ? k.node.nodeSize : size
      if (k.pos + span <= from) lo = at + size
      else if (k.pos < from) lo = at + (runs[i] === null ? size : from - k.pos)
      if (k.pos < to) hi = at + (runs[i] === null ? size : Math.min(size, to - k.pos))
      at += size
    }
    const r = fixRuns(runs, lang, opts, { from: lo, to: hi })
    if (!r) return false
    count += r.count
    for (const [i, k] of kids.entries()) {
      const next = r.runs[i]
      if (next === null || next === undefined || next === runs[i]) continue
      edits.push({ from: k.pos, to: k.pos + k.node.nodeSize, text: next, node: k.node })
    }
    return false
  })
  if (!edits.length) return 0
  const tr = state.tr
  for (const e of edits.reverse()) {
    if (e.text) tr.replaceWith(e.from, e.to, state.schema.text(e.text, e.node.marks))
    else tr.delete(e.from, e.to)
  }
  view.dispatch(tr)
  return count
}

/** Fixes typography in a scene's Markdown (a chapter or the book at once); same text if none. */
export function fixTypographyMarkdown(
  markdown: string,
  lang: TypographyLang,
  opts: TypographyOptions = {},
): { markdown: string; count: number } {
  const doc = markdownToDoc(markdown)
  let count = 0
  const walk = (n: JSONNode) => {
    if (n.type === 'codeBlock' || n.type === 'htmlBlock') return
    const kids = n.content ?? []
    if (kids.some((c) => c.type === 'text')) {
      const prose = (c: JSONNode) =>
        c.type === 'text' && !!c.text && !c.marks?.some((m) => m.type === 'code')
      const r = fixRuns(
        kids.map((c) => (prose(c) ? c.text! : null)),
        lang,
        opts,
      )
      if (r) {
        count += r.count
        n.content = kids.flatMap((c, i) => {
          const next = r.runs[i]
          if (next === null || next === undefined) return [c]
          return next ? [{ ...c, text: next }] : []
        })
      }
      return
    }
    kids.forEach(walk)
  }
  walk(doc)
  return count ? { markdown: docToMarkdown(doc), count } : { markdown, count: 0 }
}
