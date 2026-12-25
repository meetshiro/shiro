import { newThread } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { findThreads, HOSTED_MODELS, ScriptedAdapter, type ModelHandle } from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

describe('thread finding', () => {
  it('proposes threads and payoffs that quote the scene, and drops the rest', async () => {
    const b = await makeBook()
    const harbour = sceneId(b, 'The Harbour')
    const wheel = sceneId(b, 'The Wheelhouse')
    const vow = newThread('Rousse’s debt', 'promise', { book: 1, scene: 'x', title: 'Earlier' })
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          opened: [
            {
              name: 'Where the ferry went',
              kind: 'mystery',
              scene: harbour,
              quote: 'She looked everywhere for the ferry',
            },
            { name: 'Invented', kind: 'mystery', scene: harbour, quote: 'Not in the text.' },
            { name: 'rousse’s debt', kind: 'promise', scene: wheel, quote: 'Rousse kept his eyes' },
          ],
          paid: [
            { thread: vow.id, scene: wheel, quote: 'Rousse kept his eyes on the channel markers.' },
          ],
        }),
      },
    ])
    const out = (await findThreads(handle(a), b, [vow]))!
    expect(out.map((t) => t.name)).toEqual(['Rousse’s debt', 'Where the ferry went'])
    expect(out[0]!.payoff).toMatchObject({ book: 1, scene: wheel, title: 'The Wheelhouse' })
    expect(out[1]).toMatchObject({
      proposed: true,
      kind: 'mystery',
      opened: { book: 1, scene: harbour, title: 'The Harbour' },
    })
    const prompt = JSON.stringify(a.requests[0]!.messages)
    expect(prompt).toContain(`${vow.id}: Rousse’s debt`)
    expect(prompt).toContain(`[${harbour}] The Harbour`)
  })
})
