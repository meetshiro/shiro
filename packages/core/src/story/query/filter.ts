import type { SceneFilter } from '../../collections'
import { isEmptyMatch } from '../../fields'
import type { Cond, Query } from './types'

/**
 * Smart collections' filters read as queries (docs/analysis section 9.2), so every saved
 * collection keeps working where queries are read: names stay as written and match entries and
 * their aliases when the query runs.
 */
export function filterToQuery(f: SceneFilter): Query {
  const all: Cond[] = []
  if (f.text?.trim()) all.push({ path: 'text', op: 'contains', value: f.text.trim() })
  if (f.status?.length) all.push({ path: 'status', op: 'in', value: f.status })
  if (f.label?.length) all.push({ path: 'label', op: 'in', value: f.label })
  if (f.pov?.length) all.push({ path: 'pov', op: 'in', value: f.pov })
  for (const name of f.with ?? [])
    all.push({
      any: [
        { path: 'cast', op: 'has', value: name },
        { path: 'mentioned', op: 'has', value: name },
      ],
    })
  if (f.where?.length) all.push({ path: 'location', op: 'in', value: f.where })
  if (f.beat?.length) all.push({ path: 'beat', op: 'in', value: f.beat })
  if (f.keyword?.length) all.push({ path: 'keywords', op: 'has any', value: f.keyword })
  for (const [key, m] of Object.entries(f.fields ?? {})) {
    if (isEmptyMatch(m)) continue
    if (m.any?.length) all.push({ path: key, op: 'in', value: m.any })
    if (m.text?.trim()) all.push({ path: key, op: 'contains', value: m.text.trim() })
    if (m.min !== undefined && m.min !== '') all.push({ path: key, op: '>=', value: m.min })
    if (m.max !== undefined && m.max !== '') all.push({ path: key, op: '<=', value: m.max })
  }
  return {
    v: 1,
    source: 'scenes',
    ...(all.length ? { where: all.length === 1 ? all[0]! : { all } } : {}),
  }
}
