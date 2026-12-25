import type { VaultFs } from '../vault/fs'
import { freeFilePath } from '../vault/trash'
import type { BlobRef } from './doc'
import { plainForm } from './referenced'

/** Where Shiro Cloud says a path's file is (POST /v1/projects/:id/blobs/resolve). */
export interface FileResolution extends BlobRef {
  /** False once the file was purged: nothing can bring it back. */
  available: boolean
}

/** What a restore asks Shiro Cloud (never lose a file, C3). */
export interface RestoreFiles {
  resolve(paths: string[]): Promise<Record<string, FileResolution | null>>
  /** Brings these files back from quarantine; answers which are kept. */
  keep(hashes: string[]): Promise<Record<string, boolean>>
}

/** A cloud project's file entries: YDocFs, or the PrivateRoutedFs over one. */
export interface FileEntries {
  fileRef(path: string): BlobRef | null
  linkFile(path: string, ref: BlobRef): void
  exists(path: string): Promise<boolean>
}

/** The file entries of a cloud project's fs, or null for a vault on disk. */
export function fileEntriesOf(fs: VaultFs): (FileEntries & VaultFs) | null {
  const f = fs as Partial<FileEntries> & { shared?: VaultFs }
  if (typeof f.fileRef === 'function' && typeof f.linkFile === 'function')
    return fs as FileEntries & VaultFs
  return f.shared ? fileEntriesOf(f.shared) : null
}

const FILE_EXT =
  'png|jpe?g|gif|webp|avif|svg|heic|heif|tiff?|bmp|ico|pdf|mp3|m4a|aac|wav|ogg|flac|mp4|m4v|mov|webm|ttf|otf|woff2?|epub|zip|docx?|xlsx?|pptx?'

/**
 * The file paths a text points to, as written: markdown links and images, `src` and `href`
 * attributes, and any bare path with a file extension (front matter, a whiteboard card).
 */
export function filePathsIn(text: string): string[] {
  const out = new Set<string>()
  const add = (raw: string) => {
    const r = raw.trim().replace(/^<|>$/g, '')
    if (r && !/^[a-z][a-z0-9+.-]*:/i.test(r)) out.add(r)
  }
  for (const m of text.matchAll(/!?\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g))
    add(m[1]!)
  for (const m of text.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) add(m[1]!)
  const bare = new RegExp(`[^\\s"'()<>\\[\\]{},]+\\.(?:${FILE_EXT})(?![\\w])`, 'gi')
  // A bare match inside a path found above (a name after a space) is that path's tail.
  const found = [...out]
  for (const m of text.matchAll(bare)) if (!found.some((f) => f.includes(m[0]))) add(m[0])
  return [...out]
}

/** A path as the map keys it: every encoding undone, no `./` or leading `/`. */
const keyOf = (raw: string) =>
  plainForm(raw)
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '')

/**
 * Puts back the files a restored text points to (never lose a file, C4): a version, an undo, an
 * alternative or a snapshot brings back text, and its images come with it. For each path the
 * text names that the map no longer holds (or holds with other bytes), the file it had then is
 * found (`images`, the version's own record, else Shiro Cloud's memory of the path), kept from
 * quarantine, and linked back without uploading. When another file sits at the path now, the
 * old one comes back beside it, "name (restored 2026-11-09).png", and the text points there.
 * A file gone for good is listed in `missing`: the editor shows a placeholder naming it.
 */
export async function restoreImages(
  fs: FileEntries & VaultFs,
  text: string,
  files: RestoreFiles,
  images: Record<string, BlobRef> = {},
  now = new Date(),
): Promise<{ text: string; restored: string[]; missing: string[] }> {
  const raws = new Map<string, string[]>()
  for (const raw of filePathsIn(text)) {
    const k = keyOf(raw)
    raws.set(k, [...(raws.get(k) ?? []), raw])
  }
  for (const k of Object.keys(images)) if (!raws.has(k) && text.includes(k)) raws.set(k, [k])
  const want = new Map<string, BlobRef>()
  const ask: string[] = []
  for (const path of raws.keys()) {
    const had = images[path]
    if (had) want.set(path, had)
    else if (!fs.fileRef(path) && !(await fs.exists(path))) ask.push(path)
  }
  if (ask.length) {
    const found = await files.resolve(ask)
    for (const p of ask) {
      const r = found[p]
      if (r?.available) want.set(p, { hash: r.hash, size: r.size })
    }
  }
  const missing = ask.filter((p) => !want.has(p))
  const todo = [...want].filter(([p, ref]) => fs.fileRef(p)?.hash !== ref.hash)
  if (!todo.length) return { text, restored: [], missing }
  const kept = await files.keep([...new Set(todo.map(([, r]) => r.hash))])
  const restored: string[] = []
  let out = text
  const day = now.toISOString().slice(0, 10)
  for (const [path, ref] of todo) {
    if (!kept[ref.hash]) {
      missing.push(path)
      continue
    }
    if (!(await fs.exists(path))) {
      fs.linkFile(path, ref)
      restored.push(path)
      continue
    }
    // Another file is there now: the old one comes back beside it.
    const dot = path.lastIndexOf('.')
    const slash = path.lastIndexOf('/')
    const named =
      dot > slash
        ? `${path.slice(0, dot)} (restored ${day})${path.slice(dot)}`
        : `${path} (restored ${day})`
    const to = await freeFilePath(fs, named)
    fs.linkFile(to, ref)
    restored.push(to)
    for (const raw of raws.get(path) ?? [path])
      out = out.split(raw).join(raw.includes('%20') ? encodeURI(to) : to)
  }
  return { text: out, restored, missing }
}
