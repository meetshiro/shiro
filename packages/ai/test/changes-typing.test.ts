import { describe, expect, it } from 'vitest'
import { applyOp, newChangeSet, undoChangeSet, type Book, type Op } from '../src'
import { makeBook, sceneId } from './helpers'

// A change by Shiro or an agent lands in a scene the writer is typing in. Landing takes a few
// file calls (the text is read, a snapshot taken, the text saved), and the writer's autosave can
// run between them: what it saved must still be there once the change is in.

const START =
  'Mara reached the harbour as the storm broke.\n\nShe looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.\n\n“You’re late,” Joss said.\n'

function changeSet(...ops: Op[]) {
  const cs = newChangeSet('Change', 'Claude')
  cs.source = 'agent'
  cs.ops.push(...ops)
  cs.opState.push(...ops.map(() => 'waiting' as const))
  return cs
}

/**
 * The open scene's editor, as the app's hook saves it: asked to flush for the second time (the
 * snapshot before the change, taken after the change read the text), its autosave lands a key.
 */
function typing(b: Book, scene: string, typed: (now: string) => string) {
  let asked = 0
  b.hooks = {
    flush: async (id) => {
      if (id !== scene || ++asked !== 2) return
      const now = (await b.vault.readScene(scene)).body
      await b.vault.saveScene(scene, typed(now))
    },
  }
}

describe('a change that lands while the writer types in the scene', () => {
  it('keeps the words the writer’s autosave wrote meanwhile', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    typing(b, id, (now) => `${now.trimEnd()} He did not look up.\n`)
    const cs = changeSet({
      kind: 'text',
      scene: id,
      title: 'The Harbour',
      old: 'the storm broke',
      new: 'the sky split',
      origin: 'assisted',
    })
    expect(await applyOp(b, cs, 0)).toBe('applied')
    const text = (await b.vault.readScene(id)).body
    expect(text).toContain('as the sky split.')
    expect(text).toContain('Joss said. He did not look up.')
  })

  it('keeps them through an insertion, and through the change being undone', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    typing(b, id, (now) => now.replace('grey and empty', 'grey, flat and empty'))
    const cs = changeSet({
      kind: 'insert',
      scene: id,
      title: 'The Harbour',
      before: '“You’re late,” Joss said.',
      after: '',
      text: '\n\nThe gulls had gone inland.',
      origin: 'generated',
    })
    cs.opState[0] = (await applyOp(b, cs, 0)) as 'applied'
    cs.state = 'applied'
    let text = (await b.vault.readScene(id)).body
    expect(text).toContain('The gulls had gone inland.')
    expect(text).toContain('grey, flat and empty')
    // Undone while the writer types on: the insertion goes, the writer's words stay.
    typing(b, id, (now) => now.replace('Mara reached', 'Mara Vey reached'))
    await undoChangeSet(b, cs)
    text = (await b.vault.readScene(id)).body
    expect(text).not.toContain('gulls')
    expect(text).toContain('grey, flat and empty')
    expect(text).toBe(START.replace('grey and empty', 'grey, flat and empty'))
  })
})
