import { describe, expect, it } from 'vitest'
import {
  HISTORY_DIR,
  historyItems,
  historyWords,
  mergeScenes,
  MemoryFs,
  replaceAllInVault,
  splitScene,
  undoHistory,
  Vault,
} from '../src'

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

async function sample() {
  const fs = new MemoryFs({
    'Manuscript/01 Arrival/01 The Harbour.md': scene('A1', 'Mara reached the harbour.'),
    'Manuscript/01 Arrival/02 The Storm.md': scene('A2', 'Rain came in sideways.'),
    'Manuscript/02 Departure/01 Low Tide.md': scene('B1', 'The tide went out.'),
  })
  const v = await Vault.open(fs)
  v.history.enabled = true
  let t = Date.parse('2026-11-01T10:00:00Z')
  v.history.clock = () => new Date(t)
  const tick = (ms: number) => (t += ms)
  return { fs, v, tick }
}

const body = async (v: Vault, id: string) => (await v.readScene(id)).body

describe('text spans', () => {
  it('rebuilds the text before and after each change', async () => {
    const { v, tick } = await sample()
    for (const text of ['', 'new', 'Mara ran.', 'Mara ran fast.', 'aaa', 'aaaa', 'At the end']) {
      const was = await body(v, 'A1')
      tick(60 * 60_000)
      await v.saveScene('A1', text)
      const [e] = await v.history.list()
      expect(await v.history.texts(e!.ops[0] as never)).toEqual({
        before: was,
        after: await body(v, 'A1'),
      })
    }
  })
})

describe('project history', () => {
  it('records nothing until the app turns it on', async () => {
    const fs = new MemoryFs({ 'Manuscript/01 A.md': scene('A', 'x') })
    const v = await Vault.open(fs)
    await v.saveScene('A', 'y')
    expect(await v.history.list()).toEqual([])
    expect(await fs.list(HISTORY_DIR)).toEqual([])
  })

  it('keeps a stretch of typing in one scene as one entry, and starts another after a pause', async () => {
    const { v, tick } = await sample()
    await v.saveScene('A1', 'Mara reached the harbour at dawn.', {}, { typing: true })
    tick(30_000)
    await v.saveScene('A1', 'Mara reached the harbour at dawn. Gulls.', {}, { typing: true })
    let list = await v.history.list()
    expect(list).toHaveLength(1)
    expect(list[0]!.ops).toHaveLength(1)
    expect(historyWords(list[0]!)).toBe(3)
    tick(6 * 60_000)
    await v.saveScene('A1', 'Mara reached the harbour at dawn. Gulls cried.', {}, { typing: true })
    list = await v.history.list()
    expect(list).toHaveLength(2)
    // Another scene is another entry.
    await v.saveScene('A2', 'Rain.', {}, { typing: true })
    expect(await v.history.list()).toHaveLength(3)
  })

  it('drops a stretch whose typing cancelled out', async () => {
    const { v } = await sample()
    await v.saveScene('A1', 'Mara reached the harbour!', {}, { typing: true })
    await v.saveScene('A1', 'Mara reached the harbour.', {}, { typing: true })
    expect(await v.history.list()).toEqual([])
  })

  it('undoes an old edit and keeps what was written after it', async () => {
    const { v, tick } = await sample()
    await v.saveScene('A1', 'Mara reached the old harbour.', {}, { typing: true })
    const [first] = await v.history.list()
    tick(10 * 60_000)
    await v.saveScene('A1', 'Mara reached the old harbour. Night fell.', {}, { typing: true })
    const r = await undoHistory(v, first!.id)
    expect(r).toMatchObject({ undone: 1, kept: 0, missing: 0 })
    expect(await body(v, 'A1')).toBe('Mara reached the harbour. Night fell.\n')
    const list = await v.history.list()
    expect(list.find((e) => e.id === first!.id)?.undoneBy).toBe(r.entry!.id)
    expect(list[0]).toMatchObject({ what: 'undo', undoes: first!.id })
  })

  it('redoes by undoing the undo', async () => {
    const { v } = await sample()
    await v.saveScene('A2', 'Rain came in sideways, cold.')
    const [e] = await v.history.list()
    const undo = await undoHistory(v, e!.id)
    expect(await body(v, 'A2')).toBe('Rain came in sideways.\n')
    await undoHistory(v, undo.entry!.id)
    expect(await body(v, 'A2')).toBe('Rain came in sideways, cold.\n')
    const again = await v.history.get(e!.id)
    expect(again?.undoneBy).toBeUndefined()
    await expect(undoHistory(v, undo.entry!.id)).rejects.toThrow(/Already undone/)
  })

  it('leaves a passage changed again since as it is', async () => {
    const { v } = await sample()
    await v.saveScene('B1', 'The tide went out fast.')
    const [e] = await v.history.list()
    await v.saveScene('B1', 'The tide went out slowly.')
    const r = await undoHistory(v, e!.id)
    expect(r.undone + r.kept).toBe(1)
    expect(await body(v, 'B1')).toBe('The tide went out slowly.\n')
  })

  it('undoes a move, a rename and an arrangement', async () => {
    const { v } = await sample()
    const departure = v.manuscript.children[1]!.id
    await v.move('A2', departure, 0)
    await v.rename('B1', 'Ebb')
    const arrival = v.manuscript.children[0]!.id
    expect(v.parentOf('A2')?.id).toBe(departure)
    const [rename, move] = await v.history.list()
    expect(rename!.ops[0]).toMatchObject({ kind: 'rename', before: 'Low Tide', after: 'Ebb' })
    await undoHistory(v, move!.id)
    expect(v.parentOf('A2')?.id).toBe(arrival)
    expect(v.parentOf('A2')!.children.map((c) => c.id)).toEqual(['A1', 'A2'])
    await undoHistory(v, rename!.id)
    expect(v.node('B1')?.title).toBe('Low Tide')
    expect(v.node('B1')?.path).toBe('Manuscript/02 Departure/01 Low Tide.md')

    await v.arrange(arrival, ['A2', 'A1'])
    const [arr] = await v.history.list()
    await undoHistory(v, arr!.id)
    expect(v.node(arrival)!.children.map((c) => c.id)).toEqual(['A1', 'A2'])
  })

  it('brings a trashed scene back to its place, with its text', async () => {
    const { v } = await sample()
    await v.trash('A1')
    expect(v.node('A1')).toBeUndefined()
    const [e] = await v.history.list()
    expect(e!.ops[0]).toMatchObject({ kind: 'trash', title: 'The Harbour', index: 0 })
    const r = await undoHistory(v, e!.id)
    expect(r.undone).toBe(1)
    const arrival = v.manuscript.children[0]!
    expect(arrival.children.map((c) => c.id)).toEqual(['A1', 'A2'])
    expect(v.node('A1')?.path).toBe('Manuscript/01 Arrival/01 The Harbour.md')
    expect(await body(v, 'A1')).toBe('Mara reached the harbour.\n')
    // And the undo can be undone: back to the trash.
    await undoHistory(v, r.entry!.id)
    expect(v.node('A1')).toBeUndefined()
  })

  it('undoes a new scene by putting it in the trash', async () => {
    const { v } = await sample()
    const arrival = v.manuscript.children[0]!.id
    const made = await v.createScene(arrival, 'Interlude', 1, 'A pause.')
    const [e] = await v.history.list()
    expect(e!.ops).toEqual([
      { kind: 'create', node: made.id, title: 'Interlude', nodeKind: 'scene' },
    ])
    await undoHistory(v, e!.id)
    expect(v.node(made.id)).toBeUndefined()
  })

  it('keeps front matter changes, joined while the same fields are typed', async () => {
    const { v, tick } = await sample()
    await v.updateMeta('A1', { synopsis: 'M' })
    tick(1000)
    await v.updateMeta('A1', { synopsis: 'Mara arrives' })
    const list = await v.history.list()
    expect(list).toHaveLength(1)
    expect(list[0]!.ops[0]).toMatchObject({
      kind: 'meta',
      changes: [{ key: 'synopsis', to: 'Mara arrives' }],
    })
    await undoHistory(v, list[0]!.id)
    expect(v.node('A1')?.meta.synopsis).toBeUndefined()
  })

  it('makes a change across many scenes one entry, and undoes it at once', async () => {
    const { v } = await sample()
    const n = await replaceAllInVault(v, { query: 'the', scope: { kind: 'manuscript' } }, 'a', 'x')
    expect(n).toBeGreaterThan(1)
    const list = await v.history.list()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ what: 'replace', label: 'the', detail: 'a' })
    expect(
      historyItems(list[0]!)
        .map((i) => i.node)
        .sort(),
    ).toEqual(['A1', 'B1'])
    await undoHistory(v, list[0]!.id)
    expect(await body(v, 'A1')).toBe('Mara reached the harbour.\n')
    expect(await body(v, 'B1')).toBe('The tide went out.\n')
  })

  it('keeps typing out of a batch running at the same time', async () => {
    const { v } = await sample()
    await v.history.batch({ what: 'shiro', label: 'Tighten', source: 'shiro' }, async () => {
      await v.saveScene('A1', 'Mara reached port.')
      await v.saveScene('A2', 'Rain, sideways.', {}, { typing: true })
    })
    const list = await v.history.list()
    expect(list).toHaveLength(2)
    const shiro = list.find((e) => e.what === 'shiro')!
    expect(shiro.source).toBe('shiro')
    expect(historyItems(shiro).map((i) => i.node)).toEqual(['A1'])
  })

  it('undoes a split and a merge as one change each', async () => {
    const { v } = await sample()
    const made = await splitScene(v, 'A1', 'Mara reached', 'the harbour.')
    expect(v.node(made.id)).toBeDefined()
    let [e] = await v.history.list()
    expect(e!.what).toBe('split')
    await undoHistory(v, e!.id)
    expect(v.node(made.id)).toBeUndefined()
    expect(await body(v, 'A1')).toBe('Mara reached the harbour.\n')

    await mergeScenes(v, ['A1', 'A2'])
    ;[e] = await v.history.list()
    expect(e!.what).toBe('merge')
    await undoHistory(v, e!.id)
    expect(await body(v, 'A1')).toBe('Mara reached the harbour.\n')
    expect(await body(v, 'A2')).toBe('Rain came in sideways.\n')
    expect(v.manuscript.children[0]!.children.map((c) => c.id)).toEqual(['A1', 'A2'])
  })

  it('reads entries written by another window, and says who wrote them', async () => {
    const { fs, v } = await sample()
    v.history.by = 'Ines'
    await v.saveScene('A1', 'Changed by Ines.')
    const other = await Vault.open(fs)
    other.history.enabled = true
    const [e] = await other.history.list()
    expect(e).toMatchObject({ by: 'Ines', source: 'writer' })
    expect(await other.history.texts(e!.ops[0] as never)).toEqual({
      before: 'Mara reached the harbour.\n',
      after: 'Changed by Ines.\n',
    })
  })

  it('never stops a save when the history cannot be written', async () => {
    const { fs, v } = await sample()
    const write = fs.write.bind(fs)
    fs.write = async (p, t) => {
      if (p.startsWith(HISTORY_DIR)) throw new Error('read only')
      return write(p, t)
    }
    await v.saveScene('A1', 'Still saved.')
    expect(await body(v, 'A1')).toBe('Still saved.\n')
  })
})

describe('keyed batches', () => {
  it('joins batches with the same key into one entry', async () => {
    const { v, tick } = await sample()
    const info = { key: 'cs1', what: 'shiro', label: 'Tighten', source: 'shiro' as const }
    await v.history.batch(info, () => v.saveScene('A1', 'Mara reached port.'))
    tick(20_000)
    await v.history.batch(info, () => v.saveScene('A2', 'Rain.'))
    await v.history.batch(info, () => v.saveScene('A1', 'Mara reached port at last.'))
    const list = await v.history.list({ fresh: true })
    expect(list).toHaveLength(1)
    expect(list[0]!.ops.map((o) => o.node)).toEqual(['A1', 'A2'])
    await undoHistory(v, list[0]!.id)
    expect(await body(v, 'A1')).toBe('Mara reached the harbour.\n')
    expect(await body(v, 'A2')).toBe('Rain came in sideways.\n')
  })
})

describe('lasting keyed batches', () => {
  const info = { key: 'draft1', lasting: true, what: 'shiro', label: 'The first draft' } as const

  it('join their entry whatever came between, and however long after', async () => {
    const { v, tick } = await sample()
    await v.history.batch(info, () => v.saveScene('A1', 'Mara reached port.'))
    // Another of Shiro's changes, the writer's typing and an hour go by.
    tick(10_000)
    await v.history.batch({ key: 'other', what: 'shiro' }, () => v.saveScene('B1', 'Low.'))
    await v.saveScene('A2', 'Rain, typed.', {}, { typing: true })
    tick(60 * 60_000)
    await v.history.batch(info, () => v.saveScene('A2', 'Rain, typed. Then wind.'))
    const list = await v.history.list({ fresh: true })
    const draft = list.filter((e) => e.label === 'The first draft')
    expect(draft).toHaveLength(1)
    expect(draft[0]!.ops.map((o) => o.node)).toEqual(['A1', 'A2'])
    expect(list).toHaveLength(3)
  })

  it('join it after a restart, and never once it is undone', async () => {
    const { fs, v, tick } = await sample()
    await v.history.batch(info, () => v.saveScene('A1', 'Mara reached port.'))
    tick(10_000)
    const again = await Vault.open(fs)
    again.history.enabled = true
    again.history.clock = v.history.clock
    await again.history.batch(info, () => again.saveScene('A2', 'Rain.'))
    let list = await again.history.list({ fresh: true })
    expect(list).toHaveLength(1)
    expect(list[0]!.ops.map((o) => o.node)).toEqual(['A1', 'A2'])
    await undoHistory(again, list[0]!.id)
    tick(10_000)
    await again.history.batch(info, () => again.saveScene('B1', 'Low.'))
    list = await again.history.list({ fresh: true })
    expect(list).toHaveLength(3)
    expect(list[0]!.ops.map((o) => o.node)).toEqual(['B1'])
  })

  it('leave batches that do not ask for it as they were: a key joins only while recent', async () => {
    const { v, tick } = await sample()
    const plain = { key: 'cs1', what: 'shiro' }
    await v.history.batch(plain, () => v.saveScene('A1', 'Mara reached port.'))
    tick(31 * 60_000)
    await v.history.batch(plain, () => v.saveScene('A2', 'Rain.'))
    expect(await v.history.list({ fresh: true })).toHaveLength(2)
  })
})

describe('keeping the history bounded', () => {
  it('drops the oldest entries and their texts when the list is first read', async () => {
    const { fs, v, tick } = await sample()
    for (const text of ['one', 'two', 'three', 'four']) {
      tick(60 * 60_000)
      await v.saveScene('A1', text)
    }
    const other = await Vault.open(fs)
    other.history.keep = { max: 2, days: 90 }
    other.history.clock = v.history.clock
    const list = await other.history.list()
    expect(list).toHaveLength(2)
    const files = (await fs.list(HISTORY_DIR)).map((f) => f.name)
    expect(files).toHaveLength(4)
    expect(files.every((f) => list.some((e) => f.startsWith(e.id)))).toBe(true)

    tick(91 * 24 * 3600 * 1000)
    const later = await Vault.open(fs)
    later.history.clock = v.history.clock
    expect(await later.history.list()).toEqual([])
  })

  it('keeps the outline’s changes for their days, whatever typing came after', async () => {
    const { fs, v, tick } = await sample()
    tick(60 * 60_000)
    await v.rename('A2', 'The Gale')
    for (const text of ['one', 'two', 'three', 'four']) {
      tick(60 * 60_000)
      await v.saveScene('A1', text)
    }
    const other = await Vault.open(fs)
    other.history.keep = { max: 2, days: 90 }
    other.history.clock = v.history.clock
    const list = await other.history.list()
    expect(list).toHaveLength(3)
    expect(list.at(-1)!.ops[0]!.kind).toBe('rename')
  })
})

describe('undoing a change to a chapter whose path another chapter has now', () => {
  async function book() {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    v.history.enabled = true
    const c1 = await v.createFolder(v.manuscript.id, 'Chapter 1', undefined, { auto: true })
    const s1 = await v.createScene(c1.id, 'A', undefined, 'First chapter text.')
    const c2 = await v.createFolder(v.manuscript.id, 'Chapter 2', undefined, { auto: true })
    const s2 = await v.createScene(c2.id, 'B', undefined, 'Second chapter text, years of work.')
    return { fs, v, s1, s2 }
  }
  const entryOf = async (v: Vault, kind: string, node: string) =>
    (await v.history.list()).find((e) => e.ops.some((o) => o.kind === kind && o.node === node))!

  it('trashes the chapter that was created, not the one renumbered into its place', async () => {
    const { v, s1, s2 } = await book()
    const c3 = await v.createFolder(v.manuscript.id, 'Chapter 3', undefined, { auto: true })
    const created = await entryOf(v, 'create', c3.id)
    // Moved to the front: the others are renumbered, and the old Chapter 2 is now "Chapter 3".
    await v.move(c3.id, v.manuscript.id, 0)
    expect(v.parentOf(s2.id)!.title).toBe('Chapter 3')
    expect(await undoHistory(v, created.id)).toMatchObject({ undone: 1 })
    expect(v.node(s1.id)).toBeTruthy()
    expect(v.node(s2.id)).toBeTruthy()
    expect(v.manuscript.children.map((c) => [c.title, c.children.length])).toEqual([
      ['Chapter 1', 1],
      ['Chapter 2', 1],
    ])
  })

  it('puts a trashed scene back in its own chapter, wherever that chapter is now', async () => {
    const { v, s2 } = await book()
    const home = v.parentOf(s2.id)!
    const lasting = home.folderId
    await v.trash(s2.id)
    const trashed = await entryOf(v, 'trash', s2.id)
    const c3 = await v.createFolder(v.manuscript.id, 'Chapter 3', undefined, { auto: true })
    await v.move(c3.id, v.manuscript.id, 1)
    // The new chapter has the path the scene's chapter had.
    expect(v.manuscript.children.map((c) => c.folderId === lasting)).toEqual([false, false, true])
    await undoHistory(v, trashed.id)
    expect(v.parentOf(s2.id)?.folderId).toBe(lasting)
    expect(v.manuscript.children.map((c) => c.children.length)).toEqual([1, 0, 1])
  })

  it('still undoes an entry written before chapters had lasting ids in the history', async () => {
    const { fs, v } = await book()
    const c3 = await v.createFolder(v.manuscript.id, 'Chapter 3', undefined, { auto: true })
    const created = await entryOf(v, 'create', c3.id)
    for (const [path, f] of fs.files)
      if (path.startsWith(HISTORY_DIR) && f.text.includes('"folder"'))
        f.text = f.text.replace(/,?\s*"folder":\s*"[^"]+"/g, '')
    const again = await Vault.open(fs)
    again.history.enabled = true
    expect(await undoHistory(again, created.id)).toMatchObject({ undone: 1 })
    expect(again.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2'])
  })
})

describe('entries another History wrote', () => {
  it('are read again from the paths a change names, and told', async () => {
    const { fs, v } = await sample()
    expect(await v.history.list()).toEqual([])
    // Shiro Cloud's Vault over the same files, for an agent.
    const server = await Vault.open(fs)
    server.history.enabled = true
    await server.history.batch({ what: 'agent', label: 'Claude: edit', source: 'agent' }, () =>
      server.updateMeta('A1', { beats: '- She lands.' }),
    )
    const [made] = await server.history.list()
    // Read once already: the list stands until told.
    expect(await v.history.list()).toEqual([])
    let told = 0
    v.history.onChange(() => told++)
    await v.history.reread(['Manuscript/01 Arrival/01 The Harbour.md'])
    expect(told).toBe(0)
    await v.history.reread([`${HISTORY_DIR}/${made!.id}.json`])
    expect(told).toBe(1)
    expect((await v.history.list()).map((e) => e.label)).toEqual(['Claude: edit'])
    // Gone there (undone and pruned, say): gone here.
    await fs.remove(`${HISTORY_DIR}/${made!.id}.json`)
    await v.history.reread([`${HISTORY_DIR}/${made!.id}.json`])
    expect(await v.history.list()).toEqual([])
  })
})
