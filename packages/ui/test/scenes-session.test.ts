import { MemoryFs, Vault } from '@shiro/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScenesSession } from '../src/composables/useScenesSession'

async function vaultWithScenes() {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'T',
      type: 'novel',
      language: 'en',
      schema: 1,
    }),
    'Manuscript/01 One/01 Arrival.md': '---\nid: S1\ntype: scene\n---\n\nThe train was late.\n',
    'Manuscript/01 One/02 Inn.md': 'Rain, from another editor.\n',
  })
  return Vault.open(fs)
}

describe('scenes session', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('saves the other scenes when one of them cannot be saved', async () => {
    const v = await vaultWithScenes()
    const s = useScenesSession(() => v)
    const inn = v.scenes()[1]!.id
    await s.load(['S1', inn])
    const real = v.saveSceneMerged.bind(v)
    vi.spyOn(v, 'saveSceneMerged').mockImplementation((id, ...rest) =>
      id === 'S1' ? Promise.reject(new Error('locked')) : real(id, ...rest),
    )
    s.change('S1', 'The train was very late.\n')
    s.change(inn, 'Rain all night.\n')
    await s.flush()
    expect(s.state.value).toBe('error')
    expect((await v.readScene(s.idOf(inn))).body).toBe('Rain all night.\n')
    expect(s.pending().get('S1')).toBe('The train was very late.\n')
  })

  it('saves each changed scene to its own file', async () => {
    const v = await vaultWithScenes()
    const s = useScenesSession(() => v)
    const inn = v.scenes()[1]!.id
    const { bodies } = await s.load(['S1', inn])
    expect([...bodies.values()]).toEqual(['The train was late.\n', 'Rain, from another editor.\n'])
    s.change('S1', 'The train was very late.\n')
    s.change(inn, 'Rain all night.\n')
    await vi.advanceTimersByTimeAsync(300)
    expect(await v.readRecovery('S1')).toBe('The train was very late.\n')
    await vi.advanceTimersByTimeAsync(1000)
    expect(s.state.value).toBe('saved')
    expect((await v.readScene('S1')).body).toBe('The train was very late.\n')
    // The scene without an id got one; later edits follow it.
    const id = s.idOf(inn)
    expect(id).not.toBe(inn)
    expect((await v.readScene(id)).body).toBe('Rain all night.\n')
    s.change(inn, 'Rain until dawn.\n')
    await s.flush()
    expect((await v.readScene(id)).body).toBe('Rain until dawn.\n')
  })

  it('prefers text left by a crash, scene by scene', async () => {
    const v = await vaultWithScenes()
    await v.writeRecovery('S1', 'Words the crash nearly took.\n')
    const s = useScenesSession(() => v)
    const { bodies, recovered } = await s.load(['S1'])
    expect(recovered).toEqual(['S1'])
    expect(bodies.get('S1')).toBe('Words the crash nearly took.\n')
    await s.flush()
    expect((await v.readScene('S1')).body).toBe('Words the crash nearly took.\n')
  })

  it('keeps the text and reports an error when a save fails', async () => {
    const v = await vaultWithScenes()
    const s = useScenesSession(() => v)
    await s.load(['S1'])
    const save = vi.spyOn(v, 'saveSceneMerged').mockRejectedValueOnce(new Error('disk full'))
    s.change('S1', 'Kept.\n')
    await s.flush()
    expect(s.state.value).toBe('error')
    save.mockRestore()
    await s.flush()
    expect(s.state.value).toBe('saved')
    expect((await v.readScene('S1')).body).toBe('Kept.\n')
  })
})

/** Two scenes that have their ids. */
const twoScenes = () =>
  Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({ id: 'P', title: 'T', language: 'en', schema: 1 }),
      'Manuscript/01 One/01 Scene.md': '---\nid: S1\ntype: scene\n---\n\nFirst words.\n',
      'Manuscript/01 One/02 Other.md': '---\nid: S2\ntype: scene\n---\n\nThe other scene.\n',
    }),
  )

describe('the whole book read again while the writer types', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
  })
  afterEach(() => vi.useRealTimers())

  it('keeps what was typed while the files were read', async () => {
    const v = await twoScenes()
    const fs = v.fs as MemoryFs
    const s = useScenesSession(() => v)
    await s.load(['S1', 'S2'])
    // The view is read again (a change from outside, a scene's first save). S2 is slow to read.
    const read = fs.read.bind(fs)
    const spy = vi.spyOn(fs, 'read').mockImplementation(async (p: string) => {
      if (p.endsWith('02 Other.md')) await new Promise((r) => setTimeout(r, 50))
      return read(p)
    })
    const reading = s.load(['S1', 'S2'])
    await vi.advanceTimersByTimeAsync(10)
    // The editor on screen is still the one before: the writer types in it.
    s.change('S1', 'First words. Typed meanwhile.\n')
    await vi.advanceTimersByTimeAsync(100)
    const { bodies } = await reading
    spy.mockRestore()
    // The view makes its editor again from what `load` gave; the writer types on in it.
    expect(bodies.get('S1')).toBe('First words. Typed meanwhile.\n')
    await vi.advanceTimersByTimeAsync(6000)
    s.change('S1', `${bodies.get('S1')!.trimEnd()} And on.\n`)
    await vi.advanceTimersByTimeAsync(6000)
    expect((await v.readScene('S1')).body).toBe('First words. Typed meanwhile. And on.\n')
    expect(bodies.get('S2')).toBe('The other scene.\n')
  })

  /** Reads of the second scene take `ms`: the read of the view spans what happens meanwhile. */
  const slowSecond = (fs: MemoryFs, ms: number) => {
    const read = fs.read.bind(fs)
    return vi.spyOn(fs, 'read').mockImplementation(async (p: string) => {
      if (p.endsWith('02 Other.md')) await new Promise((r) => setTimeout(r, ms))
      return read(p)
    })
  }

  it('keeps what was typed and saved while the files were read', async () => {
    const v = await twoScenes()
    const s = useScenesSession(() => v)
    await s.load(['S1', 'S2'])
    // A long read (a big book on a slow disk): the autosave of what is typed meanwhile runs
    // before it ends, so the text no longer waits when the read is over.
    const spy = slowSecond(v.fs as MemoryFs, 1500)
    const reading = s.load(['S1', 'S2'])
    await vi.advanceTimersByTimeAsync(10)
    s.change('S1', 'First words. Typed meanwhile.\n')
    await vi.advanceTimersByTimeAsync(2000)
    const { bodies } = await reading
    spy.mockRestore()
    expect((await v.readScene('S1')).body).toBe('First words. Typed meanwhile.\n')
    // The new editor is made from the text typed, not from the file as read before its save.
    expect(bodies.get('S1')).toBe('First words. Typed meanwhile.\n')
    s.change('S1', `${bodies.get('S1')!.trimEnd()} And on.\n`)
    await vi.advanceTimersByTimeAsync(6000)
    expect((await v.readScene('S1')).body).toBe('First words. Typed meanwhile. And on.\n')
  })

  it('merges a change made outside into the scene being typed in', async () => {
    const v = await twoScenes()
    const merged: string[] = []
    const s = useScenesSession(() => v, { onMerged: (_id, r) => merged.push(r.body) })
    await s.load(['S1', 'S2'])
    await v.fs.write(
      'Manuscript/01 One/01 Scene.md',
      '---\nid: S1\ntype: scene\n---\n\nFirst words, changed outside.\n',
    )
    // The view is read again for that change, while the writer types in the same scene.
    const spy = slowSecond(v.fs as MemoryFs, 50)
    const reading = s.load(['S1', 'S2'])
    await vi.advanceTimersByTimeAsync(10)
    s.change('S1', 'Typed meanwhile. First words.\n')
    await vi.advanceTimersByTimeAsync(100)
    await reading
    spy.mockRestore()
    await vi.advanceTimersByTimeAsync(6000)
    // Both are in the file: the text typed was measured from the text it was typed in.
    expect((await v.readScene('S1')).body).toBe('Typed meanwhile. First words, changed outside.\n')
    expect(merged).toEqual(['Typed meanwhile. First words, changed outside.\n'])
  })

  it('a flush asked while a save runs ends once the latest text is in the file', async () => {
    const v = await twoScenes()
    const fs = v.fs as MemoryFs
    const write = fs.write.bind(fs)
    vi.spyOn(fs, 'write').mockImplementation(async (p: string, t: string) => {
      await new Promise((r) => setTimeout(r, 20))
      return write(p, t)
    })
    const s = useScenesSession(() => v)
    await s.load(['S1', 'S2'])
    s.change('S1', 'First words. a\n')
    void s.flush()
    await vi.advanceTimersByTimeAsync(5)
    s.change('S1', 'First words. a b\n')
    let seen = ''
    void s.flush()
    void s.flush().then(async () => (seen = `${(await v.readScene('S1')).body}|${s.state.value}`))
    await vi.advanceTimersByTimeAsync(2000)
    expect(seen).toBe('First words. a b\n|saved')
  })

  it('gives a scene’s file text for the editor only once it holds what was typed', async () => {
    const v = await twoScenes()
    const s = useScenesSession(() => v)
    await s.load(['S1', 'S2'])
    s.change('S1', 'First words. x\n')
    // Shiro or an agent sets a detail of the scene: its file is as before, without the letter.
    await v.updateMeta('S1', { status: 'Draft' })
    expect(await s.settled('S1')).toBe('First words. x\n')
    expect((await v.readScene('S1')).body).toBe('First words. x\n')
    expect(v.node('S1')!.meta.status).toBe('Draft')
    // Nothing waits: the file as it is.
    await v.saveScene('S2', 'The other scene, rewritten.\n')
    expect(await s.settled('S2')).toBe('The other scene, rewritten.\n')
  })
})
