import { mkdir, readdir, readFile, rename, rm, stat, writeFile, open } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import type { VaultEntry, VaultFs } from '@shiro/core'

// A byte order mark stays in the text, as it did before and as the desktop app's layer keeps it.
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/** A vault on disk. Paths are POSIX and relative to the root; nothing outside it is reachable. */
export class NodeFs implements VaultFs {
  readonly root: string
  constructor(root: string) {
    this.root = resolve(root)
  }

  private abs(p: string): string {
    if (isAbsolute(p) || p.split('/').includes('..'))
      throw new Error(`Path outside the project: ${p}`)
    const a = join(this.root, ...p.split('/').filter(Boolean))
    const r = relative(this.root, a)
    if (r.startsWith('..') || isAbsolute(r)) throw new Error(`Path outside the project: ${p}`)
    return a
  }

  async list(dir: string): Promise<VaultEntry[]> {
    try {
      const entries = await readdir(this.abs(dir), { withFileTypes: true })
      const out: VaultEntry[] = []
      for (const e of entries) {
        if (e.isDirectory()) out.push({ name: e.name, kind: 'dir' })
        else if (e.isFile() || e.isSymbolicLink()) {
          // A file linked into the project is one of its files, as in the desktop app. A linked
          // folder is not followed, and a link that leads nowhere is left out.
          const s = await stat(join(this.abs(dir), e.name)).catch(() => null)
          if (s?.isFile()) out.push({ name: e.name, kind: 'file', mtime: s.mtimeMs, size: s.size })
        }
      }
      return out.sort((a, b) => a.name.localeCompare(b.name))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw e
    }
  }

  /**
   * Text, as UTF-8. A file in another encoding (an old editor's Windows-1252) is refused, as the
   * desktop app's file layer refuses it: read as text, each of its accented letters would become
   * U+FFFD, and the next save would write the file back that way.
   */
  async read(path: string) {
    return UTF8.decode(await readFile(this.abs(path)))
  }

  async readBytes(path: string) {
    return new Uint8Array(await readFile(this.abs(path)))
  }

  /** Atomic: a temporary file, flushed, then renamed over the old one. */
  private async atomic(path: string, data: string | Uint8Array) {
    const a = this.abs(path)
    await mkdir(dirname(a), { recursive: true })
    const tmp = `${a}.${process.pid}.${Date.now()}.tmp`
    const fh = await open(tmp, 'w')
    try {
      await fh.writeFile(data)
      await fh.sync()
    } finally {
      await fh.close()
    }
    await rename(tmp, a)
  }

  write(path: string, text: string) {
    return this.atomic(path, text)
  }

  writeBytes(path: string, data: Uint8Array) {
    return this.atomic(path, data)
  }

  async exists(path: string) {
    try {
      await stat(this.abs(path))
      return true
    } catch {
      return false
    }
  }

  async mkdir(path: string) {
    await mkdir(this.abs(path), { recursive: true })
  }

  /**
   * Never over something that is already there, as in the desktop app's layer: the trash and a
   * restore rely on it. The same file under other capitals (a Mac or Windows disk) is itself.
   */
  async rename(from: string, to: string) {
    const [a, b] = [this.abs(from), this.abs(to)]
    const [was, there] = await Promise.all([a, b].map((p) => stat(p).catch(() => null)))
    if (there && !(was && was.ino === there.ino && was.dev === there.dev))
      throw new Error(`Already exists: ${to}`)
    await mkdir(dirname(b), { recursive: true })
    await rename(a, b)
  }

  async remove(path: string) {
    await rm(this.abs(path), { recursive: true, force: true })
  }
}

export { writeFile }
