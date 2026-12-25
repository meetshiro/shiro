import { describe, expect, it } from 'vitest'
import {
  adapterFor,
  callUsd,
  CLOUD_DEFAULTS,
  CLOUD_EMBEDDING,
  cloudModel,
  creditsFor,
  FALLBACK_MODEL,
  isCloudClaude,
  costTier,
  rateCard,
  upstreamId,
  knownModels,
  priceOf,
  replyCredits,
  type ModelHandle,
} from '../src'
import { AnthropicAdapter } from '../src/adapters/anthropic'
import { mapError, OpenAiAdapter } from '../src/adapters/openai'

describe('Shiro Cloud pricing', () => {
  it('estimates a chat reply with its tools and the hour its prompt is kept', () => {
    // Fable: 26,000 tokens of context and tools written for an hour (twice $8), 800 out at $40.
    expect(replyCredits('claude-fable-5-2')).toEqual({ first: 448, next: 70 })
    // No cache write on a model that is not Claude: every reply at the input price.
    const sol = replyCredits('gpt-6.2-sol')
    expect(sol.first).toBe(sol.next)
    expect(sol.first).toBe(creditsFor('gpt-6.2-sol', 26_000, 800))
    expect(replyCredits('not-a-model')).toEqual({ first: 0, next: 0 })
  })

  it('prices a call in credits at list price, rounded up', () => {
    // 10k in and 2k out on Sonnet 5.5: $0.02 + $0.02 = 40 credits.
    expect(creditsFor('claude-sonnet-5-5', 10_000, 2_000)).toBe(40)
    // Opus 5.5 at $4 / $20: $0.04 + $0.04.
    expect(creditsFor('claude-opus-5-5', 10_000, 2_000)).toBe(80)
    expect(creditsFor('claude-haiku-5-5', 1, 0)).toBe(1)
    expect(creditsFor('unknown', 1000, 1000)).toBe(0)
  })
  it('bills a cache read at the cache price only when the provider reports one', () => {
    // 100k prompt on Opus 5.5, 90k of it read from the cache: 10k at $4, 90k at $0.20.
    expect(creditsFor('claude-opus-5-5', 100_000, 0, 90_000)).toBe(58)
    expect(creditsFor('claude-opus-5-5', 100_000, 0)).toBe(400)
    // A report that cannot be right is not trusted: the whole prompt is input.
    for (const bad of [0, -5, 1.5, NaN, Infinity, 100_001])
      expect(creditsFor('claude-opus-5-5', 100_000, 0, bad)).toBe(400)
    // A model without a cache price bills every prompt token as input.
    expect(creditsFor('gpt-6-luna', 100_000, 0, 90_000)).toBe(creditsFor('gpt-6-luna', 100_000, 0))
  })
  it('bills a cache write at 1.25 times the input price', () => {
    // 100k prompt on Sonnet 5.5, all written to the cache: $0.25.
    expect(creditsFor('claude-sonnet-5-5', 100_000, 0, 0, 100_000)).toBe(250)
    // Reads and writes that add up to more than the prompt are both ignored.
    expect(creditsFor('claude-sonnet-5-5', 100_000, 0, 60_000, 60_000)).toBe(200)
  })
  it('bills a 1-hour cache write at twice the input price', () => {
    // 100k prompt on Sonnet 5.5 ($2/MTok), all written for an hour: $0.40.
    expect(creditsFor('claude-sonnet-5-5', 100_000, 0, 0, 100_000, 100_000)).toBe(400)
    // Half for an hour, half for 5 minutes: $0.20 + $0.125.
    expect(creditsFor('claude-sonnet-5-5', 100_000, 0, 0, 100_000, 50_000)).toBe(325)
    // An hour's part larger than the writes counts as the writes.
    expect(creditsFor('claude-sonnet-5-5', 100_000, 0, 0, 50_000, 90_000)).toBe(300)
  })
  it('bills Haiku 5.5 on its long rate card past a 100K-token prompt', () => {
    expect(callUsd(cloudModel('claude-haiku-5-5')!.price!, 100_000, 0)).toBeCloseTo(0.01)
    expect(callUsd(cloudModel('claude-haiku-5-5')!.price!, 100_001, 0)).toBeCloseTo(0.0500005)
    expect(rateCard(cloudModel('claude-haiku-5-5')!.price!, 200_000).output).toBe(2.5)
  })
  it('has a priced model for every task and the lighter model', () => {
    for (const m of [...Object.values(CLOUD_DEFAULTS), FALLBACK_MODEL])
      expect(cloudModel(m)).toBeTruthy()
    // OpenRouter writes Claude's version with a dot; the hyphens are Anthropic's own.
    expect(upstreamId('claude-opus-5-5')).toBe('anthropic/claude-opus-5.5')
    expect(upstreamId(FALLBACK_MODEL)).toBe('anthropic/claude-haiku-5.5')
    expect(upstreamId('claude-fable-5-2')).toBe('anthropic/claude-fable-5.2')
    expect(CLOUD_EMBEDDING.space).toBe('qwen3-embedding-4b')
  })
  it('maps the proxy’s 402 answers', () => {
    expect(mapError(Object.assign(new Error('x'), { status: 402, code: 'plan' })).kind).toBe('plan')
    expect(mapError(Object.assign(new Error('x'), { status: 402, code: 'credits' })).kind).toBe(
      'credits',
    )
    expect(mapError(Object.assign(new Error('x'), { status: 402, code: 'paused' })).kind).toBe(
      'paused',
    )
  })
})

describe('Claude on Shiro Cloud', () => {
  const cloud = {
    provider: 'shiro' as const,
    baseURL: 'https://api.test/v1/ai',
    apiKey: 'session-token',
    headers: { 'x-shiro-task': 'write' },
  }
  it('runs Claude models on the Messages API and the rest on the OpenAI format', () => {
    expect(adapterFor({ ...cloud, model: 'claude-opus-5-5' })).toBeInstanceOf(AnthropicAdapter)
    expect(adapterFor({ ...cloud, model: 'claude-haiku-5-5' })).toBeInstanceOf(AnthropicAdapter)
    expect(adapterFor({ ...cloud, model: 'gpt-6-luna' })).toBeInstanceOf(OpenAiAdapter)
    expect(adapterFor(cloud)).toBeInstanceOf(OpenAiAdapter)
    expect(isCloudClaude('claude-sonnet-5-5')).toBe(true)
    expect(isCloudClaude('mistral-large-latest')).toBe(false)
    expect(adapterFor({ ...cloud, model: 'claude-fable-5-2' })).toBeInstanceOf(AnthropicAdapter)
    expect(adapterFor({ ...cloud, model: 'grok-4.7' })).toBeInstanceOf(OpenAiAdapter)
  })
  it('ranks models by cost from 1 to 4, whichever way they are named', () => {
    const tiers = Object.fromEntries(
      [
        'claude-haiku-5-5',
        'kimi-k3.1-pro',
        'grok-4.7',
        'claude-sonnet-5-5',
        'gpt-6.2-sol',
        'gemini-4-neon',
        'claude-opus-5-5',
        'claude-fable-5-2',
        'gpt-6.2-astra',
        'gpt-6.3-astra',
      ].map((id) => [id, costTier(id)]),
    )
    expect(tiers).toEqual({
      'claude-haiku-5-5': 1,
      'kimi-k3.1-pro': 1,
      'grok-4.7': 2,
      'claude-sonnet-5-5': 2,
      'gpt-6.2-sol': 2,
      'gemini-4-neon': 2,
      'claude-opus-5-5': 3,
      'claude-fable-5-2': 4,
      'gpt-6.2-astra': 4,
      'gpt-6.3-astra': 4,
    })
    expect(costTier('anthropic/claude-opus-5.5')).toBe(3)
    expect(costTier('gemma-4-26b-a4b')).toBeNull()
  })
  it('prices Claude on a key at OpenRouter, which writes its version with a dot', () => {
    const on = (id: string) => priceOf({ id, route: 'key' } as ModelHandle)
    const usage = { inputTokens: 1_000_000, outputTokens: 0 }
    expect(on('anthropic/claude-sonnet-5.5').unit).toBe('usd')
    expect(on('anthropic/claude-sonnet-5.5').of(usage)).toBe(2)
    expect(on('anthropic/claude-sonnet-5-5').of(usage)).toBe(2)
    expect(on('x-ai/grok-4.7').of(usage)).toBe(2)
    // A variant is billed at another price, which Shiro does not hold.
    expect(on('anthropic/claude-sonnet-5.5:batch').unit).toBeNull()
    // What a key at OpenRouter starts with is named as OpenRouter names it.
    expect(knownModels('openrouter').map((m) => m.id)).toEqual(
      expect.arrayContaining([
        'anthropic/claude-sonnet-5.5',
        'openai/gpt-6.2-sol',
        'x-ai/grok-4.7',
      ]),
    )
    expect(knownModels('anthropic').map((m) => m.id)).toContain('claude-sonnet-5-5')
  })
  it('names each model as OpenRouter does, with its maker', () => {
    expect(upstreamId('gpt-6.3-astra')).toBe('openai/gpt-6.3-astra')
    expect(upstreamId('gemini-4-neon')).toBe('google/gemini-4-neon')
    expect(upstreamId('grok-4.7')).toBe('x-ai/grok-4.7')
    expect(upstreamId('kimi-k3.1-pro')).toBe('moonshotai/kimi-k3.1-pro')
    // Fable 5.2 at $8 / $40: 10k in and 2k out is $0.08 + $0.08.
    expect(creditsFor('claude-fable-5-2', 10_000, 2_000)).toBe(160)
  })
  it('bills a GPT-6.3 Astra prompt past 272K tokens at its long rate, all of it', () => {
    // $8 / $40 up to 272K tokens in; $16 / $60 above, for the whole request.
    expect(creditsFor('gpt-6.3-astra', 272_000, 1_000)).toBe(2216)
    expect(creditsFor('gpt-6.3-astra', 300_000, 1_000)).toBe(4860)
    expect(creditsFor('gpt-6.3-astra', 300_000, 0, 300_000)).toBe(240)
  })
  it('starts an OpenAI key on GPT-6.3 Astra, not the Astra before it', () => {
    const ids = knownModels('openai').map((m) => m.id)
    expect(ids).toContain('gpt-6.3-astra')
    expect(ids).not.toContain('gpt-6.2-astra')
  })
  it(
    'sends the session as a Bearer token to the proxy, with Shiro’s headers and no key',
    { timeout: 30_000 },
    async () => {
      const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = []
      const fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
        sent.push({
          url: String(url),
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        })
        const events = [
          {
            type: 'message_start',
            message: {
              id: 'm',
              type: 'message',
              role: 'assistant',
              model: 'claude-opus-5-5',
              content: [],
              usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 90 },
            },
          },
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hi' } },
          { type: 'content_block_stop', index: 0 },
          {
            type: 'message_delta',
            delta: { stop_reason: 'end_turn' },
            usage: { output_tokens: 2 },
          },
          { type: 'message_stop' },
        ]
        return new Response(
          events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
          { headers: { 'content-type': 'text/event-stream' } },
        )
      }) as typeof globalThis.fetch
      const a = adapterFor({ ...cloud, model: 'claude-opus-5-5', fetch, webSearch: true })
      const out = []
      for await (const e of a.stream({
        model: 'claude-opus-5-5',
        system: [{ text: 'You are Shiro.', stable: true }],
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
      }))
        out.push(e)
      expect(sent[0]!.url).toBe('https://api.test/v1/ai/anthropic/v1/messages')
      expect(sent[0]!.headers.get('authorization')).toBe('Bearer session-token')
      expect(sent[0]!.headers.get('x-api-key')).toBeNull()
      expect(sent[0]!.headers.get('x-shiro-task')).toBe('write')
      // Cloud does not meter Anthropic's web search: it is never asked for there.
      expect(sent[0]!.body.tools).toBeUndefined()
      expect(out).toContainEqual({
        type: 'usage',
        usage: { inputTokens: 100, outputTokens: 2, cachedTokens: 90 },
      })
    },
  )
})
