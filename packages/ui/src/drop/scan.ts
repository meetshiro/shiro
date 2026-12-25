/**
 * What a drop holds (docs/world/README.md, "Dropping files"): its files, and with a folder, every
 * file inside it at any depth, with the folders that lead to them. Nothing is read yet: a file's
 * bytes are read when it is added, one at a time, after the limits (limits.ts) let it in.
 */

/** A file of a drop, by its path inside the drop ("Interviews/2019/Ines.docx"). */
export interface PickedFile {
  path: string
  name: string
  size: number
  read(): Promise<Uint8Array>
}

/** Why a file was left out of a drop. */
export type SkipReason =
  /** A hidden or system file: `.DS_Store`, `Thumbs.db`, a Word lock file. */
  | 'hidden'
  /** A file still in iCloud, not downloaded to this computer. */
  | 'placeholder'
  /** A Google Drive link (`.gdoc`, `.gsheet`), not the document itself. */
  | 'link'
  /** An app's package (`.scriv`, `.photoslibrary`): a folder that is one file to the writer. */
  | 'package'
  /** Deeper than MAX_DEPTH folders inside the drop. */
  | 'deep'

export interface DropScan {
  files: PickedFile[]
  /** Folders inside the drop that lead to a file, parents first ("Interviews", "Interviews/2019"). */
  folders: string[]
  skipped: { path: string; reason: SkipReason }[]
  /** More than MAX_LISTED files and folders: the drop is turned away before anything is read. */
  overflow: boolean
}

/** Folders deeper than this inside a drop are left out (paths grow long, and loops end). */
export const MAX_DEPTH = 8
/** Listing stops here: past it, the drop is too large to take (limits.ts says so). */
export const MAX_LISTED = 5000

const HIDDEN = /^(\.|~\$|thumbs\.db$|desktop\.ini$|icon\r?$)/i
/** Folders no writer means to keep: version control, dependencies, archive leftovers. */
const JUNK_DIRS = new Set(['__macosx', 'node_modules', '.git', '$recycle.bin'])
const LINKS = /\.(gdoc|gsheet|gslides|gdraw|gform|gmap|gsite|gjam|url|webloc|lnk)$/i
/** macOS packages and app bundles: shown as one file in the Finder, folders underneath. */
export const PACKAGES =
  /\.(scriv|scrivx|app|pages|key|numbers|rtfd|photoslibrary|photolibrary|fcpbundle|imovielibrary|band|logicx|bundle|framework|plugin|kext|xcodeproj|xcworkspace|sparsebundle|aplibrary|lrdata|lrlibrary)$/i

/** Why a file of this name is left out of a drop, or null when it is taken. */
export function skipReason(name: string): SkipReason | null {
  if (!name || HIDDEN.test(name)) return 'hidden'
  if (/\.icloud$/i.test(name)) return 'placeholder'
  if (LINKS.test(name)) return 'link'
  return null
}

/** Why a folder of this name is left out of a drop, or null when Shiro looks inside it. */
export function skipFolder(name: string): SkipReason | null {
  if (!name || name.startsWith('.') || JUNK_DIRS.has(name.toLowerCase())) return 'hidden'
  if (PACKAGES.test(name)) return 'package'
  return null
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/**
 * A dropped file's or folder's name as the World keeps it: one Unicode form (macOS writes accents
 * apart), no dots or spaces at the end and no name Windows keeps for itself, so the project opens
 * the same everywhere, and short enough for the paths it makes.
 */
export function cleanName(name: string): string {
  let n = name
    .normalize('NFC')
    .replace(/[. ]+$/, '')
    .trim()
  if (RESERVED.test(n)) n = `${n} (1)`
  if ([...n].length > 120) n = [...n].slice(0, 120).join('').trim()
  return n || 'Untitled'
}

// The File System Entries API, as browsers and webviews give it on a drop.
interface FsEntry {
  isFile: boolean
  isDirectory: boolean
  name: string
}
interface FsFileEntry extends FsEntry {
  file(ok: (f: File) => void, fail: (e: unknown) => void): void
}
interface FsDirEntry extends FsEntry {
  createReader(): { readEntries(ok: (l: FsEntry[]) => void, fail: (e: unknown) => void): void }
}

const picked = (path: string, f: File): PickedFile => ({
  path,
  name: f.name,
  size: f.size,
  read: async () => new Uint8Array(await f.arrayBuffer()),
})

/**
 * What a drop holds. Must be called in the drop event itself, before anything is awaited: the
 * browser forgets what was dropped once the event is over.
 */
export function scanDrop(dt: DataTransfer | null | undefined): Promise<DropScan> {
  const items = [...(dt?.items ?? [])].filter((i) => i.kind === 'file')
  const entries = items.map((i) =>
    (i as DataTransferItem & { webkitGetAsEntry?(): FsEntry | null }).webkitGetAsEntry?.(),
  )
  const files = [...(dt?.files ?? [])]
  // Without entries (an older webview, a drop made by a test), the files are all there is.
  if (!entries.length || entries.some((e) => !e)) return Promise.resolve(scanFiles(files))
  return walk(entries as FsEntry[])
}

/**
 * The files of a drop, without its folders: for the places that take files one by one (the
 * Inbox, the chat, the Board, a cover), where a folder would only fail to read. Call it in the
 * drop event itself.
 */
export function droppedFiles(dt: DataTransfer | null | undefined): File[] {
  const items = [...(dt?.items ?? [])].filter((i) => i.kind === 'file')
  const files = [...(dt?.files ?? [])]
  if (items.length !== files.length) return files
  return files.filter((_, i) => {
    const e = (
      items[i] as DataTransferItem & { webkitGetAsEntry?(): FsEntry | null }
    ).webkitGetAsEntry?.()
    return !e?.isDirectory
  })
}

/** A flat list of files, as a file picker gives: with `webkitdirectory`, each knows its folder. */
export function scanFiles(files: Iterable<File>): DropScan {
  const scan: DropScan = { files: [], folders: [], skipped: [], overflow: false }
  const folders = new Set<string>()
  for (const f of files) {
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
    const parts = path.split('/')
    const at = parts.slice(0, -1).findIndex((p) => skipFolder(p))
    const inside = at < 0 ? null : skipFolder(parts[at]!)
    // What a hidden folder holds is not counted, as when the folder itself is dropped; a package
    // counts once.
    if (inside === 'hidden') continue
    if (inside === 'package') {
      const pkg = parts.slice(0, at + 1).join('/')
      if (!scan.skipped.some((s) => s.path === pkg))
        scan.skipped.push({ path: pkg, reason: inside })
      continue
    }
    const why = parts.length - 1 > MAX_DEPTH ? 'deep' : skipReason(f.name)
    if (why) {
      scan.skipped.push({ path, reason: why })
      continue
    }
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'))
    scan.files.push(picked(path, f))
  }
  scan.folders = [...folders].sort(byDepth)
  scan.overflow = scan.files.length + scan.folders.length > MAX_LISTED
  return scan
}

const byDepth = (a: string, b: string) =>
  a.split('/').length - b.split('/').length || (a < b ? -1 : 1)

async function walk(roots: FsEntry[]): Promise<DropScan> {
  const scan: DropScan = { files: [], folders: [], skipped: [], overflow: false }
  const folders = new Set<string>()
  let listed = 0
  const fileOf = (e: FsFileEntry) => new Promise<File>((ok, fail) => e.file(ok, fail))
  const children = async (d: FsDirEntry) => {
    // Entries come in batches (a hundred at a time in Chromium) until an empty one.
    const reader = d.createReader()
    const out: FsEntry[] = []
    for (;;) {
      const batch = await new Promise<FsEntry[]>((ok, fail) => reader.readEntries(ok, fail))
      if (!batch.length) return out
      out.push(...batch)
      if (listed + out.length > MAX_LISTED) return out
    }
  }
  const visit = async (e: FsEntry, dir: string, depth: number): Promise<void> => {
    if (scan.overflow) return
    if (++listed > MAX_LISTED) {
      scan.overflow = true
      return
    }
    const path = dir ? `${dir}/${e.name}` : e.name
    if (e.isDirectory) {
      const why = skipFolder(e.name) ?? (depth >= MAX_DEPTH ? 'deep' : null)
      if (why) {
        if (why !== 'hidden') scan.skipped.push({ path, reason: why })
        return
      }
      let kids: FsEntry[]
      try {
        kids = await children(e as FsDirEntry)
      } catch {
        return
      }
      for (const k of kids) await visit(k, path, depth + 1)
      return
    }
    const why = skipReason(e.name)
    if (why) {
      scan.skipped.push({ path, reason: why })
      return
    }
    let f: File
    try {
      f = await fileOf(e as FsFileEntry)
    } catch {
      // Gone since the drop, or not ours to read: counted with the files that could not be read.
      scan.files.push({ path, name: e.name, size: 0, read: () => Promise.reject(new Error(path)) })
      return
    }
    for (let i = dir.indexOf('/'); ; i = dir.indexOf('/', i + 1)) {
      if (dir) folders.add(i < 0 ? dir : dir.slice(0, i))
      if (i < 0) break
    }
    scan.files.push(picked(path, f))
  }
  for (const r of roots) await visit(r, '', 0)
  scan.folders = [...folders].sort(byDepth)
  return scan
}
