import { isTextIn } from '../sync/doc'
import { join, type VaultFs } from '../vault/fs'
import { KINDS_DIR } from './customkinds'
import type { GroupItem, SeriesFile } from './series'

/**
 * Series on Shiro Cloud (docs/series/cloud.md): a series is a document of files holding exactly
 * what the series folder holds on disk, less its books, which stay projects of their own. These
 * helpers work on any `VaultFs`, so the same code moves a series folder into a document and back,
 * with every path unchanged.
 */

export const SERIES_FILE = '.shiro/series.json'

/** What goes up from a book to its series when it joins: the shared World and its kinds. */
export const SERIES_ROOTS = ['World', 'Research', KINDS_DIR] as const

/** A series file as text, or null when it is not one. */
export function parseSeriesFile(text: string): SeriesFile | null {
  try {
    const f = JSON.parse(text) as Partial<SeriesFile>
    if (!f || typeof f !== 'object' || typeof f.name !== 'string' || !Array.isArray(f.items))
      return null
    // As written: a series that goes to the cloud and back is the same file, nothing added.
    return { ...f, level: f.level ?? 'series' } as SeriesFile
  } catch {
    return null
  }
}

export const writeSeriesFile = (fs: VaultFs, f: SeriesFile) =>
  fs.write(SERIES_FILE, `${JSON.stringify(f, null, 2)}\n`)

/** Every file under `dir` in `from`, written at the same path in `to`. Returns the paths. */
export async function copyTree(
  from: VaultFs,
  to: VaultFs,
  dir = '',
  skip: (path: string) => boolean = () => false,
): Promise<string[]> {
  const out: string[] = []
  const walk = async (d: string) => {
    for (const e of await from.list(d).catch(() => [])) {
      const p = join(d, e.name)
      if (skip(p)) continue
      if (e.kind === 'dir') {
        await to.mkdir(p)
        await walk(p)
        continue
      }
      if (isTextIn(from, p)) await to.write(p, await from.read(p))
      else await to.writeBytes(p, await from.readBytes(p))
      out.push(p)
    }
  }
  await walk(dir)
  return out
}

/** Removes a folder and everything in it. */
export async function removeTree(fs: VaultFs, dir: string): Promise<void> {
  for (const e of await fs.list(dir).catch(() => [])) {
    const p = join(dir, e.name)
    if (e.kind === 'dir') await removeTree(fs, p)
    else await fs.remove(p)
  }
  await fs.remove(dir).catch(() => {})
}

/**
 * Moves a book's World, Research and custom kinds up to its series (Make a series, the first
 * book): copied first, then removed from the book, so nothing is lost if the copy fails.
 */
export async function liftWorld(book: VaultFs, series: VaultFs): Promise<string[]> {
  const moved: string[] = []
  for (const root of SERIES_ROOTS) moved.push(...(await copyTree(book, series, root)))
  await dropWorld(book)
  return moved
}

/** A book's own World, Research and custom kinds removed: the series' are its now. */
export async function dropWorld(book: VaultFs): Promise<void> {
  for (const root of SERIES_ROOTS) await removeTree(book, root)
}

/**
 * A series folder as a series document: everything but its books' folders, `items` naming each
 * book's cloud project (`projects`: folder name to project id). Paths are kept as they are.
 */
export async function seriesToDocument(
  folder: VaultFs,
  doc: VaultFs,
  projects: Record<string, string>,
): Promise<SeriesFile> {
  const file = parseSeriesFile(await folder.read(SERIES_FILE))
  if (!file) throw new Error('Not a series folder')
  const books = new Set(file.items.map((i) => i.folder))
  await copyTree(folder, doc, '', (p) => books.has(p.split('/')[0]!) || p === SERIES_FILE)
  const next: SeriesFile = {
    ...file,
    items: file.items.map((i): GroupItem => {
      const project = projects[i.folder]
      return project ? { ...i, project } : i
    }),
  }
  await writeSeriesFile(doc, next)
  return next
}

/**
 * A series document as a series folder: its files at the same paths, `items` without the cloud
 * project ids (the books are folders again). The books themselves are written by the caller.
 */
export async function documentToSeries(doc: VaultFs, folder: VaultFs): Promise<SeriesFile> {
  const file = parseSeriesFile(await doc.read(SERIES_FILE))
  if (!file) throw new Error('Not a series document')
  await copyTree(doc, folder, '', (p) => p === SERIES_FILE)
  const next: SeriesFile = {
    ...file,
    items: file.items.map(({ project: _, ...i }) => i),
  }
  await writeSeriesFile(folder, next)
  return next
}
