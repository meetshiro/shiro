import { describe, expect, it } from 'vitest'
import {
  boardRights,
  chapterRoles,
  COMMENTS_FILE,
  docFolders,
  FOLDER_ID_FILE,
  isSeat,
  MemoryBlobStore,
  mayWrite,
  projectMaps,
  ReadOnlyError,
  roleAt,
  RoleFs,
  topRole,
  updateAllowed,
  Vault,
  Y,
  YDocFs,
  type DeviceStore,
  type ProjectAccess,
} from '../src'

const ONE = 'Manuscript/01 One'
const TWO = 'Manuscript/02 Two'
/** Where the chapters are: their folders and stable ids. */
const FOLDERS = new Map([
  [ONE, 'one'],
  [TWO, 'two'],
])

describe('collaborator roles', () => {
  it('takes the closest chapter’s role, else the book’s', () => {
    const a: ProjectAccess = { role: 'viewer', chapters: { one: 'coauthor' } }
    expect(roleAt(a, `${ONE}/01 Arrival.md`, FOLDERS)).toBe('coauthor')
    expect(roleAt(a, `${TWO}/01 Storm.md`, FOLDERS)).toBe('viewer')
    expect(roleAt(a, 'Notes/Idea.md', FOLDERS)).toBe('viewer')
    // The role names the chapter, not where it is.
    expect(
      roleAt(a, 'Manuscript/07 One/01 Arrival.md', new Map([['Manuscript/07 One', 'one']])),
    ).toBe('coauthor')
    // A part holding chapters: the closest folder with a role wins.
    const part = new Map([...FOLDERS, ['Manuscript/01 One/02 Inner', 'inner']])
    const b: ProjectAccess = { role: 'viewer', chapters: { one: 'commenter', inner: 'coauthor' } }
    expect(roleAt(b, 'Manuscript/01 One/02 Inner/01 x.md', part)).toBe('coauthor')
    expect(roleAt(b, 'Manuscript/01 One/01 x.md', part)).toBe('commenter')
    expect(topRole(a)).toBe('coauthor')
    expect(roleAt({ role: 'owner', chapters: { one: 'viewer' } }, `${ONE}/x.md`, FOLDERS)).toBe(
      'owner',
    )
  })

  it('lets each role write only its own files', () => {
    const scene = `${ONE}/01 Arrival.md`
    const at = (role: ProjectAccess['role']) => ({
      scene: mayWrite({ role }, scene),
      comments: mayWrite({ role }, COMMENTS_FILE),
      proposal: mayWrite({ role }, '.shiro/proposals/p1.json'),
    })
    expect(at('coauthor')).toEqual({ scene: true, comments: true, proposal: true })
    expect(at('editor')).toEqual({ scene: false, comments: true, proposal: true })
    expect(at('commenter')).toEqual({ scene: false, comments: true, proposal: false })
    expect(at('viewer')).toEqual({ scene: false, comments: false, proposal: false })
    // A beta reader for one chapter may comment, in the one comments file.
    expect(
      mayWrite({ role: 'viewer', chapters: { two: 'commenter' } }, COMMENTS_FILE, FOLDERS),
    ).toBe(true)
  })

  it('counts editors and co-authors as seats, not viewers and commenters', () => {
    expect(isSeat({ role: 'viewer' })).toBe(false)
    expect(isSeat({ role: 'commenter' })).toBe(false)
    expect(isSeat({ role: 'editor' })).toBe(true)
    expect(isSeat({ role: 'viewer', chapters: { one: 'coauthor' } })).toBe(true)
  })

  it('keeps only folder ids and known roles from a client', () => {
    expect(
      chapterRoles({
        '01JD5Q0V8K': 'commenter',
        [ONE]: 'coauthor',
        '../x': 'coauthor',
        two: 'admin',
      }),
    ).toEqual({ '01JD5Q0V8K': 'commenter' })
    expect(chapterRoles(null)).toEqual({})
  })
})

async function project() {
  const doc = new Y.Doc()
  const fs = new YDocFs(doc, new MemoryBlobStore())
  await Vault.create(fs, {
    title: 'The lighthouse',
    type: 'novel',
    language: 'en',
    starter: { chapter: 'One', scene: 'Arrival' },
  })
  await fs.write(`${TWO}/01 Storm.md`, '---\nid: s2\n---\nRain.\n')
  for (const [folder, id] of FOLDERS)
    await fs.write(`${folder}/${FOLDER_ID_FILE}`, `{"id":"${id}"}`)
  return { doc, fs }
}

/** What one writer's device sends after a change: the update since the server's state. */
async function change(server: Y.Doc, edit: (fs: YDocFs) => Promise<void>) {
  const device = new Y.Doc()
  Y.applyUpdate(device, Y.encodeStateAsUpdate(server))
  const before = Y.encodeStateVector(device)
  await edit(new YDocFs(device, new MemoryBlobStore()))
  return Y.encodeStateAsUpdate(device, before)
}

describe('the server’s check on updates', () => {
  it('lets an editor change a scene only by suggestions', async () => {
    const { doc, fs } = await project()
    const editor: ProjectAccess = { role: 'editor' }
    const path = `${TWO}/01 Storm.md`
    const suggest = await change(doc, (f) => f.write(path, '---\nid: s2\n---\nRain{++ fell++}.\n'))
    expect(updateAllowed(doc, suggest, editor)).toBe(true)
    const edit = await change(doc, (f) => f.write(path, '---\nid: s2\n---\nSnow.\n'))
    expect(updateAllowed(doc, edit, editor)).toBe(false)
    void fs
  })

  it('lets an editor of a Carnet suggest on any page, and edit none', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore())
    await Vault.create(fs, { title: 'Garden', type: 'carnet', language: 'en' })
    await fs.mkdir('Ideas')
    await fs.write('Ideas/Plan.md', '---\nid: p1\n---\nSow beans.\n')
    const editor: ProjectAccess = { role: 'editor', carnet: true }
    const path = 'Ideas/Plan.md'
    const suggest = await change(doc, (f) =>
      f.write(path, '---\nid: p1\n---\nSow{++ broad++} beans.\n'),
    )
    expect(updateAllowed(doc, suggest, editor)).toBe(true)
    // The same suggestion, from an access that does not know the project is a Carnet: no page.
    expect(updateAllowed(doc, suggest, { role: 'editor' })).toBe(false)
    const edit = await change(doc, (f) => f.write(path, '---\nid: p1\n---\nSow peas.\n'))
    expect(updateAllowed(doc, edit, editor)).toBe(false)
    const settings = await change(doc, (f) => f.write('.shiro/project.json', '{}'))
    expect(updateAllowed(doc, settings, editor)).toBe(false)
  })

  it('lets a commenter comment and nothing else', async () => {
    const { doc, fs } = await project()
    const scene = (await fs.list(ONE)).find((e) => e.name.endsWith('.md'))!.name
    const commenter: ProjectAccess = { role: 'commenter' }
    const comment = await change(doc, (f) => f.write(COMMENTS_FILE, '[{"id":"c1"}]'))
    expect(updateAllowed(doc, comment, commenter)).toBe(true)
    const edit = await change(doc, (f) => f.write(`${ONE}/${scene}`, 'Changed.'))
    expect(updateAllowed(doc, edit, commenter)).toBe(false)
    expect(updateAllowed(doc, edit, { role: 'coauthor' })).toBe(true)
    const gone = await change(doc, (f) => f.remove(TWO))
    expect(updateAllowed(doc, gone, commenter)).toBe(false)
    const title = await change(doc, (f) => f.write('.shiro/project.json', '{}'))
    expect(updateAllowed(doc, title, commenter)).toBe(false)
  })

  it('lets an editor suggest, in a folder of its own', async () => {
    const { doc } = await project()
    const p = await change(doc, async (f) => {
      await f.mkdir('.shiro/proposals')
      await f.write('.shiro/proposals/p1.json', '{}')
    })
    expect(updateAllowed(doc, p, { role: 'editor' })).toBe(true)
    expect(updateAllowed(doc, p, { role: 'commenter' })).toBe(false)
  })

  it('lets a chapter co-author write that chapter only', async () => {
    const { doc } = await project()
    expect(docFolders(doc)).toEqual(FOLDERS)
    const a: ProjectAccess = { role: 'viewer', chapters: { two: 'coauthor' } }
    const mine = await change(doc, (f) => f.write(`${TWO}/02 Calm.md`, 'After the rain.'))
    expect(updateAllowed(doc, mine, a)).toBe(true)
    const theirs = await change(doc, (f) => f.write(`${ONE}/02 Calm.md`, 'Not mine.'))
    expect(updateAllowed(doc, theirs, a)).toBe(false)
  })

  it('keeps each chapter’s role when the owner reorders the chapters', async () => {
    const { doc, fs } = await project()
    const v = await Vault.open(fs)
    await v.move(TWO, 'Manuscript', 0)
    const paths = v.manuscript.children.map((c) => c.path)
    expect(paths).toEqual(['Manuscript/01 Two', 'Manuscript/02 One'])
    // Two is now first, One second: the roles went with them.
    const writer: ProjectAccess = { role: 'viewer', chapters: { two: 'coauthor' } }
    const there = await change(doc, (f) => f.write('Manuscript/01 Two/03 Calm.md', 'Calm.'))
    expect(updateAllowed(doc, there, writer)).toBe(true)
    const locked: ProjectAccess = { role: 'coauthor', chapters: { one: 'viewer' } }
    const old = await change(doc, (f) => f.write('Manuscript/02 One/03 Late.md', 'Late.'))
    expect(updateAllowed(doc, old, locked)).toBe(false)
    expect(updateAllowed(doc, there, locked)).toBe(true)
  })

  it('refuses taking a file or an id out of a chapter the writer may not change', async () => {
    const { doc } = await project()
    const locked: ProjectAccess = { role: 'coauthor', chapters: { one: 'viewer' } }
    const unlabel = await change(doc, (f) => f.remove(`${ONE}/${FOLDER_ID_FILE}`))
    expect(updateAllowed(doc, unlabel, locked)).toBe(false)
    const out = await change(doc, (f) => f.rename(ONE, 'Notes/One'))
    expect(updateAllowed(doc, out, locked)).toBe(false)
    // Nor can someone label another folder with the id of a chapter they write.
    const writer: ProjectAccess = { role: 'viewer', chapters: { two: 'coauthor' } }
    const claim = await change(doc, (f) => f.write(`${ONE}/${FOLDER_ID_FILE}`, '{"id":"two"}'))
    expect(updateAllowed(doc, claim, writer)).toBe(false)
    const fresh = await change(doc, (f) =>
      f.write(`Manuscript/03 Three/${FOLDER_ID_FILE}`, '{"id":"two"}'),
    )
    expect(updateAllowed(doc, fresh, writer)).toBe(false)
  })

  it('refuses an update that waits on one it never saw', async () => {
    const { doc } = await project()
    const device = new Y.Doc()
    Y.applyUpdate(device, Y.encodeStateAsUpdate(doc))
    const fs = new YDocFs(device, new MemoryBlobStore())
    await fs.write(COMMENTS_FILE, '[1]')
    const sv = Y.encodeStateVector(device)
    await fs.write(COMMENTS_FILE, '[1, 2]')
    // Only the second change: the server cannot tell yet what it touches.
    expect(updateAllowed(doc, Y.encodeStateAsUpdate(device, sv), { role: 'commenter' })).toBe(false)
  })
})

describe('a project as a role lets a writer change it', () => {
  it('refuses the text and keeps bookkeeping on the device', async () => {
    const { doc, fs: shared } = await project()
    const server = new Y.Doc()
    Y.applyUpdate(server, Y.encodeStateAsUpdate(doc))
    const before = Y.encodeStateVector(doc)
    const fs = new RoleFs(shared, () => ({ role: 'commenter' }))
    await expect(fs.write(`${TWO}/01 Storm.md`, 'Mine now')).rejects.toBeInstanceOf(ReadOnlyError)
    await expect(fs.remove(TWO)).rejects.toBeInstanceOf(ReadOnlyError)
    await expect(fs.write('.shiro/proposals/p1.json', '{}')).rejects.toBeInstanceOf(ReadOnlyError)
    await fs.write('.shiro/stats.json', '{"words":1}')
    expect(await fs.read('.shiro/stats.json')).toBe('{"words":1}')
    expect(await shared.exists('.shiro/stats.json')).toBe(false)
    // Nothing reached the shared document but the comment.
    await fs.write(COMMENTS_FILE, '[]')
    const sent = Y.encodeStateAsUpdate(doc, before)
    expect(updateAllowed(server, sent, { role: 'commenter' })).toBe(true)
    expect(await shared.read(COMMENTS_FILE)).toBe('[]')
  })

  it('follows a role that changes while the project is open', async () => {
    const { fs: shared } = await project()
    let access: ProjectAccess = { role: 'viewer' }
    const fs = new RoleFs(shared, () => access)
    await expect(fs.write(`${TWO}/01 Storm.md`, 'Mine')).rejects.toBeInstanceOf(ReadOnlyError)
    access = { role: 'coauthor' }
    await fs.write(`${TWO}/01 Storm.md`, 'Mine')
    expect(await shared.read(`${TWO}/01 Storm.md`)).toBe('Mine')
  })

  it('never removes a chapter the writer may only read', async () => {
    const { fs: shared } = await project()
    const fs = new RoleFs(
      shared,
      () => ({ role: 'coauthor', chapters: { one: 'viewer' } }),
      undefined,
      () => FOLDERS,
    )
    await fs.write(`${TWO}/01 Storm.md`, 'Rewritten')
    await expect(fs.remove('Manuscript')).rejects.toBeInstanceOf(ReadOnlyError)
    await expect(fs.rename(ONE, 'Manuscript/03 One')).rejects.toBeInstanceOf(ReadOnlyError)
    await expect(fs.write(`${ONE}/02 x.md`, 'x')).rejects.toBeInstanceOf(ReadOnlyError)
  })
})

describe('a folder’s stable id', () => {
  it('is written once, and survives renaming and reordering', async () => {
    const { fs } = await project()
    await fs.remove(`${ONE}/${FOLDER_ID_FILE}`)
    const v = await Vault.open(fs)
    const id = await v.folderId(ONE)
    expect(await v.folderId(ONE)).toBe(id)
    await v.rename(ONE, 'Beginnings')
    await v.move(v.manuscript.children[0]!.id, 'Manuscript', 1)
    const again = await Vault.open(fs)
    const chapter = again.manuscript.children.find((c) => c.title === 'Beginnings')!
    expect(chapter.path).toBe('Manuscript/02 Beginnings')
    expect(chapter.folderId).toBe(id)
    // Hidden in the binder.
    expect(chapter.children.map((c) => c.title)).toEqual(['Arrival'])
  })
})

describe('what each role may change on the Board', () => {
  const s1 = `${ONE}/01 Arrival.md`
  const s2 = `${TWO}/01 Storm.md`
  it('lets a viewer, a commenter and an editor change nothing', () => {
    for (const role of ['viewer', 'commenter', 'editor'] as const) {
      const r = boardRights({ role }, FOLDERS)
      expect([
        r.any,
        r.book,
        r.all,
        r.scene(s1),
        r.folder(ONE),
        r.move(ONE, TWO),
        r.trash(s1),
      ]).toEqual([false, false, false, false, false, false, false])
    }
  })
  it('lets the owner and a co-author of the whole book change everything', () => {
    for (const role of ['owner', 'coauthor'] as const) {
      const r = boardRights({ role }, FOLDERS)
      expect([r.any, r.book, r.all, r.scene(s2), r.move(ONE, TWO), r.trash(s2)]).toEqual([
        true,
        true,
        true,
        true,
        true,
        true,
      ])
    }
  })
  it('lets a chapter co-author change that chapter, and nothing of the book’s own', () => {
    const r = boardRights({ role: 'viewer', chapters: { two: 'coauthor' } }, FOLDERS)
    expect([r.any, r.book, r.all]).toEqual([true, false, false])
    expect([r.scene(s2), r.folder(TWO), r.move(TWO, TWO)]).toEqual([true, true, true])
    expect([r.scene(s1), r.folder(ONE), r.move(TWO, ONE), r.move(ONE, TWO)]).toEqual([
      false,
      false,
      false,
      false,
    ])
    // The trash and the canvas are the book's.
    expect(r.trash(s2)).toBe(false)
    expect(
      mayWrite({ role: 'viewer', chapters: { two: 'coauthor' } }, 'Board.canvas', FOLDERS),
    ).toBe(false)
  })
  it('keeps a co-author out of a chapter they may only read', () => {
    const r = boardRights({ role: 'coauthor', chapters: { one: 'viewer' } }, FOLDERS)
    expect([r.any, r.book, r.all]).toEqual([true, true, false])
    expect([r.scene(s1), r.move(ONE, TWO), r.trash(s1)]).toEqual([false, false, false])
    expect([r.scene(s2), r.move(TWO, TWO), r.trash(s2)]).toEqual([true, true, true])
    // Reordering the chapters themselves rewrites one the writer may only read.
    expect(r.folder('Manuscript')).toBe(false)
  })
})

describe('the server’s check on canvas updates', () => {
  it('lets whoever may change the book’s files change its canvas, card by card', async () => {
    const { doc } = await project()
    const canvas = await change(doc, (f) =>
      f.write(
        'Board.canvas',
        JSON.stringify({
          nodes: [{ id: 'n', type: 'text', text: 'Idea', x: 0, y: 0, width: 9, height: 9 }],
          edges: [],
        }),
      ),
    )
    expect(updateAllowed(doc, canvas, { role: 'coauthor', chapters: { one: 'viewer' } })).toBe(true)
    expect(updateAllowed(doc, canvas, { role: 'viewer', chapters: { two: 'coauthor' } })).toBe(
      false,
    )
    expect(updateAllowed(doc, canvas, { role: 'commenter' })).toBe(false)
  })
})

describe('a co-author of one chapter, on their device', () => {
  /** The device's localStorage, as the app's cloud layer keeps recovery copies in it. */
  function deviceStore(): DeviceStore {
    const kept = new Map<string, string>()
    return {
      load: () => Object.fromEntries(kept),
      save: (path, text) => void (text === null ? kept.delete(path) : kept.set(path, text)),
    }
  }

  async function book() {
    const doc = new Y.Doc()
    const owner = await Vault.create(new YDocFs(doc, new MemoryBlobStore()), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    const ch = await owner.createFolder(owner.manuscript.id, 'Chapter 1')
    const chapter = await owner.folderId(ch.id)
    const text = 'The tide went out.\n\nA passage to set aside.\n'
    const sc = await owner.createScene(ch.id, 'Arrival', undefined, text)
    // Viewer of the book, co-author of chapter 1. What their device keeps between sessions:
    const access: { now: ProjectAccess } = {
      now: { role: 'viewer', chapters: { [chapter]: 'coauthor' } },
    }
    const store = deviceStore()
    const own = new YDocFs(new Y.Doc(), new MemoryBlobStore())
    // The app is opened: each time a new layer over the same shared book and the same device.
    const open = () =>
      Vault.open(
        new RoleFs(
          new YDocFs(doc, new MemoryBlobStore(), undefined, store),
          () => access.now,
          undefined,
          () => docFolders(doc),
          own,
        ),
      )
    return { owner, sc, open, access, doc }
  }
  const cut = [{ id: 's1', text: 'A passage to set aside.', at: '2026-11-09T10:00:00Z' }]

  it('keeps what they cut to the stash, and their recovery copy, when the app is closed', async () => {
    const { owner, sc, open, doc } = await book()
    const mine = await open()
    // Cut to stash: the passage leaves the scene for everyone, and goes to their stash.
    await mine.saveScene(sc.id, 'The tide went out.\n')
    await mine.saveStash(cut)
    await mine.takeSnapshot(sc.id, 'Mine')
    await mine.writeRecovery(sc.id, 'The tide went out. And typed since.\n')
    expect((await owner.readScene(sc.id)).body).toBe('The tide went out.\n')

    const again = await open()
    expect((await again.readStash()).map((x) => x.text)).toEqual(['A passage to set aside.'])
    expect(await again.readRecovery(sc.id)).toBe('The tide went out. And typed since.\n')
    expect((await again.listSnapshots(sc.id)).map((x) => x.name)).toEqual(['Mine'])
    // None of it went into the shared book: their role does not write there.
    const shared = [...projectMaps(doc).files.keys()]
    expect(shared.filter((p) => /stash|snapshots|cache/.test(p))).toEqual([])
    expect(await owner.readStash()).toEqual([])
  })

  it('reads the shared stash once their role writes it, whatever the device kept before', async () => {
    const { owner, open, access } = await book()
    await (await open()).saveStash(cut)
    access.now = { role: 'coauthor' }
    const theirs = [{ id: 's2', text: 'Cut by the owner.', at: '2026-11-10T10:00:00Z' }]
    await owner.saveStash(theirs)
    const mine = await open()
    expect((await mine.readStash()).map((x) => x.text)).toEqual(['Cut by the owner.'])
    await mine.saveStash([...theirs, ...cut])
    expect(await owner.readStash()).toHaveLength(2)
  })
})
