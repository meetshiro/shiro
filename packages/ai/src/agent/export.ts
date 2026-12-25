/**
 * Export, for Shiro's chat and for outside agents over MCP (docs/export-styles): one tool with every
 * option the Export page has. It lists and changes editions (books, box sets, series bibles), their
 * settings and stores, the export styles with their fonts, chapter openings, ornaments and element
 * settings, runs the checks before export, and exports one edition, some stores, or all of them.
 */
import {
  allStyles,
  BIBLE_AUDIENCES,
  BIBLE_SECTIONS,
  bibleDefaults,
  builtinStyle,
  checkEdition,
  compileEdition,
  deleteStyle,
  editionSettings,
  ELEMENTS,
  FONT_LIBRARY,
  FONT_PAIRINGS,
  FORMATS,
  KDP_TRIMS,
  newEdition,
  OPENINGS,
  ORNAMENTS,
  PRESETS,
  projectFonts,
  readBible,
  readBoxSet,
  readEditions,
  readPublish,
  readStyle,
  resetEditionSettings,
  saveEditionSettings,
  seriesContext,
  STORE_NAMES,
  STORES,
  styleId,
  TRIMS,
  writeEditions,
  writeStyle,
  findStyle,
  type CompileSettings,
  type Edition,
  type EditionKind,
  type ExportStyle,
  type FontSource,
  type PresetId,
  type PublishInfo,
  type SeriesContext,
  type SeriesMember,
  type StoreId,
  type TypstPdf,
  type VaultFs,
  bookLanguages,
  type BookLanguage,
} from '@shiro/core'
import { z } from 'zod'
import { isHidden, type Book } from './book'

/** Where the export tool reads the series and sends files: the app, the CLI or an MCP server. */
export interface ExportHost {
  book(): Promise<Book>
  /** The open book's series: its folder and its books in reading order, the open one included. */
  series?(): Promise<{
    name: string
    fs: VaultFs
    members: SeriesMember[]
    numbered?: boolean
    /** The back matter the series decides for every book (Publish › Series). */
    backMatter?: Partial<CompileSettings['back']>
  } | null>
  /** The bundled font library's files. */
  fonts?: FontSource
  /** Needed for print PDF. */
  typstPdf?: TypstPdf
  /** Saves exported files and says where each went (a path or a link), or null when cancelled. */
  save?(files: { name: string; data: Uint8Array; mime: string }[]): Promise<(string | null)[]>
  /** Called after editions, styles or details changed, so an open Export page reloads. */
  changed?(): void
  /**
   * Every store of an edition by default, as Publish › Export does (the CLI). Without it, an
   * agent asked for "an EPUB" gets one, and one per store only when it names the stores.
   */
  everyStore?: boolean
}

const STORE = z.enum(STORES as unknown as [StoreId, ...StoreId[]])
const PRESET = z.enum(PRESETS as unknown as [PresetId, ...PresetId[]])

const element = z
  .object({
    font: z.string().optional().describe('"heading", "body", or a family'),
    size: z.number().min(0.5).max(6).optional().describe('relative to the body text'),
    align: z.enum(['left', 'center', 'right', 'justify']).optional(),
    case: z.enum(['normal', 'upper', 'small-caps']).optional(),
    italic: z.boolean().optional(),
    bold: z.boolean().optional(),
    tracking: z.number().min(-0.1).max(0.5).optional().describe('letter spacing in em'),
    above: z.number().min(0).max(12).optional().describe('lines of space before'),
    below: z.number().min(0).max(12).optional().describe('lines of space after'),
    indent: z.number().min(0).max(4).optional().describe('body: first-line indent in em'),
  })
  .partial()

const styleFields = z
  .object({
    name: z.string(),
    fonts: z.object({ heading: z.string(), body: z.string() }).partial(),
    pairing: z.string().describe('A font pairing id: sets both fonts.'),
    opening: z.enum(OPENINGS as unknown as [string, ...string[]]),
    ornament: z.string().describe('An ornament id, an image path in the project, or "" for none'),
    sceneBreak: z.string().describe('Text between scenes when there is no ornament'),
    headingImage: z.string().describe('An image path above every chapter heading, "" for none'),
    dropCaps: z.boolean(),
    smallCaps: z.boolean(),
    elements: z.partialRecord(
      z.enum(ELEMENTS as unknown as [string, ...string[]]),
      element.nullable(),
    ),
  })
  .partial()

export const exportSchema = z.object({
  action: z
    .enum([
      'list',
      'get',
      'set',
      'create',
      'delete',
      'reset',
      'styles',
      'style',
      'save_style',
      'delete_style',
      'links',
      'check',
      'export',
    ])
    .describe(
      'list: editions, styles and every choice; get: one edition with its settings; set: change an edition (settings, name, stores, style, box set, bible); create: a new edition, box set or series bible; delete: an edition (needs confirmed); reset: an edition back to its template; styles: the styles with fonts, openings, ornaments and pairings; style: one style; save_style: create or change a style; delete_style (needs confirmed); links: read or set the book’s store links; check: the checks before export; export: compile and save.',
    ),
  edition: z.string().optional().describe('Edition id (from list).'),
  editions: z.array(z.string()).optional().describe('export: several editions.'),
  all: z.boolean().optional().describe('export: every edition on the list (Export all).'),
  stores: z
    .array(STORE)
    .optional()
    .describe(
      'set: the stores an ebook edition comes out for. export: one EPUB for each of these stores; without, an ebook exports as one EPUB.',
    ),
  language: z
    .string()
    .optional()
    .describe(
      'set, create: a book edition in one of the book’s translations, by language code (see the translations tool); "" for the original.',
    ),
  settings: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'set: settings to change, by field (format, trim, bleed, fontSize, leading, numbering, chapterTitles, sceneBreak, dropCaps, smallCaps, recto, headers, front {title, copyright, dedication, epigraph, toc}, back {alsoBy, readingOrder, about, newsletter, teaser}, tocAtEnd, notes, bibliography, index, indexEntries, aiDisclosure, manuscript, trackChanges, exclude, alternatives, style). front and back merge.',
    ),
  name: z.string().optional().describe('create/set: the edition’s name.'),
  kind: z.enum(['book', 'box-set', 'bible']).optional().describe('create: what to make.'),
  from: PRESET.optional().describe('create: the template it starts from.'),
  boxSet: z
    .object({
      books: z.array(z.string()).describe('Book titles or ids in reading order; empty for all'),
      title: z.string(),
      subtitle: z.string(),
      cover: z.string().describe('An image path in the series folder'),
      contents: z.enum(['books', 'chapters']),
      bookFront: z.boolean().describe('Each book keeps its dedication and epigraph'),
    })
    .partial()
    .optional(),
  bible: z
    .object({
      audience: z.enum(BIBLE_AUDIENCES as unknown as [string, ...string[]]),
      asOf: z.number().int().min(1).nullable().describe('Facts as of book N; null for all'),
      kinds: z.array(z.string()),
      sections: z.array(z.enum(BIBLE_SECTIONS as unknown as [string, ...string[]])),
      secrets: z.boolean(),
    })
    .partial()
    .optional(),
  style: z.string().optional().describe('style/save_style/delete_style: the style id.'),
  base: z.string().optional().describe('save_style: a new style starts as a copy of this one.'),
  where: z
    .enum(['book', 'series'])
    .optional()
    .describe('save_style: keep it in this book, or in the series for every book (default).'),
  fields: styleFields.optional().describe('save_style: what to set.'),
  links: z
    .partialRecord(STORE, z.string().nullable())
    .optional()
    .describe('links: store links to set (other is the universal link); null removes one.'),
  snapshot: z
    .string()
    .optional()
    .describe('export: snapshot every included scene first, named so.'),
  confirmed: z.boolean().optional().describe('Set after the writer confirmed a delete.'),
})

export type ExportInput = z.infer<typeof exportSchema>

export const EXPORT_DESCRIPTION =
  'Export the book (Publish › Export): its editions (ebook, paperback, hardcover, Word for an editor, alternate editions, box sets and series bibles), their settings and stores (one EPUB per store with that store’s links, when you name the stores; otherwise an ebook exports as one EPUB), export styles (fonts, chapter openings, ornaments, heading images, drop caps, every element’s font, size, case and spacing), the checks before export, and exporting one edition, some stores, or all of them. Start with action "list". Export when the writer asks for a file.'

interface Ctx {
  host: ExportHost
  b: Book
  fs: VaultFs
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  series: Awaited<ReturnType<NonNullable<ExportHost['series']>>> | null
}

type Found = { edition: Edition; level: 'book' | 'series'; list: Edition[] }

async function editionsOf(c: Ctx) {
  const book = await readEditions(c.fs, 'book')
  const series = c.series ? await readEditions(c.series.fs, 'series') : []
  return { book, series }
}

async function find(c: Ctx, id: string | undefined): Promise<Found | null> {
  if (!id) return null
  const { book, series } = await editionsOf(c)
  const lc = id.toLowerCase()
  const match = (e: Edition) => e.id === id || (e.name ?? '').toLowerCase() === lc
  const e = book.find(match)
  if (e) return { edition: e, level: 'book', list: book }
  const s = series.find(match)
  return s ? { edition: s, level: 'series', list: series } : null
}

const fsOf = (c: Ctx, f: Found) => (f.level === 'series' ? c.series!.fs : c.fs)

async function save(c: Ctx, f: Found) {
  const list = f.list.map((e) => (e.id === f.edition.id ? f.edition : e))
  await writeEditions(fsOf(c, f), list)
}

function seriesOf(c: Ctx): SeriesContext | null {
  if (!c.series) return null
  return seriesContext(c.series.name, c.series.members, c.b.vault.project.id, c.series.numbered)
}

async function styles(c: Ctx) {
  return allStyles(c.fs, c.series?.fs ?? null)
}

/** The edition as compile reads it: settings, style, and the scenes hidden from Shiro left out. */
async function inputOf(c: Ctx, f: Found) {
  const own = await editionSettings(fsOf(c, f), f.edition, c.lang)
  // In a series, the series decides the shared back matter.
  const back = c.series?.backMatter
  const settings = back ? { ...own, back: { ...own.back, ...back } } : own
  const entry = findStyle(await styles(c), settings.style)
  const hidden = c.b.vault.scenes().filter((s) => isHidden(c.b, s.id))
  return {
    vault: c.b.vault,
    world: c.b.world,
    publish: readPublish(c.b.vault.project),
    series: seriesOf(c),
    edition: f.edition,
    settings: { ...settings, exclude: [...settings.exclude, ...hidden.map((s) => s.id)] },
    style: entry.style,
    seriesFs: c.series?.fs ?? null,
    ...(c.series ? { members: c.series.members } : {}),
    hidden: hidden.length,
  }
}

const json = (v: unknown) => JSON.stringify(v, null, 2)

/** A translation's code for a book edition, or undefined for the original. */
function languageOf(c: Ctx, e: Edition, code: string): BookLanguage | undefined {
  if (!code.trim() || code === c.b.vault.project.language) return undefined
  if (e.kind !== 'book') throw new Error('Only a book edition comes out in a translation.')
  const l = bookLanguages(c.b.vault.project).find((x) => x.code === code)
  if (!l) throw new Error(`The book has no "${code}" translation. See the translations tool.`)
  return l.code
}

function describe(e: Edition, level: 'book' | 'series') {
  return {
    id: e.id,
    kind: e.kind,
    name: e.name ?? e.from,
    from: e.from,
    level,
    ...(e.stores?.length ? { stores: e.stores } : {}),
    ...(e.language ? { language: e.language } : {}),
    ...(e.hidden ? { hidden: true } : {}),
  }
}

function mergeSettings(cur: CompileSettings, patch: Record<string, unknown>): CompileSettings {
  const next = { ...cur } as Record<string, unknown>
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'preset' || !(k in cur)) throw new Error(`Unknown setting "${k}".`)
    if ((k === 'front' || k === 'back') && v && typeof v === 'object')
      next[k] = { ...(cur[k] as object), ...(v as object) }
    else next[k] = v
  }
  const s = next as unknown as CompileSettings
  if (!FORMATS.includes(s.format)) throw new Error(`format is one of ${FORMATS.join(', ')}.`)
  if (!(s.trim in TRIMS)) throw new Error(`trim is one of ${Object.keys(TRIMS).join(', ')}.`)
  return s
}

async function run(c: Ctx, i: ExportInput): Promise<string> {
  switch (i.action) {
    case 'list': {
      const { book, series } = await editionsOf(c)
      const st = await styles(c)
      return json({
        editions: [
          ...book.map((e) => describe(e, 'book')),
          ...series.map((e) => describe(e, 'series')),
        ],
        styles: st.map((x) => ({ id: x.style.id, name: x.style.name, home: x.home })),
        templates: PRESETS,
        formats: FORMATS,
        trims: TRIMS,
        kdpTrims: KDP_TRIMS,
        stores: STORES.map((id) => ({ id, name: STORE_NAMES[id] || 'Universal link' })),
        series: c.series
          ? { name: c.series.name, books: c.series.members.map((m) => m.vault.project.title) }
          : null,
      })
    }
    case 'get': {
      const f = await find(c, i.edition)
      if (!f) throw new Error(`No edition "${i.edition}". Use action "list".`)
      const settings = await editionSettings(fsOf(c, f), f.edition, c.lang)
      return json({
        ...describe(f.edition, f.level),
        settings,
        ...(f.edition.boxSet ? { boxSet: f.edition.boxSet } : {}),
        ...(f.edition.bible ? { bible: f.edition.bible } : {}),
      })
    }
    case 'set': {
      const f = await find(c, i.edition)
      if (!f) throw new Error(`No edition "${i.edition}". Use action "list".`)
      const done: string[] = []
      if (i.settings || i.style) {
        const cur = await editionSettings(fsOf(c, f), f.edition, c.lang)
        const patch = { ...(i.settings ?? {}), ...(i.style ? { style: i.style } : {}) }
        if (
          typeof patch.style === 'string' &&
          !(await styles(c)).some((x) => x.style.id === patch.style)
        )
          throw new Error(`No style "${patch.style}". Use action "styles".`)
        await saveEditionSettings(fsOf(c, f), f.edition, mergeSettings(cur, patch), c.lang)
        done.push('settings')
      }
      if (i.name !== undefined) {
        f.edition.name = i.name.trim() || undefined
        done.push('name')
      }
      if (i.stores) {
        f.edition.stores = [...new Set(i.stores)]
        done.push('stores')
      }
      if (i.language !== undefined) {
        f.edition.language = languageOf(c, f.edition, i.language)
        done.push('language')
      }
      if (i.boxSet) {
        if (f.edition.kind !== 'box-set') throw new Error('boxSet is for a box set edition.')
        const books = i.boxSet.books?.map((t) => {
          const m = c.series?.members.find(
            (x) =>
              x.vault.project.id === t || x.vault.project.title.toLowerCase() === t.toLowerCase(),
          )
          if (!m) throw new Error(`No book "${t}" in the series.`)
          return m.vault.project.id
        })
        f.edition.boxSet = readBoxSet({
          ...f.edition.boxSet,
          ...i.boxSet,
          ...(books ? { books } : {}),
        })
        done.push('box set')
      }
      if (i.bible) {
        if (f.edition.kind !== 'bible') throw new Error('bible is for a series bible edition.')
        const cur = f.edition.bible!
        const audience = (i.bible.audience ?? cur.audience) as typeof cur.audience
        // A new audience picks its sections, unless they are given too.
        const base =
          i.bible.audience && i.bible.audience !== cur.audience
            ? bibleDefaults(audience, cur.asOf)
            : cur
        f.edition.bible = readBible({ ...base, ...i.bible })
        done.push('bible')
      }
      if (done.length > (done.includes('settings') ? 1 : 0)) await save(c, f)
      if (!done.length)
        return 'Nothing to change: give settings, style, name, stores, language, boxSet or bible.'
      c.host.changed?.()
      return `Changed ${done.join(', ')} of ${f.edition.name ?? f.edition.from}.`
    }
    case 'create': {
      const kind = (i.kind ?? 'book') as EditionKind
      const seriesLevel = kind !== 'book'
      if (seriesLevel && !c.series)
        throw new Error(`A ${kind === 'bible' ? 'series bible' : 'box set'} needs a series.`)
      if (kind === 'bible' && !c.b.world) throw new Error('The project has no World or Research.')
      const from: PresetId =
        i.from ?? (kind === 'box-set' ? 'kdp-ebook' : kind === 'bible' ? 'print-6x9' : 'ebook')
      const e = newEdition(kind, from, {
        ...(i.name ? { name: i.name } : {}),
        ...(i.stores ? { stores: i.stores } : {}),
      })
      if (i.language) {
        const l = languageOf(c, e, i.language)
        if (l) e.language = l
      }
      const fs = seriesLevel ? c.series!.fs : c.fs
      const list = await readEditions(fs, seriesLevel ? 'series' : 'book')
      list.push(e)
      await writeEditions(fs, list)
      // Its box set, bible, settings and style, as a set would change them.
      const { boxSet, bible, settings, style } = i
      if (boxSet || bible || settings || style)
        await run(c, {
          action: 'set',
          edition: e.id,
          ...(boxSet ? { boxSet } : {}),
          ...(bible ? { bible } : {}),
          ...(settings ? { settings } : {}),
          ...(style ? { style } : {}),
        })
      c.host.changed?.()
      return `Created ${kind} edition ${e.name ?? from} (id ${e.id}).`
    }
    case 'delete': {
      const f = await find(c, i.edition)
      if (!f) throw new Error(`No edition "${i.edition}".`)
      if (!i.confirmed)
        return `Ask the writer before deleting ${f.edition.name ?? f.edition.from}, then call again with "confirmed": true.`
      const shipped = PRESETS.includes(f.edition.id as PresetId)
      // A shipped edition is only taken off the list, so it can come back.
      const list = shipped
        ? f.list.map((e) => (e.id === f.edition.id ? { ...e, hidden: true } : e))
        : f.list.filter((e) => e.id !== f.edition.id)
      await writeEditions(fsOf(c, f), list)
      if (!shipped) await resetEditionSettings(fsOf(c, f), f.edition)
      c.host.changed?.()
      return shipped
        ? `Took ${f.edition.from} off the list.`
        : `Deleted ${f.edition.name ?? f.edition.id}.`
    }
    case 'reset': {
      const f = await find(c, i.edition)
      if (!f) throw new Error(`No edition "${i.edition}".`)
      await resetEditionSettings(fsOf(c, f), f.edition)
      c.host.changed?.()
      return `${f.edition.name ?? f.edition.from} is back to its template’s settings.`
    }
    case 'styles': {
      const own = await projectFonts(c.fs).catch(() => [])
      return json({
        styles: (await styles(c)).map((x) => ({ ...x.style, home: x.home })),
        openings: OPENINGS,
        ornaments: ORNAMENTS.map((o) => ({ id: o.id, glyph: o.glyph })),
        elements: ELEMENTS,
        pairings: FONT_PAIRINGS,
        fonts: [
          ...FONT_LIBRARY.map((f) => ({
            family: f.family,
            category: f.category,
            smallCaps: f.smallCaps,
          })),
          ...own.map((f) => ({ family: f.family, imported: true, licence: f.embedding })),
        ],
        note: 'Writers import their own fonts (TTF/OTF) in Publish › Export › Design.',
      })
    }
    case 'style': {
      const st = (await styles(c)).find((x) => x.style.id === i.style)
      if (!st) throw new Error(`No style "${i.style}".`)
      return json({ ...st.style, home: st.home })
    }
    case 'save_style': {
      const all = await styles(c)
      const where = i.where ?? (c.series ? 'series' : 'book')
      if (where === 'series' && !c.series) throw new Error('This book is not in a series.')
      const fs = where === 'series' ? c.series!.fs : c.fs
      const existing = i.style
        ? all.find((x) => x.style.id === i.style && x.home !== 'builtin')
        : undefined
      const baseId = existing ? undefined : (i.base ?? i.style ?? 'classic')
      const base = existing?.style ?? all.find((x) => x.style.id === baseId)?.style
      if (!base) throw new Error(`No style "${baseId}".`)
      const fl = i.fields ?? {}
      const name = fl.name?.trim() || (existing ? base.name : `${base.name} (copy)`)
      const next: ExportStyle = JSON.parse(JSON.stringify(base)) as ExportStyle
      delete next.gallery
      next.name = name
      // A shipped style is never changed: changing one makes the writer's own copy.
      next.id = existing
        ? base.id
        : styleId(
            name,
            all.map((x) => x.style.id),
          )
      if (fl.pairing) {
        const p = FONT_PAIRINGS.find((x) => x.id === fl.pairing)
        if (!p) throw new Error(`No pairing "${fl.pairing}".`)
        next.fonts = { heading: p.heading, body: p.body }
      }
      if (fl.fonts) next.fonts = { ...next.fonts, ...fl.fonts }
      if (fl.opening) next.opening = fl.opening as ExportStyle['opening']
      for (const k of ['ornament', 'headingImage'] as const)
        if (fl[k] !== undefined) {
          if (fl[k]) next[k] = fl[k]
          else delete next[k]
        }
      if (fl.sceneBreak !== undefined) next.sceneBreak = fl.sceneBreak
      if (fl.dropCaps !== undefined) next.dropCaps = fl.dropCaps
      if (fl.smallCaps !== undefined) next.smallCaps = fl.smallCaps
      if (fl.elements) {
        const els = { ...(next.elements ?? {}) } as Record<string, unknown>
        for (const [k, v] of Object.entries(fl.elements))
          if (v === null) delete els[k]
          else els[k] = { ...((els[k] as object) ?? {}), ...v }
        next.elements = els as ExportStyle['elements']
      }
      const known = new Set([
        ...FONT_LIBRARY.map((f) => f.family),
        ...(await projectFonts(c.fs).catch(() => [])).map((f) => f.family),
      ])
      const unknown = [next.fonts.heading, next.fonts.body].filter((f) => !known.has(f))
      const clean = readStyle(next)
      if (!clean) throw new Error('That style is not valid.')
      await writeStyle(fs, clean)
      c.host.changed?.()
      return `Saved style ${clean.name} (id ${clean.id}) in the ${where}.${builtinStyle(i.style ?? '') ? ' Shipped styles stay as they are, so this is a copy.' : ''}${unknown.length ? ` Not in the library or the project's fonts: ${unknown.join(', ')}; import them or pick another.` : ''} Use set with style "${clean.id}" to dress an edition in it.`
    }
    case 'delete_style': {
      const st = (await styles(c)).find((x) => x.style.id === i.style && x.home !== 'builtin')
      if (!st)
        throw new Error(
          builtinStyle(i.style ?? '')
            ? 'Shipped styles cannot be deleted.'
            : `No style "${i.style}".`,
        )
      if (!i.confirmed)
        return `Ask the writer before deleting the style ${st.style.name}, then call again with "confirmed": true.`
      await deleteStyle(st.home === 'series' ? c.series!.fs : c.fs, st.style.id)
      c.host.changed?.()
      return `Deleted the style ${st.style.name}; editions in it go back to Classic.`
    }
    case 'links': {
      const cur = readPublish(c.b.vault.project)
      if (!i.links) return json(cur.stores ?? {})
      const stores = { ...(cur.stores ?? {}) } as Record<string, string>
      for (const [k, v] of Object.entries(i.links))
        if (v && v.trim()) {
          if (!/^https?:\/\//.test(v.trim()))
            throw new Error(`The ${k} link should start with https://.`)
          stores[k] = v.trim()
        } else delete stores[k]
      const next: PublishInfo = { ...cur }
      if (Object.keys(stores).length) next.stores = stores
      else delete next.stores
      await c.b.vault.saveProject({ publish: next })
      c.host.changed?.()
      return `Store links saved: ${Object.keys(stores).join(', ') || 'none'}.`
    }
    case 'check': {
      const f = await find(c, i.edition)
      if (!f) throw new Error(`No edition "${i.edition}".`)
      const input = await inputOf(c, f)
      const checks = await checkEdition(input, c.host.fonts ? { fonts: c.host.fonts } : {})
      return json(checks.length ? checks : [{ id: 'ready', level: 'ok' }])
    }
    case 'export': {
      if (!c.host.save) throw new Error('Exports are not available here.')
      const { book, series } = await editionsOf(c)
      const targets: Found[] = []
      if (i.all) {
        for (const e of book) if (!e.hidden) targets.push({ edition: e, level: 'book', list: book })
        for (const e of series)
          if (!e.hidden) targets.push({ edition: e, level: 'series', list: series })
      } else {
        for (const id of [...(i.edition ? [i.edition] : []), ...(i.editions ?? [])]) {
          const f = await find(c, id)
          if (!f) throw new Error(`No edition "${id}".`)
          targets.push(f)
        }
      }
      if (!targets.length) throw new Error('Name an edition, editions, or all: true.')
      const lines: string[] = []
      let snap = i.snapshot
      for (const f of targets) {
        const input = await inputOf(c, f)
        // "Export the book as an EPUB" is one EPUB: an edition made for several stores comes out
        // once per store only when the stores are named, or with every edition (all).
        if (
          !c.host.everyStore &&
          !i.all &&
          !i.stores?.length &&
          (f.edition.stores?.length ?? 0) > 1
        )
          input.edition = { ...f.edition, stores: [] }
        if (input.settings.format === 'pdf' && !c.host.typstPdf) {
          lines.push(`${f.edition.name ?? f.edition.from}: print PDF is not available here.`)
          continue
        }
        try {
          const files = await compileEdition(input, {
            ...(c.host.typstPdf ? { typstPdf: c.host.typstPdf } : {}),
            ...(c.host.fonts ? { fonts: c.host.fonts } : {}),
            ...(snap ? { snapshot: snap } : {}),
            ...(i.stores?.length ? { only: i.stores } : {}),
          })
          snap = undefined
          const where = await c.host.save(
            files.map((x) => ({ name: x.name, data: x.data, mime: x.mime })),
          )
          files.forEach((x, n) =>
            lines.push(
              where[n]
                ? `Exported ${x.name}${x.pages ? ` (${x.pages} pages)` : ''}: ${where[n]}`
                : `${x.name}: not saved (cancelled).`,
            ),
          )
        } catch (err) {
          lines.push(`${f.edition.name ?? f.edition.from}: ${(err as Error).message}`)
        }
        if (input.hidden && f.edition.kind === 'book')
          lines.push(
            `(${input.hidden} scenes hidden from Shiro were left out of ${f.edition.name ?? f.edition.from}.)`,
          )
      }
      return lines.join('\n')
    }
  }
}

/** Runs the export tool. Errors come back as text for the model. */
export async function runExport(
  host: ExportHost,
  input: unknown,
): Promise<{ text: string; isError?: boolean }> {
  const parsed = exportSchema.safeParse(input)
  if (!parsed.success) return { text: `Bad input: ${parsed.error.message}`, isError: true }
  try {
    const b = await host.book()
    const c: Ctx = {
      host,
      b,
      fs: b.vault.fs,
      lang: b.vault.project.language,
      series: (await host.series?.()) ?? null,
    }
    return { text: await run(c, parsed.data) }
  } catch (err) {
    return { text: String((err as Error).message ?? err), isError: true }
  }
}

/** The tool's JSON schema, for chat models. */
export const exportParameters = () =>
  z.toJSONSchema(exportSchema, { target: 'draft-7' }) as Record<string, unknown>
