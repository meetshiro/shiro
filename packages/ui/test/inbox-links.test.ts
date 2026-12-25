import { listInbox } from '@shiro/core'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend, type SharedCapture } from '../src/backend/types'
import type { NativeDictation } from '../src/dictation'
import { useInboxStore } from '../src/stores/inbox'
import { useWorkspaceStore } from '../src/stores/workspace'

// The Inbox as the phone's widgets and links open it, and as shares from other apps reach it.

// A recording's samples, without a browser's audio decoder.
vi.mock('../src/dictation/memo', async (load) => ({
  ...(await load<typeof import('../src/dictation/memo')>()),
  decodeMemo: async () => new Int16Array(1600),
}))

async function open(extra: Partial<Backend> = {}) {
  const backend = Object.assign(
    new MemoryBackend({
      P: {
        '.shiro/project.json': JSON.stringify({
          id: 'P',
          title: 'Salt',
          type: 'novel',
          language: 'en',
          schema: 1,
        }),
        'Manuscript/01 One/01 Harbour.md': '---\nid: S1\ntype: scene\n---\n\nRain.\n',
      },
    }),
    extra,
  )
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore()
    expect(await workspace.open('P')).toBe(true)
    return { workspace, inbox: useInboxStore() }
  })
}

describe('the Inbox opened by a link', () => {
  it('opens in the mode asked, and marks what is caught as the link’s', async () => {
    const { inbox, workspace } = await open()
    inbox.openWith({ mode: 'voice', via: 'widget' })
    expect(inbox.open).toBe(true)
    expect(inbox.mode).toBe('voice')
    const item = await inbox.add({ text: 'A heron on the pier' })
    expect(item?.source).toBe('widget')
    // Closed: the next capture is the app's own again.
    inbox.open = false
    await nextTick()
    expect(inbox.mode).toBeNull()
    const own = await inbox.add({ text: 'Later' })
    expect(own?.source).not.toBe('widget')
    const all = await listInbox(workspace.vault!.fs)
    expect(all.map((i) => i.source).sort()).toEqual([own!.source, 'widget'].sort())
  })

  it('still opens with a passage, as Write sends it', async () => {
    const { inbox } = await open()
    inbox.openWith('A passage')
    expect(inbox.draft).toBe('A passage')
    expect(inbox.mode).toBeNull()
    expect(inbox.via).toBeNull()
  })
})

describe('shares from other apps', () => {
  it('writes out a shared recording on the phone, as a memo is', async () => {
    const heard: number[] = []
    const dictation: NativeDictation = {
      kind: 'system',
      ready: async () => 'ready',
      start: async () => ({ stop: async () => {} }),
      transcribe: async ({ pcm }) => {
        heard.push(pcm.length)
        return 'Buy salt for the harbour scene'
      },
    }
    const share: SharedCapture = {
      files: [{ name: 'Harbour.m4a', data: new Uint8Array([0, 0, 0, 24]) }],
      at: '2026-11-15T10:00:00Z',
    }
    let given = false
    const { inbox, workspace } = await open({
      dictation,
      shared: {
        take: async () => {
          if (given) return []
          given = true
          return [share]
        },
      },
    })
    await inbox.takeShared()
    await vi.waitFor(async () => {
      const [item] = await listInbox(workspace.vault!.fs)
      expect(item?.kind).toBe('voice')
      expect(item?.source).toBe('share')
      expect(item?.body).toContain('Buy salt for the harbour scene')
    })
    expect(heard).toEqual([1600])
  })
})
