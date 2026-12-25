import { HISTORY_DIR, notebookRoot, Vault, World } from '@shiro/core'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend, type WatchFrom } from '../src/backend/types'
import { createShiroI18n } from '../src/i18n'
import { ENTRY_NOTES, useAgentNewsStore } from '../src/stores/agentNews'
import { useWorkspaceStore } from '../src/stores/workspace'

// An agent on Shiro Cloud (Claude through the connector) changes a cloud book in the server's own
// Vault, with its own History. The writer's app hears it as files changed by sync: the scene and a
// new entry under `.shiro/history/`. Its History had the entries read when the book opened, and
// read them from there again only when told to: the beats' wash, the drawer's news, the line under
// the title, the Board's marks and Follow never saw the agent's change until the book was reopened.

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

async function open() {
  let report: ((paths: string[], from?: WatchFrom) => void) | null = null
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
        'Manuscript/01 One/01 Harbour.md': scene('S1', 'Mara reached the harbour.'),
        'Manuscript/01 One/02 Letter.md': scene('S2', 'She read it twice.'),
        'World/Characters/Mara.md':
          '---\nid: MARA\ntype: character\nage: 34\neyes: grey\n---\n\nShe keeps the lighthouse.\n',
      },
    }),
    {
      // A cloud book: what other devices and agents change comes as `sync`.
      async watch(_id: string, cb: (paths: string[], from?: WatchFrom) => void) {
        report = cb
        return () => (report = null)
      },
    },
  )
  let stores!: {
    workspace: ReturnType<typeof useWorkspaceStore>
    news: ReturnType<typeof useAgentNewsStore>
  }
  mount(
    defineComponent({
      setup() {
        stores = { workspace: useWorkspaceStore(), news: useAgentNewsStore() }
        return () => null
      },
    }),
    {
      global: {
        plugins: [createPinia(), createShiroI18n('en')],
        provide: { [BackendKey as symbol]: backend as unknown as Backend },
      },
    },
  )
  expect(await stores.workspace.open('P')).toBe(true)
  // The app has read the book's history once it opened, as it does (a quarter second later).
  await new Promise((r) => setTimeout(r, 400))
  // The server's own Vault over the same files, as Shiro Cloud opens the book for an agent.
  const fs = await backend.fs('P')
  const server = await Vault.open(fs)
  server.history.enabled = true
  const world = await World.open(fs, notebookRoot(server.project))
  world.history = server.history
  // What it wrote, as the sync server's change names it.
  const written = async () => [
    'Manuscript/01 One/01 Harbour.md',
    ...(await fs.list(HISTORY_DIR)).map((f) => `${HISTORY_DIR}/${f.name}`),
  ]
  return {
    ...stores,
    server,
    world,
    fs,
    written,
    synced: (paths: string[]) => report!(paths, { sync: true }),
  }
}

const by = { what: 'agent', label: 'Claude: edit', source: 'agent' } as const

describe('an agent’s change to a cloud book, heard through sync', () => {
  it('is news in the open book without reopening it', async () => {
    const { news, server, written, synced } = await open()
    await server.history.batch(by, () =>
      server.updateMeta('S1', { beats: '- She lands.\n- She waits.' }),
    )
    synced(await written())

    await vi.waitFor(() => expect(news.of('S1')?.details).toEqual(['beats']), { timeout: 4000 })
    expect(news.fieldNews('S1', 'beats')?.by).toBe('Claude')
    expect(news.working.map((a) => a.name)).toEqual(['Claude'])
    expect(news.working[0]!.place).toEqual({ kind: 'scene', id: 'S1', part: 'details' })
    expect(news.changesBy({ agent: 'Claude' }).length).toBe(1)
  })

  it('is news when its history entry comes in a sync of its own, after the scene', async () => {
    const { news, workspace, server, written, synced } = await open()
    await server.history.batch(by, () => server.updateMeta('S1', { status: 'First draft' }))
    const [scenePath, ...history] = await written()
    synced([scenePath!])
    await vi.waitFor(() => expect(workspace.vault!.node('S1')?.meta.status).toBe('First draft'), {
      timeout: 4000,
    })
    synced(history)
    await vi.waitFor(() => expect(news.fieldNews('S1', 'status')?.by).toBe('Claude'), {
      timeout: 4000,
    })
    // A status an agent set is news with what it is now, wherever news is said.
    expect(news.of('S1')?.details).toEqual(['status'])
    expect(news.detailWords('S1', 'status')).toBe('Status (First draft)')
  })

  it('reaches the book’s history list too', async () => {
    const { workspace, server, written, synced } = await open()
    const before = workspace.historyVersion
    await server.history.batch(by, () => server.updateMeta('S2', { synopsis: 'The letter.' }))
    synced(await written())
    await vi.waitFor(() => expect(workspace.historyVersion).toBeGreaterThan(before), {
      timeout: 4000,
    })
    const list = await workspace.vault!.history.list()
    expect(list.some((e) => e.label === 'Claude: edit')).toBe(true)
  })
})

describe('an agent’s change to a World page', () => {
  it('says which fields changed and what they held, until the writer has seen them', async () => {
    const { news, workspace, server, world, fs, synced } = await open()
    await server.history.batch(by, () =>
      world.update(
        'MARA',
        { age: 35, eyes: undefined, scar: 'Left hand' },
        'She left the lighthouse.\n',
      ),
    )
    synced([
      'World/Characters/Mara.md',
      ...(await fs.list(HISTORY_DIR)).map((f) => `${HISTORY_DIR}/${f.name}`),
    ])
    await vi.waitFor(() => expect(workspace.world!.get('MARA')?.data.age).toBe(35), {
      timeout: 4000,
    })
    await vi.waitFor(
      () =>
        expect(Object.keys(news.entryOf('MARA')?.fields ?? {}).sort()).toEqual(
          [ENTRY_NOTES, 'age', 'eyes', 'scar'].sort(),
        ),
      { timeout: 4000 },
    )
    const mara = news.entryOf('MARA')!
    expect(mara.by).toBe('Claude')
    expect(mara.fields.age!.from).toBe(34)
    expect(mara.fields.eyes!.from).toBe('grey')
    expect(mara.fields.scar!.from).toBeUndefined()
    expect(mara.fields[ENTRY_NOTES]!.from).toBe('She keeps the lighthouse.')
    expect(news.entryFieldName(ENTRY_NOTES)).toBe('Text')
    expect(news.entryFieldName('age')).toBe('Age')

    // Seen where they show, one by one: the rest stays news.
    await new Promise((r) => setTimeout(r, 5))
    news.markEntryFieldsSeen('MARA', ['age', 'eyes'])
    expect(Object.keys(news.entryOf('MARA')!.fields).sort()).toEqual([ENTRY_NOTES, 'scar'].sort())
    news.markEntryFieldsSeen('MARA', ['scar', ENTRY_NOTES])
    expect(news.entryOf('MARA')).toBeNull()
  })

  it('tells of a page an agent added, and lets it go once looked at', async () => {
    const { news, server, world, fs, synced } = await open()
    let id = ''
    await server.history.batch(by, async () => {
      id = (await world.create('character', 'Ivo')).id
    })
    synced([
      ...(await fs.list('World/Characters')).map((f) => `World/Characters/${f.name}`),
      ...(await fs.list(HISTORY_DIR)).map((f) => `${HISTORY_DIR}/${f.name}`),
    ])
    await vi.waitFor(() => expect(news.entryOf(id)?.page).toBe('added'), { timeout: 4000 })
    await new Promise((r) => setTimeout(r, 5))
    news.markEntrySeen(id)
    expect(news.entryOf(id)).toBeNull()
  })
})
