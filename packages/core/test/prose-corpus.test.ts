import { describe, expect, it } from 'vitest'
import type { ProseLang } from '../src'
import { englishTagger } from '../src/prose/tagger-en'
import { JUDGED, scoreCorpus, scoreTable } from './prose-corpus'

// The prose checks against sentences labelled by hand (fixtures/prose-*.txt). Each floor is the
// precision and recall a check reaches today: a change that makes one worse fails here, and a
// change that makes one better should raise its floor. prose-en-heldout.txt was written after
// the English rules were tuned and is never used to tune them; add new held-out sentences before
// tuning against these.
type Floors = Record<(typeof JUDGED)[number], [precision: number, recall: number]>

const RUNS: { name: string; file: string; lang: ProseLang; tagged: boolean; floors: Floors }[] = [
  {
    name: 'English, by spelling',
    file: 'prose-en.txt',
    lang: 'en',
    tagged: false,
    floors: {
      adverb: [1, 0.92],
      passive: [0.93, 0.87],
      filler: [0.96, 1],
      simpler: [1, 1],
      cliche: [0.94, 1],
      tag: [1, 1],
    },
  },
  {
    name: 'English, with the tagger',
    file: 'prose-en.txt',
    lang: 'en',
    tagged: true,
    floors: {
      adverb: [1, 1],
      passive: [0.93, 0.87],
      filler: [1, 1],
      simpler: [1, 1],
      cliche: [0.94, 1],
      tag: [1, 1],
    },
  },
  {
    name: 'English held out, by spelling',
    file: 'prose-en-heldout.txt',
    lang: 'en',
    tagged: false,
    floors: {
      adverb: [0.88, 0.88],
      passive: [0.87, 0.77],
      filler: [0.87, 1],
      simpler: [0.8, 1],
      cliche: [1, 0.66],
      tag: [1, 1],
    },
  },
  {
    name: 'English held out, with the tagger',
    file: 'prose-en-heldout.txt',
    lang: 'en',
    tagged: true,
    floors: {
      adverb: [1, 0.88],
      passive: [0.87, 0.77],
      filler: [0.87, 1],
      simpler: [1, 1],
      cliche: [1, 0.66],
      tag: [1, 1],
    },
  },
  {
    name: 'French, by spelling',
    file: 'prose-fr.txt',
    lang: 'fr',
    tagged: false,
    floors: {
      adverb: [0.88, 1],
      passive: [0.62, 1],
      filler: [0.72, 1],
      simpler: [0.93, 0.87],
      cliche: [1, 0.81],
      tag: [0.87, 0.87],
    },
  },
]

describe.each(RUNS)('$name, against labelled sentences', ({ file, lang, tagged, floors }) => {
  const scores = scoreCorpus(file, lang, tagged ? { tagger: englishTagger } : {})
  it.each(JUDGED)('%s keeps its precision and recall', (rule) => {
    const s = scores[rule]!
    const [p, r] = floors[rule]
    const why = `\n${scoreTable(scores)}\nfalse alarms:\n  ${s.falseAlarms.join('\n  ')}\nmisses:\n  ${s.misses.join('\n  ')}`
    expect(s.precision, `${rule} precision${why}`).toBeGreaterThanOrEqual(p)
    expect(s.recall, `${rule} recall${why}`).toBeGreaterThanOrEqual(r)
  })
})
