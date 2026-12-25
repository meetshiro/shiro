import { listInbox } from '@shiro/core'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { useInboxStore } from '../src/stores/inbox'
import { useWorkspaceStore } from '../src/stores/workspace'

// What's wrong, "Save to my book" (docs/decks.md): a worksheet goes to the Inbox of the book the
// writer picks, open or not, or to Unsorted; with nowhere to write, nothing is kept.

const book = (id: string, title: string) => ({
  '.shiro/project.json': JSON.stringify({ id, title, type: 'novel', language: 'en', schema: 1 }),
  'Manuscript/01 One/01 Harbour.md': `---\nid: S-${id}\ntype: scene\n---\n\nRain.\n`,
})

async function open() {
  const backend = new MemoryBackend({ P: book('P', 'Salt'), Q: book('Q', 'Ash') })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  return app.runWithContext(async () => {
    expect(await useWorkspaceStore().open('P')).toBe(true)
    return { backend, inbox: useInboxStore() }
  })
}

describe('a capture sent to a chosen Inbox', () => {
  it('lands in a book that is not open', async () => {
    const { backend, inbox } = await open()
    const item = await inbox.addTo('Q', { title: 'It drags in the middle.', text: '**Why?**\nNo.' })
    expect(item?.title).toBe('It drags in the middle.')
    const there = await listInbox(await backend.fs('Q'))
    expect(there.map((i) => i.title)).toEqual(['It drags in the middle.'])
    expect(await listInbox(await backend.fs('P'))).toEqual([])
  })

  it('lands in the open book, which the Inbox then shows', async () => {
    const { inbox } = await open()
    await inbox.addTo('P', { title: 'Mine', text: 'Kept.' })
    expect(inbox.items.map((i) => i.title)).toEqual(['Mine'])
  })

  it('keeps nothing in Unsorted when there is no personal inbox', async () => {
    const { inbox } = await open()
    expect(await inbox.addTo('unsorted', { text: 'Lost?' })).toBeNull()
  })
})
