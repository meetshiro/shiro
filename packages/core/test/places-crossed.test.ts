import { describe, expect, it } from 'vitest'
import {
  FOLDER_ID_FILE,
  MemoryBlobStore,
  projectMaps,
  sweepPlaces,
  textsOf,
  updateAllowed,
  Y,
  YDocFs,
  type ProjectAccess,
} from '../src'

// Texts in place (docs/sync/formats.md), where a rename and a removal of one text cross: the
// removal wins and the place the rename wrote stays in the document, for a text that is gone.
// No device takes it out; Shiro Cloud does, when it loads the book (`sweepPlaces`), and only for
// a text it saw removed. Each case runs for a text with a key of its own and for one from before
// keys, under the path it was first written at, as books already in Shiro Cloud hold them.

const store = new MemoryBlobStore()
const fsOf = (doc: Y.Doc) => new YDocFs(doc, store)

/** A document whose device has this id: Yjs orders two writes of one key by it. */
function device(id: number) {
  const doc = new Y.Doc()
  doc.clientID = id
  return doc
}
/** Another device's copy of the book as it is now. */
function copy(doc: Y.Doc, id: number) {
  const d = device(id)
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
const places = (doc: Y.Doc) => Object.fromEntries(projectMaps(doc).places.entries())

const ONE = 'Manuscript/01 One'
const P = `${ONE}/02.md`
const Q = `${ONE}/03.md`
const OLD = 'The tide went out.\n'
const NEW = 'Rain, all night.\n'

/** How the text at P is held: under a key of its own, or under its path (from before keys). */
type Born = 'key' | 'path'

/** A book with one text at P, renamed to Q on one device while another removes it. */
async function crossed(born: Born) {
  const server = device(100)
  if (born === 'key') await fsOf(server).write(P, OLD)
  else server.transact(() => projectMaps(server).files.set(P, new Y.Text(OLD)))
  const a = copy(server, 20)
  const b = copy(server, 30)
  await fsOf(a).rename(P, Q)
  await fsOf(b).remove(P)
  sync(a, b, server)
  return { server, a, b }
}

describe('a rename and a removal of one text that cross', () => {
  it.each(['key', 'path'] as const)(
    'leave a place for no text, ignored by every reader (text under its %s)',
    async (born) => {
      const { a, b } = await crossed(born)
      for (const doc of [a, b]) {
        expect(texts(doc)).toEqual({})
        expect(projectMaps(doc).files.size).toBe(0)
        // The place is still there, and no device ever takes it out.
        expect(Object.values(places(doc))).toEqual([Q])
        expect(await fsOf(doc).list(ONE)).toEqual([])
        expect(await fsOf(doc).exists(Q)).toBe(false)
      }
      expect(Object.keys(places(a))[0] === P).toBe(born === 'path')
    },
  )

  it.each(['key', 'path'] as const)(
    'cost a device that has the place nothing: its new files are where it makes them (text under its %s)',
    async (born) => {
      const { a, b } = await crossed(born)
      await fsOf(a).write(P, NEW)
      await fsOf(b).write(Q, 'Gulls.\n')
      sync(a, b)
      const want = { [P]: NEW, [Q]: 'Gulls.\n' }
      expect(texts(a)).toEqual(want)
      expect(texts(b)).toEqual(want)
    },
  )
})

describe('taking the place left behind out of the document', () => {
  it('is refused to a writer held to a role, even in their own chapter', async () => {
    const { server } = await crossed('path')
    await fsOf(server).write(`${ONE}/${FOLDER_ID_FILE}`, '{"id":"one"}')
    expect(places(server)[P]).toBe(Q)
    expect(textsOf(server).has(Q)).toBe(false)
    const device = copy(server, 70)
    const before = Y.encodeStateVector(device)
    projectMaps(device).places.delete(P)
    const update = Y.encodeStateAsUpdate(device, before)
    const ofOne: ProjectAccess = { role: 'viewer', chapters: { one: 'coauthor' } }
    // Shiro Cloud makes a connection read only at the first update it refuses: a device that
    // took such places out by itself would lock a co-author of one chapter out of their book.
    expect(updateAllowed(server, update, ofOne)).toBe(false)
    expect(updateAllowed(server, update, { role: 'viewer' })).toBe(false)
    // The same writer may make a file in that chapter: it is the place for no text that is refused.
    const own = copy(server, 71)
    const from = Y.encodeStateVector(own)
    await fsOf(own).write(`${ONE}/04.md`, NEW)
    expect(updateAllowed(server, Y.encodeStateAsUpdate(own, from), ofOne)).toBe(true)
  })
})

describe('Shiro Cloud, loading a book, takes out the places of texts it saw removed', () => {
  it.each(['key', 'path'] as const)(
    'for a rename and a removal that crossed, on every device (text under its %s)',
    async (born) => {
      const { server, a, b } = await crossed(born)
      expect(Object.values(places(server))).toEqual([Q])
      expect(sweepPlaces(server)).toBe(1)
      sync(server, a, b)
      for (const doc of [server, a, b]) {
        expect(places(doc)).toEqual({})
        expect(texts(doc)).toEqual({})
      }
      // Nothing left to take out: nothing is written.
      const before = Y.encodeStateVector(server)
      expect(sweepPlaces(server)).toBe(0)
      expect(Y.encodeStateVector(server)).toEqual(before)
    },
  )

  it('still knows the text was removed after the book was stored and loaded again', async () => {
    // What is stored keeps no trace of a removed text but that its key was removed.
    const { server } = await crossed('key')
    const loaded = device(101)
    Y.applyUpdate(loaded, Y.encodeStateAsUpdate(server))
    const again = device(102)
    Y.applyUpdate(again, Y.encodeStateAsUpdate(loaded))
    expect(Object.values(places(again))).toEqual([Q])
    expect(sweepPlaces(again)).toBe(1)
    expect(places(again)).toEqual({})
  })

  it('leaves every place that has its text, and a book with nothing crossed, untouched', async () => {
    const server = device(100)
    await fsOf(server).write(P, OLD)
    await fsOf(server).write(Q, NEW)
    await fsOf(server).rename(Q, `${ONE}/04.md`)
    await fsOf(server).remove(P)
    const before = Y.encodeStateVector(server)
    expect(sweepPlaces(server)).toBe(0)
    expect(Y.encodeStateVector(server)).toEqual(before)
    expect(texts(server)).toEqual({ [`${ONE}/04.md`]: NEW })
  })

  it('leaves a place that came before its text: a text it has not seen is not a removed one', async () => {
    // A text from before keys, which Shiro Cloud does not hold (a copy of the book restored
    // from before the text was made), and which another device then renamed. That device's rename is a change of its
    // own and comes back alone; the text comes back from the device that made it.
    const maker = device(20)
    maker.transact(() => projectMaps(maker).files.set(P, new Y.Text(OLD)))
    const server = device(100)
    const other = copy(maker, 30)
    Y.applyUpdate(other, Y.encodeStateAsUpdate(server))
    const from = Y.encodeStateVector(other)
    await fsOf(other).rename(P, Q)
    Y.applyUpdate(server, Y.encodeStateAsUpdate(other, from))
    expect(places(server)).toEqual({ [P]: Q })
    expect(texts(server)).toEqual({})
    expect(sweepPlaces(server)).toBe(0)
    expect(places(server)).toEqual({ [P]: Q })
    // The text arrives, in an update of its own, and is where it was renamed to.
    Y.applyUpdate(server, Y.encodeStateAsUpdate(maker))
    expect(texts(server)).toEqual({ [Q]: OLD })
    expect(sweepPlaces(server)).toBe(0)
  })

  it('never sees the place of a text with a key of its own before that text', async () => {
    // A text with a key of its own gets its first place from the device that made it, after
    // the text. A rename elsewhere follows that place, so Yjs holds it back until the text is here.
    const maker = device(20)
    await fsOf(maker).write(P, OLD)
    const other = copy(maker, 30)
    const key = Object.keys(places(other))[0]!
    const from = Y.encodeStateVector(other)
    // The rename's one change, alone: the new place.
    projectMaps(other).places.set(key, Q)
    const server = device(100)
    Y.applyUpdate(server, Y.encodeStateAsUpdate(other, from))
    expect(places(server)).toEqual({})
    expect(sweepPlaces(server)).toBe(0)
    Y.applyUpdate(server, Y.encodeStateAsUpdate(maker))
    expect(texts(server)).toEqual({ [Q]: OLD })
    expect(sweepPlaces(server)).toBe(0)
    expect(texts(server)).toEqual({ [Q]: OLD })
  })

  it('agrees with a device that renames the removed text again meanwhile, and takes that place next time', async () => {
    const { server, a } = await crossed('key')
    // A device that had the rename and not the removal renames once more, while Shiro Cloud
    // takes the place out.
    const behindRename = copy(a, 40)
    const key = Object.keys(places(behindRename))[0]!
    projectMaps(behindRename).places.set(key, `${ONE}/09.md`)
    expect(sweepPlaces(server)).toBe(1)
    sync(server, a, behindRename)
    for (const doc of [server, a, behindRename]) {
      expect(places(doc)).toEqual({ [key]: `${ONE}/09.md` })
      expect(texts(doc)).toEqual({})
    }
    expect(sweepPlaces(server)).toBe(1)
    sync(server, a, behindRename)
    for (const doc of [server, a, behindRename]) expect(places(doc)).toEqual({})
  })
})

describe('a file made at a path another device made and removed', () => {
  // Two devices that make a file of one name each make a text under a key of its own, so the
  // removal of one never takes the other with it.
  it('is kept, whichever device sorts first', async () => {
    for (const [first, second] of [
      [100, 50],
      [50, 100],
    ]) {
      const server = device(first!)
      const late = copy(server, second!)
      await fsOf(server).write(P, OLD)
      await fsOf(server).remove(P)
      await fsOf(late).write(P, NEW)
      sync(server, late)
      expect(texts(server)).toEqual({ [P]: NEW })
      expect(texts(late)).toEqual({ [P]: NEW })
    }
  })
})
