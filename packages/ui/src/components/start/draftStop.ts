import { explainError } from '@shiro/ai'
import { countWords, stripPrompts, unwritten } from '@shiro/core'
import { computed } from 'vue'
import { useAiStore } from '../../stores/ai'
import { useNextScenesStore } from '../../stores/nextScenes'
import { useWorkspaceStore } from '../../stores/workspace'

export type DraftStopKind = 'taste' | 'paused' | 'credits' | 'stalled' | 'failed'

/**
 * Why the whole first draft stands still (2026-12-04, pick 5D), or null while it runs or
 * once every scene is written: the taste check after chapter 1, a pause, Shiro Cloud's credits, a
 * model that stopped answering, any other stop. The card in the book and the sheet's foot say it
 * from the same answer.
 */
export function useDraftStop() {
  const ai = useAiStore()
  const next = useNextScenesStore()
  const workspace = useWorkspaceStore()
  const job = computed(() => next.book.job)
  /** The scenes the job has not started, in order: they leave the page while it stands still. */
  const unstarted = computed(() => {
    void workspace.version
    const j = job.value
    return j ? j.scenes.filter((id) => !next.drafts[id]) : []
  })
  /**
   * Where the draft stopped: the first scene not started after the last one written, in the
   * book's order. A scene that failed earlier has no draft either, and was taken for it: the page
   * ended before every scene written after it, and the card named the failed one.
   */
  const stopAt = computed(() => {
    void workspace.version
    const order = workspace.vault?.scenes().map((s) => s.id) ?? []
    const left = new Set(unstarted.value)
    let last = -1
    order.forEach((id, i) => {
      if (next.drafts[id]) last = i
    })
    return order.slice(last + 1).find((id) => left.has(id)) ?? unstarted.value[0] ?? null
  })
  /** The scenes the job has still to write, the one it stopped in the middle of with them. */
  const waiting = computed(() => {
    void workspace.version
    const j = job.value
    return j
      ? j.scenes.filter((id) => !next.drafts[id] || next.drafts[id]!.nextBeat !== undefined)
      : []
  })
  const kind = computed<DraftStopKind | null>(() => {
    const s = job.value?.state
    if (!s || s === 'running' || s === 'done' || !waiting.value.length) return null
    if (next.ledger.taste === 'asked' && s === 'paused') return 'taste'
    // Shiro Cloud said no in the middle of the draft: it waits, and goes on once there are credits.
    if (s === 'paused' && next.short) return 'credits'
    if (s === 'paused') return 'paused'
    // Shiro Cloud said no: the credit card at the window's top right has the way on.
    if (ai.waiting || ai.stop || ai.folded) return 'credits'
    if (next.stalled) return 'stalled'
    return 'failed'
  })
  return { kind, waiting, unstarted, stopAt }
}

/**
 * Why a scene of the draft could not be written, in the words Shiro says it with everywhere; empty
 * for a cause the sheet's foot says with its own way on (no model, the keychain locked).
 */
export function whyFailed(t: (key: string) => string, r: string): string {
  if (r === 'empty' || r === 'notApplied') return t(`start.why.${r}`)
  if (r === 'off') return t('shiro.off')
  if (['noModel', 'locked', 'unconfirmed', 'needsVision'].includes(r)) return ''
  return t(`shiro.errors.${explainError(r).kind}`)
}

/**
 * The words the book holds now, as the draft's foot, Shiro's last line and the review all count
 * them: each scene's text, edits made at a stop included, or a draft waiting there as ghost text.
 * The foot counted the drafts as Shiro wrote them, the review every scene: they disagreed.
 */
export function bookWords(): number {
  const v = useWorkspaceStore().vault
  const drafts = useNextScenesStore().drafts
  return v ? v.scenes().reduce((w, s) => w + sceneWords(v, drafts, s.id), 0) : 0
}
export function sceneWords(
  v: { bodyOf(id: string): string },
  drafts: Record<string, { text: string; inBook?: boolean }>,
  id: string,
): number {
  const d = drafts[id]
  if (d && !d.inBook) return countWords(d.text)
  const body = v.bodyOf(id)
  return unwritten(body) ? 0 : countWords(stripPrompts(body))
}
