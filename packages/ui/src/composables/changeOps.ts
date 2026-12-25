import type { Op } from '@shiro/ai'
import { diffText, plainLines } from '@shiro/core'
import { useI18n } from 'vue-i18n'

// How a change Shiro or an agent proposes reads, wherever it is shown: the chat's change card and
// the proposal comments in Comments.

/** Bare text for display: markdown emphasis and link brackets removed. */
export const plain = (s: string) => s.replace(/\[\[|\]\]/g, '').replace(/(\*\*|\*|_)(.+?)\1/g, '$2')

/**
 * A rewrite as one passage, word by word: what stayed, what went, what came (tracked changes).
 * Text added after the old words (a continuation) is just the new words.
 */
export function tracked(
  op: Extract<Op, { kind: 'text' }>,
): { kind: 'same' | 'del' | 'add'; text: string }[] {
  const before = plain(op.old)
  const after = plain(op.new)
  if (!before.trim()) return [{ kind: 'add', text: after }]
  if (after.startsWith(before)) return [{ kind: 'add', text: after.slice(before.length) }]
  const out: { kind: 'same' | 'del' | 'add'; text: string }[] = []
  for (const b of diffText(before, after).blocks)
    if (b.kind === 'same') out.push({ kind: 'same', text: b.text })
    else
      for (const p of b.parts)
        if (p.kind === 'same') out.push({ kind: 'same', text: p.text })
        else {
          if (p.hunk.del) out.push({ kind: 'del', text: p.hunk.del })
          if (p.hunk.add) out.push({ kind: 'add', text: p.hunk.add })
        }
  return out
}
/** Without the breaks and spaces at its ends (words added after a paragraph start with one). */
export const unpad = (s: string) => s.trim()
export function trackedShown(op: Extract<Op, { kind: 'text' }>) {
  const list = tracked(op).map((p) => ({ ...p }))
  if (list.length) list[0]!.text = list[0]!.text.trimStart()
  if (list.length) list[list.length - 1]!.text = list.at(-1)!.text.trimEnd()
  return list.filter((p) => p.text)
}

/** One line naming what an op changes, and a short detail under it. */
export function useOpText() {
  const { t } = useI18n()
  function opLabel(op: Op): string {
    switch (op.kind) {
      case 'text':
      case 'insert':
        return op.title
      case 'meta':
        return `${t('shiro.changes.fields')} · ${op.title}`
      case 'rename':
        return t('shiro.changes.renamed', { name: op.after })
      case 'create-scene':
        return `${t('shiro.changes.created')} · ${op.title}`
      case 'create-chapter':
        return `${t('shiro.changes.createdChapter')} · ${op.title}`
      case 'entry':
        return t('shiro.changes.entry', { name: op.name })
      case 'memory':
        return t('shiro.changes.memory')
      case 'comment':
        return op.action === 'add' || op.action === 'reply'
          ? t('shiro.changes.comment', { title: op.title })
          : t(`shiro.changes.comments.${op.action}`, { title: op.title })
      case 'alternative':
        return t(`alternatives.review.${op.action}`, { name: op.name, title: op.title })
      case 'action':
        return op.summary
    }
  }
  function opDetail(op: Op): string {
    if (op.kind === 'meta')
      return Object.entries(op.after)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
        .join(' · ')
    if (op.kind === 'entry') return op.after.body.slice(0, 200)
    if (op.kind === 'memory') return op.after.slice(-200)
    if (op.kind === 'comment') return op.text.slice(0, 200)
    if (op.kind === 'action')
      return Object.entries(op.input)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
        .join(' · ')
        .slice(0, 200)
    if (op.kind === 'create-scene' && typeof op.meta?.synopsis === 'string')
      return plainLines(op.meta.synopsis).slice(0, 200)
    if (op.kind === 'create-chapter') return plainLines(op.summary ?? '').slice(0, 200)
    if (op.kind === 'alternative') {
      if (op.action === 'update')
        return Object.entries(op.after ?? {})
          .map(([k, v]) => `${k}: ${v}`)
          .join(' · ')
      if (op.action === 'create')
        return [
          op.note,
          op.pov ? t('alternatives.pov', { pov: plain(op.pov) }) : '',
          op.text?.slice(0, 200),
        ]
          .filter(Boolean)
          .join(' · ')
    }
    return ''
  }
  return { opLabel, opDetail }
}

/** The scene an op changes, if it changes one already in the book. */
export const opScene = (op: Op): string | null =>
  'scene' in op && op.kind !== 'create-scene' ? op.scene : null

/** What an op changes, among what comments are kept on: a scene, or a Carnet's page (an entry). */
export const opDoc = (op: Op): string | null => (op.kind === 'entry' ? op.entry : opScene(op))

/**
 * How many changes of a proposal still wait in these scenes (all of the book when left out): what
 * Comments shows of it and counts.
 */
export function waitingIn(cs: { ops: Op[]; opState: string[] }, docs?: string[] | null): number {
  let n = 0
  cs.ops.forEach((op, i) => {
    if (cs.opState[i] === 'waiting' && (!docs || docs.includes(opDoc(op) ?? ''))) n++
  })
  return n
}
