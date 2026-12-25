import { coverImage, type Entry } from './world'

/**
 * Pictures (docs/world/pictures.md): an image dropped into World is a page of its own kind, whose
 * main file is the picture. Another entry uses it when its media lists the same file: as the
 * portrait of a character, the look of a place, the main image of anything else, the cover across the
 * top of its page, or one more file in its gallery.
 */

export type PictureUse = 'portrait' | 'look' | 'image' | 'cover' | 'gallery'

export interface PictureUser {
  entry: Entry
  as: PictureUse
}

/** The picture's own file: its first image. */
export function pictureFile(e: Entry): string | undefined {
  return e.media[0]
}

/** Every other entry that shows the picture's file, the main images first. */
export function pictureUsers(picture: Entry, all: Iterable<Entry>): PictureUser[] {
  const file = pictureFile(picture)
  if (!file) return []
  const out: PictureUser[] = []
  for (const e of all) {
    if (e.id === picture.id) continue
    if (!e.media.includes(file)) continue
    const cover = coverImage(e)
    const first = e.media.find((m) => m !== cover)
    const as = file === cover ? 'cover' : file === first ? mainUse(e) : 'gallery'
    out.push({ entry: e, as })
  }
  const rank = (u: PictureUser) => (u.as === 'gallery' ? 1 : 0)
  return out.sort((a, b) => rank(a) - rank(b) || a.entry.name.localeCompare(b.entry.name))
}

function mainUse(e: Entry): PictureUse {
  if (e.kind === 'character') return 'portrait'
  if (e.kind === 'place') return 'look'
  return 'image'
}

/**
 * The media list of an entry that starts or stops using a picture's file: `main` puts it first
 * (the entry's portrait or look), otherwise it joins the gallery. Using it again moves it.
 */
export function usePicture(media: string[], file: string, main: boolean): string[] {
  const rest = media.filter((m) => m !== file)
  return main ? [file, ...rest] : [...rest, file]
}
export const stopUsingPicture = (media: string[], file: string) => media.filter((m) => m !== file)

/** A file's name without its folder, its extension, or the " 2" a second copy gets. */
export function fileStem(path: string): string {
  return path
    .slice(path.lastIndexOf('/') + 1)
    .replace(/\.[^.]+$/, '')
    .replace(/ \d+$/, '')
}

/** Whether the entry is still named after its main file (the camera's "IMG_0798"). */
export function namedAfterFile(e: Entry): boolean {
  const f = e.media[0]
  return !!f && fileStem(f).toLowerCase() === e.name.trim().toLowerCase()
}

/**
 * When a photo was taken, from its EXIF data (DateTimeOriginal, else DateTime), as an ISO date
 * and time without a zone, or null. Only those two tags are read: never the place it was taken.
 */
export function photoTaken(bytes: Uint8Array): string | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let i = 2
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) return null
    const marker = bytes[i + 1]!
    const size = (bytes[i + 2]! << 8) | bytes[i + 3]!
    if (marker === 0xda || marker === 0xd9) return null
    if (marker === 0xe1 && size >= 8) {
      const start = i + 4
      const head = String.fromCharCode(...bytes.subarray(start, start + 4))
      if (head === 'Exif') return readTiff(bytes.subarray(start + 6, i + 2 + size))
    }
    i += 2 + size
  }
  return null
}

function readTiff(t: Uint8Array): string | null {
  if (t.length < 8) return null
  const little = t[0] === 0x49 && t[1] === 0x49
  if (!little && !(t[0] === 0x4d && t[1] === 0x4d)) return null
  const u16 = (o: number) =>
    o + 2 > t.length ? 0 : little ? t[o]! | (t[o + 1]! << 8) : (t[o]! << 8) | t[o + 1]!
  const u32 = (o: number) =>
    o + 4 > t.length
      ? 0
      : little
        ? (t[o]! | (t[o + 1]! << 8) | (t[o + 2]! << 16) | (t[o + 3]! << 24)) >>> 0
        : ((t[o]! << 24) | (t[o + 1]! << 16) | (t[o + 2]! << 8) | t[o + 3]!) >>> 0
  /** The tags of one directory, by number, as the offset of their value. */
  const tags = (ifd: number) => {
    const out = new Map<number, number>()
    const n = u16(ifd)
    for (let k = 0; k < n && ifd + 2 + k * 12 + 12 <= t.length; k++) {
      const at = ifd + 2 + k * 12
      out.set(u16(at), at)
    }
    return out
  }
  const ascii = (at: number) => {
    const count = u32(at + 4)
    const off = count > 4 ? u32(at + 8) : at + 8
    if (off + count > t.length) return null
    return String.fromCharCode(...t.subarray(off, off + count)).replace(/\0+$/, '')
  }
  const ifd0 = tags(u32(4))
  let raw: string | null = null
  const exifAt = ifd0.get(0x8769)
  if (exifAt !== undefined) {
    const original = tags(u32(exifAt + 8)).get(0x9003)
    if (original !== undefined) raw = ascii(original)
  }
  if (!raw) {
    const plain = ifd0.get(0x0132)
    if (plain !== undefined) raw = ascii(plain)
  }
  const m = raw?.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/)
  if (!m || m[1] === '0000') return null
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`
}
