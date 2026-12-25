import type { Action } from '../actions/format'

/**
 * Which copy of an analyzer runs (docs/analysis section 11.11). Analyzers, like every action, are
 * found in this order, and the first with an `id` wins:
 *
 * 1. the project, `.shiro/actions/`;
 * 2. the series, then the universe, `<group>/.shiro/actions/`;
 * 3. the writer's library (by hand only);
 * 4. plugins that are on (in the background only when installed in the project);
 * 5. Shiro's own, `packages/ai/actions/`.
 *
 * A copy replaces the one it was made from instead of sitting beside it. Background reading uses
 * only what the project holds (10.5), so every device reading the book uses the same definitions:
 * the library and plugins installed on one device only are skipped there.
 */

export type DefinitionOrigin = 'project' | 'series' | 'universe' | 'library' | 'plugin' | 'shiro'

export interface Source {
  origin: DefinitionOrigin
  actions: Action[]
  /** A plugin installed in the project (`.shiro/plugins/`), not only on this device. */
  inProject?: boolean
}

export interface Resolved {
  action: Action
  origin: DefinitionOrigin
  /** May run by itself: it comes from what the project holds. */
  background: boolean
  /** The definition this one hides, when it hides one. */
  replaces?: { origin: DefinitionOrigin; action: Action }
  /** Shiro's own definition of the same id, when there is one. */
  shiro?: Action
  /** A copy of Shiro's (`extends`): "Edited", with Reset. */
  edited: boolean
  /** Reuses one of Shiro's ids without `extends`: Settings says it replaces Shiro's. */
  replacesShiro: boolean
  /** Shiro's own version is newer than the one the copy was made from. */
  shiroNewer: boolean
}

const ORDER: DefinitionOrigin[] = ['project', 'series', 'universe', 'library', 'plugin', 'shiro']

const eligible = (s: Source) =>
  s.origin === 'project' ||
  s.origin === 'series' ||
  s.origin === 'universe' ||
  s.origin === 'shiro' ||
  (s.origin === 'plugin' && !!s.inProject)

/**
 * One definition per id. `background` keeps only what the project holds, so a copy in the
 * writer's library does not hide Shiro's own from background reading.
 */
export function resolveActions(
  sources: Source[],
  opts: { background?: boolean } = {},
): Map<string, Resolved> {
  const sorted = [...sources].sort((a, b) => ORDER.indexOf(a.origin) - ORDER.indexOf(b.origin))
  const shiro = new Map<string, Action>()
  for (const s of sorted)
    if (s.origin === 'shiro') for (const a of s.actions) if (!shiro.has(a.id)) shiro.set(a.id, a)
  const out = new Map<string, Resolved>()
  for (const s of sorted) {
    if (opts.background && !eligible(s)) continue
    for (const a of s.actions) {
      const was = out.get(a.id)
      if (was) {
        if (!was.replaces) was.replaces = { origin: s.origin, action: a }
        continue
      }
      const own = shiro.get(a.id)
      const isShiro = s.origin === 'shiro'
      out.set(a.id, {
        action: a,
        origin: s.origin,
        background: eligible(s),
        ...(own && !isShiro ? { shiro: own } : {}),
        edited: !isShiro && !!a.extends,
        replacesShiro: !isShiro && !!own && !a.extends,
        shiroNewer: !isShiro && !!a.extends && !!own && (own.version ?? 1) > a.extends.version,
      })
    }
  }
  return out
}

/** The analyzers among them: actions of kind `analyze` with a `run` block. */
export function analyzersOf(map: Map<string, Resolved>): Resolved[] {
  return [...map.values()].filter((r) => r.action.kind === 'analyze' && !!r.action.run)
}

export interface AnalyzerProblem {
  id: string
  message: string
}

/**
 * What can only be checked across analyzers: `after` and `merge` must name analyzers that
 * exist, and `after` must not go round in a circle (10.3). An analyzer with a problem does not
 * run by itself.
 */
export function checkAnalyzers(list: Resolved[]): AnalyzerProblem[] {
  const byId = new Map(list.map((r) => [r.action.id, r.action]))
  const problems: AnalyzerProblem[] = []
  for (const { action: a } of list) {
    for (const x of a.run?.after ?? [])
      if (!byId.has(x)) problems.push({ id: a.id, message: `"run.after" names no analyzer: ${x}` })
    if (a.merge && !byId.has(a.merge))
      problems.push({ id: a.id, message: `"merge" names no analyzer: ${a.merge}` })
  }
  // A circle in `after`: every analyzer on it is refused.
  const state = new Map<string, 'open' | 'done'>()
  const circle = new Set<string>()
  const visit = (id: string, path: string[]) => {
    if (state.get(id) === 'done') return
    if (state.get(id) === 'open') {
      for (const x of path.slice(path.indexOf(id))) circle.add(x)
      return
    }
    state.set(id, 'open')
    for (const x of byId.get(id)?.run?.after ?? []) if (byId.has(x)) visit(x, [...path, x])
    state.set(id, 'done')
  }
  for (const id of byId.keys()) visit(id, [id])
  for (const id of circle) problems.push({ id, message: '"run.after" goes round in a circle' })
  return problems
}

/**
 * The order analyzers of one scope run in: each after those its `after` names. Analyzers on a
 * circle are left out (they were refused).
 */
export function runOrder(list: Action[]): Action[] {
  const byId = new Map(list.map((a) => [a.id, a]))
  const out: Action[] = []
  const seen = new Set<string>()
  const stack = new Set<string>()
  const visit = (a: Action): boolean => {
    if (seen.has(a.id)) return true
    if (stack.has(a.id)) return false
    stack.add(a.id)
    for (const x of a.run?.after ?? []) {
      const b = byId.get(x)
      if (b && !visit(b)) return false
    }
    stack.delete(a.id)
    seen.add(a.id)
    out.push(a)
    return true
  }
  for (const a of list) visit(a)
  return out
}
