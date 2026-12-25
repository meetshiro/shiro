import { fieldDefOf, unsyncedOf, type BinderNode, type ProjectFile } from '@shiro/core'
import { visibleEntries, type Book } from '../agent/book'
import { mirror } from './apply'

/**
 * Keeping a field in sync in every scene, or in none (docs/analysis 6.4). The scene drawer's dot
 * hands one scene's field back to the writer; this does it for the whole book, and keeps the
 * choice in `project.json` (`details.unsynced`) so that later readings only offer their value.
 */

/** Shiro's own analyzers, by the front matter keys they fill. */
export const SHIRO_FILLS: Readonly<Record<string, readonly string[]>> = {
  synopsis: ['synopsis'],
  'scene-info': ['pov', 'cast', 'mentioned', 'location', 'story_time'],
}

/** The analyzer that fills a field, if one does: the field's own `filledBy`, else Shiro's. */
export function analyzerFor(p: Pick<ProjectFile, 'fields'>, key: string): string | null {
  const own = (p.fields ?? []).find((d) => d.key === key)?.filledBy
  if (own) return own
  return Object.keys(SHIRO_FILLS).find((id) => SHIRO_FILLS[id]!.includes(key)) ?? null
}

/** Shiro keeps this field in sync in the book: not turned off for every scene. */
export const syncedInBook = (p: Pick<ProjectFile, 'details'>, key: string) =>
  !unsyncedOf(p).has(key)

const dotsOf = (n: Pick<BinderNode, 'meta'>) =>
  Array.isArray(n.meta.ai_filled) ? (n.meta.ai_filled as string[]) : []

/**
 * Turns a field's sync off or on in every scene; returns how many scenes changed.
 * Off: every value stays, as the writer's, and later readings are only offered.
 * On: each scene where the field is empty takes Shiro's latest reading of it, without reading
 * again; a value the writer set stays theirs.
 */
export async function setSyncedInBook(b: Book, key: string, on: boolean): Promise<number> {
  const v = b.vault
  const off = unsyncedOf(v.project)
  if (on) off.delete(key)
  else off.add(key)
  const details = { ...(v.project.details ?? { groups: [] }) }
  if (off.size) details.unsynced = [...off]
  else delete details.unsynced
  await v.saveProject({ details })

  let changed = 0
  if (!on) {
    for (const n of v.scenes()) {
      const dots = dotsOf(n)
      if (!dots.includes(key)) continue
      const left = dots.filter((k) => k !== key)
      await v.updateMeta(n.id, { ai_filled: left.length ? left : undefined })
      changed++
    }
    return changed
  }
  const by = analyzerFor(v.project, key)
  const def = fieldDefOf(v.project, key)
  if (!by || !def) return 0
  const entries = visibleEntries(b)
  for (const n of v.scenes()) {
    const now = n.meta[key]
    const empty =
      now === undefined || now === null || now === '' || (Array.isArray(now) && !now.length)
    if (!empty) continue
    const file = await v.readings.read(n.id)
    const mm = mirror(n, file, by, [{ def, write: 'fill' }], entries)
    if (!Object.keys(mm.meta).length) continue
    await v.asOrigin('shiro', () => v.updateMeta(n.id, mm.meta))
    changed++
  }
  return changed
}
