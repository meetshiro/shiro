import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  docToVault,
  MemoryBlobStore,
  MemoryFs,
  parseCanvas,
  PrivateRoutedFs,
  projectMaps,
  serializeCanvas,
  setText,
  Vault,
  vaultToDoc,
  YDocFs,
  type JsonCanvas,
} from '../src'
import { sampleVault } from './fixtures/book'

/** Two devices: each change on one reaches the other, like the sync server relays them. */
function pair() {
  const a = new Y.Doc()
  const b = new Y.Doc()
  a.on(
    'update',
    (u: Uint8Array, origin: unknown) => origin !== 'remote' && Y.applyUpdate(b, u, 'remote'),
  )
  b.on(
    'update',
    (u: Uint8Array, origin: unknown) => origin !== 'remote' && Y.applyUpdate(a, u, 'remote'),
  )
  return { a, b }
}

async function files(
  fs: { list: MemoryFs['list']; read: MemoryFs['read'] },
  dir = '',
): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const e of await fs.list(dir)) {
    const p = dir ? `${dir}/${e.name}` : e.name
    if (e.kind === 'dir') Object.assign(out, await files(fs, p))
    else out[p] = await fs.read(p)
  }
  return out
}

describe('cloud projects', () => {
  it('setText makes the smallest edit', () => {
    const d = new Y.Doc()
    const t = d.getText('t')
    t.insert(0, 'The ferry left at dawn.')
    const deltas: unknown[] = []
    d.on('update', (u: Uint8Array) => deltas.push(u))
    setText(t, 'The ferry left at noon.')
    expect(t.toString()).toBe('The ferry left at noon.')
    expect(deltas).toHaveLength(1)
  })

  it('merges edits made offline on two devices without a conflict copy', async () => {
    const base = new Y.Doc()
    const store = new MemoryBlobStore()
    await new YDocFs(base, store).write(
      'Manuscript/01 Harbour.md',
      'Mara waited.\n\nThe ferry was late.\n',
    )
    const a = new Y.Doc()
    const b = new Y.Doc()
    Y.applyUpdate(a, Y.encodeStateAsUpdate(base))
    Y.applyUpdate(b, Y.encodeStateAsUpdate(base))
    // Both devices edit while offline.
    await new YDocFs(a, store).write(
      'Manuscript/01 Harbour.md',
      'Mara waited by the rail.\n\nThe ferry was late.\n',
    )
    await new YDocFs(b, store).write(
      'Manuscript/01 Harbour.md',
      'Mara waited.\n\nThe ferry was late again.\n',
    )
    await new YDocFs(b, store).write('Notes/idea.md', 'A storm.\n')
    // Reconnect.
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    const merged = 'Mara waited by the rail.\n\nThe ferry was late again.\n'
    expect(await new YDocFs(a, store).read('Manuscript/01 Harbour.md')).toBe(merged)
    expect(await new YDocFs(b, store).read('Manuscript/01 Harbour.md')).toBe(merged)
    expect(await new YDocFs(a, store).read('Notes/idea.md')).toBe('A storm.\n')
  })

  it('a live edit on one device shows on the other', async () => {
    const { a, b } = pair()
    const store = new MemoryBlobStore()
    const fa = new YDocFs(a, store)
    const fb = new YDocFs(b, store)
    await fa.write('Manuscript/01 Ch/01 Scene.md', 'One.\n')
    await fb.write('Manuscript/01 Ch/01 Scene.md', 'One. Two.\n')
    expect(await fa.read('Manuscript/01 Ch/01 Scene.md')).toBe('One. Two.\n')
    await fa.rename('Manuscript/01 Ch', 'Manuscript/02 Ch')
    expect(await fb.exists('Manuscript/01 Ch/01 Scene.md')).toBe(false)
    expect(await fb.read('Manuscript/02 Ch/01 Scene.md')).toBe('One. Two.\n')
  })

  it('Download as vault never writes over a file, and skips what it cannot read', async () => {
    const doc = new Y.Doc()
    const store = new MemoryBlobStore()
    const fs = new YDocFs(doc, store)
    await fs.write('Notes/Idea.md', 'one')
    await fs.write('Notes/idea.md', 'two')
    await fs.writeBytes('assets/a.png', new Uint8Array([1]))
    await fs.writeBytes('assets/b.png', new Uint8Array([2]))
    // b.png's bytes are not reachable.
    const doc2 = new Y.Doc()
    Y.applyUpdate(doc2, Y.encodeStateAsUpdate(doc))
    const partial = new MemoryBlobStore()
    await partial.put(
      [...projectMaps(doc2).blobs.values()].find((b) => b.size === 1)!.hash,
      new Uint8Array([1]),
    )
    const out = new MemoryFs()
    await out.write('Notes/Keep.md', 'mine')
    await out.write('assets/a.png', 'already here')
    const r = await docToVault(new YDocFs(doc2, partial), out)
    expect(r.missing).toEqual(['assets/b.png'])
    expect(await out.read('assets/a.png')).toBe('already here')
    expect([...(await out.readBytes('assets/a (2).png'))]).toEqual([1])
    const notes = (await out.list('Notes')).map((e) => e.name).sort()
    expect(notes).toHaveLength(3)
    expect(notes).toContain('Keep.md')
    expect(r.renamed).toHaveLength(2)
  })

  it('Move to cloud and Download as vault round-trip without loss', async () => {
    const local = (await sampleVault('en')).fs
    await local.writeBytes('assets/cover.png', Uint8Array.from([137, 80, 78, 71, 1, 2, 3]))
    await local.write('.shiro/cache/recovery/x.md', 'device only')
    const doc = new Y.Doc()
    const store = new MemoryBlobStore()
    const cloud = new YDocFs(doc, store)
    const moved = await vaultToDoc(local, cloud)
    expect(moved.files).toBe(
      Object.keys(await files(local)).filter((p) => !p.startsWith('.shiro/cache/')).length,
    )
    // Through the wire: a second device gets the document and the blobs.
    const doc2 = new Y.Doc()
    Y.applyUpdate(doc2, Y.encodeStateAsUpdate(doc))
    const back = new MemoryFs()
    await docToVault(new YDocFs(doc2, store), back)
    const want = Object.fromEntries(
      Object.entries(await files(local)).filter(([p]) => !p.startsWith('.shiro/cache/')),
    )
    delete want['assets/cover.png']
    const got = await files(back)
    delete got['assets/cover.png']
    expect(got).toEqual(want)
    expect([...(await back.readBytes('assets/cover.png'))]).toEqual([137, 80, 78, 71, 1, 2, 3])
    expect(await back.exists('.shiro/cache/recovery/x.md')).toBe(false)
  })

  it('a cloud project opens and saves like a vault', async () => {
    const doc = new Y.Doc()
    const cloud = new YDocFs(doc, new MemoryBlobStore())
    await vaultToDoc((await sampleVault('fr')).fs, cloud)
    const v = await Vault.open(cloud)
    const scene = v.scenes()[0]!
    await v.saveScene(scene.id, 'Un nouveau début.')
    const again = await Vault.open(new YDocFs(doc, new MemoryBlobStore()))
    expect(again.bodyOf(scene.id).trim()).toBe('Un nouveau début.')
    expect(again.project.language).toBe('fr')
  })

  describe('canvases', () => {
    const card = (id: string, x: number) => ({
      id,
      type: 'text' as const,
      text: id,
      x,
      y: 0,
      width: 200,
      height: 100,
    })
    const canvas = (nodes: ReturnType<typeof card>[], edges: JsonCanvas['edges'] = []) =>
      serializeCanvas({ nodes, edges })

    it('merge two writers moving different cards, offline, card by card', async () => {
      const store = new MemoryBlobStore()
      const base = new Y.Doc()
      const start = canvas(
        [card('a', 0), card('b', 300)],
        [{ id: 'e', fromNode: 'a', toNode: 'b' }],
      )
      await new YDocFs(base, store).write('Board.canvas', start)
      expect(await new YDocFs(base, store).read('Board.canvas')).toBe(start)
      const a = new Y.Doc()
      const b = new Y.Doc()
      Y.applyUpdate(a, Y.encodeStateAsUpdate(base))
      Y.applyUpdate(b, Y.encodeStateAsUpdate(base))
      await new YDocFs(a, store).write(
        'Board.canvas',
        canvas(
          [card('a', 40), card('b', 300), card('c', 600)],
          [{ id: 'e', fromNode: 'a', toNode: 'b' }],
        ),
      )
      await new YDocFs(b, store).write(
        'Board.canvas',
        canvas([card('a', 0), card('b', 999)], [{ id: 'e', fromNode: 'a', toNode: 'b' }]),
      )
      Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
      for (const d of [a, b]) {
        const c = parseCanvas(await new YDocFs(d, store).read('Board.canvas'))
        expect(c.nodes.map((n) => [n.id, n.x])).toEqual([
          ['a', 40],
          ['b', 999],
          ['c', 600],
        ])
        expect(c.edges).toHaveLength(1)
      }
    })

    it('tell the other device, not this one, and move, list and copy like files', async () => {
      const { a, b } = pair()
      const store = new MemoryBlobStore()
      const fa = new YDocFs(a, store)
      const fb = new YDocFs(b, store)
      let heardA = 0
      let heardB = 0
      const stop = new PrivateRoutedFs(fa, new YDocFs(new Y.Doc(), store)).watchFile(
        'Plans/Board.canvas',
        () => heardA++,
      )
      fb.watchFile('Plans/Board.canvas', () => heardB++)
      await fa.write('Plans/Board.canvas', canvas([card('a', 0)]))
      expect([heardA, heardB]).toEqual([0, 1])
      await fb.write('Plans/Board.canvas', canvas([card('a', 10)]))
      expect([heardA, heardB]).toEqual([1, 1])
      stop()
      expect((await fa.list('Plans')).map((e) => e.name)).toEqual(['Board.canvas'])
      expect(await fa.exists('Plans')).toBe(true)
      await fa.rename('Plans', 'Ideas')
      expect(await fb.exists('Plans/Board.canvas')).toBe(false)
      expect(parseCanvas(await fb.read('Ideas/Board.canvas')).nodes[0]!.x).toBe(10)
      const out = new MemoryFs()
      await docToVault(fa, out)
      expect(parseCanvas(await out.read('Ideas/Board.canvas')).nodes).toHaveLength(1)
      await fa.remove('Ideas')
      expect(await fb.exists('Ideas/Board.canvas')).toBe(false)
    })

    it('move an older canvas, kept as one text, to cards on its first save', async () => {
      const doc = new Y.Doc()
      const store = new MemoryBlobStore()
      const fs = new YDocFs(doc, store)
      // What an earlier build wrote.
      const t = new Y.Text(canvas([card('a', 0)]))
      doc.getMap('files').set('Board.canvas', t)
      expect(parseCanvas(await fs.read('Board.canvas')).nodes).toHaveLength(1)
      await fs.write('Board.canvas', canvas([card('a', 5)]))
      expect(doc.getMap('files').has('Board.canvas')).toBe(false)
      expect(parseCanvas(await fs.read('Board.canvas')).nodes[0]!.x).toBe(5)
      const local = new MemoryFs({ 'Board.canvas': canvas([card('z', 1)]) })
      const up = new YDocFs(new Y.Doc(), store)
      await vaultToDoc(local, up)
      expect(up.isText('Board.canvas')).toBe(true)
    })
  })
})
