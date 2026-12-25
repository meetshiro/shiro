import type { ProseWordRanks } from './analyze'
import { FREQUENCY_BUCKET, FREQUENCY_RANKS } from './frequency-data'
import { baseForms } from './forms'
import type { ProseLang } from './lexicon'

/**
 * How common words are in English and French, for the rare word check. The list is large, so it
 * is its own entry point (`@shiro/core/frequency`): the prose worker loads it, the main bundle
 * does not. Sources and licences are in frequency-data.ts. A language without a list (German and
 * Spanish for now) gets an empty one, of size 0: the prose report then skips the check.
 */
const loaded = new Map<ProseLang, ProseWordRanks>()

/** Whether the rare word check has a list of common words for this language. */
export const hasWordRanks = (lang: ProseLang): boolean => !!FREQUENCY_RANKS[lang]

export function wordRanks(lang: ProseLang): ProseWordRanks {
  const done = loaded.get(lang)
  if (done) return done
  const ranks = new Map<string, number>()
  const data = FREQUENCY_RANKS[lang]
  const buckets = data ? data.split('|') : []
  buckets.forEach((bucket, i) => {
    for (const w of bucket.split(' ')) if (w) ranks.set(w, (i + 1) * FREQUENCY_BUCKET)
  })
  const one = (word: string) => {
    let best = Infinity
    for (const f of baseForms(word, lang)) {
      const r = ranks.get(f)
      if (r !== undefined && r < best) best = r
    }
    return best
  }
  const out: ProseWordRanks = {
    lang,
    size: buckets.length * FREQUENCY_BUCKET,
    rank(word) {
      const r = one(word)
      // "well-known", "arc-en-ciel": as common as its rarest part, when not listed whole.
      if (r !== Infinity || !word.includes('-')) return r
      const parts = word.split('-').filter(Boolean)
      return parts.length ? Math.max(...parts.map(one)) : r
    },
  }
  loaded.set(lang, out)
  return out
}
