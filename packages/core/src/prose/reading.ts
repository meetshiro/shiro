import { countsGrade, READING_MIN_WORDS, type GradeLevel, type ProseCounts } from './analyze'
import type { ProseLang } from './lexicon'
import type { ProseSettings } from './settings'

/** How a scene, chapter or book reads against its readers; `short` is too little text to tell. */
export type ReadingLevel = GradeLevel | 'short'

/** The reading grade of a scene, a chapter or the whole book. */
export interface ReadingPart {
  id: string
  words: number
  /** Null when there are too few words for a grade to mean much. */
  grade: number | null
  level: ReadingLevel
}

export interface ReadingChapter extends ReadingPart {
  scenes: ReadingPart[]
}

export interface BookReading {
  book: ReadingPart
  chapters: ReadingChapter[]
}

const NONE: ProseCounts = { words: 0, sentences: 0, syllables: 0 }

export function addCounts(a: ProseCounts, b: ProseCounts): ProseCounts {
  return {
    words: a.words + b.words,
    sentences: a.sentences + b.sentences,
    syllables: a.syllables + b.syllables,
  }
}

/** One part's grade from its counts; under READING_MIN_WORDS words, too short to measure. */
export function readingPart(
  id: string,
  c: ProseCounts,
  lang: ProseLang,
  settings: Pick<ProseSettings, 'targetGrade' | 'floorGrade'>,
): ReadingPart {
  if (c.words < READING_MIN_WORDS) return { id, words: c.words, grade: null, level: 'short' }
  const { grade, level } = countsGrade(c, lang, settings)
  return { id, words: c.words, grade, level }
}

/**
 * The book's reading grades, chapter by chapter. A chapter's grade is that of its scenes read as
 * one text, from their summed words, sentences and syllables, never an average of their grades;
 * the book's likewise. A scene not counted yet counts as empty.
 */
export function bookReading(
  chapters: { id: string; scenes: string[] }[],
  counts: (sceneId: string) => ProseCounts | undefined,
  lang: ProseLang,
  settings: Pick<ProseSettings, 'targetGrade' | 'floorGrade'>,
): BookReading {
  let total = NONE
  const out: ReadingChapter[] = chapters.map((ch) => {
    let sum = NONE
    const scenes = ch.scenes.map((id) => {
      const c = counts(id) ?? NONE
      sum = addCounts(sum, c)
      return readingPart(id, c, lang, settings)
    })
    total = addCounts(total, sum)
    return { ...readingPart(ch.id, sum, lang, settings), scenes }
  })
  return { book: readingPart('', total, lang, settings), chapters: out }
}
