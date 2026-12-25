import { describe, expect, it } from 'vitest'
import {
  BUILT_IN,
  HOSTED_MODELS,
  readPicture,
  savedChain,
  ScriptedAdapter,
  seePicture,
  type ModelHandle,
  type ModelRef,
  migrateModelSettings,
} from '../src'

/** The first model an action runs on from the saved settings, or null when Shiro builds it. */
const resolveModel = (...a: Parameters<typeof savedChain>) => savedChain(...a)[0] ?? null

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-haiku-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

describe('Pictures', () => {
  it('names and describes a picture from what the model sees', async () => {
    const a = new ScriptedAdapter([
      {
        text: '```json\n{"name": "Paperback on the wicker chair.", "description": "A worn paperback on a wicker seat."}\n```',
      },
    ])
    const r = await seePicture(handle(a), { mime: 'image/jpeg', data: 'AAAA' }, 'fr')
    expect(r).toEqual({
      name: 'Paperback on the wicker chair',
      description: 'A worn paperback on a wicker seat.',
    })
    const req = a.requests[0]!
    const parts = req.messages[0]!.content as { type: string }[]
    expect(parts[0]).toEqual({ type: 'image', mime: 'image/jpeg', data: 'AAAA' })
    expect(JSON.stringify(req.messages)).toContain('in French')
  })

  it('reads labelled lines, and gives nothing for an empty or overlong answer', () => {
    expect(readPicture('Nom : « Le ferry de nuit »\nDescription: A ferry at night.')).toEqual({
      name: 'Le ferry de nuit',
      description: 'A ferry at night.',
    })
    expect(readPicture('I cannot see an image.')).toBeNull()
    expect(readPicture(`{"name": "${'x'.repeat(80)}", "description": ""}`)).toBeNull()
  })

  it('follows the background model until it is given its own', () => {
    const main: ModelRef = { route: 'key', provider: 'anthropic', modelId: 'big' }
    const quick: ModelRef = { route: 'key', provider: 'anthropic', modelId: 'small' }
    const own: ModelRef = { route: 'key', provider: 'openai', modelId: 'eyes' }
    const m = (x: object) => migrateModelSettings(x as never)
    const names = BUILT_IN['picture-names']
    expect(resolveModel(names, m({ main, quick }))).toEqual(quick)
    // Nothing behind the scenes: the store builds it from the sources.
    expect(resolveModel(names, m({ main, quick: null }))).toBeNull()
    expect(resolveModel(names, m({ main, quick, actions: { [names.key]: own } }))).toEqual(own)
  })
})
