// Ways a vault could lose or replace a writer's text without being asked to.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryFs, Vault } from '../src'

describe('a new item never takes the place of one that is there', () => {
  it('a new scene after one was trashed, with the title of the scene left', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1', undefined, { auto: true })
    const first = await v.createScene(ch.id, 'Opening', undefined, 'An opening I will cut.\n')
    const second = await v.createScene(ch.id, v.newSceneTitle())
    await v.saveScene(second.id, 'Three thousand words written over a month.\n')
    expect(v.node(second.id)!.path).toBe('Manuscript/01 Chapter 1/02 New scene.md')
    await v.trash(first.id)
    const third = await v.createScene(ch.id, v.newSceneTitle())
    expect(third.path).toBe('Manuscript/01 Chapter 1/03 New scene.md')
    expect(await fs.read('Manuscript/01 Chapter 1/02 New scene.md')).toContain(
      'Three thousand words',
    )
    // And the same once the project was closed and opened again.
    const again = await Vault.open(fs)
    await again.trash(third.id)
    const fourth = await again.createScene(again.manuscript.children[0]!.id, again.newSceneTitle())
    expect(fourth.path).not.toBe(again.node(second.id)!.path)
    expect(again.bodyOf(second.id)).toContain('Three thousand words')
  })

  it('a new chapter after one was trashed, with the name of a chapter left', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const a = await v.createFolder(v.manuscript.id, 'Prologue')
    const b = await v.createFolder(v.manuscript.id, 'Interlude')
    const s = await v.createScene(b.id, 'Night', undefined, 'The interlude, written.\n')
    await v.trash(a.id)
    const c = await v.createFolder(v.manuscript.id, 'Interlude')
    expect(c.path).not.toBe(b.path)
    // Trashing the new, empty chapter leaves the written one where it is.
    await v.trash(c.id)
    expect(await fs.read(v.node(s.id)!.path)).toContain('The interlude, written.')
  })

  it('a new note with the name of another, and a file the binder does not show', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const n1 = await v.createScene(v.notes.id, 'Untitled', undefined, 'First idea.\n')
    const n2 = await v.createScene(
      v.notes.id,
      'Untitled',
      undefined,
      'Second idea, the good one.\n',
    )
    await v.trash(n1.id)
    await v.createScene(v.notes.id, 'Untitled')
    expect(await fs.read(n2.path)).toContain('the good one')
    // A file put there by another program since the project was read.
    await fs.write('Notes/04 Plan.md', 'Written in another app.\n')
    const plan = await v.createScene(v.notes.id, 'Plan')
    expect(plan.path).toBe('Notes/04 Plan (2).md')
    expect(plan.title).toBe('Plan (2)')
    expect(await fs.read('Notes/04 Plan.md')).toBe('Written in another app.\n')
  })

  it('without numbers on the files, a second item of the same name gets a number', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    await v.saveProject({ prefixes: false })
    const one = await v.createScene(v.manuscript.id, 'Draft', undefined, 'The first draft.\n')
    const two = await v.createScene(v.manuscript.id, 'Draft')
    expect([one.path, two.path]).toEqual(['Manuscript/Draft.md', 'Manuscript/Draft (2).md'])
    expect(await fs.read(one.path)).toContain('The first draft.')
  })
})

describe('saves of one scene made at the same moment', () => {
  it('a text save and a status save keep the text and the status', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One', undefined, 'Old text.\n')
    const typed = 'Old text. And a new sentence the writer typed.\n'
    await Promise.all([
      v.updateMeta(s.id, { status: 'Done' }),
      v.saveSceneMerged(s.id, typed, {}, { base: 'Old text.\n', typing: true }),
    ])
    const file = await fs.read(v.node(s.id)!.path)
    expect(file).toContain('And a new sentence the writer typed.')
    expect(file).toContain('status: Done')
    // The editor's next save finds the text it saved: nothing of it is merged away.
    const more = `${typed.trimEnd()} More.\n`
    const r = await v.saveSceneMerged(s.id, more, {}, { base: typed, typing: true })
    expect(r.body).toBe(more)
    expect(r.theirs).toBeNull()
  })

  it('two saves of details keep both', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One', undefined, 'Old text.')
    await Promise.all([v.updateMeta(s.id, { label: 'Red' }), v.updateMeta(s.id, { pov: 'Mara' })])
    const file = await fs.read(v.node(s.id)!.path)
    expect(file).toContain('label: Red')
    expect(file).toContain('pov: Mara')
  })

  it('a save that fails does not hold up the ones after it', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One', undefined, 'Old text.')
    const failed = v.saveScene('no such scene', 'x')
    const saved = v.saveScene(s.id, 'New text.')
    await expect(failed).rejects.toThrow('Unknown binder item')
    await saved
    expect(v.bodyOf(s.id)).toBe('New text.\n')
  })
})

describe('a scene file copied outside Shiro', () => {
  async function book() {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'Harbour', undefined, 'The harbour.\n')
    await v.takeSnapshot(s.id, 'Draft one')
    return { fs, v, s, path: v.node(s.id)!.path }
  }
  const at = (v: Vault, path: string) => [...v.documents()].find((n) => n.path === path)!

  it('keeps the scene’s id, and its snapshots, on the file the writer had', async () => {
    const { fs, s, path } = await book()
    // Duplicated in the file manager: the same text, the same time, " copy" in the name.
    const copy = path.replace('.md', ' copy.md')
    await fs.write(copy, await fs.read(path))
    fs.files.get(copy)!.mtime = fs.files.get(path)!.mtime
    const v = await Vault.open(fs)
    expect(at(v, path).id).toBe(s.id)
    expect(at(v, copy).id).not.toBe(s.id)
    expect(await v.listSnapshots(s.id)).toHaveLength(1)
    expect(await fs.read(copy)).not.toContain(s.id)
  })

  it('keeps it there when the writer went on writing after making a safety copy', async () => {
    const { fs, v: before, s, path } = await book()
    await fs.write('Manuscript/Harbour backup.md', await fs.read(path))
    await before.saveScene(s.id, 'The harbour. More words, written after the copy.\n')
    const v = await Vault.open(fs)
    expect(at(v, path).id).toBe(s.id)
    expect((await v.readScene(s.id)).body).toContain('written after the copy')
  })

  it('keeps it there when the copy appears while the project is open, whatever its name', async () => {
    const { fs, v, s, path } = await book()
    await fs.write('Manuscript/00 Bay.md', await fs.read(path))
    await v.saveScene(s.id, 'The harbour. And more.\n')
    await v.scan()
    expect(at(v, path).id).toBe(s.id)
    expect(at(v, 'Manuscript/00 Bay.md').id).not.toBe(s.id)
  })

  it('takes the newer file as the copy when the names say nothing', async () => {
    const { fs, s, path } = await book()
    await fs.write('Manuscript/00 Bay.md', await fs.read(path))
    const v = await Vault.open(fs)
    expect(at(v, path).id).toBe(s.id)
    expect(at(v, 'Manuscript/00 Bay.md').id).not.toBe(s.id)
  })
})

describe('a setting of the project saved from two windows or devices', () => {
  const PROJECT = '.shiro/project.json'
  const file = async (fs: MemoryFs) => JSON.parse(await fs.read(PROJECT)) as Record<string, unknown>

  it('keeps the one saved elsewhere when this window saves another', async () => {
    const fs = new MemoryFs()
    const one = await Vault.create(fs, { title: 'Low Water', language: 'en' })
    const two = await Vault.open(fs)
    // Window one: the book's description. Window two, which read the project before: a goal.
    await one.saveProject({ publish: { description: 'A town waits for a tide.' } })
    await two.saveProject({ goals: { daily: 500 } })
    expect(await file(fs)).toMatchObject({
      publish: { description: 'A town waits for a tide.' },
      goals: { daily: 500 },
    })
    // Window two now knows the description too.
    expect(two.project.publish).toEqual({ description: 'A town waits for a tide.' })
  })

  it('keeps every setting saved at the same time in one window, and has them at once', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'Low Water', language: 'en' })
    const saves = [v.saveProject({ goals: { daily: 500 } }), v.saveProject({ trashDays: 7 })]
    expect(v.project).toMatchObject({ goals: { daily: 500 }, trashDays: 7 })
    await Promise.all(saves)
    expect(v.project).toMatchObject({ goals: { daily: 500 }, trashDays: 7 })
    expect(await file(fs)).toMatchObject({ goals: { daily: 500 }, trashDays: 7 })
  })

  it('takes a setting off, and goes on after a save that failed', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'Low Water', language: 'en' })
    await v.saveProject({ goals: { daily: 500 } })
    await v.saveProject({ goals: undefined })
    expect('goals' in (await file(fs))).toBe(false)
    const write = fs.write.bind(fs)
    fs.write = async () => {
      throw new Error('EBUSY')
    }
    await expect(v.saveProject({ trashDays: 7 })).rejects.toThrow('EBUSY')
    fs.write = write
    await v.saveProject({ trashDays: 9 })
    expect(await file(fs)).toMatchObject({ trashDays: 9 })
  })
})

describe('renaming and moving', () => {
  it('changes only the capitals of a title on a disk that takes them for the same name', async () => {
    // A Mac or Windows disk: a name exists whatever its capitals.
    class Insensitive extends MemoryFs {
      override async exists(path: string): Promise<boolean> {
        const want = path.toLowerCase()
        const same = (p: string) => p.toLowerCase() === want
        return [...this.files.keys()].some(same) || [...this.dirs].some(same)
      }
    }
    const fs = new Insensitive()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'part one')
    const s = await v.createScene(ch.id, 'the harbour', undefined, 'Text.\n')
    await v.rename(s.id, 'The Harbour')
    expect(v.node(s.id)).toMatchObject({
      title: 'The Harbour',
      path: `${ch.path}/01 The Harbour.md`,
    })
    await v.rename(ch.id, 'Part One')
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['Part One'])
    expect((await v.readScene(s.id)).body).toBe('Text.\n')
  })

  it('keeps the text of a scene without an id for export and search after it is moved', async () => {
    const fs = new MemoryFs({
      'Manuscript/01 One.md': 'The first scene of a plain Markdown folder.\n',
      'Manuscript/02 Two.md': 'The second scene.\n',
    })
    const v = await Vault.open(fs, 'Plain')
    const [, two] = v.scenes()
    await v.move(two!.id, v.manuscript.id, 0)
    const again = v.scenes()
    expect(again.map((s) => s.title)).toEqual(['Two', 'One'])
    expect(v.bodyOf(again[0]!.id)).toContain('second scene')
    expect(v.bodyOf(again[1]!.id)).toContain('first scene')
  })
})

describe('a list file that can no longer be read', () => {
  const kept = (fs: MemoryFs, words: string) =>
    [...fs.files.values()].some((f) => f.text.includes(words))

  it('is set aside before the next passage cut to the stash writes over it', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const items = [0, 1, 2].map((i) => ({
      id: `id${i}`,
      text: `A passage I cut and want to keep, number ${i}.`,
      at: '2026-01-01T00:00:00.000Z',
    }))
    // Cut short: a sync stopped half-way.
    await fs.write('.shiro/stash.json', JSON.stringify(items, null, 2).slice(0, -3))
    const list = await v.readStash()
    expect(list).toEqual([])
    await v.saveStash([{ id: 'new', text: 'One more passage.', at: '2026-01-02T00:00:00.000Z' }])
    expect(await v.readStash()).toHaveLength(1)
    expect(kept(fs, 'number 0')).toBe(true)
    expect([...fs.files.keys()].filter((p) => p.includes('stash.json.broken-'))).toHaveLength(1)
  })

  it('is set aside for bookmarks too, and a good file is read as before', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    await fs.write('.shiro/bookmarks.json', '[{"id":"S1","kind":"scene","title":"The Harbour"')
    expect(await v.readBookmarks()).toEqual([])
    expect(kept(fs, 'The Harbour')).toBe(true)
    await v.saveStash([{ id: 'a', text: 'Kept.', at: '2026-01-02T00:00:00.000Z' }])
    expect((await (await Vault.open(fs)).readStash()).map((x) => x.text)).toEqual(['Kept.'])
  })
})

describe('a text saved without a final line break (a note card)', () => {
  it('saves again without a conflict, and is not handed back changed', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One')
    const start = (await v.readScene(s.id)).body
    const first = await v.saveSceneMerged(
      s.id,
      'First sentence.',
      {},
      { base: start, typing: true },
    )
    expect(first.conflicts).toBe(0)
    // The card's own last text is its base: nobody else touched the file.
    const second = await v.saveSceneMerged(
      s.id,
      'A word first. First sentence. Second sentence.',
      {},
      { base: 'First sentence.', typing: true },
    )
    expect(second).toMatchObject({
      conflicts: 0,
      theirs: null,
      body: 'A word first. First sentence. Second sentence.',
    })
    expect((await v.readScene(s.id)).body).toBe('A word first. First sentence. Second sentence.\n')
  })

  it('still merges a change made elsewhere', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One', undefined, 'One.\n\nTwo.\n')
    const other = await Vault.open(fs)
    await other.saveScene(s.id, 'One.\n\nTwo, changed elsewhere.\n')
    const r = await v.saveSceneMerged(
      s.id,
      'One, changed here.\n\nTwo.',
      {},
      { base: 'One.\n\nTwo.' },
    )
    expect(r.theirs).not.toBeNull()
    expect((await v.readScene(s.id)).body).toBe('One, changed here.\n\nTwo, changed elsewhere.\n')
  })
})

describe('the binder read again while a scene is saved (a watcher event during the autosave)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  /** The desktop's file system: every call is a task of its own, answered in the order made. */
  function asOnDesktop(fs: MemoryFs, ms = 1): MemoryFs {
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
  async function open(scene: string) {
    const seed: Record<string, string> = {
      '.shiro/project.json': JSON.stringify({ id: 'P', title: 'T', language: 'en', schema: 1 }),
      'Manuscript/01 One/01 Scene.md': scene,
    }
    for (let i = 0; i < 40; i++)
      seed[`Notes/Note ${i}.md`] = `---\nid: N${i}\ntype: note\n---\n\nnote\n`
    const opening = Vault.open(asOnDesktop(new MemoryFs(seed)))
    await vi.advanceTimersByTimeAsync(2000)
    return opening
  }

  it('keeps the scene’s word count, and counts the day’s words once', async () => {
    const v = await open('---\nid: S1\ntype: scene\n---\n\none two three\n')
    const scanning = v.scan()
    // The manuscript is read; the notes are not yet.
    await vi.advanceTimersByTimeAsync(8)
    const saving = v.saveScene('S1', 'one two three four five\n')
    await vi.advanceTimersByTimeAsync(3000)
    await Promise.all([scanning, saving])
    expect(v.node('S1')!.words).toBe(5)
    expect(v.parentOf('S1')!.words).toBe(5)
    const next = v.saveScene('S1', 'one two three four five six\n')
    await vi.advanceTimersByTimeAsync(3000)
    await next
    const stats = v.dayStats()
    await vi.advanceTimersByTimeAsync(1000)
    expect(Object.values(await stats)[0]?.added).toBe(3)
  })

  it('lists a file by the id its first save gave it', async () => {
    const v = await open('Rain, from another editor.\n')
    const was = v.scenes()[0]!.id
    const scanning = v.scan()
    await vi.advanceTimersByTimeAsync(8)
    const saving = v.saveScene(was, 'Rain, from another editor. And more.\n')
    await vi.advanceTimersByTimeAsync(3000)
    const [, node] = await Promise.all([scanning, saving])
    expect(v.scenes().map((s) => s.id)).toEqual([node.id])
    expect(v.node(node.id)?.path).toBe('Manuscript/01 One/01 Scene.md')
  })
})
