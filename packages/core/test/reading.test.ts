import { describe, expect, it } from 'vitest'
import {
  addCounts,
  analyzeProse,
  bookReading,
  countsGrade,
  plainProse,
  proseCounts,
  readProse,
  PROSE_DEFAULTS,
  type ProseCounts,
} from '../src'

const EASY = 'The cat sat on the mat. The dog ran to the park. We had fun. '
const HARD =
  'Notwithstanding considerable institutional resistance, the administration systematically implemented comprehensive organizational restructuring initiatives. '
const times = (s: string, n: number) => s.repeat(n).trim()

describe('reading grades across the book', () => {
  it('counts a text as the prose report does', () => {
    for (const [text, lang] of [
      [
        '“Stop!” he said. Mr. Hale left.\nThe committee, having deliberated, concluded otherwise.',
        'en',
      ],
      ['Le chat dort. Il fait beau.\n— Nous allons au parc, dit-elle.', 'fr'],
      [plainProse('# A title\n\nSome *words* here. And [[Marie|her]] there.\n\n%%note%%'), 'en'],
    ] as const) {
      const r = analyzeProse(text, { lang, settings: PROSE_DEFAULTS })
      const c = proseCounts(text, lang)
      expect(c).toEqual({
        words: r.stats.words,
        sentences: r.stats.sentences,
        syllables: r.stats.syllables,
      })
      expect(countsGrade(c, lang, PROSE_DEFAULTS).grade).toBe(r.readability.grade)
      expect(countsGrade(c, lang, PROSE_DEFAULTS).level).toBe(r.readability.level)
    }
  })

  it('grades a chapter from its scenes’ summed counts, not the average of their grades', () => {
    const counts: Record<string, ProseCounts> = {
      easy: proseCounts(times(EASY, 40), 'en'),
      hard: proseCounts(times(HARD, 10), 'en'),
    }
    const r = bookReading(
      [{ id: 'ch1', scenes: ['easy', 'hard'] }],
      (id) => counts[id],
      'en',
      PROSE_DEFAULTS,
    )
    const ch = r.chapters[0]!
    const [easy, hard] = ch.scenes
    const whole = analyzeProse(`${times(EASY, 40)}\n${times(HARD, 10)}`, {
      lang: 'en',
      settings: PROSE_DEFAULTS,
    })
    expect(ch.words).toBe(easy!.words + hard!.words)
    expect(ch.grade).toBe(whole.readability.grade)
    expect(ch.grade).not.toBeCloseTo((easy!.grade! + hard!.grade!) / 2, 0)
    expect(easy!.level).toBe('good')
    expect(hard!.level).toBe('hard')
    // The book reads as all its chapters together.
    expect(r.book).toMatchObject({ words: ch.words, grade: ch.grade })
  })

  it('leaves scenes and chapters under a hundred words ungraded', () => {
    const counts: Record<string, ProseCounts> = {
      short: proseCounts(times(EASY, 2), 'en'),
      long: proseCounts(times(EASY, 20), 'en'),
    }
    const r = bookReading(
      [
        { id: 'a', scenes: ['short'] },
        { id: 'b', scenes: ['short', 'long', 'missing'] },
        { id: 'c', scenes: [] },
      ],
      (id) => counts[id],
      'en',
      PROSE_DEFAULTS,
    )
    expect(r.chapters[0]).toMatchObject({ grade: null, level: 'short' })
    expect(r.chapters[1]!.scenes.map((s) => s.level)).toEqual(['short', 'good', 'short'])
    expect(r.chapters[1]!.grade).not.toBeNull()
    expect(r.chapters[2]).toMatchObject({ words: 0, grade: null, level: 'short', scenes: [] })
  })

  it('places each part against the readers’ band, floor included', () => {
    const settings = readProse({ audience: 'young-adult' })
    const young = proseCounts(times(EASY, 20), 'en')
    const hard = proseCounts(times(HARD, 10), 'en')
    const r = bookReading(
      [
        { id: 'a', scenes: ['young'] },
        { id: 'b', scenes: ['hard'] },
      ],
      (id) => (id === 'young' ? young : hard),
      'en',
      settings,
    )
    expect(r.chapters.map((c) => c.level)).toEqual(['young', 'hard'])
    expect(addCounts(young, hard).words).toBe(r.book.words)
  })
})
