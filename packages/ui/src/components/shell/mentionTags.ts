/**
 * `@` mentions in the chat's message box: a scene or World entry picked from the menu stays in the
 * text as `@Name`, where it is drawn as a tag. These split a text into plain runs and tags.
 */

export interface Run {
  text: string
  tag: boolean
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Splits `text` at each `@Name` whose name is one of `labels`, longest name first. */
export function mentionRuns(text: string, labels: string[]): Run[] {
  const names = [...new Set(labels.filter((l) => l.trim()))].sort((a, b) => b.length - a.length)
  if (!names.length || !text.includes('@')) return text ? [{ text, tag: false }] : []
  // A tag starts the text or follows a space or an opening mark, and ends before a space,
  // punctuation or the end: "@Rousse's" is a tag, "@Roussel" is not one for Rousse.
  const re = new RegExp(
    `(?<=^|[\\s(\\["'“‘«])@(?:${names.map(escape).join('|')})(?=$|[\\s.,;:!?)\\]"'’”»…])`,
    'gu',
  )
  const out: Run[] = []
  let at = 0
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index), tag: false })
    out.push({ text: m[0], tag: true })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at), tag: false })
  return out
}

/** Labels that appear as tags in `text`. */
export function taggedLabels(text: string, labels: string[]): Set<string> {
  return new Set(
    mentionRuns(text, labels)
      .filter((r) => r.tag)
      .map((r) => r.text.slice(1)),
  )
}

/** Where the tag that ends at `caret` starts, so Backspace can take the whole tag; null if none. */
export function tagEndingAt(text: string, labels: string[], caret: number): number | null {
  let at = 0
  for (const r of mentionRuns(text, labels)) {
    at += r.text.length
    if (at === caret) return r.tag ? caret - r.text.length : null
    if (at > caret) return null
  }
  return null
}
