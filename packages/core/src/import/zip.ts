import { strToU8, unzipSync, zipSync, type Unzipped } from 'fflate'

/** The most a document's text parts may hold once unzipped: more is a broken or hostile file. */
export const MAX_UNZIPPED_BYTES = 100 * 1024 * 1024

/**
 * The XML parts of a zipped document (Word, OpenDocument), never its pictures. Each part is
 * unzipped into a buffer of the size the zip declares, so the declared sizes bound the memory
 * used: past `max` in all, the file is refused before anything is unzipped.
 */
export function unzipXml(data: Uint8Array, max = MAX_UNZIPPED_BYTES): Unzipped {
  let total = 0
  const parts = /\.(xml|rels)$/i
  const wanted = new Set<string>()
  unzipSync(data, {
    filter: (f) => {
      if (!parts.test(f.name)) return false
      total += f.originalSize
      if (total > max) throw new Error('This document is too large to read')
      wanted.add(f.name)
      return false
    },
  })
  return unzipSync(data, { filter: (f) => wanted.has(f.name) })
}

/** Why a zip of text files was not read (`unzipTexts`). */
export type UnzipRefusal =
  | { code: 'not-zip' }
  | { code: 'too-large'; max: number }
  | { code: 'too-many'; max: number }
  /** A path that would land outside the folder it is unpacked into (zip slip). */
  | { code: 'outside'; file: string }
  | { code: 'not-text'; file: string }

/** A path that stays inside the folder it is unpacked into: relative, no `..`, no drive. */
export const safeZipPath = (p: string): boolean =>
  !!p &&
  !p.startsWith('/') &&
  !p.includes('\\') &&
  !p.includes('\0') &&
  !/^[a-z]:/i.test(p) &&
  !p.split('/').some((s) => s === '..' || s === '.')

const SKIPPED = /(^|\/)(__MACOSX|\.DS_Store)(\/|$)/

/**
 * The files of a zip that `wanted` names, by path, as bytes. Read as untrusted: every path and the
 * sizes the zip declares, which bound what unzipping allocates, are checked before anything is
 * unzipped. Folders and a Mac's `__MACOSX` are left out, and so are the files `wanted` does not
 * name, which neither count nor are unzipped; one path outside the zip's folder refuses the whole
 * zip.
 */
export function unzipChecked(
  data: Uint8Array,
  o: {
    maxBytes: number
    maxFiles: number
    wanted: RegExp
    /** A file `wanted` does not name refuses the zip, rather than being left out. */
    refuseOthers?: boolean
  },
): { files: Unzipped } | { refused: UnzipRefusal } {
  let total = 0
  let count = 0
  // Set in the filter, so not narrowed to null after it.
  let refused = null as UnzipRefusal | null
  const wanted = new Set<string>()
  try {
    unzipSync(data, {
      filter: (f) => {
        if (refused || f.name.endsWith('/') || SKIPPED.test(f.name)) return false
        if (!safeZipPath(f.name)) refused = { code: 'outside', file: f.name }
        else if (!o.wanted.test(f.name)) {
          if (o.refuseOthers) refused = { code: 'not-text', file: f.name }
          return false
        } else if ((total += f.originalSize) > o.maxBytes)
          refused = { code: 'too-large', max: o.maxBytes }
        else if (++count > o.maxFiles) refused = { code: 'too-many', max: o.maxFiles }
        else wanted.add(f.name)
        return false
      },
    })
  } catch {
    return { refused: { code: 'not-zip' } }
  }
  if (refused) return { refused }
  try {
    return { files: unzipSync(data, { filter: (f) => wanted.has(f.name) }) }
  } catch {
    return { refused: { code: 'not-zip' } }
  }
}

/**
 * The text files of a zip, by path, for a package that is only text (a plugin, a template), read
 * as `unzipChecked` reads: the files `text` names, each of which must be UTF-8 text, or the whole
 * zip is refused.
 */
export function unzipTexts(
  data: Uint8Array,
  o: {
    maxBytes: number
    maxFiles: number
    text: RegExp
    /** A file `text` does not name refuses the zip: a template share is only text. */
    refuseOthers?: boolean
  },
): { files: Record<string, string> } | { refused: UnzipRefusal } {
  const r = unzipChecked(data, {
    maxBytes: o.maxBytes,
    maxFiles: o.maxFiles,
    wanted: o.text,
    ...(o.refuseOthers ? { refuseOthers: true } : {}),
  })
  if ('refused' in r) return r
  const decode = new TextDecoder('utf-8', { fatal: true })
  const files: Record<string, string> = {}
  for (const [name, bytes] of Object.entries(r.files)) {
    try {
      files[name] = decode.decode(bytes)
    } catch {
      return { refused: { code: 'not-text', file: name } }
    }
  }
  return { files }
}

/** Text files as a zip, by path. */
export function zipTexts(files: Record<string, string>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([f, t]) => [f, strToU8(t)])), {
    level: 6,
  })
}
