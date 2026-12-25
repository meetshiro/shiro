import { afterEach, describe, expect, it } from 'vitest'
import {
  AiError,
  checkModel,
  isMeasured,
  noteChecked,
  noteListed,
  profileOf,
  ScriptedAdapter,
  type Adapter,
  type ModelCheck,
} from '../src'

const failing: Adapter = {
  // eslint-disable-next-line require-yield
  async *stream() {
    throw new Error('401 invalid key')
  },
}

describe('testing a model Shiro does not know', () => {
  it('finds a model that calls tools and answers in a schema, without a word of the book', async () => {
    const a = new ScriptedAdapter([
      { calls: [{ name: 'name_chapter', input: { title: 'The harbour' } }] },
      { text: '{"title":"Salt and rope"}' },
    ])
    const c = await checkModel(a, 'acme/writer-2')
    expect(c).toMatchObject({ by: 'test', harness: 'agent', tools: true, schema: true })
    expect(a.requests[0]!.tools?.map((t) => t.name)).toEqual(['name_chapter'])
    expect(a.requests[1]!.schema?.name).toBe('chapter')
  })

  it('keeps a model that answers in words instead of calling the tool on Guided', async () => {
    const a = new ScriptedAdapter([
      { text: 'Sure: The harbour.' },
      { text: '```json\n{"title":"Salt"}\n```' },
    ])
    expect(await checkModel(a, 'acme/small')).toMatchObject({
      harness: 'guided',
      tools: false,
      schema: true,
    })
  })

  it('counts only a plain answer as no: an error or a cut reply is no answer, and asked again', async () => {
    let n = 0
    const rateLimited: Adapter = {
      async *stream() {
        if (n++ === 0) throw new AiError('429 slow down', 'rate')
        yield { type: 'text', text: '{"title":"Salt"}' }
        yield { type: 'stop', reason: 'end' }
      },
    }
    const busy = await checkModel(rateLimited, 'google/gemini-4-carbon')
    expect(busy.error).toContain('429')
    expect(busy.tools).toBeUndefined()
    const cut = await checkModel(
      new ScriptedAdapter([{ text: 'Let me think', stop: 'length' }, { text: '{"title":"x"}' }]),
      'acme/thinker',
    )
    expect(cut.error).toBeDefined()
    // A provider that turns tools down has answered.
    const refuses: Adapter = {
      async *stream(req) {
        if (req.tools) throw new AiError('400 tools are not supported for this model', 'other')
        yield { type: 'text', text: '{"title":"x"}' }
        yield { type: 'stop', reason: 'end' }
      },
    }
    expect(await checkModel(refuses, 'acme/old')).toMatchObject({ harness: 'guided', tools: false })
  })

  it('says why when it could not ask at all, so it is asked again', async () => {
    const c = await checkModel(failing, 'acme/x')
    expect(c.error).toContain('401')
    expect(c.tools).toBeUndefined()
  })
})

describe('profiles from checks', () => {
  afterEach(() => {
    noteChecked({})
    noteListed('openrouter', [])
  })
  const check = (x: Partial<ModelCheck>): ModelCheck => ({
    at: '2026-11-23T00:00:00Z',
    by: 'test',
    harness: 'agent',
    ...x,
  })

  it('drives a tested model as the test found, with the context its provider lists', () => {
    noteListed('openrouter', [{ id: 'acme/writer-2', context: 200000 }])
    noteChecked({ 'openrouter:acme/writer-2': check({ tools: true, schema: false }) })
    expect(profileOf('openrouter', 'acme/writer-2')).toMatchObject({
      harness: 'agent',
      max: false,
      structuredOutput: 'prompt',
      context: 200000,
    })
    // A test that failed to run changes nothing.
    noteChecked({ 'openrouter:acme/writer-2': check({ error: 'offline', harness: 'guided' }) })
    expect(profileOf('openrouter', 'acme/writer-2').harness).toBe('guided')
  })

  it('a test that finds no tools turns a guess back to Guided', () => {
    expect(profileOf('openrouter', 'google/gemini-4-carbon').harness).toBe('agent')
    noteChecked({
      'openrouter:google/gemini-4-carbon': check({ harness: 'guided', tools: false }),
    })
    expect(profileOf('openrouter', 'google/gemini-4-carbon').harness).toBe('guided')
  })

  it('never lets a test override the catalogue, and always lets the writer', () => {
    noteChecked({ 'anthropic:claude-sonnet-5-5': check({ harness: 'guided', tools: false }) })
    expect(profileOf('anthropic', 'claude-sonnet-5-5').harness).toBe('agent')
    noteChecked({ 'anthropic:claude-sonnet-5-5': check({ by: 'writer', harness: 'guided' }) })
    expect(profileOf('anthropic', 'claude-sonnet-5-5')).toMatchObject({
      harness: 'guided',
      max: false,
    })
    noteChecked({ 'ollama:my-model': check({ by: 'writer', harness: 'agent' }) })
    expect(profileOf('ollama', 'my-model')).toMatchObject({ harness: 'agent', context: 32768 })
  })

  it('knows which models need no test', () => {
    expect(isMeasured('anthropic', 'claude-sonnet-5-5')).toBe(true)
    expect(isMeasured('openrouter', 'anthropic/claude-opus-5.5')).toBe(true)
    expect(isMeasured('shiro', 'anything')).toBe(true)
    expect(isMeasured('openrouter', 'google/gemini-4-carbon')).toBe(false)
    expect(isMeasured('ollama', 'my-model')).toBe(false)
  })
})
