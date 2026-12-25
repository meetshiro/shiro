import type { EditorState } from '@tiptap/pm/state'
import { aiKey } from './ai'
import { commentsKey } from './comments'
import { grammarKey, type GrammarIssue } from './grammar'
import { spellcheckKey } from './spellcheck'

/** A spelling or grammar issue in the text, where it is. */
export interface TextIssue {
  kind: 'spelling' | 'grammar'
  from: number
  to: number
  /** The misspelled word, or the grammar issue's message. */
  text: string
  issue?: GrammarIssue
}

/** Every spelling and grammar issue, in reading order. */
export function issuesInOrder(state: EditorState): TextIssue[] {
  const out: TextIssue[] = []
  for (const d of spellcheckKey.getState(state)?.find() ?? [])
    out.push({
      kind: 'spelling',
      from: d.from,
      to: d.to,
      text: state.doc.textBetween(d.from, d.to),
    })
  for (const d of grammarKey.getState(state)?.find() ?? []) {
    const issue = (d.spec as { issue?: GrammarIssue }).issue
    out.push({ kind: 'grammar', from: d.from, to: d.to, text: issue?.message ?? '', issue })
  }
  return out.sort((a, b) => a.from - b.from || a.to - b.to)
}

/** The next (1) or previous (-1) issue from a position, wrapping round; null when there is none. */
export function nextIssue(state: EditorState, pos: number, dir: 1 | -1): TextIssue | null {
  const all = issuesInOrder(state)
  if (!all.length) return null
  if (dir > 0) return all.find((i) => i.from > pos) ?? all[0]!
  return all.findLast((i) => i.to < pos) ?? all[all.length - 1]!
}

/** What is marked at a position: issues, comments and proposed changes, for "what's here". */
export function marksAt(state: EditorState, pos: number) {
  const at = (from: number, to: number) => from <= pos && to >= pos
  const issues = issuesInOrder(state).filter((i) => at(i.from, i.to))
  const comments: string[] = []
  for (const [id, r] of commentsKey.getState(state)?.ranges ?? [])
    if (r && at(r.from, r.to)) comments.push(id)
  const proposals: string[] = []
  for (const [id, r] of aiKey.getState(state)?.ranges ?? [])
    if (r && at(r.from, r.to)) proposals.push(id)
  return { issues, comments, proposals }
}
