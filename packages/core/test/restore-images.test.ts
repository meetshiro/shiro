import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  fileEntriesOf,
  filePathsIn,
  MemoryBlobStore,
  MemoryFs,
  PrivateRoutedFs,
  projectMaps,
  restoreImages,
  YDocFs,
  type FileResolution,
  type RestoreFiles,
} from '../src'

const A = 'a'.repeat(64)
const B = 'b'.repeat(64)

/** Shiro Cloud's side: what each path last held, and which files are still kept. */
function server(paths: Record<string, FileResolution>, kept = new Set([A, B])) {
  const calls = { resolve: [] as string[][], keep: [] as string[][] }
  const files: RestoreFiles = {
    resolve: async (ps) => {
      calls.resolve.push(ps)
      return Object.fromEntries(ps.map((p) => [p, paths[p] ?? null]))
    },
    keep: async (hs) => {
      calls.keep.push(hs)
      return Object.fromEntries(hs.map((h) => [h, kept.has(h)]))
    },
  }
  return { files, calls }
}

describe('restoreImages', () => {
  it('finds the paths a text points to, in every form', () => {
    const text = [
      '---',
      'image: World/Places/harbour.jpg',
      '---',
      '![The map](assets/My%20map.png "A map")',
      '<img src="assets/a&amp;b.webp">',
      '[the PDF](<Research/Tide tables.pdf>)',
      'See https://example.com/x.png too.',
    ].join('\n')
    expect(filePathsIn(text).sort()).toEqual(
      [
        'Research/Tide tables.pdf',
        'World/Places/harbour.jpg',
        'assets/My%20map.png',
        'assets/a&amp;b.webp',
      ].sort(),
    )
  })

  it('links back a file the map lost, without uploading, from the version’s record', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore())
    const { files, calls } = server({})
    const r = await restoreImages(fs, '![](assets/map.png)', files, {
      'assets/map.png': { hash: A, size: 3 },
    })
    expect(r.restored).toEqual(['assets/map.png'])
    expect(projectMaps(doc).blobs.get('assets/map.png')).toEqual({ hash: A, size: 3 })
    expect(calls.resolve).toEqual([])
    expect(calls.keep).toEqual([[A]])
  })

  it('asks Shiro Cloud where a path’s file is when the version did not record it', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore())
    const { files } = server({ 'assets/My map.png': { hash: A, size: 3, available: true } })
    const r = await restoreImages(fs, '![](assets/My%20map.png) ![](assets/gone.png)', files)
    expect(r.restored).toEqual(['assets/My map.png'])
    expect(r.missing).toEqual(['assets/gone.png'])
    expect(r.text).toBe('![](assets/My%20map.png) ![](assets/gone.png)')
  })

  it('brings the old file back beside the one at its path now, and points the text there', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore())
    fs.linkFile('assets/map.png', { hash: B, size: 5 })
    const { files } = server({})
    const r = await restoreImages(
      fs,
      'Before.\n![](assets/map.png)\n',
      files,
      { 'assets/map.png': { hash: A, size: 3 } },
      new Date('2026-11-09T10:00:00Z'),
    )
    const to = 'assets/map (restored 2026-11-09).png'
    expect(r.restored).toEqual([to])
    expect(r.text).toBe(`Before.\n![](${to})\n`)
    expect(projectMaps(doc).blobs.get('assets/map.png')?.hash).toBe(B)
    expect(projectMaps(doc).blobs.get(to)?.hash).toBe(A)
  })

  it('says which files are gone for good', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore())
    const { files } = server({}, new Set())
    const r = await restoreImages(fs, '![](assets/map.png)', files, {
      'assets/map.png': { hash: A, size: 3 },
    })
    expect(r).toMatchObject({ restored: [], missing: ['assets/map.png'] })
    expect(projectMaps(doc).blobs.has('assets/map.png')).toBe(false)
  })

  it('leaves a text whose files are all there alone, and works through the private router', async () => {
    const doc = new Y.Doc()
    const shared = new YDocFs(doc, new MemoryBlobStore())
    shared.linkFile('assets/map.png', { hash: A, size: 3 })
    const routed = new PrivateRoutedFs(shared, new YDocFs(new Y.Doc(), new MemoryBlobStore()))
    const fs = fileEntriesOf(routed)!
    expect(fs).toBe(shared)
    const { files, calls } = server({})
    const r = await restoreImages(fs, '![](assets/map.png)', files)
    expect(r).toEqual({ text: '![](assets/map.png)', restored: [], missing: [] })
    expect(calls.resolve).toEqual([])
    expect(fileEntriesOf(new MemoryFs())).toBeNull()
  })
})
