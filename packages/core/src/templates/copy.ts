import { LANGUAGES, type Language } from '../language'
import type { ItemTemplate } from './parse'

// Copies of a template with an id and a name of their own: Settings › Book › Templates' Duplicate,
// and the new version What's new adds beside a template the writer edited.

/** `base`, else `base-2`, `base-3`… : the first not in `taken`. */
export function freeId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
}

/** A YAML scalar for a name, single quoted as Shiro writes them. */
const quoted = (s: string) => `'${s.replace(/'/g, "''")}'`

/**
 * A template file with its `name` in the front matter set to `name`; the rest as written. A file
 * whose front matter has no name gets one after its first line.
 */
export function renamedSource(text: string, name: string): string {
  const m = /^(---\r?\n)([\s\S]*?)(\r?\n---)/.exec(text)
  if (!m) return `---\nname: ${quoted(name)}\n---\n${text}`
  const head = m[2]!
  const line = `name: ${quoted(name)}`
  const next = /^name:.*$/m.test(head) ? head.replace(/^name:.*$/m, line) : `${head}\n${line}`
  return `${m[1]}${next}${m[3]}${text.slice(m[0].length)}`
}

/**
 * Duplicate: a copy of a template with a new id (`<id>-copy`, then `-copy-2`…, none in `taken`)
 * and a new name in each language it has (`copyName` gives "Meet cute (copy)" for English and
 * "La rencontre (copie)" for French), both languages kept. What's new makes its copies the same
 * way, with `new` for `copy` (docs/templates/README.md, “What's new”).
 */
export function duplicateOf<T extends ItemTemplate>(
  t: T,
  taken: ReadonlySet<string>,
  copyName: (name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => string,
  suffix = 'copy',
): T {
  const id = freeId(`${t.id}-${suffix}`, taken)
  const sources: Partial<Record<Language, string>> = {}
  const given: Partial<Record<Language, string>> = Object.keys(t.sources).length
    ? t.sources
    : { [t.language]: t.source }
  for (const lang of LANGUAGES) {
    const text = given[lang]
    if (text === undefined) continue
    const own = lang === t.language ? t.name : (/^name:\s*(.*)$/m.exec(text)?.[1] ?? t.name)
    sources[lang] = renamedSource(text, copyName(unquote(own), lang))
  }
  const name = copyName(t.name, t.language)
  return { ...t, id, name, source: sources[t.language] ?? t.source, sources }
}

const unquote = (s: string) => {
  const x = s.trim()
  if (/^'.*'$/.test(x)) return x.slice(1, -1).replace(/''/g, "'")
  if (/^".*"$/.test(x)) return x.slice(1, -1).replace(/\\"/g, '"')
  return x
}
