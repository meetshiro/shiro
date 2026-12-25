import { describe, expect, it } from 'vitest'
import {
  documentToSeries,
  liftWorld,
  MemoryFs,
  parseSeriesFile,
  seriesToDocument,
  SERIES_FILE,
  World,
} from '../src'

// Series on Shiro Cloud (docs/series/cloud.md 1 and 3): the same paths in a folder and a document.

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

function seriesFolder() {
  const fs = new MemoryFs({
    [SERIES_FILE]: JSON.stringify({
      id: 'S1',
      name: 'The Tide Keepers',
      level: 'series',
      items: [
        { folder: 'The Drowned Bell', title: 'The Drowned Bell', kind: 'book' },
        { folder: 'Low Water', title: 'Low Water', kind: 'book' },
      ],
      numbering: 'number',
    }),
    'World/Characters/Mara Vey.md':
      '---\nid: E1\ntype: character\nname: Mara Vey\n---\n\nKeeps the light.\n',
    'World/Places/The Lantern Inn.md': '---\nid: E2\ntype: place\n---\n',
    '.shiro/kinds/ship.json': '{"key":"ship","name":"Ship"}',
    'The Drowned Bell/.shiro/project.json': '{"title":"The Drowned Bell"}',
    'The Drowned Bell/Manuscript/01 Bell.md':
      '---\nid: B1\ntype: scene\n---\n\nMara heard the bell.\n',
    'Low Water/.shiro/project.json': '{"title":"Low Water"}',
  })
  return fs
}

async function files(fs: MemoryFs) {
  const out: Record<string, string> = {}
  for (const [p, f] of fs.files) out[p] = f.bytes ? `bytes:${[...f.bytes].join(',')}` : f.text
  return out
}

describe('a series on Shiro Cloud', () => {
  it('moves a series folder into a document and back with every path unchanged', async () => {
    const folder = seriesFolder()
    await folder.writeBytes('World/Places/assets/inn.png', PNG)
    const doc = new MemoryFs()
    const made = await seriesToDocument(folder, doc, {
      'The Drowned Bell': 'p-bell',
      'Low Water': 'p-low',
    })
    // The books are projects of their own: none of their files is in the series' document.
    expect([...doc.files.keys()].some((p) => p.startsWith('The Drowned Bell/'))).toBe(false)
    expect(made.items.map((i) => i.project)).toEqual(['p-bell', 'p-low'])
    expect(parseSeriesFile(await doc.read(SERIES_FILE))!.items[0]!.project).toBe('p-bell')
    // The World reads the same from the document.
    const w = await World.open(doc, 'World')
    expect(
      w
        .list()
        .map((e) => e.name)
        .sort(),
    ).toEqual(['Mara Vey', 'The Lantern Inn'])

    const back = new MemoryFs()
    await documentToSeries(doc, back)
    const before = await files(folder)
    const after = await files(back)
    for (const p of Object.keys(before)) {
      if (p.startsWith('The Drowned Bell/') || p.startsWith('Low Water/')) continue
      if (p === SERIES_FILE) continue
      expect(after[p], p).toBe(before[p])
    }
    expect(JSON.parse(await back.read(SERIES_FILE))).toEqual(
      JSON.parse(await folder.read(SERIES_FILE)),
    )
    expect(after['World/Places/assets/inn.png']).toBe(`bytes:${[...PNG].join(',')}`)
  })

  it('lifts the first book’s World into its series, and leaves none behind', async () => {
    const book = new MemoryFs({
      '.shiro/project.json': '{"title":"The Drowned Bell"}',
      'World/Characters/Mara Vey.md': '---\nid: E1\ntype: character\n---\n',
      '.shiro/kinds/ship.json': '{"key":"ship"}',
      'Manuscript/01 Bell.md': 'x',
    })
    const series = new MemoryFs()
    const moved = await liftWorld(book, series)
    expect(moved.sort()).toEqual(['.shiro/kinds/ship.json', 'World/Characters/Mara Vey.md'])
    expect(await series.exists('World/Characters/Mara Vey.md')).toBe(true)
    expect(await book.exists('World/Characters/Mara Vey.md')).toBe(false)
    expect(await book.exists('.shiro/kinds/ship.json')).toBe(false)
    expect(await book.exists('Manuscript/01 Bell.md')).toBe(true)
  })

  it('reads a series file, or nothing from what is not one', () => {
    expect(parseSeriesFile('{"name":"T","items":[]}')).toMatchObject({ name: 'T', level: 'series' })
    expect(parseSeriesFile('nope')).toBeNull()
    expect(parseSeriesFile('{"items":[]}')).toBeNull()
  })
})
