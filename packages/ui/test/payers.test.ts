import { useOfAction } from '@shiro/ai'
import type { Account, Billing, Plan } from '@shiro/core'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import type { Cloud } from '../src/cloud/cloud'
import { useAiStore } from '../src/stores/ai'

const account = (plan: Plan): Account => ({
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines',
  newsletter: 'off',
  locale: 'en',
  plan,
  storage: { used: 0, limit: 20e9 },
  createdAt: '2026-11-01T00:00:00Z',
})

/** A signed-in writer on `plan` with an Anthropic key; the Cloud API is never reached. */
async function writer(plan: Plan) {
  const state = reactive({ account: account(plan), offlineMode: false })
  const cloud = {
    state,
    token: 'tok',
    api: { base: 'https://api.test', billing: async () => null },
  } as unknown as Cloud
  const backend = Object.assign(new MemoryBackend({}), { cloud })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const ai = app.runWithContext(() => useAiStore())
  await ai.setKey('anthropic', 'sk-ant-test')
  ai.found = {
    ...ai.found,
    anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].map((id) => ({
      id,
      name: id,
    })),
  }
  return ai
}

const cloud = (modelId: string) => ({ route: 'cloud', provider: 'shiro', modelId }) as const
const key = (modelId: string) => ({ route: 'key', provider: 'anthropic', modelId }) as const
const used = (n: number): Billing =>
  ({ allowance: 6000, used: n, credits: 0, fairUse: { limit: 1900, used: 0 } }) as Billing

describe('who pays (docs/ai/payers.md)', () => {
  beforeEach(() => localStorage.clear())

  it('runs small jobs on the fast model of the main model’s payer', async () => {
    const ai = await writer('cloud-core')
    ai.setMain(key('claude-sonnet-5-5'))
    expect(ai.refFor('chat')).toEqual(key('claude-sonnet-5-5'))
    for (const task of ['titles', 'suggestions', 'reading', 'picture-names'] as const)
      expect(ai.refFor(task)).toEqual(key('claude-haiku-5-5'))
  })

  it('runs small jobs on Luna when Shiro Cloud carries the main model', async () => {
    const ai = await writer('cloud')
    ai.setMain(cloud('claude-opus-5-5'))
    expect(ai.refFor('titles')).toEqual(cloud('gpt-6-luna'))
    expect(ai.refFor('picture-names')).toEqual(cloud('claude-haiku-5-5'))
  })

  it('keeps a model the writer chose for small jobs', async () => {
    const ai = await writer('cloud-core')
    ai.setMain(key('claude-sonnet-5-5'))
    ai.pinAction('shiro/titles', key('claude-opus-5-5'))
    expect(ai.refFor('titles')).toEqual(key('claude-opus-5-5'))
  })

  it('uses Shiro first, then the writer’s key once the allowance is used', async () => {
    const ai = await writer('cloud')
    ai.billing = used(100)
    expect((await ai.handle('chat', cloud('claude-sonnet-5-5')))?.route).toBe('cloud')
    ai.billing = used(6000)
    const h = await ai.handle('chat', cloud('claude-sonnet-5-5'))
    expect(h).toMatchObject({ route: 'key', id: 'claude-sonnet-5-5' })
    // Luna has no Anthropic twin: the key's fast model stands in.
    expect((await ai.handle('titles', cloud('gpt-6-luna')))?.id).toBe('claude-haiku-5-5')
    expect(ai.stop).toBeNull()
  })

  it('moves along a chain before anything is sent, and says why', async () => {
    const ai = await writer('cloud')
    ai.setChain('ask', [
      { route: 'key', provider: 'openai', modelId: 'gpt-6' },
      cloud('claude-sonnet-5-5'),
      key('claude-sonnet-5-5'),
    ])
    expect(ai.chainFor('chat')).toHaveLength(3)
    // No OpenAI key: Shiro runs it.
    const h = await ai.handle('chat', null, undefined, 'run-1')
    expect(h).toMatchObject({ route: 'cloud', id: 'claude-sonnet-5-5' })
    expect(ai.fellBack['run-1']).toMatchObject({ why: 'unready', to: cloud('claude-sonnet-5-5') })
    // Past the allowance, the key takes over.
    ai.billing = used(6000)
    expect(await ai.handle('chat', null, undefined, 'run-2')).toMatchObject({ route: 'key' })
    expect(ai.fellBack['run-2']?.to).toEqual(key('claude-sonnet-5-5'))
  })

  it('keeps an action set apart first, with its category’s fallbacks', async () => {
    const ai = await writer('cloud')
    ai.setChain('write', [cloud('claude-sonnet-5-5'), key('claude-sonnet-5-5')])
    ai.pinAction('com.meetshiro.core/tighter', key('claude-opus-5-5'))
    const tighter = useOfAction({ key: 'com.meetshiro.core/tighter', kind: 'rewrite' })
    expect(ai.chainFor(tighter)).toEqual([
      key('claude-opus-5-5'),
      cloud('claude-sonnet-5-5'),
      key('claude-sonnet-5-5'),
    ])
  })

  it('builds the chains from the sources until the writer edits one', async () => {
    const ai = await writer('cloud')
    expect(ai.isBuilt('write')).toBe(true)
    expect(ai.categoryChain('write')).toEqual([
      cloud('claude-sonnet-5-5'),
      key('claude-sonnet-5-5'),
    ])
    ai.setLead('write', key('claude-opus-5-5'))
    expect(ai.categoryChain('write')).toEqual([key('claude-opus-5-5'), cloud('claude-opus-5-5')])
    ai.setChain('write', [key('claude-haiku-5-5')])
    expect(ai.isBuilt('write')).toBe(false)
    expect(ai.chainFor('chat-edits')).toEqual([key('claude-haiku-5-5')])
  })

  it('keeps a book that stays on this computer off Shiro and the keys', async () => {
    const ai = await writer('cloud')
    await ai.setProject({ kind: 'local' })
    expect(ai.chainFor('chat')).toEqual([])
  })
})

/** The same writer, with every request that leaves the app kept, and Shiro Cloud stopping it. */
async function wired(plan: Plan) {
  const sent: { url: string; headers: Headers; body: { model?: string } }[] = []
  const state = reactive({ account: account(plan), offlineMode: false })
  const cloudOf = {
    state,
    token: 'tok',
    api: { base: 'https://api.test', billing: async () => used(100) },
  } as unknown as Cloud
  const events = [
    { type: 'message_start', message: { usage: { input_tokens: 5, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Salt' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 2 } },
    { type: 'message_stop' },
  ]
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const to = String(url instanceof Request ? url.url : url)
    sent.push({
      url: to,
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? '{}')) as { model?: string },
    })
    if (to.startsWith('https://api.test'))
      return new Response(
        JSON.stringify({ error: { code: 'credits', type: 'billing', message: 'Used' } }),
        { status: 402, headers: { 'content-type': 'application/json' } },
      )
    return new Response(
      events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
      { headers: { 'content-type': 'text/event-stream' } },
    )
  }) as typeof globalThis.fetch
  const backend = Object.assign(new MemoryBackend({}), { cloud: cloudOf, fetch })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const ai = app.runWithContext(() => useAiStore())
  await ai.setKey('anthropic', 'sk-ant-test')
  ai.found = {
    ...ai.found,
    anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].map((id) => ({
      id,
      name: id,
    })),
  }
  ai.billing = used(100)
  return { ai, sent }
}

describe('a call that moves to the next model once it was sent', () => {
  beforeEach(() => localStorage.clear())
  const say = {
    system: [],
    messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'A title?' }] }],
  }

  it('asks the next provider for its own model, never the first one’s', async () => {
    const { ai, sent } = await wired('cloud')
    // Titles: Luna on Shiro Cloud, then the key's fast model.
    const h = (await ai.handle('titles'))!
    expect(h.id).toBe('gpt-6-luna')
    let text = ''
    for await (const e of h.adapter.stream({ model: h.id, ...say }))
      if (e.type === 'text') text += e.text
    expect(text).toBe('Salt')
    expect(sent.map((s) => [new URL(s.url).host, s.body.model])).toEqual([
      ['api.test', 'gpt-6-luna'],
      ['api.anthropic.com', 'claude-haiku-5-5'],
    ])
  })

  it('tells Shiro Cloud which work the writer did not ask for', async () => {
    const { ai, sent } = await wired('cloud')
    const title = (await ai.handle('titles'))!
    for await (const e of title.adapter.stream({ model: title.id, ...say })) void e
    // A title is not the writer's ask: past the allowance it waits, never on a lighter model.
    expect(sent[0]!.headers.get('x-shiro-task')).toBe('background')
    expect(sent[0]!.headers.get('x-shiro-background')).toBe('yes')

    sent.length = 0
    ai.setChain('ask', [cloud('claude-sonnet-5-5'), key('claude-sonnet-5-5')])
    const chat = (await ai.handle('chat'))!
    for await (const e of chat.adapter.stream({ model: chat.id, ...say })) void e
    // The chat is: past the allowance Shiro Cloud hands it over to the key.
    expect(sent[0]!.headers.get('x-shiro-task')).toBe('chat')
    expect(sent[0]!.headers.get('x-shiro-background')).toBeNull()
    expect(sent[0]!.headers.get('x-shiro-spill')).toBe('yes')
    // No lighter model to ask about past the allowance any more.
    expect(sent[0]!.headers.get('x-shiro-light')).toBeNull()
  })

  it('stays on the next model for the rest of a run once Shiro said no', async () => {
    const { ai, sent } = await wired('cloud')
    const h = (await ai.handle('titles'))!
    // Three steps of one run, as a tool loop makes them: Shiro is asked once, not at each step.
    for (let step = 0; step < 3; step++)
      for await (const e of h.adapter.stream({ model: h.id, ...say })) void e
    expect(sent.map((s) => new URL(s.url).host)).toEqual([
      'api.test',
      'api.anthropic.com',
      'api.anthropic.com',
      'api.anthropic.com',
    ])
  })

  it('takes the writer’s yes to credits before the next model of the chain', async () => {
    const { ai, sent } = await wired('cloud')
    ai.setChain('ask', [cloud('claude-sonnet-5-5'), key('claude-sonnet-5-5')])
    ai.billing = used(6000)
    // Not asked yet: past the allowance the key takes the call, quietly.
    expect((await ai.handle('chat'))?.route).toBe('key')
    // The writer said yes to credits this session: Shiro runs it their way, with no spill.
    ai.creditsOk = true
    const h = (await ai.handle('chat'))!
    expect(h.route).toBe('cloud')
    await (async () => {
      for await (const e of h.adapter.stream({ model: h.id, ...say })) void e
    })().catch(() => undefined)
    expect(sent[0]!.headers.get('x-shiro-credits')).toBe('yes')
    expect(sent[0]!.headers.get('x-shiro-spill')).toBeNull()
  })

  it('asks Shiro again once the allowance has renewed', async () => {
    const { ai } = await wired('cloud')
    const renews = (at: number): Billing => ({
      ...used(6000),
      renewsAt: new Date(at).toISOString(),
    })
    // Used, and the month is not over: the key takes the call before anything is sent.
    ai.billing = renews(Date.now() + 86_400_000)
    expect((await ai.handle('chat', cloud('claude-sonnet-5-5')))?.route).toBe('key')
    // Read before the renewal, and the day has passed: that count is last month's.
    ai.billing = renews(Date.now() - 1000)
    expect((await ai.handle('chat', cloud('claude-sonnet-5-5')))?.route).toBe('cloud')
  })
})
