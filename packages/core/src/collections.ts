import { structureBeatsOf } from './structures'
import {
  isEmptyMatch,
  matchesFields,
  sceneKeywords,
  type SceneFieldDef,
  type FieldMatch,
} from './fields'
import { sceneInfo } from './meta'
import { scenePass, type SceneStep } from './passes'
import { fold } from './search'
import type { BinderNode } from './vault/vault'

/** Which scenes to show. Every field that is set must match; lists match any of their values. */
export interface SceneFilter {
  text?: string
  status?: string[]
  label?: string[]
  pov?: string[]
  /** Scenes with all of these characters in the cast. */
  with?: string[]
  /** Scenes at any of these places. */
  where?: string[]
  /** Scenes that carry any of these beats of the book's structure. */
  beat?: string[]
  /** Scenes with any of these keywords. */
  keyword?: string[]
  /** Custom fields by key: every one set must match (docs/fields). */
  fields?: Record<string, FieldMatch>
  /** Scenes a revision pass covers that are at any of these steps in it (front matter `passes:`). */
  step?: { pass: string; steps: SceneStep[] }
}

/** Which scenes a revision pass covers, for the `step` filter: `passCoverage` in passes.ts. */
export type PassCoverage = (pass: string, scene: string) => boolean

/** A manual list of documents, or a saved search ("smart" collection). */
export type Collection =
  | { id: string; name: string; kind: 'manual'; ids: string[] }
  | { id: string; name: string; kind: 'smart'; filter: SceneFilter }

export function isEmptyFilter(f: SceneFilter): boolean {
  return (
    !f.text?.trim() &&
    !f.status?.length &&
    !f.label?.length &&
    !f.pov?.length &&
    !f.with?.length &&
    !f.where?.length &&
    !f.beat?.length &&
    !f.keyword?.length &&
    !f.step?.steps.length &&
    Object.values(f.fields ?? {}).every(isEmptyMatch)
  )
}

/**
 * Whether a scene passes a filter. `fields` are the project's custom fields, which a field filter
 * needs to read values by type; without them field filters are not applied.
 */
export function matchesFilter(
  n: BinderNode,
  f: SceneFilter,
  body = '',
  fields: SceneFieldDef[] = [],
  covers?: PassCoverage,
): boolean {
  const info = sceneInfo(n)
  const any = (want: string[] | undefined, have: string | null) =>
    !want?.length || (!!have && want.includes(have))
  if (!any(f.status, info.status) || !any(f.label, info.label) || !any(f.pov, info.pov))
    return false
  if (!any(f.where, info.location)) return false
  if (f.beat?.length && !structureBeatsOf(n).some((b) => f.beat!.includes(b))) return false
  if (f.keyword?.length && !sceneKeywords(n).some((k) => f.keyword!.includes(k))) return false
  if (f.fields && !matchesFields(n, f.fields, fields)) return false
  if (f.step?.steps.length) {
    // A scene outside the pass is at no step of it.
    if (!covers?.(f.step.pass, n.id)) return false
    if (!f.step.steps.includes(scenePass(n, f.step.pass).step)) return false
  }
  if (f.with?.length && !f.with.every((c) => info.cast.includes(c) || info.mentioned.includes(c)))
    return false
  if (f.text?.trim()) {
    const q = fold(f.text.trim())
    if (!fold(`${n.title}\n${info.synopsis}\n${body}`).includes(q)) return false
  }
  return true
}

export function inCollection(
  n: BinderNode,
  c: Collection,
  body = '',
  fields: SceneFieldDef[] = [],
  covers?: PassCoverage,
): boolean {
  return c.kind === 'manual'
    ? c.ids.includes(n.id)
    : matchesFilter(n, c.filter, body, fields, covers)
}
