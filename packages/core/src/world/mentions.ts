/**
 * Mention detection, local and without AI: names and aliases of World entries are matched in the
 * text as whole words. Matching only says who is named; who is actually in a scene comes from the
 * scene's front matter (cast, POV).
 */
import { findPattern, replaceIn, visibleText } from '../search'

export interface Nameable {
  id: string
  name: string
  aliases: string[]
}

export interface MentionMatcher {
  regex: RegExp | null
  /** Each name or alias to its entry id, by `nameKey`: one key however the name is written. */
  names: Map<string, string>
}

export interface Mention {
  id: string
  from: number
  to: number
  text: string
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * A name as it is looked up, however it is written in the text: the editor types a curly
 * apostrophe where a name was given with a straight one ("L'Aube", "O'Brien"), and a text from
 * a Mac can hold its accents apart from their letters.
 */
const nameKey = (s: string) => s.normalize('NFC').replace(/[‘’]/g, "'")
/** The pattern that finds a name written either way. */
const namePattern = (name: string) =>
  [...new Set([name.normalize('NFC'), name.normalize('NFD')])]
    .map((form) => escape(form).replace(/['‘’]/g, "['‘’]"))
    .join('|')

/** Builds one regex for every name and alias, longest first so "Joss Tamberlane" beats "Joss". */
export function mentionMatcher(entries: Nameable[]): MentionMatcher {
  const names = new Map<string, string>()
  for (const e of entries)
    for (const n of [e.name, ...e.aliases]) {
      const t = nameKey(n.trim())
      if (t.length >= 2 && !names.has(t)) names.set(t, e.id)
    }
  if (!names.size) return { regex: null, names }
  const alts = [...names.keys()].sort((a, b) => b.length - a.length).map(namePattern)
  // Whole words only: no letter or digit right before or after ("Mara’s" still matches "Mara"),
  // and no accent after, written apart from its letter ("Rene" is not in "René").
  return {
    regex: new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join('|')})(?![\\p{L}\\p{N}\\p{M}])`, 'gu'),
    names,
  }
}

export function findMentions(text: string, m: MentionMatcher): Mention[] {
  if (!m.regex) return []
  const out: Mention[] = []
  for (const hit of text.matchAll(m.regex)) {
    const id = m.names.get(nameKey(hit[0]))
    if (id) out.push({ id, from: hit.index, to: hit.index + hit[0].length, text: hit[0] })
  }
  return out
}

/** For each entry, the documents that name it, in the order given. */
export function appearances(
  docs: { id: string; body: string }[],
  m: MentionMatcher,
): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const d of docs) {
    const seen = new Set(findMentions(d.body, m).map((x) => x.id))
    for (const id of seen) {
      const list = out.get(id)
      if (list) list.push(d.id)
      else out.set(id, [d.id])
    }
  }
  return out
}

/**
 * Replaces a name with a new one in a text: whole words and wikilinks (`[[Old]]`, `[[Old|she]]`).
 * Returns the new text and how many places changed.
 *
 * The words are looked for in the text as it reads (`visibleText`), not in its Markdown: the
 * address of a link, the path of a picture and code are not the story's words. Read in the
 * Markdown, renaming Paris also renamed `assets/Paris.png` and broke the picture.
 */
export function renameInText(
  body: string,
  from: string,
  to: string,
): { body: string; count: number } {
  let count = 0
  const link = new RegExp(`\\[\\[${escape(from)}(\\|[^\\]]*)?\\]\\]`, 'g')
  const out = body.replace(link, (_m, alias: string | undefined) => {
    count++
    return `[[${to}${alias ?? ''}]]`
  })
  const words = { query: from, wholeWord: true, caseSensitive: true }
  const re = findPattern(words)
  count += re ? (visibleText(out).text.match(re)?.length ?? 0) : 0
  return { body: from === to ? out : replaceIn(out, words, to), count }
}
