import { isRun, linkTarget, withId, type Reading } from '@shiro/core'
import { textHash } from '../agent/analysis'
import { isHidden, visibleEntries, type Book } from '../agent/book'
import { entryNamed } from './apply'
import { hashOf, scopeText } from './stale'

/**
 * Moving from today (docs/analysis section 25): on first open, a scene whose `ai_hash` matches
 * its text gets run records for `synopsis` and `scene-info` under Shiro's current definitions, so
 * nothing is read again. Each value Shiro filled before (`ai_filled`) is imported once as a found
 * reading marked "no source", so it can be kept or rejected like the rest.
 */

export interface SeedAnalyzer {
  id: string
  /** The keys it writes, for the values to import. */
  keys: string[]
  def: string
  inputs: (scene: string) => string
}

const ENTRY_KEYS = new Set(['pov', 'cast', 'mentioned', 'location'])

export async function seedFromAiHash(
  b: Book,
  analyzers: SeedAnalyzer[],
  now = new Date().toISOString(),
): Promise<{ scenes: number; imported: number }> {
  let scenes = 0
  let imported = 0
  const entries = visibleEntries(b)
  for (const n of b.vault.scenes()) {
    const hash = n.meta.ai_hash
    if (typeof hash !== 'string' || isHidden(b, n.id)) continue
    if (hash !== textHash(b.vault.bodyOf(n.id))) continue
    const text = scopeText(b, n.id)
    const filled = Array.isArray(n.meta.ai_filled) ? (n.meta.ai_filled as string[]) : []
    let changed = false
    await b.vault.ledger.update(n.id, (f) => {
      changed = false
      const items = [...f.readings]
      for (const a of analyzers) {
        if (items.some((x) => isRun(x) && x.by === a.id)) continue
        changed = true
        for (const key of a.keys) {
          if (!filled.includes(key)) continue
          const raw = n.meta[key]
          const values = Array.isArray(raw) ? raw : raw === undefined || raw === null ? [] : [raw]
          for (const v of values) {
            const base = {
              by: a.id,
              subject: 'scene',
              key,
              state: 'found' as const,
              source: 'none' as const,
              when: now,
            }
            let r: Omit<Reading, 'id'>
            if (ENTRY_KEYS.has(key)) {
              const name = linkTarget(v) ?? ''
              if (!name) continue
              const e = entryNamed(entries, name)
              r = e ? { ...base, value: `entry:${e.id}` } : { ...base, raw: name }
            } else r = { ...base, value: typeof v === 'string' ? v : String(v) }
            const full = withId(r)
            if (!items.some((x) => !isRun(x) && x.id === full.id)) {
              items.push(full)
              imported++
            }
          }
        }
        items.push({
          key: '_run',
          by: a.id,
          text: hashOf(text),
          def: a.def,
          inputs: a.inputs(n.id),
          when: now,
          ok: true,
        })
      }
      return changed ? { ...f, readings: items } : null
    })
    if (changed) scenes++
  }
  return { scenes, imported }
}
