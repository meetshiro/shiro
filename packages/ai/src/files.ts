import { unzipSync } from 'fflate'

/**
 * Files an agent brings into a project (the media tool's import): a picture it made elsewhere,
 * fetched from a link or handed over as base64. Only kinds Shiro shows are kept, recognised by
 * their bytes rather than their name, so a page or a script never lands in the World as a picture.
 */

/** The largest file an agent may bring in: a print-size picture, a short clip or a recording. */
export const MAX_IMPORT_BYTES = 50 * 1024 * 1024

export interface ImportedFile {
  data: Uint8Array
  /** A file name with the extension its bytes call for. */
  name: string
}

const ascii = (d: Uint8Array, at: number, n: number) =>
  String.fromCharCode(...d.subarray(at, at + n))

/** The extension a file's bytes call for, among the kinds Shiro shows; null for anything else. */
export function sniffExtension(d: Uint8Array): string | null {
  if (d.length < 12) return null
  if (d[0] === 0x89 && ascii(d, 1, 3) === 'PNG') return 'png'
  if (d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) return 'jpg'
  if (ascii(d, 0, 4) === 'GIF8') return 'gif'
  if (ascii(d, 0, 4) === 'RIFF' && ascii(d, 8, 4) === 'WEBP') return 'webp'
  if (ascii(d, 0, 4) === 'RIFF' && ascii(d, 8, 4) === 'WAVE') return 'wav'
  if (ascii(d, 0, 5) === '%PDF-') return 'pdf'
  if (ascii(d, 0, 4) === 'OggS') return 'ogg'
  if (ascii(d, 0, 4) === 'fLaC') return 'flac'
  if (ascii(d, 0, 3) === 'ID3' || (d[0] === 0xff && (d[1]! & 0xe0) === 0xe0)) return 'mp3'
  if (d[0] === 0x1a && d[1] === 0x45 && d[2] === 0xdf && d[3] === 0xa3) return 'webm'
  if (ascii(d, 4, 4) === 'ftyp') {
    const brand = ascii(d, 8, 4)
    if (brand === 'avif' || brand === 'avis') return 'avif'
    if (brand === 'qt  ') return 'mov'
    if (brand === 'M4A ') return 'm4a'
    // HEIC and the like are pictures no browser shows.
    if (/^(hei|hev|mif|msf)/.test(brand)) return null
    return 'mp4'
  }
  return null
}

const KINDS = 'PNG, JPEG, GIF, WebP or AVIF pictures, PDFs, recordings and clips'

/** Names the file for its bytes: the given name (or `fallback`) with the right extension. */
export function named(data: Uint8Array, name: string | undefined, fallback: string): ImportedFile {
  if (!data.length) throw new Error('The file is empty.')
  if (data.length > MAX_IMPORT_BYTES)
    throw new Error(`The file is over ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`)
  const ext = sniffExtension(data)
  if (!ext) throw new Error(`That is not a file Shiro can show. It takes ${KINDS}.`)
  const base = (name ?? '')
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .trim()
  return { data, name: `${base || fallback}.${ext}` }
}

/** What a caller takes: pictures, recordings and clips (`media`), or documents to import. */
export type FileKinds = 'media' | 'document'

/** The extensions of documents the import tool reads. */
export const DOCUMENT_EXTENSIONS = ['docx', 'md', 'txt', 'rtf', 'zip'] as const
export type DocumentExtension = (typeof DOCUMENT_EXTENSIONS)[number]

/**
 * The extension a document's bytes call for: Word, RTF, a zip (of Markdown, a Scrivener project or
 * a Novelcrafter export), or text, Markdown when its name says so. Null for anything else, a web
 * page included: its text is not the writer's document.
 */
export function sniffDocument(d: Uint8Array, name = ''): DocumentExtension | null {
  if (d.length >= 4 && d[0] === 0x50 && d[1] === 0x4b && d[2] === 0x03 && d[3] === 0x04) {
    if (/\.docx$/i.test(name)) return 'docx'
    const names: string[] = []
    try {
      unzipSync(d, {
        filter: (f) => {
          names.push(f.name)
          return false
        },
      })
    } catch {
      return null
    }
    return names.includes('word/document.xml') ? 'docx' : 'zip'
  }
  const head = ascii(d, 0, Math.min(d.length, 5))
  if (head === '{\\rtf') return 'rtf'
  if (sniffExtension(d)) return null
  const start = d.subarray(0, 8192)
  if (start.includes(0)) return null
  const text = new TextDecoder().decode(start).trimStart().slice(0, 200).toLowerCase()
  if (text.startsWith('<!doctype html') || text.startsWith('<html')) return null
  return /\.(md|markdown)$/i.test(name) ? 'md' : 'txt'
}

const DOCUMENT_KINDS =
  'Word (.docx), Markdown, text, RTF, or a zip of Markdown, Scrivener or Novelcrafter'

/** Names a document for its bytes: the given name (or `fallback`) with the right extension. */
export function namedDocument(
  data: Uint8Array,
  name: string | undefined,
  fallback: string,
): ImportedFile {
  if (!data.length) throw new Error('The file is empty.')
  if (data.length > MAX_IMPORT_BYTES)
    throw new Error(`The file is over ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`)
  const ext = sniffDocument(data, name)
  if (!ext) throw new Error(`That is not a document Shiro can import. It takes ${DOCUMENT_KINDS}.`)
  const base = (name ?? '')
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[a-z0-9]{1,8}$/i, '')
    .trim()
  return { data, name: `${base || fallback}.${ext}` }
}

/** Names a file for its bytes, as a picture, recording or clip, or as a document. */
export const nameFile = (
  data: Uint8Array,
  name: string | undefined,
  fallback: string,
  kinds: FileKinds = 'media',
) => (kinds === 'document' ? namedDocument(data, name, fallback) : named(data, name, fallback))

/** A file handed over as base64, bare or as a `data:` URL. */
export function fromBase64(raw: string, name?: string, kinds: FileKinds = 'media'): ImportedFile {
  const body = raw
    .trim()
    .replace(/^data:[^,]*;base64,/i, '')
    .replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(body)) throw new Error('The data is not base64.')
  if ((body.length * 3) / 4 > MAX_IMPORT_BYTES + 4)
    throw new Error(`The file is over ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`)
  const bin = atob(body.replace(/-/g, '+').replace(/_/g, '/'))
  const data = new Uint8Array(bin.length)
  for (let k = 0; k < bin.length; k++) data[k] = bin.charCodeAt(k)
  return nameFile(data, name, 'File', kinds)
}

const PRIVATE_V4 = [
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
]

/**
 * Only public https links: no credentials and no host that names this machine or a private
 * network. A host whose name resolves to a private address is the fetch's to refuse (the server
 * passes one that does).
 */
export function checkImportUrl(raw: string): URL {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    throw new Error('Give the full https:// link.')
  }
  if (u.protocol !== 'https:' || u.username || u.password || isPrivateHost(u.hostname))
    throw new Error('Only public https:// links can be brought in.')
  return u
}

/** Whether a URL's host names this machine or a private network. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return (
    host === 'localhost' ||
    /\.(localhost|local|internal)$/.test(host) ||
    (!host.includes('.') && !host.includes(':')) ||
    PRIVATE_V4.some((r) => r.test(host)) ||
    (host.includes(':') &&
      (host === '::' || host === '::1' || /^(fc|fd|fe[89ab]|::ffff:)/.test(host)))
  )
}

/** The file name a response gives, from Content-Disposition or the link's last segment. */
function responseName(res: Response, u: URL): string | undefined {
  const cd = res.headers.get('content-disposition') ?? ''
  const star = /filename\*\s*=\s*[^']*''([^;]+)/i.exec(cd)?.[1]
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(cd)?.[1]
  const fromHeader = star ? safeDecode(star) : plain
  if (fromHeader?.trim()) return fromHeader.trim()
  const last = u.pathname.split('/').filter(Boolean).pop()
  return last ? safeDecode(last) : undefined
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** Downloads a file from a public https link, at most `MAX_IMPORT_BYTES`. */
export async function downloadFile(
  url: string,
  f: typeof fetch,
  name?: string,
  kinds: FileKinds = 'media',
): Promise<ImportedFile> {
  const u = checkImportUrl(url)
  const res = await f(u.toString(), { redirect: 'follow', signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`The link answered ${res.status}.`)
  if (Number(res.headers.get('content-length') ?? 0) > MAX_IMPORT_BYTES)
    throw new Error(`The file is over ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`)
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = res.body?.getReader()
  if (reader)
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > MAX_IMPORT_BYTES) {
        await reader.cancel().catch(() => {})
        throw new Error(`The file is over ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`)
      }
      chunks.push(value)
    }
  const data = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    data.set(c, at)
    at += c.length
  }
  return nameFile(data, name ?? responseName(res, u), 'File', kinds)
}
