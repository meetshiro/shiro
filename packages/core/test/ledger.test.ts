import { describe, expect, it } from 'vitest'
import {
  addEarlier,
  addReadings,
  applyRun,
  clearFound,
  conflictOriginal,
  contextOf,
  earlierOf,
  EARLIER_MAX,
  emptyLedger,
  keepReading,
  keyedFormat,
  LedgerStore,
  ledgerPath,
  liveReadings,
  MemoryBlobStore,
  MemoryFs,
  mergeKeyedCopy,
  mergeLedgers,
  parseLedger,
  quoteIndex,
  readingId,
  rejectReading,
  runOf,
  serializeLedger,
  sourceChanged,
  splitLedger,
  updateReading,
  withId,
  Y,
  YDocFs,
  type LedgerFile,
  type Reading,
} from '../src'

const TEXT =
  'Mara reached the desk. She folded the letter twice and slid it under the lamp. “So it was Oren’s hand.”'

const run = (when = '2026-11-02T10:00:00Z') => ({
  text: 'abc',
  def: 'shiro/synopsis@1:x',
  inputs: '',
  when,
  model: 'local:test',
  ok: true,
})

const synopsis = (value: string, quote = 'She folded the letter twice') => ({
  subject: 'scene',
  key: 'synopsis',
  value,
  quote,
})

describe('readings', () => {
  it('keeps the same id for the same reading of the same words', () => {
    const a = readingId({ by: 'synopsis', ...synopsis('Mara hides the letter.') })
    const b = readingId({
      by: 'synopsis',
      ...synopsis('Mara hides the letter.', '  she  folded the letter TWICE '),
    })
    expect(a).toBe(b)
    expect(readingId({ by: 'synopsis', ...synopsis('Other.') })).not.toBe(a)
  })

  it('finds quotes whatever the spacing and typographic quotes', () => {
    expect(quoteIndex(TEXT, "So it was Oren's hand")).toBeGreaterThan(0)
    expect(quoteIndex(TEXT, 'the ink was wet')).toBe(-1)
    expect(contextOf(TEXT, 'folded the letter')).toContain('She folded the letter twice')
  })

  it('applies a run: same ids keep their state, found ones that do not come back go', () => {
    let f = emptyLedger('S1')
    f = applyRun(f, { by: 'synopsis', readings: [synopsis('A.')], run: run() }).file
    const id = liveReadings(f)[0]!.id
    f = updateReading(f, id, (r) => rejectReading(r))!.file
    // The same reading comes back: still rejected, nothing flickers.
    const again = applyRun(f, {
      by: 'synopsis',
      readings: [synopsis('A.')],
      run: run(),
      text: TEXT,
    })
    expect(again.file.readings.find((r) => 'id' in r && r.id === id)).toMatchObject({
      state: 'rejected',
    })
    // A new reading replaces a found one; the run record says the scope is current.
    const next = applyRun(f, {
      by: 'synopsis',
      readings: [synopsis('B.', 'slid it under the lamp')],
      run: run('2026-11-02T11:00:00Z'),
      text: TEXT,
    })
    expect(liveReadings(next.file).map((r) => r.value)).toEqual(['B.'])
    expect(runOf(next.file, 'synopsis')?.when).toBe('2026-11-02T11:00:00Z')
    expect(next.file.readings.filter((r) => r.key === '_run')).toHaveLength(1)
  })

  it('never removes kept readings or the writer’s own', () => {
    let f = emptyLedger('S1')
    f = applyRun(f, { by: 'synopsis', readings: [synopsis('A.')], run: run() }).file
    f = updateReading(f, liveReadings(f)[0]!.id, (r) => keepReading(r))!.file
    f = addReadings(f, [
      { by: 'writer:Quentin', subject: 'passage', key: 'clue', quote: 'twice', state: 'kept' },
    ]).file
    f = applyRun(f, { by: 'synopsis', readings: [], run: run() }).file
    expect(
      liveReadings(f)
        .map((r) => r.by)
        .sort(),
    ).toEqual(['synopsis', 'writer:Quentin'])
    expect(clearFound(f).readings).toHaveLength(2)
  })

  it('cuts a run that passes the limits', () => {
    const many = Array.from({ length: 520 }, (_, i) => ({
      subject: 'passage',
      key: 'clue',
      quote: `q${i}`,
    }))
    const r = applyRun(emptyLedger('S'), { by: 'x', readings: many, run: run() })
    expect(liveReadings(r.file)).toHaveLength(500)
    expect(r.cut).toBe(true)
    expect(runOf(r.file, 'x')?.cut).toBe(true)
  })

  it('reads files merged badly: items without what they need are dropped', () => {
    const f = parseLedger(
      JSON.stringify({
        v: 1,
        scope: 'S',
        readings: [
          { id: 'r1', by: 'a', subject: 'scene', key: 'k', state: 'found' },
          { state: 'kept' },
        ],
      }),
    )
    expect(f.readings).toHaveLength(1)
    expect(serializeLedger(f).startsWith('{\n "v": 1')).toBe(true)
  })

  it('flags a kept reading whose words left the text, and splits and merges ledgers', () => {
    const r: Reading = withId({
      by: 'w',
      subject: 'passage',
      key: 'clue',
      quote: 'twice',
      state: 'kept',
    })
    expect(sourceChanged(r, 'Nothing here.')).toBe(true)
    const f: LedgerFile = {
      ...emptyLedger('S1'),
      readings: [
        r,
        withId({ by: 'w', subject: 'passage', key: 'clue', quote: 'the lamp', state: 'kept' }),
        { key: '_run', by: 'synopsis', ...run() },
      ],
    }
    const { head, tail } = splitLedger(
      f,
      'She folded the letter twice',
      'and slid it under the lamp',
      'S2',
    )
    expect(head.readings.map((x) => ('quote' in x ? x.quote : '_run'))).toEqual(['twice'])
    expect(tail.readings.map((x) => ('quote' in x ? x.quote : ''))).toEqual(['the lamp'])
    expect(mergeLedgers([head, tail], 'S1').readings).toHaveLength(2)
  })
})

describe('conflict copies', () => {
  it('names the file a copy was made of', () => {
    expect(conflictOriginal(".shiro/ledger/S1 (Quentin's conflicted copy 2026-11-02).json")).toBe(
      '.shiro/ledger/S1.json',
    )
    expect(conflictOriginal('.shiro/ledger/S1.sync-conflict-20261102-101200-ABCDEFG.json')).toBe(
      '.shiro/ledger/S1.json',
    )
    expect(conflictOriginal('.shiro/findings (1).json')).toBe('.shiro/findings.json')
    expect(conflictOriginal('.shiro/ledger/S1.json')).toBeNull()
  })

  it('merges a copy by reading id, the later when winning', () => {
    const f = keyedFormat('.shiro/ledger/S1.json')!
    const a = withId({ ...synopsis('A.'), by: 'synopsis', state: 'found' as const, when: '1' })
    const mine = serializeLedger({
      ...emptyLedger('S1'),
      readings: [{ ...a, state: 'kept', when: '2' }],
    })
    const theirs = serializeLedger({
      ...emptyLedger('S1'),
      readings: [
        a,
        withId({ ...synopsis('B.', 'lamp'), by: 'synopsis', state: 'found' as const, when: '3' }),
      ],
    })
    const merged = parseLedger(mergeKeyedCopy(f, mine, theirs)!)
    expect(merged.readings.map((r) => ('state' in r ? r.state : ''))).toEqual(['kept', 'found'])
  })
})

/** Two devices on one cloud book, each change sent to the other as it happens. */
function devices() {
  const a = new Y.Doc()
  const b = new Y.Doc()
  const store = new MemoryBlobStore()
  let online = true
  const queue: [Y.Doc, Uint8Array][] = []
  a.on(
    'update',
    (u: Uint8Array, o: unknown) =>
      o !== 'remote' && (online ? Y.applyUpdate(b, u, 'remote') : queue.push([b, u])),
  )
  b.on(
    'update',
    (u: Uint8Array, o: unknown) =>
      o !== 'remote' && (online ? Y.applyUpdate(a, u, 'remote') : queue.push([a, u])),
  )
  return {
    a: new YDocFs(a, store),
    b: new YDocFs(b, store),
    /** Both devices work without hearing from each other, as when changes cross on the wire. */
    async apart(fn: () => Promise<void>) {
      online = false
      await fn()
      online = true
      for (const [d, u] of queue.splice(0)) Y.applyUpdate(d, u, 'remote')
    },
  }
}

describe('keyed sync of the ledger in a cloud project', () => {
  it('a run on one device and Keep on the other, at once: both changes stay, the file is valid', async () => {
    const { a, b, apart } = devices()
    const la = new LedgerStore(a)
    const lb = new LedgerStore(b)
    // Shiro read the scene once on device A.
    await la.update(
      'S1',
      (f) =>
        applyRun(f, {
          by: 'scene-info',
          readings: [
            { subject: 'scene', key: 'pov', value: 'entry:MARA', quote: 'Mara reached the desk' },
            { subject: 'scene', key: 'location', value: 'entry:STUDY', quote: 'the desk' },
          ],
          run: run(),
        }).file,
    )
    const pov = liveReadings(await lb.read('S1')).find((r) => r.key === 'pov')!
    const loc = liveReadings(await lb.read('S1')).find((r) => r.key === 'location')!
    await apart(async () => {
      // A reads the scene again: location does not come back, a new cast reading does.
      await la.update(
        'S1',
        (f) =>
          applyRun(f, {
            by: 'scene-info',
            readings: [
              { subject: 'scene', key: 'pov', value: 'entry:MARA', quote: 'Mara reached the desk' },
              { subject: 'scene', key: 'cast', value: ['entry:OREN'], quote: 'Oren’s hand' },
            ],
            run: run('2026-11-02T12:00:00Z'),
            text: TEXT,
          }).file,
      )
      // Meanwhile B keeps the POV and the location.
      await lb.update('S1', (f) => updateReading(f, pov.id, (r) => keepReading(r))!.file)
      await lb.update('S1', (f) => updateReading(f, loc.id, (r) => keepReading(r))!.file)
    })
    const ta = await a.read(ledgerPath('S1'))
    const tb = await b.read(ledgerPath('S1'))
    expect(ta).toBe(tb)
    const f = parseLedger(ta)
    // Valid: every item has what it needs, and the run record is A's latest.
    expect(f.v).toBe(1)
    expect(JSON.parse(ta).readings).toHaveLength(f.readings.length)
    const states = Object.fromEntries(liveReadings(f).map((r) => [r.key, r.state]))
    // B's Keeps hold, the location's included, though A removed it as found meanwhile...
    expect(states).toEqual({ pov: 'kept', location: 'kept', cast: 'found' })
    // ...and A's run holds too.
    expect(runOf(f, 'scene-info')?.when).toBe('2026-11-02T12:00:00Z')
  })

  it('two devices adding different readings both keep them; files read back as written', async () => {
    const { a, b, apart } = devices()
    await apart(async () => {
      await new LedgerStore(a).update(
        'S1',
        (f) =>
          addReadings(f, [
            { by: 'writer:A', subject: 'passage', key: 'clue', quote: 'twice', state: 'kept' },
          ]).file,
      )
      await new LedgerStore(b).update(
        'S1',
        (f) =>
          addReadings(f, [
            { by: 'writer:B', subject: 'passage', key: 'lie', quote: 'lamp', state: 'kept' },
          ]).file,
      )
    })
    const f = await new LedgerStore(a).read('S1')
    expect(f.readings.map((r) => ('by' in r ? r.by : '')).sort()).toEqual(['writer:A', 'writer:B'])
    expect(await a.list('.shiro/ledger')).toEqual([
      expect.objectContaining({ name: 'S1.json', kind: 'file' }),
    ])
    expect(a.liveText(ledgerPath('S1'))).toBeNull()
  })

  it('moves, removes and keeps text that is not JSON', async () => {
    const fs = new YDocFs(new Y.Doc(), new MemoryBlobStore())
    await fs.write('.shiro/findings.json', JSON.stringify({ v: 1, dismissed: { f1: { by: 'Q' } } }))
    expect(JSON.parse(await fs.read('.shiro/findings.json'))).toEqual({
      v: 1,
      dismissed: { f1: { by: 'Q' } },
    })
    await fs.write('.shiro/findings.json', 'not json')
    expect(await fs.read('.shiro/findings.json')).toBe('not json')
    await fs.write(ledgerPath('S1'), serializeLedger(emptyLedger('S1')))
    await fs.rename('.shiro/ledger', '.shiro/ledger2')
    expect(await fs.exists('.shiro/ledger2/S1.json')).toBe(true)
    await fs.remove('.shiro/ledger2')
    expect(await fs.exists('.shiro/ledger2/S1.json')).toBe(false)
  })

  it('reports files changed on another device to the change bus', async () => {
    const { a, b } = devices()
    const seen: { paths: string[]; typed: string[] }[] = []
    b.watchAll((c) => seen.push(c))
    await a.write('Manuscript/01 Scene.md', 'Hello')
    await a.write('Manuscript/01 Scene.md', 'Hello there')
    await a.write(ledgerPath('S1'), serializeLedger(emptyLedger('S1')))
    expect(seen[0]).toEqual({ paths: ['Manuscript/01 Scene.md'], typed: [] })
    expect(seen[1]).toEqual({
      paths: ['Manuscript/01 Scene.md'],
      typed: ['Manuscript/01 Scene.md'],
    })
    expect(seen[2]!.paths).toEqual(['.shiro/ledger/S1.json'])
  })

  it('reports only files: who wrote what and file times are no file', async () => {
    const { a, b } = devices()
    const seen: { paths: string[]; typed: string[] }[] = []
    b.watchAll((c) => seen.push(c))
    await a.write('Manuscript/01 Scene.md', 'Hello')
    seen.length = 0
    // As Shiro Cloud names a session the first time it writes (sync/authors.ts): the key is the
    // session's client id. Taken for a file, it had the whole book read again a moment after
    // the first key of every session.
    a.doc.getMap('authors').set(String(a.doc.clientID), { m: 'member-1', t: 1 })
    a.doc.getMap('authorsImported').set(String(a.doc.clientID), true)
    a.doc.getMap('mtimes').set('Manuscript/01 Scene.md', 5)
    expect(seen).toEqual([])
  })

  it('a store writes `v` first and keeps writes to one scope in order', async () => {
    const fs = new MemoryFs({})
    const s = new LedgerStore(fs)
    let first = 0
    s.beforeFirstWrite = async () => void first++
    await Promise.all(
      [1, 2, 3].map((n) =>
        s.update(
          'S1',
          (f) =>
            addReadings(f, [
              { by: 'writer:Q', subject: 'passage', key: 'clue', quote: `q${n}`, state: 'kept' },
            ]).file,
        ),
      ),
    )
    expect((await s.read('S1')).readings).toHaveLength(3)
    expect(first).toBe(1)
    expect(await s.scopes()).toEqual(['S1'])
  })
})

describe('earlier values of a scene field', () => {
  const at = (n: number) => `2026-11-05T10:0${n}:00Z`
  it('keeps the newest first, skips empty and repeated values, and stops at the limit', () => {
    let f = emptyLedger('S1')
    expect(addEarlier(f, 'location', { value: '', by: 'shiro', when: at(0) })).toBeNull()
    f = addEarlier(f, 'location', { value: '[[Notre-Dame]]', by: 'writer', when: at(1) })!
    expect(
      addEarlier(f, 'location', { value: '[[Notre-Dame]]', by: 'shiro', when: at(2) }),
    ).toBeNull()
    f = addEarlier(f, 'location', { value: '[[Eiffel Tower]]', by: 'shiro', when: at(2) })!
    // The same value further down moves up.
    f = addEarlier(f, 'location', { value: '[[Notre-Dame]]', by: 'shiro', when: at(3) })!
    expect(earlierOf(f, 'location').map((e) => e.value)).toEqual([
      '[[Notre-Dame]]',
      '[[Eiffel Tower]]',
    ])
    for (let i = 0; i < 8; i++)
      f = addEarlier(f, 'synopsis', { value: `v${i}`, by: 'shiro', when: at(i) })!
    expect(earlierOf(f, 'synopsis')).toHaveLength(EARLIER_MAX)
    expect(earlierOf(f, 'synopsis')[0]!.value).toBe('v7')
    expect(earlierOf(f, 'pov')).toEqual([])
  })

  it('survives a write and a read, and syncs field by field between two devices', async () => {
    const f = addEarlier(emptyLedger('S1'), 'pov', {
      value: '[[Mara]]',
      by: 'writer',
      when: at(1),
    })!
    expect(earlierOf(parseLedger(serializeLedger(f)), 'pov')[0]!.value).toBe('[[Mara]]')

    const { a, b, apart } = devices()
    const la = new LedgerStore(a)
    const lb = new LedgerStore(b)
    await la.update('S1', () => f)
    await apart(async () => {
      await la.update('S1', (x) =>
        addEarlier(x, 'pov', { value: '[[Oren]]', by: 'shiro', when: at(2) }),
      )
      await lb.update('S1', (x) =>
        addEarlier(x, 'location', { value: '[[Study]]', by: 'writer', when: at(3) }),
      )
    })
    for (const l of [la, lb]) {
      const got = await l.read('S1')
      expect(earlierOf(got, 'pov').map((e) => e.value)).toEqual(['[[Oren]]', '[[Mara]]'])
      expect(earlierOf(got, 'location').map((e) => e.value)).toEqual(['[[Study]]'])
    }
  })
})
