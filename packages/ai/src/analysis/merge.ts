import type { Action } from '../actions/format'

/**
 * Merged calls (docs/analysis section 11.7): analyzers that run on the same trigger and scope with
 * the same model preference may share one model call. `merge: <id>` names the analyzer whose call
 * they join. If only one of them is stale, it runs alone.
 */

const prefOf = (a: Action) => `${a.model.prefer ?? ''}|${(a.model.needs ?? []).join(',')}`
const triggerOf = (a: Action) => `${a.run?.on ?? ''}|${a.run?.scope ?? ''}`

/** The analyzer whose call `a` joins: its `merge` target, followed to the end of the chain. */
export function callOf(a: Action, byId: Map<string, Action>): string {
  let cur = a
  const seen = new Set<string>([a.id])
  while (cur.merge) {
    const next = byId.get(cur.merge)
    if (!next || seen.has(next.id)) break
    if (triggerOf(next) !== triggerOf(a) || prefOf(next) !== prefOf(a)) break
    seen.add(next.id)
    cur = next
  }
  return cur.id
}

/**
 * The stale analyzers of one scope, grouped into calls. Analyzers with a handler run alone, and
 * an analyzer that waits for another (`after`) never shares its call.
 */
export function groupCalls(stale: Action[], all: Action[] = stale): Action[][] {
  const byId = new Map(all.map((a) => [a.id, a]))
  const groups = new Map<string, Action[]>()
  for (const a of stale) {
    const alone = a.steps.some((s) => s.handler) || (a.run?.after.length ?? 0) > 0
    const key = alone ? `alone:${a.id}` : callOf(a, byId)
    const g = groups.get(key) ?? []
    g.push(a)
    groups.set(key, g)
  }
  return [...groups.values()]
}
