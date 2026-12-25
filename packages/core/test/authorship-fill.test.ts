import { describe, expect, it } from 'vitest'
import {
  fillFromLog,
  fillGaps,
  hasGap,
  loggedEventId,
  MemoryFs,
  readAuthorship,
  recordAuthorship,
  tallyWords,
  type AuthorRun,
  type LoggedPassage,
} from '../src'

const run = (from: number, to: number, o: AuthorRun['o'] = 'typed', id?: string): AuthorRun => ({
  from,
  to,
  o,
  ...(id ? { id } : {}),
})

const claude = (text: string, o: LoggedPassage['o'] = 'generated'): LoggedPassage => ({
  at: '2026-12-01T15:25:00.000Z',
  o,
  text,
  src: 'Claude',
  agent: true,
})

describe('fillGaps', () => {
  it('fills only where nothing is recorded', () => {
    const out = fillGaps([run(5, 10)], [run(0, 20, 'generated', 'a')])
    expect(out).toEqual([run(0, 5, 'generated', 'a'), run(5, 10), run(10, 20, 'generated', 'a')])
  })
  it('keeps the runs it has when there is nothing to add', () => {
    expect(fillGaps([run(0, 4)], [])).toEqual([run(0, 4)])
  })
})

describe('hasGap', () => {
  it('ignores white space and short stretches', () => {
    expect(hasGap('abc\n\ndef', [run(0, 3), run(5, 8)])).toBe(false)
    expect(hasGap('abcdef', [run(0, 3)], 12)).toBe(false)
    expect(hasGap('abc and then a long tail', [run(0, 3)], 12)).toBe(true)
  })
})

describe('fillFromLog', () => {
  const scene =
    'Mint comes out in the pink towel.\nWithout the lashes she looks younger.\nI know where to look.'

  it('marks a whole scene the agent wrote, as one passage under its name', () => {
    const p = claude(scene)
    const { runs, events } = fillFromLog(scene, [], {}, [p])
    const id = loggedEventId(p)
    // Paragraph by paragraph, as the editor holds text: the breaks between blocks are no one's.
    const paras = scene.split('\n')
    let at = 0
    expect(runs).toEqual(
      paras.map((p) => {
        const r = run(at, at + p.length, 'generated', id)
        at += p.length + 1
        return r
      }),
    )
    expect(events[id]).toMatchObject({ o: 'generated', src: 'Claude', via: 'agent' })
    const t = tallyWords(scene, runs, events)
    expect(t.typed + t.unrecorded).toBe(0)
    expect(t.edited).toBe(0)
  })

  it('finds a passage whose white space differs, and leaves recorded words alone', () => {
    const typedPart = 'I typed this myself. '
    const text = `${typedPart}The storm came   in from the sea at dusk.`
    const { runs } = fillFromLog(text, [run(0, typedPart.length)], {}, [
      claude('The storm came in from the sea at dusk.', 'assisted'),
    ])
    expect(runs[0]).toEqual(run(0, typedPart.length))
    expect(runs[1]).toMatchObject({ from: typedPart.length, to: text.length, o: 'assisted' })
  })

  it('a passage the writer changed since counts as edited', () => {
    const logged = 'The first sentence is long enough. The second one was changed later.'
    const text = 'The first sentence is long enough. The writer rewrote this part by hand.'
    const p = claude(logged)
    const { runs, events } = fillFromLog(text, [], {}, [p])
    expect(runs).toEqual([
      run(0, 'The first sentence is long enough.'.length, 'generated', loggedEventId(p)),
    ])
    expect(tallyWords(text, runs, events).edited).toBeGreaterThan(0)
  })

  it('ignores pieces too short to tell, and text the log never had', () => {
    const text = 'Yes. No. Something else entirely that nobody logged.'
    const { runs } = fillFromLog(text, [], {}, [
      claude('Yes.'),
      claude('Not in the scene at all here.'),
    ])
    expect(runs).toEqual([])
  })

  it('is stable: filling again adds nothing', () => {
    const p = claude(scene)
    const once = fillFromLog(scene, [], {}, [p])
    const twice = fillFromLog(scene, once.runs, once.events, [p])
    expect(twice.runs).toEqual(once.runs)
    expect(twice.events).toEqual(once.events)
  })
})

describe('recordAuthorship keep', () => {
  it('a save without origins for words from elsewhere keeps what the record knew', async () => {
    const fs = new MemoryFs()
    const a = 'Claude wrote this whole paragraph here.'
    await recordAuthorship(fs, 's', {
      text: a,
      runs: [run(0, a.length, 'generated', 'e1')],
      events: { e1: { at: '2026-12-01T00:00:00.000Z', o: 'generated', chars: a.length } },
    })
    // The writer typed a line in front; the editor knew nothing of Claude's words.
    const b = `Mine. ${a}`
    await recordAuthorship(fs, 's', { text: b, runs: [run(0, 6)], events: {}, keep: true })
    const rec = await readAuthorship(fs, 's')
    expect(rec?.runs).toEqual([run(0, 6), run(6, b.length, 'generated', 'e1')])
  })

  it('without keep, the save is taken as it is', async () => {
    const fs = new MemoryFs()
    await recordAuthorship(fs, 's', {
      text: 'abcdef',
      runs: [run(0, 6, 'pasted', 'p')],
      events: {},
    })
    await recordAuthorship(fs, 's', { text: 'abcdef', runs: [], events: {} })
    expect((await readAuthorship(fs, 's'))?.runs).toEqual([])
  })
})
