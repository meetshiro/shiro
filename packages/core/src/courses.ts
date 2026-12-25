import { LANGUAGES, langOf } from './language'
import type {
  CourseEdition,
  CourseFile,
  CourseLesson,
  CourseListing,
  CoursePack,
  CourseProgress,
} from './sync/api'

// Shiro Courses in the app (docs/courses.md): checking a course as Cloud gives it, and reading a
// writer's progress through it. Pure: no store, no network (test/courses.test.ts). The lessons
// are paid content and never live in this repository; they stream from Cloud.

const SHA = /^[0-9a-f]{64}$/
const str = (x: unknown): x is string => typeof x === 'string'
const file = (x: unknown): x is CourseFile => str(x) && SHA.test(x)

function parseLesson(x: unknown): CourseLesson | null {
  const l = x as Partial<CourseLesson> | null
  if (!l || !str(l.id) || !str(l.title) || typeof l.minutes !== 'number') return null
  return {
    id: l.id,
    title: l.title,
    summary: str(l.summary) ? l.summary : '',
    minutes: l.minutes,
    ...(str(l.card) ? { card: l.card } : {}),
    ...(file(l.video) ? { video: l.video } : {}),
    ...(file(l.poster) ? { poster: l.poster } : {}),
  }
}

function parseEdition(x: unknown): CourseEdition | null {
  const e = x as Partial<CourseEdition> | null
  if (!e || !str(e.title) || !file(e.poster) || !Array.isArray(e.lessons)) return null
  const t = e.trailer
  return {
    title: e.title,
    tagline: str(e.tagline) ? e.tagline : '',
    patron: {
      name: str(e.patron?.name) ? e.patron.name : '',
      years: str(e.patron?.years) ? e.patron.years : '',
    },
    poster: e.poster,
    ...(t && file(t.video) && typeof t.seconds === 'number'
      ? {
          trailer: {
            video: t.video,
            seconds: t.seconds,
            ...(file(t.poster) ? { poster: t.poster } : {}),
          },
        }
      : {}),
    lessons: e.lessons.map(parseLesson).filter((l): l is CourseLesson => !!l),
  }
}

/** A course as Cloud or this device's cache gives it, checked; null when it can't be shown. */
export function parseCoursePack(x: unknown): CoursePack | null {
  const p = x as Partial<CoursePack> | null
  if (!p || !str(p.id) || !str(p.sku) || typeof p.version !== 'number' || !p.editions) return null
  const c = p.colours
  if (!c || ![c.night, c.deep, c.glow].every(str)) return null
  const editions: CoursePack['editions'] = {}
  for (const lang of LANGUAGES) {
    const e = parseEdition(p.editions[lang])
    if (e) editions[lang] = e
  }
  if (!Object.keys(editions).length) return null
  return {
    id: p.id,
    sku: p.sku,
    version: p.version,
    free: p.free === true,
    unlockedBy: Array.isArray(p.unlockedBy) ? p.unlockedBy.filter(str) : [],
    ...(str(p.deck) ? { deck: p.deck } : {}),
    colours: { night: c.night, deep: c.deep, glow: c.glow },
    editions,
  }
}

/** A listing as Cloud gives it, its course checked; null when the course can't be shown. */
export function parseCourseListing(x: unknown): CourseListing | null {
  const l = x as Partial<CourseListing> | null
  const course = parseCoursePack(l?.course)
  if (!l || !course) return null
  const held = ['free', 'purchase', 'grant', 'unlocked'].includes(l.held as string) ? l.held! : null
  return {
    course,
    held,
    ...(held === 'unlocked' && str(l.via) ? { via: l.via } : {}),
    ...(l.prices ? { prices: l.prices } : {}),
    ...(l.progress && typeof l.progress.lessons === 'object' ? { progress: l.progress } : {}),
  }
}

/** The edition in the writer's language, else the other one. */
export function courseEdition(c: CoursePack, lang: string): CourseEdition {
  return (c.editions[langOf(lang)] ??
    c.editions.en ??
    LANGUAGES.map((l) => c.editions[l]).find(Boolean))!
}

/** The course's length in minutes. */
export const courseMinutes = (e: CourseEdition) => e.lessons.reduce((s, l) => s + l.minutes, 0)

/** Pictures a course page needs before any video: its poster, the trailer's and the lessons'. */
export function coursePictures(c: CoursePack): CourseFile[] {
  const out = new Set<CourseFile>()
  for (const e of Object.values(c.editions)) {
    if (!e) continue
    out.add(e.poster)
    if (e.trailer?.poster) out.add(e.trailer.poster)
    for (const l of e.lessons) if (l.poster) out.add(l.poster)
  }
  return [...out]
}

/** How many lessons of this edition are watched. */
export const watched = (e: CourseEdition, p?: CourseProgress) =>
  e.lessons.filter((l) => p?.lessons[l.id]?.done).length

/**
 * Where to continue: the last lesson watched while it is unfinished, else the first unwatched
 * lesson after it, else the first unwatched one; null once every lesson is watched. `at` is the
 * second to start from.
 */
export function continueAt(
  e: CourseEdition,
  p?: CourseProgress,
): { lesson: CourseLesson; index: number; at: number } | null {
  if (!e.lessons.length) return null
  const of = (i: number) => ({
    lesson: e.lessons[i]!,
    index: i,
    at: p?.lessons[e.lessons[i]!.id]?.at ?? 0,
  })
  const last = p?.last ? e.lessons.findIndex((l) => l.id === p.last) : -1
  if (last >= 0 && !p!.lessons[p!.last!]?.done) return of(last)
  const after = e.lessons.findIndex((l, i) => i > last && !p?.lessons[l.id]?.done)
  if (after >= 0) return { ...of(after), at: p?.lessons[e.lessons[after]!.id]?.at ?? 0 }
  const any = e.lessons.findIndex((l) => !p?.lessons[l.id]?.done)
  return any >= 0 ? of(any) : null
}

/** A lesson counts as watched once the writer is this close to its end, credits and all. */
export const WATCHED_AT = 0.9

/** The lesson of a course that teaches this card of its deck, with its place. */
export function lessonFor(e: CourseEdition, card: string) {
  const index = e.lessons.findIndex((l) => l.card === card)
  return index >= 0 ? { lesson: e.lessons[index]!, index } : null
}
