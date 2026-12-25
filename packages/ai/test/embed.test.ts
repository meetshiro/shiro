import { describe, expect, it } from 'vitest'
import {
  AiError,
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  EMBEDDING_SPACES,
  embedder,
  embeddingCredits,
  LOCAL_MODELS,
  newChangeSet,
  currentSearch,
  migrateModelSettings,
  runTool,
  spaceOf,
  type ToolCtx,
} from '../src'
import { makeBook } from './helpers'

const QWEN = EMBEDDING_SPACES['qwen3-embedding-0.6b']!

/** A provider that answers with vectors whose first value is the input's length. */
function fakeFetch(calls: { url: string; body: { model: string; input: string[] } }[]) {
  return (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { model: string; input: string[] }
    calls.push({ url, body })
    const data = body.input
      .map((t, index) => ({ index, embedding: [t.length, ...Array<number>(1023).fill(1)] }))
      .reverse()
    return Response.json({ data, usage: { prompt_tokens: 10 } })
  }) as unknown as typeof fetch
}

describe('the embedder', () => {
  it('prefixes queries only, keeps the order, and cuts vectors to unit length', async () => {
    const calls: { url: string; body: { model: string; input: string[] } }[] = []
    const e = embedder(
      { provider: 'openrouter', baseURL: 'https://openrouter.ai/api/v1/', fetch: fakeFetch(calls) },
      'qwen/qwen3-embedding-4b',
      QWEN,
    )
    const [q] = await e.embed(['burns the letter'], 'query')
    expect(calls[0]!.url).toBe('https://openrouter.ai/api/v1/embeddings')
    expect(calls[0]!.body.input[0]).toBe(`${QWEN.query}burns the letter`)
    expect(q).toHaveLength(512)
    expect(q!.reduce((s, x) => s + x * x, 0)).toBeCloseTo(1, 5)

    const docs = await e.embed(['a', 'bbb'], 'document')
    expect(calls[1]!.body.input).toEqual(['a', 'bbb'])
    expect(docs[0]![0]! < docs[1]![0]!).toBe(true)
  })

  it('reads a book 32 passages a call', async () => {
    const calls: { url: string; body: { model: string; input: string[] } }[] = []
    const e = embedder(
      { provider: 'shiro', baseURL: 'https://api/v1/ai', fetch: fakeFetch(calls) },
      'qwen3-embedding-4b',
      QWEN,
    )
    expect(await e.embed(Array<string>(70).fill('x'), 'document')).toHaveLength(70)
    expect(calls.map((c) => c.body.input.length)).toEqual([32, 32, 6])
  })

  it('says why a provider refused', async () => {
    const f = (async () =>
      Response.json(
        { error: { code: 'paused', message: 'Background work waits' } },
        { status: 402 },
      )) as unknown as typeof fetch
    const e = embedder({ provider: 'shiro', baseURL: 'x', fetch: f }, 'm', QWEN)
    const err = await e.embed(['a'], 'document').catch((x: unknown) => x)
    expect(err).toBeInstanceOf(AiError)
    expect((err as AiError).kind).toBe('paused')
  })
})

describe('search models', () => {
  it('share one space on every local route to Qwen3 Embedding 0.6B, and one on the hosted 4B', () => {
    const file = LOCAL_MODELS.find((m) => m.tier === 'embeddings')!.files[0]!.file
    expect(spaceOf('llamacpp', file).id).toBe('qwen3-embedding-0.6b')
    expect(spaceOf('ollama', 'qwen3-embedding:0.6b').id).toBe('qwen3-embedding-0.6b')
    // No host serves the 0.6B model through the router: Shiro Cloud and an OpenRouter key read
    // with the 4B one, whose vectors are never mixed with a computer's.
    expect(spaceOf('shiro', 'qwen3-embedding-4b').id).toBe('qwen3-embedding-4b')
    expect(spaceOf('openrouter', 'qwen/qwen3-embedding-4b').id).toBe('qwen3-embedding-4b')
    // A search model chosen before the move follows it, on both hosted routes.
    expect(
      migrateModelSettings({
        chains: {},
        search: { route: 'cloud', provider: 'shiro', modelId: 'qwen3-embedding-0.6b' },
      }).search,
    ).toEqual({ route: 'cloud', provider: 'shiro', modelId: 'qwen3-embedding-4b' })
    expect(
      currentSearch({ route: 'key', provider: 'openrouter', modelId: 'qwen/qwen3-embedding-0.6b' })
        .modelId,
    ).toBe('qwen/qwen3-embedding-4b')
    const local = { route: 'local', provider: 'llamacpp', modelId: file } as const
    expect(currentSearch(local)).toBe(local)
    expect(spaceOf('openai', 'text-embedding-3-small').id).toBe('text-embedding-3-small')
    expect(spaceOf('lmstudio', 'nomic-embed-text-v1.5')).toEqual({
      id: 'lmstudio-nomic-embed-text-v1.5',
      name: 'nomic-embed-text-v1.5',
      keep: 1024,
    })
  })

  it('are chosen on their own, never a chat model', () => {
    const chat = { route: 'local' as const, provider: 'llamacpp' as const, modelId: 'g.gguf' }
    const s = { chains: {}, main: chat, quick: chat }
    expect(migrateModelSettings(s as never).search).toBeUndefined()
    const search = { route: 'cloud' as const, provider: 'shiro' as const, modelId: 'q' }
    expect(migrateModelSettings({ ...s, perTask: { embeddings: search } } as never).search).toEqual(
      search,
    )
  })

  it('cost the list price on Cloud, rounded at random in proportion', () => {
    // 80,000 tokens at $0.02 a million is 1.6 credits.
    expect(embeddingCredits(80_000, () => 0.5)).toBe(2)
    expect(embeddingCredits(80_000, () => 0.7)).toBe(1)
    expect(embeddingCredits(1_000, () => 0.999)).toBe(0)
  })
})

describe('the search tool by meaning', () => {
  function ctx(book: Awaited<ReturnType<typeof makeBook>>): ToolCtx {
    return {
      book,
      mode: 'manual',
      changes: newChangeSet('t', 'm'),
      guards: DEFAULT_GUARDS,
      skills: BUILTIN_SKILLS,
      loaded: [],
    }
  }

  it('ranks passages by words with no search model, and names the paragraphs to read', async () => {
    const b = await makeBook()
    const r = await runTool(
      'search',
      { mode: 'meaning', query: 'the scene where she looks for the ferry' },
      ctx(b),
    )
    expect(r.content).toMatch(/^The Harbour \[\w+\] ¶1 to 3: Mara reached/)
    expect(r.content).toContain('by words, with no search model')
  })

  it('never finds a scene the writer hid from Shiro, by words, mentions or meaning', async () => {
    const b = await makeBook()
    const harbour = b.vault.documents().find((n) => n.title === 'The Harbour')!
    await b.vault.saveScene(harbour.id, b.vault.bodyOf(harbour.id), { ai: 'never' })
    for (const [mode, query] of [
      ['text', 'ferry'],
      ['mentions', 'Mara Vey'],
      ['meaning', 'the scene where she looks for the ferry'],
    ] as const) {
      const r = await runTool('search', { mode, query }, ctx(b))
      expect(r.content, mode).not.toContain('The Harbour')
      expect(r.content, mode).not.toContain('ferry but')
    }
  })

  it('uses the app’s search model when there is one, within a chapter', async () => {
    const b = await makeBook()
    let kept = 0
    const c: ToolCtx = {
      ...ctx(b),
      searchMeaning: async (_q, keep) => {
        kept = b.vault
          .documents()
          .filter((n) =>
            keep({ kind: 'doc', source: n.id, title: '', from: 1, to: 1, text: '', hash: 0 }),
          ).length
        return []
      },
    }
    const r = await runTool('search', { mode: 'meaning', query: 'x', chapter: 'Chapter 1' }, c)
    expect(r.content).toBe('No results.')
    expect(kept).toBe(3)
    const none = await runTool('search', { mode: 'meaning', query: 'x', chapter: 'Nope' }, c)
    expect(none.isError).toBe(true)
  })
})
