import { describe, expect, it } from 'vitest'
import {
  buildContext,
  DEFAULT_GUARDS,
  localWindow,
  measureLocal,
  needsCompaction,
  newConversation,
  requestWindow,
  runTurn,
  ScriptedAdapter,
  UNTESTED,
  type ChatRequest,
  type TurnInput,
} from '../src'
import { makeBook, sceneId } from './helpers'

describe('local window sizing', () => {
  it('keeps room for the OS and weights, respecting model limits and agent tools', () => {
    const laptop = { machine: 'test', memory: 8 }
    const profile = { ...UNTESTED, context: 65536 }
    expect(localWindow(profile, 4 * 1024 ** 3, laptop)).toBe(16384)
    expect(localWindow(profile, 6 * 1024 ** 3, laptop)).toBe(8192)
    expect(localWindow({ ...profile, harness: 'agent' }, 6 * 1024 ** 3, laptop)).toBe(32768)
    expect(localWindow(UNTESTED, 1024 ** 3, laptop)).toBe(8192)
    expect(localWindow(profile, 0, laptop)).toBe(profile.context)
    expect(localWindow(profile, 1024 ** 3)).toBe(profile.context)
  })

  it('budgets for the requested reply, UTF-8, schemas and tool results', () => {
    const req: ChatRequest = { model: 'm', system: [], messages: [], maxTokens: 80 }
    expect(requestWindow(req, 32768, true)).toBe(4096)
    expect(requestWindow(req, 32768, false)).toBe(8192)
    expect(requestWindow({ ...req, maxTokens: 7800 }, 32768, false)).toBe(16384)
    req.system.push({ text: '界'.repeat(5200) })
    expect(requestWindow(req, 32768, true)).toBe(8192)
    req.messages.push({
      role: 'user',
      content: [{ type: 'tool_result', id: 'call', content: 'a'.repeat(10000) }],
    })
    expect(requestWindow(req, 32768, true)).toBe(16384)
    req.schema = { name: 'story', schema: { description: 'a'.repeat(24000) } }
    expect(requestWindow(req, 32768, true)).toBe(32768)
    expect(requestWindow(req, 8192, true)).toBe(8192)
  })
})

async function chat(harness: 'agent' | 'guided' = 'agent') {
  const book = await makeBook()
  const scene = sceneId(book, 'The Harbour')
  // Snapshot before the agent appends the answer to its working history.
  let sent = ''
  const adapter = new ScriptedAdapter(
    Array.from({ length: 15 }, () => (req: ChatRequest) => {
      sent = JSON.stringify(req.messages)
      return { text: harness === 'agent' ? 'A storm.' : '{"answer":"A storm."}' }
    }),
  )
  const input: TurnInput = {
    book,
    conversation: newConversation(),
    text: 'What happened?',
    active: [],
    skills: [],
    locale: 'en',
    guards: DEFAULT_GUARDS,
    focus: { view: 'write', scene },
    tools: [],
    model: {
      name: 'Test',
      id: 'm',
      route: 'local',
      adapter,
      profile: { ...UNTESTED, harness, structuredOutput: 'grammar', context: 65536 },
    },
  }
  async function ask(text: string) {
    await runTurn({ ...input, text })
    return sent
  }
  return { input, scene, ask, adapter }
}

describe('local chat', () => {
  it.each(['agent', 'guided'] as const)(
    'sends a fresh single view in %s chat, outside instructions',
    async (mode) => {
      const { input, scene, ask, adapter } = await chat(mode)
      await ask('Where was she?')
      const second = await ask('When did she arrive?')
      expect(second.match(/Mara reached the harbour/g)).toHaveLength(1)
      expect(JSON.stringify(input.conversation.turns)).not.toContain('Mara reached the harbour')
      expect(second.indexOf('Mara reached')).toBeLessThan(second.indexOf('Where was she?'))
      expect(JSON.stringify(adapter.requests[1]!.system)).not.toContain('Mara reached')
      await input.book.vault.saveScene(scene, 'A replacement passage.')
      const next = await ask('What changed?')
      expect(next).not.toContain('Mara reached')
      expect(next).toContain('A replacement passage.')
      input.conversation.viewOff = true
      expect(await ask('What can you see?')).not.toContain('A replacement passage.')
    },
  )

  it.each(['agent', 'guided'] as const)(
    'alternates the roles in %s chat, as chat templates such as Gemma’s require',
    async (mode) => {
      const { ask } = await chat(mode)
      for (const text of ['Where was she?', 'And then?', 'Why?']) {
        const roles = (JSON.parse(await ask(text)) as { role: string }[]).map((m) => m.role)
        expect(roles).toEqual(roles.map((_, i) => (i % 2 ? 'assistant' : 'user')))
      }
    },
  )

  it('drops the old view after switching from a hosted transcript', async () => {
    const { input, scene, ask } = await chat()
    input.model.route = 'key'
    expect(await ask('Where?')).toContain('Mara reached')
    await input.book.vault.saveScene(scene, 'A secret.', { ai: 'never' })
    input.model.route = 'local'
    const next = await ask('When?')
    expect(next).toContain('Where?')
    expect(next).not.toMatch(/Mara reached|A secret/)
  })

  it('avoids retransmitting the same scene across a long agent conversation', async () => {
    async function replay(route: 'local' | 'key') {
      const { input, scene, ask } = await chat()
      input.model.route = route
      await input.book.vault.saveScene(scene, 'Mara crossed the bay. '.repeat(450))
      let last = ''
      for (let i = 0; i < 12; i++) last = await ask('Consider tide ' + i)
      expect(last).toContain('Consider tide 0')
      expect(last).toContain('Consider tide 11')
      expect(
        needsCompaction(
          input.conversation,
          { ...input.model.profile, context: 32768 },
          route === 'local',
        ),
      ).toBe(route !== 'local')
      return last.length
    }
    const local = await replay('local')
    const baseline = await replay('key')
    expect(local).toBeLessThan(baseline / 10)
  })

  it('drops a previous exchange as a unit and retains the current tool request and result', async () => {
    const { input, scene, ask } = await chat()
    await ask('Old question ' + 'z'.repeat(40000))
    input.model.profile.context = 8192
    input.tools = ['read']
    const reader = new ScriptedAdapter([
      { calls: [{ name: 'read', input: { what: 'scene', id: scene } }] },
      { text: 'After the storm.' },
    ])
    input.model.adapter = reader
    const reply = await runTurn({ ...input, text: 'Please read it now.' })
    expect(reply.error).toBeUndefined()
    const sent = JSON.stringify(reader.requests[1]!.messages)
    expect(sent).not.toContain('Old question')
    expect(sent).toContain('Please read it now.')
    expect(sent).toContain('tool_call')
    expect(sent).toContain('tool_result')
    expect(sent.match(/Current view \(reference material\)/g)).toHaveLength(1)
  })

  it('finds a relevant paragraph away from the cursor and skips hidden chapter contents', async () => {
    const book = await makeBook()
    const scene = sceneId(book, 'The Harbour')
    const other = sceneId(book, 'The Wheelhouse')
    await book.vault.saveScene(
      scene,
      'The astrolabe was broken.\n\n' + 'High tide.\n\n'.repeat(2000) + 'The last line.',
    )
    await book.vault.saveScene(other, 'A private passage.', { ai: 'never' })
    const options = {
      harness: 'guided',
      focus: { view: 'write', scene, cursorBefore: 'The last line.' },
      viewOn: true,
      memory: '',
      locale: 'en',
      mode: 'manual',
      local: { context: 8192, question: 'Where is the astrolabe?' },
    } as const
    const ctx = buildContext(book, { ...options, skills: [], pinned: [] })
    expect(ctx.focusText).toContain('¶1 The astrolabe was broken.')
    expect(ctx.focusText).toContain('The last line.')
    expect(ctx.focusText.length).toBeLessThan(6000)
    const pinned = buildContext(book, {
      ...options,
      skills: [],
      viewOn: false,
      excluded: [scene],
      pinned: [{ kind: 'chapter', id: book.vault.parentOf(scene)!.id }],
    })
    expect(pinned.focusText).not.toMatch(/astrolabe|Wheelhouse|private passage/)
  })
})

describe('offline speed test', () => {
  it('uses the same sample with different questions and reports both replies', async () => {
    const adapter = new ScriptedAdapter([{ text: 'It left.' }, { text: 'The quay.' }])
    const result = await measureLocal(adapter, 'test')
    expect(result.first.firstTextMs).toBeLessThanOrEqual(result.first.elapsedMs)
    expect(result.repeat.usage.outputTokens).toBe(20)
    const prompts = adapter.requests.map((r) => JSON.stringify(r.messages))
    expect(prompts[0]!.slice(0, 1500)).toBe(prompts[1]!.slice(0, 1500))
    expect(prompts[0]).not.toEqual(prompts[1])
    expect(adapter.requests.every((r) => r.model === 'test' && !r.tools)).toBe(true)
  })
  it('honors cancellation between samples', async () => {
    const controller = new AbortController()
    const adapter = new ScriptedAdapter([
      () => {
        controller.abort()
        return { text: 'First.' }
      },
    ])
    await expect(measureLocal(adapter, 'm', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(adapter.requests).toHaveLength(1)
  })
})
