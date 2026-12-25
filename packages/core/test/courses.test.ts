import { describe, expect, it } from 'vitest'
import {
  continueAt,
  courseEdition,
  courseMinutes,
  coursePictures,
  lessonFor,
  parseCourseListing,
  parseCoursePack,
  watched,
  type CourseEdition,
  type CoursePack,
} from '../src'

const h = (n: number) => n.toString(16).padStart(64, '0')

const en: CourseEdition = {
  title: 'The Test Course',
  tagline: 'A course for tests.',
  patron: { name: 'A Patron', years: '1802–1870' },
  poster: h(1),
  trailer: { video: h(2), seconds: 90, poster: h(3) },
  lessons: [
    { id: 'meet', title: 'Meet the patron', summary: '', minutes: 5, video: h(10), poster: h(11) },
    { id: 'entrance', title: 'The grand entrance', summary: '', minutes: 6, card: 'S-02' },
    { id: 'want', title: 'The want', summary: '', minutes: 6, card: 'S-11', video: h(12) },
  ],
}
const pack: CoursePack = {
  id: 'story',
  sku: 'course-story',
  version: 2,
  free: false,
  unlockedBy: ['deck-story'],
  deck: 'story',
  colours: { night: '#141a3c', deep: '#0c1028', glow: '#6270be' },
  editions: { en, fr: { ...en, title: 'Le cours de test' } },
}

describe('course packs', () => {
  it('keeps a good pack and drops what it cannot show', () => {
    const p = parseCoursePack(JSON.parse(JSON.stringify(pack)))
    expect(p).toEqual(pack)
    expect(parseCoursePack({ ...pack, editions: {} })).toBeNull()
    expect(parseCoursePack({ ...pack, colours: undefined })).toBeNull()
    const bad = { ...en, lessons: [...en.lessons, { id: 'x', title: 'No length' }] }
    expect(parseCoursePack({ ...pack, editions: { en: bad } })?.editions.en?.lessons).toHaveLength(
      3,
    )
    expect(parseCoursePack({ ...pack, editions: { en: { ...en, poster: 'nope' } } })).toBeNull()
  })

  it('reads a listing, keeping `via` only for an unlocked course', () => {
    expect(parseCourseListing({ course: pack, held: 'unlocked', via: 'deck-story' })).toEqual({
      course: pack,
      held: 'unlocked',
      via: 'deck-story',
    })
    expect(parseCourseListing({ course: pack, held: 'stolen', via: 'x' })).toEqual({
      course: pack,
      held: null,
    })
  })

  it('reads the edition in the writer’s language and the pictures it needs', () => {
    expect(courseEdition(pack, 'fr-FR').title).toBe('Le cours de test')
    expect(courseEdition({ ...pack, editions: { en } }, 'fr').title).toBe('The Test Course')
    expect(courseMinutes(en)).toBe(17)
    expect(coursePictures(pack)).toEqual([h(1), h(3), h(11)])
  })

  it('finds the lesson that teaches a card', () => {
    expect(lessonFor(en, 'S-11')).toMatchObject({ index: 2, lesson: { id: 'want' } })
    expect(lessonFor(en, 'S-99')).toBeNull()
  })
})

describe('progress', () => {
  const at = (lessons: Record<string, { at: number; done: boolean }>, last?: string) => ({
    lessons,
    ...(last ? { last } : {}),
    updatedAt: '2026-11-13T00:00:00Z',
  })

  it('starts at the first lesson', () => {
    expect(continueAt(en)).toMatchObject({ index: 0, at: 0 })
    expect(watched(en)).toBe(0)
  })

  it('continues an unfinished lesson where it stopped', () => {
    const p = at({ meet: { at: 300, done: true }, entrance: { at: 134, done: false } }, 'entrance')
    expect(continueAt(en, p)).toMatchObject({ index: 1, at: 134 })
    expect(watched(en, p)).toBe(1)
  })

  it('moves on after a watched lesson, then back to any left behind', () => {
    expect(continueAt(en, at({ meet: { at: 300, done: true } }, 'meet'))).toMatchObject({
      index: 1,
    })
    const skipped = at({ want: { at: 360, done: true }, meet: { at: 10, done: false } }, 'want')
    expect(continueAt(en, skipped)).toMatchObject({ index: 0, at: 10 })
    const all = at(Object.fromEntries(en.lessons.map((l) => [l.id, { at: 1, done: true }])), 'want')
    expect(continueAt(en, all)).toBeNull()
  })
})
