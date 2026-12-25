import { describe, expect, it } from 'vitest'
import { HOSTED_MODELS, scanWorld, ScriptedAdapter, type ModelHandle } from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

describe('Scan for World', () => {
  it('proposes new entries and new facts that quote the text, then skips unchanged scenes', async () => {
    const b = await makeBook()
    const harbour = sceneId(b, 'The Harbour')
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          proposals: [
            {
              kind: 'character',
              name: 'Rousse',
              fields: [{ key: 'role', value: 'Ferry captain' }],
              scene: sceneId(b, 'The Wheelhouse'),
              quote: 'Rousse kept his eyes on the channel markers.',
            },
            {
              kind: 'character',
              name: 'Mara',
              fields: [
                { key: 'age', value: '29' },
                { key: 'role', value: 'Keeper' },
                { key: 'shoe_size', value: '38' },
              ],
              scene: harbour,
              quote: 'Mara reached the harbour as the storm broke.',
            },
            {
              kind: 'place',
              name: 'Invented',
              fields: [],
              scene: harbour,
              quote: 'Not in the scene.',
            },
            {
              kind: 'character',
              name: 'Joss',
              fields: [],
              scene: harbour,
              quote: '“You’re late,” Joss said.',
            },
          ],
        }),
      },
    ])
    const r = (await scanWorld(handle(a), b, { scanned: {}, queue: [] }))!
    expect(r.proposals.map((p) => [p.action, p.name, p.fields])).toEqual([
      ['new', 'Rousse', { role: 'Ferry captain' }],
      ['update', 'Mara Vey', { age: '29' }],
    ])
    expect(r.scan.queue).toHaveLength(2)
    expect(Object.keys(r.scan.scanned)).toContain(harbour)
    const again = (await scanWorld(handle(new ScriptedAdapter([])), b, r.scan))!
    expect(again.proposals).toEqual([])
  })
})
