import { findMentions, mentionMatcher, type Nameable } from './mentions'
import type { StyleRule } from './world'

/**
 * Dictation's vocabulary: the names a recogniser cannot guess. World entry names and aliases and
 * the style sheet's words, the ones named in the scene first, so invented names come out right.
 * Recognisers take them as hints (Web Speech's phrases, Apple's contextual strings) or, for
 * Whisper, as the prompt it continues from.
 */

export interface VocabularyTerm {
  /** As the book spells it. */
  text: string
  /** How much to favour it, 0 to 10: names in the scene count most. */
  boost: number
}

export interface VocabularyOptions {
  entries: Nameable[]
  style: StyleRule[]
  /** Words of the World's invented languages used in the prose (loanwords). */
  words?: string[]
  /** The scene being written, to put the names it uses first. */
  text?: string
  /** At most this many terms; recognisers slow down or drop hints past a few hundred. */
  limit?: number
}

const IN_SCENE = 8
const STYLE = 6
const OTHER = 4

export function dictationVocabulary(opts: VocabularyOptions): VocabularyTerm[] {
  const named = new Set(
    opts.text ? findMentions(opts.text, mentionMatcher(opts.entries)).map((m) => m.id) : [],
  )
  const out = new Map<string, VocabularyTerm>()
  const add = (text: string, boost: number) => {
    const t = text.trim()
    if (t.length < 2) return
    const key = t.toLowerCase()
    const had = out.get(key)
    if (!had || had.boost < boost) out.set(key, { text: had?.text ?? t, boost })
  }
  for (const e of opts.entries) {
    const boost = named.has(e.id) ? IN_SCENE : OTHER
    for (const n of [e.name, ...e.aliases]) add(n, boost)
  }
  // Spellings and capitals are how a word is written, not a word the recogniser lacks, but
  // they are still the book's own: "the Order", "grey".
  for (const r of opts.style) add(r.word, STYLE)
  for (const w of opts.words ?? []) add(w, STYLE)
  return [...out.values()]
    .sort((a, b) => b.boost - a.boost || a.text.localeCompare(b.text))
    .slice(0, opts.limit ?? 300)
}

/**
 * Whisper has no hint list: it reads a prompt as the text before what it hears and keeps its
 * spellings. The prompt names the terms, then ends with the writer's last words, so the
 * transcript also follows their punctuation and capitals. Whisper reads at most 224 tokens of
 * it, about 600 characters of prose; the names get the first part, the last words the rest.
 */
export function dictationPrompt(
  terms: VocabularyTerm[],
  before: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  max = 600,
): string {
  // Hindi ends the list with the danda; Japanese lists with 、 and ends with 。.
  const { head, sep, end } = {
    en: { head: 'Names: ', sep: ', ', end: '.' },
    fr: { head: 'Noms : ', sep: ', ', end: '.' },
    de: { head: 'Namen: ', sep: ', ', end: '.' },
    es: { head: 'Nombres: ', sep: ', ', end: '.' },
    hi: { head: 'नाम: ', sep: ', ', end: '।' },
    ja: { head: '名前：', sep: '、', end: '。' },
  }[lang]
  const names: string[] = []
  let size = head.length
  for (const t of terms) {
    if (size + t.text.length + sep.length > max * 0.6) break
    names.push(t.text)
    size += t.text.length + sep.length
  }
  const glossary = names.length ? `${head}${names.join(sep)}${end}` : ''
  const room = max - glossary.length - 1
  const tail = before.replace(/\s+/g, ' ').trim()
  // Whole words only, from the end. Japanese has no spaces between words: it is cut where it falls.
  const cut = tail.slice(tail.length - room)
  const last = tail.length > room ? (lang === 'ja' ? cut : cut.replace(/^\S*\s/, '')) : tail
  return [glossary, last].filter(Boolean).join(' ')
}
