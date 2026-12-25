import { describe, expect, it } from 'vitest'
import {
  coverAt,
  coverImage,
  fileStem,
  mainImage,
  namedAfterFile,
  photoTaken,
  pictureUsers,
  stopUsingPicture,
  usePicture,
  type Entry,
} from '../src'

const entry = (id: string, kind: Entry['kind'], name: string, media: string[] = []): Entry => ({
  id,
  kind,
  name,
  path: `World/${name}.md`,
  folder: '',
  shelf: '',
  aliases: [],
  data: {},
  body: '',
  include: 'mentioned',
  relations: [],
  media,
})

/** A JPEG holding only an EXIF block: IFD0 points to the Exif IFD, which holds DateTimeOriginal. */
function jpeg(date: string, big = false): Uint8Array {
  const t: number[] = []
  const u16 = (v: number) => (big ? t.push(v >> 8, v & 255) : t.push(v & 255, v >> 8))
  const u32 = (v: number) =>
    big
      ? t.push((v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255)
      : t.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255)
  t.push(...(big ? [0x4d, 0x4d] : [0x49, 0x49]))
  u16(42)
  u32(8)
  // IFD0 at 8: one tag, the Exif IFD pointer, then no next IFD.
  u16(1)
  u16(0x8769)
  u16(4)
  u32(1)
  u32(26)
  u32(0)
  // Exif IFD at 26: DateTimeOriginal, ASCII, 20 bytes at 44.
  u16(1)
  u16(0x9003)
  u16(2)
  u32(20)
  u32(44)
  u32(0)
  for (const c of `${date}\0`) t.push(c.charCodeAt(0))
  const app1 = [...'Exif'].map((c) => c.charCodeAt(0)).concat([0, 0], t)
  const size = app1.length + 2
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, size >> 8, size & 255, ...app1, 0xff, 0xd9])
}

describe('Pictures', () => {
  it('reads when a photo was taken, in either byte order', () => {
    expect(photoTaken(jpeg('2026:11:02 14:43:41'))).toBe('2026-11-02T14:43:41')
    expect(photoTaken(jpeg('2026:11:02 14:43:41', true))).toBe('2026-11-02T14:43:41')
    expect(photoTaken(jpeg('0000:00:00 00:00:00'))).toBeNull()
    expect(photoTaken(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull()
    expect(photoTaken(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBeNull()
  })

  it('lists the entries that use a picture, main images first', () => {
    const file = 'World/Pictures/assets/IMG_0798.jpg'
    const pic = entry('p', 'picture', 'IMG_0798', [file])
    const ines = entry('c', 'character', 'Inès', [file])
    const port = entry('l', 'place', 'Port', ['World/Places/assets/x.png', file])
    const book = entry('i', 'item', 'Book', [file])
    const other = entry('o', 'item', 'Other', [])
    expect(
      pictureUsers(pic, [pic, port, other, ines, book]).map((u) => [u.entry.name, u.as]),
    ).toEqual([
      ['Book', 'image'],
      ['Inès', 'portrait'],
      ['Port', 'gallery'],
    ])
    expect(pictureUsers(entry('q', 'picture', 'Empty'), [ines])).toEqual([])
  })

  it('puts the file first or last, once, and takes it out', () => {
    expect(usePicture(['a', 'b'], 'b', true)).toEqual(['b', 'a'])
    expect(usePicture(['a'], 'b', false)).toEqual(['a', 'b'])
    expect(stopUsingPicture(['a', 'b'], 'a')).toEqual(['b'])
  })

  it('tells an entry still named after its file', () => {
    expect(fileStem('World/Pictures/assets/IMG_0798 2.jpeg')).toBe('IMG_0798')
    expect(namedAfterFile(entry('p', 'picture', 'img_0798', ['x/IMG_0798.jpg']))).toBe(true)
    expect(namedAfterFile(entry('p', 'picture', 'The ferry', ['x/IMG_0798.jpg']))).toBe(false)
  })
})

describe('Covers', () => {
  const withCover = (media: string[], data: Record<string, unknown>) => ({
    ...entry('c', 'character', 'Mint', media),
    data,
  })

  it('is one of the entry’s images, named by cover_image, and never its main image', () => {
    const e = withCover(['W/a/wide.jpg', 'W/a/face.jpg'], { cover_image: 'W/a/wide.jpg' })
    expect(coverImage(e)).toBe('W/a/wide.jpg')
    expect(mainImage(e)).toBe('W/a/face.jpg')
    // A cover alone leaves the entry with no portrait.
    expect(mainImage(withCover(['W/a/wide.jpg'], { cover_image: 'W/a/wide.jpg' }))).toBeUndefined()
  })

  it('is none when its file is no longer the entry’s, or is not an image', () => {
    expect(coverImage(withCover(['W/a/face.jpg'], { cover_image: 'W/a/gone.jpg' }))).toBeUndefined()
    expect(coverImage(withCover(['W/a/n.pdf'], { cover_image: 'W/a/n.pdf' }))).toBeUndefined()
    expect(mainImage(withCover(['W/a/face.jpg'], { cover_image: 'W/a/gone.jpg' }))).toBe(
      'W/a/face.jpg',
    )
  })

  it('shows from the middle unless moved, kept between 0 and 100', () => {
    expect(coverAt(withCover([], {}))).toBe(50)
    expect(coverAt(withCover([], { cover_y: 12.4 }))).toBe(12)
    expect(coverAt(withCover([], { cover_y: 140 }))).toBe(100)
    expect(coverAt(withCover([], { cover_y: 'top' }))).toBe(50)
  })

  it('says a picture used as a cover is a cover, not a portrait', () => {
    const pic = entry('p', 'picture', 'Harbour', ['W/Pictures/harbour.jpg'])
    const mint = withCover(['W/Pictures/harbour.jpg', 'W/a/face.jpg'], {
      cover_image: 'W/Pictures/harbour.jpg',
    })
    const reid = entry('r', 'character', 'Reid', ['W/a/reid.jpg', 'W/Pictures/harbour.jpg'])
    const cove = withCover(['W/a/x.jpg', 'W/Pictures/harbour.jpg'], {})
    expect(pictureUsers(pic, [pic, mint, reid, { ...cove, id: 'v', name: 'Vey' }])).toEqual([
      { entry: mint, as: 'cover' },
      { entry: reid, as: 'gallery' },
      { entry: { ...cove, id: 'v', name: 'Vey' }, as: 'gallery' },
    ])
    // The first file after the cover is the portrait.
    const both = withCover(['W/a/wide.jpg', 'W/Pictures/harbour.jpg'], {
      cover_image: 'W/a/wide.jpg',
    })
    expect(pictureUsers(pic, [pic, both])).toEqual([{ entry: both, as: 'portrait' }])
  })
})
