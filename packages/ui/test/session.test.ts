import { MemoryFs, Vault } from '@shiro/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emergency } from '../src/composables/emergency'
import { useSceneSession } from '../src/composables/useSceneSession'

async function vaultWithScene() {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'T',
      type: 'novel',
      language: 'en',
      schema: 1,
    }),
    'Manuscript/01 One/01 Scene.md': '---\nid: S1\ntype: scene\n---\n\nFirst words.\n',
    'Manuscript/01 One/02 Other.md': '---\nid: S2\ntype: scene\n---\n\nThe other scene.\n',
  })
  return Vault.open(fs)
}

describe('scene session', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('keeps the text in the app when the disk takes nothing, and gives it back', async () => {
    localStorage.clear()
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    // The drive is gone: neither the save nor the recovery copy can be written.
    const save = vi.spyOn(v, 'saveSceneMerged').mockRejectedValue(new Error('drive gone'))
    const rec = vi.spyOn(v, 'writeRecovery').mockRejectedValue(new Error('drive gone'))
    s.change('Words typed as the drive went.')
    await s.flush()
    await vi.advanceTimersByTimeAsync(0)
    save.mockRestore()
    rec.mockRestore()
    // The app restarts: a new session finds the text and saves it.
    const again = useSceneSession(() => v)
    expect(await again.load('S1')).toEqual({
      body: 'Words typed as the drive went.',
      recovered: true,
    })
    await again.flush()
    expect((await v.readScene('S1')).body.trim()).toBe('Words typed as the drive went.')
    expect([...Object.keys(localStorage)].filter((k) => k.startsWith('shiro.unsaved'))).toEqual([])
    // The file as it was is kept in the snapshots, in case it had changed meanwhile.
    expect((await v.listSnapshots('S1')).some((x) => x.name === 'Before recovered text')).toBe(true)
  })

  it('restores a checkpoint when the renderer disappears before autosave', async () => {
    const v = await vaultWithScene()
    const original = useSceneSession(() => v)
    await original.load('S1')
    original.change('Text typed during a long model download.')
    await vi.advanceTimersByTimeAsync(300)
    expect((await v.readScene('S1')).body.trim()).toBe('First words.')
    // No unload handlers or flush. Losing the web process also loses its timers.
    vi.clearAllTimers()
    const reopened = useSceneSession(() => v)
    expect(await reopened.load('S1')).toEqual({
      body: 'Text typed during a long model download.',
      recovered: true,
    })
    await reopened.flush()
    expect((await v.readScene('S1')).body.trim()).toBe('Text typed during a long model download.')
    expect(await v.readRecovery('S1')).toBeNull()
  })

  it('saves a scene into its own project after another project opens', async () => {
    const make = (text: string) =>
      Vault.open(new MemoryFs({ 'Manuscript/01 Scene.md': `${text}\n` }))
    const a = await make('Project A.')
    const b = await make('Project B.')
    let current = a
    const s = useSceneSession(() => current)
    const id = a.scenes()[0]!.id
    expect(id).toBe(b.scenes()[0]!.id)
    await s.load(id)
    s.change('Project A, edited.')
    current = b
    await s.flush()
    expect((await a.readScene(a.scenes()[0]!.id)).body).toBe('Project A, edited.\n')
    expect((await b.readScene(id)).body).toBe('Project B.\n')
  })

  it('a scene opened while another is still loading never gets the first one’s recovered text', async () => {
    localStorage.clear()
    const v = await vaultWithScene()
    // S1 has text left by a crash.
    await v.writeRecovery('S1', 'Words the crash nearly took, from scene one.\n')
    const s = useSceneSession(() => v)
    // The writer opens S1 and, before it has loaded, S2.
    await Promise.all([s.load('S1'), s.load('S2')])
    expect(s.currentId()).toBe('S2')
    await vi.advanceTimersByTimeAsync(6000)
    expect((await v.readScene('S2')).body).toBe('The other scene.\n')
    // The recovered words went to the scene they were typed in.
    expect((await v.readScene('S1')).body).toBe('Words the crash nearly took, from scene one.\n')
  })

  it('the open scene’s base is its own text, whichever of two loads reads its file last', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    // S1 is slower to read than S2 (a long scene, a slow disk).
    const read = v.fs.read.bind(v.fs)
    vi.spyOn(v.fs, 'read').mockImplementation(async (p: string) => {
      if (p.endsWith('01 Scene.md')) await new Promise((r) => setTimeout(r, 50))
      return read(p)
    })
    const both = Promise.all([s.load('S1'), s.load('S2')])
    await vi.advanceTimersByTimeAsync(200)
    expect((await both).map((x) => x.body)).toEqual(['First words.\n', 'The other scene.\n'])
    expect(s.currentId()).toBe('S2')
    expect(s.base()).toBe('The other scene.\n')
  })

  it('never saves the text of a scene whose save failed into the next scene opened', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    const save = vi.spyOn(v, 'saveSceneMerged').mockRejectedValueOnce(new Error('disk full'))
    s.change('Words of scene one.')
    await s.load('S2')
    save.mockRestore()
    await s.flush()
    expect((await v.readScene('S2')).body.trim()).toBe('The other scene.')
    // Scene one's words were kept, and saved with the next save.
    expect((await v.readScene('S1')).body.trim()).toBe('Words of scene one.')
    expect(s.unsaved()).toBe(false)
  })

  it('gives back the text of a scene left unsaved when it is opened again', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    vi.spyOn(v, 'saveSceneMerged').mockRejectedValue(new Error('disk full'))
    s.change('Words of scene one.')
    await s.load('S2')
    const back = await s.load('S1')
    expect(back).toEqual({ body: 'Words of scene one.', recovered: true })
  })

  it('keeps a recovery copy of text typed while a save was running', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    const real = v.saveSceneMerged.bind(v)
    let release!: () => void
    let started!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const running = new Promise<void>((r) => (started = r))
    vi.spyOn(v, 'saveSceneMerged').mockImplementationOnce(async (...a) => {
      started()
      await gate
      return real(...a)
    })
    s.change('One.')
    const first = s.flush()
    await running
    s.change('One. Two.')
    await vi.advanceTimersByTimeAsync(300)
    release()
    await first
    await vi.advanceTimersByTimeAsync(0)
    // The save of "One." cleared the copy; "One. Two." waits for its own save, safe meanwhile.
    expect(await v.readRecovery('S1')).toBe('One. Two.')
  })

  it('saves a second after typing stops and keeps a recovery copy in between', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    s.change('First words. More.')
    expect(s.state.value).toBe('dirty')
    await vi.advanceTimersByTimeAsync(300)
    expect(await v.readRecovery('S1')).toBe('First words. More.')
    await vi.advanceTimersByTimeAsync(1000)
    expect(s.state.value).toBe('saved')
    expect((await v.readScene('S1')).body.trim()).toBe('First words. More.')
    expect(await v.readRecovery('S1')).toBeNull()
  })

  it('saves at least every five seconds while typing goes on', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    for (let i = 0; i < 12; i++) {
      s.change(`First words.${' x'.repeat(i)}`)
      await vi.advanceTimersByTimeAsync(500)
    }
    expect((await v.readScene('S1')).body).toContain(' x')
  })

  it('prefers text left by a crash and saves it', async () => {
    const v = await vaultWithScene()
    await v.writeRecovery('S1', 'Words the crash nearly took.')
    const s = useSceneSession(() => v)
    const { body, recovered } = await s.load('S1')
    expect(recovered).toBe(true)
    expect(body).toBe('Words the crash nearly took.')
    await s.flush()
    expect((await v.readScene('S1')).body.trim()).toBe('Words the crash nearly took.')
  })

  it('keeps the text and reports an error when a save fails', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    const write = vi.spyOn(v, 'saveSceneMerged').mockRejectedValueOnce(new Error('disk full'))
    s.change('Unsaved.')
    await s.flush()
    expect(s.state.value).toBe('error')
    write.mockRestore()
    await s.flush()
    expect(s.state.value).toBe('saved')
    expect((await v.readScene('S1')).body.trim()).toBe('Unsaved.')
  })

  it('tries a failed save again on its own', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    vi.spyOn(v, 'saveSceneMerged').mockRejectedValueOnce(new Error('offline'))
    s.change('Typed while offline.')
    await s.flush()
    expect(s.state.value).toBe('error')
    await vi.advanceTimersByTimeAsync(2100)
    expect(s.state.value).toBe('saved')
    expect((await v.readScene('S1')).body.trim()).toBe('Typed while offline.')
  })

  it('never saves over a file the editor could not hold', async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    s.block('lost words')
    s.change('')
    await s.flush()
    expect(s.state.value).toBe('blocked')
    expect((await v.readScene('S1')).body.trim()).toBe('First words.')
  })

  it('takes a snapshot before a save that cuts most of a scene', async () => {
    const long = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ')
    const v = await vaultWithScene()
    await v.saveScene('S1', long)
    const s = useSceneSession(() => v)
    await s.load('S1')
    s.change('Short now.')
    await s.flush()
    const snaps = await v.listSnapshots('S1')
    expect(snaps.map((x) => x.name)).toContain('Before a large cut')
    expect(await v.readSnapshot(snaps[0]!)).toContain('word39')
  })

  it('merges changes made elsewhere since the scene was opened', async () => {
    const v = await vaultWithScene()
    await v.saveScene('S1', 'One sentence. Two sentence.')
    const s = useSceneSession(() => v)
    const merged: string[] = []
    const t = useSceneSession(() => v, { onMerged: (_id, r) => merged.push(r.body) })
    await t.load('S1')
    // Someone else changes the end while this session holds the scene open.
    await s.load('S1')
    s.change('One sentence. Two sentences, then three.')
    await s.flush()
    t.change('Only one sentence. Two sentence.')
    await t.flush()
    expect((await v.readScene('S1')).body.trim()).toBe(
      'Only one sentence. Two sentences, then three.',
    )
    expect(merged).toHaveLength(1)
  })

  it("holds saves while paused and saves the writer's text on resume", async () => {
    const v = await vaultWithScene()
    const s = useSceneSession(() => v)
    await s.load('S1')
    s.change('Mine.')
    s.pause()
    await vi.advanceTimersByTimeAsync(6000)
    expect((await v.readScene('S1')).body.trim()).toBe('First words.')
    await v.saveScene('S1', 'Theirs.')
    await s.resume({ base: 'Theirs.\n' })
    expect((await v.readScene('S1')).body.trim()).toBe('Mine.')
  })
})

describe('text kept in the app by another window', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
  })
  afterEach(() => vi.useRealTimers())

  it('is cleared once this window has saved it, and does not put the scene back', async () => {
    const v = await vaultWithScene()
    // This window has been open a while: it has looked at what earlier sessions left.
    emergency.clear(v, 'S2')
    // Another window on the same project could write neither the file nor the recovery copy,
    // kept the text in the app's storage, and was closed.
    localStorage.setItem('shiro.unsaved:P:S1', 'First words. Typed in the other window.\n')
    const s = useSceneSession(() => v)
    expect((await s.load('S1')).recovered).toBe(true)
    await s.flush()
    expect((await v.readScene('S1')).body).toBe('First words. Typed in the other window.\n')
    // The writer goes on, in this window, leaves the scene and comes back.
    s.change('First words. Typed in the other window. And a whole new page.\n')
    await s.flush()
    await s.load('S2')
    expect(await s.load('S1')).toEqual({
      body: 'First words. Typed in the other window. And a whole new page.\n',
      recovered: false,
    })
    expect(localStorage.getItem('shiro.unsaved:P:S1')).toBeNull()
  })
})

/**
 * The desktop's file system (TauriFs): every call is a task of its own, and calls are answered in
 * the order they were made. A key can be pressed between any two of them.
 */
function asOnDesktop(fs: MemoryFs, ms = 2): MemoryFs {
  let queue: Promise<unknown> = Promise.resolve()
  for (const k of ['read', 'write', 'exists', 'list', 'mkdir', 'remove', 'rename'] as const) {
    const real = (fs[k] as (...a: unknown[]) => Promise<unknown>).bind(fs)
    ;(fs as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => {
      const run = queue.then(() => new Promise((r) => setTimeout(r, ms))).then(() => real(...a))
      queue = run.catch(() => undefined)
      return run
    }
  }
  return fs
}

/** A project on the desktop, with scene S1 (and S2) and a session on S1. */
async function onDesktop(first = 'First words.') {
  const fs = asOnDesktop(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({ id: 'P', title: 'T', language: 'en', schema: 1 }),
      'Manuscript/01 One/01 Scene.md': `---\nid: S1\ntype: scene\n---\n\n${first}\n`,
      'Manuscript/01 One/02 Other.md': '---\nid: S2\ntype: scene\n---\n\nThe other scene.\n',
    }),
  )
  const opening = Vault.open(fs)
  await vi.advanceTimersByTimeAsync(500)
  const v = await opening
  const merged: string[] = []
  const s = useSceneSession(() => v, { onMerged: (_id, r) => merged.push(r.body) })
  const loading = s.load('S1')
  await vi.advanceTimersByTimeAsync(100)
  await loading
  /** The file's text now, read past the queue of calls. */
  const file = (id: string) => {
    const path = v.node(id)!.path
    return (fs as MemoryFs).files.get(path)!.text.replace(/^---\n[\s\S]*?\n---\n\n/, '')
  }
  return { v, s, file, merged }
}

describe('scene session on the desktop, where every file call takes a moment', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
  })
  afterEach(() => vi.useRealTimers())

  it('a key typed in the scene being left, while the next is read, is saved to its own scene', async () => {
    const { v, s, file } = await onDesktop()
    const next = s.load('S2')
    // The file of S2 is being read: the editor on screen is still S1's.
    await vi.advanceTimersByTimeAsync(1)
    expect(s.currentId()).toBe('S1')
    s.change('First words. x\n')
    await vi.advanceTimersByTimeAsync(100)
    expect(await next).toEqual({ body: 'The other scene.\n', recovered: false })
    expect(s.currentId()).toBe('S2')
    await vi.advanceTimersByTimeAsync(6000)
    expect(file('S2')).toBe('The other scene.\n')
    expect(file('S1')).toBe('First words. x\n')
    expect(s.unsaved()).toBe(false)
    expect(v.node('S1')!.words).toBe(3)
  })

  it('a flush asked while a save runs ends once the latest text is in the file', async () => {
    const { s, file } = await onDesktop('Start.')
    s.change('Start. a\n')
    void s.flush()
    await vi.advanceTimersByTimeAsync(5)
    s.change('Start. a b\n')
    let seen = ''
    // Two callers at once (the autosave's timer, and a view that reads the file next).
    void s.flush()
    void s.flush().then(() => (seen = `${file('S1')}|${s.state.value}`))
    await vi.advanceTimersByTimeAsync(500)
    expect(seen).toBe('Start. a b\n|saved')
  })

  it('knows its own save in the file, while it runs and after, from a change made outside', async () => {
    const { s } = await onDesktop('Start.')
    expect(s.own('Start.\n')).toBe(true)
    expect(s.own('Start. a\n')).toBe(false)
    s.change('Start. a\n')
    const saved = s.flush()
    // The save is under way and the writer types on: the file may hold its text already.
    await vi.advanceTimersByTimeAsync(3)
    s.change('Start. a b\n')
    expect(s.state.value).toBe('dirty')
    expect(s.own('Start. a\n')).toBe(true)
    expect(s.own('Start, changed elsewhere.\n')).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    await saved
    expect(s.own('Start. a\n')).toBe(true)
    expect(s.own('Start.\n')).toBe(false)
  })

  describe('the file’s text for the editor, after Shiro or an agent wrote the scene', () => {
    it('holds what the writer typed and had not saved: a detail was set', async () => {
      const { v, s, file, merged } = await onDesktop('The ferry was late.')
      s.change('The ferry was late. x\n')
      await vi.advanceTimersByTimeAsync(200)
      // The agent sets the status: the file's text is as before, without the letter.
      const set = v.updateMeta('S1', { status: 'Draft' })
      await vi.advanceTimersByTimeAsync(100)
      await set
      expect(file('S1')).toBe('The ferry was late.\n')
      const settled = s.settled()
      await vi.advanceTimersByTimeAsync(300)
      // What the editor is shown is the text with the letter, never the file from before it.
      expect(await settled).toBe('The ferry was late. x\n')
      expect(file('S1')).toBe('The ferry was late. x\n')
      expect(v.node('S1')!.meta.status).toBe('Draft')
      expect(merged).toEqual([])
      expect(s.pending()).toBeNull()
    })

    it('holds both when the agent changed the text as a key was typed', async () => {
      const { v, s, file, merged } = await onDesktop('The ferry was late. Nobody waited.')
      // The agent's edit, made on the text as saved; the writer's key lands meanwhile.
      const edit = v.saveScene('S1', 'The ferry was gone. Nobody waited.\n')
      s.change('The ferry was late. Nobody waited. x\n')
      await vi.advanceTimersByTimeAsync(100)
      await edit
      const settled = s.settled()
      await vi.advanceTimersByTimeAsync(300)
      expect(await settled).toBe('The ferry was gone. Nobody waited. x\n')
      expect(file('S1')).toBe('The ferry was gone. Nobody waited. x\n')
      expect(merged).toEqual(['The ferry was gone. Nobody waited. x\n'])
    })

    it('is the file as it is when nothing waits', async () => {
      const { v, s } = await onDesktop('The ferry was late.')
      const edit = v.saveScene('S1', 'The ferry was gone.\n')
      await vi.advanceTimersByTimeAsync(100)
      await edit
      const settled = s.settled()
      await vi.advanceTimersByTimeAsync(100)
      expect(await settled).toBe('The ferry was gone.\n')
    })

    it('is not told while the writer’s text cannot be saved: the editor keeps it', async () => {
      const { v, s } = await onDesktop('The ferry was late.')
      s.change('The ferry was late. x\n')
      s.pause()
      const set = v.updateMeta('S1', { status: 'Draft' })
      await vi.advanceTimersByTimeAsync(100)
      await set
      const settled = s.settled()
      await vi.advanceTimersByTimeAsync(300)
      expect(await settled).toBeNull()
      expect(s.pending()).toBe('The ferry was late. x\n')
    })
  })
})
