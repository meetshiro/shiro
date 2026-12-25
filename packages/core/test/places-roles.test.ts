import { describe, expect, it } from 'vitest'
import {
  COMMENTS_FILE,
  docFolders,
  FOLDER_ID_FILE,
  MemoryBlobStore,
  projectMaps,
  textsOf,
  touchedBy,
  updateAllowed,
  Vault,
  Y,
  YDocFs,
  type ProjectAccess,
} from '../src'

// The server's check on each update from a writer who may not change the whole book
// (roles.ts), once texts stay in place (docs/sync/formats.md): a text is decided by where it is,
// before and after the update, never by its key.

const ONE = 'Manuscript/01 One'
const TWO = 'Manuscript/02 Two'
const STORM = `${TWO}/01 Storm.md`

/**
 * A copy of a book with every text under its path and no place: how a book from before texts had
 * keys of their own holds them (books already in Shiro Cloud). A fresh document, so it holds no
 * trace of the keys the texts were made under.
 */
function beforeKeys(built: Y.Doc): Y.Doc {
  const doc = new Y.Doc()
  const from = projectMaps(built)
  const to = projectMaps(doc)
  expect(from.blobs.size + from.canvases.size + from.keyed.size).toBe(0)
  doc.transact(() => {
    for (const [k, v] of from.dirs.entries()) to.dirs.set(k, v)
    for (const [k, v] of from.mtimes.entries()) to.mtimes.set(k, v)
    for (const [path, t] of textsOf(built).entries()) to.files.set(path, new Y.Text(t.toString()))
  })
  return doc
}

/** A book of two chapters; `made` says how its texts are held: by keys of their own, or by path. */
async function project(made: 'keys' | 'paths') {
  const built = new Y.Doc()
  const fs = new YDocFs(built, new MemoryBlobStore())
  await Vault.create(fs, {
    title: 'The lighthouse',
    type: 'novel',
    language: 'en',
    starter: { chapter: 'One', scene: 'Arrival' },
  })
  await fs.write(STORM, '---\nid: s2\n---\nRain.\n')
  await fs.write(`${ONE}/${FOLDER_ID_FILE}`, '{"id":"one"}')
  await fs.write(`${TWO}/${FOLDER_ID_FILE}`, '{"id":"two"}')
  if (made === 'keys') return { doc: built, fs }
  const doc = beforeKeys(built)
  expect(projectMaps(doc).places.size).toBe(0)
  return { doc, fs: new YDocFs(doc, new MemoryBlobStore()) }
}

/** What one writer's device sends after a change: the update since the server's state. */
async function change(server: Y.Doc, edit: (fs: YDocFs, doc: Y.Doc) => Promise<void> | void) {
  const device = new Y.Doc()
  Y.applyUpdate(device, Y.encodeStateAsUpdate(server))
  const before = Y.encodeStateVector(device)
  await edit(new YDocFs(device, new MemoryBlobStore()), device)
  return Y.encodeStateAsUpdate(device, before)
}

const ofOne: ProjectAccess = { role: 'viewer', chapters: { one: 'coauthor' } }
const ofTwo: ProjectAccess = { role: 'viewer', chapters: { two: 'coauthor' } }

describe.each(['keys', 'paths'] as const)('roles and texts in place (texts held by %s)', (made) => {
  it('decides a text by the chapter it is in now, not the one it was made in', async () => {
    const { doc, fs } = await project(made)
    expect(docFolders(doc)).toEqual(
      new Map([
        [ONE, 'one'],
        [TWO, 'two'],
      ]),
    )
    // The owner moves Storm into chapter One: its text stays, its key with it.
    const moved = `${ONE}/02 Storm.md`
    const key = textsOf(doc).keyAt(STORM)
    await fs.rename(STORM, moved)
    expect(textsOf(doc).keyAt(moved)).toBe(key)
    const typing = await change(doc, (f) => f.write(moved, '---\nid: s2\n---\nRain, all night.\n'))
    expect(touchedBy(doc, typing)?.every((t) => t.root !== 'files' || t.inside)).toBe(true)
    expect(updateAllowed(doc, typing, ofTwo)).toBe(false)
    expect(updateAllowed(doc, typing, ofOne)).toBe(true)
    expect(updateAllowed(doc, typing, { role: 'commenter' })).toBe(false)
  })

  it('lets a chapter co-author make, rename and remove scenes in that chapter only', async () => {
    const { doc } = await project(made)
    const make = await change(doc, (f) => f.write(`${TWO}/02 Calm.md`, 'After the rain.'))
    expect(updateAllowed(doc, make, ofTwo)).toBe(true)
    expect(updateAllowed(doc, make, ofOne)).toBe(false)
    const rename = await change(doc, (f) => f.rename(STORM, `${TWO}/03 Storm.md`))
    expect(touchedBy(doc, rename)?.some((t) => t.root === 'places' && !t.inside)).toBe(true)
    expect(updateAllowed(doc, rename, ofTwo)).toBe(true)
    expect(updateAllowed(doc, rename, ofOne)).toBe(false)
    const remove = await change(doc, (f) => f.remove(STORM))
    expect(updateAllowed(doc, remove, ofTwo)).toBe(true)
    expect(updateAllowed(doc, remove, ofOne)).toBe(false)
    // Out of the chapter, into one they may only read; and the other way.
    const out = await change(doc, (f) => f.rename(STORM, `${ONE}/02 Storm.md`))
    expect(updateAllowed(doc, out, ofTwo)).toBe(false)
    expect(updateAllowed(doc, out, ofOne)).toBe(false)
    expect(
      updateAllowed(doc, out, { role: 'viewer', chapters: { one: 'coauthor', two: 'coauthor' } }),
    ).toBe(true)
    // The whole chapter, renumbered: theirs to move, with what it holds.
    const renumber = await change(doc, (f) => f.rename(TWO, 'Manuscript/03 Two'))
    expect(updateAllowed(doc, renumber, { role: 'coauthor', chapters: { one: 'viewer' } })).toBe(
      true,
    )
    expect(updateAllowed(doc, renumber, { role: 'coauthor', chapters: { two: 'viewer' } })).toBe(
      false,
    )
  })

  it('lets an editor suggest in a scene that was renamed, and nothing more', async () => {
    const { doc, fs } = await project(made)
    const moved = `${TWO}/02 Storm.md`
    await fs.rename(STORM, moved)
    const editor: ProjectAccess = { role: 'editor' }
    const suggest = await change(doc, (f) => f.write(moved, '---\nid: s2\n---\nRain{++ fell++}.\n'))
    expect(updateAllowed(doc, suggest, editor)).toBe(true)
    const edit = await change(doc, (f) => f.write(moved, '---\nid: s2\n---\nSnow.\n'))
    expect(updateAllowed(doc, edit, editor)).toBe(false)
    const rename = await change(doc, (f) => f.rename(moved, `${TWO}/03 Storm.md`))
    expect(updateAllowed(doc, rename, editor)).toBe(false)
  })

  it('never lets a file push aside a text its writer may not change', async () => {
    const { doc, fs } = await project(made)
    await fs.write(COMMENTS_FILE, '[{"id":"c1"}]')
    const commenter: ProjectAccess = { role: 'commenter' }
    // A commenter writes the comments file, and only that.
    const comment = await change(doc, (f) => f.write(COMMENTS_FILE, '[{"id":"c1"},{"id":"c2"}]'))
    expect(updateAllowed(doc, comment, commenter)).toBe(true)
    // A second text claiming its name, under a key that comes first or last: either the real
    // file is pushed to "comments (2).json", or the new one lands there.
    for (const key of ['\u0000000000000aaa', '\u0000zzzzzzzzzzzzz']) {
      const claim = await change(doc, (_f, d) => {
        const m = projectMaps(d)
        d.transact(() => {
          m.files.set(key, new Y.Text('[]'))
          m.places.set(key, COMMENTS_FILE)
        })
      })
      expect(updateAllowed(doc, claim, commenter)).toBe(false)
    }
    // The same for a scene of a chapter the writer only reads.
    const arrival = (await fs.list(ONE)).find((e) => e.name.endsWith('.md'))!.name
    const over = await change(doc, (_f, d) => {
      const m = projectMaps(d)
      d.transact(() => {
        m.files.set('\u0000000000000aaa', new Y.Text('Mine now.'))
        m.places.set('\u0000000000000aaa', `${ONE}/${arrival}`)
      })
    })
    expect(updateAllowed(doc, over, ofTwo)).toBe(false)
    // Moving their own scene onto that name pushes nothing either.
    const onto = await change(doc, (_f, d) => {
      const m = projectMaps(d)
      d.transact(() => m.places.set(textsOf(d).keyAt(STORM)!, `${ONE}/${arrival}`))
    })
    expect(updateAllowed(doc, onto, ofTwo)).toBe(false)
  })

  it('refuses what is no file: a place for no text, a text with no place, a map of its own', async () => {
    const { doc } = await project(made)
    const place = await change(doc, (_f, d) => {
      d.transact(() => projectMaps(d).places.set(`${TWO}/09 Later.md`, `${ONE}/09 Later.md`))
    })
    expect(updateAllowed(doc, place, ofTwo)).toBe(false)
    const hidden = await change(doc, (_f, d) => {
      d.transact(() => projectMaps(d).files.set('\u0000hidden', new Y.Text('Kept out of sight.')))
    })
    expect(updateAllowed(doc, hidden, ofTwo)).toBe(false)
    // A map of the document Shiro does not read, such as the format marker of old.
    const unknown = await change(doc, (_f, d) => {
      d.transact(() => d.getMap<number>('format').set('v', 1))
    })
    expect(updateAllowed(doc, unknown, ofTwo)).toBe(false)
    expect(updateAllowed(doc, unknown, { role: 'commenter' })).toBe(false)
    // Someone who writes the whole book is not checked, as before.
    expect(updateAllowed(doc, place, { role: 'coauthor' })).toBe(true)
  })

  it('lets a commenter start the comments file, and move nothing', async () => {
    const { doc, fs } = await project(made)
    const commenter: ProjectAccess = { role: 'commenter' }
    const first = await change(doc, (f) => f.write(COMMENTS_FILE, '[{"id":"c1"}]'))
    expect(updateAllowed(doc, first, commenter)).toBe(true)
    expect(updateAllowed(doc, first, { role: 'viewer' })).toBe(false)
    await fs.write(COMMENTS_FILE, '[]')
    const away = await change(doc, (f) => f.rename(COMMENTS_FILE, '.shiro/old-comments.json'))
    expect(updateAllowed(doc, away, commenter)).toBe(false)
    const scene = await change(doc, (f) => f.rename(STORM, `${TWO}/02 Storm.md`))
    expect(updateAllowed(doc, scene, commenter)).toBe(false)
  })
})
