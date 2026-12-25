import { describe, expect, it } from 'vitest'
import {
  AiError,
  buildContext,
  builtinAction,
  complete,
  DEFAULT_GUARDS,
  HOSTED_MODELS,
  recordRequests,
  requestText,
  runAction,
  ScriptedAdapter,
  sectionsOf,
  worldPicks,
  type Adapter,
  type ModelHandle,
  type SentRequest,
  type WorldPick,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const to = {
  provider: 'anthropic' as const,
  name: 'Anthropic',
  route: 'key' as const,
  host: 'api.anthropic.com',
}

describe('recording requests', () => {
  it('keeps a copy of each request, where it went, its usage and its cost', async () => {
    const ad = new ScriptedAdapter([{ text: 'Hello.' }])
    const seen: SentRequest[] = []
    const rec = recordRequests(
      ad,
      {
        run: 'run-1',
        model: { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
        to,
        price: (u) => ({ unit: 'usd', value: u.inputTokens / 1000 }),
      },
      (r) => seen.push(r),
    )
    const system = [{ text: 'You are Shiro.', label: 'instructions' as const }]
    await complete(rec, {
      model: 'claude-sonnet-5-5',
      system,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }],
    })
    // Started, then ended: the same record both times.
    expect(seen).toHaveLength(2)
    expect(seen[0]).toBe(seen[1])
    const r = seen[1]!
    expect(r.run).toBe('run-1')
    expect(r.state).toBe('done')
    expect(r.usage).toEqual({ inputTokens: 100, outputTokens: 20 })
    expect(r.cost).toEqual({ unit: 'usd', value: 0.1 })
    expect(r.to.host).toBe('api.anthropic.com')
    // A copy: changing what was passed in later does not change what the inspector shows.
    system[0]!.text = 'Changed.'
    expect(r.request.system[0]!.text).toBe('You are Shiro.')
  })

  it('marks a failed request, and one the caller stopped reading', async () => {
    const failing: Adapter = {
      // eslint-disable-next-line require-yield
      async *stream() {
        throw new AiError('No key', 'auth')
      },
    }
    const seen: SentRequest[] = []
    const info = { run: 'r', model: { id: 'm', name: 'm' }, to }
    const req = { model: 'm', system: [], messages: [] }
    await expect(
      complete(
        recordRequests(failing, info, (r) => seen.push(r)),
        req,
      ),
    ).rejects.toThrow('No key')
    expect(seen.at(-1)!.state).toBe('failed')
    expect(seen.at(-1)!.error).toBe('No key')

    const long = recordRequests(new ScriptedAdapter([{ text: 'a'.repeat(200) }]), info, (r) =>
      seen.push(r),
    )
    for await (const e of long.stream(req)) if (e.type === 'text') break
    expect(seen.at(-1)!.state).toBe('stopped')

    // A provider's stream ends quietly when the writer stops it: stopped all the same, never ok.
    const stop = new AbortController()
    const quiet: Adapter = {
      async *stream() {
        yield { type: 'text', text: 'Salt' }
        stop.abort()
      },
    }
    await complete(
      recordRequests(quiet, info, (r) => seen.push(r)),
      req,
      stop.signal,
    )
    expect(seen.at(-1)!.state).toBe('stopped')
  })

  it('counts a reply that was cut from its text, with the prompt the provider counted', async () => {
    const seen: SentRequest[] = []
    const info = {
      run: 'r',
      model: { id: 'm', name: 'm' },
      to,
      price: (u: { inputTokens: number; outputTokens: number }) => ({
        unit: 'usd' as const,
        value: u.inputTokens + u.outputTokens,
      }),
    }
    const req = {
      model: 'm',
      system: [{ text: 'x'.repeat(400) }],
      messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'Hi' }] }],
    }
    // Anthropic says the prompt's count first; the stream is then cut mid-reply.
    const cut: Adapter = {
      async *stream() {
        yield { type: 'usage', usage: { inputTokens: 900, outputTokens: 1 } }
        yield { type: 'text', text: 'a'.repeat(80) }
        throw new AiError('The answer stopped before its end', 'network')
      },
    }
    await expect(
      complete(
        recordRequests(cut, info, (r) => seen.push(r)),
        req,
      ),
    ).rejects.toThrow()
    expect(seen.at(-1)).toMatchObject({
      state: 'failed',
      usage: { inputTokens: 900, outputTokens: 20 },
      estimated: true,
      cost: { unit: 'usd', value: 920 },
    })
    // An OpenAI stream gives no count before its end: the prompt is counted from the request.
    const silent: Adapter = {
      async *stream() {
        yield { type: 'text', text: 'a'.repeat(40) }
        throw new AiError('cut', 'network')
      },
    }
    await expect(
      complete(
        recordRequests(silent, info, (r) => seen.push(r)),
        req,
      ),
    ).rejects.toThrow()
    expect(seen.at(-1)!.usage).toEqual({ inputTokens: 101, outputTokens: 10 })
    // Refused before a word: nothing ran, nothing is counted.
    const refused: Adapter = {
      // eslint-disable-next-line require-yield
      async *stream() {
        throw new AiError('402', 'credits')
      },
    }
    await expect(
      complete(
        recordRequests(refused, info, (r) => seen.push(r)),
        req,
      ),
    ).rejects.toThrow()
    expect(seen.at(-1)!.usage).toBeUndefined()
    expect(seen.at(-1)!.cost).toBeNull()
  })

  it('labels and prices a call as the model Shiro Cloud says it ran', async () => {
    const seen: SentRequest[] = []
    const swapped: Adapter = {
      async *stream() {
        yield { type: 'served', model: 'claude-haiku-5-5', route: 'fallback' }
        yield { type: 'text', text: 'Hello.' }
        yield { type: 'usage', usage: { inputTokens: 100, outputTokens: 20 } }
        yield { type: 'stop', reason: 'end' }
      },
    }
    const r = await complete(
      recordRequests(
        swapped,
        {
          run: 'r',
          model: { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
          to: { ...to, provider: 'shiro', route: 'cloud' },
          price: (_u, model) => ({ unit: 'credits', value: model === 'claude-haiku-5-5' ? 1 : 9 }),
          nameOf: () => 'Claude Haiku 5.5',
        },
        (x) => seen.push(x),
      ),
      { model: 'claude-sonnet-5-5', system: [], messages: [] },
    )
    // The reply itself is untouched by what ran.
    expect(r).toMatchObject({ text: 'Hello.', stop: 'end' })
    expect(seen.at(-1)).toMatchObject({
      model: { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
      asked: { id: 'claude-sonnet-5-5' },
      paid: 'fallback',
      cost: { unit: 'credits', value: 1 },
    })
  })

  it('splits a request into labelled layers, messages and tools, with token estimates', () => {
    const sections = sectionsOf({
      model: 'm',
      system: [
        { text: 'Rules', label: 'instructions' },
        { text: 'Project: "Salt"', label: 'project' },
        { text: 'Untitled layer' },
      ],
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'Read the harbour scene.' }] },
        {
          role: 'assistant',
          content: [{ type: 'tool_call', id: 'c1', name: 'read', input: { scene: 'x' } }],
        },
        { role: 'user', content: [{ type: 'tool_result', id: 'c1', content: 'Mara reached…' }] },
      ],
      tools: [{ name: 'read', description: 'Reads a scene.', parameters: {} }],
    })
    expect(sections.map((s) => [s.part, s.label])).toEqual([
      ['system', 'instructions'],
      ['system', 'project'],
      ['system', undefined],
      ['user', undefined],
      ['tool_call', 'read'],
      ['tool_result', 'read'],
      ['tools', undefined],
    ])
    expect(sections[3]!.tokens).toBe(Math.ceil('Read the harbour scene.'.length / 4))
    expect(sections[6]!.text).toBe('read: Reads a scene.')
  })

  it('writes a request out as text for copying', () => {
    const text = requestText({
      id: 'x',
      run: 'r',
      at: '',
      model: { id: 'claude-sonnet-5-5', name: 'Sonnet' },
      to,
      request: {
        model: 'claude-sonnet-5-5',
        system: [{ text: 'Rules', label: 'instructions' }],
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }],
        temperature: 0.8,
      },
      state: 'done',
      cost: null,
    })
    expect(text).toContain('Model: claude-sonnet-5-5 (Anthropic, api.anthropic.com)')
    expect(text).toContain('Temperature: 0.8')
    expect(text).toContain('## system (instructions)\n\nRules')
    expect(text).toContain('## user\n\nHi')
  })
})

describe('why World entries go', () => {
  it('names the reason for each entry, pinned first, and never sends one left out', async () => {
    const b = await makeBook()
    const port = b.world!.list().find((e) => e.name === 'Port Laurent')!
    const joss = b.world!.list().find((e) => e.name === 'Joss Tamberlane')!
    const why = (p: WorldPick[]) => p.map((x) => [x.entry.name, x.why, x.mentions])
    const text = 'Joss waited. “Joss,” Mara said.'
    expect(why(worldPicks(b, text, 10))).toEqual([
      ['Joss Tamberlane', 'named', 2],
      ['Mara Vey', 'named', 1],
    ])
    expect(why(worldPicks(b, 'The grey water.', 10))).toEqual([['Mara Vey', 'cast', 0]])
    expect(why(worldPicks(b, text, 10, { pinned: [port.id], excluded: [joss.id] }))).toEqual([
      ['Port Laurent', 'pinned', 0],
      ['Mara Vey', 'named', 1],
    ])
    // Pinned entries go even past the limit.
    expect(why(worldPicks(b, text, 1, { pinned: [port.id] }))).toEqual([
      ['Port Laurent', 'pinned', 0],
    ])
  })

  it('labels the chat context and leaves out what the writer excluded', async () => {
    const b = await makeBook()
    const joss = b.world!.list().find((e) => e.name === 'Joss Tamberlane')!
    const input = {
      harness: 'agent' as const,
      focus: { view: 'write' as const, scene: sceneId(b, 'The Harbour') },
      viewOn: true,
      pinned: [],
      skills: [],
      memory: 'Joss is based on my grandfather.',
      locale: 'en' as const,
      mode: 'manual' as const,
    }
    const c = buildContext(b, input)
    expect(c.system.map((s) => s.label)).toEqual(['instructions', 'project', 'memory'])
    const entries = c.sees.filter((s) => s.kind === 'entry')
    expect(entries.map((s) => [s.label, s.why])).toEqual([
      ['Mara Vey', 'named'],
      ['Joss Tamberlane', 'named'],
    ])
    expect(entries[0]!.mentions).toBeGreaterThan(0)

    const out = buildContext(b, { ...input, excluded: [joss.id] })
    expect(out.sees.map((s) => s.label)).not.toContain('Joss Tamberlane')
    expect(out.focusText).not.toContain('Joss Tamberlane')
  })

  it('tells the caller which entries an action sent, and follows its pins and exclusions', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const port = b.world!.list().find((e) => e.name === 'Port Laurent')!
    const mara = b.world!.list().find((e) => e.name === 'Mara Vey')!
    const ad = new ScriptedAdapter([{ text: 'The ferry horn sounded across the grey water.' }])
    const handle: ModelHandle = { adapter: ad, id: 't', name: 'T', profile }
    let picks: WorldPick[] = []
    await runAction({
      action: builtinAction('continue'),
      model: () => handle,
      book: b,
      place: { scene: id, before: 'Joss said.', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      world: { pinned: [port.id], excluded: [mara.id] },
      onWorld: (p) => (picks = p),
    })
    expect(picks.map((p) => [p.entry.name, p.why])).toEqual([
      ['Port Laurent', 'pinned'],
      ['Joss Tamberlane', 'named'],
    ])
    const sent = JSON.stringify(ad.requests[0]!.messages)
    expect(sent).toContain('Port Laurent')
    expect(sent).not.toContain('age: 27')
    expect(ad.requests[0]!.system.map((s) => s.label)).toEqual(['instructions', 'project'])
  })

  it('follows the same pins and exclusions when it writes the rest of a scene beat by beat', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(id, { beats: ['The ferry is gone', 'Joss arrives late'] })
    const joss = b.world!.list().find((e) => e.name === 'Joss Tamberlane')!
    const prose = Array.from({ length: 200 }, (_, i) => (i % 9 === 8 ? 'waves.' : 'grey')).join(' ')
    const ad = new ScriptedAdapter([{ text: '{"next": 1}' }, { text: prose }, { text: prose }])
    const handle: ModelHandle = { adapter: ad, id: 't', name: 'T', profile }
    let picks: WorldPick[] = []
    await runAction({
      action: builtinAction('continue'),
      model: () => handle,
      book: b,
      place: { scene: id, before: '“You’re late,” Joss said.', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      world: { excluded: [joss.id] },
      onWorld: (p) => (picks = p),
    })
    expect(ad.requests.length).toBeGreaterThan(1)
    expect(JSON.stringify(ad.requests.map((r) => r.messages))).not.toContain(
      'Joss Tamberlane (character',
    )
    expect(picks.map((p) => p.entry.name)).not.toContain('Joss Tamberlane')
    expect(picks.length).toBeGreaterThan(0)
  })
})
