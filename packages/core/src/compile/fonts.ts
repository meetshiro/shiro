/**
 * Fonts for exported books (docs/export-styles): the open-licence library Shiro bundles, the pairings
 * the Design tab offers, and fonts the writer imports into the project (`assets/fonts/`), which go
 * into the EPUB and the print PDF when their licence allows it.
 */
import type { VaultFs } from '../vault/fs'
import type { Book } from './ast'

/**
 * Whether a book is in a language. The CLI's and the server's build scripts run this file in Node
 * as it is, so it takes only types from other modules.
 */
const isIn = (book: Pick<Book, 'meta'>, language: 'hi' | 'ja') =>
  new RegExp(`^${language}(?![a-z])`, 'i').test(book.meta.language ?? '')

export type FontCategory = 'serif' | 'sans' | 'display'

/** One weight and slant of a family, as a file. */
export type FontFace = 'regular' | 'italic' | 'bold' | 'boldItalic'
export const FONT_FACES: readonly FontFace[] = ['regular', 'italic', 'bold', 'boldItalic']

export interface LibraryFont {
  /** The family name inside the files, which EPUB CSS, Typst and Word use. */
  family: string
  category: FontCategory
  /** The package the files come from (`@expo-google-fonts/<pkg>`), and each face's file in it. */
  pkg: string
  files: Partial<Record<FontFace, string>>
  /** Has true small capitals; without them Shiro draws them from capitals set smaller. */
  smallCaps: boolean
  /** A face made for another script, offered to books in that language. */
  script?: 'hi' | 'ja'
}

const face = (stem: string, weight: string) => `${weight}/${stem}_${weight}.ttf`
function lib(
  family: string,
  category: FontCategory,
  pkg: string,
  stem: string,
  weights: { bold?: string; italic?: boolean; boldItalic?: boolean },
  smallCaps = false,
): LibraryFont {
  const files: Partial<Record<FontFace, string>> = { regular: face(stem, '400Regular') }
  if (weights.italic !== false) files.italic = face(stem, '400Regular_Italic')
  if (weights.bold) files.bold = face(stem, weights.bold)
  if (weights.bold && weights.boldItalic !== false)
    files.boldItalic = face(stem, `${weights.bold}_Italic`)
  return { family, category, pkg, files, smallCaps }
}

const hindi = (
  family: string,
  category: FontCategory,
  pkg: string,
  weights: { bold?: string; italic?: boolean } = {},
): LibraryFont => ({
  ...lib(family, category, pkg, family.replace(/ /g, ''), {
    italic: false,
    boldItalic: false,
    ...weights,
  }),
  script: 'hi',
})
const HINDI_FAMILIES: readonly LibraryFont[] = [
  hindi('Tiro Devanagari Hindi', 'serif', 'tiro-devanagari-hindi', { italic: true }),
  hindi('Noto Serif Devanagari', 'serif', 'noto-serif-devanagari', { bold: '700Bold' }),
  hindi('Martel', 'serif', 'martel', { bold: '700Bold' }),
  hindi('Eczar', 'serif', 'eczar', { bold: '700Bold' }),
  hindi('Mukta', 'sans', 'mukta', { bold: '700Bold' }),
  hindi('Kalam', 'display', 'kalam', { bold: '700Bold' }),
  hindi('Rozha One', 'display', 'rozha-one'),
  hindi('Yatra One', 'display', 'yatra-one'),
]

/**
 * The library: about twenty families under the SIL Open Font License, each with Latin Extended
 * for French. The app fetches a family's files the first time a style uses it.
 */
export const FONT_LIBRARY: readonly LibraryFont[] = [
  lib('EB Garamond', 'serif', 'eb-garamond', 'EBGaramond', { bold: '600SemiBold' }, true),
  lib('Crimson Pro', 'serif', 'crimson-pro', 'CrimsonPro', { bold: '600SemiBold' }),
  lib('Libre Baskerville', 'serif', 'libre-baskerville', 'LibreBaskerville', { bold: '700Bold' }),
  lib('Lora', 'serif', 'lora', 'Lora', { bold: '700Bold' }),
  lib('Merriweather', 'serif', 'merriweather', 'Merriweather', { bold: '700Bold' }, true),
  lib('Source Serif 4', 'serif', 'source-serif-4', 'SourceSerif4', { bold: '600SemiBold' }, true),
  lib('Alegreya', 'serif', 'alegreya', 'Alegreya', { bold: '700Bold' }, true),
  lib('Spectral', 'serif', 'spectral', 'Spectral', { bold: '600SemiBold' }, true),
  lib('Literata', 'serif', 'literata', 'Literata', { bold: '600SemiBold' }, true),
  lib('Cardo', 'serif', 'cardo', 'Cardo', { bold: '700Bold', boldItalic: false }, true),
  lib('Libre Caslon Text', 'serif', 'libre-caslon-text', 'LibreCaslonText', {
    bold: '700Bold',
    boldItalic: false,
  }),
  lib(
    'Cormorant Garamond',
    'display',
    'cormorant-garamond',
    'CormorantGaramond',
    {
      bold: '600SemiBold',
    },
    true,
  ),
  lib(
    'Playfair Display',
    'display',
    'playfair-display',
    'PlayfairDisplay',
    { bold: '700Bold' },
    true,
  ),
  lib('Cinzel', 'display', 'cinzel', 'Cinzel', {
    bold: '700Bold',
    italic: false,
    boldItalic: false,
  }),
  lib('IM FELL English', 'display', 'im-fell-english', 'IMFellEnglish', {}),
  lib('Josefin Sans', 'sans', 'josefin-sans', 'JosefinSans', { bold: '600SemiBold' }),
  lib('Raleway', 'sans', 'raleway', 'Raleway', { bold: '600SemiBold' }, true),
  lib('Montserrat', 'sans', 'montserrat', 'Montserrat', { bold: '600SemiBold' }, true),
  lib('Oswald', 'sans', 'oswald', 'Oswald', {
    bold: '600SemiBold',
    italic: false,
    boldItalic: false,
  }),
  lib('Source Sans 3', 'sans', 'source-sans-3', 'SourceSans3', { bold: '600SemiBold' }, true),
  lib('Lato', 'sans', 'lato', 'Lato', { bold: '700Bold' }),
  // Kanji and kana for Japanese print: the app carries it, since a PDF has no device's fonts to
  // fall back on. It has no slanted face, and bold is drawn from the regular one.
  {
    ...lib('Shippori Mincho', 'serif', 'shippori-mincho', 'ShipporiMincho', { italic: false }),
    script: 'ja',
  },
  // Devanagari, each with Latin letters of its own.
  ...HINDI_FAMILIES,
  // The typewriter face of scripts (docs/script): industry pages are set in a Courier.
  lib('Courier Prime', 'serif', 'courier-prime', 'CourierPrime', { bold: '700Bold' }),
]

/** The face Japanese is printed in. */
export const PRINT_JAPANESE = 'Shippori Mincho'

/** Whether a book prints kanji or kana: a Japanese one, or one that quotes a word of it. */
export const hasJapanese = (book: Pick<Book, 'meta' | 'sections'>): boolean =>
  isIn(book, 'ja') ||
  /[\u3041-\u30ff\u4e00-\u9fff]/.test(JSON.stringify([book.meta.title, book.sections]))

/** Whether a book prints Devanagari: a Hindi one, or one that quotes a word of it. */
export const hasDevanagari = (book: Pick<Book, 'meta' | 'sections'>): boolean =>
  isIn(book, 'hi') || /[\u0900-\u097f]/.test(JSON.stringify([book.meta.title, book.sections]))

/** The face scripts are printed in. */
export const SCRIPT_FONT = 'Courier Prime'

export const libraryFont = (family: string) =>
  FONT_LIBRARY.find((f) => f.family.toLowerCase() === family.toLowerCase())

/** A heading face and a body face that read well together, named for the books they suit. */
export interface FontPairing {
  id: string
  heading: string
  body: string
}

export const FONT_PAIRINGS: readonly FontPairing[] = [
  { id: 'garamond', heading: 'EB Garamond', body: 'EB Garamond' },
  { id: 'cormorant-crimson', heading: 'Cormorant Garamond', body: 'Crimson Pro' },
  { id: 'josefin-baskerville', heading: 'Josefin Sans', body: 'Libre Baskerville' },
  { id: 'playfair-lora', heading: 'Playfair Display', body: 'Lora' },
  { id: 'cinzel-alegreya', heading: 'Cinzel', body: 'Alegreya' },
  { id: 'spectral', heading: 'Spectral', body: 'Spectral' },
  { id: 'oswald-source', heading: 'Oswald', body: 'Source Serif 4' },
  { id: 'fell-cardo', heading: 'IM FELL English', body: 'Cardo' },
  { id: 'raleway-merriweather', heading: 'Raleway', body: 'Merriweather' },
  { id: 'montserrat-literata', heading: 'Montserrat', body: 'Literata' },
  { id: 'caslon', heading: 'Libre Caslon Text', body: 'Libre Caslon Text' },
  { id: 'source', heading: 'Source Sans 3', body: 'Source Serif 4' },
  { id: 'lato-lora', heading: 'Lato', body: 'Lora' },
]

// ---------------------------------------------------------------- reading font files

/** What a font's licence lets a book do with it (the OS/2 table's `fsType`). */
export type Embedding = 'installable' | 'editable' | 'print' | 'restricted'

export interface FontInfo {
  family: string
  /** "Regular", "Bold Italic". */
  subfamily: string
  weight: number
  italic: boolean
  embedding: Embedding
  smallCaps: boolean
  format: 'ttf' | 'otf'
}

const tag = (b: DataView, at: number) =>
  String.fromCharCode(b.getUint8(at), b.getUint8(at + 1), b.getUint8(at + 2), b.getUint8(at + 3))

/** Reads a TrueType or OpenType file's names, weight, slant and embedding rights. Null if not one. */
export function fontInfo(data: Uint8Array): FontInfo | null {
  if (data.length < 12) return null
  const b = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const version = b.getUint32(0)
  if (version !== 0x00010000 && version !== 0x4f54544f && tag(b, 0) !== 'true') return null
  const count = b.getUint16(4)
  const tables = new Map<string, { at: number; length: number }>()
  for (let i = 0; i < count; i++) {
    const r = 12 + i * 16
    if (r + 16 > data.length) return null
    tables.set(tag(b, r), { at: b.getUint32(r + 8), length: b.getUint32(r + 12) })
  }
  const name = tables.get('name')
  if (!name || name.at + 6 > data.length) return null
  const names = new Map<number, string>()
  const n = b.getUint16(name.at + 2)
  const strings = name.at + b.getUint16(name.at + 4)
  for (let i = 0; i < n; i++) {
    const r = name.at + 6 + i * 12
    if (r + 12 > data.length) break
    const platform = b.getUint16(r)
    const id = b.getUint16(r + 6)
    const len = b.getUint16(r + 8)
    const off = strings + b.getUint16(r + 10)
    if (off + len > data.length) continue
    let s = ''
    if (platform === 3 || platform === 0) {
      for (let j = 0; j + 1 < len; j += 2) s += String.fromCharCode(b.getUint16(off + j))
      // Windows names win over Macintosh ones.
      names.set(id, s)
    } else if (platform === 1 && !names.has(id)) {
      for (let j = 0; j < len; j++) s += String.fromCharCode(b.getUint8(off + j))
      names.set(id, s)
    }
  }
  const family = (names.get(16) ?? names.get(1) ?? '').trim()
  if (!family) return null
  const subfamily = (names.get(17) ?? names.get(2) ?? 'Regular').trim()
  let weight = 400
  let italic = /italic|oblique/i.test(subfamily)
  let embedding: Embedding = 'installable'
  const os2 = tables.get('OS/2')
  if (os2 && os2.at + 64 <= data.length) {
    weight = b.getUint16(os2.at + 4)
    const fsType = b.getUint16(os2.at + 8)
    embedding =
      fsType & 0x0008
        ? 'editable'
        : fsType & 0x0004
          ? 'print'
          : fsType & 0x0002
            ? 'restricted'
            : 'installable'
    italic = italic || !!(b.getUint16(os2.at + 62) & 1)
  }
  let smallCaps = false
  const gsub = tables.get('GSUB')
  if (gsub && gsub.at + 10 <= data.length) {
    const list = gsub.at + b.getUint16(gsub.at + 6)
    if (list + 2 <= data.length) {
      const features = b.getUint16(list)
      for (let i = 0; i < features; i++) {
        const r = list + 2 + i * 6
        if (r + 6 > data.length) break
        if (tag(b, r) === 'smcp') smallCaps = true
      }
    }
  }
  return {
    family,
    subfamily,
    weight,
    italic,
    embedding,
    smallCaps,
    format: version === 0x4f54544f ? 'otf' : 'ttf',
  }
}

/** Which face a file is: regular, italic, bold or bold italic. */
export function faceOf(info: Pick<FontInfo, 'weight' | 'italic'>): FontFace {
  const bold = info.weight >= 600
  return bold ? (info.italic ? 'boldItalic' : 'bold') : info.italic ? 'italic' : 'regular'
}

/** A book may carry the font: in the EPUB (installable or editable) or in print (also print). */
export const embeds = (e: Embedding, where: 'epub' | 'pdf') =>
  e === 'installable' || e === 'editable' || (where === 'pdf' && e === 'print')

// ---------------------------------------------------------------- the project's own fonts

/** Where imported fonts live in the project; they travel with it, to co-authors and devices. */
export const PROJECT_FONTS = 'assets/fonts'

export interface ProjectFont extends FontInfo {
  path: string
}

/** The fonts the writer imported into the project, read from their files. */
export async function projectFonts(fs: VaultFs): Promise<ProjectFont[]> {
  if (!(await fs.exists(PROJECT_FONTS).catch(() => false))) return []
  const out: ProjectFont[] = []
  const list = await fs.list(PROJECT_FONTS).catch(() => [])
  for (const e of list) {
    const path = `${PROJECT_FONTS}/${e.name}`
    if (e.kind === 'dir' || !/\.(ttf|otf)$/i.test(e.name)) continue
    try {
      const info = fontInfo(await fs.readBytes(path))
      if (info) out.push({ ...info, path })
    } catch {
      // Unreadable: left out.
    }
  }
  return out.sort((a, b) => a.family.localeCompare(b.family) || a.weight - b.weight)
}

/** One family's files, by face, as bytes. */
export type FontFiles = Partial<Record<FontFace, { data: Uint8Array; format: 'ttf' | 'otf' }>>

/**
 * Where a compile gets a family's files: the library (from the app's assets, or the CLI's
 * packages) and the project's imported fonts. Null when the family is neither.
 */
export type FontSource = (family: string) => Promise<FontFiles | null>

/** A source for the project's imported fonts, tried after `library`. */
export function withProjectFonts(fs: VaultFs, library?: FontSource): FontSource {
  let mine: Promise<ProjectFont[]> | null = null
  return async (family) => {
    const fromLibrary = libraryFont(family) && library ? await library(family) : null
    if (fromLibrary) return fromLibrary
    mine ??= projectFonts(fs)
    const files = (await mine).filter((f) => f.family.toLowerCase() === family.toLowerCase())
    if (!files.length) return null
    const out: FontFiles = {}
    for (const f of files) {
      const k = faceOf(f)
      if (out[k]) continue
      out[k] = { data: await fs.readBytes(f.path), format: f.format }
    }
    return out
  }
}
