import { describe, expect, it } from 'vitest'
import { dropLimits, judgeDrop, sizeLabel } from '../src/drop/limits'
import {
  cleanName,
  droppedFiles,
  MAX_DEPTH,
  scanDrop,
  scanFiles,
  skipReason,
  type DropScan,
} from '../src/drop/scan'

const MB = 1024 * 1024

/** A folder tree as the File System Entries API gives it on a drop, read in batches of two. */
type Tree = { [name: string]: Tree | number }
function entry(name: string, node: Tree | number): unknown {
  if (typeof node === 'number')
    return {
      isFile: true,
      isDirectory: false,
      name,
      file: (ok: (f: File) => void) => ok(sized(name, node)),
    }
  const kids = Object.entries(node).map(([n, v]) => entry(n, v))
  return {
    isFile: false,
    isDirectory: true,
    name,
    createReader: () => {
      let at = 0
      return {
        readEntries: (ok: (l: unknown[]) => void) => {
          ok(kids.slice(at, at + 2))
          at += 2
        },
      }
    },
  }
}
function sized(name: string, size: number) {
  const f = new File(['x'], name)
  Object.defineProperty(f, 'size', { value: size })
  return f
}
function dataTransfer(tree: Tree): DataTransfer {
  const items = Object.entries(tree).map(([n, v]) => ({
    kind: 'file',
    webkitGetAsEntry: () => entry(n, v),
  }))
  const files = Object.entries(tree).map(([n]) => new File([''], n))
  return { items, files } as unknown as DataTransfer
}
const paths = (s: DropScan) => s.files.map((f) => f.path).sort()

describe('what a drop holds', () => {
  it('walks a dropped folder at every depth, with the folders that lead to files', async () => {
    const scan = await scanDrop(
      dataTransfer({
        Interviews: {
          'Ines.docx': 10,
          '.DS_Store': 1,
          '2019': { 'Mara.md': 5, 'Tape.mp3': 20, Empty: {} },
          '.git': { config: 1 },
          'Old.scriv': { 'project.scrivx': 1 },
          'notes.gdoc': 1,
          'Ferry.pdf.icloud': 1,
        },
        'Loose.png': 3,
      }),
    )
    expect(paths(scan)).toEqual([
      'Interviews/2019/Mara.md',
      'Interviews/2019/Tape.mp3',
      'Interviews/Ines.docx',
      'Loose.png',
    ])
    // Empty folders are not made; the hidden folder is not even counted.
    expect(scan.folders).toEqual(['Interviews', 'Interviews/2019'])
    expect(scan.skipped.map((s) => [s.path, s.reason]).sort()).toEqual([
      ['Interviews/.DS_Store', 'hidden'],
      ['Interviews/Ferry.pdf.icloud', 'placeholder'],
      ['Interviews/Old.scriv', 'package'],
      ['Interviews/notes.gdoc', 'link'],
    ])
    expect(scan.files.find((f) => f.name === 'Tape.mp3')?.size).toBe(20)
  })

  it('stops at the deepest folder it takes', async () => {
    let tree: Tree = { 'deep.txt': 1 }
    for (let i = MAX_DEPTH + 1; i > 0; i--) tree = { [`L${i}`]: tree }
    const scan = await scanDrop(dataTransfer(tree))
    expect(scan.files).toHaveLength(0)
    expect(scan.skipped.map((s) => s.reason)).toEqual(['deep'])
  })

  it('reads a picked folder from the paths of its files', () => {
    const file = (path: string) => {
      const f = new File(['x'], path.slice(path.lastIndexOf('/') + 1))
      Object.defineProperty(f, 'webkitRelativePath', { value: path })
      return f
    }
    const scan = scanFiles([
      file('Trip/Day 1/notes.txt'),
      file('Trip/photo.jpg'),
      file('Trip/.git/HEAD'),
      file('Trip/Lib.photoslibrary/a.jpg'),
      file('Trip/Lib.photoslibrary/b.jpg'),
    ])
    expect(paths(scan)).toEqual(['Trip/Day 1/notes.txt', 'Trip/photo.jpg'])
    expect(scan.folders).toEqual(['Trip', 'Trip/Day 1'])
    // A package counts once, whatever it holds.
    expect(scan.skipped).toEqual([{ path: 'Trip/Lib.photoslibrary', reason: 'package' }])
  })

  it('leaves folders out where only files go', () => {
    const dt = {
      items: [
        { kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true }) },
        { kind: 'file', webkitGetAsEntry: () => ({ isDirectory: false }) },
      ],
      files: [new File([''], 'Folder'), new File(['x'], 'a.png')],
    } as unknown as DataTransfer
    expect(droppedFiles(dt).map((f) => f.name)).toEqual(['a.png'])
  })

  it('knows hidden and system files, and keeps names safe everywhere', () => {
    for (const n of ['.DS_Store', 'Thumbs.db', 'desktop.ini', '~$Draft.docx'])
      expect(skipReason(n)).toBe('hidden')
    expect(skipReason('Draft.docx')).toBeNull()
    expect(cleanName('Cafe\u0301 notes. ')).toBe('Café notes')
    expect(cleanName('CON')).toBe('CON (1)')
    expect([...cleanName('a'.repeat(300))]).toHaveLength(120)
  })
})

describe('how much a drop may bring', () => {
  const scan = (sizes: number[]): DropScan => ({
    files: sizes.map((size, i) => ({
      path: `f${i}`,
      name: `f${i}`,
      size,
      read: async () => new Uint8Array(),
    })),
    folders: [],
    skipped: [],
    overflow: false,
  })

  it('takes a few files at once, and asks first for many', () => {
    const v = judgeDrop(scan([1, 2, 3]), dropLimits(false))
    expect(v).toMatchObject({ ok: true, ask: false, bytes: 6 })
    expect(judgeDrop(scan(Array(101).fill(1)), dropLimits(false))).toMatchObject({ ask: true })
  })

  it('turns away a drop of too many files or too many bytes, whole', () => {
    expect(judgeDrop(scan(Array(501).fill(1)), dropLimits(false))).toMatchObject({
      ok: false,
      reason: 'tooMany',
    })
    expect(judgeDrop(scan(Array(11).fill(99 * MB)), dropLimits(true))).toMatchObject({
      ok: false,
      reason: 'tooBig',
    })
    expect(judgeDrop(scan([40 * MB]), dropLimits(true, 30 * MB))).toMatchObject({
      ok: false,
      reason: 'noRoom',
    })
  })

  it('leaves out a file too large on its own, and takes the rest', () => {
    const v = judgeDrop(scan([150 * MB, 1]), dropLimits(true))
    expect(v.ok && v.tooLarge.length).toBe(1)
    expect(v.ok && v.take.length).toBe(1)
    // A local project takes larger files.
    expect(judgeDrop(scan([150 * MB]), dropLimits(false))).toMatchObject({ ok: true })
  })

  it('writes sizes as the writer reads them', () => {
    expect(sizeLabel(240 * MB, 'en')).toBe('240\u00a0MB')
    expect(sizeLabel(1.5 * 1024 * MB, 'fr')).toBe('1,5\u00a0Go')
  })
})
