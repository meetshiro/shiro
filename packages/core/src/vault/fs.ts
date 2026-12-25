/**
 * The file system a vault lives on. Paths are POSIX, relative to the vault root, without a
 * leading slash. Desktop implements it in Rust (atomic writes, file watching); tests and the
 * web demo use the in-memory version below.
 */
import type { LiveText } from '../sync/live'

export interface VaultFs {
  /** Entries directly inside `dir` ('' is the root). Missing directories list as empty. */
  list(dir: string): Promise<VaultEntry[]>
  read(path: string): Promise<string>
  /** Writes atomically: a crash leaves either the old file or the new one, never half of it. */
  write(path: string, text: string): Promise<void>
  exists(path: string): Promise<boolean>
  mkdir(path: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  remove(path: string): Promise<void>
  /** Binary files: media in World and Research. */
  readBytes(path: string): Promise<Uint8Array>
  writeBytes(path: string, data: Uint8Array): Promise<void>
  /**
   * Calls `cb` when the file changes elsewhere: on another device, or for a co-author. Only file
   * systems that can tell (cloud projects) have it; disks report changes through the backend.
   */
  watchFile?(path: string, cb: () => void): () => void
  /**
   * The file's shared text, for live editing (docs/coediting/README.md): only cloud projects have
   * it, and only for text files that exist. Null otherwise.
   */
  liveText?(path: string): LiveText | null
}

/**
 * A folder's stable id (collaborator roles per chapter, sync/roles.ts): a hidden file inside the
 * folder, so it moves with it when the folder is renamed or renumbered.
 */
export const FOLDER_ID_FILE = '.folder.json'

export interface VaultEntry {
  name: string
  kind: 'file' | 'dir'
  /** Modification time in ms, when the file system knows it. */
  mtime?: number
  /** A file's size in bytes, when the file system knows it. */
  size?: number
}

export function join(...parts: string[]): string {
  return parts
    .flatMap((p) => p.split('/'))
    .filter((p) => p && p !== '.')
    .join('/')
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/')
  return i < 0 ? '' : path.slice(0, i)
}

export function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/**
 * Where `path` goes in a vault's trash: under `.trash/`, at the same path, or with a number added
 * when something trashed before already lies there. Renaming over it would erase that one.
 *
 * Never inside a folder that is itself an item of the trash (a chapter trashed earlier, whose
 * name a newer chapter took): that folder is emptied or restored whole, and would take this item
 * with it. The folder on the way gets a number instead.
 */
export async function trashPath(fs: VaultFs, path: string): Promise<string> {
  const items = await trashedItems(fs)
  const parts = join('.trash', path).split('/')
  let at = parts[0]!
  for (let i = 1; i < parts.length; i++) {
    const last = i === parts.length - 1
    const want = join(at, parts[i]!)
    const taken = async (p: string) => (last ? await fs.exists(p) : items.has(p))
    at = want
    if (!(await taken(want))) continue
    const name = parts[i]!
    const dot = last ? name.lastIndexOf('.') : -1
    const stem = dot > 0 ? want.slice(0, want.length - name.length + dot) : want
    const ext = dot > 0 ? name.slice(dot) : ''
    for (let n = 2; ; n++) {
      at = `${stem} (${n})${ext}`
      if (!(await taken(at))) break
    }
  }
  return at
}

/** The paths the trash's log holds as items. */
async function trashedItems(fs: VaultFs): Promise<Set<string>> {
  try {
    const log = JSON.parse(await fs.read('.trash/.log.json')) as unknown
    return new Set(log && typeof log === 'object' ? Object.keys(log) : [])
  } catch {
    return new Set()
  }
}

/** An in-memory vault, for tests and the browser demo. */
export class MemoryFs implements VaultFs {
  readonly files = new Map<string, { text: string; mtime: number; bytes?: Uint8Array }>()
  readonly dirs = new Set<string>([''])
  private clock = 0

  constructor(seed: Record<string, string> = {}) {
    for (const [p, t] of Object.entries(seed)) this.put(p, t)
  }

  private put(path: string, text: string) {
    let d = dirname(path)
    while (d && !this.dirs.has(d)) {
      this.dirs.add(d)
      d = dirname(d)
    }
    this.files.set(path, { text, mtime: ++this.clock })
  }

  async list(dir: string): Promise<VaultEntry[]> {
    const prefix = dir ? `${dir}/` : ''
    const out = new Map<string, VaultEntry>()
    for (const d of this.dirs) {
      if (d && d.startsWith(prefix) && !d.slice(prefix.length).includes('/'))
        out.set(d, { name: basename(d), kind: 'dir' })
    }
    for (const [p, f] of this.files) {
      if (p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
        out.set(p, {
          name: basename(p),
          kind: 'file',
          mtime: f.mtime,
          size: f.bytes?.length ?? new TextEncoder().encode(f.text).length,
        })
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  async read(path: string): Promise<string> {
    const f = this.files.get(path)
    if (!f) throw new Error(`No such file: ${path}`)
    return f.text
  }

  async write(path: string, text: string): Promise<void> {
    this.put(path, text)
  }

  async readBytes(path: string): Promise<Uint8Array> {
    const f = this.files.get(path)
    if (!f) throw new Error(`No such file: ${path}`)
    return f.bytes ?? new TextEncoder().encode(f.text)
  }

  async writeBytes(path: string, data: Uint8Array): Promise<void> {
    this.put(path, '')
    this.files.get(path)!.bytes = data
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path) || this.dirs.has(path)
  }

  async mkdir(path: string): Promise<void> {
    let d = path
    while (d && !this.dirs.has(d)) {
      this.dirs.add(d)
      d = dirname(d)
    }
  }

  async rename(from: string, to: string): Promise<void> {
    if (this.files.has(from)) {
      const f = this.files.get(from)!
      this.files.delete(from)
      this.put(to, f.text)
      if (f.bytes) this.files.get(to)!.bytes = f.bytes
      return
    }
    if (!this.dirs.has(from)) throw new Error(`No such path: ${from}`)
    const move = (p: string) => to + p.slice(from.length)
    for (const d of [...this.dirs]) {
      if (d === from || d.startsWith(`${from}/`)) {
        this.dirs.delete(d)
        this.dirs.add(move(d))
      }
    }
    for (const [p, f] of [...this.files]) {
      if (p.startsWith(`${from}/`)) {
        this.files.delete(p)
        this.files.set(move(p), f)
      }
    }
    await this.mkdir(dirname(to))
  }

  async remove(path: string): Promise<void> {
    this.files.delete(path)
    for (const d of [...this.dirs]) if (d === path || d.startsWith(`${path}/`)) this.dirs.delete(d)
    for (const p of [...this.files.keys()]) if (p.startsWith(`${path}/`)) this.files.delete(p)
  }
}
