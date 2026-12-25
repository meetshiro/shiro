// @vitest-environment happy-dom
// A writer alone in a live cloud scene, with the app's own saves going on around the typing: the
// scene's autosave, and details saved from a panel. The editor follows the scene's shared text,
// so anything a save writes into that text shows under the caret. A save must change nothing the
// writer typed.
import { MemoryBlobStore, Vault, Y, YDocFs } from '@shiro/core'
import type { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { createSceneEditor } from '../src/editor'
import { isLiveRemote, LiveBinding } from '../src/live'

const made: Editor[] = []
afterEach(() => {
  for (const e of made.splice(0)) if (!e.isDestroyed) e.destroy()
})

const tick = () => new Promise((r) => setTimeout(r, 0))

async function scene(body: string) {
  const doc = new Y.Doc()
  const fs = new YDocFs(doc, new MemoryBlobStore())
  const vault = await Vault.create(fs, { title: 'T', language: 'en' })
  const chapter = await vault.createFolder(vault.manuscript.id, 'One')
  const node = await vault.createScene(chapter.id, 'Arrival', undefined, body)
  const live = fs.liveText(node.path)!
  const read = await vault.readScene(node.id)
  const editor = createSceneEditor({
    element: document.createElement('div'),
    markdown: read.body,
    lang: 'en',
    typography: false,
  })
  made.push(editor)
  const binding = new LiveBinding(editor, live)
  // What the binding put in the editor as "from elsewhere". Alone in the book, there is nowhere
  // else: each one is the app changing the text under the writer.
  const fromElsewhere: { before: string; after: string }[] = []
  let was = editor.getText()
  editor.on('transaction', ({ transaction }) => {
    const now = editor.getText()
    if (isLiveRemote(transaction) && now !== was) fromElsewhere.push({ before: was, after: now })
    was = now
  })
  let base = read.body
  const merged: number[] = []
  /** The scene's save as the session asks for it (useSceneSession), at any moment. */
  const save = async () => {
    const body = binding.body()
    const r = await vault.saveSceneMerged(
      node.id,
      body,
      {},
      { base, typing: true, live: live.text },
    )
    base = r.theirs === null ? r.body : body
    if (r.theirs !== null) merged.push(r.conflicts)
  }
  const type = (text: string) => {
    for (const ch of text) editor.view.dispatch(editor.state.tr.insertText(ch))
  }
  editor.commands.focus('end')
  return { vault, node, editor, binding, fromElsewhere, merged, save, type }
}

describe('a live scene’s own saves, the writer alone in the book', () => {
  it('keep what is typed while a save waits its turn', async () => {
    const s = await scene('First paragraph.\n\nSecond one.')
    s.type(' More')
    await s.save()
    s.type(' words')
    // A status set in the details panel is saved first; the scene's save waits behind it, with
    // the text as it was when it was asked.
    const details = s.vault.updateMeta(s.node.id, { status: 'draft' })
    const saved = s.save()
    s.type(' x')
    await tick()
    s.type('y')
    await Promise.all([details, saved])
    expect(s.fromElsewhere).toEqual([])
    expect(s.merged).toEqual([])
    expect(s.editor.getText()).toBe('First paragraph.\n\nSecond one. More words xy')
    expect((await s.vault.readScene(s.node.id)).body).toBe(
      'First paragraph.\n\nSecond one. More words xy\n',
    )
  })

  it.each(Array.from({ length: 25 }, (_x, i) => i + 1))(
    'never change the text under the writer, however they fall among the keys (seed %i)',
    async (seed) => {
      let x = seed
      const r = () => {
        x = (x * 1103515245 + 12345) % 2147483648
        return x / 2147483648
      }
      const s = await scene(
        'First paragraph.\n\nSecond one, with *some* words.\n\n## A heading\n\nThe end.',
      )
      const running: Promise<unknown>[] = []
      let typed = ''
      for (let i = 0; i < 60; i++) {
        const k = r()
        if (k < 0.5) {
          const w = [' rain', ' the', ' x', 'y', ' ', '.', ' Maya'][Math.floor(r() * 7)]!
          s.type(w)
          typed += w
        } else if (k < 0.65) running.push(s.save())
        else if (k < 0.75) running.push(s.vault.updateMeta(s.node.id, { status: `s${i}` }))
        else if (k < 0.9) await tick()
        else await Promise.all(running.splice(0))
      }
      await Promise.all(running)
      await s.save()
      expect(s.fromElsewhere).toEqual([])
      expect(s.merged).toEqual([])
      expect(s.editor.getText()).toBe(
        `First paragraph.\n\nSecond one, with some words.\n\nA heading\n\nThe end.${typed}`,
      )
      // The file holds it too, less the spaces Markdown does not keep at the end of a paragraph.
      const file = (await s.vault.readScene(s.node.id)).body
      expect(file).toContain(`The end.${typed.trimEnd()}`)
    },
  )
})
