import { sceneInfo, type BinderNode } from '@shiro/core'

/** A status reads as a step on the way: the first one not begun, the last one done. */
export function statusTone(i: number, total: number): string {
  if (i < 0) return 'var(--line)'
  if (i > 0 && i === total - 1) return 'var(--label-moss)'
  return i > 0 ? 'var(--label-ochre)' : 'var(--ink-faint)'
}

export interface StatusStep {
  /** The status, or '' for the scenes that have none. */
  key: string
  count: number
  /** Its colour as a step on the way (statusTone). */
  tone: string
}

/**
 * Scenes by status, in the book's order of statuses, those with none last: what a part's panel
 * and a Board column's heading draw as one line. A status no longer in the book's list still
 * counts, after the listed ones.
 */
export function statusSteps(scenes: Pick<BinderNode, 'meta'>[], list: string[]): StatusStep[] {
  const counts = new Map<string, number>()
  let none = 0
  for (const s of scenes) {
    const st = sceneInfo(s).status
    if (st) counts.set(st, (counts.get(st) ?? 0) + 1)
    else none++
  }
  const names = [...list, ...[...counts.keys()].filter((k) => !list.includes(k))]
  const steps = names
    .filter((k) => counts.has(k))
    .map((k) => ({
      key: k,
      count: counts.get(k)!,
      tone: statusTone(list.indexOf(k), list.length),
    }))
  if (none) steps.push({ key: '', count: none, tone: statusTone(-1, 0) })
  return steps
}

/**
 * The status more than half of the scenes have ('' when most have none), or null when no status
 * leads: said once for the chapter, so its cards only say theirs when it differs.
 */
export function leadingStatus(steps: StatusStep[]): string | null {
  const total = steps.reduce((sum, s) => sum + s.count, 0)
  return steps.find((s) => s.count * 2 > total)?.key ?? null
}
