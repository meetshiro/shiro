import { MemoryBlobStore, Vault, Y, YDocFs } from '@shiro/core'
import { createSceneEditor, LiveBinding } from '@shiro/editor'
import { afterEach, describe, expect, it } from 'vitest'
import { useSceneSession } from '../src/composables/useSceneSession'
import { useScenesSession } from '../src/composables/useScenesSession'

const made: { destroy(): void; isDestroyed: boolean }[] = []
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})

/** A cloud book with live editing (the default), one scene open in Write, as WriteLens wires it. */
async function open() {
  const doc = new Y.Doc()
  const fs = new YDocFs(doc, new MemoryBlobStore())
  const v = await Vault.create(fs, { title: 'Low Water', type: 'novel', language: 'en' })
  const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
  const first = await v.createScene(ch.id, 'Harbour', undefined, 'The gulls had gone inland.\n')
  const sc = await v.createScene(ch.id, 'Arrival', undefined, 'The tide went out.\n')
  // useLive.textFor: the scene's shared text, read when the editor is created.
  const textFor = (id: string) => {
    const n = v.node(id)
    return n ? (fs.liveText(n.path) ?? null) : null
  }
  let binding: LiveBinding | null = null
  const session = useSceneSession(() => v, {
    idleMs: 10,
    // WriteLens.vue:204-207
    live: { has: (id) => !!textFor(id), body: () => binding?.body() ?? null },
    onMerged(_id, r) {
      // WriteLens.vue:215-218 → showText(r.body) → editor.setText
      if (session.pending() === null) editor.commands.setContent(r.body.trim())
    },
  })
  const { body } = await session.load(sc.id)
  const editor = createSceneEditor({
    element: document.createElement('div'),
    markdown: body,
    lang: 'en',
    typography: false,
    // SceneEditor.onEdit → WriteLens.onChange → session.change
    onChange: () => session.change(binding?.body() ?? ''),
  })
  made.push(editor)
  binding = new LiveBinding(editor, textFor(sc.id)!)
  const type = (text: string) =>
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, text)
  const shown = () => editor.getText()
  const onFile = async () => (await v.readScene(sc.id)).body
  const settle = () => new Promise((r) => setTimeout(r, 80))
  return { v, sc, first, session, type, shown, onFile, settle }
}

describe('live editing and a scene whose file moves', () => {
  it('control: typing in a live scene is in its file', async () => {
    const x = await open()
    x.type(' Nobody spoke.')
    await x.settle()
    expect(await x.onFile()).toContain('Nobody spoke.')
    expect(x.shown()).toContain('Nobody spoke.')
  })

  it('keeps what is typed after the writer renames the open scene', async () => {
    const x = await open()
    // WriteLens.commitTitle: flush, then workspace.renameDoc → vault.rename.
    await x.session.flush()
    await x.v.rename(x.sc.id, 'Arrival at low water')
    x.type(' Nobody spoke.')
    await x.settle()
    expect({ file: await x.onFile(), shown: x.shown() }).toEqual({
      file: 'The tide went out. Nobody spoke.\n',
      shown: 'The tide went out. Nobody spoke.',
    })
  })

  it('keeps what is typed after another scene of the chapter is dragged above it', async () => {
    const x = await open()
    await x.session.flush()
    // The outline: Harbour (01) dragged below Arrival (02): both files are renumbered.
    const ch = x.v.parentOf(x.sc.id)!
    await x.v.move(x.first.id, ch.id, 1)
    x.type(' Nobody spoke.')
    await x.settle()
    expect({ file: await x.onFile(), shown: x.shown() }).toEqual({
      file: 'The tide went out. Nobody spoke.\n',
      shown: 'The tide went out. Nobody spoke.',
    })
  })

  it('the whole book view keeps it too', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore())
    const v = await Vault.create(fs, { title: 'Low Water', type: 'novel', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const sc = await v.createScene(ch.id, 'Arrival', undefined, 'The tide went out.\n')
    let binding: LiveBinding | null = null
    const session = useScenesSession(() => v, {
      idleMs: 10,
      live: { has: (id) => !!fs.liveText(v.node(id)!.path), body: () => binding?.body() ?? null },
    })
    const { bodies } = await session.load([sc.id])
    const editor = createSceneEditor({
      element: document.createElement('div'),
      markdown: bodies.get(sc.id)!,
      lang: 'en',
      typography: false,
      onChange: () => session.change(sc.id, binding?.body() ?? ''),
    })
    made.push(editor)
    binding = new LiveBinding(editor, fs.liveText(v.node(sc.id)!.path)!)
    await session.flush()
    await v.rename(sc.id, 'Arrival at low water')
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' Nobody spoke.')
    await new Promise((r) => setTimeout(r, 80))
    expect((await v.readScene(sc.id)).body).toBe('The tide went out. Nobody spoke.\n')
  })
})

// Texts in place (docs/sync/formats.md): another writer renumbers the scene while this one types
// in it. The audit's O-1, live: when a rename copied the text, the editor ended bound to a copy
// and the words left the screen for good.
describe('live editing while another device moves the scene (texts in place)', () => {
  /** Two devices on one book; A has the second scene open in Write, bound to its shared text. */
  async function two() {
    const server = new Y.Doc()
    const store = new MemoryBlobStore()
    const book = await Vault.create(new YDocFs(server, store), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    const ch = await book.createFolder(book.manuscript.id, 'Chapter 1')
    const first = await book.createScene(ch.id, 'Harbour', undefined, 'The gulls had gone.\n')
    const sc = await book.createScene(ch.id, 'Arrival', undefined, 'The tide went out.\n')
    const copy = () => {
      const d = new Y.Doc()
      Y.applyUpdate(d, Y.encodeStateAsUpdate(server))
      return d
    }
    const a = copy()
    const b = copy()
    const sync = () => {
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const)
        Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)))
    }
    const fs = new YDocFs(a, store)
    const v = await Vault.open(fs)
    const vb = await Vault.open(new YDocFs(b, store))
    const textFor = (id: string) => {
      const n = v.node(id)
      return n ? (fs.liveText(n.path) ?? null) : null
    }
    let binding: LiveBinding | null = null
    const session = useSceneSession(() => v, {
      idleMs: 10,
      live: {
        has: (id) => !!textFor(id),
        body: () => binding?.body() ?? null,
        text: () => binding?.live.text ?? null,
      },
    })
    const { body } = await session.load(sc.id)
    const editor = createSceneEditor({
      element: document.createElement('div'),
      markdown: body,
      lang: 'en',
      typography: false,
      onChange: () => session.change(binding?.body() ?? ''),
    })
    made.push(editor)
    binding = new LiveBinding(editor, textFor(sc.id)!)
    const type = (text: string) =>
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, text)
    const settle = () => new Promise((r) => setTimeout(r, 80))
    return { a, b, v, vb, sc, first, sync, type, settle, editor, session }
  }

  it('keeps every word, on the screen and in the one file the scene has', async () => {
    const x = await two()
    x.type(' Nobody spoke.')
    // B drags Harbour below Arrival: both files take a new number. The changes cross.
    await x.vb.move(x.first.id, x.vb.parentOf(x.first.id)!.id, 1)
    x.sync()
    // A goes on typing; its autosave runs before its binder is read again.
    x.type(' The quay was empty.')
    await x.settle()
    x.sync()
    const want = 'The tide went out. Nobody spoke. The quay was empty.'
    expect(x.editor.getText()).toBe(want)
    for (const doc of [x.a, x.b]) {
      const after = await Vault.open(new YDocFs(doc, new MemoryBlobStore()))
      expect(after.scenes().map((n) => n.path.split('/').pop())).toEqual([
        '01 Arrival.md',
        '02 Harbour.md',
      ])
      expect((await after.readScene(x.sc.id)).body).toBe(`${want}\n`)
    }
    // What B types in the scene under its new name reaches A's editor: it is the same text.
    const there = x.vb.node(x.sc.id)!.path
    const t = new YDocFs(x.b, new MemoryBlobStore()).liveText(there)!.text
    t.insert(t.length - 1, ' Then the bell.')
    x.sync()
    await x.settle()
    expect(x.editor.getText()).toBe(`${want} Then the bell.`)
  })
})
