import { describe, expect, it } from 'vitest'
import {
  applyTextEdits,
  bodyStart,
  MemoryBlobStore,
  parseFile,
  textEdits,
  textsOf,
  touchedBy,
  updateAllowed,
  Vault,
  Y,
  YDocFs,
} from '../src'

const rand = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}

describe('text edits', () => {
  it('turns one text into another with the fewest characters changed', () => {
    expect(textEdits('The train was late.', 'The train was very late.')).toEqual([
      { at: 14, del: 0, ins: 'very ' },
    ])
    expect(textEdits('abc', 'abc')).toEqual([])
    // A replace all: one edit per place, not one from the first to the last.
    const before = 'Maya ran.\n\nThen Maya slept.\n\nAnd Maya woke.\n'
    const after = before.replaceAll('Maya', 'Mia')
    const edits = textEdits(before, after)
    expect(edits.length).toBe(3)
    expect(edits.every((e) => e.del + e.ins.length <= 4)).toBe(true)
    expect(applyTextEdits(before, edits)).toBe(after)
  })

  it('never cuts a surrogate pair', () => {
    const edits = textEdits('a😀b', 'a😃b')
    expect(applyTextEdits('a😀b', edits)).toBe('a😃b')
    for (const e of edits) expect(e.ins).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/)
  })

  it.each([1, 2, 3, 4, 5, 6])('always gives the right text (seed %i)', (seed) => {
    const r = rand(seed)
    const words = ['rain', 'night', ' ', '\n\n', 'Maya', '.', 'é']
    const make = () =>
      Array.from({ length: 40 }, () => words[Math.floor(r() * words.length)]).join('')
    for (let i = 0; i < 50; i++) {
      const a = make()
      const b = r() < 0.5 ? make() : a.slice(0, Math.floor(r() * a.length)) + 'x' + a.slice(5)
      expect(applyTextEdits(a, textEdits(a, b))).toBe(b)
    }
  })
})

describe('where the body starts', () => {
  it.each([
    'No front matter.\n',
    '---\nid: s1\n---\n\nText.\n',
    '---\nid: s1\n---\nText right under.\n',
    '---\nnot: [valid\n---\n\nText.\n',
    '---\n- a list\n---\n\nText.\n',
    '',
  ])('as parseFile reads %j', (file) => {
    expect(file.slice(bodyStart(file))).toBe(parseFile(file).body)
  })
})

describe('what an update touches', () => {
  /** The files a device's change touches, read the slow way: by applying it to a copy. */
  function applied(doc: Y.Doc, update: Uint8Array) {
    const probe = new Y.Doc()
    Y.applyUpdate(probe, Y.encodeStateAsUpdate(doc))
    const out = new Set<string>()
    probe.on('afterTransaction', (tr: Y.Transaction) => {
      for (const [type, keys] of tr.changed) {
        let t = type as Y.AbstractType<unknown>
        let key: string | null = null
        while (t._item) {
          key = t._item.parentSub
          t = t._item.parent as Y.AbstractType<unknown>
        }
        const root = [...probe.share].find(([, v]) => v === t)?.[0]
        for (const k of t === type ? [...keys] : [key]) out.add(`${root}:${k}`)
      }
    })
    Y.applyUpdate(probe, update)
    return out
  }
  async function change(server: Y.Doc, edit: (fs: YDocFs, doc: Y.Doc) => Promise<void> | void) {
    const device = new Y.Doc()
    Y.applyUpdate(device, Y.encodeStateAsUpdate(server))
    const before = Y.encodeStateVector(device)
    await edit(new YDocFs(device, new MemoryBlobStore(), () => 1), device)
    return Y.encodeStateAsUpdate(device, before)
  }

  it('names the same files as applying the update does', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore(), () => 1)
    await fs.write('Manuscript/01 One/01 Arrival.md', 'The train was late.\n')
    await fs.write('Manuscript/01 One/02 Storm.md', 'Rain.\n')
    await fs.write('.shiro/comments.json', '[]')
    const cases = [
      // Typing in a scene.
      await change(doc, (_f, d) =>
        textsOf(d).get('Manuscript/01 One/01 Arrival.md')!.insert(4, 'slow '),
      ),
      // Deleting in one, typing in another.
      await change(doc, (_f, d) => {
        textsOf(d).get('Manuscript/01 One/02 Storm.md')!.delete(0, 2)
        textsOf(d).get('Manuscript/01 One/01 Arrival.md')!.insert(0, 'So. ')
      }),
      // A save, with its time.
      await change(doc, (f) => f.write('.shiro/comments.json', '[{"id":"c1"}]')),
      // A new scene.
      await change(doc, (f) => f.write('Manuscript/01 One/03 Calm.md', 'After.\n')),
      // A scene removed.
      await change(doc, (f) => f.remove('Manuscript/01 One/02 Storm.md')),
    ]
    for (const u of cases) {
      const quick = touchedBy(doc, u)
      expect(quick).not.toBeNull()
      expect(new Set(quick!.map((t) => `${t.root}:${t.path}`))).toEqual(applied(doc, u))
    }
  })

  it('says it cannot tell when the update needs changes this document lacks', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore(), () => 1)
    await fs.write('a.md', 'One.\n')
    const device = new Y.Doc()
    Y.applyUpdate(device, Y.encodeStateAsUpdate(doc))
    const t = textsOf(device).get('a.md')!
    t.insert(0, 'A')
    const sv = Y.encodeStateVector(device)
    t.insert(1, 'B')
    // Only the second change, without the first it follows.
    expect(touchedBy(doc, Y.encodeStateAsUpdate(device, sv))).toBeNull()
  })

  it('lets the server check a commenter’s update without copying the book, with the same answer', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore(), () => 1)
    await fs.write('Manuscript/01 One/01 Arrival.md', 'Text.\n')
    await fs.write('.shiro/comments.json', '[]')
    const comment = await change(doc, (f) => f.write('.shiro/comments.json', '[{"id":"c"}]'))
    const edit = await change(doc, (_f, d) =>
      textsOf(d).get('Manuscript/01 One/01 Arrival.md')!.insert(0, 'X'),
    )
    expect(updateAllowed(doc, comment, { role: 'commenter' })).toBe(true)
    expect(updateAllowed(doc, edit, { role: 'commenter' })).toBe(false)
    expect(updateAllowed(doc, edit, { role: 'viewer', chapters: {} })).toBe(false)
  })

  it('never places a change by a forged copy of what the document already holds', () => {
    const SCENE = 'Manuscript/01 One/01 Arrival.md'
    const doc = new Y.Doc()
    doc.clientID = 111
    const scene = new Y.Text()
    doc.getMap<Y.Text>('files').set(SCENE, scene)
    scene.insert(0, 'The keeper climbed the stairs.')
    // A commenter re-sends the owner's device (111) with made-up items for clocks the document
    // has, all said to be in the comments file, then deletes and inserts next to those clocks.
    const fake = new Y.Doc()
    fake.clientID = 111
    const comments = new Y.Text()
    fake.getMap<Y.Text>('files').set('.shiro/comments.json', comments)
    comments.insert(0, 'x'.repeat(Y.getState(doc.store, 111) - 1))
    fake.clientID = 999
    const at = scene._start!.id.clock - 1
    comments.delete(at, 'The keeper'.length)
    comments.insert(at, 'EVIL')
    const forged = Y.encodeStateAsUpdate(fake)

    const files = new Set((touchedBy(doc, forged) ?? []).map((t) => t.path))
    expect(files.has(SCENE)).toBe(true)
    expect(updateAllowed(doc, forged, { role: 'commenter' })).toBe(false)
    expect(updateAllowed(doc, forged, { role: 'editor' })).toBe(false)
    expect(updateAllowed(doc, forged, { role: 'viewer', chapters: {} })).toBe(false)
  })

  it('takes what a commenter wrote offline: a delete set naming what is deleted already changes nothing', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore(), () => 1)
    await fs.write('Manuscript/01 One/01 Arrival.md', 'The storm came in from the west.\n')
    await fs.write('Manuscript/01 One/01 Arrival.md', 'The storm came in from the north.\n')
    // The commenter's device has the whole book, goes offline, writes a comment and reconnects:
    // its answer to the server's state carries every deletion the book ever had.
    const device = new Y.Doc()
    Y.applyUpdate(device, Y.encodeStateAsUpdate(doc))
    await new YDocFs(device, new MemoryBlobStore(), () => 2).write(
      '.shiro/comments.json',
      '[{"id":"offline"}]',
    )
    const answer = Y.encodeStateAsUpdate(device, Y.encodeStateVector(doc))
    const touched = touchedBy(doc, answer)
    expect(touched).not.toBeNull()
    // A text is named by its key: the file is where its place says it is.
    const where = (t: { root?: string; path: string | null }) =>
      t.path !== null && (t.root === 'files' || t.root === 'places')
        ? (textsOf(device).pathOf(t.path) ?? t.path)
        : t.path
    expect(touched!.map(where).filter((path) => !path?.startsWith('.shiro'))).toEqual([])
    expect(updateAllowed(doc, answer, { role: 'commenter' })).toBe(true)
    // A deletion of text that is still there is still seen.
    textsOf(device).get('Manuscript/01 One/01 Arrival.md')!.delete(0, 3)
    const cut = Y.encodeStateAsUpdate(device, Y.encodeStateVector(doc))
    expect(updateAllowed(doc, cut, { role: 'commenter' })).toBe(false)
  })
})

describe('saving a scene whose editor is bound to its shared text', () => {
  async function book(body: string) {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore())
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const chapter = await v.createFolder(v.manuscript.id, 'One')
    const scene = await v.createScene(chapter.id, 'Arrival', undefined, body)
    const text = fs.liveText(scene.path)!.text
    const bodyNow = () => parseFile(text.toString()).body
    /** A key typed in the bound editor: straight into the shared text, at its end. */
    const type = (s: string) => text.insert(text.toString().length - 1, s)
    return { v, fs, scene, text, bodyNow, type }
  }

  it('keeps a letter typed after the save was asked, beside the words being saved', async () => {
    const b = await book('Second one.')
    const base = b.bodyNow()
    b.type(' More')
    // The session takes the text, and the save waits its turn behind another one.
    const asked = b.bodyNow()
    const meta = b.v.updateMeta(b.scene.id, { status: 'draft' })
    const save = b.v.saveSceneMerged(b.scene.id, asked, {}, { base, typing: true, live: b.text })
    b.type(' x')
    const [, r] = await Promise.all([meta, save])
    expect(b.bodyNow()).toBe('Second one. More x\n')
    // Nothing was merged: no "other version" to keep or announce.
    expect(r.theirs).toBeNull()
    expect(r.conflicts).toBe(0)
    expect(r.body).toBe('Second one. More x\n')
    expect(b.v.node(b.scene.id)!.words).toBe(4)
  })

  it('still merges when the editor is bound to a text that is no longer the file’s', async () => {
    // The scene's file was renamed: the editor writes into the old shared text until it is bound
    // again, and its words must reach the file through the save.
    const b = await book('Second one.')
    const base = b.bodyNow()
    const orphan = new Y.Doc().getText('old')
    const r = await b.v.saveSceneMerged(
      b.scene.id,
      'Second one. More\n',
      {},
      { base, typing: true, live: orphan },
    )
    expect(b.bodyNow()).toBe('Second one. More\n')
    expect(r.body).toBe('Second one. More\n')
  })
})
