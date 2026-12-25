import { describe, expect, it } from 'vitest'
import {
  checkSuggestions,
  HOSTED_MODELS,
  ScriptedAdapter,
  suggestionsContext,
  suggestScenes,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

describe('Suggested scenes', () => {
  it('reads the outline by number, with what the Board noticed', async () => {
    const b = await makeBook()
    const ctx = suggestionsContext(b)!
    expect(ctx.text).toContain('1. The Harbour')
    expect(ctx.text).toContain('2. The Wheelhouse')
    expect(ctx.text).toContain('The Board noticed no gap.')
    expect(ctx.ids[0]).toBe(sceneId(b, 'The Harbour'))
  })

  it('leaves scenes hidden from Shiro out of what it reads', async () => {
    const b = await makeBook()
    const hidden = sceneId(b, 'The Wheelhouse')
    await b.vault.updateMeta(hidden, { ai: 'never' })
    const ctx = suggestionsContext(b)!
    expect(ctx.text).not.toContain('The Wheelhouse')
    expect(ctx.ids).not.toContain(hidden)
  })

  it('places each suggestion after a scene of the outline', async () => {
    const b = await makeBook()
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          scenes: [
            { after: 1, title: '“The Ferry”', synopsis: ' Mara waits.  ', why: 'A bridge.' },
            { after: 1, title: 'the ferry', synopsis: 'Again.', why: '' },
            { after: 99, title: 'Nowhere', synopsis: '', why: '' },
          ],
        }),
      },
    ])
    const list = await suggestScenes(handle(a), b, 'fr')
    expect(list).toEqual([
      {
        after: sceneId(b, 'The Harbour'),
        title: 'The Ferry',
        synopsis: 'Mara waits.',
        why: 'A bridge.',
      },
    ])
    expect(JSON.stringify(a.requests[0]!.messages)).toContain('Write them in French')
  })

  it('fails when the reply is not JSON, and keeps at most three', async () => {
    const b = await makeBook()
    await expect(
      suggestScenes(handle(new ScriptedAdapter([{ text: 'No idea.' }])), b, 'en'),
    ).rejects.toThrow('not JSON')
    const ids = ['a', 'b']
    const many = { scenes: ['A', 'B', 'C', 'D'].map((title) => ({ after: 1, title })) }
    expect(checkSuggestions(many, ids).map((s) => s.title)).toEqual(['A', 'B', 'C'])
  })
})
