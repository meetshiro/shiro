import { isRun, liveReadings, sceneBeatList } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  analysisPrompt,
  beatPlaces,
  beatsInputs,
  builtinAction,
  emptyAnalysisFile,
  HOSTED_MODELS,
  jobOf,
  readScene,
  ScriptedAdapter,
  staleFor,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'm',
  name: 'Test model',
  profile,
})
const places = () => builtinAction('beat-places')

// The writer's beats stay in front matter; where the text carries them is Shiro's reading, in the
// ledger, read again when the text or the beats change.
describe('where the beats are', () => {
  it('reads only scenes with beats, and again when the beats change', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const file = emptyAnalysisFile()
    expect(places().run).toMatchObject({ on: 'settle', reads: ['beats'] })
    expect(places().merge).toBe('scene-info')
    expect(await staleFor(b, id, [places()], file)).toEqual([])

    await b.vault.updateMeta(id, { beats: ['Mara arrives', 'The ferry is gone', 'Joss'] })
    const stale = await staleFor(b, id, [places()], file)
    expect(stale.map((s) => s.why)).toEqual(['never'])
    const p = analysisPrompt(b, id, [stale[0]!.job])
    expect(p.text).toContain('1. Mara arrives\n2. The ferry is gone\n3. Joss')

    const adapter = new ScriptedAdapter([
      {
        text: JSON.stringify({
          beat: [
            { value: 1, quote: 'Mara reached the harbour' },
            { value: 2, quote: 'She looked everywhere for the ferry' },
            { value: 2, quote: 'the water was grey' },
            { value: 5, quote: 'words that are not in the scene' },
          ],
        }),
      },
    ])
    const r = await readScene(handle(adapter), b, id, [stale[0]!.job])
    expect(r.outcomes[0]).toMatchObject({ ok: true, readings: 2, dropped: 1, written: [] })
    const f = await b.vault.ledger.read(id)
    expect(liveReadings(f).map((x) => [x.key, x.value, x.quote])).toEqual([
      ['beat', 1, 'Mara reached the harbour'],
      ['beat', 2, 'She looked everywhere for the ferry'],
    ])
    expect(f.readings.some((x) => isRun(x) && x.by === 'beat-places')).toBe(true)
    // Nothing reaches front matter: the beats are the writer's.
    expect(b.vault.node(id)!.meta.beats).toEqual(['Mara arrives', 'The ferry is gone', 'Joss'])

    const text = b.vault.bodyOf(id) ?? ''
    const found = beatPlaces(f, sceneBeatList(b.vault.node(id)!), text)
    expect(found.current).toBe(true)
    expect([...found.places.values()].map((x) => [x.index, x.quote])).toEqual([
      [0, 'Mara reached the harbour'],
      [1, 'She looked everywhere for the ferry'],
    ])
    expect(found.places.has(2)).toBe(false)

    expect(await staleFor(b, id, [places()], file)).toEqual([])
    await b.vault.updateMeta(id, { beats: ['Mara arrives', 'Joss', 'The ferry is gone'] })
    expect((await staleFor(b, id, [places()], file)).map((s) => s.why)).toEqual(['inputs'])
    expect(jobOf(b, places(), id).inputs).not.toBe(stale[0]!.job.inputs)
    expect(jobOf(b, places(), id).inputs).toBe(
      beatsInputs(['Mara arrives', 'Joss', 'The ferry is gone']),
    )
    // Readings from before the beats changed say nothing until Shiro reads the scene again.
    const after = beatPlaces(await b.vault.ledger.read(id), sceneBeatList(b.vault.node(id)!), text)
    expect(after).toMatchObject({ current: false })
    expect(after.places.size).toBe(0)
  })
})
