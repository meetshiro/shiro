import { HINDI_BODY, HINDI_BOLD } from '../hindi/book'
import { COMMENTS_FILE } from '../review'
import { preferredTexts } from '../alternatives'
import type { Vault } from '../vault'
import type { World } from '../world'
import { citationStyleOf, sourceItem, sourceKey, type CslItem } from '../world'
import type { Book } from './ast'
import { buildBook, type BuildInput, type PublishInfo, type SeriesContext } from './book'
import type { IndexTarget } from './bookindex'
import { toDocx } from './docx'
import { toFdx, toFountain, toScriptDocx, toScriptTypst } from './screenplay'
import { toEpub, type EpubCover } from './epub'
import { readBookImages, type BookImages } from './images'
import {
  estimatePages,
  isPrint,
  kdpGutter,
  presetSettings,
  PRESETS,
  withSaved,
  type CompileSettings,
  type Format,
  type PresetId,
} from './presets'
import { toHtml, toMarkdown, toPlainText } from './text'
import { pdfPageCount, toTypst, typstFiles } from './typst'
import {
  embeds,
  fontInfo,
  hasDevanagari,
  hasJapanese,
  PRINT_JAPANESE,
  SCRIPT_FONT,
  withProjectFonts,
  type FontFiles,
  type FontSource,
} from './fonts'
import { designOf, withStyle, type ExportStyle } from './styles'
import type { StoreId } from './editions'
import type { VaultFs } from '../vault/fs'

/**
 * From settings to a file, for every surface that exports: the app, the CLI and MCP. Typst runs
 * where the host can run it (a web worker in the app, wasm in Node for the CLI), so it is passed in,
 * with the files the source refers to (the book's images) by their path in the Typst project.
 */
export type TypstPdf = (
  source: string,
  files?: Record<string, Uint8Array>,
  /** Font files beyond Shiro's own book face: the style's families. */
  fonts?: Uint8Array[],
) => Promise<Uint8Array>

export const MIME: Record<Format, string> = {
  epub: 'application/epub+zip',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  md: 'text/markdown',
  html: 'text/html',
  txt: 'text/plain',
  fdx: 'application/xml',
  fountain: 'text/plain',
}

export interface CompileInput {
  vault: Vault
  world: World | null
  settings: CompileSettings
  publish: PublishInfo
  series: SeriesContext | null
  /** Open comments, for Word's comments when tracking changes (read from the project if absent). */
  comments?: { doc: string; quote: string; text: string }[]
  /** Texts in place of scenes' own (read from the alternatives the settings prefer if absent). */
  texts?: ReadonlyMap<string, string>
  /** The edition's export style; Classic when absent. */
  style?: ExportStyle | null
  /** The series' folder, where a series style keeps its images (`series:` paths). */
  seriesFs?: VaultFs | null
  /** The store this ebook is for: its back matter links there. */
  store?: StoreId
  /** The file's name, in place of the book's title. */
  name?: string
}

export interface Compiled {
  name: string
  data: Uint8Array
  mime: string
  /** Print: pages in the PDF. */
  pages?: number
}

/** Where a preset's changes from its defaults are kept. */
export const presetPath = (id: PresetId) => `.shiro/compile/${id}.json`

/** A preset with this project's saved changes. */
export async function projectSettings(vault: Vault, id: PresetId): Promise<CompileSettings> {
  let saved: unknown = null
  try {
    if (await vault.fs.exists(presetPath(id)))
      saved = JSON.parse(await vault.fs.read(presetPath(id)))
  } catch {
    saved = null
  }
  return withSaved(presetSettings(id, vault.project.language), saved)
}

/**
 * The print settings a page estimate follows while writing: the preset chosen in Publish when it
 * prints, else the KDP paperback (the print edition an ebook or a manuscript would get), with this
 * project's changes to it, so its trim, type size and leading.
 */
export async function printSettings(vault: Vault): Promise<CompileSettings> {
  const chosen = (vault.project.publish as { preset?: unknown } | undefined)?.preset
  if (typeof chosen === 'string' && PRESETS.includes(chosen as PresetId)) {
    const s = await projectSettings(vault, chosen as PresetId)
    if (isPrint(s)) return s
  }
  return projectSettings(vault, 'kdp-paperback')
}

function sources(world: World | null): Map<string, CslItem> {
  const map = new Map<string, CslItem>()
  if (!world) return map
  for (const e of world.list('source')) {
    const k = sourceKey(e)
    if (k) map.set(k, sourceItem(e))
  }
  return map
}

/** Kinds the index takes from the text by name when the writer asks: Research's own. */
const INDEXED_KINDS = new Set(['character', 'group', 'idea'])

/**
 * The entries print's index takes wherever the text names them: People, Organisations and Ideas,
 * and any other entry whose front matter says `index: true`. `index: false` leaves one out, and
 * `index: "Darwin, Charles"` is the heading it prints under.
 */
export function indexTargets(world: World | null): IndexTarget[] {
  if (!world) return []
  return world
    .list()
    .filter((e) =>
      e.data.index === false
        ? false
        : e.data.index === true ||
          (typeof e.data.index === 'string' && !!e.data.index.trim()) ||
          (world.root === 'Research' && INDEXED_KINDS.has(e.kind)),
    )
    .map((e) => ({
      name: e.name,
      aliases: e.aliases,
      ...(typeof e.data.index === 'string' && e.data.index.trim()
        ? { heading: e.data.index.trim() }
        : {}),
      ...(e.kind === 'idea' ? { anyCase: true } : {}),
    }))
}

/** The edition's settings with what its style decides (drop caps, small capitals, scene breaks). */
export const styledSettings = (i: Pick<CompileInput, 'settings' | 'style'>): CompileSettings =>
  i.settings.manuscript ? i.settings : withStyle(i.settings, i.style)

export function bookFor(i: CompileInput): Book {
  const design = i.settings.manuscript ? undefined : designOf(i.style)
  const input: BuildInput = {
    vault: i.vault,
    settings: styledSettings(i),
    ...(design ? { design } : {}),
    publish: i.publish,
    series: i.series,
    sources: sources(i.world),
    citationStyle: citationStyleOf(i.vault.project),
    ...(i.settings.format === 'pdf' && i.settings.index && i.settings.indexEntries
      ? { indexTargets: indexTargets(i.world) }
      : {}),
    ...(i.comments ? { comments: i.comments } : {}),
    ...(i.texts ? { texts: i.texts } : {}),
    ...(i.store ? { store: i.store } : {}),
  }
  return buildBook(input)
}

/** The cover image for the EPUB, read from the vault. */
export async function readCover(
  vault: Vault,
  path: string | undefined,
): Promise<EpubCover | undefined> {
  if (!path) return undefined
  try {
    const data = await vault.fs.readBytes(path)
    return { data, type: /\.png$/i.test(path) ? 'image/png' : 'image/jpeg' }
  } catch {
    return undefined
  }
}

/** Lays out a print book until the gutter matches its page count (KDP's gutter grows with pages). */
export async function printPdf(
  book: Book,
  s: CompileSettings,
  words: number,
  typst: TypstPdf,
  images: BookImages = new Map(),
  fonts: Uint8Array[] = [],
): Promise<{ pdf: Uint8Array; pages: number }> {
  const files = typstFiles(images, book)
  let guess = estimatePages(words, s)
  for (let round = 0; round < 3; round++) {
    const pdf = await typst(toTypst(book, s, guess, images), files, fonts)
    const pages = pdfPageCount(pdf)
    if (kdpGutter(pages) === kdpGutter(guess)) return { pdf, pages }
    guess = pages
  }
  const pdf = await typst(toTypst(book, s, guess, images), files, fonts)
  return { pdf, pages: pdfPageCount(pdf) }
}

/** Every file of every family, for Typst. */
export function fontBytes(fonts: Map<string, FontFiles>): Uint8Array[] {
  return [...fonts.values()].flatMap((f) => Object.values(f).map((x) => x!.data))
}

/** The file name for a compiled book: its title, without characters file systems refuse. */
export const exportName = (vault: Vault, format: Format) =>
  `${vault.project.title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Book'}.${format}`

export interface CompileOptions {
  /** Snapshot every included scene first, under this name (spec section 8). */
  snapshot?: string
  /** Needed for print PDF. */
  typstPdf?: TypstPdf
  /** The bundled font library's files, where the host has them (the project's own are read here). */
  fonts?: FontSource
}

/**
 * The style's families, as files, for embedding: those whose licence lets the format carry them.
 * The library's come from the host; the project's imported fonts from the project.
 */
export async function bookFonts(
  book: Book,
  fs: VaultFs,
  format: 'epub' | 'pdf' | 'html',
  library?: FontSource,
): Promise<Map<string, FontFiles>> {
  const out = new Map<string, FontFiles>()
  const source = withProjectFonts(fs, library)
  const families = new Set(book.design?.families)
  // Print has no device's fonts to fall back on.
  if (format === 'pdf' && hasJapanese(book)) families.add(PRINT_JAPANESE)
  if (format === 'pdf' && hasDevanagari(book)) families.add(HINDI_BODY).add(HINDI_BOLD)
  for (const family of families) {
    const files = await source(family).catch(() => null)
    if (!files) continue
    const allowed: FontFiles = {}
    for (const [face, f] of Object.entries(files) as [
      keyof FontFiles,
      FontFiles[keyof FontFiles],
    ][]) {
      if (!f) continue
      const info = fontInfo(f.data)
      if (info && !embeds(info.embedding, format === 'pdf' ? 'pdf' : 'epub')) continue
      allowed[face] = f
    }
    if (Object.keys(allowed).length) out.set(family, allowed)
  }
  return out
}

/** Compiles the book to its file. */
export async function compileFile(i: CompileInput, o: CompileOptions = {}): Promise<Compiled> {
  const s = styledSettings(i)
  // For an editor in Word: the project's open comments go in as Word comments.
  if (s.format === 'docx' && s.trackChanges && !i.comments) {
    try {
      const raw = JSON.parse(await i.vault.fs.read(COMMENTS_FILE)) as {
        doc?: string
        quote?: string
        text?: string
        resolved?: boolean
      }[]
      i = {
        ...i,
        comments: raw
          .filter((c) => !c.resolved && c.doc && c.quote && c.text)
          .map((c) => ({ doc: c.doc!, quote: c.quote!, text: c.text! })),
      }
    } catch {
      // No comments yet.
    }
  }
  // An alternate edition: the alternatives by the name the settings prefer, where scenes have them.
  if (s.alternatives?.trim() && !i.texts)
    i = { ...i, texts: await preferredTexts(i.vault, s.alternatives) }
  const book = bookFor(i)
  if (o.snapshot) {
    const excluded = new Set(s.exclude)
    for (const n of i.vault.scenes())
      if (!excluded.has(n.id) && n.meta.compile !== false)
        await i.vault.takeSnapshot(n.id, o.snapshot)
  }
  return renderBook(book, s, {
    name: i.name ?? exportName(i.vault, s.format),
    fs: i.vault.fs,
    others: i.seriesFs ? { series: i.seriesFs } : {},
    cover: await readCover(i.vault, i.publish.cover),
    words: i.vault.words,
    ...o,
  })
}

export interface RenderContext extends CompileOptions {
  name: string
  /** Where the book's images and imported fonts are. */
  fs: VaultFs
  /** Other folders images come from, by the prefix of their paths (`series:`, a box set's books). */
  others?: Record<string, VaultFs>
  cover?: EpubCover
  /** Words in the book, for the first guess at its page count. */
  words: number
}

/** Writes a built book in its format: every edition kind ends here. */
export async function renderBook(
  book: Book,
  s: CompileSettings,
  c: RenderContext,
): Promise<Compiled> {
  const { name } = c
  const enc = new TextEncoder()
  // Markdown and text name their images; the other formats carry them.
  const images = () => readBookImages(book, c.fs, c.others ?? {})
  switch (s.format) {
    case 'epub':
      return {
        name,
        mime: MIME.epub,
        data: toEpub(book, s, {
          ...(c.cover ? { cover: c.cover } : {}),
          images: await images(),
          fonts: await bookFonts(book, c.fs, 'epub', c.fonts),
        }),
      }
    case 'pdf': {
      if (!c.typstPdf) throw new Error('Print PDF needs Typst, which is not available here.')
      if (s.script) {
        // Industry pages: Shiro breaks them itself, in Courier Prime from the library.
        const courier = await c.fonts?.(SCRIPT_FONT).catch(() => null)
        const fonts = courier ? Object.values(courier).map((f) => f!.data) : []
        const pdf = await c.typstPdf(toScriptTypst(book, { titlePage: s.front.title }), {}, fonts)
        return { name, mime: MIME.pdf, data: pdf, pages: pdfPageCount(pdf) }
      }
      const fonts = fontBytes(await bookFonts(book, c.fs, 'pdf', c.fonts))
      const { pdf, pages } = await printPdf(book, s, c.words, c.typstPdf, await images(), fonts)
      return { name, mime: MIME.pdf, data: pdf, pages }
    }
    case 'docx':
      if (s.script) return { name, mime: MIME.docx, data: await toScriptDocx(book) }
      return { name, mime: MIME.docx, data: await toDocx(book, s, await images()) }
    case 'fdx':
      return { name, mime: MIME.fdx, data: enc.encode(toFdx(book)) }
    case 'fountain':
      return { name, mime: MIME.fountain, data: enc.encode(toFountain(book)) }
    case 'md':
      return { name, mime: MIME.md, data: enc.encode(toMarkdown(book, s)) }
    case 'html':
      return {
        name,
        mime: MIME.html,
        data: enc.encode(
          toHtml(book, s, await images(), await bookFonts(book, c.fs, 'html', c.fonts)),
        ),
      }
    case 'txt':
      return { name, mime: MIME.txt, data: enc.encode(toPlainText(book, s)) }
  }
}
