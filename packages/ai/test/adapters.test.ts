import { describe, expect, it } from 'vitest'
import {
  adapterFor,
  complete,
  isLocalUrl,
  listModels,
  profileOf,
  recommend,
  savedChain,
  BUILT_IN,
  braveSearch,
  fetchPageText,
  htmlToText,
  PAGE_MAX_BYTES,
  type ChatRequest,
  type ProviderId,
  migrateModelSettings,
  explainError,
  isCloudStop,
  paymentError,
  fitEffort,
  priceOf,
  WEB_SEARCH_USD,
  withFitEffort,
  servedOf,
  HOSTED_MODELS,
  type Adapter,
  builtinAction,
  DEFAULT_GUARDS,
  draftSystem,
  emptyLedger,
  runAction,
} from '../src'
import { makeBook, sceneId } from './helpers'
import { claudeMaxOutput, webSearchTool } from '../src/adapters/anthropic'
import { mapError, writtenTokens } from '../src/adapters/openai'

/** The first model an action runs on from the saved settings, or null when Shiro builds it. */
const resolveModel = (...a: Parameters<typeof savedChain>) => savedChain(...a)[0] ?? null

function sse(events: unknown[], named = false): Response {
  const body = events
    .map((e) =>
      named
        ? `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`
        : `data: ${JSON.stringify(e)}\n\n`,
    )
    .join('')
  return new Response(`${body}${named ? '' : 'data: [DONE]\n\n'}`, {
    headers: { 'content-type': 'text/event-stream' },
  })
}

const req: ChatRequest = {
  model: 'test',
  system: [{ text: 'You are Shiro.', stable: true }, { text: 'Memory.' }],
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
  tools: [{ name: 'read', description: 'Read', parameters: { type: 'object', properties: {} } }],
}

describe('OpenAI-compatible adapter', () => {
  it('streams text and assembles tool calls from deltas', async () => {
    const seen: { url: string; body: Record<string, unknown> }[] = []
    const fetch = (async (url: string, init: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> })
      return sse([
        {
          id: '1',
          object: 'chat.completion.chunk',
          created: 0,
          model: 'test',
          choices: [{ index: 0, delta: { content: 'Hi ' } }],
        },
        {
          id: '1',
          object: 'chat.completion.chunk',
          created: 0,
          model: 'test',
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  { index: 0, id: 'c1', function: { name: 'read', arguments: '{"what":' } },
                ],
              },
            },
          ],
        },
        {
          id: '1',
          object: 'chat.completion.chunk',
          created: 0,
          model: 'test',
          choices: [
            {
              index: 0,
              delta: { tool_calls: [{ index: 0, function: { arguments: '"outline"}' } }] },
              finish_reason: 'tool_calls',
            },
          ],
        },
        {
          id: '1',
          object: 'chat.completion.chunk',
          created: 0,
          model: 'test',
          choices: [],
          usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 },
        },
      ])
    }) as unknown as typeof globalThis.fetch
    const a = adapterFor({ provider: 'llamacpp', baseURL: 'http://127.0.0.1:8737/v1', fetch })
    const r = await complete(a, req)
    expect(r.text).toBe('Hi ')
    expect(r.calls).toEqual([
      { type: 'tool_call', id: 'c1', name: 'read', input: { what: 'outline' } },
    ])
    expect(r.stop).toBe('tool_use')
    expect(r.usage).toMatchObject({ inputTokens: 12, outputTokens: 3 })
    expect(seen[0]!.url).toBe('http://127.0.0.1:8737/v1/chat/completions')
    expect((seen[0]!.body.messages as { role: string }[])[0]!.role).toBe('system')
  })
})

describe('a stream that is cut', () => {
  const chunk = (text: string, finish: string | null = null) => ({
    id: '1',
    object: 'chat.completion.chunk',
    created: 0,
    model: 'test',
    choices: [{ index: 0, delta: { content: text }, finish_reason: finish }],
  })
  const reply = (events: unknown[], signal?: AbortSignal) => {
    const fetch = (async () =>
      new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
        headers: { 'content-type': 'text/event-stream' },
      })) as unknown as typeof globalThis.fetch
    const a = adapterFor({ provider: 'ollama', baseURL: 'http://127.0.0.1:11434/v1', fetch })
    return complete(a, req, signal)
  }

  it('is a failure, not a finished reply, when it ends with no finish reason', async () => {
    await expect(reply([chunk('She opened the door and')])).rejects.toMatchObject({
      kind: 'network',
    })
    const whole = await reply([chunk('She opened the door.'), chunk('', 'stop')])
    expect(whole).toMatchObject({ text: 'She opened the door.', stop: 'end' })
  })
})

describe('sampling parameters', () => {
  const sent = async (model: string) => {
    let body: Record<string, unknown> = {}
    const fetch = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body)) as Record<string, unknown>
      return sse([])
    }) as unknown as typeof globalThis.fetch
    const a = adapterFor({
      provider: 'openrouter',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: 'k',
      fetch,
    })
    await complete(a, { ...req, model, temperature: 0.3 })
    return body
  }
  it('leaves temperature out for Claude through an OpenAI-compatible router', async () => {
    expect((await sent('anthropic/claude-opus-5-5')).temperature).toBeUndefined()
    expect((await sent('claude-sonnet-5-5')).temperature).toBeUndefined()
    expect((await sent('mistral-large-latest')).temperature).toBe(0.3)
    // GPT from 5 on takes the default only on OpenAI's own API, and answers 400 to another.
    expect((await sent('gpt-6.2-sol')).temperature).toBeUndefined()
    expect((await sent('openai/gpt-6-luna')).temperature).toBeUndefined()
    expect((await sent('gemini-4-neon')).temperature).toBe(0.3)
  })
})

describe('Anthropic adapter', () => {
  it('marks the last stable system block for caching and parses tool use', async () => {
    let sent: Record<string, unknown> = {}
    const fetch = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body)) as Record<string, unknown>
      return sse(
        [
          {
            type: 'message_start',
            message: {
              id: 'm',
              type: 'message',
              role: 'assistant',
              model: 'claude',
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: {
                input_tokens: 10,
                output_tokens: 0,
                cache_read_input_tokens: 5,
                cache_creation_input_tokens: 300,
              },
            },
          },
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'text_delta', text: 'Reading.' },
          },
          { type: 'content_block_stop', index: 0 },
          {
            type: 'content_block_start',
            index: 1,
            content_block: { type: 'tool_use', id: 't1', name: 'read', input: {} },
          },
          {
            type: 'content_block_delta',
            index: 1,
            delta: { type: 'input_json_delta', partial_json: '{"what":"outline"}' },
          },
          { type: 'content_block_stop', index: 1 },
          {
            type: 'message_delta',
            delta: { stop_reason: 'tool_use', stop_sequence: null },
            usage: { output_tokens: 7 },
          },
          { type: 'message_stop' },
        ],
        true,
      )
    }) as unknown as typeof globalThis.fetch
    const a = adapterFor({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'k',
      fetch,
    })
    const r = await complete(a, { ...req, effort: 'high', temperature: 0.3 })
    expect(r.text).toBe('Reading.')
    // Current Claude models answer 400 to sampling parameters.
    expect(sent.temperature).toBeUndefined()
    expect(r.calls[0]).toMatchObject({ id: 't1', name: 'read', input: { what: 'outline' } })
    // Tokens written to the cache are sent too: the first turn of a conversation is mostly them.
    expect(r.usage).toEqual({
      inputTokens: 315,
      outputTokens: 7,
      cachedTokens: 5,
      cacheWriteTokens: 300,
    })
    const system = sent.system as { cache_control?: unknown }[]
    expect(system[0]!.cache_control).toEqual({ type: 'ephemeral' })
    expect(system[1]!.cache_control).toBeUndefined()
    expect(sent.output_config).toEqual({ effort: 'high' })
    // A tool's input comes as it is written, not held until each parameter is whole: an edit of
    // the manuscript shows in the editor word by word.
    expect((sent.tools as { eager_input_streaming?: boolean }[])[0]!.eager_input_streaming).toBe(
      true,
    )
    // The tools have a breakpoint of their own, and a step of a tool loop caches its messages
    // for the next step.
    const tools = sent.tools as { cache_control?: unknown }[]
    expect(tools[tools.length - 1]!.cache_control).toEqual({ type: 'ephemeral' })
    const msgs = sent.messages as { content: { cache_control?: unknown }[] }[]
    expect(msgs[msgs.length - 1]!.content.at(-1)!.cache_control).toEqual({ type: 'ephemeral' })
  })

  it('caches a draft so the next scene reads the book again and each beat reads its scene', async () => {
    const bodies: Record<string, unknown>[] = []
    const prose = Array.from({ length: 200 }, (_, i) => (i % 9 === 8 ? 'waves.' : 'grey')).join(' ')
    const fetch = (async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      return sse(
        [
          {
            type: 'message_start',
            message: {
              id: 'm',
              type: 'message',
              role: 'assistant',
              model: 'claude',
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: 10, output_tokens: 0 },
            },
          },
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: prose } },
          { type: 'content_block_stop', index: 0 },
          {
            type: 'message_delta',
            delta: { stop_reason: 'end_turn', stop_sequence: null },
            usage: { output_tokens: 300 },
          },
          { type: 'message_stop' },
        ],
        true,
      )
    }) as unknown as typeof globalThis.fetch
    const adapter = adapterFor({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'k',
      fetch,
    })
    const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
    const b = await makeBook()
    const draft = async (title: string, happened: string) => {
      const id = sceneId(b, title)
      b.vault.node(id)!.meta.beats = ['One', 'Two']
      const l = { ...emptyLedger(), voice: 'A voice to keep.', scenes: { x: happened } }
      await runAction({
        action: builtinAction('continue'),
        model: () => ({ adapter, id: 'claude-sonnet-5-5', name: 'M', profile }),
        book: b,
        place: { scene: id, before: '', after: '' },
        locale: 'en',
        skills: [],
        guards: DEFAULT_GUARDS,
        length: 'scene',
        fromBeat: 0,
        draft: { system: draftSystem(b, l, { scene: id }), context: `THE SCENE ${title}` },
      })
    }
    await draft('Empty', 'Mara ran.')
    await b.vault.saveScene(sceneId(b, 'The Wheelhouse'), `${prose} ${prose}`)
    await draft('The Wheelhouse', 'Mara ran. Joss came.')
    type Block = { text: string; cache_control?: unknown }
    const system = (i: number) => bodies[i]!.system as Block[]
    const marked = (i: number) => system(i).flatMap((x, k) => (x.cache_control ? [k] : []))
    // Instructions, card, outline, voice | skills, ledger, the scene's context.
    const first = system(0)
    const voice = first.findIndex((x) => x.text.startsWith('Keep this voice'))
    const scene = first.findIndex((x) => x.text === 'THE SCENE Empty')
    expect(voice).toBe(3)
    expect(scene).toBe(first.length - 1)
    expect(marked(0)).toEqual([voice, scene])
    // The card has no counts: they change whenever a scene lands.
    expect(first[1]!.text).not.toMatch(/\d+ words/)
    // The second beat sends the same system: it reads the whole of it from the cache.
    expect(system(1)).toEqual(first)
    // The next scene, with its ledger changed and words landed, sends the same book up to the
    // voice: it reads that from the cache, and only its own layers are new.
    const next = system(2)
    expect(next.slice(0, voice + 1)).toEqual(first.slice(0, voice + 1))
    expect(next.at(-1)!.text).toBe('THE SCENE The Wheelhouse')
    expect(marked(2)).toEqual([voice, next.length - 1])
    // Never more than the API's four, with the tools' and the loop's own.
    for (const body of bodies) expect(marked(bodies.indexOf(body)).length).toBeLessThanOrEqual(4)
  })

  it('keeps a call with tools within four breakpoints', async () => {
    let sent: Record<string, unknown> = {}
    const fetch = (async (_u: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body)) as Record<string, unknown>
      return sse([{ type: 'message_stop' }], true)
    }) as unknown as typeof globalThis.fetch
    const a = adapterFor({ provider: 'anthropic', baseURL: 'https://x', apiKey: 'k', fetch })
    await complete(a, {
      ...req,
      system: [
        { text: 'A', stable: true, breakpoint: true },
        { text: 'B', stable: true, breakpoint: true },
        { text: 'C', stable: true },
      ],
    })
    const system = sent.system as { cache_control?: unknown }[]
    // The tools and the loop take two: the latest two of the system's keep theirs.
    expect(system.map((x) => !!x.cache_control)).toEqual([false, true, true])
  })

  it('sends Claude its whole output, whatever the call asked: thinking counts in it', async () => {
    let sent: Record<string, unknown> = {}
    const fetch = (async (_u: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body)) as Record<string, unknown>
      return sse([{ type: 'message_stop' }], true)
    }) as unknown as typeof globalThis.fetch
    const a = adapterFor({ provider: 'anthropic', baseURL: 'https://x', apiKey: 'k', fetch })
    // With AI's covers asked 1200: Haiku 5.5 spent them thinking and wrote nothing (2026-12-05).
    await complete(a, { ...req, model: 'claude-haiku-5-5', maxTokens: 1200 })
    expect(sent.max_tokens).toBe(128_000)
    expect(claudeMaxOutput('claude-fable-5-2')).toBe(128_000)
    expect(claudeMaxOutput('claude-sonnet-4-6')).toBe(128_000)
    expect(claudeMaxOutput('claude-haiku-4-5-20251001')).toBe(64_000)
    expect(claudeMaxOutput('claude-sonnet-4-20250514')).toBe(64_000)
    expect(claudeMaxOutput('claude-opus-4-1-20250805')).toBe(32_000)
    expect(claudeMaxOutput('anthropic/claude-opus-5-5')).toBe(128_000)
    expect(claudeMaxOutput('something-else')).toBe(32_000)
  })

  it('sends Claude a structured output schema it accepts: no maxItems, closed objects', async () => {
    let sent: Record<string, unknown> = {}
    const fetch = (async (_u: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body)) as Record<string, unknown>
      return sse(
        [
          {
            type: 'message_start',
            message: {
              id: 'm',
              type: 'message',
              role: 'assistant',
              model: 'test',
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: 1, output_tokens: 0 },
            },
          },
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'text_delta', text: '{"beats":["She wakes."]}' },
          },
          { type: 'content_block_stop', index: 0 },
          {
            type: 'message_delta',
            delta: { stop_reason: 'end_turn', stop_sequence: null },
            usage: { output_tokens: 1 },
          },
          { type: 'message_stop' },
        ],
        true,
      )
    }) as unknown as typeof globalThis.fetch
    const a = adapterFor({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'k',
      fetch,
    })
    // Plan beats' schema (actions' `fields`): the API answered 400 to its maxItems.
    await complete(a, {
      ...req,
      tools: undefined,
      schema: {
        name: 'fields',
        schema: {
          type: 'object',
          properties: {
            beats: { type: 'array', items: { type: 'string' }, maxItems: 12 },
            notes: { type: 'object', properties: { a: { type: 'string', maxLength: 9 } } },
          },
          required: ['beats', 'notes'],
          additionalProperties: false,
        },
      },
    })
    const format = (sent.output_config as { format: { type: string; schema: unknown } }).format
    expect(format.type).toBe('json_schema')
    const text = JSON.stringify(format.schema)
    expect(text).not.toMatch(/"maxItems"|"maxLength"/)
    const props = (format.schema as { properties: Record<string, Record<string, unknown>> })
      .properties
    expect(props.beats!.description).toContain('maxItems: 12')
    expect(props.notes!.additionalProperties).toBe(false)
  })

  it('caches the messages of a tool loop only: a call answered once pays no cache write', async () => {
    const bodies: Record<string, unknown>[] = []
    const fetch = (async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      return sse(
        [
          {
            type: 'message_start',
            message: {
              id: 'm',
              type: 'message',
              role: 'assistant',
              model: 'test',
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: 1, output_tokens: 0 },
            },
          },
          {
            type: 'message_delta',
            delta: { stop_reason: 'end_turn', stop_sequence: null },
            usage: { output_tokens: 1 },
          },
          { type: 'message_stop' },
        ],
        true,
      )
    }) as unknown as typeof globalThis.fetch
    const a = adapterFor({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'k',
      fetch,
    })
    await complete(a, { ...req, tools: undefined })
    const once = bodies[0]!.messages as { content: { cache_control?: unknown }[] }[]
    expect(once[0]!.content[0]!.cache_control).toBeUndefined()
    expect(bodies[0]!.tools).toBeUndefined()
    // In a loop, the breakpoint goes on the last block that can hold one: the tool results.
    await complete(a, {
      ...req,
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'Read it.' }] },
        { role: 'assistant', content: [{ type: 'tool_call', id: 't1', name: 'read', input: {} }] },
        { role: 'user', content: [{ type: 'tool_result', id: 't1', content: 'The text.' }] },
      ],
    })
    const loop = bodies[1]!.messages as { content: { cache_control?: unknown }[] }[]
    expect(loop[0]!.content[0]!.cache_control).toBeUndefined()
    expect(loop[2]!.content[0]!.cache_control).toEqual({ type: 'ephemeral' })
    // A conversation keeps every breakpoint for an hour.
    await complete(a, { ...req, cacheTtl: '1h' })
    const hour = { type: 'ephemeral', ttl: '1h' }
    expect((bodies[2]!.tools as { cache_control?: unknown }[])[0]!.cache_control).toEqual(hour)
    expect((bodies[2]!.system as { cache_control?: unknown }[])[0]!.cache_control).toEqual(hour)
    const msgs = bodies[2]!.messages as { content: { cache_control?: unknown }[] }[]
    expect(msgs[0]!.content[0]!.cache_control).toEqual(hour)
  })

  it('marks the end of a shared material, text or file, and sends the mark to no one', async () => {
    const bodies: Record<string, unknown>[] = []
    const fetch = (async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      return sse([{ type: 'message_stop' }], true)
    }) as unknown as typeof globalThis.fetch
    const a = adapterFor({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'k',
      fetch,
    })
    const material: ChatRequest['messages'] = [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'The notes.' },
          { type: 'image', mime: 'image/png', data: 'AAAA' },
          { type: 'text', text: '<file name="a.txt">A</file>', breakpoint: true },
          { type: 'text', text: 'The task.' },
        ],
      },
    ]
    await complete(a, { ...req, tools: undefined, messages: material })
    const blocks = (bodies[0]!.messages as { content: Record<string, unknown>[] }[])[0]!.content
    // On the last block of the material, not on the image before it, nor on the task after it.
    expect(blocks.map((b) => !!b.cache_control)).toEqual([false, false, true, false])
    expect(blocks.some((b) => 'breakpoint' in b)).toBe(false)
  })

  it('reads a tool input cut off before its end as text, never as a part of it', async () => {
    const fetch = (async () =>
      sse(
        [
          {
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'tool_use', id: 't1', name: 'edit', input: {} },
          },
          {
            type: 'content_block_delta',
            index: 0,
            delta: {
              type: 'input_json_delta',
              partial_json: '{"action":"insert","text":"Gulls fo',
            },
          },
          { type: 'content_block_stop', index: 0 },
          {
            type: 'message_delta',
            delta: { stop_reason: 'max_tokens', stop_sequence: null },
            usage: { output_tokens: 7 },
          },
          { type: 'message_stop' },
        ],
        true,
      )) as unknown as typeof globalThis.fetch
    const a = adapterFor({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'k',
      fetch,
    })
    const r = await complete(a, req)
    expect(r.stop).toBe('length')
    expect(r.calls[0]!.input).toEqual({ _raw: '{"action":"insert","text":"Gulls fo' })
  })
})

describe('a reply Claude declines', () => {
  const claude = (events: unknown[]) =>
    adapterFor({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'k',
      fetch: (async () => sse(events, true)) as unknown as typeof globalThis.fetch,
    })
  const start = {
    type: 'message_start',
    message: { usage: { input_tokens: 900, output_tokens: 1 } },
  }
  const refusal = {
    type: 'message_delta',
    delta: { stop_reason: 'refusal', stop_sequence: null },
    usage: { output_tokens: 3 },
  }

  it('is an error the writer reads, never an empty reply', async () => {
    const a = claude([start, refusal, { type: 'message_stop' }])
    // Nothing was written yet: only the prompt's count is said, so a chain's next model can
    // still answer.
    const seen: string[] = []
    await expect(
      (async () => {
        for await (const e of a.stream(req)) seen.push(e.type)
      })(),
    ).rejects.toThrow(/declined/)
    expect(seen).toEqual(['usage'])
  })

  it('keeps what was written before it, with its usage, and still says so', async () => {
    const a = claude([
      start,
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'The quay' } },
      { type: 'content_block_stop', index: 0 },
      refusal,
      { type: 'message_stop' },
    ])
    const seen: string[] = []
    await expect(
      (async () => {
        for await (const e of a.stream(req)) seen.push(e.type)
      })(),
    ).rejects.toThrow(/declined/)
    expect(seen).toEqual(['usage', 'text', 'usage'])
  })
})

describe('a provider out of funds', () => {
  const status = (more: object) => Object.assign(new Error('402 Insufficient credits'), more)
  it('is an error on the writer’s key, never Shiro Cloud’s stop', () => {
    // OpenRouter and Replicate answer 402 with their own body: no Shiro code, no billing type.
    const own = mapError(status({ status: 402, code: 402 }))
    expect(own.kind).toBe('other')
    expect(isCloudStop(own)).toBe(false)
    expect(explainError(own.message).kind).toBe('credit')
    expect(paymentError('Payment Required', {}).message).toBe('402 Payment Required')
    // Shiro Cloud says which "no" a stop is; a word it does not know is no reason.
    expect(paymentError('x', { code: 'plan', type: 'billing', reason: 'day' }).reason).toBe('day')
    expect(paymentError('x', { code: 'plan', reason: 'whatever' }).reason).toBeUndefined()
    // Both SDKs keep the answer's body, each its own way: the reason is read from either.
    expect(
      mapError({ status: 402, code: 'plan', type: 'billing', error: { reason: 'short' } }),
    ).toMatchObject({ kind: 'plan', reason: 'short' })
    expect(
      mapError({
        status: 402,
        error: { error: { code: 'plan', type: 'billing', reason: 'used' } },
      }),
    ).toMatchObject({ kind: 'plan', reason: 'used' })
  })
  it('is Shiro Cloud’s stop when Shiro Cloud says so, through either SDK', () => {
    expect(mapError(status({ status: 402, code: 'credits', type: 'billing' })).kind).toBe('credits')
    // An older server's `light` (the lighter model, retired) asks for credits like any other stop.
    expect(mapError(status({ status: 402, code: 'light', type: 'billing' })).kind).toBe('credits')
    expect(
      mapError(status({ status: 402, error: { error: { code: 'paused', type: 'billing' } } })).kind,
    ).toBe('paused')
    // A code Shiro Cloud adds later is still a stop the writer is asked about.
    expect(mapError(status({ status: 402, code: 'new', type: 'billing' })).kind).toBe('credits')
  })
})

describe('routing and catalogue', () => {
  it('reads the main and small models from before chains', () => {
    const main = {
      route: 'key' as const,
      provider: 'anthropic' as const,
      modelId: 'claude-sonnet-5-5',
    }
    const quick = { route: 'local' as const, provider: 'llamacpp' as const, modelId: 'gemma-4-e4b' }
    const s = migrateModelSettings({ chains: {}, main, quick } as never)
    expect(resolveModel(BUILT_IN.translate, s)).toEqual(main)
    expect(resolveModel(BUILT_IN.chat, s)).toEqual(main)
    expect(resolveModel(BUILT_IN.reading, s)).toEqual(quick)
  })
  it('recommends a tier for the machine and knows profiles', () => {
    expect(recommend({ machine: 'Mac', memory: 36, appleSilicon: true }).write.id).toBe(
      'gemma-4-26b-a4b',
    )
    expect(recommend({ machine: 'PC', memory: 8 }).write.id).toBe('gemma-4-e2b')
    expect(profileOf('openrouter', 'anthropic/claude-opus-5-5').max).toBe(true)
    expect(profileOf('custom', 'my-model').harness).toBe('guided')
    // A Claude model the catalogue does not list yet still gets the Agent harness and native JSON.
    expect(profileOf('anthropic', 'claude-fable-5-1')).toMatchObject({
      harness: 'agent',
      structuredOutput: 'native',
    })
    expect(profileOf('openrouter', 'anthropic/claude-opus-4-8').harness).toBe('agent')
    expect(profileOf('anthropic', 'claude-3-5-haiku-latest').harness).toBe('guided')
    expect(isLocalUrl('http://127.0.0.1:11434/v1')).toBe(true)
    expect(isLocalUrl('https://openrouter.ai/api/v1')).toBe(false)
  })
  it('keeps local discovery and chat on loopback, including redirects', async () => {
    const seen: RequestInit[] = []
    const local = {
      provider: 'ollama' as const,
      baseURL: 'http://127.0.0.1:11434/v1',
      fetch: (async (url, init) => {
        seen.push(init!)
        return String(url).endsWith('/models') ? Response.json({ data: [] }) : sse([])
      }) as typeof fetch,
    }
    await expect(listModels({ ...local, baseURL: 'https://example.com' })).rejects.toThrow('Local')
    expect(seen).toHaveLength(0)
    await listModels(local)
    await complete(adapterFor(local), req)
    expect(seen.map((r) => r.redirect)).toEqual(['error', 'error'])
    expect(seen[0]?.signal).toBeDefined()
  })
  it('lists models from a provider', async () => {
    const fetch = (async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'anthropic/claude-sonnet-5-5',
              name: 'Claude Sonnet 5.5',
              context_length: 800000,
              pricing: { prompt: '0.000003', completion: '0.000015' },
            },
          ],
        }),
      )) as unknown as typeof globalThis.fetch
    const list = await listModels({
      provider: 'openrouter',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: 'k',
      fetch,
    })
    expect(list[0]).toMatchObject({
      id: 'anthropic/claude-sonnet-5-5',
      context: 800000,
      price: { input: 3, output: 15 },
    })
  })
  it('searches with Brave and reads pages as text', async () => {
    const fetch = (async () =>
      new Response(
        JSON.stringify({
          web: {
            results: [
              {
                title: 'Night work',
                url: 'https://ilo.org',
                description: 'About <b>night</b> work',
              },
            ],
          },
        }),
      )) as unknown as typeof globalThis.fetch
    expect(await braveSearch('night work', 'k', fetch)).toEqual([
      { title: 'Night work', url: 'https://ilo.org', snippet: 'About night work' },
    ])
    expect(htmlToText('<script>x</script><p>One</p><p>Two &amp; three</p>')).toBe(
      'One\n\nTwo & three',
    )
  })
  it('fetches public pages only, and reads no more than the limit', async () => {
    const asked: string[] = []
    const page = (text: string, url?: string) =>
      (async (u: string) => {
        asked.push(u)
        const res = new Response(text, { headers: { 'content-type': 'text/html' } })
        if (url) Object.defineProperty(res, 'url', { value: url })
        return res
      }) as unknown as typeof globalThis.fetch
    expect(await fetchPageText('https://ilo.org/night', page('<p>Night work</p>'))).toBe(
      'Night work',
    )
    for (const url of [
      'http://localhost:11434/api/tags',
      'http://192.168.1.1/admin',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]/',
      'https://printer.local/',
      'https://user:pw@example.org/',
      'file:///etc/passwd',
    ])
      await expect(fetchPageText(url, page('secret'))).rejects.toThrow('public web addresses')
    expect(asked).toEqual(['https://ilo.org/night'])
    // A public address that redirects to a private one: the answer is not read.
    await expect(
      fetchPageText('https://example.org/go', page('router admin', 'http://192.168.1.1/admin')),
    ).rejects.toThrow('public web addresses')
    const long = await fetchPageText(
      'https://example.org/long',
      page('a'.repeat(PAGE_MAX_BYTES + 5000)),
    )
    expect(long.length).toBe(PAGE_MAX_BYTES)
  })
})

describe('what Shiro Cloud says it ran', () => {
  it('is read from the response headers, and nothing from another provider', () => {
    const h = (o: Record<string, string>) => new Headers(o)
    expect(
      servedOf(h({ 'x-shiro-model': 'claude-haiku-5-5', 'x-shiro-route': 'fallback' })),
    ).toEqual({ type: 'served', model: 'claude-haiku-5-5', route: 'fallback' })
    expect(servedOf(h({ 'x-shiro-route': 'surprise' }))).toBeNull()
    expect(servedOf(h({}))).toBeNull()
    expect(servedOf(undefined)).toBeNull()
  })

  it('comes before the reply on both formats', async () => {
    const headers = {
      'content-type': 'text/event-stream',
      'x-shiro-model': 'claude-haiku-5-5',
      'x-shiro-route': 'fallback',
    }
    const openai = adapterFor({
      provider: 'shiro',
      baseURL: 'https://api.meetshiro.com/v1/ai',
      apiKey: 't',
      model: 'gpt-6-luna',
      fetch: (async () =>
        new Response(
          `data: ${JSON.stringify({
            id: '1',
            object: 'chat.completion.chunk',
            created: 0,
            model: 'x',
            choices: [{ index: 0, delta: { content: 'Hi' }, finish_reason: 'stop' }],
          })}\n\ndata: [DONE]\n\n`,
          { headers },
        )) as unknown as typeof globalThis.fetch,
    })
    const seen: unknown[] = []
    for await (const e of openai.stream({ ...req, model: 'gpt-6-luna' })) seen.push(e)
    expect(seen[0]).toEqual({ type: 'served', model: 'claude-haiku-5-5', route: 'fallback' })

    const claude = adapterFor({
      provider: 'shiro',
      baseURL: 'https://api.meetshiro.com/v1/ai',
      apiKey: 't',
      model: 'claude-sonnet-5-5',
      fetch: (async () => {
        const events = [
          {
            type: 'message_start',
            message: {
              id: 'm',
              type: 'message',
              role: 'assistant',
              model: 'claude',
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: 900, output_tokens: 1 },
            },
          },
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Salt' } },
        ]
        return new Response(
          events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
          { headers },
        )
      }) as unknown as typeof globalThis.fetch,
    })
    const got: { type: string }[] = []
    for await (const e of claude.stream({ ...req, model: 'claude-sonnet-5-5' })) got.push(e)
    expect(got[0]).toEqual({ type: 'served', model: 'claude-haiku-5-5', route: 'fallback' })
    // The prompt's count is said before the reply, so a stream cut here still has it.
    expect(got[1]).toMatchObject({ type: 'usage', usage: { inputTokens: 900 } })
    expect(got[2]).toEqual({ type: 'text', text: 'Salt' })
  })
})

describe('effort', () => {
  const profile = (id: string) => HOSTED_MODELS.find((m) => m.id === id)!.profile
  it('is the one asked for, the nearest the model takes, or none', () => {
    expect(fitEffort(profile('claude-sonnet-5-5'), 'low')).toBe('low')
    // Opus starts at medium: a small job asks for the least it has.
    expect(fitEffort(profile('claude-opus-5-5'), 'low')).toBe('medium')
    expect(fitEffort(profile('claude-sonnet-5-5'), 'max')).toBe('high')
    // A model that takes no effort is sent none: it would answer 400.
    expect(fitEffort(profile('claude-haiku-5-5'), 'low')).toBeUndefined()
    expect(fitEffort(profileOf('anthropic', 'claude-haiku-4-5'), 'low')).toBeUndefined()
  })

  it('is fitted on every call an adapter sends', async () => {
    const sent: (string | undefined)[] = []
    const inner: Adapter = {
      // eslint-disable-next-line require-yield
      async *stream(r) {
        sent.push(r.effort)
      },
    }
    for (const id of ['claude-haiku-5-5', 'claude-opus-5-5'])
      for await (const _ of withFitEffort(inner, profile(id)).stream({ ...req, effort: 'low' }))
        void _
    expect(sent).toEqual([undefined, 'medium'])
  })

  it('lets a hosted model write up to its own limit, never a local one', async () => {
    const sentTo = async (provider: 'openrouter' | 'google' | 'shiro' | 'llamacpp' | 'openai') => {
      let body: Record<string, unknown> = {}
      const a = adapterFor({
        provider,
        baseURL: 'http://127.0.0.1:8737/v1',
        apiKey: 't',
        model: 'gpt-6-luna',
        fetch: (async (_u: string, init: RequestInit) => {
          body = JSON.parse(String(init.body)) as Record<string, unknown>
          return sse([])
        }) as unknown as typeof globalThis.fetch,
      })
      for await (const _ of a.stream({ ...req, model: 'gpt-6-luna', maxTokens: 40, effort: 'low' }))
        void _
      return body
    }
    // A title asked in 40 tokens: GPT-6 Luna spent them all thinking. A hosted model is sent no
    // budget, and writes up to its own limit.
    for (const hosted of ['openrouter', 'google', 'shiro', 'openai'] as const) {
      const body = await sentTo(hosted)
      expect(body).toMatchObject({ reasoning_effort: 'low' })
      expect(body.max_tokens).toBeUndefined()
      expect(body.max_completion_tokens).toBeUndefined()
    }
    // A model on the writer's computer keeps the budget it was given, and is sent no effort.
    const local = await sentTo('llamacpp')
    expect(local.max_tokens).toBe(40)
    expect(local.reasoning_effort).toBeUndefined()
    // Luna's profile says it takes low effort, so the small jobs' `low` reaches it.
    expect(fitEffort(profile('gpt-6-luna'), 'low')).toBe('low')
  })

  it('reaches GPT on Shiro Cloud as reasoning_effort', async () => {
    let body: Record<string, unknown> = {}
    const a = adapterFor({
      provider: 'shiro',
      baseURL: 'https://api.meetshiro.com/v1/ai',
      apiKey: 't',
      model: 'gpt-6.2-sol',
      fetch: (async (_u: string, init: RequestInit) => {
        body = JSON.parse(String(init.body)) as Record<string, unknown>
        return sse([])
      }) as unknown as typeof globalThis.fetch,
    })
    for await (const _ of a.stream({ ...req, model: 'gpt-6.2-sol', effort: 'medium' })) void _
    expect(body.reasoning_effort).toBe('medium')
  })
})

describe('output tokens of an OpenAI-compatible reply', () => {
  it('counts Gemini’s thinking, which its compatible endpoint leaves out of completion_tokens', () => {
    // As Google answered on 2026-11-30: the thinking is only in the total, and is billed.
    expect(writtenTokens({ prompt_tokens: 36, completion_tokens: 12, total_tokens: 415 })).toBe(379)
    // OpenAI and OpenRouter count it in completion_tokens already: nothing is added.
    expect(writtenTokens({ prompt_tokens: 16, completion_tokens: 25, total_tokens: 41 })).toBe(25)
    // A server that gives no total (llama.cpp, some proxies).
    expect(writtenTokens({ prompt_tokens: 16, completion_tokens: 25 })).toBe(25)
  })
})

describe('Claude’s own web search on a writer’s key', () => {
  it('is the version the model takes: filtering from Claude 4.6 on, basic before', () => {
    const type = (model: string) => (webSearchTool(model) as { type: string }).type
    for (const m of [
      'claude-opus-5-5',
      'claude-fable-5-2',
      'claude-haiku-5-5',
      'claude-sonnet-4-6',
    ])
      expect(type(m)).toBe('web_search_20260318')
    // Added by id on a key: these answer 400 to the filtering version.
    for (const m of ['claude-haiku-4-5', 'claude-haiku-4-5-20251001', 'claude-sonnet-4-20250514'])
      expect(type(m)).toBe('web_search_20250305')
    expect(webSearchTool('claude-opus-5-5')).toMatchObject({ name: 'web_search', max_uses: 5 })
  })

  it('counts the searches Anthropic bills apart, at $10 per 1,000', async () => {
    const events = [
      {
        type: 'message_start',
        message: {
          id: 'm',
          type: 'message',
          role: 'assistant',
          model: 'claude',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 1000, output_tokens: 1 },
        },
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Found.' } },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        usage: { output_tokens: 100, server_tool_use: { web_search_requests: 3 } },
      },
      { type: 'message_stop' },
    ]
    const a = adapterFor({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'k',
      webSearch: true,
      fetch: (async () => sse(events, true)) as unknown as typeof globalThis.fetch,
    })
    const r = await complete(a, { ...req, model: 'claude-sonnet-5-5' })
    expect(r.usage.webSearches).toBe(3)
    // Sonnet 5.5 at $2 / $10: 1,000 in and 100 out is $0.003, and three searches $0.03.
    const price = priceOf({
      adapter: a,
      id: 'claude-sonnet-5-5',
      name: 'Claude Sonnet 5.5',
      profile: profileOf('anthropic', 'claude-sonnet-5-5'),
      route: 'key',
    })
    expect(price.of(r.usage)).toBeCloseTo(0.033, 6)
    expect(WEB_SEARCH_USD).toBe(0.01)
  })
})

describe('the answer’s length, for Shiro Cloud', () => {
  /** What a call to `provider` sends, its budget `maxTokens`: the header and the body. */
  async function sent(provider: ProviderId, model: string, maxTokens?: number) {
    let answer: string | null = null
    let body: Record<string, unknown> = {}
    const a = adapterFor({
      provider,
      baseURL: 'http://127.0.0.1:8737/v1',
      apiKey: 't',
      model,
      fetch: (async (_u: string, init: RequestInit) => {
        answer = new Headers(init.headers).get('x-shiro-answer')
        body = JSON.parse(String(init.body)) as Record<string, unknown>
        return sse([], model.startsWith('claude'))
      }) as unknown as typeof globalThis.fetch,
    })
    try {
      for await (const _ of a.stream({ ...req, model, ...(maxTokens ? { maxTokens } : {}) })) void _
    } catch {
      // An empty stream may end in an error: only what was sent is read here.
    }
    return { answer, body }
  }

  it('is sent with the caller’s budget on both formats, the body as it was', async () => {
    const gpt = await sent('shiro', 'gpt-6-luna', 40)
    expect(gpt.answer).toBe('40')
    expect(gpt.body.max_tokens).toBeUndefined()
    const claude = await sent('shiro', 'claude-sonnet-5-5', 1200)
    expect(claude.answer).toBe('1200')
    expect(claude.body.max_tokens).toBe(claudeMaxOutput('claude-sonnet-5-5'))
  })

  it('is not sent without a budget, and kept to six digits', async () => {
    expect((await sent('shiro', 'gpt-6-luna')).answer).toBeNull()
    expect((await sent('shiro', 'claude-sonnet-5-5')).answer).toBeNull()
    expect((await sent('shiro', 'gpt-6-luna', 2_000_000)).answer).toBe('999999')
  })

  it('goes to Shiro Cloud alone', async () => {
    for (const p of ['openrouter', 'openai', 'google', 'llamacpp'] as const)
      expect((await sent(p, 'gpt-6-luna', 40)).answer).toBeNull()
    expect((await sent('anthropic', 'claude-sonnet-5-5', 40)).answer).toBeNull()
  })
})
