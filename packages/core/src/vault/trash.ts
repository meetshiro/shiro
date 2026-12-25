// The project's trash (`.trash/`): what was moved there and when, with the files that went with
// it (an entry's pictures and documents, an Inbox item's attachments), so restoring brings them
// back and emptying frees the space they take. A log beside them (`.trash/.log.json`) keeps the
// day each item came, its place before, and its files; something trashed before the log existed
// is entered on first sight.
import { parseFile } from './frontmatter'
import { basename, dirname, join, trashPath, type VaultFs } from './fs'
import { splitName } from './names'

/** Whether the project in `fs` is a Carnet, from its `project.json`. */
export async function isCarnetFolder(fs: VaultFs): Promise<boolean> {
  try {
    const p = JSON.parse(await fs.read(join('.shiro', 'project.json'))) as { kind?: unknown }
    return p?.kind === 'carnet'
  } catch {
    return false
  }
}

const TRASH_DIR = '.trash'
export const TRASH_LOG = '.trash/.log.json'
/** How long the trash keeps something before it empties itself, unless the project says. */
export const TRASH_DAYS = 30

/** The days a project's trash keeps things (`trashDays`): 0 until emptied by hand. */
export function trashDays(project: { trashDays?: unknown }): number {
  const d = project.trashDays
  return typeof d === 'number' && Number.isFinite(d) && d >= 0 ? Math.floor(d) : TRASH_DAYS
}

/** Empties what the trash has kept longer than the project's days; nothing when they are 0. */
export async function tidyTrash(
  fs: VaultFs,
  project: { trashDays?: unknown },
  now = new Date(),
): Promise<{ items: number; bytes: number }> {
  const days = trashDays(project)
  if (!days || !(await fs.exists(TRASH_DIR))) return { items: 0, bytes: 0 }
  return emptyTrash(fs, new Date(now.getTime() - days * 86_400_000), now)
}

export interface TrashRecord {
  /** When it went to the trash, ISO. */
  at: string
  /** Where it was. */
  from: string
  /** Files that went with it: where each was, and where it lies in the trash. */
  files?: { from: string; to: string }[]
  /**
   * Why a lone file came here when the writer did not trash it themselves: a cover replaced, an
   * image the writer cleared as unused. Shown in words of the day it is read (never stored as
   * words, so it follows the app's language).
   */
  reason?: TrashReason
  /** The Notebook entry a scene or chapter was moved into (dragged out of Write): its name. */
  movedTo?: string
}

/** Why a file went to the trash on its own (`trashAside`). */
export type TrashReason =
  | 'cover-replaced'
  | 'photo-replaced'
  | 'image-replaced'
  | 'font-replaced'
  | 'unused-image'
  | 'edited-since'
  /** Something Shiro made that the writer deleted: a report, a reader of their own. */
  | 'deleted'
  | 'merged'
  | 'replaced'
  /**
   * A file a template action made, taken back by its undo (docs/templates/README.md, “History”).
   */
  | 'undone'

/** By the item's path in the trash. */
export type TrashLog = Record<string, TrashRecord>

export type TrashKind = 'scene' | 'chapter' | 'note' | 'entry' | 'inbox' | 'translation' | 'file'

export interface TrashItem extends TrashRecord {
  /** Where it lies in the trash. */
  path: string
  kind: TrashKind
  title: string
  /** Bytes, its files included, when the file system knows them. */
  bytes: number
  folder: boolean
}

// One change to the log at a time per project: two trashes at once must not lose one another.
const queues = new WeakMap<VaultFs, Promise<unknown>>()
function inTurn<T>(fs: VaultFs, work: () => Promise<T>): Promise<T> {
  const next = (queues.get(fs) ?? Promise.resolve()).catch(() => undefined).then(work)
  queues.set(fs, next)
  return next
}

export async function readTrashLog(fs: VaultFs): Promise<TrashLog> {
  try {
    if (!(await fs.exists(TRASH_LOG))) return {}
    const v = JSON.parse(await fs.read(TRASH_LOG)) as unknown
    return v && typeof v === 'object' ? (v as TrashLog) : {}
  } catch {
    return {}
  }
}

async function changeLog(fs: VaultFs, change: (log: TrashLog) => void) {
  await inTurn(fs, async () => {
    const log = await readTrashLog(fs)
    change(log)
    await fs.mkdir(TRASH_DIR)
    await fs.write(TRASH_LOG, `${JSON.stringify(log, null, 2)}\n`)
  })
}

/**
 * Notes that `trashed` came to the trash from `from`, with the files that went with it. Kept
 * going when the log cannot be written (a co-author whose role does not reach it): the item is
 * still in the trash, entered on first sight later.
 */
export async function noteTrashed(
  fs: VaultFs,
  trashed: string,
  from: string,
  files: { from: string; to: string }[] = [],
  at = new Date(),
): Promise<void> {
  await changeLog(fs, (log) => {
    log[trashed] = { at: at.toISOString(), from, ...(files.length ? { files } : {}) }
  }).catch(() => undefined)
}

/** Notes that an item in the trash was moved into the Notebook as `entry` (Restore leaves it). */
export async function noteMovedTo(fs: VaultFs, trashed: string, entry: string): Promise<void> {
  await changeLog(fs, (log) => {
    const rec = log[trashed]
    if (rec) rec.movedTo = entry
  }).catch(() => undefined)
}

/**
 * Puts a file aside in the trash instead of deleting or overwriting it: a cover replaced, an image
 * cleared as unused, a file an undo would have removed after the writer changed it. The one way a
 * writer's file leaves its place (docs/files/never-lose-a-file.md). Returns where it went, or null
 * when there was no file.
 */
export async function trashAside(
  fs: VaultFs,
  path: string,
  reason: TrashReason,
  at = new Date(),
): Promise<string | null> {
  if (!(await fs.exists(path))) return null
  const to = await trashFile(fs, path)
  await changeLog(fs, (log) => {
    log[to] = { at: at.toISOString(), from: path, reason }
  }).catch(() => undefined)
  return to
}

/** Moves a file into the trash beside an item, returning where it went. */
export async function trashFile(fs: VaultFs, path: string): Promise<string> {
  const to = await trashPath(fs, path)
  await fs.mkdir(dirname(to))
  await fs.rename(path, to)
  return to
}

/**
 * Takes an item's record out of the log and puts its files back where they were (beside, under a
 * free name, when something took their place). The item itself is moved back by its owner (the
 * vault, the World), which knows where it goes. Returns the record, or null without one.
 */
export async function takeFromTrash(fs: VaultFs, trashed: string): Promise<TrashRecord | null> {
  const log = await readTrashLog(fs)
  const rec = log[trashed]
  if (!rec) return null
  // Items an earlier version put inside this one's folder are not part of it: they move to a
  // place of their own in the trash before it leaves.
  for (const [inner, r] of Object.entries(log)) {
    if (inner === trashed || !isUnder(inner, trashed) || !(await fs.exists(inner))) continue
    const to = await trashPath(fs, r.from)
    await fs.mkdir(dirname(to))
    await fs.rename(inner, to)
    await changeLog(fs, (l) => {
      l[to] = r
      delete l[inner]
    }).catch(() => undefined)
  }
  for (const f of rec.files ?? []) {
    if (!(await fs.exists(f.to))) continue
    await fs.mkdir(dirname(f.from))
    await fs.rename(f.to, await freePath(fs, f.from))
  }
  await changeLog(fs, (l) => {
    delete l[trashed]
  }).catch(() => undefined)
  return rec
}

/**
 * Puts an item of the trash back where it was, with its files: under a free name when something
 * took its place. Returns where it went, or null when it is no longer in the trash. The vault and
 * the World have their own (Vault.untrash, World.untrash), which also put it back in their lists.
 */
export async function restoreTrashed(
  fs: VaultFs,
  item: Pick<TrashItem, 'path' | 'from'>,
): Promise<string | null> {
  if (!(await fs.exists(item.path))) return null
  await takeFromTrash(fs, item.path)
  const to = await freePath(fs, item.from)
  await fs.mkdir(dirname(to))
  await fs.rename(item.path, to)
  await pruneEmpty(fs)
  return to
}

/** `path`, or "name (2).ext" and on beside it when something is there: any extension. */
export async function freeFilePath(fs: VaultFs, path: string): Promise<string> {
  if (!(await fs.exists(path))) return path
  const name = basename(path)
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? path.slice(0, path.length - name.length + dot) : path
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let n = 2; ; n++) {
    const next = `${stem} (${n})${ext}`
    if (!(await fs.exists(next))) return next
  }
}

async function freePath(fs: VaultFs, path: string): Promise<string> {
  if (!(await fs.exists(path))) return path
  const { ext } = splitName(basename(path))
  const stem = ext ? path.slice(0, -ext.length) : path
  for (let i = 2; ; i++) {
    const next = `${stem} (${i})${ext}`
    if (!(await fs.exists(next))) return next
  }
}

/** Every file under a folder of the trash, with its size. */
async function filesUnder(fs: VaultFs, dir: string): Promise<{ path: string; size: number }[]> {
  const out: { path: string; size: number }[] = []
  for (const e of await fs.list(dir)) {
    const p = join(dir, e.name)
    if (e.kind === 'dir') out.push(...(await filesUnder(fs, p)))
    else if (p !== TRASH_LOG) out.push({ path: p, size: e.size ?? 0 })
  }
  return out
}

const isUnder = (p: string, dir: string) => p === dir || p.startsWith(`${dir}/`)

/**
 * What the trash holds, newest first: each item with its files counted in. Files no record
 * claims (trashed before the log, or by an older version) each become an item, entered in the log
 * now, so the days before the trash empties itself start today.
 */
export async function listTrash(fs: VaultFs, now = new Date()): Promise<TrashItem[]> {
  const log = await readTrashLog(fs)
  const files = await filesUnder(fs, TRASH_DIR)
  const carnet = await isCarnetFolder(fs)
  const kindOf = (from: string, folder: boolean) => trashKind(from, folder, carnet)
  const claimed = new Set<string>()
  const items: TrashItem[] = []
  // Longest paths first, so an item inside a trashed folder is its own.
  for (const [path, rec] of Object.entries(log).sort((a, b) => b[0].length - a[0].length)) {
    const own = files.filter(
      (f) =>
        !claimed.has(f.path) &&
        (isUnder(f.path, path) || (rec.files ?? []).some((x) => x.to === f.path)),
    )
    if (!own.length) continue
    own.forEach((f) => claimed.add(f.path))
    const folder = !own.some((f) => f.path === path)
    items.push({
      ...rec,
      path,
      folder,
      kind: kindOf(rec.from, folder),
      title: await titleOf(fs, path, rec.from, folder),
      bytes: own.reduce((n, f) => n + f.size, 0),
    })
  }
  const found: TrashLog = {}
  for (const f of files) {
    if (claimed.has(f.path) || basename(f.path).startsWith('.')) continue
    const from = f.path.slice(TRASH_DIR.length + 1)
    const rec = { at: now.toISOString(), from }
    found[f.path] = rec
    items.push({
      ...rec,
      path: f.path,
      folder: false,
      kind: kindOf(from, false),
      title: await titleOf(fs, f.path, from, false),
      bytes: f.size,
    })
  }
  if (Object.keys(found).length)
    await changeLog(fs, (l) => Object.assign(l, found)).catch(() => undefined)
  return items.sort((a, b) => b.at.localeCompare(a.at) || a.title.localeCompare(b.title))
}

/** Files of a Carnet's World besides its pages: a whiteboard's canvas, a media board. */
const CARNET_PAGE = /\.(md|canvas|board\.json)$/i

function trashKind(from: string, folder: boolean, carnet = false): TrashKind {
  const top = from.split('/')[0] ?? ''
  // A Carnet's World is the whole project: every page and folder outside the Inbox is an entry.
  if (carnet) {
    if (top === 'Inbox') return 'inbox'
    return folder || CARNET_PAGE.test(from) ? 'entry' : 'file'
  }
  if (top === 'Manuscript') return folder ? 'chapter' : 'scene'
  if (top === 'Notes') return 'note'
  if (top === 'World' || top === 'Research') return /\.md$/i.test(from) || folder ? 'entry' : 'file'
  if (top === 'Inbox') return 'inbox'
  if (/translations/i.test(from)) return 'translation'
  return 'file'
}

async function titleOf(fs: VaultFs, path: string, from: string, folder: boolean) {
  const name = splitName(basename(from)).title || basename(from)
  if (folder || !/\.md$/i.test(path)) return name
  try {
    const { data } = parseFile(await fs.read(path))
    const t = data.title ?? data.name
    return typeof t === 'string' && t.trim() ? t.trim() : name
  } catch {
    return name
  }
}

/** Deletes an item of the trash for good, with the files that went with it. */
export async function deleteTrashed(fs: VaultFs, item: Pick<TrashItem, 'path' | 'files'>) {
  await removeItems(fs, [item])
}

/**
 * Empties the trash: everything, or what came before `before` (the trash emptying itself).
 * Returns how many items went, and their bytes.
 */
export async function emptyTrash(
  fs: VaultFs,
  before?: Date,
  now = new Date(),
): Promise<{ items: number; bytes: number }> {
  const items = await listTrash(fs, now)
  const gone = before ? items.filter((i) => new Date(i.at) < before) : items
  await removeItems(fs, gone)
  return { items: gone.length, bytes: gone.reduce((n, i) => n + i.bytes, 0) }
}

async function removeItems(fs: VaultFs, items: Pick<TrashItem, 'path' | 'files'>[]) {
  if (!items.length) return
  const going = new Set(items.map((i) => i.path))
  const log = Object.keys(await readTrashLog(fs))
  for (const item of items) {
    for (const f of item.files ?? []) if (await fs.exists(f.to)) await fs.remove(f.to)
    if (!(await fs.exists(item.path))) continue
    // Another item can lie inside this one's folder: a scene trashed later from a chapter that
    // took a trashed chapter's name. It is its own item and stays.
    const kept = log.filter((p) => p !== item.path && isUnder(p, item.path) && !going.has(p))
    const own = kept.length
      ? (await filesUnder(fs, item.path))
          .map((f) => f.path)
          .filter((f) => !kept.some((k) => isUnder(f, k)))
      : [item.path]
    for (const p of own) await fs.remove(p)
  }
  await changeLog(fs, (l) => {
    for (const item of items) delete l[item.path]
  })
  await pruneEmpty(fs)
}

/** Folders of the trash that hold no file any more go, at any depth. */
async function pruneEmpty(fs: VaultFs) {
  const empty = async (d: string): Promise<boolean> => {
    let none = true
    for (const e of await fs.list(d)) {
      if (e.kind === 'file') none = false
      else if (!(await empty(join(d, e.name)))) none = false
    }
    if (none && d !== TRASH_DIR) await fs.remove(d)
    return none
  }
  await empty(TRASH_DIR)
}
