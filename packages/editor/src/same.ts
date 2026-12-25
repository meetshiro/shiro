/**
 * Whether two plain values hold the same: strings, numbers and booleans by value, arrays and
 * plain objects part by part. For settings told to a plugin again as they were (a list worked
 * out anew is a new array with the same items): told as a change, the plugin dispatched into
 * the editor and drew its marks again for nothing.
 */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false
    return true
  }
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  for (const k of ka)
    if (!(k in b) || !same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
      return false
  return true
}
