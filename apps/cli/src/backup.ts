// `shiro backup` and `shiro restore`: the desktop app's automatic backups, from a terminal or a
// scheduled job. Copies land in the same layout the app uses (one folder per project, marked with
// BACKUP_MARKER), follow the same rules from @shiro/core, and the two can share a folder.
import { createHash } from 'node:crypto'
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import {
  BACKUP_MARKER,
  backupSkips,
  backupStamp,
  backupStored,
  backupsToRemove,
  BACKUP_DAILY,
  parseBackupStamp,
  safeFolderName,
  type BackupMarker,
} from '@shiro/core'
import { unzipSync, zipSync, type Zippable } from 'fflate'
import { NodeFs } from './nodefs.js'

export interface BackupCopy {
  file: string
  stamp: string
  size: number
}

export interface BackupSet extends BackupMarker {
  copies: BackupCopy[]
}

const isDir = async (p: string) => (await stat(p).catch(() => null))?.isDirectory() ?? false

/**
 * Every file of a project to back up, sorted, without anything under `exclude`: all of it, or
 * what lies under `under`.
 */
async function files(root: string, exclude: string, under = ''): Promise<string[]> {
  const out: string[] = []
  const walk = async (dir: string, rel: string) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const abs = join(dir, e.name)
      const r = rel ? `${rel}/${e.name}` : e.name
      if (abs === exclude || backupSkips(r)) continue
      // Folder links are not followed, so a link back up the tree cannot loop.
      if (e.isDirectory()) await walk(abs, r)
      else if (e.isFile() || (e.isSymbolicLink() && (await stat(abs).catch(() => null))?.isFile()))
        out.push(r)
    }
  }
  await walk(join(root, under), under)
  return out.sort()
}

/** What a book in a series shares with the series' other books, kept one folder up. */
const SHARED = ['World', 'Research', '.shiro/kinds']

/**
 * The files of a book's series (then of its universe) that the book uses, by their path in the
 * copy: the place each has in a book that is in no series. A copy of a book in a series is then a
 * whole book, with its characters, places and research, as the desktop app's copy is. A file the
 * book has itself at that path stays the one in the copy.
 */
async function sharedFiles(root: string, exclude: string, own: string[]) {
  const out = new Map<string, string>()
  const taken = new Set(own)
  let group = dirname(root)
  for (let level = 0; level < 2 && (await isGroup(group)); level++, group = dirname(group))
    for (const shared of SHARED) {
      if (!(await isDir(join(group, shared)))) continue
      // A folder that cannot be listed is left out of this copy; the book itself is not.
      for (const rel of await files(group, exclude, shared).catch(() => []))
        if (!taken.has(rel) && !out.has(rel)) out.set(rel, join(group, rel))
    }
  return out
}

const isGroup = async (dir: string) =>
  (await stat(join(dir, '.shiro', 'series.json')).catch(() => null))?.isFile() ?? false

/** The project's own id and title, so its copies stay together when it moves. */
async function projectKey(root: string): Promise<{ project: string; title: string }> {
  let json: { id?: unknown; title?: unknown } = {}
  try {
    json = JSON.parse(await readFile(join(root, '.shiro/project.json'), 'utf8')) as typeof json
  } catch {
    // A plain Markdown folder: named after its folder.
  }
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)
  return {
    project: text(json.id) ?? `path-${createHash('sha256').update(root).digest('hex')}`,
    title: text(json.title) ?? basename(root),
  }
}

async function readMarker(dir: string): Promise<BackupMarker | null> {
  try {
    const m = JSON.parse(await readFile(join(dir, BACKUP_MARKER), 'utf8')) as BackupMarker
    return typeof m.project === 'string' ? m : null
  } catch {
    return null
  }
}

/** The project folders in a backup folder, with what each says it holds. */
async function sets(folder: string): Promise<{ dir: string; marker: BackupMarker }[]> {
  const out: { dir: string; marker: BackupMarker }[] = []
  for (const e of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory()) continue
    const marker = await readMarker(join(folder, e.name))
    if (marker) out.push({ dir: join(folder, e.name), marker })
  }
  return out.sort((a, b) =>
    a.marker.title.toLowerCase().localeCompare(b.marker.title.toLowerCase()),
  )
}

/** The first folder for `name` in `parent` that does not exist yet: "Name", then "Name 2"… */
async function freeDir(parent: string, name: string) {
  let dir = join(parent, name)
  for (let n = 2; await stat(dir).catch(() => null); n++) dir = join(parent, `${name} ${n}`)
  return dir
}

/** One project's copies, newest first. */
async function copies(dir: string): Promise<BackupCopy[]> {
  const out: BackupCopy[] = []
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const stamp = e.isFile() ? parseBackupStamp(e.name) : null
    if (!stamp) continue
    const file = join(dir, e.name)
    out.push({ file, stamp, size: (await stat(file)).size })
  }
  return out.sort((a, b) =>
    a.stamp === b.stamp ? (a.file < b.file ? 1 : -1) : a.stamp < b.stamp ? 1 : -1,
  )
}

/** True when the zip holds exactly these files under `top`. */
function same(zip: Uint8Array, top: string, data: Map<string, Uint8Array>) {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(zip)
  } catch {
    return false
  }
  const names = Object.keys(entries).filter((n) => !n.endsWith('/'))
  if (names.length !== data.size) return false
  return names.every((n) => {
    const want = n.startsWith(`${top}/`) ? data.get(n.slice(top.length + 1)) : undefined
    const got = entries[n]!
    return !!want && want.length === got.length && want.every((b, i) => b === got[i])
  })
}

/**
 * Backs up a project into `folder`, unless its newest copy there already holds exactly what it
 * holds now, then keeps the `keep` newest copies plus one a day for the month before. A missing
 * folder is an error: it is never created, so an unplugged drive is not filled on this disk.
 */
export async function backupProject(
  project: string,
  to: string,
  keep: number,
  now = new Date(),
): Promise<{ file: string; made: boolean }> {
  const root = resolve(project)
  const folder = resolve(to)
  if (!(await isDir(root))) throw new Error(`Not a folder: ${project}`)
  if (!(await isDir(folder)))
    throw new Error(`The backup folder cannot be reached: ${to}. Shiro does not create it.`)

  const { project: id, title } = await projectKey(root)
  const name = safeFolderName(title)
  const top = safeFolderName(basename(root))
  const own = await files(root, folder)
  // Where each file of the copy lies on disk, by its path in the copy.
  const from = new Map(own.map((f) => [f, join(root, f)]))
  for (const [rel, abs] of await sharedFiles(root, folder, own)) from.set(rel, abs)
  const list = [...from.keys()].sort()
  const data = new Map<string, Uint8Array>()
  for (const f of list) data.set(f, new Uint8Array(await readFile(from.get(f)!)))

  let dir = (await sets(folder)).find((s) => s.marker.project === id)?.dir
  if (!dir) dir = await freeDir(folder, name)
  const newest = (await copies(dir))[0]
  if (newest && same(new Uint8Array(await readFile(newest.file)), top, data))
    return { file: newest.file, made: false }

  const marker: BackupMarker = { project: id, title, vault: root }
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, BACKUP_MARKER), JSON.stringify(marker, null, 2))

  const tree: Zippable = {}
  for (const f of list) {
    const mtime = (await stat(from.get(f)!)).mtime
    tree[`${top}/${f}`] = [data.get(f)!, { level: backupStored(f) ? 0 : 6, mtime }]
  }
  const zip = zipSync(tree)

  // A copy made in the same second as another takes the next free second.
  let at = now
  let file = join(dir, `${name} ${backupStamp(at)}.zip`)
  while (await stat(file).catch(() => null)) {
    at = new Date(at.getTime() + 1000)
    file = join(dir, `${name} ${backupStamp(at)}.zip`)
  }
  // Written beside it under a temp name, flushed, read back, then moved in place.
  const tmp = join(dir, `.${basename(file)}.shiro-tmp`)
  try {
    const fh = await open(tmp, 'w')
    try {
      await fh.writeFile(zip)
      await fh.sync()
    } finally {
      await fh.close()
    }
    const back = unzipSync(new Uint8Array(await readFile(tmp)))
    if (Object.keys(back).length !== list.length) throw new Error('The backup did not read back')
    await rename(tmp, file)
  } catch (e) {
    await rm(tmp, { force: true })
    throw e
  }

  const all = await copies(dir)
  for (const i of backupsToRemove(
    all.map((c) => c.stamp),
    keep,
    BACKUP_DAILY,
  ))
    await rm(all[i]!.file, { force: true })
  return { file, made: true }
}

/** Every project's copies in a backup folder, newest first. */
export async function listBackups(to: string): Promise<BackupSet[]> {
  const folder = resolve(to)
  if (!(await isDir(folder))) throw new Error(`Not a folder: ${to}`)
  const out: BackupSet[] = []
  for (const s of await sets(folder)) {
    const c = await copies(s.dir)
    if (c.length) out.push({ ...s.marker, copies: c })
  }
  return out
}

/**
 * Unpacks a backup, or any zip of a project, as a new folder in `into`, named after the project
 * and the time. Files go to a temp folder first, so a failed restore leaves nothing behind;
 * paths that would leave the folder are refused. Never overwrites a folder.
 */
export async function restoreBackup(zipPath: string, into: string, now = new Date()) {
  const parent = resolve(into)
  if (!(await isDir(parent))) throw new Error(`Not a folder: ${into}`)
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(new Uint8Array(await readFile(zipPath)))
  } catch (e) {
    throw new Error(`Not a zip file: ${zipPath} (${(e as Error).message})`, { cause: e })
  }
  const paths = Object.keys(entries).map((p) => p.replace(/\\/g, '/'))
  for (const p of paths)
    if (p.startsWith('/') || /^[a-z]:/i.test(p) || p.split('/').includes('..'))
      throw new Error(`Unsafe path in the backup: ${p}`)
  const filesOnly = paths.filter((p) => !p.endsWith('/'))
  const tops = new Set(paths.map((p) => p.split('/')[0]))
  const top = tops.size === 1 && filesOnly.every((p) => p.includes('/')) ? [...tops][0]! : null
  const stem = basename(zipPath).replace(/\.zip$/i, '')
  const base = safeFolderName(top ?? stem.replace(/ \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}$/, ''))

  const tmp = await freeDir(parent, `.${base}.shiro-tmp`)
  try {
    const fs = new NodeFs(tmp)
    await fs.mkdir('')
    for (const [raw, data] of Object.entries(entries)) {
      const p = raw.replace(/\\/g, '/')
      const rel = top ? p.slice(top.length + 1) : p
      if (!rel) continue
      if (rel.endsWith('/')) await fs.mkdir(rel.replace(/\/+$/, ''))
      else await fs.writeBytes(rel, data)
    }
    const when = backupStamp(now).slice(0, 16)
    const dest = await freeDir(parent, `${base} restored ${when}`)
    await rename(tmp, dest)
    return dest
  } catch (e) {
    await rm(tmp, { recursive: true, force: true })
    throw e
  }
}
