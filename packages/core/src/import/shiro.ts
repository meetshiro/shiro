// Shiro projects: a project folder, or the zip Export and backups make, brought in as a new project.
import { langOf } from '../language'
import { bookOf, notebookRoot, typeOf } from '../book'
import { duplicateVault, TEXT_FILE } from '../vault/copy'
import { MemoryFs, type VaultFs } from '../vault/fs'
import { META_DIR, Vault, type BinderNode } from '../vault/vault'
import type { SeriesFile } from '../world/series'
import type { WorldRoot } from '../world/kinds'
import { World } from '../world/world'
import type { ProjectType } from '../project'
import type { ImportNode, ImportPlan, ImportSource, ReportItem } from './plan'

const PROJECT = `${META_DIR}/project.json`
const SERIES = `${META_DIR}/series.json`

/**
 * What a source offers to import: a project, where its folder starts in the source and what it is
 * called, or a whole series (`books` set) when the source holds the series' folder.
 */
export interface ShiroProject {
  /** The folder's path in the source, with a trailing `/`, or '' for the source itself. */
  root: string
  title: string
  /** The series it was a book of, when the source holds the series' folder around it. */
  series?: string
  /** A whole series: how many books it holds. */
  books?: number
}

/** One book of a whole series, read from the source. */
export interface ShiroSeriesBook {
  /** Its folder in the series, as `series.json` lists it. */
  folder: string
  title: string
  type: ProjectType
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  fs: VaultFs
}

/** A whole series, read from the source: its own files and its books in reading order. */
export interface ShiroSeriesImport {
  /** The series' folder without its books: `series.json`, World, Research, kinds. */
  fs: VaultFs
  books: ShiroSeriesBook[]
}

/** What a plan of a Shiro project carries beyond the binder preview. */
export interface ShiroImport {
  /** The project's files, read from the source; `applyImport` copies them as a new project. */
  fs: VaultFs
  /** Every project the source holds, for a zip of several (Home's Export) or a series. */
  projects: ShiroProject[]
  /** The one this plan imports. */
  root: string
  /** Entries in its World or Research, including those the series held. */
  entries: number
  /** A whole series, made book by book with `applySeriesImport`. */
  series?: ShiroSeriesImport
}

/** Where `.shiro/project.json` sits, outside any trash: each is a project's folder. */
function roots(source: ImportSource): string[] {
  const out: string[] = []
  for (const f of source.files) {
    const p = f.replace(/\\/g, '/')
    if (p !== PROJECT && !p.endsWith(`/${PROJECT}`)) continue
    const root = p.slice(0, -PROJECT.length)
    if (root.split('/').some((s) => s === '.trash' || s === META_DIR)) continue
    out.push(root)
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

/** Whether the source is a Shiro project, or holds some: a folder, its zip, a series' zip. */
export function isShiro(source: ImportSource): boolean {
  return roots(source).length > 0
}

const parentOf = (root: string) => {
  const trimmed = root.replace(/\/$/, '')
  const i = trimmed.lastIndexOf('/')
  return i < 0 ? '' : trimmed.slice(0, i + 1)
}

async function json<T>(source: ImportSource, path: string): Promise<T | null> {
  try {
    const v = JSON.parse(new TextDecoder().decode(await source.read(path))) as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : null
  } catch {
    return null
  }
}

/** Where `.shiro/series.json` of a series (not a universe) sits, around at least one book. */
async function seriesRoots(source: ImportSource, books: string[]): Promise<string[]> {
  const out: string[] = []
  for (const f of source.files) {
    const p = f.replace(/\\/g, '/')
    if (p !== SERIES && !p.endsWith(`/${SERIES}`)) continue
    const root = p.slice(0, -SERIES.length)
    if (root.split('/').some((s) => s === '.trash' || s === META_DIR)) continue
    const file = await json<Partial<SeriesFile>>(source, p)
    if (!file || (file.level && file.level !== 'series')) continue
    if (books.some((b) => b !== root && parentOf(b) === root)) out.push(root)
  }
  return out
}

/**
 * The projects a source holds, with their titles and the series around them, in folder order.
 * With `series`, a series whose folder the source holds is offered whole as well, before its books.
 */
export async function shiroProjects(
  source: ImportSource,
  opts: { series?: boolean } = {},
): Promise<ShiroProject[]> {
  const has = new Set(source.files.map((f) => f.replace(/\\/g, '/')))
  const books = roots(source)
  const out: ShiroProject[] = []
  for (const root of books) {
    const project = await json<{ title?: unknown }>(source, `${root}${PROJECT}`)
    const folder = root.replace(/\/$/, '').split('/').pop() || source.name
    const title = typeof project?.title === 'string' && project.title ? project.title : folder
    const around = parentOf(root)
    const series =
      root && has.has(`${around}${SERIES}`)
        ? await json<Partial<SeriesFile>>(source, `${around}${SERIES}`)
        : null
    out.push({
      root,
      title,
      ...(series ? { series: seriesName(series, around) } : {}),
    })
  }
  if (opts.series)
    for (const root of await seriesRoots(source, books)) {
      const file = await json<Partial<SeriesFile>>(source, `${root}${SERIES}`)
      out.push({
        root,
        title: seriesName(file, root || source.name),
        books: books.filter((b) => b !== root && parentOf(b) === root).length,
      })
    }
  return out.sort((a, b) => a.root.localeCompare(b.root, undefined, { numeric: true }))
}

const seriesName = (file: Partial<SeriesFile> | null, folder: string) =>
  typeof file?.name === 'string' && file.name
    ? file.name
    : folder.replace(/\/$/, '').split('/').pop() || 'Series'

/** Copies the files under `prefix` into `fs`, as text or bytes as Shiro writes them. */
async function load(
  source: ImportSource,
  prefix: string,
  fs: MemoryFs,
  keep: (rel: string) => boolean,
  to = '',
) {
  for (const f of source.files) {
    const p = f.replace(/\\/g, '/')
    if (!p.startsWith(prefix) || p.endsWith('/')) continue
    const rel = p.slice(prefix.length)
    if (!rel || !keep(rel)) continue
    const data = await source.read(f)
    if (TEXT_FILE.test(rel)) await fs.write(`${to}${rel}`, new TextDecoder().decode(data))
    else await fs.writeBytes(`${to}${rel}`, data)
  }
}

/** The binder as import nodes: titles, text and fields, for the preview and the AI's import. */
async function nodesOf(vault: Vault, list: BinderNode[]): Promise<ImportNode[]> {
  const out: ImportNode[] = []
  for (const n of list) {
    if (n.kind === 'folder') {
      out.push({
        title: n.title,
        kind: 'folder',
        meta: {},
        children: await nodesOf(vault, n.children),
      })
      continue
    }
    const doc = await vault.readScene(n.id).catch(() => null)
    const meta = { ...(doc?.data ?? n.meta) }
    delete meta.id
    out.push({ title: n.title, kind: n.kind, body: doc?.body ?? '', meta, children: [] })
  }
  return out
}

/** The files of one book under `root`, without the trash, this device's cache and stats. */
async function readBook(source: ImportSource, root: string, inner: string[]) {
  const fs = new MemoryFs()
  await load(source, root, fs, (rel) => {
    if (inner.some((r) => `${root}${rel}`.startsWith(r))) return false
    return !/^(\.trash|\.shiro\/(cache|stats))\//.test(rel)
  })
  // What the trash held: the items its log names.
  const log = source.files.includes(`${root}.trash/.log.json`)
    ? await json<Record<string, unknown>>(source, `${root}.trash/.log.json`)
    : null
  return { fs, trash: log ? Object.keys(log).length : 0 }
}

async function opened(fs: MemoryFs, title: string) {
  const vault = await Vault.open(fs, title)
  await vault.scan()
  return vault
}

const countEntries = (fs: VaultFs, root: WorldRoot) =>
  World.open(fs, root)
    .then((w) => w.list().length)
    .catch(() => 0)

/**
 * A Shiro project, read whole: everything Shiro wrote comes along (ids, `.shiro` settings, World,
 * Board, history, comments), so the new project is the same book under a new project id. The
 * device's cache, its daily word stats and the trash stay behind, as Duplicate leaves them. A
 * book from a series' folder comes in standalone, with the series' World or Research as its own.
 * With `series`, a series whose folder the source holds can be picked whole (`planSeries`).
 */
export async function planShiro(
  source: ImportSource,
  opts: { project?: string; series?: boolean } = {},
): Promise<ImportPlan> {
  const projects = await shiroProjects(source, opts)
  // A whole series comes first when the source holds several of its books; a zip of one book
  // exported from inside it, with its series' folder around it, is that book.
  const picked =
    projects.find((p) => p.root === opts.project) ??
    projects.find((p) => !p.books || p.books > 1) ??
    projects[0]
  if (!picked) throw new Error('Not a Shiro project')
  if (picked.books) return planSeries(source, projects, picked)
  const { root } = picked
  // Other projects inside this one's folder are not part of it.
  const inner = projects.map((p) => p.root).filter((r) => r !== root && r.startsWith(root))
  const { fs, trash } = await readBook(source, root, inner)
  const report: ReportItem[] = []
  if (picked.series) {
    // The series' World and Research become the book's own, where the book has none.
    const around = parentOf(root)
    const project = JSON.parse(await fs.read(PROJECT)) as Record<string, unknown>
    const series = await json<Record<string, unknown>>(source, `${around}${SERIES}`)
    const own = notebookRoot(project, series)
    for (const dir of new Set([own, 'World', 'Research'])) {
      if ((await fs.list(dir)).length) continue
      await load(source, `${around}${dir}/`, fs, () => true, `${dir}/`)
    }
    if (series) await fs.write(PROJECT, `${JSON.stringify(standalone(project, series), null, 2)}\n`)
    report.push({ key: 'series', items: [picked.series] })
  }
  if (trash) report.push({ key: 'trash', count: trash })
  const others = projects.filter((p) => p.root !== root && !p.books)
  if (others.length) report.push({ key: 'otherProjects', items: others.map((p) => p.title) })

  const vault = await opened(fs, picked.title)
  const { format } = bookOf(vault.project)
  return {
    kind: 'shiro',
    title: vault.project.title || picked.title,
    language: langOf(vault.project.language),
    type: typeOf(vault.project),
    ...(format !== 'prose' ? { format } : {}),
    manuscript: await nodesOf(vault, vault.manuscript.children),
    notes: await nodesOf(vault, vault.notes.children),
    entries: [],
    files: [],
    labels: [],
    statuses: [],
    report,
    shiro: { fs, projects, root, entries: await countEntries(fs, notebookRoot(vault.project)) },
  }
}

/**
 * A whole series: each book read whole, in the reading order `series.json` gives, and the
 * series' own folder (its settings, World, Research and custom kinds). In the preview each book
 * is a folder around its chapters.
 */
async function planSeries(
  source: ImportSource,
  projects: ShiroProject[],
  picked: ShiroProject,
): Promise<ImportPlan> {
  const { root } = picked
  const file = (await json<Partial<SeriesFile>>(source, `${root}${SERIES}`)) ?? {}
  const order = (file.items ?? []).map((i) => i.folder)
  const folderOf = (r: string) => r.slice(root.length).replace(/\/$/, '')
  const rank = (r: string) => {
    const i = order.indexOf(folderOf(r))
    return i < 0 ? order.length : i
  }
  const bookRoots = projects
    .filter((p) => !p.books && p.root !== root && parentOf(p.root) === root)
    .map((p) => p.root)
    .sort((a, b) => rank(a) - rank(b))
  const folders = new Set(bookRoots.map(folderOf))

  const books: ShiroSeriesBook[] = []
  const manuscript: ImportNode[] = []
  const notes: ImportNode[] = []
  let trash = 0
  for (const r of bookRoots) {
    const read = await readBook(source, r, [])
    trash += read.trash
    const vault = await opened(read.fs, folderOf(r))
    const title = vault.project.title || folderOf(r)
    books.push({
      folder: folderOf(r),
      title,
      type: typeOf(vault.project, file),
      language: langOf(vault.project.language),
      fs: read.fs,
    })
    manuscript.push({
      title,
      kind: 'folder',
      meta: {},
      children: await nodesOf(vault, vault.manuscript.children),
    })
    notes.push(...(await nodesOf(vault, vault.notes.children)))
  }
  const fs = new MemoryFs()
  // Series in the series' folder (a universe's) and books are not the series' own files.
  const inner = projects.map((p) => p.root).filter((r) => r !== root && r.startsWith(root))
  await load(source, root, fs, (rel) => {
    if (folders.has(rel.split('/')[0]!)) return false
    if (inner.some((r) => `${root}${rel}`.startsWith(r))) return false
    return !/^(\.trash|\.shiro\/(cache|stats))\//.test(rel)
  })

  const report: ReportItem[] = []
  if (trash) report.push({ key: 'trash', count: trash })
  const others = projects.filter((p) => p.root !== root && !(parentOf(p.root) === root && !p.books))
  if (others.length) report.push({ key: 'otherProjects', items: others.map((p) => p.title) })
  const first = books[0]
  const notebook = first
    ? notebookRoot(JSON.parse(await first.fs.read(PROJECT)) as Record<string, unknown>, file)
    : 'World'
  return {
    kind: 'shiro',
    title: picked.title,
    language: first?.language ?? 'en',
    type: first?.type ?? 'novel',
    manuscript,
    notes,
    entries: [],
    files: [],
    labels: [],
    statuses: [],
    report,
    shiro: {
      fs,
      projects,
      root,
      entries: await countEntries(fs, notebook),
      series: { fs, books },
    },
  }
}

/** What making a series takes from the app: the backend's own series calls. */
export interface SeriesIo {
  /** Makes a standalone project that `fill` writes. Returns its id. */
  create(book: CreatedBook, fill: (fs: VaultFs) => Promise<void>): Promise<string>
  /** Makes that project book 1 of a new series. Returns its id after the move and the series' files. */
  start(id: string, name: string): Promise<{ id: string; fs: VaultFs }>
  /** Adds a book that `fill` writes at the end of the series. Returns its id. */
  add(book: CreatedBook, fill: (fs: VaultFs) => Promise<void>): Promise<string>
}

export interface CreatedBook {
  title: string
  type: ProjectType
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
}

/**
 * Makes a whole series from a plan (`planShiro` with a series picked): book 1 as a project, then
 * a series around it, then its other books, each copied whole under a new project id. The
 * series' World, Research and settings are written into the series' folder; its reading order,
 * in-world order and release plan follow the books' new folders, and what named a book by its
 * old project id (fields per book, threads) names the new one. Returns the first book's id.
 */
export async function applySeriesImport(
  plan: ImportPlan,
  io: SeriesIo,
  opts: { title?: string } = {},
): Promise<string> {
  const series = plan.shiro?.series
  if (!series?.books.length) throw new Error('This series has no book to import')
  const name = opts.title?.trim() || plan.title
  /** Old project id to new, for every book. */
  const ids = new Map<string, string>()
  const fill = (book: ShiroSeriesBook) => async (to: VaultFs) => {
    const old = (JSON.parse(await book.fs.read(PROJECT)) as { id?: string }).id
    await duplicateVault(book.fs, to, book.title)
    const made = (JSON.parse(await to.read(PROJECT)) as { id: string }).id
    if (old) ids.set(old, made)
  }
  const meta = (b: ShiroSeriesBook): CreatedBook => ({
    title: b.title,
    type: b.type,
    language: b.language,
  })
  const [first, ...rest] = series.books
  const made = await io.create(meta(first!), fill(first!))
  const started = await io.start(made, name)
  for (const b of rest) await io.add(meta(b), fill(b))

  const renamed = (text: string) => {
    for (const [from, to] of ids) text = text.split(from).join(to)
    return text
  }
  const to = started.fs
  const files = new MemoryFs()
  await copyTree(series.fs, files)
  for (const [p, f] of files.files) {
    if (p === SERIES) continue
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''
    if (dir) await to.mkdir(dir)
    if (f.bytes) await to.writeBytes(p, f.bytes)
    else await to.write(p, renamed(f.text))
  }
  // The series file: what the source set, with the new series' id and its books' new folders.
  const now = JSON.parse(await to.read(SERIES)) as SeriesFile
  const was = (
    files.files.has(SERIES) ? JSON.parse(renamed(files.files.get(SERIES)!.text)) : {}
  ) as Partial<SeriesFile>
  const folder = new Map(series.books.map((b, i) => [b.folder, now.items[i]?.folder ?? b.folder]))
  // What the source set wins, but for what names this series and where its books are now.
  const out: SeriesFile = {
    ...now,
    ...was,
    id: now.id,
    name,
    level: 'series',
    items: now.items,
    ...(was.chronology ? { chronology: was.chronology.map((f) => folder.get(f) ?? f) } : {}),
    ...(was.releases
      ? { releases: was.releases.map((r) => ({ ...r, folder: folder.get(r.folder) ?? r.folder })) }
      : {}),
  }
  await to.write(SERIES, `${JSON.stringify(out, null, 2)}\n`)
  return started.id
}

/** Every file of `from` into `to`, text as text and bytes as bytes. */
async function copyTree(from: VaultFs, to: MemoryFs, dir = '') {
  for (const e of await from.list(dir)) {
    const p = dir ? `${dir}/${e.name}` : e.name
    if (e.kind === 'dir') await copyTree(from, to, p)
    else if (TEXT_FILE.test(p)) await to.write(p, await from.read(p))
    else await to.writeBytes(p, await from.readBytes(p))
  }
}

/**
 * A book's settings once it leaves its series: what the series set for all its books (genre,
 * extensions, shared scene fields) becomes the book's own, so it reads and looks the same.
 */
function standalone(
  project: Record<string, unknown>,
  series: Record<string, unknown>,
): Record<string, unknown> {
  const out = { ...project }
  if (!(typeof out.genre === 'string' && out.genre) && typeof series.genre === 'string')
    out.genre = series.genre
  const list = (v: unknown) => (Array.isArray(v) ? v : [])
  const extensions = [...new Set([...list(series.extensions), ...list(out.extensions)])]
  if (extensions.length) out.extensions = extensions
  const fields = list(out.fields) as { key?: unknown }[]
  const have = new Set(fields.map((f) => f?.key))
  const id = typeof project.id === 'string' ? project.id : ''
  const shared = (list(series.fields) as { key?: unknown; books?: unknown }[])
    .filter((f) => f && typeof f === 'object' && !have.has(f.key))
    .filter((f) => !Array.isArray(f.books) || !f.books.length || f.books.includes(id))
    .map(({ books: _books, ...f }) => f)
  if (shared.length && (out.fields === undefined || Array.isArray(out.fields)))
    out.fields = [...fields, ...shared]
  return out
}
