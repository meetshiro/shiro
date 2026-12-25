import { indexDir, MemoryFs, Vault } from '@shiro/core'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type LocalModels } from '../src/backend/types'
import { useAiStore } from '../src/stores/ai'
import { useMeaningStore } from '../src/stores/meaning'
import { useWorkspaceStore } from '../src/stores/workspace'

const QWEN = 'Qwen3-Embedding-0.6B-Q8_0.gguf'
const SPACE = 'qwen3-embedding-0.6b'

/** A search model that knows two ideas: fire, and the sea. */
function vector(text: string): number[] {
  const t = text.toLowerCase()
  const v = Array<number>(1024).fill(0)
  v[0] = (t.match(/fire|burn|candle|flame|ash/g) ?? []).length
  v[1] = (t.match(/sea|tide|harbour|boat/g) ?? []).length
  v[2] = 0.1
  return v
}

async function desktop(installed = [QWEN]) {
  const calls: string[] = []
  const read: string[] = []
  const local: LocalModels = {
    installed: async () => installed.map((file) => ({ file, size: 6e8 })),
    download: async () => {},
    pause: async () => {},
    cancel: async () => {},
    remove: async () => {},
    downloads: async () => [],
    addFile: async () => null,
    start: async () => {},
    startSearch: async (file) => void calls.push(`search ${file}`),
    stop: async () => {},
    running: async () => null,
  }
  const fetch = (async (url: string, init?: RequestInit) => {
    const u = new URL(url)
    if (u.pathname.endsWith('/embeddings')) {
      calls.push(`${u.host}${u.pathname}`)
      const body = JSON.parse(String(init?.body)) as { input: string[] }
      read.push(...body.input)
      return Response.json({
        data: body.input.map((t, index) => ({ index, embedding: vector(t) })),
      })
    }
    return Response.json({ data: [] })
  }) as typeof globalThis.fetch
  const backend = Object.assign(new MemoryBackend({}), { local, fetch })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const fs = new MemoryFs({
    'Manuscript/01 One/01 Letter.md':
      '---\nid: S1\ntype: scene\n---\n\nShe held the envelope over the candle until the flame took it.\n',
    'Manuscript/01 One/02 Crossing.md':
      '---\nid: S2\ntype: scene\n---\n\nThe boat left the harbour on the evening tide.\n',
  })
  const workspace = app.runWithContext(() => useWorkspaceStore())
  workspace.vault = await Vault.open(fs)
  workspace.currentId = 'P'
  const ai = app.runWithContext(() => useAiStore())
  const meaning = app.runWithContext(() => useMeaningStore())
  await ai.discover(['llamacpp'])
  return { ai, meaning, workspace, fs, calls, read }
}

describe('search by meaning', () => {
  beforeEach(() => localStorage.clear())

  it('picks Shiro’s search model on this computer by itself', async () => {
    const { ai } = await desktop()
    expect(ai.searchRef()).toEqual({ route: 'local', provider: 'llamacpp', modelId: QWEN })
    expect(ai.searchChoices[0]!.space).toBe(SPACE)
  })

  it('reads the book on the search server and keeps a file per scene', async () => {
    const { meaning, fs, calls } = await desktop()
    await meaning.refresh()
    expect(calls[0]).toBe(`search ${QWEN}`)
    expect(calls[1]).toBe('127.0.0.1:8738/v1/embeddings')
    const files = (await fs.list(indexDir(SPACE))).map((f) => f.name).sort()
    expect(files).toEqual(['S1.bin', 'S2.bin'])
    expect(meaning.counts).toEqual({ ready: 2, missing: 0 })
  })

  it('finds a scene from a description that shares none of its words', async () => {
    const { meaning } = await desktop()
    await meaning.refresh()
    const r = await meaning.search('she sets fire to his note')
    expect(r.byMeaning).toBe(true)
    expect(r.hits[0]!.passage.source).toBe('S1')
    expect(r.hits[0]!.passage).toMatchObject({ from: 1, to: 1, title: 'Letter' })
  })

  it('reads again only the passage that changed', async () => {
    const { meaning, workspace, read } = await desktop()
    await meaning.refresh()
    const before = read.length
    await workspace.vault!.saveScene('S2', 'The boat sank by the harbour wall.')
    workspace.touch()
    await meaning.refresh()
    expect(read.slice(before)).toEqual(['Crossing\nThe boat sank by the harbour wall.'])
  })

  it('ranks by words when there is no search model', async () => {
    const { meaning, calls } = await desktop([])
    await meaning.refresh()
    const r = await meaning.search('the scene with the envelope and the candle')
    expect(r.byMeaning).toBe(false)
    expect(r.hits[0]!.passage.source).toBe('S1')
    expect(calls).toEqual([])
  })

  it('reads a book on a Local setup on this computer only', async () => {
    // No search model on this computer, and a key that has one: a Local book is not sent to it.
    const none = await desktop([])
    await none.ai.loadKeys()
    await none.ai.setKey('openrouter', 'sk-test')
    expect(none.ai.searchRef()).toMatchObject({ provider: 'openrouter' })
    none.ai.project = { kind: 'local' }
    expect(none.ai.searchRef()).toBeNull()
    expect(await none.ai.embedder()).toBeNull()

    // With one, a Local book is read by it, whatever search model the other books use.
    const both = await desktop()
    await both.ai.loadKeys()
    await both.ai.setKey('openrouter', 'sk-test')
    both.ai.setSearch(both.ai.searchChoices.find((c) => c.ref.provider === 'openrouter')!.ref)
    expect(both.ai.searchRef()).toMatchObject({ provider: 'openrouter' })
    both.ai.project = { kind: 'local' }
    expect(both.ai.searchRef()).toEqual({ route: 'local', provider: 'llamacpp', modelId: QWEN })
  })

  it('waits for the writer before reading the book with a key', async () => {
    const { ai, meaning, read } = await desktop([])
    await ai.loadKeys()
    await ai.setKey('openrouter', 'sk-test')
    expect(ai.searchRef()).toMatchObject({ provider: 'openrouter' })
    await meaning.refresh()
    expect(read).toEqual([])
    await meaning.refresh(true)
    expect(ai.project.meaning).toBe('any')
    expect(read).toHaveLength(2)
  })
})
