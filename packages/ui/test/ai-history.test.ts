import { AiError, MEDIA_PICKS, type MediaRunner, type SentRequest } from '@shiro/ai'
import type { AiCall, AiCallReport } from '@shiro/core'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { daysOf, promptParts, promptText, useAiHistoryStore } from '../src/stores/aiHistory'

/** A backend signed in to Shiro Cloud or not, remembering what was reported. */
function setup(signedIn = false, improve = false, theirs: AiCall[] = []) {
  const reported: AiCallReport[] = []
  const cloud = signedIn
    ? {
        token: 't',
        reachable: true,
        state: { account: { id: 'u1', improve } },
        api: {
          reportAiCalls: async (calls: AiCallReport[]) => {
            reported.push(...calls)
            return { added: calls.length }
          },
          aiCalls: async () => ({ calls: theirs, next: null }),
          aiCallDays: async () => ({ days: [] }),
        },
      }
    : undefined
  const backend = Object.assign(new MemoryBackend({}), cloud ? { cloud } : {})
  const app = createApp({})
  app.provide(BackendKey, backend as never)
  app.use(createPinia())
  return { history: app.runWithContext(() => useAiHistoryStore()), reported, cloud }
}

const sent = (o: Partial<SentRequest> = {}): SentRequest => ({
  id: 'req-1',
  run: 'run-1',
  at: '2026-11-02T10:00:00.000Z',
  model: { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  to: { provider: 'anthropic', name: 'Anthropic', route: 'key', host: 'api.anthropic.com' },
  request: {
    model: 'claude-opus-5-5',
    system: [{ text: 'You are Shiro.' }],
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Tighten this.' }] }],
  } as SentRequest['request'],
  state: 'done',
  usage: { inputTokens: 500, outputTokens: 200 },
  reply: 'Tighter.',
  cost: { unit: 'usd', value: 0.0075 },
  ms: 1200,
  ...o,
})

describe('AI history on the device', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })

  it('keeps each ended request with its cost, prompt and result', async () => {
    const { history } = setup()
    history.chat(sent({ state: 'sending' }), 'rewrite')
    history.chat(sent(), 'rewrite')
    await history.open()
    expect(history.page).toEqual([
      {
        id: 'req-1',
        at: '2026-11-02T10:00:00.000Z',
        source: 'key',
        provider: 'anthropic',
        kind: 'chat',
        model: 'claude-opus-5-5',
        task: 'rewrite',
        input: 500,
        output: 200,
        usd: 0.0075,
        status: 'ok',
        ms: 1200,
        ref: 'run-1',
      },
    ])
    const kept = history.localOf(history.page[0]!)
    expect(kept!.prompt).toContain('Tighten this.')
    expect(kept!.result).toBe('Tighter.')
  })

  it('reports key calls to Cloud without their text, never Cloud’s own', async () => {
    const { history, reported } = setup(true)
    history.chat(sent(), 'chat')
    history.chat(
      sent({
        id: 'req-2',
        to: {
          provider: 'shiro',
          name: 'Shiro Cloud',
          route: 'cloud',
          host: 'api',
          upstream: 'anthropic',
        },
        cost: { unit: 'credits', value: 12 },
      }),
      'chat',
    )
    await vi.advanceTimersByTimeAsync(6000)
    expect(reported).toHaveLength(1)
    expect(reported[0]).toMatchObject({ id: 'req-1', source: 'key', usd: 0.0075 })
    expect(JSON.stringify(reported)).not.toContain('Tighten')
  })

  it('sends the prompt and result along only while the writer helps improve Shiro', async () => {
    const { history, reported } = setup(true, true)
    history.chat(sent(), 'chat')
    await vi.advanceTimersByTimeAsync(6000)
    expect(reported[0]!.sample?.prompt).toContain('Tighten this.')
    expect(reported[0]!.sample?.result).toBe('Tighter.')
  })

  it('tells Cloud nothing of a call to a model on this computer, whatever the settings', async () => {
    const local = () =>
      sent({
        id: 'req-local',
        model: { id: 'qwen3-8b.gguf', name: 'Qwen 3 8B' },
        to: { provider: 'llamacpp', name: 'Shiro local models', route: 'local', host: '127.0.0.1' },
      })
    for (const improve of [false, true]) {
      localStorage.clear()
      const { history, reported } = setup(true, improve)
      history.chat(local(), 'continue')
      await vi.advanceTimersByTimeAsync(6000)
      expect(reported).toEqual([])
      // The call is still in this device's own history.
      expect(history.calls.map((c) => c.call.id)).toEqual(['req-local'])
    }
  })

  it('tells an account only the calls made under it, never one made signed out', async () => {
    // A call on a key while signed out, kept on this device.
    const out = setup()
    out.history.chat(sent({ id: 'req-out' }), 'chat')
    await vi.advanceTimersByTimeAsync(6000)
    // Someone signs in on the same device: the call is not theirs to list.
    const { history, reported } = setup(true)
    await vi.advanceTimersByTimeAsync(6000)
    expect(history.calls.map((c) => c.call.id)).toEqual(['req-out'])
    expect(reported).toEqual([])
    history.chat(sent({ id: 'req-in' }), 'chat')
    await vi.advanceTimersByTimeAsync(6000)
    expect(reported.map((c) => c.id)).toEqual(['req-in'])
  })

  it('reports what waited when the app starts signed in, without a new call', async () => {
    const first = setup(true)
    first.cloud!.api.reportAiCalls = async () => {
      throw new Error('offline')
    }
    first.history.chat(sent(), 'chat')
    await vi.advanceTimersByTimeAsync(6000)
    expect(first.reported).toEqual([])
    // The next start, signed in and online: the call goes up by itself.
    const { reported } = setup(true)
    await vi.advanceTimersByTimeAsync(3000)
    expect(reported.map((c) => c.id)).toEqual(['req-1'])
  })

  it('lists this device’s local calls among the account’s when signed in', async () => {
    const theirs: AiCall[] = [
      {
        id: 'c1',
        at: '2026-11-02T09:00:00.000Z',
        source: 'cloud',
        provider: 'anthropic',
        kind: 'chat',
        model: 'claude-sonnet-5-5',
        status: 'ok',
      },
      {
        id: 'c2',
        at: '2026-11-02T11:00:00.000Z',
        source: 'cloud',
        provider: 'anthropic',
        kind: 'chat',
        model: 'claude-sonnet-5-5',
        status: 'ok',
      },
    ]
    const { history, reported } = setup(true, false, theirs)
    history.chat(
      sent({
        id: 'req-local',
        to: { provider: 'llamacpp', name: 'Shiro local models', route: 'local', host: '127.0.0.1' },
      }),
      'write',
    )
    await history.open()
    expect(history.page.map((c) => c.id)).toEqual(['c2', 'req-local', 'c1'])
    // Listed here, and still told to nobody.
    await vi.advanceTimersByTimeAsync(6000)
    expect(reported).toEqual([])
  })

  it('keeps why a call failed, and Shiro Cloud’s refusal as a stop', async () => {
    const { history } = setup()
    history.chat(
      sent({
        state: 'failed',
        error:
          '401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
      }),
      'chat',
    )
    await history.open()
    expect(history.page[0]!.status).toBe('failed')
    expect(history.localOf(history.page[0]!)!.why).toBe('invalid x-api-key')
  })

  const runner = (o: Partial<MediaRunner> = {}): MediaRunner => ({
    start: async () => ({ job: 'j1' }),
    check: async () => ({ state: 'done', urls: ['u0'] }),
    ...o,
  })
  const pick = MEDIA_PICKS.find((m) => m.kind === 'image')!
  const ask = { model: pick.id, prompt: 'A quay' }

  it('logs an image made on a key, and one that failed to start or was stopped', async () => {
    const { history } = setup()
    const ok = history.mediaRuns(runner(), false)
    await ok.check(await ok.start(pick, ask))
    // A key the provider turns down: the run never starts, and still has its line.
    const refused = history.mediaRuns(
      runner({
        start: async () => {
          throw new AiError('401 Unauthenticated', 'auth')
        },
      }),
      false,
    )
    await expect(refused.start(pick, ask)).rejects.toThrow()
    // Stopped by the writer between two checks: nothing asks about the run again.
    const stop = new AbortController()
    const stopped = history.mediaRuns(runner(), false)
    await stopped.start(pick, ask, stop.signal)
    stop.abort()
    await history.open()
    expect(history.page.map((c) => [c.kind, c.source, c.status])).toEqual([
      ['image', 'key', 'stopped'],
      ['image', 'key', 'failed'],
      ['image', 'key', 'ok'],
    ])
    expect(history.page[2]).toMatchObject({ provider: pick.provider, output: 1 })
  })

  it('keeps a Cloud run the writer stopped with the credits it was charged', async () => {
    const { history } = setup()
    const stop = new AbortController()
    const cloud = history.mediaRuns(runner(), true)
    await cloud.start(pick, ask, stop.signal)
    stop.abort()
    // Shiro Cloud's question past the credits is not a call.
    const asked = history.mediaRuns(
      runner({
        start: async () => {
          throw new AiError('Images and shorts use credits', 'credits')
        },
      }),
      true,
    )
    await expect(asked.start(pick, ask)).rejects.toThrow()
    await history.open()
    expect(history.page).toHaveLength(1)
    expect(history.page[0]).toMatchObject({ source: 'cloud', status: 'stopped' })
    expect(history.page[0]!.credits).toBeGreaterThan(0)
  })

  it('logs a search call on a key with its tokens, and a dictation on this device', async () => {
    const { history, reported } = setup(true)
    history.search({
      provider: 'openai',
      model: 'text-embedding-3-small',
      started: Date.now(),
      status: 'ok',
      tokens: 1200,
      usd: 0.000024,
    })
    history.speech({
      kind: 'whisper',
      model: 'ggml-small.bin',
      started: Date.now(),
      ms: 42_000,
      status: 'ok',
    })
    await vi.advanceTimersByTimeAsync(6000)
    expect(history.calls.map((c) => [c.call.kind, c.call.source])).toEqual([
      ['speech', 'local'],
      ['embeddings', 'key'],
    ])
    expect(history.calls[0]!.call).toMatchObject({
      task: 'dictation',
      output: 42,
      provider: 'whisper',
    })
    // A voice memo written out afterwards counts the recording's length, not the time it took.
    history.speech({
      kind: 'whisper',
      model: 'ggml-small.bin',
      started: Date.now(),
      ms: 900,
      seconds: 31.4,
      status: 'ok',
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(history.calls[0]!.call).toMatchObject({ kind: 'speech', source: 'local', output: 31 })
    // A call on a key that searched the web says how often, for the account's history.
    history.chat(
      sent({ id: 'req-web', usage: { inputTokens: 1000, outputTokens: 100, webSearches: 3 } }),
      'chat',
    )
    await vi.advanceTimersByTimeAsync(6000)
    expect(reported.find((c) => c.id === 'req-web')).toMatchObject({ searches: 3 })
    // The search call is the account's to list; the dictation never left the device.
    expect(reported.map((c) => c.kind)).toEqual(['embeddings', 'chat'])
    expect(reported[0]).toMatchObject({ input: 1200, usd: 0.000024 })
  })

  it('forgets prompts and results but keeps the lines', async () => {
    const { history } = setup()
    history.chat(sent(), 'chat')
    await history.clearText()
    await history.open()
    expect(history.page).toHaveLength(1)
    expect(history.localOf(history.page[0]!)).toEqual({ call: history.page[0] })
  })
})

describe('AI history page helpers', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })

  it('splits a kept prompt back into its parts', () => {
    const text = promptText({
      model: 'm',
      system: [
        { text: 'You are Shiro.', label: 'instructions' },
        { text: 'Card.', label: 'project' },
      ],
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'Continue.\n\n## Not a part' }] },
        { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] },
      ],
    } as SentRequest['request'])
    expect(promptParts(text)).toEqual([
      { part: 'system', label: 'instructions', text: 'You are Shiro.' },
      { part: 'system', label: 'project', text: 'Card.' },
      { part: 'user', text: 'Continue.\n\n## Not a part' },
      { part: 'assistant', text: 'Done.' },
    ])
    expect(promptParts('a plain prompt')).toEqual([{ part: 'user', text: 'a plain prompt' }])
  })

  it('sums the last 30 days per day and place', () => {
    const now = new Date(2026, 10, 4, 20).getTime()
    const at = (day: number, h = 10) => new Date(2026, 10, day, h).toISOString()
    const call = (o: Partial<AiCall>): AiCall => ({
      id: Math.random().toString(),
      at: at(4),
      source: 'local',
      provider: 'llamacpp',
      kind: 'chat',
      model: 'm',
      status: 'ok',
      ...o,
    })
    const days = daysOf(
      [
        call({ input: 100, output: 50 }),
        call({ input: 10, output: 5 }),
        call({ source: 'key', usd: 0.5 }),
        call({ at: at(3), source: 'cloud', credits: 4 }),
        call({ at: new Date(2026, 9, 1).toISOString() }),
      ],
      now,
    )
    expect(days).toEqual([
      { day: '2026-11-03', source: 'cloud', calls: 1, input: 0, output: 0, usd: 0, credits: 4 },
      { day: '2026-11-04', source: 'local', calls: 2, input: 110, output: 55, usd: 0, credits: 0 },
      { day: '2026-11-04', source: 'key', calls: 1, input: 0, output: 0, usd: 0.5, credits: 0 },
    ])
  })

  it('keeps what a request was for and finds it from the account’s line', async () => {
    const { history } = setup()
    history.chat(sent(), 'chat', 'Is Mara’s motive clear?')
    await history.open()
    const local = history.localOf({ ...history.page[0]!, id: 'key:req-1' })
    expect(local?.about).toBe('Is Mara’s motive clear?')
    expect(local?.prompt).toContain('Tighten this.')
  })
})
