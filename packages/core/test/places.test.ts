import { describe, expect, it } from 'vitest'
import {
  docPaths,
  docToVault,
  MemoryBlobStore,
  MemoryFs,
  projectMaps,
  textClients,
  textsOf,
  Vault,
  vaultToDoc,
  Y,
  YDocFs,
} from '../src'

// Texts in place (docs/sync/formats.md): a text file keeps its `Y.Text` when it is renamed, and
// the document says where it is. Each case below lost words when a rename copied the text (the
// audit's O-1); with texts in place the same steps keep every word.

const store = new MemoryBlobStore()
const fsOf = (doc: Y.Doc) => new YDocFs(doc, store)

/** A cloud book, empty. */
function book() {
  return new Y.Doc()
}
/** Another device's copy of the book as it is now. */
function copy(doc: Y.Doc) {
  const d = new Y.Doc()
  Y.applyUpdate(d, Y.encodeStateAsUpdate(doc))
  return d
}
/** Each document gets what the others hold, as reconnecting through Shiro Cloud does. */
function sync(...docs: Y.Doc[]) {
  for (let round = 0; round < 2; round++)
    for (const from of docs)
      for (const to of docs)
        if (from !== to) Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)))
}
/** Every text file of a document: path to text. */
function texts(doc: Y.Doc): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [path, t] of textsOf(doc).entries()) out[path] = t.toString()
  return out
}
const everything = (doc: Y.Doc) => Object.values(texts(doc)).join('\n')

const ONE = 'Manuscript/01 One'
const P = `${ONE}/02 Arrival.md`
const Q = `${ONE}/03 Arrival.md`
const R = `${ONE}/01 Arrival.md`
const BASE = 'The tide went out.\n'
const MINE = 'The tide went out. Nobody spoke.\n'

// ---------------------------------------------------------------- the losses of O-1

/** A device writes with no connection; another renames the scene meanwhile. */
async function offlineWriter() {
  const server = book()
  await fsOf(server).write(P, BASE)
  const a = copy(server)
  const b = copy(server)
  await fsOf(a).write(P, MINE)
  await fsOf(b).rename(P, Q)
  sync(a, b, server)
  return { a, b, server }
}

/** The device that renames is the one behind: it had not received what another wrote. */
async function staleRenamer() {
  const server = book()
  await fsOf(server).write(P, BASE)
  const a = copy(server)
  const b = copy(server)
  await fsOf(a).write(P, MINE)
  sync(a, server)
  // B was on a plane: it reorders its copy, then connects.
  await fsOf(b).rename(P, Q)
  sync(b, server)
  sync(a, server)
  return { a, b, server }
}

describe('texts in place: a rename never loses a word', () => {
  it('keeps what a device wrote with no connection while the scene was renamed', async () => {
    const { a, b, server } = await offlineWriter()
    for (const d of [a, b, server]) expect(texts(d)).toEqual({ [Q]: MINE })
    expect(await fsOf(a).exists(P)).toBe(false)
  })

  it('keeps what Shiro Cloud had when the device that renames is behind', async () => {
    const { a, b, server } = await staleRenamer()
    for (const d of [a, b, server]) expect(texts(d)).toEqual({ [Q]: MINE })
  })

  it('keeps typing that crosses the rename, in whichever order the two arrive', async () => {
    const server = book()
    await fsOf(server).write(P, BASE)
    const a = copy(server)
    const b = copy(server)
    const typed: Uint8Array[] = []
    const renamed: Uint8Array[] = []
    a.on('update', (u: Uint8Array) => typed.push(u))
    b.on('update', (u: Uint8Array) => renamed.push(u))
    // A's editor is bound to the scene's text and types; B renames at the same moment.
    const live = fsOf(a).liveText(P)!
    live.text.insert(live.text.length - 1, ' Nobody spoke.')
    await fsOf(b).rename(P, Q)
    const first = copy(server)
    const second = copy(server)
    for (const u of [...typed, ...renamed]) Y.applyUpdate(first, u)
    for (const u of [...renamed, ...typed]) Y.applyUpdate(second, u)
    for (const u of renamed) Y.applyUpdate(a, u)
    for (const u of typed) Y.applyUpdate(b, u)
    for (const d of [first, second, a, b]) expect(texts(d)).toEqual({ [Q]: MINE })
    // The editor's text is still the file's: what is typed next goes into it.
    expect(fsOf(a).liveText(Q)!.text).toBe(live.text)
    live.text.insert(live.text.length - 1, ' The gulls had gone.')
    sync(a, b)
    expect(texts(b)[Q]).toBe('The tide went out. Nobody spoke. The gulls had gone.\n')
  })

  it('keeps it through two renames, and beside what was written under the new name', async () => {
    const server = book()
    await fsOf(server).write(P, BASE)
    const a = copy(server)
    const b = copy(server)
    await fsOf(a).write(P, MINE)
    await fsOf(b).rename(P, Q)
    await fsOf(b).rename(Q, R)
    await fsOf(b).write(R, 'At dawn. The tide went out.\n')
    sync(a, b, server)
    for (const d of [a, b, server])
      expect(texts(d)).toEqual({ [R]: 'At dawn. The tide went out. Nobody spoke.\n' })
  })

  it('keeps every scene of a chapter that was renumbered', async () => {
    const server = book()
    const fs = fsOf(server)
    await fs.write(`${ONE}/.folder.json`, '{"id":"one"}')
    await fs.write(`${ONE}/01 Harbour.md`, 'The gulls had gone inland.\n')
    await fs.write(`${ONE}/02 Arrival.md`, BASE)
    await fs.write(`${ONE}/03 Storm.md`, 'Rain.\n')
    const a = copy(server)
    const b = copy(server)
    await fsOf(a).write(`${ONE}/02 Arrival.md`, MINE)
    await fsOf(a).write(`${ONE}/03 Storm.md`, 'Rain, all night.\n')
    // A chapter added above: "01 One" is "02 One", with all it holds.
    await fsOf(b).rename(ONE, 'Manuscript/02 One')
    sync(a, b, server)
    for (const d of [a, b, server]) {
      expect(texts(d)).toEqual({
        'Manuscript/02 One/.folder.json': '{"id":"one"}',
        'Manuscript/02 One/01 Harbour.md': 'The gulls had gone inland.\n',
        'Manuscript/02 One/02 Arrival.md': MINE,
        'Manuscript/02 One/03 Storm.md': 'Rain, all night.\n',
      })
      expect(await fsOf(d).exists(ONE)).toBe(false)
      expect((await fsOf(d).list('Manuscript')).map((e) => e.name)).toEqual(['02 One'])
    }
  })

  it('keeps it in the trash, and back from it', async () => {
    const server = book()
    await fsOf(server).write(P, BASE)
    const a = copy(server)
    const b = copy(server)
    await fsOf(a).write(P, MINE)
    await fsOf(b).rename(P, '.trash/20261123/02 Arrival.md')
    sync(a, b)
    expect(texts(a)).toEqual({ '.trash/20261123/02 Arrival.md': MINE })
    await fsOf(b).rename('.trash/20261123/02 Arrival.md', P)
    sync(a, b)
    for (const d of [a, b]) expect(texts(d)).toEqual({ [P]: MINE })
  })

  it('keeps who wrote each word', async () => {
    const server = book()
    const writer = copy(server)
    await fsOf(writer).write(P, BASE)
    const mover = copy(writer)
    await fsOf(mover).rename(P, Q)
    expect(new Set(textClients(textsOf(mover).get(Q)!).map((r) => r.client))).toEqual(
      new Set([writer.clientID]),
    )
  })
})

describe('texts in place: the book as the writer moves it', () => {
  /** Two devices on one book of three scenes, each with the book open. */
  async function two() {
    const server = book()
    const v = await Vault.create(fsOf(server), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const ids: string[] = []
    for (const [title, body] of [
      ['Harbour', 'The gulls had gone inland.\n'],
      ['Arrival', BASE],
      ['Storm', 'Rain.\n'],
    ] as const)
      ids.push((await v.createScene(ch.id, title, undefined, body)).id)
    const a = copy(server)
    const b = copy(server)
    return { a, b, ids, va: await Vault.open(fsOf(a)), vb: await Vault.open(fsOf(b)) }
  }
  const scenes = async (doc: Y.Doc) => {
    const v = await Vault.open(fsOf(doc))
    const out: Record<string, string> = {}
    for (const n of v.scenes()) out[n.title] = (await v.readScene(n.id)).body
    return out
  }

  it('keeps a scene written on one device while another reorders the chapter', async () => {
    const { a, b, ids, va, vb } = await two()
    await va.saveSceneMerged(ids[1]!, MINE)
    // Storm dragged to the top: every scene of the chapter takes a new number.
    await vb.move(ids[2]!, vb.parentOf(ids[2]!)!.id, 0)
    sync(a, b)
    const want = { Storm: 'Rain.\n', Harbour: 'The gulls had gone inland.\n', Arrival: MINE }
    expect(await scenes(a)).toEqual(want)
    expect(await scenes(b)).toEqual(want)
    const v = await Vault.open(fsOf(a))
    expect(v.scenes().map((n) => n.path.split('/').pop())).toEqual([
      '01 Storm.md',
      '02 Harbour.md',
      '03 Arrival.md',
    ])
  })

  it('keeps it when the chapter itself is renumbered, renamed, trashed and restored', async () => {
    const { a, b, ids, va, vb } = await two()
    await va.saveSceneMerged(ids[1]!, MINE)
    const front = await vb.createFolder(vb.manuscript.id, 'Prologue')
    await vb.move(front.id, vb.manuscript.id, 0)
    await vb.rename(vb.parentOf(ids[1]!)!.id, 'The harbour')
    expect(vb.parentOf(ids[1]!)!.path).toBe('Manuscript/02 The harbour')
    sync(a, b)
    expect((await scenes(a)).Arrival).toBe(MINE)
    const was = vb.node(ids[1]!)!.path
    const trashed = await vb.trash(ids[1]!)
    sync(a, b)
    const after = await Vault.open(fsOf(a))
    expect(after.scenes().map((n) => n.title)).toEqual(['Harbour', 'Storm'])
    expect(everything(a)).toContain('Nobody spoke')
    // Brought back on the other device than the one that trashed it.
    await after.untrash(trashed, was)
    sync(a, b)
    expect((await scenes(b)).Arrival).toBe(MINE)
  })
})

// ---------------------------------------------------------------- two devices, one name

describe('texts in place: when two devices do not agree', () => {
  it('gives a file renamed on two devices one name, the same on both, and one text', async () => {
    const server = book()
    await fsOf(server).write(P, BASE)
    const a = copy(server)
    const b = copy(server)
    await fsOf(a).rename(P, Q)
    await fsOf(a).write(Q, MINE)
    await fsOf(b).rename(P, R)
    sync(a, b)
    expect(texts(a)).toEqual(texts(b))
    expect(Object.values(texts(a))).toEqual([MINE])
    expect([Q, R]).toContain(Object.keys(texts(a))[0])
  })

  it('keeps both scenes when two devices each made one of the same name', async () => {
    const server = book()
    const a = copy(server)
    const b = copy(server)
    await fsOf(a).write(`${ONE}/03 3.md`, 'Mara waited.\n')
    await fsOf(b).write(`${ONE}/03 3.md`, 'Tom ran.\n')
    sync(a, b)
    expect(texts(a)).toEqual(texts(b))
    expect(Object.keys(texts(a)).sort()).toEqual([`${ONE}/03 3 (2).md`, `${ONE}/03 3.md`])
    expect(Object.values(texts(a)).sort()).toEqual(['Mara waited.\n', 'Tom ran.\n'])
    // Each is a file like any other: read, written, renamed.
    await fsOf(a).rename(`${ONE}/03 3 (2).md`, `${ONE}/04 4.md`)
    sync(a, b)
    expect(Object.keys(texts(b)).sort()).toEqual([`${ONE}/03 3.md`, `${ONE}/04 4.md`])
    expect(Object.values(texts(b)).sort()).toEqual(['Mara waited.\n', 'Tom ran.\n'])
  })

  it('keeps the name with the text that had it when another is renamed onto it elsewhere', async () => {
    const server = book()
    await fsOf(server).write(P, BASE)
    await fsOf(server).write(Q, 'Rain.\n')
    const a = copy(server)
    const b = copy(server)
    // A writes in the scene at Q; B, apart, renames the other scene onto that name.
    await fsOf(a).write(Q, 'Rain, all night.\n')
    const m = projectMaps(b)
    const moving = textsOf(b).keyAt(P)!
    b.transact(() => m.places.set(moving, Q))
    sync(a, b)
    expect(texts(a)).toEqual(texts(b))
    expect(Object.values(texts(a)).sort()).toEqual(['Rain, all night.\n', BASE].sort())
    expect(Object.keys(texts(a)).sort()).toEqual([`${ONE}/03 Arrival (2).md`, Q].sort())
  })

  it('lets a removal win over a rename made elsewhere, and leaves no ghost', async () => {
    const server = book()
    await fsOf(server).write(P, BASE)
    const a = copy(server)
    const b = copy(server)
    await fsOf(a).remove(P)
    await fsOf(b).rename(P, Q)
    sync(a, b)
    expect(texts(a)).toEqual({})
    expect(texts(b)).toEqual({})
    expect(await fsOf(b).exists(ONE)).toBe(true)
    expect(await fsOf(b).list(ONE)).toEqual([])
  })

  it('reads a text from before keys at its path, and moves it in place too', async () => {
    // Books already in Shiro Cloud hold texts made before texts had keys of their own: each is
    // under the path it was first written at, with no place.
    const server = book()
    const old = projectMaps(server)
    server.transact(() => {
      old.files.set(P, new Y.Text(BASE))
      old.files.set(`${ONE}/01 Harbour.md`, new Y.Text('Gulls.\n'))
    })
    expect(texts(server)).toEqual({ [P]: BASE, [`${ONE}/01 Harbour.md`]: 'Gulls.\n' })
    const a = copy(server)
    const b = copy(server)
    await fsOf(a).write(P, MINE)
    await fsOf(b).rename(P, Q)
    await fsOf(b).write(`${ONE}/04 New.md`, 'New.\n')
    sync(a, b, server)
    const want = { [Q]: MINE, [`${ONE}/01 Harbour.md`]: 'Gulls.\n', [`${ONE}/04 New.md`]: 'New.\n' }
    for (const d of [a, b, server]) expect(texts(d)).toEqual(want)
    // The old text kept its key; the new one has a key of its own, and both have their place.
    const m = projectMaps(a)
    expect(m.places.get(P)).toBe(Q)
    expect(m.places.has(`${ONE}/01 Harbour.md`)).toBe(false)
    expect([...m.files.keys()].filter((k) => k.startsWith('\u0000'))).toHaveLength(1)
    // Back under its first name: its key says where it is again.
    await fsOf(a).rename(Q, P)
    expect(texts(a)[P]).toBe(MINE)
  })
})

// ---------------------------------------------------------------- the file system

describe('texts in place: the files as the rest of Shiro reads them', () => {
  it('lists, reads, writes, moves and removes', async () => {
    const doc = book()
    const fs = fsOf(doc)
    await fs.write('Notes/a.md', 'A\n')
    await fs.write('Notes/Sub/b.md', 'B\n')
    expect(await fs.exists('Notes/a.md')).toBe(true)
    expect(fs.isText('Notes/a.md')).toBe(true)
    expect((await fs.list('Notes')).map((e) => `${e.kind}:${e.name}:${e.size ?? ''}`)).toEqual([
      'file:a.md:2',
      'dir:Sub:',
    ])
    expect(docPaths(doc).sort()).toEqual(['Notes/Sub/b.md', 'Notes/a.md'])
    await fs.write('Notes/a.md', 'A, again\n')
    expect(await fs.read('Notes/a.md')).toBe('A, again\n')
    expect(projectMaps(doc).files.size).toBe(2)
    await fs.rename('Notes', 'World')
    expect(texts(doc)).toEqual({ 'World/a.md': 'A, again\n', 'World/Sub/b.md': 'B\n' })
    expect(await fs.exists('Notes')).toBe(false)
    expect((await fs.list('World')).find((e) => e.name === 'a.md')?.mtime).toBeTypeOf('number')
    await fs.remove('World/Sub')
    expect(texts(doc)).toEqual({ 'World/a.md': 'A, again\n' })
    await fs.remove('World/a.md')
    const m = projectMaps(doc)
    expect([m.files.size, m.places.size]).toEqual([0, 0])
    await expect(fs.read('World/a.md')).rejects.toThrow('No such file')
  })

  it('replaces the file at the new name, as a disk does', async () => {
    const doc = book()
    const fs = fsOf(doc)
    await fs.write('Notes/a.md', 'A\n')
    await fs.write('Notes/b.md', 'B\n')
    await fs.rename('Notes/a.md', 'Notes/b.md')
    expect(texts(doc)).toEqual({ 'Notes/b.md': 'A\n' })
    expect(projectMaps(doc).files.size).toBe(1)
  })

  it('lets a file, a whiteboard or a keyed file take a text’s path', async () => {
    const doc = book()
    const fs = fsOf(doc)
    await fs.write('World/map.md', 'A map.\n')
    await fs.writeBytes('World/map.md', new Uint8Array([1, 2, 3]))
    expect(fs.isText('World/map.md')).toBe(false)
    expect(projectMaps(doc).files.size).toBe(0)
    expect([...(await fs.readBytes('World/map.md'))]).toEqual([1, 2, 3])
    await fs.write('World/map.md', 'Words again.\n')
    expect(await fs.read('World/map.md')).toBe('Words again.\n')
    expect(projectMaps(doc).blobs.size).toBe(0)
  })

  it('tells whoever watches a file, or the book, where a moved file was and is', async () => {
    const server = book()
    await fsOf(server).write(P, BASE)
    const a = copy(server)
    const b = copy(server)
    const fs = fsOf(a)
    const heard: { paths: string[]; typed: string[] }[] = []
    const stop = fs.watchAll((c) => heard.push({ paths: [...c.paths].sort(), typed: c.typed }))
    let left = 0
    let came = 0
    const stopP = fs.watchFile(P, () => left++)
    const stopQ = fs.watchFile(Q, () => came++)
    await fsOf(b).rename(P, Q)
    sync(a, b)
    expect(heard).toEqual([{ paths: [P, Q].sort(), typed: [] }])
    expect([left, came]).toEqual([1, 1])
    // Typing in it afterwards is typing in the file at its new path.
    const t = fsOf(b).liveText(Q)!.text
    t.insert(0, 'Dawn. ')
    sync(a, b)
    expect(heard[1]).toEqual({ paths: [Q], typed: [Q] })
    expect([left, came]).toEqual([1, 2])
    // This device's own changes are not told to it.
    await fs.rename(Q, R)
    await fs.write(R, 'Mine.\n')
    expect(heard).toHaveLength(2)
    stop()
    stopP()
    stopQ()
  })

  it('goes down to plain files and back up with every text', async () => {
    const doc = book()
    const fs = fsOf(doc)
    await fs.write(P, BASE)
    await fs.write('Notes/idea.md', 'A storm.\n')
    await fs.rename(P, Q)
    const disk = new MemoryFs()
    expect((await docToVault(fs, disk)).files).toBe(2)
    expect(await disk.read(Q)).toBe(BASE)
    const again = book()
    await vaultToDoc(disk, fsOf(again))
    expect(texts(again)).toEqual({ [Q]: BASE, 'Notes/idea.md': 'A storm.\n' })
  })

  it('is no file without a place: a text under a key of its own that nothing places', () => {
    const doc = book()
    doc.transact(() => projectMaps(doc).files.set('\u0000orphan', new Y.Text('Lost.')))
    expect(texts(doc)).toEqual({})
    expect(textsOf(doc).pathOf('\u0000orphan')).toBeUndefined()
  })

  it('gives a new file a key of its own, and a place that says where it is', async () => {
    const doc = book()
    await fsOf(doc).write(P, BASE)
    const m = projectMaps(doc)
    const key = textsOf(doc).keyAt(P)!
    expect(key.startsWith('\u0000')).toBe(true)
    expect([...m.files.keys()]).toEqual([key])
    expect(m.places.get(key)).toBe(P)
    expect(textsOf(doc).get(P)?.toString()).toBe(BASE)
  })
})

// ---------------------------------------------------------------- the index, against itself

describe('texts in place: every device reads the same files', () => {
  /** A small, repeatable random source. */
  function random(seed: number) {
    let s = seed >>> 0
    return () => {
      s = (s + 0x6d2b79f5) >>> 0
      let t = s
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  const NAMES = ['01 A.md', '02 B.md', '03 C.md', '04 D.md']
  const DIRS = ['Manuscript/01 One', 'Manuscript/02 Two', 'Notes']

  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
  it.each([
    ...SEEDS.map((seed) => [seed, 'every text with a key of its own', false] as const),
    // A book already in Shiro Cloud: its first text is under its path, with no place.
    ...SEEDS.map((seed) => [seed, 'the first text from before keys', true] as const),
  ])('after any run of changes made apart (seed %i, %s)', async (seed, _name, old) => {
    const rand = random(seed)
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!
    const server = book()
    const start = `${DIRS[0]}/${NAMES[0]}`
    if (old) server.transact(() => projectMaps(server).files.set(start, new Y.Text('Start.\n')))
    else await fsOf(server).write(start, 'Start.\n')
    const docs = [copy(server), copy(server), copy(server)]
    let n = 0
    for (let step = 0; step < 120; step++) {
      const doc = pick(docs)
      const fs = fsOf(doc)
      const here = [...textsOf(doc).paths()]
      const roll = rand()
      if (roll < 0.3 || !here.length)
        await fs.write(`${pick(DIRS)}/${pick(NAMES)}`, `Text ${n++}.\n`)
      else if (roll < 0.5) {
        const p = pick(here)
        await fs.write(p, `${await fs.read(p)}More ${n++}.\n`)
      } else if (roll < 0.75) await fs.rename(pick(here), `${pick(DIRS)}/${pick(NAMES)}`)
      else if (roll < 0.85) {
        const from = pick(DIRS)
        const to = `${from} moved ${n++}`
        if (await fs.exists(from)) await fs.rename(from, to)
      } else if (roll < 0.92) await fs.remove(pick(here))
      else sync(pick(docs), pick(docs))
      // The index kept as the document changes is the one read from the document afresh.
      expect(texts(doc)).toEqual(texts(copy(doc)))
    }
    sync(...docs, server)
    const first = texts(docs[0]!)
    for (const d of [...docs, server]) expect(texts(d)).toEqual(first)
    // Every text the document holds under a place is a file: none is hidden behind another.
    const m = projectMaps(server)
    const placed = [...m.files.keys()].filter((k) => !k.startsWith('\u0000') || m.places.has(k))
    expect(Object.keys(first)).toHaveLength(placed.length)
  })
})

// ---------------------------------------------------------------- what a rename costs

describe('texts in place: what reordering a book sends', () => {
  it('sends names, not the book', async () => {
    const cost = async () => {
      const doc = book()
      const fs = fsOf(doc)
      const body = 'The tide went out, and nobody on the quay said a word about it. '.repeat(150)
      for (let i = 1; i <= 60; i++)
        await fs.write(`${ONE}/${String(i).padStart(2, '0')} Scene ${i}.md`, body)
      const before = Y.encodeStateVector(doc)
      // A scene dragged to the top: every file of the chapter moves twice (through a
      // temporary name), as `Vault.relocateAll` does it.
      for (let i = 1; i <= 60; i++) {
        const from = `${ONE}/${String(i).padStart(2, '0')} Scene ${i}.md`
        await fs.rename(from, `${ONE}/.moving ${i}`)
      }
      for (let i = 1; i <= 60; i++)
        await fs.rename(
          `${ONE}/.moving ${i}`,
          `${ONE}/${String(i + 1).padStart(2, '0')} Scene ${i}.md`,
        )
      return Y.encodeStateAsUpdate(doc, before).byteLength
    }
    // 60 scenes of about 10,000 characters: a rename that copied each text sent them all again.
    expect(await cost()).toBeLessThan(20_000)
  })
})

// ---------------------------------------------------------------- a save before the binder is read again

describe('a save after another device moved the scene, before this one read its binder again', () => {
  async function two() {
    const server = book()
    const v = await Vault.create(fsOf(server), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const first = await v.createScene(ch.id, 'Harbour', undefined, 'The gulls had gone inland.\n')
    const sc = await v.createScene(ch.id, 'Arrival', undefined, BASE)
    const a = copy(server)
    const b = copy(server)
    return {
      a,
      b,
      id: sc.id,
      first: first.id,
      va: await Vault.open(fsOf(a)),
      vb: await Vault.open(fsOf(b)),
    }
  }
  const files = async (doc: Y.Doc) => {
    const v = await Vault.open(fsOf(doc))
    return v.scenes().map((n) => `${n.path.split('/').pop()}: ${v.node(n.id)!.words}`)
  }

  it('writes the scene where it is now, once', async () => {
    const { a, b, id, first, va, vb } = await two()
    // B drags Harbour below Arrival: both files take a new number. A has not read that yet.
    await vb.move(first, vb.parentOf(first)!.id, 1)
    sync(a, b)
    expect(va.node(id)!.path).toMatch(/02 Arrival\.md$/)
    const r = await va.saveSceneMerged(id, MINE, {}, { base: BASE, typing: true })
    expect(r.node.path).toMatch(/01 Arrival\.md$/)
    expect(await files(a)).toEqual(['01 Arrival.md: 6', '02 Harbour.md: 5'])
    expect((await va.readScene(id)).body).toBe(MINE)
    sync(a, b)
    expect(await files(b)).toEqual(['01 Arrival.md: 6', '02 Harbour.md: 5'])
  })

  it('reads the scene where it is now, before any save found it again', async () => {
    const { a, b, id, first, va, vb } = await two()
    await vb.move(first, vb.parentOf(first)!.id, 1)
    sync(a, b)
    // A opens the scene in the second before its binder is read again.
    const doc = await va.readScene(id)
    expect(doc.body).toBe(BASE)
    expect(doc.path).toMatch(/01 Arrival\.md$/)
    expect(va.node(id)!.path).toMatch(/01 Arrival\.md$/)
    // Its details saved then (a save that reads the scene in its turn) go to that file too.
    await va.updateMeta(id, { status: 'draft' })
    expect((await files(a)).map((f) => f.split(':')[0])).toEqual(['01 Arrival.md', '02 Harbour.md'])
  })

  it('says so when the scene read is gone for good', async () => {
    const { a, b, id, va, vb } = await two()
    await vb.trash(id)
    sync(a, b)
    await expect(va.readScene(id)).rejects.toThrow()
  })

  it('keeps what both wrote when the other device also changed the text', async () => {
    const { a, b, id, first, va, vb } = await two()
    await vb.saveSceneMerged(id, 'At dawn. The tide went out.\n')
    await vb.move(first, vb.parentOf(first)!.id, 1)
    sync(a, b)
    const r = await va.saveSceneMerged(id, MINE, {}, { base: BASE, typing: true })
    expect(r.body).toBe('At dawn. The tide went out. Nobody spoke.\n')
    expect((await files(a)).map((f) => f.split(':')[0])).toEqual(['01 Arrival.md', '02 Harbour.md'])
  })

  it('writes a scene trashed elsewhere again where it was, with the writer’s text', async () => {
    const { a, b, id, va, vb } = await two()
    await vb.trash(id)
    sync(a, b)
    const r = await va.saveSceneMerged(id, MINE, {}, { base: BASE, typing: true })
    expect(r.body).toBe(MINE)
    expect(va.scenes().map((n) => n.title)).toEqual(['Harbour', 'Arrival'])
    expect(va.words).toBe(11)
    expect(await files(a)).toEqual(['01 Harbour.md: 5', '02 Arrival.md: 6'])
  })
})

describe('texts in place: live editing after another device moved the scene', () => {
  it('leaves the text the editor is bound to as the file, and writes no second scene', async () => {
    const server = book()
    const v = await Vault.create(fsOf(server), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const first = await v.createScene(ch.id, 'Harbour', undefined, 'The gulls had gone inland.\n')
    const sc = await v.createScene(ch.id, 'Arrival', undefined, BASE)
    const a = copy(server)
    const b = copy(server)
    const va = await Vault.open(fsOf(a))
    const vb = await Vault.open(fsOf(b))
    // A's editor is bound to the scene's text, and types into it.
    const live = fsOf(a).liveText(va.node(sc.id)!.path)!.text
    live.insert(live.length - 1, ' Nobody spoke.')
    await vb.move(first.id, vb.parentOf(first.id)!.id, 1)
    sync(a, b)
    // The autosave comes before A's binder is read again; a letter was typed since it was asked.
    live.insert(live.length - 1, ' The gulls had gone.')
    const r = await va.saveSceneMerged(sc.id, MINE, {}, { typing: true, base: BASE, live })
    expect(r.body).toBe('The tide went out. Nobody spoke. The gulls had gone.\n')
    expect(fsOf(a).liveText(va.node(sc.id)!.path)!.text).toBe(live)
    sync(a, b)
    const after = await Vault.open(fsOf(b))
    expect(after.scenes().map((n) => n.title)).toEqual(['Arrival', 'Harbour'])
    expect((await after.readScene(sc.id)).body).toBe(
      'The tide went out. Nobody spoke. The gulls had gone.\n',
    )
  })
})
