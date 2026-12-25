import { mainImage, type Entry } from '@shiro/core'

/**
 * @mentions in the builder's words (docs/world/create.md): a mentioned entry brings what it looks
 * like as words, and its main picture as a reference for a model that takes pictures. The model
 * gets plain names; the notes follow the writer's words.
 */

const field = (e: Entry, k: string) => {
  const v = e.data[k]
  return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''
}

/** What an entry looks like, in a few words for a model. */
export function lookOf(e: Entry): string {
  if (e.kind === 'character') {
    const age = field(e, 'age')
    return [age && (/^\d+$/.test(age) ? `age ${age}` : age), field(e, 'appearance')]
      .filter(Boolean)
      .join(', ')
  }
  return field(e, 'description') || field(e, 'senses') || field(e, 'appearance')
}

/** An entry's main picture, if it has one. */
export const pictureOf = (e: Entry) => mainImage(e)

/** The entries named with @ in `text`, longest names first so "@Port Laurent" wins over "@Port". */
export function mentioned(text: string, entries: Entry[]): Entry[] {
  const lower = text.toLocaleLowerCase()
  const found: { e: Entry; at: number }[] = []
  const taken: [number, number][] = []
  for (const e of [...entries].sort((a, b) => b.name.length - a.name.length)) {
    const needle = `@${e.name.toLocaleLowerCase()}`
    let from = 0
    for (;;) {
      const at = lower.indexOf(needle, from)
      if (at < 0) break
      from = at + needle.length
      const next = lower[from]
      if (next && /[\p{L}\p{M}\p{N}]/u.test(next)) continue
      if (taken.some(([a, b]) => at < b && from > a)) continue
      taken.push([at, from])
      if (!found.some((f) => f.e.id === e.id)) found.push({ e, at })
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.e)
}

/** The words a model gets, and the World pictures to send with them. */
export function expandMentions(
  text: string,
  entries: Entry[],
): { prompt: string; pictures: string[]; entries: Entry[] } {
  const named = mentioned(text, entries)
  let prompt = text
  for (const e of named) prompt = prompt.replace(new RegExp(`@(${escape(e.name)})`, 'giu'), '$1')
  const notes = named
    .map((e) => {
      const look = lookOf(e).replace(/[\s.]+$/, '')
      return look ? `${e.name}: ${look}.` : ''
    })
    .filter(Boolean)
  const words = prompt.trim()
  const said = notes.length && words && !/[.!?…]$/.test(words) ? `${words}.` : words
  return {
    prompt: [said, ...notes].join(' ').replace(/\s+/g, ' ').trim(),
    pictures: named.map(pictureOf).filter((p): p is string => !!p),
    entries: named,
  }
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The @word being typed just before the caret, for the suggestions. */
export function typingMention(text: string, caret: number): { from: number; query: string } | null {
  const before = text.slice(0, caret)
  const m = /(^|\s)@([\p{L}\p{M}\p{N}' -]{0,40})$/u.exec(before)
  if (!m) return null
  const query = m[2]!
  if (query.includes('  ')) return null
  return { from: caret - query.length - 1, query }
}
