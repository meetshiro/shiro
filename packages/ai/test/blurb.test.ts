import { describe, expect, it } from 'vitest'
import {
  blurbContext,
  blurbKit,
  checkKit,
  HOSTED_MODELS,
  ScriptedAdapter,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

const BLURB =
  'Mara Vey keeps the last lighthouse on Port Laurent. When the ferry vanishes in a storm, she has one night to find out who took it before the island is cut off for good. What will she give up to bring them home?'

describe('Blurb kit', () => {
  it('sends the outline only up to the midpoint', async () => {
    const b = await makeBook()
    await b.vault.updateMeta(sceneId(b, 'The Harbour'), { synopsis: 'Mara misses the ferry.' })
    await b.vault.updateMeta(sceneId(b, 'The Wheelhouse'), { synopsis: 'Rousse betrays her.' })
    const ctx = blurbContext(b)
    expect(ctx).toContain('Mara misses the ferry.')
    expect(ctx).not.toContain('Rousse betrays her.')
    expect(ctx).toContain('Series: The Tide Keepers, book 1 of 3')
    expect(ctx).toContain('Lead characters:\n- Mara Vey')
  })

  it('returns a kit within KDP limits', async () => {
    const b = await makeBook()
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          blurb: BLURB,
          hooks: ['One night. One ferry. No way back.', 'b', 'c', 'd'],
          pitch: 'A lighthouse keeper hunts for a missing ferry.',
          keywords: ['lighthouse mystery', 'x'.repeat(60), 'island thriller', 'island thriller'],
        }),
      },
    ])
    const kit = await blurbKit(handle(a), b)
    expect(kit).toEqual({
      blurb: BLURB,
      hooks: ['One night. One ferry. No way back.', 'b', 'c'],
      pitch: 'A lighthouse keeper hunts for a missing ferry.',
      keywords: ['lighthouse mystery', 'island thriller'],
    })
    const prompt = JSON.stringify(a.requests[0]!.messages)
    expect(prompt).toContain('No spoilers past the midpoint')
  })

  it('drops an answer that is not a blurb', async () => {
    expect(checkKit({ blurb: 'Too short.' })).toBeNull()
    const b = await makeBook()
    expect(await blurbKit(handle(new ScriptedAdapter([{ text: 'Sorry.' }])), b)).toBeNull()
  })
})
