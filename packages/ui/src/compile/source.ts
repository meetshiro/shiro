import type { ImportSource } from '@shiro/core'

/**
 * Hidden names a Shiro project keeps its own files under: its settings and history, a folder's id,
 * the trash's log. Other hidden files (`.DS_Store`, `.obsidian`, `.git`) stay out of an import.
 */
const SHIRO_HIDDEN = new Set(['.shiro', '.folder.json', '.trash', '.log.json'])

/**
 * An import source from files the browser picked: one file, or a folder (`webkitdirectory`), whose
 * paths start with the folder's own name.
 */
export function sourceFromFiles(list: FileList | File[]): ImportSource | null {
  const files = [...list]
  if (!files.length) return null
  const rel = (f: File) =>
    (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
  const first = rel(files[0]!)
  const folder = first.includes('/') ? first.split('/')[0]! : null
  const byPath = new Map<string, File>()
  for (const f of files) {
    const p = folder ? rel(f).slice(folder.length + 1) : f.name
    if (p.split('/').some((s) => s.startsWith('.') && !SHIRO_HIDDEN.has(s))) continue
    byPath.set(p, f)
  }
  return {
    name: folder ?? files[0]!.name,
    files: [...byPath.keys()],
    async read(path) {
      const f = byPath.get(path)
      if (!f) throw new Error(`Not in the import: ${path}`)
      return new Uint8Array(await f.arrayBuffer())
    },
  }
}
