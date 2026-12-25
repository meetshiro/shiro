// What a book's readers (book.ts `audience`) tell the stores: the reading age and US grade range
// KDP asks children's and teen books for, the BISAC subject family other stores ask for, and the
// EPUB's `schema:typicalAgeRange`. Adult, informed, specialist and easy read books have no age
// range: KDP treats it as optional, and for children's books only.
import { bookOf, type Audience } from '../book'
import { readPublish } from './book'

type Source = Parameters<typeof bookOf>[0]

/** A reading age range (years) and a US grade range. Grade -1 is preschool, 0 kindergarten. */
export interface AgeRange {
  ageMin: number
  ageMax: number
  gradeMin: number
  gradeMax: number
}

/** KDP's choices: reading ages from 0 (baby) to 18, US grades from preschool to 12. */
export const KDP_AGE_MIN = 0
export const KDP_AGE_MAX = 18
export const GRADE_PRESCHOOL = -1
export const GRADE_KINDERGARTEN = 0
export const KDP_GRADE_MAX = 12

/**
 * The range each children's and teen readers start with, on KDP's own bands (its help page on
 * reading ages: 6 to 8 for early readers and first chapter books, 9 to 12 for middle grade, 13 to
 * 17 for teens). The writer can change it.
 */
export const READERS_AGES: Partial<Record<Audience, AgeRange>> = {
  'early-reader': { ageMin: 5, ageMax: 7, gradeMin: GRADE_KINDERGARTEN, gradeMax: 2 },
  'chapter-book': { ageMin: 6, ageMax: 8, gradeMin: 1, gradeMax: 3 },
  'middle-grade': { ageMin: 9, ageMax: 12, gradeMin: 4, gradeMax: 7 },
  'young-adult': { ageMin: 13, ageMax: 17, gradeMin: 8, gradeMax: 12 },
}

/**
 * The writer's own range, in `publish.ageRange`. It holds the readers it was set for: when the
 * readers change, the new readers' range applies again.
 */
export interface OwnAgeRange extends AgeRange {
  readers: Audience
}

const whole = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null

/** The writer's own range, when it is whole, in KDP's bounds and in order. */
export function readOwnAgeRange(v: unknown): OwnAgeRange | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const ageMin = whole(o.ageMin, KDP_AGE_MIN, KDP_AGE_MAX)
  const ageMax = whole(o.ageMax, KDP_AGE_MIN, KDP_AGE_MAX)
  const gradeMin = whole(o.gradeMin, GRADE_PRESCHOOL, KDP_GRADE_MAX)
  const gradeMax = whole(o.gradeMax, GRADE_PRESCHOOL, KDP_GRADE_MAX)
  if (ageMin === null || ageMax === null || gradeMin === null || gradeMax === null) return null
  if (ageMin > ageMax || gradeMin > gradeMax) return null
  if (typeof o.readers !== 'string' || !(o.readers in READERS_AGES)) return null
  return { ageMin, ageMax, gradeMin, gradeMax, readers: o.readers as Audience }
}

export interface BookAgeRange extends AgeRange {
  /** Set by the writer, not taken from the readers. */
  own: boolean
}

/**
 * A project's reading age and grade range: the writer's own while the readers are the ones it was
 * set for, else the readers'. Null for readers with no range (adult and the rest) or none set.
 */
export function ageRangeOf(project: object): BookAgeRange | null {
  const audience = bookOf(project as Source).audience
  const base = audience ? READERS_AGES[audience] : undefined
  if (!audience || !base) return null
  const own = readOwnAgeRange(readPublish(project).ageRange)
  if (own && own.readers === audience) {
    const { readers: _readers, ...range } = own
    void _readers
    return { ...range, own: true }
  }
  return { ...base, own: false }
}

/** The writer's range to save in `publish.ageRange`, kept in order and in KDP's bounds. */
export function ownAgeRange(readers: Audience, r: AgeRange): OwnAgeRange {
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v)))
  const a = [clamp(r.ageMin, KDP_AGE_MIN, KDP_AGE_MAX), clamp(r.ageMax, KDP_AGE_MIN, KDP_AGE_MAX)]
  const g = [
    clamp(r.gradeMin, GRADE_PRESCHOOL, KDP_GRADE_MAX),
    clamp(r.gradeMax, GRADE_PRESCHOOL, KDP_GRADE_MAX),
  ]
  return {
    ageMin: Math.min(a[0]!, a[1]!),
    ageMax: Math.max(a[0]!, a[1]!),
    gradeMin: Math.min(g[0]!, g[1]!),
    gradeMax: Math.max(g[0]!, g[1]!),
    readers,
  }
}

/** The EPUB's `schema:typicalAgeRange` ("8-12"); null for books with no age range. */
export function typicalAgeRange(project: object): string | null {
  const r = ageRangeOf(project)
  return r ? `${r.ageMin}-${r.ageMax}` : null
}

// ---------------------------------------------------------------- BISAC subjects

export interface BisacSubject {
  code: string
  /** BISAC's own heading, in English (BISAC has no other language). */
  heading: string
}

type Family = 'JUV' | 'JNF' | 'YAF' | 'YAN'

const GENERAL: Record<Family, BisacSubject> = {
  JUV: { code: 'JUV000000', heading: 'Juvenile Fiction / General' },
  JNF: { code: 'JNF000000', heading: 'Juvenile Nonfiction / General' },
  YAF: { code: 'YAF000000', heading: 'Young Adult Fiction / General' },
  YAN: { code: 'YAN000000', heading: 'Young Adult Nonfiction / General' },
}

/** The genre's subject in each family, each code checked against BISG's lists (2026-11-07). */
const BY_GENRE: Partial<Record<Family, Record<string, BisacSubject>>> = {
  JUV: {
    fantasy: { code: 'JUV037000', heading: 'Juvenile Fiction / Fantasy / General' },
    romantasy: { code: 'JUV037000', heading: 'Juvenile Fiction / Fantasy / General' },
    'science-fiction': {
      code: 'JUV053000',
      heading: 'Juvenile Fiction / Science Fiction / General',
    },
    horror: { code: 'JUV018000', heading: 'Juvenile Fiction / Horror' },
    mystery: { code: 'JUV028000', heading: 'Juvenile Fiction / Mysteries & Detective Stories' },
    'cozy-mystery': {
      code: 'JUV028000',
      heading: 'Juvenile Fiction / Mysteries & Detective Stories',
    },
    historical: { code: 'JUV016000', heading: 'Juvenile Fiction / Historical / General' },
    romance: { code: 'JUV026000', heading: 'Juvenile Fiction / Love & Romance' },
  },
  YAF: {
    fantasy: { code: 'YAF019000', heading: 'Young Adult Fiction / Fantasy / General' },
    romantasy: { code: 'YAF019000', heading: 'Young Adult Fiction / Fantasy / General' },
    mystery: { code: 'YAF042000', heading: 'Young Adult Fiction / Mysteries & Detective Stories' },
    'cozy-mystery': {
      code: 'YAF042000',
      heading: 'Young Adult Fiction / Mysteries & Detective Stories',
    },
    historical: { code: 'YAF024000', heading: 'Young Adult Fiction / Historical / General' },
    romance: { code: 'YAF052000', heading: 'Young Adult Fiction / Romance / General' },
    'science-fiction': {
      code: 'YAF056000',
      heading: 'Young Adult Fiction / Science Fiction / General',
    },
    horror: { code: 'YAF026000', heading: 'Young Adult Fiction / Horror' },
    thriller: {
      code: 'YAF062000',
      heading: 'Young Adult Fiction / Thrillers & Suspense / General',
    },
  },
  JNF: {
    memoir: {
      code: 'JNF007000',
      heading: 'Juvenile Nonfiction / Biography & Autobiography / General',
    },
  },
  YAN: {
    memoir: {
      code: 'YAN006000',
      heading: 'Young Adult Nonfiction / Biography & Autobiography / General',
    },
  },
}

/**
 * The BISAC subject a book's readers point to: Juvenile Fiction or Nonfiction for children's
 * books, Young Adult Fiction or Nonfiction for teen books, the genre's own subject when there is a
 * sure one. Null for adult books, easy read and books with no readers set.
 */
export function bisacSubject(
  project: object,
  series?: { genre?: unknown } | null,
): BisacSubject | null {
  const b = bookOf(project as Source, series)
  if (!b.audience || !(b.audience in READERS_AGES)) return null
  const teen = b.audience === 'young-adult'
  const family: Family = teen ? (b.fiction ? 'YAF' : 'YAN') : b.fiction ? 'JUV' : 'JNF'
  return (b.genre ? BY_GENRE[family]?.[b.genre] : undefined) ?? GENERAL[family]
}
