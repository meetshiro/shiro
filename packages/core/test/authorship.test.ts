import { describe, expect, it } from 'vitest'
import {
  activeMs,
  carryAuthorship,
  carryRuns,
  editedPassages,
  makeSigningKey,
  MemoryFs,
  readAuthorLog,
  readAuthorship,
  recordAuthorship,
  Replay,
  signReport,
  spliceRuns,
  tallyWords,
  textDelta,
  verifyChain,
  verifyReport,
  writingSessions,
  clearAuthorship,
  REPORT_FORMAT,
  emptyTally,
  type AuthorEvent,
  type AuthorRun,
  type ProcessReport,
} from '../src'

const typed = (from: number, to: number): AuthorRun => ({ from, to, o: 'typed' })
const ev = (o: AuthorEvent['o'], chars: number): AuthorEvent => ({
  at: '2026-10-30T10:00:00.000Z',
  o,
  chars,
})

describe('runs', () => {
  it('finds the one changed stretch', () => {
    expect(textDelta('Mara ran.', 'Mara ran fast.')).toEqual({ at: 8, del: 0, ins: ' fast' })
    expect(textDelta('abc', 'abc')).toBeNull()
    expect(textDelta('aXc', 'aYYc')).toEqual({ at: 1, del: 1, ins: 'YY' })
  })

  it('splices runs around an edit', () => {
    const runs = [typed(0, 5), { from: 5, to: 10, o: 'generated', id: 'g' } as AuthorRun]
    expect(spliceRuns(runs, 7, 2, 0)).toEqual([
      typed(0, 5),
      { from: 5, to: 8, o: 'generated', id: 'g' },
    ])
    expect(spliceRuns(runs, 5, 0, 3, [typed(0, 3)])).toEqual([
      typed(0, 8),
      { from: 8, to: 13, o: 'generated', id: 'g' },
    ])
  })

  it('carries runs across a change made elsewhere, leaving new words unrecorded', () => {
    const before = 'The quay was empty.\nThe ferry was gone.'
    const after = 'The quay was empty.\nThe old ferry was gone.'
    const runs = [typed(0, before.length)]
    const carried = carryRuns(before, after, runs)
    const words = tallyWords(after, carried, {})
    expect(words.typed).toBe(8)
    expect(words.unrecorded).toBe(1)
  })

  it('recognises Shiro text added while the scene was closed', () => {
    const carried = carryRuns('A.', 'A. Then the rain.', [typed(0, 2)], (added) =>
      added.includes('rain') ? [{ from: 0, to: added.length, o: 'generated', id: 'x' }] : [],
    )
    expect(tallyWords('A. Then the rain.', carried, { x: ev('generated', 15) }).generated).toBe(3)
  })
})

describe('counting', () => {
  it('counts Shiro text the writer changed as edited', () => {
    const text = 'Mara ran. The ferry was gone. She sat.'
    const runs: AuthorRun[] = [
      typed(0, 10),
      { from: 10, to: 30, o: 'generated', id: 'g' },
      typed(30, text.length),
    ]
    expect(editedPassages(runs, { g: ev('generated', 20) }).size).toBe(0)
    expect(tallyWords(text, runs, { g: ev('generated', 20) })).toMatchObject({
      typed: 4,
      generated: 4,
    })
    // Fewer characters left than went in: edited.
    expect(tallyWords(text, runs, { g: ev('generated', 26) })).toMatchObject({ edited: 4 })
    // The writer's words inside the passage: edited, and theirs stay typed.
    const inside: AuthorRun[] = [
      { from: 0, to: 14, o: 'generated', id: 'g' },
      typed(14, 20),
      { from: 20, to: 30, o: 'generated', id: 'g' },
    ]
    expect(editedPassages(inside, { g: ev('generated', 24) }).has('g')).toBe(true)
  })

  it('counts text with no origin as unrecorded', () => {
    expect(tallyWords('One two three', [typed(0, 3)], {})).toMatchObject({
      typed: 1,
      unrecorded: 2,
    })
  })
})

describe('the record', () => {
  it('logs each change with a hash chain, and replays it', async () => {
    const fs = new MemoryFs()
    const t0 = new Date('2026-10-30T09:00:00Z')
    await recordAuthorship(fs, 's1', { text: 'Mara', runs: [typed(0, 4)], events: {} }, t0)
    await recordAuthorship(
      fs,
      's1',
      { text: 'Mara ran.', runs: [typed(0, 9)], events: {} },
      new Date(t0.getTime() + 2000),
    )
    const pasted = { from: 9, to: 17, o: 'pasted', id: 'p1' } as AuthorRun
    await recordAuthorship(
      fs,
      's1',
      {
        text: 'Mara ran. Quickly.',
        runs: [typed(0, 9), pasted, typed(17, 18)],
        events: { p1: { ...ev('pasted', 8), src: 'gdocs' } },
      },
      new Date(t0.getTime() + 4000),
    )
    // Nothing changed: nothing written.
    const same = await recordAuthorship(fs, 's1', {
      text: 'Mara ran. Quickly.',
      runs: [typed(0, 9), pasted, typed(17, 18)],
      events: {},
    })
    expect(same.lines).toBe(3)

    const record = (await readAuthorship(fs, 's1'))!
    const log = await readAuthorLog(fs, 's1')
    expect(log).toHaveLength(3)
    expect(record.head).toBe(log[2]!.h)
    expect(log[2]!.ev?.p1?.src).toBe('gdocs')
    expect(await verifyChain(log)).toEqual({ ok: true })

    const replay = new Replay(log, 2)
    expect(replay.frame(0).text).toBe('Mara')
    expect(replay.frame(2).text).toBe('Mara ran. Quickly.')
    expect(replay.frame(1).text).toBe('Mara ran.')
    expect(replay.frame(2).runs).toEqual(record.runs)
    expect(replay.frame(2).events.p1?.src).toBe('gdocs')

    // A line changed afterwards breaks the chain from there.
    const forged = log.map((l) => ({ ...l }))
    forged[1]!.ins = ' walked.'
    expect(await verifyChain(forged)).toEqual({ ok: false, broken: 1 })

    await clearAuthorship(fs, 's1')
    expect(await readAuthorship(fs, 's1')).toBeNull()
  })

  it('carries origins into the scenes a split or a merge makes', async () => {
    const fs = new MemoryFs()
    const text = 'Mara ran.\nThe ferry was gone.'
    await recordAuthorship(fs, 'a', {
      text,
      runs: [typed(0, 9), { from: 10, to: text.length, o: 'pasted', id: 'p' }],
      events: { p: ev('pasted', 19) },
    })
    await carryAuthorship(
      fs,
      ['a'],
      [
        { id: 'a', text: 'Mara ran.' },
        { id: 'b', text: 'The ferry was gone.' },
      ],
    )
    expect((await readAuthorship(fs, 'a'))!.runs).toEqual([typed(0, 9)])
    const b = (await readAuthorship(fs, 'b'))!
    expect(b.runs).toEqual([{ from: 0, to: 19, o: 'pasted', id: 'p' }])
    expect(b.events.p?.o).toBe('pasted')
  })

  it('groups the log into sessions and time spent', () => {
    const base = Date.parse('2026-10-30T09:00:00Z')
    const line = (t: number, ins: string) => ({
      t: base + t,
      at: 0,
      del: 0,
      ins,
      o: [[0, ins.length, 'typed']] as [number, number, 'typed'][],
      h: '',
    })
    const lines = [line(0, 'ab'), line(60_000, 'cd'), line(3 * 3600_000, 'ef')]
    const sessions = writingSessions(lines)
    expect(sessions).toHaveLength(2)
    expect(sessions[0]!.added.typed).toBe(4)
    expect(activeMs(lines.map((l) => l.t))).toBe(60_000)
  })
})

describe('the process report', () => {
  it('signs a report and catches any change to it', async () => {
    const report: ProcessReport = {
      format: REPORT_FORMAT,
      made: '2026-10-30T10:00:00.000Z',
      app: 'Shiro',
      book: { title: 'The Quay', author: 'A. Writer', language: 'en' },
      words: 10,
      tally: { ...emptyTally(), typed: 10 },
      process: { sessions: 1, activeMinutes: 5, first: null, last: null, changes: 3 },
      ai: { aiUse: 'none', models: [] },
      scenes: [],
    }
    const signed = await signReport(report, await makeSigningKey())
    const ok = await verifyReport(JSON.parse(JSON.stringify(signed)))
    expect(ok.valid).toBe(true)
    expect(ok.fingerprint).toHaveLength(16)
    const tampered = { ...signed, tally: { ...signed.tally, typed: 11 } }
    expect((await verifyReport(tampered)).valid).toBe(false)
    expect((await verifyReport({ format: 'other' })).valid).toBe(false)
  })
})
