import { attachmentKind, MAX_ATTACHMENT_BYTES, type Attachment } from '@shiro/ai'
import type { MediaBoard, World } from '@shiro/core'
import { openPdf } from './pdf'

/**
 * Files added to a chat message (AI spec section 6.2) are saved on the Uploads board of World or
 * Research, so the writer finds them again beside the rest of their material. The turn keeps
 * only where the file is.
 */

/** The board's name; every language's name is matched, so a project keeps one Uploads board. */
const BOARD_NAMES = {
  en: 'Uploads',
  fr: 'Fichiers joints',
  de: 'Anhänge',
  es: 'Adjuntos',
  hi: 'अपलोड',
  ja: '添付ファイル',
}

export type UploadError = 'unsupported' | 'tooBig'

export class UploadRefused extends Error {
  constructor(readonly reason: UploadError) {
    super(reason)
  }
}

/** Images are cut to this long edge once, here: no model reads more, and every turn resends them. */
const LONG_EDGE = 2048
/** Images under this size and edge are kept as they are. */
const KEEP_BYTES = 3.5 * 1024 * 1024

async function uploadsBoard(
  world: World,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Promise<MediaBoard> {
  const names = Object.values(BOARD_NAMES)
  return (
    world.boards.find((b) => names.includes(b.name)) ??
    (await world.createBoard(BOARD_NAMES[locale]))
  )
}

const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((x, i) => x === b[i])

/** Saves a file to the Uploads board, or finds the same file already there. */
export async function saveUpload(
  world: World,
  file: { name: string; bytes: Uint8Array },
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Promise<Attachment> {
  const k = attachmentKind(file.name)
  if (!k) throw new UploadRefused('unsupported')
  if (file.bytes.length > MAX_ATTACHMENT_BYTES) throw new UploadRefused('tooBig')
  let { name, bytes } = file
  let mime = k.mime
  if (k.kind === 'image') {
    const small = await shrinkImage(bytes, mime)
    if (small) {
      bytes = small
      mime = 'image/jpeg'
      name = `${name.replace(/\.[^.]+$/, '')}.jpg`
    }
  }
  const board = await uploadsBoard(world, locale)
  const stem = name.replace(/\.[^.]+$/, '')
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase()
  for (const item of board.items) {
    if (!item.file.toLowerCase().endsWith(ext) || !item.caption.startsWith(stem)) continue
    const there = await world.fs.readBytes(item.file).catch(() => null)
    if (there && same(there, bytes))
      return { name, path: item.file, kind: k.kind, mime, size: bytes.length }
  }
  const next = await world.addToBoard(board.id, name, bytes)
  const item = next.items[next.items.length - 1]!
  return { name, path: item.file, kind: k.kind, mime, size: bytes.length }
}

/**
 * A smaller JPEG of a large image, or null when it is small enough or cannot be redrawn. Also
 * used on World images before they go to a model that sees images.
 */
export async function shrinkImage(bytes: Uint8Array, mime: string): Promise<Uint8Array | null> {
  if (mime === 'image/gif' || typeof createImageBitmap !== 'function') return null
  try {
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }))
    const edge = Math.max(bitmap.width, bitmap.height)
    if (edge <= LONG_EDGE && bytes.length <= KEEP_BYTES) {
      bitmap.close()
      return null
    }
    const scale = Math.min(1, LONG_EDGE / edge)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const g = canvas.getContext('2d')
    if (!g) return null
    // JPEG has no transparency: a white ground, as on paper.
    g.fillStyle = 'white'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85))
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null
  } catch {
    return null
  }
}

/** A PDF's text, page by page, for models that do not read PDFs themselves. */
export async function pdfText(data: Uint8Array): Promise<string> {
  const task = await openPdf(data)
  try {
    const doc = await task.promise
    const pages: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      const text = content.items
        .map((i) => ('str' in i ? `${i.str}${i.hasEOL ? '\n' : ''}` : ''))
        .join('')
        .replace(/[ \t]+\n/g, '\n')
        .trim()
      pages.push(`[Page ${n}]\n${text}`)
      page.cleanup()
    }
    return pages.join('\n\n')
  } finally {
    await task.destroy()
  }
}
