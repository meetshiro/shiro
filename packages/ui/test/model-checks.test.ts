import { noteChecked, profileOf } from '@shiro/ai'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { useAiStore } from '../src/stores/ai'

// Models Shiro does not know (docs/ai, section 7.3): one the writer turns on is
// tested once, in the background, on their key; the writer can choose how Shiro drives any model.

const KEY = 'openrouter-test-key'
const NEW = 'acme/writer-2'

function stream(chunk: unknown) {
  return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
    headers: { 'content-type': 'text/event-stream' },
  })
}

/** OpenRouter, with one model Shiro does not know that calls tools when asked. */
function provider() {
  const asked: { tools: boolean; schema: boolean }[] = []
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    const { pathname: path } = new URL(String(url))
    if (path === '/api/v1/models')
      return Response.json({
        data: [{ id: NEW, context_length: 200000, supported_parameters: ['tools'] }],
      })
    if (path === '/api/v1/key') return Response.json({ data: { label: 'Test key' } })
    const body = JSON.parse(String(init?.body)) as { tools?: unknown[]; response_format?: unknown }
    asked.push({ tools: !!body.tools, schema: !!body.response_format })
    if (body.tools)
      return stream({
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'c1',
                  type: 'function',
                  function: { name: 'name_chapter', arguments: '{"title":"The harbour"}' },
                },
              ],
            },
            finish_reason: 'tool_calls',
          },
        ],
      })
    return stream({
      choices: [{ index: 0, delta: { content: '{"title":"Salt"}' }, finish_reason: 'stop' }],
    })
  })
  return { fetch, asked }
}

/** The ai store, once it has read which keys are saved (as at the app's start). */
async function openAi(fetch: typeof globalThis.fetch) {
  const app = createApp({})
  app.provide(BackendKey, Object.assign(new MemoryBackend({}), { fetch }))
  app.use(createPinia())
  const ai = app.runWithContext(() => useAiStore())
  await ai.discover([])
  await new Promise((r) => setTimeout(r, 0))
  return ai
}

describe('models Shiro does not know', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  afterEach(() => noteChecked({}))

  it('tests one once it is turned on, and drives it as the test found', async () => {
    const { fetch, asked } = provider()
    const ai = await openAi(fetch)
    await ai.setKey('openrouter', KEY)
    await ai.discover(['openrouter'])
    // Listed, not chosen: no test yet.
    expect(asked).toEqual([])
    ai.setModelOn('openrouter', NEW, true)
    await vi.waitFor(() => expect(ai.checks[`openrouter:${NEW}`]?.tools).toBe(true), {
      timeout: 5000,
    })
    expect(asked).toEqual([
      { tools: true, schema: false },
      { tools: false, schema: true },
    ])
    expect(profileOf('openrouter', NEW)).toMatchObject({ harness: 'agent', context: 200000 })
    // Kept: the next start neither tests it again nor forgets.
    await nextTick()
    const again = await openAi(fetch)
    await again.discover(['openrouter'])
    expect(asked).toHaveLength(2)
    expect(again.checks[`openrouter:${NEW}`]?.harness).toBe('agent')
  })

  it('tests nothing while AI is off', async () => {
    const { fetch, asked } = provider()
    const ai = await openAi(fetch)
    await ai.setKey('openrouter', KEY)
    await ai.discover(['openrouter'])
    ai.off = true
    ai.setModelOn('openrouter', NEW, true)
    await new Promise((r) => setTimeout(r, 50))
    expect(asked).toEqual([])
  })

  it('never tests a whole list that is on by default, only the model the writer turns on', async () => {
    const asked: string[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      const { pathname: path } = new URL(String(url))
      if (path.endsWith('/models'))
        return Response.json({ data: [{ id: 'one' }, { id: 'two' }, { id: 'three' }] })
      asked.push((JSON.parse(String(init?.body)) as { model: string }).model)
      return stream({
        choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }],
      })
    })
    const ai = await openAi(fetch)
    await ai.setKey('custom', 'k', { baseURL: 'http://127.0.0.1:9999/v1' })
    await ai.discover(['custom'])
    expect(ai.enabledModels('custom')).toEqual(['one', 'two', 'three'])
    await new Promise((r) => setTimeout(r, 50))
    expect(asked).toEqual([])
    // Off and on again: that one model is tested, and only it.
    ai.setModelOn('custom', 'two', false)
    ai.setModelOn('custom', 'two', true)
    await vi.waitFor(() => expect(ai.checks['custom:two']?.tools).toBe(false), { timeout: 5000 })
    expect(new Set(asked)).toEqual(new Set(['two']))
  })

  it('lets the writer choose over any test, and hand the choice back', async () => {
    const { fetch } = provider()
    const ai = await openAi(fetch)
    await ai.setKey('openrouter', KEY)
    ai.setModelMode('openrouter', 'anthropic/claude-sonnet-5.5', 'guided')
    expect(profileOf('openrouter', 'anthropic/claude-sonnet-5.5').harness).toBe('guided')
    ai.setModelMode('openrouter', 'anthropic/claude-sonnet-5.5', null)
    expect(profileOf('openrouter', 'anthropic/claude-sonnet-5.5').harness).toBe('agent')
    expect(ai.checks).toEqual({})
  })
})
