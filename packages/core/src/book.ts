import type { BuiltinDetail } from './details'
import type { PassTemplate } from './passes'
import type { ProjectType } from './project'
import { CHAPTER_WORDS, SCENE_NAMINGS, type ChapterWord, type SceneNaming } from './vault/names'
import { isPageKind, type EntryKind, type WorldRoot } from './world/kinds'

/**
 * A book's settings (docs/book): what it is (format, fiction or not, genre, shape, audience), what
 * its Notebook is called, and which extensions are on in it. Everything a book shows comes from
 * these: the Notebook's kinds, the scene properties, the passes a new book starts with. Kept in
 * `project.json`; a series' `series.json` can hold `extensions` and `genre` for all its books.
 */

/** How the text is laid out and edited. Prose is the only one with an editor so far. */
export type BookFormat = 'prose' | 'screenplay' | 'stage-play' | 'poetry'
export const BOOK_FORMATS: readonly BookFormat[] = ['prose', 'screenplay', 'stage-play', 'poetry']
export const isBookFormat = (v: unknown): v is BookFormat =>
  typeof v === 'string' && (BOOK_FORMATS as readonly string[]).includes(v)

/**
 * A scene's format (docs/book, "Format"): its own when it has one (`format:` in its front matter,
 * a screenplay scene in a novel), else the book's. A scene with its own format keeps its text as
 * that format writes it: Fountain for a screenplay or stage play, lines for poetry.
 */
export function sceneFormat(
  meta: Record<string, unknown>,
  book: Pick<BookSettings, 'format'>,
): BookFormat {
  return isBookFormat(meta.format) ? meta.format : book.format
}

/** Formats written in Fountain: their scenes are scripts, not Markdown prose. */
export const isScriptFormat = (f: BookFormat): f is 'screenplay' | 'stage-play' =>
  f === 'screenplay' || f === 'stage-play'

/** Whether a scene's format is its own, not the book's. */
export const ownFormat = (meta: Record<string, unknown>, book: Pick<BookSettings, 'format'>) =>
  isBookFormat(meta.format) && meta.format !== book.format

/**
 * Whether the chapters follow on (one story or argument) or stand alone (stories, essays or
 * poems gathered in one book: a collection). Both are one book.
 */
export type Shape = 'book' | 'collection'
export const SHAPES: readonly Shape[] = ['book', 'collection']

/**
 * Who reads the book (docs/book, "Readers"). It sets the reading level the prose report aims at
 * (`READING_BANDS`), and Shiro writes for them. Informed and specialist readers are non-fiction
 * only; easy read follows the Easy Read rules (in French, FALC: facile à lire et à comprendre).
 */
export type Audience =
  | 'early-reader'
  | 'chapter-book'
  | 'middle-grade'
  | 'young-adult'
  | 'adult'
  | 'informed'
  | 'specialist'
  | 'easy-read'
export const AUDIENCES: readonly Audience[] = [
  'early-reader',
  'chapter-book',
  'middle-grade',
  'young-adult',
  'adult',
  'informed',
  'specialist',
  'easy-read',
]
/** Readers only non-fiction offers. */
const NON_FICTION_AUDIENCES: readonly Audience[] = ['informed', 'specialist']
/** The readers a book can pick: fiction leaves out informed and specialist readers. */
export const audiencesFor = (fiction: boolean): readonly Audience[] =>
  fiction ? AUDIENCES.filter((a) => !NON_FICTION_AUDIENCES.includes(a)) : AUDIENCES
/** Readers too young for some content: the prose report marks strong language for them. */
export const YOUNG_AUDIENCES: readonly Audience[] = [
  'early-reader',
  'chapter-book',
  'middle-grade',
  'young-adult',
]
export const isAudience = (v: unknown): v is Audience =>
  typeof v === 'string' && (AUDIENCES as readonly string[]).includes(v)

/**
 * The reading level a book's readers expect, as US school grades (the prose report's scale).
 * `max` is the target: above it the text reads harder than intended. `min`, when set, is the
 * floor: below it the text reads younger than its readers (only children's books care). `hard`
 * and `veryHard` mark single sentences of at least `minWords` words. Adult, and no readers set,
 * keep the report's long-standing defaults (9, 10, 14, 14 words).
 */
export interface ReadingBand {
  min: number | null
  max: number
  hard: number
  veryHard: number
  minWords: number
  /**
   * How many of the language's most common words the readers know: a word past them is rare
   * for them. 0 turns the check off: informed and specialist readers know the field's words.
   */
  rare: number
}
export const READING_BANDS: Record<Audience | 'none', ReadingBand> = {
  'early-reader': { min: null, max: 2, hard: 3, veryHard: 6, minWords: 8, rare: 1500 },
  'chapter-book': { min: 2, max: 4, hard: 5, veryHard: 8, minWords: 10, rare: 3000 },
  'middle-grade': { min: 3, max: 6, hard: 7, veryHard: 10, minWords: 12, rare: 6000 },
  'young-adult': { min: 5, max: 8, hard: 9, veryHard: 12, minWords: 14, rare: 10000 },
  adult: { min: null, max: 9, hard: 10, veryHard: 14, minWords: 14, rare: 20000 },
  informed: { min: null, max: 12, hard: 13, veryHard: 17, minWords: 14, rare: 0 },
  specialist: { min: null, max: 14, hard: 16, veryHard: 20, minWords: 16, rare: 0 },
  'easy-read': { min: null, max: 4, hard: 5, veryHard: 7, minWords: 8, rare: 2000 },
  none: { min: null, max: 9, hard: 10, veryHard: 14, minWords: 14, rare: 20000 },
}
/** The reading band of a project's readers (its `audience`), or the default band. */
export const readingBand = (project: { audience?: unknown }): ReadingBand =>
  READING_BANDS[isAudience(project.audience) ? project.audience : 'none']

export interface BookSettings {
  format: BookFormat
  /** Made up or true. Set by the genre; set by hand when the book has none. */
  fiction: boolean
  /** A genre id from `GENRES`, or one a plugin brings; null for none. */
  genre: string | null
  shape: Shape
  /** Who reads it; null when not set. Sets the reading level (`READING_BANDS`). */
  audience: Audience | null
  /** The Notebook's name as the writer typed it; null for the default (World or Research). */
  notebook: string | null
}

// ---------------------------------------------------------------- extensions

/**
 * Shiro's own extensions: switched on per book, each brings Notebook kinds, scene properties and
 * views. None assumes fiction: People holds characters or real people, Languages a made-up
 * language or a real one.
 */
export type ExtensionId =
  | 'people'
  | 'places'
  | 'timeline'
  | 'lore'
  | 'secrets'
  | 'languages'
  | 'sources'
  | 'ideas'
  | 'diagrams'

export interface ExtensionDef {
  id: ExtensionId
  kinds: EntryKind[]
  /** Shiro's scene details it shows. */
  details: BuiltinDetail[]
  /** Notebook views it brings. */
  views: NotebookView[]
}

export type NotebookView = 'map' | 'checks' | 'trackers'

export const EXTENSIONS: readonly ExtensionDef[] = [
  {
    id: 'people',
    kinds: ['character', 'group', 'app'],
    details: ['pov', 'cast', 'mentioned'],
    views: ['map'],
  },
  { id: 'places', kinds: ['place'], details: ['location'], views: [] },
  {
    id: 'timeline',
    kinds: ['event', 'calendar'],
    details: ['storyTime', 'frame'],
    views: ['checks', 'trackers'],
  },
  { id: 'lore', kinds: ['lore', 'item'], details: [], views: [] },
  { id: 'secrets', kinds: ['secret'], details: [], views: [] },
  { id: 'languages', kinds: ['language'], details: [], views: [] },
  { id: 'sources', kinds: ['source', 'claim'], details: [], views: [] },
  { id: 'ideas', kinds: ['idea'], details: [], views: [] },
  // Diagrams and mind maps: pages of the writer's own, off unless the writer turns them on (no
  // genre does). Turned off, the ones already made stay in the outline.
  { id: 'diagrams', kinds: ['diagram', 'mindmap'], details: [], views: [] },
]
export const EXTENSION_IDS: readonly ExtensionId[] = EXTENSIONS.map((e) => e.id)
/**
 * Ids an extension of Shiro's once had and no longer does: a book or a template that still names
 * one is read as if it did not, with no complaint. `romance` brought nothing of its own.
 */
export const RETIRED_EXTENSIONS: readonly string[] = ['romance']
export const isExtensionId = (x: unknown): x is ExtensionId =>
  typeof x === 'string' && (EXTENSION_IDS as readonly string[]).includes(x)
export const extensionDef = (id: ExtensionId) => EXTENSIONS.find((e) => e.id === id)!

/** Kinds every book has, whatever is on: pictures and pages (`custom`). */
export const CORE_KINDS: readonly EntryKind[] = ['picture', 'custom']

/** Shiro's scene details every book has (the seven built-in properties). */
export const CORE_DETAILS: readonly BuiltinDetail[] = [
  'status',
  'label',
  'keywords',
  'inBook',
  'sees',
  'words',
  'target',
]

/** The extension that brings a kind; null for a core kind. */
export function extensionOfKind(kind: EntryKind): ExtensionId | null {
  return EXTENSIONS.find((e) => e.kinds.includes(kind))?.id ?? null
}

/** The extension that brings a scene detail; null for a core one. */
export function extensionOfDetail(d: BuiltinDetail): ExtensionId | null {
  return EXTENSIONS.find((e) => e.details.includes(d))?.id ?? null
}

// ---------------------------------------------------------------- genres

export interface GenreDef {
  id: string
  fiction: boolean
  /** Extensions on in a new book of this genre. */
  extensions: ExtensionId[]
  /** Book and scene structure ids; null for none. */
  structure: string | null
  sceneStructure: string | null
  /** Target length in words. */
  target: number
  /**
   * About how long a chapter runs in the genre, in words: a template's outline has the target over
   * this many chapters (docs/templates, "The outline").
   */
  chapterWords: number
  /**
   * Whether the genre's books usually come in parts. With them, a template's outline makes one
   * part of the book per act of its structure, "Part 1" to "Part 3"; without, its chapters are
   * straight in the book and the acts stay on the Structure board.
   */
  parts: boolean
  /** The genre's own pass, added after the base passes. */
  pass?: PassTemplate
  /**
   * Shiro's own plugins in the gallery that suit the genre, by manifest id: New project suggests
   * them beside the Notebook (docs/templates, "Starting a book").
   */
  plugins?: string[]
  /**
   * A script's genre (docs/script, "Genres"): the book is written as this format, and its target is
   * the usual page count at about 200 words a page.
   */
  format?: 'screenplay' | 'stage-play'
  /** The usual length of a script of the genre, in pages. */
  pages?: number
}

/** A plugin of Shiro's own, by its short name. */
const official = (name: string) => `com.meetshiro.${name}`

const STORY: ExtensionId[] = ['people', 'places', 'timeline']
const RESEARCH: ExtensionId[] = ['sources', 'ideas']

/** Shiro's genres, fiction first, in menu order. */
export const GENRES: readonly GenreDef[] = [
  // Fiction
  {
    id: 'romance',
    fiction: true,
    extensions: STORY,
    structure: 'romancing-the-beat',
    sceneStructure: 'scene-and-sequel',
    target: 80000,
    chapterWords: 3000,
    // Category romance runs on chapters alone.
    parts: false,
    pass: 'tension',
    plugins: [official('romance'), official('sensitivity-read')],
  },
  {
    id: 'fantasy',
    fiction: true,
    extensions: [...STORY, 'lore'],
    structure: 'heros-journey',
    sceneStructure: 'try-fail-cycle',
    target: 110000,
    chapterWords: 4000,
    // Epic fantasy is long, and told in parts or books.
    parts: true,
    pass: 'world',
    plugins: [official('sensitivity-read'), official('word-frequency')],
  },
  {
    id: 'romantasy',
    fiction: true,
    extensions: [...STORY, 'lore'],
    structure: 'romancing-the-beat',
    sceneStructure: 'scene-and-sequel',
    target: 100000,
    chapterWords: 3500,
    // Paced like a romance: chapters, often turning between the leads.
    parts: false,
    pass: 'tension',
    plugins: [official('romance'), official('sensitivity-read')],
  },
  {
    id: 'science-fiction',
    fiction: true,
    extensions: [...STORY, 'lore'],
    structure: 'seven-point',
    sceneStructure: 'goal-conflict-outcome',
    target: 95000,
    chapterWords: 4000,
    // Long, and often in parts that change place or time.
    parts: true,
    pass: 'world',
    plugins: [official('stardate'), official('word-frequency')],
  },
  {
    id: 'mystery',
    fiction: true,
    extensions: [...STORY, 'secrets'],
    structure: 'twenty-seven-chapters',
    sceneStructure: 'goal-conflict-outcome',
    target: 80000,
    chapterWords: 3000,
    // Short chapters, each ending on a question.
    parts: false,
    pass: 'fair-play',
    plugins: [official('mystery'), official('word-frequency')],
  },
  {
    id: 'cozy-mystery',
    fiction: true,
    extensions: [...STORY, 'secrets'],
    structure: 'three-act',
    sceneStructure: 'scene-and-sequel',
    target: 65000,
    chapterWords: 2500,
    parts: false,
    pass: 'fair-play',
    plugins: [official('mystery'), official('word-frequency')],
  },
  {
    id: 'thriller',
    fiction: true,
    extensions: [...STORY, 'secrets'],
    structure: 'save-the-cat',
    sceneStructure: 'goal-conflict-outcome',
    target: 90000,
    chapterWords: 2500,
    // Short chapters, the clock running.
    parts: false,
    pass: 'pace',
    plugins: [official('noir'), official('mystery')],
  },
  {
    id: 'horror',
    fiction: true,
    extensions: [...STORY, 'secrets'],
    structure: 'three-act',
    sceneStructure: 'scene-and-sequel',
    target: 80000,
    chapterWords: 3000,
    parts: false,
    pass: 'dread',
    plugins: [official('sensitivity-read'), official('word-frequency')],
  },
  {
    id: 'historical',
    fiction: true,
    extensions: [...STORY, 'sources'],
    structure: 'three-act',
    sceneStructure: 'scene-and-sequel',
    target: 100000,
    chapterWords: 4000,
    // Sweeping, in parts by period or place.
    parts: true,
    pass: 'period',
    plugins: [official('zotero'), official('sensitivity-read')],
  },
  {
    id: 'literary',
    fiction: true,
    extensions: STORY,
    structure: 'three-act',
    sceneStructure: null,
    target: 85000,
    chapterWords: 4000,
    parts: true,
    plugins: [official('word-frequency'), official('sensitivity-read')],
  },
  // Non-fiction
  {
    id: 'memoir',
    fiction: false,
    // Letters, records and photos: what the Truth pass checks the telling against.
    extensions: [...STORY, 'sources'],
    structure: 'memoir-arc',
    sceneStructure: null,
    target: 70000,
    chapterWords: 3500,
    // In parts by stage of the life.
    parts: true,
    pass: 'truth',
    plugins: [official('sensitivity-read'), official('word-frequency')],
  },
  {
    id: 'how-to',
    fiction: false,
    extensions: RESEARCH,
    structure: null,
    sceneStructure: null,
    target: 45000,
    chapterWords: 3000,
    // Its binder is its shape.
    parts: false,
    plugins: [official('zotero'), official('word-frequency')],
  },
  {
    id: 'narrative',
    fiction: false,
    // Told event by event: events, and the story time of each section.
    extensions: [...RESEARCH, 'people', 'places', 'timeline'],
    structure: 'true-story',
    sceneStructure: null,
    target: 80000,
    chapterWords: 4000,
    parts: true,
    plugins: [official('zotero'), official('sensitivity-read')],
  },
  {
    id: 'essays',
    fiction: false,
    extensions: RESEARCH,
    structure: null,
    sceneStructure: null,
    target: 60000,
    chapterWords: 4000,
    // Its chapters stand alone.
    parts: false,
    plugins: [official('zotero'), official('word-frequency')],
  },
  {
    id: 'academic',
    fiction: false,
    extensions: RESEARCH,
    structure: null,
    sceneStructure: null,
    target: 80000,
    chapterWords: 6000,
    // Its chapters are the thesis’s own.
    parts: false,
    plugins: [official('zotero')],
  },
  // Scripts: written in Fountain, measured in pages.
  {
    id: 'feature-film',
    fiction: true,
    extensions: STORY,
    structure: 'save-the-cat',
    sceneStructure: null,
    target: 22000,
    chapterWords: 2800,
    // Acts, each a few sequences.
    parts: true,
    format: 'screenplay',
    pages: 110,
  },
  {
    id: 'tv-hour',
    fiction: true,
    extensions: STORY,
    structure: 'tv-hour',
    sceneStructure: null,
    target: 11000,
    chapterWords: 2200,
    // A teaser and five acts, each ending on an act out.
    parts: false,
    format: 'screenplay',
    pages: 55,
  },
  {
    id: 'half-hour',
    fiction: true,
    extensions: STORY,
    structure: 'half-hour',
    sceneStructure: null,
    target: 6000,
    chapterWords: 2000,
    parts: false,
    format: 'screenplay',
    pages: 30,
  },
  {
    id: 'one-act-play',
    fiction: true,
    extensions: STORY,
    structure: 'three-act',
    sceneStructure: null,
    target: 7000,
    chapterWords: 7000,
    // One act: its scenes follow each other with no break.
    parts: false,
    format: 'stage-play',
    pages: 35,
  },
  {
    id: 'full-length-play',
    fiction: true,
    extensions: STORY,
    structure: 'two-act-play',
    sceneStructure: null,
    target: 18000,
    chapterWords: 9000,
    // Two acts with an interval.
    parts: false,
    format: 'stage-play',
    pages: 90,
  },
]

export const genreDef = (id: string | null | undefined) =>
  id ? (GENRES.find((g) => g.id === id) ?? null) : null

/** How long a chapter runs when the book has no genre, in words. */
export const CHAPTER_WORDS_DEFAULT = 3500
/** Whether a book of no genre comes in parts: most novels don't. */
export const PARTS_DEFAULT = false

/** A book's length when nothing says it: its genre's target, else a novel's or a non-fiction book's. */
export function targetOf(b: Pick<BookSettings, 'fiction' | 'genre'>): number {
  return genreDef(b.genre)?.target ?? (b.fiction ? 80000 : 60000)
}

/** A chapter's words in a book of this genre. */
export const chapterWordsOf = (b: Pick<BookSettings, 'genre'>): number =>
  genreDef(b.genre)?.chapterWords ?? CHAPTER_WORDS_DEFAULT

/**
 * The lengths a writer picks from, in words: three around `base` (shorter, it, longer), rounded to
 * 5,000, and `current` when it is another (the template sentence, the outline card, With AI).
 */
export function lengthsAround(base: number, current?: number | null): number[] {
  const round = (x: number) => Math.max(5000, Math.round(x / 5000) * 5000)
  const all = [...new Set([round(base * 0.6), base, round(base * 1.4)])]
  if (current && !all.includes(current)) all.push(current)
  return all.sort((a, b) => a - b)
}

/** Extensions a new book starts with: its genre's, else fiction's or non-fiction's defaults. */
export function defaultExtensions(b: Pick<BookSettings, 'fiction' | 'genre'>): ExtensionId[] {
  const g = genreDef(b.genre)
  if (g) return [...g.extensions]
  return b.fiction ? [...STORY] : [...RESEARCH]
}

/**
 * The passes a new book starts with (picked: the genre makes them): the format's and fiction's
 * base passes, then the genre's own.
 */
export function startingPasses(
  b: Pick<BookSettings, 'format' | 'fiction' | 'genre'> & Partial<Pick<BookSettings, 'shape'>>,
): PassTemplate[] {
  const base: PassTemplate[] =
    b.format === 'poetry'
      ? ['sound', 'line', 'proof']
      : b.format === 'screenplay' || b.format === 'stage-play'
        ? ['structure', 'scene', 'dialogue', 'proof']
        : b.genre === 'memoir'
          ? ['structure', 'line', 'proof']
          : b.fiction
            ? b.shape === 'collection'
              ? // Short stories: each piece stands alone, so there is no book to structure.
                ['scene', 'character', 'dialogue', 'line', 'proof']
              : ['structure', 'scene', 'character', 'dialogue', 'line', 'proof']
            : b.shape === 'collection'
              ? // Essays, articles, a series of emails: each piece makes its own case.
                ['clarity', 'fact-check', 'line', 'proof']
              : ['structure', 'argument', 'clarity', 'fact-check', 'line', 'proof']
  const extra = genreDef(b.genre)?.pass
  if (!extra || base.includes(extra)) return base
  // The genre's pass goes before the sentence-level ones.
  const at = base.findIndex((x) => x === 'line' || x === 'proof')
  return at < 0 ? [...base, extra] : [...base.slice(0, at), extra, ...base.slice(at)]
}

// ---------------------------------------------------------------- reading a project

export type BookSource = {
  /** `carnet` for a Carnet (docs/specs/2026-12-06-carnet.md); absent for a book. */
  kind?: unknown
  format?: unknown
  fiction?: unknown
  genre?: unknown
  shape?: unknown
  audience?: unknown
  notebook?: unknown
}

const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T =>
  (list as readonly unknown[]).includes(v) ? (v as T) : d

/** A book's settings from its `project.json`, a series' `genre` filling in for none. */
export function bookOf(p: BookSource, series?: { genre?: unknown } | null): BookSettings {
  const genre =
    typeof p.genre === 'string' && p.genre
      ? p.genre
      : typeof series?.genre === 'string' && series.genre
        ? series.genre
        : null
  const g = genreDef(genre)
  const fiction = g ? g.fiction : p.fiction !== false
  return {
    format: pick(BOOK_FORMATS, p.format, 'prose'),
    fiction,
    genre,
    shape: pick(SHAPES, p.shape, 'book'),
    // Kept whatever the book is: one that turns fiction keeps its specialist readers.
    audience: isAudience(p.audience) ? p.audience : null,
    notebook: typeof p.notebook === 'string' && p.notebook.trim() ? p.notebook.trim() : null,
  }
}

/** What a book's settings save as, in `project.json`. Defaults are left out. */
export function bookData(b: BookSettings): Record<string, unknown> {
  return {
    format: b.format,
    fiction: b.fiction,
    genre: b.genre,
    shape: b.shape,
    ...(b.audience ? { audience: b.audience } : {}),
    ...(b.notebook ? { notebook: b.notebook } : {}),
  }
}

/**
 * The book's kind of project, for what still reads it (the lens's id, the root folder on disk,
 * the word for a unit): fiction is World, non-fiction is Research.
 */
export function typeOf(p: BookSource, series?: { genre?: unknown } | null): ProjectType {
  if (p.kind === 'carnet') return 'carnet'
  const b = bookOf(p, series)
  if (b.fiction) return b.shape === 'collection' ? 'short-stories' : 'novel'
  return b.genre === 'memoir' ? 'memoir' : 'non-fiction'
}

/** Settings for a book made the short way (an import, an agent, a test): fiction or not. */
export function bookFromType(t: ProjectType): BookSettings {
  // A Carnet has no book settings; these stand in where code asks anyway (fiction's words).
  return {
    format: 'prose',
    fiction: t === 'novel' || t === 'short-stories' || t === 'carnet',
    genre: t === 'memoir' ? 'memoir' : null,
    shape: t === 'short-stories' ? 'collection' : 'book',
    audience: null,
    notebook: null,
  }
}

/** The extensions on in a book: its own, and every one its series turned on. */
export function extensionsOn(
  p: { extensions?: unknown },
  series?: { extensions?: unknown } | null,
): ExtensionId[] {
  const own = Array.isArray(p.extensions) ? p.extensions.filter(isExtensionId) : []
  const shared = Array.isArray(series?.extensions) ? series.extensions.filter(isExtensionId) : []
  return EXTENSION_IDS.filter((id) => own.includes(id) || shared.includes(id))
}

/** Extensions the series turned on: a book shows them, and cannot turn them off. */
export function seriesExtensions(series?: { extensions?: unknown } | null): ExtensionId[] {
  return Array.isArray(series?.extensions) ? series.extensions.filter(isExtensionId) : []
}

/** The Notebook kinds a book shows, in book order, the core ones last. */
export function kindsOn(
  p: { extensions?: unknown; kind?: unknown },
  series?: { extensions?: unknown } | null,
): EntryKind[] {
  const on = extensionsOn(p, series)
  const kinds = EXTENSIONS.filter((e) => on.includes(e.id)).flatMap((e) => e.kinds)
  // A Carnet always has mind maps and diagrams: they do not wait for the extension there.
  if (p.kind === 'carnet') for (const k of CARNET_KINDS) if (!kinds.includes(k)) kinds.push(k)
  return [...kinds, ...CORE_KINDS]
}

/** The page kinds every Carnet has, whatever its extensions. */
export const CARNET_KINDS: readonly EntryKind[] = ['diagram', 'mindmap']

/** Whether one of Shiro's scene details shows in this book. */
export function detailOn(
  d: BuiltinDetail,
  p: { extensions?: unknown; structure?: unknown },
  series?: { extensions?: unknown } | null,
): boolean {
  if ((CORE_DETAILS as readonly string[]).includes(d)) return true
  const ext = extensionOfDetail(d)
  return ext ? extensionsOn(p, series).includes(ext) : true
}

/** Whether a Notebook view shows in this book. */
export function viewOn(
  v: NotebookView,
  p: { extensions?: unknown },
  series?: { extensions?: unknown } | null,
): boolean {
  const on = extensionsOn(p, series)
  return EXTENSIONS.some((e) => on.includes(e.id) && e.views.includes(v))
}

/** The Notebook's default name, by fiction; the interface translates it. */
export const defaultNotebook = (fiction: boolean): 'World' | 'Research' =>
  fiction ? 'World' : 'Research'

/**
 * The Notebook's folder on disk: `World` for fiction, `Research` for non-fiction, and the
 * project's own folder (`''`) for a Carnet, whose World is the whole project.
 */
export const notebookRoot = (p: BookSource, series?: { genre?: unknown } | null): WorldRoot =>
  p.kind === 'carnet' ? '' : bookOf(p, series).fiction ? 'World' : 'Research'

/** A book's Notebook folder, for code that only runs in a book (a Carnet has none of its own). */
export const bookNotebookRoot = (
  p: BookSource,
  series?: { genre?: unknown } | null,
): 'World' | 'Research' => (bookOf(p, series).fiction ? 'World' : 'Research')

/**
 * The story kinds a book shows (its extensions'), without pages of the writer's own (pictures,
 * diagrams, mind maps, whiteboards) or plain pages.
 */
export function entryKindsOn(
  p: { extensions?: unknown },
  series?: { extensions?: unknown } | null,
): EntryKind[] {
  const on = extensionsOn(p, series)
  return EXTENSIONS.filter((e) => on.includes(e.id))
    .flatMap((e) => e.kinds)
    .filter((k) => !isPageKind(k))
}

// ---------------------------------------------------------------- names

/** What the interface calls a scene: "section" outside fiction, unless the writer chose. */
export type SceneWord = 'scene' | 'section'
export const SCENE_WORDS: readonly SceneWord[] = ['scene', 'section']

/** What a book calls its chapters and scenes, and whether each is the writer's choice. */
export interface BookNames {
  /** The built-in word; 'chapter' when the writer gave their own (`ownWord`). */
  chapter: ChapterWord
  /**
   * The writer's own word for chapters ("Lesson", "Day", or "Day {n}" with the number inside),
   * in place of `chapter`; null for a built-in one.
   */
  ownWord: string | null
  scene: SceneWord
  /** How a new scene is named until the writer names it (`autoSceneNaming` unless chosen). */
  newScenes: SceneNaming
  /** Set by the writer, not by the book's settings. */
  own: { chapter: boolean; scene: boolean; newScenes: boolean }
}

/**
 * The words a book uses (`names` in `project.json`): the writer's, else what the book is. Chapters
 * that stand alone are stories in fiction, essays outside it, poems in poetry; scenes are
 * sections outside fiction. Shiro numbers the chapters it named with the word: "Story 3".
 */
export function bookNames(
  p: BookSource & { names?: unknown },
  series?: { genre?: unknown } | null,
): BookNames {
  const b = bookOf(p, series)
  const own = (p.names ?? {}) as { chapter?: unknown; scene?: unknown; newScenes?: unknown }
  const chapter = (CHAPTER_WORDS as readonly unknown[]).includes(own.chapter)
    ? (own.chapter as ChapterWord)
    : null
  const ownWord = !chapter ? ownChapterWord(own.chapter) : null
  const scene = (SCENE_WORDS as readonly unknown[]).includes(own.scene)
    ? (own.scene as SceneWord)
    : null
  const newScenes = (SCENE_NAMINGS as readonly unknown[]).includes(own.newScenes)
    ? (own.newScenes as SceneNaming)
    : null
  return {
    chapter: chapter ?? (ownWord ? 'chapter' : autoChapterWord(b)),
    ownWord,
    scene: scene ?? (b.fiction ? 'scene' : 'section'),
    newScenes: newScenes ?? autoSceneNaming(b),
    own: { chapter: !!chapter || !!ownWord, scene: !!scene, newScenes: !!newScenes },
  }
}

/**
 * A word of the writer's own for chapters, as saved: trimmed, at most 40 characters, holding `{n}`
 * at most once; null when it is none.
 */
export function ownChapterWord(w: unknown): string | null {
  if (typeof w !== 'string') return null
  const t = w.replace(/\s+/g, ' ').trim().slice(0, 40)
  if (!t || (CHAPTER_WORDS as readonly string[]).includes(t)) return null
  return (t.match(/\{n\}/g) ?? []).length > 1 ? null : t
}

/**
 * How a book's new scenes are named when the writer chose nothing
 * (docs/specs/2026-11-22-scene-names.md): prose fiction and memoir number them, as their scenes
 * are parted by breaks and carry no printed names; other books have their sections named.
 */
export function autoSceneNaming(
  b: Pick<BookSettings, 'format' | 'fiction' | 'genre'>,
): SceneNaming {
  return b.format === 'prose' && (b.fiction || b.genre === 'memoir') ? 'number' : 'title'
}

/** The chapter word a book's settings give: what `bookNames` uses when the writer chose none. */
export function autoChapterWord(
  b: Pick<BookSettings, 'shape' | 'fiction' | 'format'>,
): ChapterWord {
  if (b.shape !== 'collection') return 'chapter'
  if (b.format === 'poetry') return 'poem'
  return b.fiction ? 'story' : 'essay'
}
