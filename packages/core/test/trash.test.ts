import { strToU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  deleteTrashed,
  discardCapture,
  emptyTrash,
  listTrash,
  MemoryFs,
  readTrashLog,
  restoreTrashed,
  tidyTrash,
  trashAside,
  TRASH_LOG,
  Vault,
  World,
} from '../src'

const project = JSON.stringify({ id: 'P', title: 'T', type: 'novel', language: 'en', schema: 1 })
const day = (n: number) => new Date(Date.UTC(2026, 10, n))

describe('the trash', () => {
  it('takes an entry with the files only it uses, and gives them back together', async () => {
    const fs = new MemoryFs({ '.shiro/project.json': project })
    const w = await World.open(fs, 'World')
    let mara = await w.create('character', 'Mara')
    mara = await w.addMedia(mara.id, 'Portrait.png', strToU8('portrait'))
    mara = await w.addMedia(mara.id, 'Shared.png', strToU8('shared'))
    // The board shows Mara's second file: it stays when she goes.
    const board = await w.createBoard('Faces')
    await w.saveBoard({
      ...board,
      items: [{ id: 'i', file: mara.media[1]!, caption: 'Shared', type: 'image' }],
    })

    await w.trash(mara.id)
    expect(await fs.exists(mara.media[0]!)).toBe(false)
    expect(await fs.exists(mara.media[1]!)).toBe(true)
    const [item] = await listTrash(fs)
    expect(item).toMatchObject({ kind: 'entry', title: 'Mara', from: mara.path, folder: false })
    expect(item!.files).toEqual([
      { from: mara.media[0], to: '.trash/World/Characters/assets/Portrait.png' },
    ])
    expect(item!.bytes).toBeGreaterThan('portrait'.length)

    const back = await w.untrash(item!.path, item!.from)
    expect(back?.name).toBe('Mara')
    expect(await fs.exists(mara.media[0]!)).toBe(true)
    expect(await listTrash(fs)).toEqual([])
    expect(await readTrashLog(fs)).toEqual({})
  })

  it('brings a scene back through the vault, and logs when each thing came', async () => {
    const fs = new MemoryFs({ '.shiro/project.json': project })
    const v = await Vault.open(fs)
    const s = await v.createScene(v.manuscript.id, 'Ferry', undefined, 'The ferry left.')
    await v.trash(s.id)
    const [item] = await listTrash(fs)
    expect(item).toMatchObject({ kind: 'scene', title: 'Ferry' })
    expect(await fs.exists(TRASH_LOG)).toBe(true)
    await v.untrash(item!.path, item!.from)
    expect(v.node(s.id)?.title).toBe('Ferry')
    expect(await readTrashLog(fs)).toEqual({})
  })

  it('keeps an Inbox item with its attachments, and deletes them for good together', async () => {
    const fs = new MemoryFs({
      'Inbox/Photo.md': '---\nid: I1\n---\n\nA quay.\n',
      'Inbox/assets/quay.jpg': 'jpg',
    })
    await discardCapture(fs, {
      path: 'Inbox/Photo.md',
      attachments: ['Inbox/assets/quay.jpg'],
    } as Parameters<typeof discardCapture>[1])
    const [item] = await listTrash(fs)
    expect(item).toMatchObject({ kind: 'inbox', from: 'Inbox/Photo.md' })
    await deleteTrashed(fs, item!)
    expect([...fs.files.keys()].filter((k) => k.startsWith('.trash/') && k !== TRASH_LOG)).toEqual(
      [],
    )
    expect(await fs.exists('.trash/Inbox')).toBe(false)
  })

  it('enters what was trashed before the log on first sight, then empties itself after its days', async () => {
    const fs = new MemoryFs({ '.trash/Notes/Old idea.md': '---\ntitle: Old idea\n---\n\nHm.\n' })
    const [old] = await listTrash(fs, day(1))
    expect(old).toMatchObject({ kind: 'note', title: 'Old idea', at: day(1).toISOString() })
    // Thirty days by default: kept on day 20, gone on day 40.
    expect(await tidyTrash(fs, {}, day(20))).toEqual({ items: 0, bytes: 0 })
    expect((await tidyTrash(fs, {}, day(40))).items).toBe(1)
    expect(await listTrash(fs)).toEqual([])
    // Never, when the project says so.
    await fs.write('.trash/Notes/Kept.md', 'x')
    await listTrash(fs, day(1))
    expect((await tidyTrash(fs, { trashDays: 0 }, day(300))).items).toBe(0)
  })

  it('restores a folder of the writer, and empties all at once', async () => {
    const fs = new MemoryFs({ '.shiro/project.json': project })
    const w = await World.open(fs, 'World')
    const dir = await w.createFolderIn('', 'Ships')
    await w.create('custom', 'Kestrel', {}, { folder: 'Ships' })
    await w.removeFolder(dir, 'trash')
    const items = await listTrash(fs)
    const folder = items.find((i) => i.folder)
    expect(folder).toMatchObject({ kind: 'entry', title: 'Ships', from: 'World/Ships' })
    expect(await restoreTrashed(fs, folder!)).toBe('World/Ships')
    await w.scan()
    expect(w.allFolders()).toContain('Ships')
    const left = await emptyTrash(fs)
    expect(left.items).toBe(items.length - 1)
    expect(await listTrash(fs)).toEqual([])
  })
})

describe('files put aside', () => {
  it('moves a replaced file to the trash with its reason, and restores it', async () => {
    const fs = new MemoryFs()
    await fs.mkdir('assets')
    await fs.writeBytes('assets/cover.jpg', new Uint8Array([1, 2]))
    const to = await trashAside(fs, 'assets/cover.jpg', 'cover-replaced', day(9))
    expect(to).toBe('.trash/assets/cover.jpg')
    expect(await fs.exists('assets/cover.jpg')).toBe(false)
    const [item] = await listTrash(fs)
    expect(item).toMatchObject({ from: 'assets/cover.jpg', reason: 'cover-replaced', kind: 'file' })
    // Replaced twice: both old covers are kept.
    await fs.writeBytes('assets/cover.jpg', new Uint8Array([3]))
    expect(await trashAside(fs, 'assets/cover.jpg', 'cover-replaced')).toBe(
      '.trash/assets/cover (2).jpg',
    )
    expect(await restoreTrashed(fs, item!)).toBe('assets/cover.jpg')
    expect(await fs.readBytes('assets/cover.jpg')).toEqual(new Uint8Array([1, 2]))
  })

  it('does nothing without a file', async () => {
    expect(await trashAside(new MemoryFs(), 'assets/none.png', 'unused-image')).toBeNull()
  })
})

describe('a chapter in the trash whose name a newer chapter took', () => {
  const t0 = new Date('2026-01-01T10:00:00Z')
  const DAY = 86_400_000

  /** "Chapter 1" trashed long ago with a scene; a new "Chapter 1"; a scene of it trashed. */
  async function setUp(fs = new MemoryFs()) {
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const old = await v.createFolder(v.manuscript.id, 'Chapter 1', undefined, { auto: true })
    await v.createScene(old.id, 'Old scene', undefined, 'old')
    await v.trash(old.id)
    const log = await readTrashLog(fs)
    for (const k of Object.keys(log)) log[k]!.at = t0.toISOString()
    await fs.write(TRASH_LOG, JSON.stringify(log))
    const chapter = await v.createFolder(v.manuscript.id, 'Chapter 1', undefined, { auto: true })
    expect(chapter.path).toBe(old.path)
    const fresh = await v.createScene(chapter.id, 'Fresh scene', undefined, 'Two thousand words.')
    return { fs, v, chapter, fresh }
  }
  const find = async (fs: MemoryFs, title: string, now: Date) =>
    (await listTrash(fs, now)).find((i) => i.title === title)!

  it('does not take a scene trashed today when it is emptied', async () => {
    const { fs, v, fresh } = await setUp()
    await v.trash(fresh.id)
    const now = new Date(+t0 + 40 * DAY)
    const item = await find(fs, 'Fresh scene', now)
    // The scene is not inside the old chapter's folder.
    const old = await find(fs, 'Chapter 1', now)
    expect(item.path.startsWith(`${old.path}/`)).toBe(false)
    expect(await emptyTrash(fs, new Date(+now - 30 * DAY), now)).toMatchObject({ items: 1 })
    expect(await fs.read(item.path)).toContain('Two thousand words.')
    expect(await fs.exists(old.path)).toBe(false)
    // And it goes back to where it was.
    const back = await v.untrash(item.path, item.from)
    expect(back?.path).toBe(fresh.path)
    expect((await v.readScene(back!.id)).body).toBe('Two thousand words.\n')
  })

  it('keeps a scene an earlier version put inside its folder', async () => {
    const { fs, v, fresh } = await setUp()
    // As versions before this one trashed it: at the same path under .trash, inside the folder
    // of the chapter trashed earlier.
    const inside = `.trash/${fresh.path}`
    await fs.rename(fresh.path, inside)
    const log = await readTrashLog(fs)
    log[inside] = { at: new Date(+t0 + 39 * DAY).toISOString(), from: fresh.path }
    await fs.write(TRASH_LOG, JSON.stringify(log))
    await v.scan()
    const now = new Date(+t0 + 40 * DAY)
    await emptyTrash(fs, new Date(+now - 30 * DAY), now)
    expect(await fs.read(inside)).toContain('Two thousand words.')
    expect((await listTrash(fs, now)).map((i) => i.title)).toEqual(['Fresh scene'])
  })

  it('comes back without a scene an earlier version put inside its folder', async () => {
    const { fs, v, chapter, fresh } = await setUp()
    const inside = `.trash/${fresh.path}`
    await fs.rename(fresh.path, inside)
    const log = await readTrashLog(fs)
    log[inside] = { at: t0.toISOString(), from: fresh.path }
    await fs.write(TRASH_LOG, JSON.stringify(log))
    await v.scan()
    const old = (await listTrash(fs, t0)).find((i) => i.title === 'Chapter 1')!
    const back = await v.untrash(old.path, old.from)
    expect(back!.children.map((c) => c.title)).toEqual(['Old scene'])
    expect(v.node(chapter.id)).toBeTruthy()
    // The scene is still in the trash, as an item of its own.
    const [item] = await listTrash(fs, t0)
    expect(item).toMatchObject({ title: 'Fresh scene', from: fresh.path })
    expect(await fs.read(item!.path)).toContain('Two thousand words.')
  })
})
