import { describe, expect, it } from 'vitest'
import {
  buildOrder,
  ChangeBus,
  formatPosition,
  indexBook,
  KNOWN_SCHEMA,
  ledgerPath,
  liveReadings,
  mergeScenes,
  MemoryFs,
  parsePosition,
  positionOf,
  Settler,
  splitScene,
  storyIndex,
  undoHistory,
  Vault,
  World,
  type StoryChange,
} from '../src'

const scene = (id: string, body: string, extra = '') =>
  `---\nid: ${id}\ntype: scene\n${extra}---\n\n${body}\n`

async function sample() {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'BOOK1',
      title: 'Salt',
      type: 'novel',
      language: 'en',
      schema: 1,
    }),
    'Manuscript/01 One/01 Harbour.md': scene(
      'A1',
      'Mara reached the harbour. She folded the letter twice.',
      'story_time: Day 2\n',
    ),
    'Manuscript/01 One/02 Storm.md': scene('A2', 'Rain came in sideways.'),
    'Manuscript/02 Two/01 Tide.md': scene('B1', 'The tide went out.', 'story_time: Day 1\n'),
    'World/Characters/Mara.md': '---\nid: MARA\ntype: character\neyes: grey\n---\n',
  })
  const v = await Vault.open(fs)
  v.history.enabled = true
  const w = await World.open(fs, 'World')
  w.history = v.history
  w.bus = v.changes
  return { fs, v, w }
}

describe('positions and orders', () => {
  it('reads scene, book and title positions, and writes them back', () => {
    expect(parsePosition('01J0K8Z4')).toEqual({ kind: 'scene', scene: '01J0K8Z4' })
    expect(parsePosition('book:01HQ')).toEqual({ kind: 'book', book: '01HQ' })
    expect(parsePosition('[[The bridge]]')).toEqual({ kind: 'title', title: 'The bridge' })
    expect(parsePosition('not a position!')).toBeNull()
    expect(formatPosition({ kind: 'book', book: 'X' })).toBe('book:X')
  })

  it('places scenes across books and orders them by reading and by story time', async () => {
    const { v } = await sample()
    const second = {
      id: 'BOOK2',
      title: 'Ash',
      scenes: [{ id: 'C1', title: 'Fire', storyTime: 'Day 1' }],
    }
    const idx = storyIndex([indexBook(v), second])
    expect(positionOf(idx, 'C1')).toMatchObject({ book: 'BOOK2', bookIndex: 1, sceneIndex: 0 })
    const reading = buildOrder(idx, 'reading')
    expect(reading.scenes).toEqual(['A1', 'A2', 'B1', 'C1'])
    const story = buildOrder(idx, 'story')
    // B1 (Day 1) first; A2 has no time and keeps its place after A1; C1 is in the next book.
    expect(story.scenes).toEqual(['B1', 'A1', 'A2', 'C1'])
    expect(story.compare('book:BOOK2', 'C1')).toBeLessThan(0)
    expect(story.compare('A2', 'book:BOOK2')).toBeLessThan(0)
    expect(story.compare('[[Storm]]', 'A1')).toBeGreaterThan(0)
    expect(story.rank('UNKNOWN')).toBeNull()
  })
})

describe('the change bus', () => {
  it('sends every change to the book, with where it came from', async () => {
    const { v, w } = await sample()
    const seen: StoryChange[] = []
    v.changes.on((c) => seen.push(c))
    await v.saveScene('A1', 'New text.')
    await v.updateMeta('A2', { pov: '[[Mara]]' })
    await v.history.batch({ source: 'shiro' }, () => v.saveScene('B1', 'Shiro wrote this.'))
    await w.update('MARA', { eyes: 'green' })
    await v.asOrigin('import', async () => {
      await v.saveScene('A1', 'Imported.')
      await v.saveScene('A2', 'Imported too.')
    })
    expect(seen.map((c) => [c.origin, c.scenes.join(), c.entries.join(), c.text])).toEqual([
      ['writer', 'A1', '', true],
      ['writer', 'A2', '', false],
      ['shiro', 'B1', '', true],
      ['writer', '', 'MARA', false],
      ['import', 'A1,A2', '', true],
    ])
  })

  it('settles a scene after the delay of its last change, never while it is typed in', () => {
    let now = 0
    const timers: { at: number; fn: () => void; id: number }[] = []
    let n = 0
    const clock = {
      now: () => now,
      set: (fn: () => void, ms: number) => (timers.push({ at: now + ms, fn, id: ++n }), n),
      clear: (h: unknown) => {
        const i = timers.findIndex((t) => t.id === h)
        if (i >= 0) timers.splice(i, 1)
      },
    }
    const advance = (ms: number) => {
      now += ms
      for (const t of timers.filter((x) => x.at <= now).sort((a, b) => a.at - b.at)) {
        timers.splice(timers.indexOf(t), 1)
        t.fn()
      }
    }
    let typing = false
    const s = new Settler(clock, () => typing)
    const settled: string[] = []
    s.onSettle((id, origin) => settled.push(`${id}:${origin}`))
    const bus = new ChangeBus()
    bus.on((c) => s.change(c))
    bus.emit({ scenes: ['A'], origin: 'external', text: true })
    bus.emit({ scenes: ['B'], origin: 'writer', text: true })
    bus.emit({ scenes: ['C'], origin: 'writer', text: false })
    advance(5_000)
    expect(settled).toEqual(['A:external'])
    typing = true
    advance(25_000)
    expect(settled).toEqual(['A:external'])
    typing = false
    advance(30_000)
    expect(settled).toEqual(['A:external', 'B:writer'])
  })
})

describe('History over entries and the ledger', () => {
  it('undoes a change to an entry, merging what was written since', async () => {
    const { v, w, fs } = await sample()
    await w.update('MARA', { eyes: 'green' })
    const [e] = await v.history.list()
    expect(e!.ops[0]).toMatchObject({ kind: 'entry', node: 'MARA', title: 'Mara' })
    await undoHistory(v, e!.id, { world: w })
    expect(w.get('MARA')!.data.eyes).toBe('grey')
    const made = await w.create('character', 'Oren')
    const [c] = await v.history.list()
    await undoHistory(v, c!.id, { world: w })
    expect(w.get(made.id)).toBeUndefined()
    await w.trash('MARA')
    const [t] = await v.history.list()
    await undoHistory(v, t!.id, { world: w })
    expect(await fs.exists('World/Characters/Mara.md')).toBe(true)
  })

  it('makes Keep and Reject History entries, and undoes them', async () => {
    const { v } = await sample()
    await v.readings.run('A1', {
      by: 'synopsis',
      readings: [
        { subject: 'scene', key: 'synopsis', value: 'Mara arrives.', quote: 'reached the harbour' },
      ],
      run: { text: 'h', def: 'd', inputs: '', when: '1', ok: true },
    })
    // A run is not History.
    expect(await v.history.list()).toHaveLength(0)
    const id = liveReadings(await v.ledger.read('A1'))[0]!.id
    await v.readings.keep('A1', [id])
    const [k] = await v.history.list()
    expect(k!.ops[0]).toMatchObject({ kind: 'reading', scope: 'A1', title: 'Harbour' })
    await undoHistory(v, k!.id)
    expect(liveReadings(await v.ledger.read('A1'))[0]!.state).toBe('found')
  })
})

describe('the schema guard and copied files', () => {
  it('raises the schema the first time a ledger is written, and knows a newer one', async () => {
    const { v } = await sample()
    expect(v.project.schema).toBe(1)
    await v.readings.add('A1', [
      { by: 'writer:Q', subject: 'passage', key: 'clue', quote: 'twice', state: 'kept' },
    ])
    expect(v.project.schema).toBe(2)
    const fs = new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'X',
        title: 'T',
        type: 'novel',
        language: 'en',
        schema: KNOWN_SCHEMA + 1,
      }),
    })
    expect((await Vault.open(fs)).newerSchema).toBe(true)
    expect(v.newerSchema).toBe(false)
  })

  it('gives a copied file a new id when it scans', async () => {
    const fs = new MemoryFs({
      'Manuscript/01 A.md': scene('S1', 'One.'),
    })
    await fs.write('Manuscript/02 A copy.md', scene('S1', 'One.'))
    const v = await Vault.open(fs)
    const ids = v.scenes().map((s) => s.id)
    expect(ids[0]).toBe('S1')
    expect(ids[1]).not.toBe('S1')
    expect(ids[1]!.startsWith('path:')).toBe(false)
    expect(await fs.read('Manuscript/02 A copy.md')).toContain(`id: ${ids[1]}`)
  })
})

describe('the ledger follows splits and merges', () => {
  it('moves readings quoted in the second part, and joins them on a merge', async () => {
    const { v } = await sample()
    await v.readings.add('A1', [
      {
        by: 'writer:Q',
        subject: 'passage',
        key: 'clue',
        quote: 'reached the harbour',
        state: 'kept',
      },
      {
        by: 'writer:Q',
        subject: 'passage',
        key: 'clue',
        quote: 'folded the letter',
        state: 'kept',
      },
    ])
    const made = await splitScene(
      v,
      'A1',
      'Mara reached the harbour.',
      'She folded the letter twice.',
    )
    expect(liveReadings(await v.ledger.read('A1')).map((r) => r.quote)).toEqual([
      'reached the harbour',
    ])
    expect(liveReadings(await v.ledger.read(made.id)).map((r) => r.quote)).toEqual([
      'folded the letter',
    ])
    await mergeScenes(v, ['A1', made.id])
    expect(liveReadings(await v.ledger.read('A1'))).toHaveLength(2)
    expect(await v.fs.exists(ledgerPath(made.id))).toBe(false)
  })
})
