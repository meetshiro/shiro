/**
 * Compile settings and the shipped presets (spec section 11). A preset is a complete set of
 * settings; the writer's changes to one are saved in `.shiro/compile/<preset>.json`. Each preset
 * follows English or French conventions from the project's language.
 */

export type Format = 'epub' | 'pdf' | 'docx' | 'md' | 'txt' | 'html' | 'fdx' | 'fountain'
export const FORMATS: readonly Format[] = [
  'epub',
  'pdf',
  'docx',
  'md',
  'html',
  'txt',
  'fdx',
  'fountain',
]

export type PresetId =
  | 'kdp-ebook'
  | 'kdp-paperback'
  | 'kdp-hardcover'
  | 'ebook'
  | 'print-5.5x8.5'
  | 'print-6x9'
  | 'manuscript'
  | 'large-print'
  | 'markdown'
  | 'script-pdf'
  | 'final-draft'
  | 'fountain'
  | 'script-word'

/** A prose book's shipped editions. */
export const BOOK_PRESETS: readonly PresetId[] = [
  'kdp-ebook',
  'kdp-paperback',
  'kdp-hardcover',
  'ebook',
  'print-5.5x8.5',
  'print-6x9',
  'manuscript',
  'large-print',
  'markdown',
]

/**
 * A screenplay's or a stage play's (docs/script): industry pages as PDF, Final Draft, Fountain,
 * and Word with script styles.
 */
export const SCRIPT_PRESETS: readonly PresetId[] = [
  'script-pdf',
  'final-draft',
  'fountain',
  'script-word',
]

export const PRESETS: readonly PresetId[] = [...BOOK_PRESETS, ...SCRIPT_PRESETS]

export type TrimId =
  '5x8' | '5.25x8' | '5.5x8.5' | '6x9' | '6.14x9.21' | 'a5' | 'bunko' | 'b6' | 'shiroku'

/** Page sizes in inches. */
export const TRIMS: Record<TrimId, { w: number; h: number }> = {
  '5x8': { w: 5, h: 8 },
  '5.25x8': { w: 5.25, h: 8 },
  '5.5x8.5': { w: 5.5, h: 8.5 },
  '6x9': { w: 6, h: 9 },
  '6.14x9.21': { w: 6.14, h: 9.21 },
  a5: { w: 5.83, h: 8.27 },
  // Japanese books: the pocket size (105 by 148 mm), B6 (128 by 182) and the novel's (127 by 188).
  bunko: { w: 4.13, h: 5.83 },
  b6: { w: 5.04, h: 7.17 },
  shiroku: { w: 5, h: 7.4 },
}

/** The sizes offered for Japanese books only. */
export const JAPANESE_TRIMS: readonly TrimId[] = ['bunko', 'b6', 'shiroku']

/** Trim sizes Amazon KDP prints for each binding. */
export const KDP_TRIMS: Record<'paperback' | 'hardcover', TrimId[]> = {
  paperback: ['5x8', '5.25x8', '5.5x8.5', '6x9', '6.14x9.21', 'a5'],
  hardcover: ['5.5x8.5', '6x9', '6.14x9.21'],
}

export type Numbering = 'word' | 'number' | 'roman' | 'none'
export type NotePlacement = 'footnotes' | 'chapter' | 'book'

export interface CompileSettings {
  preset: PresetId
  format: Format
  /** Print. */
  trim: TrimId
  bleed: boolean
  /** Body text size in points, and line spacing as a multiple of it. */
  fontSize: number
  leading: number
  numbering: Numbering
  /** Print the chapter's title under its number. */
  chapterTitles: boolean
  /** The line between scenes: a glyph, or empty for a blank line. */
  sceneBreak: string
  dropCaps: boolean
  /** The first words of a chapter in small capitals. */
  smallCaps: boolean
  /** Chapters open on right-hand pages (print). */
  recto: boolean
  /** Author on left pages and title on right pages (print). */
  headers: boolean
  front: {
    title: boolean
    copyright: boolean
    dedication: boolean
    epigraph: boolean
    toc: boolean
  }
  back: {
    alsoBy: boolean
    readingOrder: boolean
    about: boolean
    newsletter: boolean
    /** The next book of the series: its title, description and where to get it. */
    teaser?: boolean
  }
  /** The book's pages (pages.ts) this edition leaves out, by id: listed in the book, not printed. */
  skipPages?: string[]
  /** Contents at the end of the book, as French print books do. */
  tocAtEnd: boolean
  notes: NotePlacement
  bibliography: boolean
  /**
   * Print: an index at the back, with page numbers, of the terms marked in the text
   * (`%%index: Term%%`).
   */
  index: boolean
  /** The index also takes the People, Organisations and Ideas wherever the text names them. */
  indexEntries: boolean
  /**
   * Japanese: lines run down the page and pages turn from right to left (EPUB, Word, print, web
   * page). Only a Japanese book's presets have it.
   */
  vertical?: boolean
  /**
   * Japanese manuscripts: the page as a grid, characters to a line and lines to a page, as each
   * prize sets it (40 by 40, 42 by 34...).
   */
  grid?: { chars: number; lines: number }
  /** Adds the AI disclosure line to the copyright page. */
  aiDisclosure: boolean
  /** Standard manuscript format for agents and editors (Word). */
  manuscript: boolean
  /**
   * Industry script pages (docs/script): Courier 12, script margins, 55 lines a page, (MORE) and
   * (CONT'D), for PDF and Word. Final Draft and Fountain are always scripts.
   */
  script?: boolean
  /**
   * Word: suggestions in the text (CriticMarkup) as tracked changes and its notes as comments,
   * for an editor to accept, reject and answer in Word.
   */
  trackChanges?: boolean
  /**
   * Folders and scenes left out of this compile: a scene by its id, a chapter or part by its
   * stable id (`Vault.folderId`). A folder's own id is its path, which changes whenever a chapter
   * is added, moved or renamed; lists saved before name folders that way, and still match while
   * the path is the same (`leftOut`).
   */
  exclude: string[]
  /**
   * Scene alternatives (docs/alternatives): the name of the ones this compile prefers, any case;
   * a scene without one by that name takes the one in the book. Empty: the one in the book.
   */
  alternatives: string
  /** The export style the edition is dressed in (styles.ts): its id. */
  style: string
}

const BASE: Omit<CompileSettings, 'preset' | 'format'> = {
  trim: '5.5x8.5',
  bleed: false,
  fontSize: 11,
  leading: 1.35,
  numbering: 'word',
  chapterTitles: true,
  sceneBreak: '* * *',
  dropCaps: false,
  smallCaps: true,
  recto: true,
  headers: true,
  front: { title: true, copyright: true, dedication: true, epigraph: true, toc: true },
  back: { alsoBy: true, readingOrder: true, about: true, newsletter: true },
  tocAtEnd: false,
  notes: 'footnotes',
  bibliography: true,
  index: true,
  indexEntries: false,
  aiDisclosure: false,
  manuscript: false,
  exclude: [],
  skipPages: [],
  alternatives: '',
  style: 'classic',
}

/** The settings of a shipped preset, in the conventions of the book's language. */
export function presetSettings(
  id: PresetId,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): CompileSettings {
  const s: CompileSettings = structuredClone({ ...BASE, preset: id, format: 'pdf' })
  if (lang === 'fr') {
    s.numbering = 'number'
    s.sceneBreak = '*'
    s.tocAtEnd = true
  }
  // German and Spanish books number their chapters in figures: "Kapitel 3", "Capítulo 3".
  if (lang === 'de' || lang === 'es') s.numbering = 'number'
  // Japanese novels run down the page, with neither drop caps nor small capitals.
  if (lang === 'ja') {
    s.vertical = true
    s.sceneBreak = '＊'
    s.smallCaps = false
    s.leading = 1.7
    s.fontSize = 9.5
  }
  // Devanagari has no capitals, and its vowel signs need room above and below the line.
  if (lang === 'hi') {
    s.numbering = 'number'
    s.smallCaps = false
    s.leading = 1.5
    s.fontSize = 11.5
  }
  switch (id) {
    case 'kdp-ebook':
    case 'ebook':
      s.format = 'epub'
      s.notes = 'chapter'
      s.recto = false
      s.headers = false
      // Ebook contents go first: readers and stores expect it there.
      s.tocAtEnd = false
      s.front.toc = true
      break
    case 'kdp-paperback':
      s.trim = '5.5x8.5'
      break
    case 'kdp-hardcover':
      s.trim = '6x9'
      if (lang !== 'ja') s.fontSize = 11.5
      break
    case 'print-5.5x8.5':
      s.trim = '5.5x8.5'
      break
    case 'print-6x9':
      s.trim = '6x9'
      if (lang !== 'ja') s.fontSize = 11.5
      break
    case 'large-print':
      s.trim = '6x9'
      s.fontSize = 16
      if (lang !== 'ja') s.leading = 1.4
      s.smallCaps = false
      break
    case 'manuscript':
      s.format = 'docx'
      s.manuscript = true
      s.fontSize = 12
      s.leading = 2
      s.numbering = 'number'
      s.sceneBreak = '#'
      s.smallCaps = false
      s.front = { title: true, copyright: false, dedication: false, epigraph: false, toc: false }
      s.back = { alsoBy: false, readingOrder: false, about: false, newsletter: false }
      s.headers = true
      s.recto = false
      if (lang === 'ja') {
        s.grid = { chars: 40, lines: 40 }
        s.sceneBreak = '＊'
      }
      break
    case 'script-pdf':
    case 'script-word':
    case 'final-draft':
    case 'fountain':
      s.format =
        id === 'script-pdf'
          ? 'pdf'
          : id === 'script-word'
            ? 'docx'
            : id === 'final-draft'
              ? 'fdx'
              : 'fountain'
      s.script = true
      if (s.vertical) s.vertical = false
      s.fontSize = 12
      s.leading = 1
      s.front = { title: true, copyright: false, dedication: false, epigraph: false, toc: false }
      s.back = { alsoBy: false, readingOrder: false, about: false, newsletter: false }
      s.notes = 'book'
      s.index = false
      s.bibliography = false
      s.headers = false
      s.recto = false
      break
    case 'markdown':
      s.format = 'md'
      if (s.vertical) s.vertical = false
      s.front = { title: true, copyright: false, dedication: true, epigraph: true, toc: false }
      s.back = { alsoBy: false, readingOrder: false, about: false, newsletter: false }
      s.notes = 'book'
      break
  }
  return s
}

/** Merges saved changes over a preset's settings; unknown or missing keys keep the preset's. */
export function withSaved(base: CompileSettings, saved: unknown): CompileSettings {
  if (!saved || typeof saved !== 'object') return base
  const out = structuredClone(base) as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
    if (!(k in out) || v === undefined) continue
    const cur = out[k]
    if (cur && typeof cur === 'object' && !Array.isArray(cur) && v && typeof v === 'object')
      out[k] = { ...(cur as object), ...(v as object) }
    else if (typeof cur === typeof v || Array.isArray(cur)) out[k] = v
  }
  return out as unknown as CompileSettings
}

export function isPrint(s: CompileSettings): boolean {
  return s.format === 'pdf'
}

/** KDP's minimum inside margin (gutter) in inches for a page count. */
export function kdpGutter(pages: number): number {
  if (pages <= 150) return 0.375
  if (pages <= 300) return 0.5
  if (pages <= 500) return 0.625
  if (pages <= 700) return 0.75
  return 0.875
}

/** KDP's minimum outside, top and bottom margin in inches. */
export function kdpOutside(bleed: boolean): number {
  return bleed ? 0.375 : 0.25
}

export interface Margins {
  inside: number
  outside: number
  top: number
  bottom: number
}

/**
 * Page margins in inches for a trim size and page count: a book designer's proportions, never
 * below KDP's minimums (so the KDP presets always pass the print checks).
 */
export function marginsFor(trim: TrimId, pages: number, bleed: boolean): Margins {
  const { w, h } = TRIMS[trim]
  // A pocket book has no room for three quarters of an inch.
  const ends = Math.min(0.75, Math.round(h * 0.1 * 100) / 100)
  const outside = Math.max(kdpOutside(bleed), Math.round(w * 0.11 * 100) / 100)
  const inside = Math.max(kdpGutter(pages) + 0.25, outside + 0.125)
  return { inside, outside, top: ends, bottom: ends }
}

/** The PDF page size in inches: bleed adds 0.125 in on the outside, top and bottom. */
export function pageSize(trim: TrimId, bleed: boolean): { w: number; h: number } {
  const t = TRIMS[trim]
  return bleed ? { w: t.w + 0.125, h: t.h + 0.25 } : t
}

/** Pages KDP prints in each binding. */
export const KDP_PAGES = { paperback: { min: 24, max: 828 }, hardcover: { min: 75, max: 550 } }

/** A first guess at the page count, to pick the gutter before the first layout. */
export function estimatePages(words: number, s: CompileSettings): number {
  const t = TRIMS[s.trim]
  const area = (t.w - 1.25) * (t.h - 1.5)
  const perPage = (area * 10 * (11 / s.fontSize) ** 2) / (s.leading / 1.35)
  return Math.max(1, Math.ceil(words / perPage))
}

/** Whether a compile's `exclude` leaves this folder or scene out. */
export function leftOut(
  exclude: ReadonlySet<string>,
  n: { id: string; folderId?: string },
): boolean {
  return exclude.has(n.id) || (!!n.folderId && exclude.has(n.folderId))
}
