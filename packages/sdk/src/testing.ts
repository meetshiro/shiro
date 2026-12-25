import { createPluginHost, type HostServices } from './host'
import { parseManifest, type PluginManifest } from './manifest'
import { definePlugin, type Shiro } from './plugin'
import type { Port } from './protocol'
import type { CommentDraft, FetchAnswer, Suggestion } from './types'

/**
 * `@shiro/sdk/test` (plugins spec section 13): runs a plugin against a fake Shiro in a unit test,
 * with the same host and the same permission checks as the app.
 *
 * ```ts
 * const t = await testPlugin(manifest, setup, { scenes: [{ title: 'Arrival', body: 'The tide…' }] })
 * await t.host.runCommand('count')
 * expect(t.notes).toEqual(['1 scene'])
 * ```
 */
export interface FakeScene {
  title: string
  body: string
  chapter?: string
  synopsis?: string
}

export interface TestOptions {
  title?: string
  language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  scenes?: FakeScene[]
  /** What `shiro.ai` answers; defaults to echoing the prompt. */
  ai?: (prompt: string) => string | Promise<string>
  /** Answers for `shiro.fetch`, by URL. */
  fetch?: Record<string, string>
  /** Replaces any of the fake services. */
  services?: Partial<HostServices>
  timeout?: number
}

/** Two ends of an in-memory channel: what one posts, the other receives. */
function channel(): [Port, Port] {
  const listeners: [Set<(e: { data: unknown }) => void>, Set<(e: { data: unknown }) => void>] = [
    new Set(),
    new Set(),
  ]
  const end = (mine: 0 | 1): Port => ({
    postMessage: (m) => {
      const data = structuredClone(m)
      queueMicrotask(() => listeners[mine === 0 ? 1 : 0].forEach((l) => l({ data })))
    },
    addEventListener: (_t, l) => void listeners[mine].add(l),
    removeEventListener: (_t, l) => void listeners[mine].delete(l),
  })
  return [end(0), end(1)]
}

export async function testPlugin(
  manifest: PluginManifest | Record<string, unknown>,
  setup: (shiro: Shiro) => void | Promise<void>,
  o: TestOptions = {},
) {
  const m =
    'contributes' in manifest && Array.isArray((manifest as PluginManifest).permissions)
      ? (() => {
          const r = parseManifest(manifest)
          if (!r.ok) throw new Error(r.errors.join('\n'))
          return r.manifest
        })()
      : (manifest as PluginManifest)
  const scenes = (o.scenes ?? []).map((s, i) => ({ ...s, id: `scene-${i + 1}` }))
  const words = (t: string) => t.split(/\s+/).filter(Boolean).length
  const notes: string[] = []
  const suggestions: Suggestion[][] = []
  const comments: CommentDraft[] = []
  const storage = new Map<string, unknown>()
  const services: HostServices = {
    project: async () => ({
      id: 'test',
      title: o.title ?? 'Test book',
      type: 'novel',
      language: o.language ?? 'en',
      words: scenes.reduce((n, s) => n + words(s.body), 0),
      scenes: scenes.length,
    }),
    outline: async () =>
      scenes.map((s, i) => ({
        id: s.id,
        title: s.title,
        chapter: s.chapter ?? 'Chapter 1',
        chapterId: s.chapter ?? 'chapter-1',
        n: i + 1,
        words: words(s.body),
        locked: false,
        ...(s.synopsis ? { synopsis: s.synopsis } : {}),
      })),
    scene: async (id) => {
      const s = scenes.find((x) => x.id === id)
      if (!s) throw new Error(`No scene ${id}`)
      return { id: s.id, title: s.title, body: s.body, meta: {} }
    },
    suggest: async (_p, changes) => {
      suggestions.push(changes)
      return `proposal-${suggestions.length}`
    },
    addComment: async (_p, c) => {
      comments.push(c)
      return `comment-${comments.length}`
    },
    fetch: async (url): Promise<FetchAnswer> => {
      const body = o.fetch?.[url]
      return body === undefined
        ? { status: 404, headers: {}, body: '' }
        : { status: 200, headers: { 'content-type': 'text/plain' }, body }
    },
    ai: async (prompt) => (o.ai ? o.ai(prompt) : prompt),
    storageGet: async (_p, key) => storage.get(key),
    storageSet: async (_p, key, value) => void storage.set(key, value),
    notify: async (_p, text) => void notes.push(text),
    approveHost: async () => true,
    ...o.services,
  }
  const [hostEnd, pluginEnd] = channel()
  const plugin = definePlugin(setup, pluginEnd)
  const host = createPluginHost(m, hostEnd, services, { timeout: o.timeout ?? 5000 })
  await plugin.ready
  await host.ready
  return { host, manifest: m, notes, suggestions, comments, storage }
}
