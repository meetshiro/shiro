import nlp from 'compromise/two'
import type { ProseRange, ProseTag, ProseTagger } from './analyze'

/**
 * Parts of speech in English, from compromise (MIT): a rule-based tagger with its own lexicon,
 * which runs on the device and always tags the same text the same way. It is a separate entry
 * (`@shiro/core/tagger`) so that only what uses it, the prose worker, loads its lexicon.
 */

interface Term {
  tags: Set<string>
  root?: string
  offset: { start: number; length: number }
}

function tagOf(t: Term): ProseTag {
  const has = (x: string) => t.tags.has(x)
  const name = has('ProperNoun') || has('Person') || has('Place')
  const pos: ProseTag['pos'] = has('Adverb')
    ? 'adverb'
    : has('Adjective')
      ? 'adjective'
      : has('Verb')
        ? 'verb'
        : has('Noun') && !has('Pronoun')
          ? 'noun'
          : 'other'
  return {
    pos,
    ...(t.root && (pos === 'verb' || pos === 'noun') ? { root: t.root } : {}),
    ...(pos === 'verb' && (has('Participle') || has('PastTense')) && !has('Gerund')
      ? { participle: true }
      : {}),
    ...(name ? { name: true } : {}),
  }
}

export const englishTagger: ProseTagger = {
  lang: 'en',
  id: 'compromise-14.18',
  tag(paragraph: string, words: ProseRange[]) {
    const doc = nlp(paragraph)
    doc.compute('offset')
    doc.compute('root')
    const terms = (doc.docs as unknown as Term[][]).flat()
    // Both lists run in text order: each word takes the first term it overlaps. A contraction
    // the tagger splits ("didn't") takes its first part; a hyphenated word its first half.
    let k = 0
    return words.map((w) => {
      while (k < terms.length && terms[k]!.offset.start + terms[k]!.offset.length <= w.from) k++
      const t = terms[k]
      return t && t.offset.start < w.to ? tagOf(t) : undefined
    })
  },
}
