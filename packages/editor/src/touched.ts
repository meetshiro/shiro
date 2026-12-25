import type { Node as PMNode } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import { AddMarkStep, RemoveMarkStep } from '@tiptap/pm/transform'

/**
 * The text blocks a change touched, in the new document: plugins that draw over the text rebuild
 * only these and map the rest, so typing stays fast in a long scene or a whole book.
 */
export function touchedBlocks(tr: Transaction): { node: PMNode; pos: number }[] {
  // One pass forward: each step's range is carried through the steps after it. Mapping each
  // range through every later step at once costs steps², which a paste of a whole book (tens of
  // thousands of steps) turns into minutes; past `SPAN` ranges they become one span instead.
  let ranges: [number, number][] = []
  for (const map of tr.mapping.maps) {
    ranges = ranges.map(([a, b]) => [map.map(a, -1), map.map(b, 1)])
    map.forEach((_a, _b, from, to) => {
      ranges.push([from, to])
    })
    if (ranges.length > SPAN)
      ranges = [[Math.min(...ranges.map((r) => r[0])), Math.max(...ranges.map((r) => r[1]))]]
  }
  const out = new Map<number, PMNode>()
  const size = tr.doc.content.size
  for (const [a, b] of ranges)
    tr.doc.nodesBetween(
      Math.max(0, Math.min(a, size)),
      Math.max(0, Math.min(b, size)),
      (node, pos) => {
        if (!node.isTextblock) return true
        out.set(pos, node)
        return false
      },
    )
  return [...out].map(([pos, node]) => ({ node, pos }))
}

/** Changed ranges kept apart before they are taken as one span. */
const SPAN = 64

/** A stretch of the document, from the position before its first block to the one after its last. */
export interface Stretch {
  from: number
  to: number
}

/** The whole document as one stretch. */
export const wholeDoc = (doc: PMNode): Stretch[] => [{ from: 0, to: doc.content.size }]

/**
 * The stretches of text waiting for a check, carried through a change: those already waiting move
 * with the text, and the blocks the change touched join them. A check made at a pause then reads
 * these blocks alone, where it used to read the whole book after every word.
 *
 * `marks`: the blocks where a mark was set or taken off wait too. A mark moves no text, so
 * `touchedBlocks` does not see it, and a check that reads marks (a passage in another language is
 * not spell-checked) would miss it.
 */
export function carryTouched(
  waiting: readonly Stretch[],
  tr: Transaction,
  marks = false,
): readonly Stretch[] {
  if (!tr.docChanged) return waiting
  // Many steps (a book pasted, Replace all): one span is carried through them, not sixty-four.
  const held = tr.mapping.maps.length > SPAN && waiting.length > 1 ? [span(waiting)] : waiting
  const out = held.map((r) => ({ from: tr.mapping.map(r.from, -1), to: tr.mapping.map(r.to, 1) }))
  for (const { node, pos } of touchedBlocks(tr)) out.push({ from: pos, to: pos + node.nodeSize })
  if (marks)
    for (const { node, pos } of blocksIn(tr.doc, markedStretches(tr)))
      out.push({ from: pos, to: pos + node.nodeSize })
  out.sort((a, b) => a.from - b.from)
  // A block touched twice, or two that follow each other, wait as one stretch.
  const merged: Stretch[] = []
  for (const r of out) {
    const last = merged[merged.length - 1]
    if (last && r.from <= last.to) last.to = Math.max(last.to, r.to)
    else merged.push(r)
  }
  return merged.length > SPAN ? [span(merged)] : merged
}

/** Where a change set or took off marks, in the new document. */
function markedStretches(tr: Transaction): Stretch[] {
  const marked = (step: unknown) => step instanceof AddMarkStep || step instanceof RemoveMarkStep
  if (!tr.steps.some(marked)) return []
  // One pass forward, as in `touchedBlocks`: each stretch is carried through the steps after it.
  let out: Stretch[] = []
  tr.steps.forEach((step, i) => {
    const map = tr.mapping.maps[i]!
    out = out.map((r) => ({ from: map.map(r.from, -1), to: map.map(r.to, 1) }))
    if (marked(step)) {
      const { from, to } = step as AddMarkStep | RemoveMarkStep
      out.push({ from, to })
    }
    if (out.length > SPAN) out = [span(out)]
  })
  return out
}

const span = (ranges: readonly Stretch[]): Stretch => ({
  from: Math.min(...ranges.map((r) => r.from)),
  to: Math.max(...ranges.map((r) => r.to)),
})

/** The text blocks in some stretches of a document, each once, in reading order. */
export function blocksIn(
  doc: PMNode,
  stretches: readonly Stretch[],
): { node: PMNode; pos: number }[] {
  const out = new Map<number, PMNode>()
  const size = doc.content.size
  for (const { from, to } of stretches)
    doc.nodesBetween(
      Math.max(0, Math.min(from, size)),
      Math.max(0, Math.min(to, size)),
      (node, pos) => {
        if (!node.isTextblock) return true
        out.set(pos, node)
        return false
      },
    )
  return [...out].map(([pos, node]) => ({ node, pos })).sort((a, b) => a.pos - b.pos)
}

/** Whether some stretches hold the whole document. */
export const holdsAll = (doc: PMNode, stretches: readonly Stretch[]) =>
  stretches.some((r) => r.from <= 0 && r.to >= doc.content.size)

/**
 * The stretch of the document, as it now is, that some changes touched: from the first place
 * changed to the last, one position wider on each side so the blocks at its ends are in it. Null
 * when nothing changed. For a rule kept after every change (a prompt typed in becomes a
 * paragraph, a screen keeps its fields): it looks at this stretch, where it used to walk the
 * whole document at every key.
 */
export function changedSpan(
  trs: readonly Transaction[],
  doc: PMNode,
): { from: number; to: number } | null {
  let from = Infinity
  let to = -Infinity
  for (const tr of trs)
    for (const map of tr.mapping.maps) {
      if (from <= to) {
        from = map.map(from, -1)
        to = map.map(to, 1)
      }
      map.forEach((_a, _b, start, end) => {
        from = Math.min(from, start)
        to = Math.max(to, end)
      })
    }
  if (from > to) return null
  const size = doc.content.size
  return { from: Math.max(0, Math.min(from - 1, size)), to: Math.max(0, Math.min(to + 1, size)) }
}

/** Whether a change comes from an input method still composing (an accent, a conversion). */
export const composing = (tr: Transaction) => !!tr.getMeta('composition')
