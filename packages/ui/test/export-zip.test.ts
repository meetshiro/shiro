import { strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { exportZip, uniqueName } from '../src/compile/export-zip'

/** Each entry's compression method, read from its local header (PK\3\4). */
function methods(zip: Uint8Array): number[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const out: number[] = []
  let at = 0
  while (view.getUint32(at, true) === 0x04034b50) {
    out.push(view.getUint16(at + 8, true))
    const size = view.getUint32(at + 18, true)
    at += 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true) + size
  }
  return out
}

describe('exportZip', () => {
  // An EPUB is itself a zip: stored first in Export all, its headers opened the archive and the
  // Finder refused it as "an unsupported format".
  const epub = zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'OEBPS/a.xhtml': strToU8('<p>Once</p>'),
  })
  const files = [
    { name: 'Succubus.epub', data: epub },
    { name: 'Succubus (Print 6 × 9 in).pdf', data: strToU8('%PDF-1.7 ...') },
    { name: 'Succubus.md', data: strToU8('# Succubus') },
  ]

  it('deflates every file, so an EPUB first does not open the archive with its own headers', () => {
    const zip = exportZip(files)
    expect(methods(zip)).toEqual([8, 8, 8])
    // The inner EPUB's mimetype is not readable at the start of the archive.
    expect(new TextDecoder().decode(zip.subarray(0, 120))).not.toContain('epub+zip')
  })

  it('keeps every file byte for byte under its name', () => {
    const back = unzipSync(exportZip(files))
    expect(Object.keys(back)).toEqual(files.map((f) => f.name))
    for (const f of files) expect(back[f.name]).toEqual(f.data)
  })
})

describe('uniqueName', () => {
  it('keeps a name nobody has', () => {
    expect(uniqueName('Book.pdf', new Set(['Book.epub']), 'Paperback')).toBe('Book.pdf')
  })

  it("puts the edition's name before any extension", () => {
    const taken = new Set(['Book.pdf', 'Book.m4b', 'Book.PDF', 'Book'])
    expect(uniqueName('Book.pdf', taken, 'Paperback')).toBe('Book (Paperback).pdf')
    expect(uniqueName('Book.m4b', taken, 'Audio')).toBe('Book (Audio).m4b')
    expect(uniqueName('Book.PDF', taken, 'Large print')).toBe('Book (Large print).PDF')
    expect(uniqueName('Book', taken, 'Plain')).toBe('Book (Plain)')
  })

  it('adds a number when the edition name is taken too', () => {
    const taken = new Set(['Book.pdf', 'Book (Paperback).pdf'])
    expect(uniqueName('Book.pdf', taken, 'Paperback')).toBe('Book (Paperback 2).pdf')
  })
})
