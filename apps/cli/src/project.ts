import { stat } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import {
  kindForFolder,
  readCast,
  Vault,
  World,
  notebookRoot,
  type SeriesFile,
  type SeriesMember,
} from '@shiro/core'
import type { Book } from '@shiro/ai'
import { NodeFs } from './nodefs.js'

/** The folder a series or universe keeps around its books. */
async function isGroup(dir: string) {
  return new NodeFs(dir).exists('.shiro/series.json')
}

/**
 * Opens a folder as a Shiro project, any Markdown folder included. The World comes from the
 * outermost series or universe folder around the book, as in the app, or from the book itself.
 */
export async function openProject(
  path: string,
  say?: (note: string) => void,
  opts: { keep?: boolean } = {},
): Promise<Book> {
  const dir = resolve(path)
  const s = await stat(dir).catch(() => null)
  if (!s?.isDirectory()) throw new Error(`Not a folder: ${path}`)
  const fs = new NodeFs(dir)
  // The app sets an unreadable project.json aside and starts from defaults, and tells the
  // writer. A command must not do that quietly: a check or a build would pass on the defaults.
  const settings = '.shiro/project.json'
  if (await fs.exists(settings)) {
    try {
      JSON.parse(await fs.read(settings))
    } catch {
      throw new Error(
        `${path}/${settings} cannot be read: it is not valid JSON. Repair it, then run this again. Nothing was changed.`,
      )
    }
  }
  // A folder Shiro has not opened yet: a command cannot ask what it is, so it takes a Carnet for a
  // folder with `.obsidian/` or no `Manuscript/`, a book otherwise, as before, and says when it
  // took a Carnet (docs/specs/2026-12-06-carnet.md). A command that writes in the project keeps
  // that in `.shiro/`; one that only reads (`keep: false`) leaves the folder as it found it, so
  // counting a folder's words does not decide what it is for good.
  let kind: 'book' | 'carnet' | undefined
  if (!(await fs.exists(settings))) {
    kind = await kindForFolder(fs)
    if (kind === 'carnet')
      say?.(`${path} is not a Shiro project yet: read as a Carnet, pages in folders.`)
  }
  const vault = await Vault.open(
    fs,
    basename(dir),
    kind ? { kind, ...(kind === 'carnet' && opts.keep === false ? { keep: false } : {}) } : {},
  )
  let owner = fs
  for (let up = dirname(dir), i = 0; i < 2 && up !== dirname(up); up = dirname(up), i++)
    if (await isGroup(up)) owner = new NodeFs(up)
  const root = notebookRoot(vault.project)
  const world = await World.open(owner, root)
  return { vault, world, book: null, cast: readCast(vault.project.cast) }
}

/**
 * The series around a book folder, for box sets, series bibles and store links: its folder and
 * its books in reading order (those on this computer), or null for a standalone book.
 */
export async function openSeries(path: string): Promise<{
  name: string
  fs: NodeFs
  members: SeriesMember[]
  numbered: boolean
  backMatter?: SeriesFile['backMatter']
} | null> {
  const dir = resolve(path)
  const up = dirname(dir)
  if (!(await isGroup(up))) return null
  const fs = new NodeFs(up)
  let file: SeriesFile
  try {
    file = JSON.parse(await fs.read('.shiro/series.json')) as SeriesFile
  } catch {
    return null
  }
  if (file.level === 'universe') return null
  const members: SeriesMember[] = []
  let n = 0
  for (const item of file.items ?? []) {
    if (item.kind === 'series') continue
    n++
    const at = resolve(up, item.folder)
    if (!(await stat(at).catch(() => null))?.isDirectory()) continue
    members.push({ vault: await Vault.open(new NodeFs(at), item.folder), number: n })
  }
  return {
    name: file.name || basename(up),
    fs,
    members,
    numbered: file.numbering !== 'none',
    ...(file.backMatter ? { backMatter: file.backMatter } : {}),
  }
}
