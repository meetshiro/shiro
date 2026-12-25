import type { Locale } from '../i18n/locale'
import { VERSION_NAME_KEYS, VERSION_NAMES } from '../i18n/versionNames'

// Shiro names the versions it keeps when it keeps them, and the name is stored as text in the
// language of the moment ("Première modification du jour" kept while the app was in French). A name
// that is one of those, in any language, is shown in today's language instead.

/** What a file name can't hold is a space in a stored name (vault.ts snapshotFile). */
const stored = (s: string) => s.replace(/[\\/:*?"<>|]/g, ' ').trim()

interface Pattern {
  key: string
  re: RegExp
  params: string[]
}
let patterns: Pattern[] | null = null
function all(): Pattern[] {
  if (patterns) return patterns
  patterns = []
  for (const key of VERSION_NAME_KEYS)
    for (const locale of Object.keys(VERSION_NAMES) as Locale[]) {
      const text = VERSION_NAMES[locale][key]
      if (!text) continue
      const params: string[] = []
      const source = stored(text)
        .split(/(\{\w+\})/)
        .map((bit) => {
          const p = /^\{(\w+)\}$/.exec(bit)
          if (!p) return bit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          params.push(p[1]!)
          return '(.+)'
        })
        .join('')
      patterns.push({ key, re: new RegExp(`^${source}$`), params })
    }
  return patterns
}

/**
 * Whether a version's name is one Shiro gives ("Before renaming Rousse", "First change of the
 * day"), in any language: the writer did not name that version, whoever it is kept for.
 */
export function namedByShiro(name: string): boolean {
  const s = stored(name)
  return all().some((p) => p.re.test(s))
}

/** A version's name as shown: Shiro's own names in the interface's language, the writer's as kept. */
export function snapshotLabel(
  name: string,
  t: (key: string, params?: Record<string, string>) => string,
): string {
  const s = stored(name)
  for (const p of all()) {
    const m = p.re.exec(s)
    if (!m) continue
    return t(p.key, Object.fromEntries(p.params.map((k, i) => [k, m[i + 1]!])))
  }
  return name
}
