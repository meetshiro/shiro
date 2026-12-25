/**
 * Export styles (docs/export-styles): how a book looks, apart from what goes in it. A style holds
 * the fonts, the chapter opening, the scene-break ornament, an image above every chapter, drop caps
 * and small capitals, and the fine settings of each element (the theme builder). Editions pick a
 * style, so the ebook and the paperback match. Shiro ships a few; the writer's own live in the
 * book (`.shiro/styles/<id>.json`) or in the series' folder, where every book of the series uses
 * them.
 */
import type { VaultFs } from '../vault/fs'
import { libraryFont } from './fonts'
import { ornamentById, type Ornament } from './ornaments'
import type { CompileSettings } from './presets'

/** How a chapter opens: the layout of its number, title, image and ornament. */
export type OpeningId =
  'classic' | 'number' | 'flush' | 'band' | 'ornament' | 'rule' | 'sink' | 'title'
export const OPENINGS: readonly OpeningId[] = [
  'classic',
  'number',
  'flush',
  'band',
  'ornament',
  'rule',
  'sink',
  'title',
]

/** The parts of the page a style sets one by one (the theme builder). */
export type ElementId =
  'label' | 'title' | 'part' | 'opening' | 'body' | 'break' | 'quote' | 'subhead'
export const ELEMENTS: readonly ElementId[] = [
  'label',
  'title',
  'part',
  'opening',
  'body',
  'break',
  'quote',
  'subhead',
]

export type TextCase = 'normal' | 'upper' | 'small-caps'
export type TextAlign = 'left' | 'center' | 'right' | 'justify'

export interface ElementStyle {
  /** `heading`, `body`, or a family. */
  font?: string
  /** Relative to the body text (1 is the body's size). */
  size?: number
  align?: TextAlign
  case?: TextCase
  italic?: boolean
  bold?: boolean
  /** Letter spacing, in em. */
  tracking?: number
  /** Space before and after, in lines of body text. */
  above?: number
  below?: number
  /** The body's first-line indent, in em. */
  indent?: number
}

export interface ExportStyle {
  id: string
  name: string
  fonts: { heading: string; body: string }
  opening: OpeningId
  /** A bundled ornament's id, or an image in the project, for the line between scenes. */
  ornament?: string
  /** Text for the line between scenes when there is no ornament ("* * *"); empty: a blank line. */
  sceneBreak?: string
  /** An image in the project above every chapter's heading (a chapter's own image wins). */
  headingImage?: string
  dropCaps?: boolean
  smallCaps?: boolean
  elements?: Partial<Record<ElementId, ElementStyle>>
  /** Installed from the gallery: the listing and its version. */
  gallery?: { listing: string; version: number }
}

/** Where a style comes from: shipped with Shiro, this book, or the series. */
export type StyleHome = 'builtin' | 'book' | 'series'
export interface StyleEntry {
  style: ExportStyle
  home: StyleHome
}

/** Paths in a series style point into the series' folder. */
export const SERIES_PATH = 'series:'

/** The style every edition starts with: Shiro's own book face and today's chapter openings. */
export const DEFAULT_STYLE = 'classic'

export const BUILTIN_STYLES: readonly ExportStyle[] = [
  {
    id: 'classic',
    name: 'Classic',
    fonts: { heading: 'EB Garamond', body: 'EB Garamond' },
    opening: 'classic',
  },
  {
    id: 'hearth',
    name: 'Hearth',
    fonts: { heading: 'Cormorant Garamond', body: 'Crimson Pro' },
    opening: 'ornament',
    ornament: 'fleuron',
    dropCaps: true,
    smallCaps: true,
  },
  {
    id: 'modern',
    name: 'Modern',
    fonts: { heading: 'Josefin Sans', body: 'Libre Baskerville' },
    opening: 'number',
    ornament: 'dots',
    smallCaps: false,
    elements: { body: { size: 0.95 } },
  },
  {
    id: 'romance',
    name: 'Romance',
    fonts: { heading: 'Playfair Display', body: 'Lora' },
    opening: 'sink',
    ornament: 'vine',
    smallCaps: true,
  },
  {
    id: 'fantasy',
    name: 'Fantasy',
    fonts: { heading: 'Cinzel', body: 'Alegreya' },
    opening: 'rule',
    ornament: 'diamonds',
    dropCaps: true,
    smallCaps: true,
  },
  {
    id: 'thriller',
    name: 'Thriller',
    fonts: { heading: 'Oswald', body: 'Source Serif 4' },
    opening: 'flush',
    ornament: 'bar',
    smallCaps: false,
    elements: { title: { case: 'upper', tracking: 0.04 } },
  },
  {
    id: 'literary',
    name: 'Literary',
    fonts: { heading: 'Spectral', body: 'Spectral' },
    opening: 'title',
    ornament: 'asterism',
    smallCaps: true,
  },
]

export const builtinStyle = (id: string) => BUILTIN_STYLES.find((s) => s.id === id)

/** What an opening sets out: its elements, how far down the page it starts, and its extras. */
export interface OpeningSpec {
  label: ElementStyle
  title: ElementStyle
  /** The chapter's number printed as a figure ("7"), as the label, or not at all. */
  labelText: 'label' | 'number' | 'none'
  /** How far down the first page the heading starts, as a share of the page (print). */
  drop: number
  /** A thin line between the number and the title. */
  rule: boolean
  /** The scene-break ornament above the number. */
  ornament: boolean
  /** The heading image as a band across the top of the page. */
  band: boolean
}

const OPENING_SPECS: Record<OpeningId, OpeningSpec> = {
  classic: {
    label: { size: 1, tracking: 0.08, align: 'center', below: 0.4 },
    title: { size: 1.5, align: 'center', below: 2 },
    labelText: 'label',
    drop: 0.18,
    rule: false,
    ornament: false,
    band: false,
  },
  number: {
    label: { size: 3.2, align: 'center', below: 0.3 },
    title: { size: 1.25, italic: true, align: 'center', below: 2.2 },
    labelText: 'number',
    drop: 0.16,
    rule: false,
    ornament: false,
    band: false,
  },
  flush: {
    label: { size: 0.8, case: 'upper', tracking: 0.16, align: 'left', below: 0.5 },
    title: { size: 1.7, align: 'left', below: 2 },
    labelText: 'label',
    drop: 0.14,
    rule: false,
    ornament: false,
    band: false,
  },
  band: {
    label: { size: 0.9, case: 'upper', tracking: 0.12, align: 'center', below: 0.4 },
    title: { size: 1.5, align: 'center', below: 2 },
    labelText: 'label',
    drop: 0.04,
    rule: false,
    ornament: false,
    band: true,
  },
  ornament: {
    label: { size: 1, tracking: 0.08, align: 'center', below: 0.4 },
    title: { size: 1.5, italic: true, align: 'center', below: 2 },
    labelText: 'label',
    drop: 0.16,
    rule: false,
    ornament: true,
    band: false,
  },
  rule: {
    label: { size: 0.85, case: 'upper', tracking: 0.22, align: 'center', below: 0.6 },
    title: { size: 1.6, align: 'center', below: 2 },
    labelText: 'label',
    drop: 0.18,
    rule: true,
    ornament: false,
    band: false,
  },
  sink: {
    label: { size: 0.9, case: 'small-caps', tracking: 0.1, align: 'center', below: 0.6 },
    title: { size: 1.9, italic: true, align: 'center', below: 2.4 },
    labelText: 'label',
    drop: 0.32,
    rule: false,
    ornament: false,
    band: false,
  },
  title: {
    label: { size: 1, align: 'center' },
    title: { size: 1.8, align: 'center', below: 2.2 },
    labelText: 'none',
    drop: 0.2,
    rule: false,
    ornament: false,
    band: false,
  },
}

const BASE_ELEMENTS: Record<ElementId, ElementStyle> = {
  label: { font: 'heading' },
  title: { font: 'heading' },
  part: { font: 'heading', size: 1.6, align: 'center' },
  opening: { case: 'small-caps' },
  body: { font: 'body', size: 1, align: 'justify', indent: 1.2 },
  break: { size: 1, align: 'center', above: 1, below: 1 },
  quote: { size: 1 },
  subhead: { font: 'heading', size: 1.15, align: 'center' },
}

/** A style worked out for the renderers: every element's settings, fonts named, ornament found. */
export interface Design {
  style: ExportStyle
  fonts: { heading: string; body: string }
  opening: OpeningSpec
  elements: Record<ElementId, ElementStyle>
  /** A bundled ornament, or the path of the writer's image. */
  ornament: Ornament | { src: string } | null
  headingImage: string | null
  /** The families the book uses, for embedding. */
  families: string[]
}

/** The family an element is set in. */
export function familyOf(d: Design, el: ElementStyle): string {
  const f = el.font ?? 'body'
  return f === 'heading' ? d.fonts.heading : f === 'body' ? d.fonts.body : f
}

/** True when a family has its own small capitals (else they are drawn from capitals). */
export function hasSmallCaps(family: string): boolean {
  return libraryFont(family)?.smallCaps ?? false
}

/** Merges element settings: later ones win, field by field. */
const merge = (...xs: (ElementStyle | undefined)[]): ElementStyle =>
  Object.assign({}, ...xs.filter(Boolean))

/**
 * Works out a style for the renderers. Shiro's Classic style gives no design: the book prints as
 * it always has, with no fonts embedded in the ebook.
 */
export function designOf(style: ExportStyle | null | undefined): Design | undefined {
  if (!style) return undefined
  const builtin = builtinStyle(style.id)
  if (builtin && style.id === DEFAULT_STYLE && JSON.stringify(builtin) === JSON.stringify(style))
    return undefined
  const opening = OPENING_SPECS[style.opening] ?? OPENING_SPECS.classic
  const own = style.elements ?? {}
  const elements = {} as Record<ElementId, ElementStyle>
  for (const id of ELEMENTS) {
    const base =
      id === 'label'
        ? merge(BASE_ELEMENTS.label, opening.label)
        : id === 'title'
          ? merge(BASE_ELEMENTS.title, opening.title)
          : BASE_ELEMENTS[id]
    elements[id] = merge(base, own[id])
  }
  const o = style.ornament
  const ornament = o ? (ornamentById(o) ?? (/[/.]/.test(o) ? { src: o } : null)) : null
  const d: Design = {
    style,
    fonts: { heading: style.fonts.heading, body: style.fonts.body },
    opening,
    elements,
    ornament,
    headingImage: style.headingImage ?? null,
    families: [],
  }
  d.families = [...new Set(ELEMENTS.map((id) => familyOf(d, elements[id])))]
  return d
}

/** An edition's settings with what its style decides: drop caps, small capitals, scene breaks. */
export function withStyle(
  s: CompileSettings,
  style: ExportStyle | null | undefined,
): CompileSettings {
  if (!style) return s
  return {
    ...s,
    style: style.id,
    ...(style.dropCaps !== undefined ? { dropCaps: style.dropCaps } : {}),
    ...(style.smallCaps !== undefined ? { smallCaps: style.smallCaps } : {}),
    ...(style.sceneBreak !== undefined ? { sceneBreak: style.sceneBreak } : {}),
    // An ornament stands for the scene break: a glyph keeps its place in text formats.
    ...(style.ornament && ornamentById(style.ornament)
      ? { sceneBreak: ornamentById(style.ornament)!.glyph }
      : {}),
  }
}

/** The text marks offered for the line between scenes, besides the ornaments; '' is a blank line. */
export const TEXT_BREAKS: readonly string[] = ['* * *', '⁂', '*', '#', '~', '']

/** What the line between scenes shows: a bundled ornament, a picture in the project, or text. */
export type BreakLook =
  | { kind: 'ornament'; ornament: Ornament }
  | { kind: 'image'; src: string }
  | { kind: 'text'; text: string }

/**
 * The line between scenes for a style and an edition's own scene break, as the renderers draw it:
 * the style's ornament wins, then the style's text, then the edition's. Text '' is a blank line.
 */
export function breakLook(style: ExportStyle | null | undefined, sceneBreak: string): BreakLook {
  const id = style?.ornament
  if (id) {
    const o = ornamentById(id)
    return o ? { kind: 'ornament', ornament: o } : { kind: 'image', src: id }
  }
  return { kind: 'text', text: style?.sceneBreak ?? sceneBreak }
}

// ---------------------------------------------------------------- reading and saving

export const STYLES_DIR = '.shiro/styles'
const stylePath = (id: string) => `${STYLES_DIR}/${id.replace(/[^\w.-]/g, '_')}.json`

const num = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined

function readElement(v: unknown): ElementStyle | undefined {
  if (!v || typeof v !== 'object') return undefined
  const e = v as Record<string, unknown>
  const out: ElementStyle = {}
  if (typeof e.font === 'string' && e.font.trim()) out.font = e.font.trim()
  const size = num(e.size, 0.4, 6)
  if (size !== undefined) out.size = size
  if (e.align === 'left' || e.align === 'center' || e.align === 'right' || e.align === 'justify')
    out.align = e.align
  if (e.case === 'normal' || e.case === 'upper' || e.case === 'small-caps') out.case = e.case
  if (typeof e.italic === 'boolean') out.italic = e.italic
  if (typeof e.bold === 'boolean') out.bold = e.bold
  const tracking = num(e.tracking, -0.1, 0.6)
  if (tracking !== undefined) out.tracking = tracking
  const above = num(e.above, 0, 12)
  if (above !== undefined) out.above = above
  const below = num(e.below, 0, 12)
  if (below !== undefined) out.below = below
  const indent = num(e.indent, 0, 4)
  if (indent !== undefined) out.indent = indent
  return Object.keys(out).length ? out : undefined
}

/** A style from its JSON, with anything unknown or out of range left out. Null if not a style. */
export function readStyle(v: unknown): ExportStyle | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Record<string, unknown>
  if (typeof s.id !== 'string' || !s.id.trim()) return null
  const fonts = (s.fonts ?? {}) as Record<string, unknown>
  const out: ExportStyle = {
    id: s.id.trim(),
    name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : s.id.trim(),
    fonts: {
      heading: typeof fonts.heading === 'string' && fonts.heading ? fonts.heading : 'EB Garamond',
      body: typeof fonts.body === 'string' && fonts.body ? fonts.body : 'EB Garamond',
    },
    opening: OPENINGS.includes(s.opening as OpeningId) ? (s.opening as OpeningId) : 'classic',
  }
  if (typeof s.ornament === 'string' && s.ornament) out.ornament = s.ornament
  if (typeof s.sceneBreak === 'string') out.sceneBreak = s.sceneBreak.slice(0, 12)
  if (typeof s.headingImage === 'string' && s.headingImage) out.headingImage = s.headingImage
  if (typeof s.dropCaps === 'boolean') out.dropCaps = s.dropCaps
  if (typeof s.smallCaps === 'boolean') out.smallCaps = s.smallCaps
  if (s.elements && typeof s.elements === 'object') {
    const els: Partial<Record<ElementId, ElementStyle>> = {}
    for (const id of ELEMENTS) {
      const e = readElement((s.elements as Record<string, unknown>)[id])
      if (e) els[id] = e
    }
    if (Object.keys(els).length) out.elements = els
  }
  const g = s.gallery as { listing?: unknown; version?: unknown } | undefined
  if (g && typeof g.listing === 'string' && typeof g.version === 'number')
    out.gallery = { listing: g.listing, version: g.version }
  return out
}

/** The styles saved in a book's or a series' folder. */
export async function readStyles(fs: VaultFs): Promise<ExportStyle[]> {
  const out: ExportStyle[] = []
  for (const e of await fs.list(STYLES_DIR).catch(() => [])) {
    if (e.kind !== 'file' || !e.name.endsWith('.json')) continue
    try {
      const s = readStyle(JSON.parse(await fs.read(`${STYLES_DIR}/${e.name}`)))
      if (s && !builtinStyle(s.id)) out.push(s)
    } catch {
      // A broken file is left out; the writer can fix it by hand.
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

export async function writeStyle(fs: VaultFs, style: ExportStyle): Promise<void> {
  if (builtinStyle(style.id)) throw new Error(`${style.name} ships with Shiro and cannot change.`)
  await fs.mkdir(STYLES_DIR)
  await fs.write(stylePath(style.id), `${JSON.stringify(style, null, 2)}\n`)
}

export async function deleteStyle(fs: VaultFs, id: string): Promise<void> {
  if (await fs.exists(stylePath(id))) await fs.remove(stylePath(id))
}

/** Every style a book can use: Shiro's, then the series', then the book's own. */
export async function allStyles(book: VaultFs, series?: VaultFs | null): Promise<StyleEntry[]> {
  return [
    ...BUILTIN_STYLES.map((style) => ({ style, home: 'builtin' as const })),
    ...(series ? await readStyles(series) : []).map((style) => ({
      style,
      home: 'series' as const,
    })),
    ...(await readStyles(book)).map((style) => ({ style, home: 'book' as const })),
  ]
}

/** The style an edition names, or Classic when it is gone. The book's own wins over the series'. */
export function findStyle(styles: StyleEntry[], id: string | undefined): StyleEntry {
  const own = (home: StyleHome) => styles.find((x) => x.style.id === id && x.home === home)
  return own('book') ?? own('series') ?? own('builtin') ?? styles[0]!
}

/** A fresh id for a style of the writer's: its name, made safe, and unique among `taken`. */
export function styleId(name: string, taken: string[]): string {
  const stem =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'style'
  let id = stem
  for (let i = 2; taken.includes(id) || builtinStyle(id); i++) id = `${stem}-${i}`
  return id
}

/** Why a style cannot go to the gallery as it is (docs/export-styles, X8). */
export type ShareProblem = { code: 'font'; family: string } | { code: 'image'; path: string }

/**
 * A style as the gallery takes it: fonts from Shiro's library only (an imported font's licence is
 * the writer's own, not theirs to pass on), no heading image (it is a file in the book), no gallery
 * mark. `problems` names what had to go or blocks it: any font outside the library blocks it.
 */
export function shareableStyle(style: ExportStyle): {
  style: ExportStyle
  problems: ShareProblem[]
} {
  const problems: ShareProblem[] = []
  const families = new Set<string>([style.fonts.heading, style.fonts.body])
  for (const el of Object.values(style.elements ?? {}))
    if (el?.font && el.font !== 'heading' && el.font !== 'body') families.add(el.font)
  for (const f of families) if (!libraryFont(f)) problems.push({ code: 'font', family: f })
  const out: ExportStyle = JSON.parse(JSON.stringify(style)) as ExportStyle
  delete out.gallery
  if (out.headingImage) {
    problems.push({ code: 'image', path: out.headingImage })
    delete out.headingImage
  }
  // An ornament drawn from an image of the writer's stays home too.
  if (out.ornament && !ornamentById(out.ornament)) delete out.ornament
  return { style: out, problems }
}
