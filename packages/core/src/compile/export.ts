/**
 * Exporting an edition (docs/export-styles), for every surface: the app, the CLI, MCP and Shiro's
 * own export tool. A book edition comes out once, or once per store; a box set reads the series'
 * books; a bible reads the World.
 */
import type { Vault } from '../vault/vault'
import type { VaultFs } from '../vault/fs'
import { readCast } from '../world/series'
import type { World } from '../world/world'
import { authorOf } from '../pennames'
import { buildBible } from './bible'
import { readPublish, type PublishInfo, type SeriesContext } from './book'
import type { Book } from './ast'
import { boxSetKey, buildBoxSet } from './boxset'
import { exportChecks, type CheckInput, type ExportCheck } from './checks'
import { editionFileName, editionStores, type Edition, type StoreId } from './editions'
import { fontInfo, withProjectFonts, type FontSource } from './fonts'
import { imageReport } from './kdp'
import {
  bookFor,
  compileFile,
  readCover,
  renderBook,
  styledSettings,
  type CompileOptions,
  type Compiled,
} from './file'
import type { CompileSettings } from './presets'
import { designOf, type Design, type ExportStyle } from './styles'
import { translatedVault } from '../translations'

/** A book of the series, opened, in reading order. */
export interface SeriesMember {
  vault: Vault
  /** Its number in the series, from 1. */
  number: number
}

export interface EditionInput {
  /** The open book; for a series edition, any book of the series. */
  vault: Vault
  world: World | null
  publish: PublishInfo
  series: SeriesContext | null
  edition: Edition
  /** The edition's settings, before its style. */
  settings: CompileSettings
  style: ExportStyle | null
  /** The series' folder: series styles' images, a box set's cover. */
  seriesFs?: VaultFs | null
  /** Every book of the series, the open one included: box sets and bibles read them. */
  members?: SeriesMember[]
  /** Texts in place of scenes' own (an alternate edition). */
  texts?: ReadonlyMap<string, string>
}

/**
 * The input as its edition's language reads it: a book edition in a translation compiles the
 * translated text (translations.ts). The original's alternatives do not apply to a translation.
 */
export async function inLanguage(i: EditionInput): Promise<EditionInput> {
  const lang = i.edition.language
  if (i.edition.kind !== 'book' || !lang || lang === i.vault.project.language) return i
  const { vault } = await translatedVault(i.vault, lang)
  const { texts: _texts, ...rest } = i
  void _texts
  return { ...rest, vault }
}

/** One file of an export, and the store it is for. */
export interface EditionFile extends Compiled {
  store?: StoreId
}

/**
 * Compiles an edition: one file, or one per store (`only` picks some of its stores). Every
 * included scene gets a snapshot first when `snapshot` is set.
 */
export async function compileEdition(
  i: EditionInput,
  o: CompileOptions & { only?: StoreId[] } = {},
): Promise<EditionFile[]> {
  i = await inLanguage(i)
  // A translation's text is not the scenes': no snapshot of it is taken.
  if (i.edition.language) {
    const { snapshot: _snapshot, ...rest } = o
    void _snapshot
    o = rest
  }
  const e = i.edition
  const s = styledSettings({ settings: i.settings, style: i.style })
  const design = i.settings.manuscript ? undefined : designOf(i.style)
  const all = editionStores(e, s.format)
  // Named by store whenever the edition is for several, even when only some are asked for.
  const several = all.length > 1
  const storesOf = () => {
    let list: (StoreId | undefined)[] = all
    if (o.only?.length) list = list.filter((x) => x && o.only!.includes(x))
    return list.length ? list : [undefined]
  }
  if (e.kind === 'box-set') {
    const stores = storesOf()
    const out: EditionFile[] = []
    for (const store of stores)
      out.push({
        ...(await compileBoxSet(i, s, design, o, store, several)),
        ...(store ? { store } : {}),
      })
    return out
  }
  if (e.kind === 'bible') {
    const book = bibleBook(i, s, design)
    const name = editionFileName(book.meta.title, s.format)
    return [
      await renderBook(book, s, {
        name,
        fs: i.vault.fs,
        others: { world: i.world!.fs, ...(i.seriesFs ? { series: i.seriesFs } : {}) },
        words: 20000,
        ...o,
      }),
    ]
  }
  const stores = storesOf()
  const out: EditionFile[] = []
  for (const store of stores) {
    const name = editionFileName(i.vault.project.title, s.format, {
      ...(store ? { store } : {}),
      several,
      ...(e.name ? { label: e.name } : {}),
    })
    const file = await compileFile(
      {
        vault: i.vault,
        world: i.world,
        settings: i.settings,
        publish: i.publish,
        series: i.series,
        style: i.style,
        seriesFs: i.seriesFs ?? null,
        name,
        ...(store ? { store } : {}),
        ...(i.texts ? { texts: i.texts } : {}),
      },
      // One snapshot per export, not per store.
      out.length ? { ...o, snapshot: undefined } : o,
    )
    out.push({ ...file, ...(store ? { store } : {}) })
  }
  return out
}

/** The bible's book: the World, as of a book of the series, for its audience. */
function bibleBook(i: EditionInput, s: CompileSettings, design: Design | undefined): Book {
  if (!i.world) throw new Error('This project has no World or Research to make a bible from.')
  const lang = i.vault.project.language
  // Without the series' books open, the series' titles stand in (nobody's cast is known).
  const books = i.members?.length
    ? i.members.map((m) => ({
        id: m.vault.project.id,
        title: m.vault.project.title,
        number: m.number,
        cast: readCast(m.vault.project.cast),
      }))
    : i.series && i.series.books.length > 1
      ? i.series.books.map((b, n) => ({
          id: b.current ? i.vault.project.id : `book-${n + 1}`,
          title: b.title,
          number: b.number ?? n + 1,
          cast: b.current ? readCast(i.vault.project.cast) : [],
        }))
      : [
          {
            id: i.vault.project.id,
            title: i.vault.project.title,
            number: 1,
            cast: readCast(i.vault.project.cast),
          },
        ]
  return buildBible({
    world: i.world,
    options: i.edition.bible!,
    name: i.series?.name ?? i.vault.project.title,
    author: authorOf(i.publish, lang).name,
    lang,
    books,
    settings: s,
    ...(design ? { design } : {}),
  })
}

function boxSetMembers(i: EditionInput): SeriesMember[] {
  const opts = i.edition.boxSet!
  const members = i.members ?? []
  if (!i.series || !members.length) throw new Error('A box set needs the books of a series.')
  const byFolder = (f: string) =>
    members.find((m) => m.vault.project.id === f || m.vault.project.title === f)
  const chosen = (opts.books.length ? opts.books.map(byFolder) : members).filter(
    (m): m is SeriesMember => !!m,
  )
  if (!chosen.length) throw new Error('Choose the books the box set holds.')
  return chosen
}

function boxSetBook(
  i: EditionInput,
  s: CompileSettings,
  design: Design | undefined,
  store: StoreId | undefined,
): Book {
  return buildBoxSet({
    books: boxSetMembers(i).map((m) => ({
      vault: m.vault,
      publish: readPublish(m.vault.project),
      number: m.number,
    })),
    settings: s,
    options: i.edition.boxSet!,
    series: i.series!,
    id: i.edition.id,
    ...(design ? { design } : {}),
    ...(store ? { store } : {}),
  })
}

/**
 * The edition's book as it will compile (its first store's, for an ebook in several), for checks
 * and previews.
 */
export function editionBook(i: EditionInput, store?: StoreId): Book {
  const s = styledSettings({ settings: i.settings, style: i.style })
  const design = i.settings.manuscript ? undefined : designOf(i.style)
  const first = store ?? editionStores(i.edition, s.format)[0]
  if (i.edition.kind === 'bible') return bibleBook(i, s, design)
  if (i.edition.kind === 'box-set') return boxSetBook(i, s, design, first)
  return bookFor({
    vault: i.vault,
    world: i.world,
    settings: i.settings,
    publish: i.publish,
    series: i.series,
    style: i.style,
    ...(first ? { store: first } : {}),
    ...(i.texts ? { texts: i.texts } : {}),
  })
}

/** Where an edition's images and imported fonts are read from, for its book as `editionBook` built it. */
export function editionSources(i: EditionInput): { fs: VaultFs; others: Record<string, VaultFs> } {
  const others: Record<string, VaultFs> = i.seriesFs ? { series: i.seriesFs } : {}
  if (i.edition.kind === 'bible' && i.world) others.world = i.world.fs
  if (i.edition.kind === 'box-set') {
    boxSetMembers(i).forEach((m, n) => (others[boxSetKey(n)] = m.vault.fs))
    return { fs: i.seriesFs ?? i.vault.fs, others }
  }
  return { fs: i.vault.fs, others }
}

/** The series around a book, for its back matter: each book's title, number, links and description. */
export function seriesContext(
  name: string,
  members: SeriesMember[],
  currentId: string | null,
  numbered = true,
): SeriesContext {
  const cur = members.find((m) => m.vault.project.id === currentId)
  return {
    name,
    ...(cur && numbered ? { number: cur.number } : {}),
    books: members.map((m) => {
      const p = readPublish(m.vault.project)
      return {
        title: m.vault.project.title,
        number: m.number,
        current: m.vault.project.id === currentId,
        ...(p.stores ? { links: p.stores } : {}),
        ...(p.description ? { description: p.description } : {}),
      }
    }),
  }
}

/** Runs the checks before export for an edition (X2), reading its fonts and its print images. */
export async function checkEdition(
  i: EditionInput,
  o: { fonts?: FontSource; markers?: number; pages?: number | null } = {},
): Promise<ExportCheck[]> {
  i = await inLanguage(i)
  const s = styledSettings({ settings: i.settings, style: i.style })
  let book: Book
  try {
    book = editionBook(i)
  } catch (err) {
    return [
      {
        id: 'empty',
        level: 'error',
        vars: { why: String((err as Error).message) },
        fix: 'edition',
      },
    ]
  }
  const source = withProjectFonts(i.vault.fs, o.fonts)
  const fonts: CheckInput['fonts'] = []
  for (const family of book.design?.families ?? []) {
    const files = await source(family).catch(() => null)
    const regular = files?.regular ?? Object.values(files ?? {})[0]
    const info = regular ? fontInfo(regular.data) : null
    fonts.push({ family, found: !!files, ...(info ? { embedding: info.embedding } : {}) })
  }
  const images =
    s.format === 'pdf' && i.edition.kind === 'book'
      ? await imageReport(book, i.vault.fs, s.trim).catch(() => null)
      : null
  const binding =
    i.edition.from === 'kdp-hardcover'
      ? 'hardcover'
      : i.edition.from === 'kdp-paperback'
        ? 'paperback'
        : null
  return exportChecks({
    book,
    settings: s,
    publish: i.publish,
    series: i.series,
    stores: editionStores(i.edition, s.format),
    ...(o.markers !== undefined ? { markers: o.markers } : {}),
    images,
    fonts,
    pages: o.pages ?? null,
    hasCover: i.edition.kind === 'box-set' ? !!i.edition.boxSet?.cover : !!i.publish.cover,
    binding,
  })
}

async function compileBoxSet(
  i: EditionInput,
  s: CompileSettings,
  design: Design | undefined,
  o: CompileOptions,
  store: StoreId | undefined,
  several: boolean,
): Promise<EditionFile> {
  const opts = i.edition.boxSet!
  const chosen = boxSetMembers(i)
  const book = boxSetBook(i, s, design, store)
  const others: Record<string, VaultFs> = i.seriesFs ? { series: i.seriesFs } : {}
  chosen.forEach((m, n) => (others[boxSetKey(n)] = m.vault.fs))
  const cover =
    opts.cover && i.seriesFs ? await readCover({ fs: i.seriesFs } as Vault, opts.cover) : undefined
  const file = await renderBook(book, s, {
    name: editionFileName(book.meta.title, s.format, { ...(store ? { store } : {}), several }),
    fs: i.seriesFs ?? i.vault.fs,
    others,
    ...(cover ? { cover } : {}),
    words: chosen.reduce((n, m) => n + m.vault.words, 0),
    ...o,
  })
  return file
}
