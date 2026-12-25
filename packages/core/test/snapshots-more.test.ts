import { describe, expect, it } from 'vitest'
import { MemoryFs, Vault } from '../src'

async function vault() {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'T',
      type: 'novel',
      language: 'en',
      schema: 1,
    }),
    'Manuscript/01 One/01 Scene.md': '---\nid: S1\ntype: scene\n---\n\nWords.\n',
  })
  return Vault.open(fs)
}

describe('snapshots', () => {
  it('follow a note that had no id when its first save gives it one', async () => {
    const fs = new MemoryFs({ 'Notes/Ideas.md': 'Joss reads the letter.\n' })
    const v = await Vault.open(fs)
    const was = 'path:Notes/Ideas.md'
    await v.takeSnapshot(was, 'First change of the day', new Date(), { auto: true })
    await v.saveScene(was, 'Joss reads the letter aloud.')
    const id = v.documents().find((n) => n.path === 'Notes/Ideas.md')!.id
    expect(id).not.toBe(was)
    expect((await v.listSnapshots(id)).map((s) => s.name)).toEqual(['First change of the day'])
  })

  it('can be renamed, pinned and deleted', async () => {
    const v = await vault()
    const s = await v.takeSnapshot('S1', 'First')
    const r = await v.renameSnapshot('S1', s, 'Before beta readers')
    await v.pinSnapshot('S1', r, true)
    const [listed] = await v.listSnapshots('S1')
    expect(listed!.name).toBe('Before beta readers')
    expect(listed!.pinned).toBe(true)
    expect(listed!.at).toBe(s.at)
    await v.deleteSnapshot('S1', listed!)
    expect(await v.listSnapshots('S1')).toEqual([])
  })

  it('thins automatic snapshots, keeping named and pinned ones', async () => {
    const v = await vault()
    const now = new Date('2026-10-31T12:00:00Z')
    const day = 24 * 3600 * 1000
    for (let i = 0; i < 6; i++)
      await v.takeSnapshot('S1', 'Auto', new Date(now.getTime() - 3 * day - i * 3600 * 1000), {
        auto: true,
      })
    await v.takeSnapshot('S1', 'Mine', new Date(now.getTime() - 3 * day))
    await v.thinSnapshots('S1', now)
    const list = await v.listSnapshots('S1')
    expect(list.filter((s) => s.auto)).toHaveLength(1)
    expect(list.some((s) => s.name === 'Mine')).toBe(true)
  })

  it('keeps the editor’s text before a large change', async () => {
    const v = await vault()
    const s = await v.snapshotText('S1', 'Unsaved words.', 'Before Shiro')
    expect(await v.readSnapshot(s)).toBe('Unsaved words.')
    expect((await v.listSnapshots('S1'))[0]!.auto).toBe(true)
  })
})

describe('images no scene uses', () => {
  it('lists the files under assets/images that nothing refers to', async () => {
    const { unusedImages } = await import('../src/compile/images')
    const v = await vault()
    await v.fs.mkdir('assets/images')
    await v.fs.writeBytes('assets/images/used.png', new Uint8Array([1]))
    await v.fs.writeBytes('assets/images/gone.png', new Uint8Array([1]))
    await v.saveScene('S1', '![A boat](assets/images/used.png)\n')
    expect(await unusedImages(v)).toEqual(['assets/images/gone.png'])
  })
})
