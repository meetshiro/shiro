import { complete } from '@shiro/ai'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { MemoryBackend, tabSecrets } from '../src/backend/memory'
import { BackendKey, type LocalModels } from '../src/backend/types'
import { useAiStore } from '../src/stores/ai'

const E2B = 'gemma-4-E2B-it-Q4_0.gguf'
const E4B = 'gemma-4-E4B-it-Q4_0.gguf'

function openAi(backend: MemoryBackend) {
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  return app.runWithContext(() => useAiStore())
}

describe('OpenRouter keys', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('checks authentication before saving and sends the saved key on chat requests', async () => {
    const key = 'openrouter-test-key'
    const modelId = 'anthropic/claude-sonnet-5-5'
    const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      const { hostname, pathname: path } = new URL(String(url))
      if (hostname !== 'openrouter.ai') return new Response(null, { status: 404 })
      if (path === '/api/v1/models') return Response.json({ data: [{ id: modelId }] })
      const auth = new Headers(init?.headers).get('authorization')
      if (auth !== `Bearer ${key}`) return new Response(null, { status: 401 })
      if (path === '/api/v1/key') return Response.json({ data: { label: 'Test key' } })
      expect(path).toBe('/api/v1/chat/completions')
      expect(JSON.parse(String(init?.body)).model).toBe(modelId)
      const chunk = { choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }] }
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
        headers: { 'content-type': 'text/event-stream' },
      })
    })
    const open = () => openAi(Object.assign(new MemoryBackend({}), { fetch }))

    const ai = open()
    await expect(ai.checkKey('openrouter', 'invalid')).resolves.toEqual({
      ok: false,
      why: 'refused',
    })
    const pasted = ` ${key} `
    await expect(ai.checkKey('openrouter', pasted)).resolves.toEqual({ ok: true })
    await ai.setKey('openrouter', pasted)
    await nextTick()
    expect(localStorage.getItem('shiro.ai')).not.toContain(key)

    const reopened = open()
    await reopened.discover()
    const ref = { route: 'key', provider: 'openrouter', modelId } as const
    expect(reopened.choices.map((choice) => choice.ref)).toContainEqual(ref)
    const model = await reopened.handle('chat', ref)
    expect(model?.id).toBe(modelId)
    await expect(
      complete(model!.adapter, {
        model: modelId,
        system: [],
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }],
      }),
    ).resolves.toMatchObject({ text: 'Hello' })
  })
})

describe('models entered by ID', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('keeps the model usable across discovery failures and reloads without storing the key in settings', async () => {
    const modelId = 'claude-writing-preview'
    const model = { route: 'key', provider: 'anthropic', modelId } as const
    const key = 'anthropic-test-key'
    let available = false
    const fetch = vi.fn<typeof globalThis.fetch>(async (url) => {
      if (String(url) !== 'https://api.anthropic.com/v1/models')
        return new Response(null, { status: 404 })
      if (!available) return new Response(null, { status: 503 })
      return Response.json({ data: [{ id: modelId, display_name: 'Claude Writing Preview' }] })
    })
    const open = () =>
      openAi(Object.assign(new MemoryBackend({}), { fetch, secrets: tabSecrets() }))

    const ai = open()
    await ai.setKey('anthropic', key)
    await ai.discover(['anthropic'])
    expect(ai.choices).toEqual([])
    ai.addModelById('anthropic', ` ${modelId} `)
    ai.addModelById('anthropic', modelId)
    expect(ai.choices.map((c) => c.ref)).toEqual([model])
    expect(ai.refFor('chat', model)).toEqual(model)
    await nextTick()
    expect(localStorage.getItem('shiro.ai')).toContain(modelId)
    expect(localStorage.getItem('shiro.ai')).not.toContain(key)

    fetch.mockClear()
    const reopened = open()
    await reopened.discover()
    expect(reopened.choices.map((c) => c.ref)).toEqual([model])
    expect(fetch).toHaveBeenCalledWith('https://api.anthropic.com/v1/models', {
      headers: expect.objectContaining({ 'x-api-key': key }),
    })

    available = true
    await reopened.discover(['anthropic'])
    expect(reopened.choices.map((c) => c.name)).toEqual(['Claude Writing Preview'])
    available = false
    await reopened.discover(['anthropic'])
    reopened.setMain(model)
    reopened.removeManualModel('anthropic', modelId)
    expect(reopened.choices).toEqual([])
    expect(reopened.refFor('chat')).toBeNull()
  })
})

/** A desktop backend with downloaded models (one unless told) and no server running yet. */
function desktop(files = [E2B]) {
  const calls: string[] = []
  let running: string | null = null
  const local: LocalModels = {
    installed: async () => files.map((file) => ({ file, size: 2.6e9 })),
    download: async () => {},
    pause: async () => {},
    cancel: async () => {},
    remove: async () => {},
    downloads: async () => [],
    addFile: async () => null,
    start: async (file, context) => {
      calls.push(`start ${file} ${context}`)
      if (running === file) return
      await new Promise((r) => setTimeout(r, 10))
      running = file
    },
    startSearch: async (file) => {
      calls.push(`search ${file}`)
    },
    stop: async () => {},
    running: async () => running,
  }
  const fetch = (async (url: string) => {
    const path = new URL(url).pathname
    calls.push(`${path} ${running ?? 'down'}`)
    return new Response('{}', { status: 500 })
  }) as typeof globalThis.fetch
  const backend = Object.assign(new MemoryBackend({}), { local, fetch })
  return { ai: openAi(backend), calls }
}

async function drain(stream: AsyncIterable<unknown>) {
  try {
    for await (const _ of stream) void _
  } catch {
    // The fake server answers 500; only the order of calls matters here.
  }
}

describe('downloaded local models', () => {
  beforeEach(() => localStorage.clear())

  it('can be picked before the server runs them', async () => {
    const { ai } = desktop()
    await ai.discover(['llamacpp'])
    expect(ai.choices).toContainEqual(
      expect.objectContaining({
        ref: { route: 'local', provider: 'llamacpp', modelId: E2B },
        name: 'Gemma 4 E2B',
        local: true,
      }),
    )
  })

  it('start the server before any request reaches it', async () => {
    const { ai, calls } = desktop()
    ai.setMain({ route: 'local', provider: 'llamacpp', modelId: E2B })
    const h = await ai.handle('chat')
    expect(h).not.toBeNull()
    const req = {
      system: [],
      messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'Hello' }] }],
    }
    await Promise.all([
      drain(h!.adapter.stream({ model: h!.id, ...req })),
      drain(h!.adapter.stream({ model: h!.id, ...req })),
    ])
    expect(calls[0]).toMatch(new RegExp(`^start ${E2B} \\d+$`))
    expect(calls.filter((c) => c.startsWith('start'))).toHaveLength(2)
    expect(calls.filter((c) => c.endsWith('down'))).toEqual([])
  })
})

describe('local models switched off in Local models', () => {
  beforeEach(() => localStorage.clear())
  const local = (modelId: string) => ({
    route: 'local' as const,
    provider: 'llamacpp' as const,
    modelId,
  })

  it('stay on this computer but leave the model menus', async () => {
    const { ai } = desktop([E2B, E4B])
    await ai.discover(['llamacpp'])
    expect(ai.localShown('llamacpp', E2B)).toBe(true)
    ai.setLocalShown('llamacpp', E2B, false)
    expect(ai.localShown('llamacpp', E2B)).toBe(false)
    expect(ai.choices.map((c) => c.ref.modelId)).toEqual([E4B])
    expect(ai.providers.llamacpp?.hidden).toEqual([E2B])
    // Back on, nothing is left saved.
    ai.setLocalShown('llamacpp', E2B, true)
    expect(ai.choices.map((c) => c.ref.modelId)).toEqual([E2B, E4B])
    expect(ai.providers.llamacpp).toEqual({})
  })

  it('move Shiro to the next model when it wrote with the one switched off', async () => {
    const { ai } = desktop([E2B, E4B])
    await ai.discover(['llamacpp'])
    ai.setMain(local(E2B))
    ai.setLocalShown('llamacpp', E2B, false)
    expect(ai.moveMainOff(local(E2B))).toBe('Gemma 4 E4B')
    expect(ai.main).toEqual(local(E4B))
    // Switching off a model Shiro does not write with moves nothing.
    expect(ai.moveMainOff(local(E2B))).toBeNull()
    expect(ai.main).toEqual(local(E4B))
  })
})

describe('model names', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('names a key model by what its provider lists, not by its id', () => {
    const ai = openAi(new MemoryBackend({}))
    const ref = { route: 'key', provider: 'google', modelId: 'gemini-9-test' } as const
    expect(ai.nameOf(ref)).toBe('gemini-9-test')
    ai.found = { ...ai.found, google: [{ id: 'gemini-9-test', name: 'Gemini 9 Test' }] }
    expect(ai.nameOf(ref)).toBe('Gemini 9 Test')
    const sonnet = { route: 'cloud', provider: 'shiro', modelId: 'claude-sonnet-5-5' } as const
    expect(ai.nameOf(sonnet)).toBe('Claude Sonnet 5.5')
  })
})
