import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import type { AgentsInBook } from '../src/cloud/presence'
import { createShiroI18n } from '../src/i18n'
import { noteAgentCall, useAgentNewsStore } from '../src/stores/agentNews'
import { useWorkspaceStore } from '../src/stores/workspace'

// Where an outside agent works in the open book, as its pill says it and as Follow goes there
// (thread "Follow agents across the book").

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

async function open(cloud?: { state: { agents: AgentsInBook | null; sync: { id: string } } }) {
  const backend = new MemoryBackend({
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
      'Manuscript/02 Two/01 Ferry.md': scene('S3', 'The ferry was late.'),
      'Manuscript/02 Two/02 Storm.md': scene('S4', 'It broke at dusk.'),
      'Manuscript/02 Two/03 Wreck.md': scene('S5', 'Nothing floated.'),
    },
  })
  if (cloud) Object.assign(backend, { cloud })
  // The store reads the app's words, which it finds from a component.
  let stores!: { workspace: ReturnType<typeof useWorkspaceStore>; news: AgentNews }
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
  return stores
}
type AgentNews = ReturnType<typeof useAgentNewsStore>

let id = 0
const call = (name: string, args: object) =>
  JSON.stringify({
    jsonrpc: '2.0',
    id: ++id,
    method: 'tools/call',
    params: { name, arguments: args },
  })
const claude = { id: `c${Math.random()}`, name: 'Claude' }

afterEach(() => {
  vi.useRealTimers()
})

describe('where an agent works', () => {
  it('opens a chapter read a page at a time at the scene the page starts at', async () => {
    const { news, workspace } = await open()
    const two = workspace.vault!.bookFolders().find((f) => f.node.title === 'Two')!.node.id

    noteAgentCall(claude, call('read', { what: 'chapter', id: 'Two' }), 'P')
    expect(news.working[0]!.place).toEqual({ kind: 'chapter', id: two, part: 'text' })

    noteAgentCall(claude, call('read', { what: 'chapter', id: 'Two', from: 3 }), 'P')
    expect(news.working[0]!.place).toEqual({ kind: 'chapter', id: two, part: 'text', scene: 'S5' })

    // Past its last scene: the chapter, as the tool's own answer says there is no such scene.
    noteAgentCall(claude, call('read', { what: 'chapter', id: 'Two', from: 9 }), 'P')
    expect(news.working[0]!.place).toEqual({ kind: 'chapter', id: two, part: 'text' })

    noteAgentCall(claude, call('read', { what: 'outline', id: 'One' }), 'P')
    expect(news.working[0]!.place?.kind).toBe('chapter')
  })

  it('finds a scene an agent makes by its title once it is in the book', async () => {
    const { news } = await open()
    noteAgentCall(
      claude,
      call('structure', { action: 'create', chapter: 'Two', title: 'Storm' }),
      'P',
    )
    expect(news.working[0]!.place).toEqual({ kind: 'scene', id: 'S4', part: 'details' })
    noteAgentCall(claude, call('structure', { action: 'create', title: 'Not there yet' }), 'P')
    expect(news.working[0]!.place).toBeNull()
  })

  it('says a change of details alone as details, and a change of the words as writing', async () => {
    const { news, workspace } = await open()
    const v = workspace.vault!
    const by = { what: 'agent', label: 'Claude: edit', source: 'agent' } as const
    await v.history.batch(by, () => v.updateMeta('S2', { synopsis: 'She reads the letter.' }))
    await vi.waitFor(() => expect(news.working[0]?.scene).toBe('S2'))
    expect(news.working[0]!.place).toEqual({ kind: 'scene', id: 'S2', part: 'details' })

    await v.history.batch({ ...by, label: 'Codex: edit' }, async () => {
      await v.saveScene('S3', 'The ferry was late again.\n')
      await v.updateMeta('S3', { synopsis: 'The ferry.' })
    })
    await vi.waitFor(() => expect(news.working.some((a) => a.name === 'Codex')).toBe(true))
    expect(news.working.find((a) => a.name === 'Codex')!.place).toEqual({ kind: 'scene', id: 'S3' })
  })

  it('lets go of everything an agent changed at once', async () => {
    const { news, workspace } = await open()
    const v = workspace.vault!
    // News counts from the moment after this device first looked at the book.
    await new Promise((r) => setTimeout(r, 10))
    await v.history.batch({ what: 'agent', label: 'Claude: edit', source: 'agent' }, async () => {
      await v.updateMeta('S1', { status: 'Revised' })
      await v.updateMeta('S4', { status: 'Revised' })
    })
    await vi.waitFor(() => expect(Object.keys(news.news).sort()).toEqual(['S1', 'S4']))
    expect(news.fieldNews('S4', 'status')?.by).toBe('Claude')
    await new Promise((r) => setTimeout(r, 10))
    news.markAllSeen()
    expect(news.news).toEqual({})
  })

  it('lets go of the details seen in the drawer one by one, the rest staying news', async () => {
    const { news, workspace } = await open()
    const v = workspace.vault!
    const by = { what: 'agent', label: 'Claude: edit', source: 'agent' } as const
    await new Promise((r) => setTimeout(r, 10))
    await v.history.batch(by, () =>
      v.updateMeta('S1', { status: 'Revised', pov: 'Mara', synopsis: 'She reaches the harbour.' }),
    )
    await vi.waitFor(() =>
      expect(news.of('S1')?.details.sort()).toEqual(['pov', 'status', 'synopsis']),
    )

    // Status and POV showed in the drawer: they go, the description stays.
    news.markFieldsSeen('S1', ['status', 'pov'])
    expect(news.fieldNews('S1', 'status')).toBeNull()
    expect(news.fieldNews('S1', 'pov')).toBeNull()
    expect(news.of('S1')?.details).toEqual(['synopsis'])
    // Kept for this device: the book opened again does not say them again.
    const kept = JSON.parse(localStorage.getItem('shiro.agentNews.P')!) as {
      fields: Record<string, Record<string, string>>
    }
    expect(Object.keys(kept.fields.S1!).sort()).toEqual(['pov', 'status'])

    // The agent changes the status again: news again, with what it held when last seen.
    await new Promise((r) => setTimeout(r, 10))
    await v.history.batch(by, () => v.updateMeta('S1', { status: 'Final' }))
    await vi.waitFor(() => expect(news.fieldNews('S1', 'status')?.from).toBe('Revised'))
    expect(news.fieldNews('S1', 'pov')).toBeNull()

    // The last of them seen: nothing left to say of the scene.
    news.markFieldsSeen('S1', ['status', 'synopsis'])
    expect(news.of('S1')).toBeNull()
  })

  it('lets go of a change stamped ahead of this device’s clock (Shiro Cloud’s time)', async () => {
    const { news, workspace } = await open()
    const v = workspace.vault!
    await new Promise((r) => setTimeout(r, 10))
    await v.history.batch({ what: 'agent', label: 'Claude: edit', source: 'agent' }, () =>
      v.updateMeta('S2', { status: 'Revised' }),
    )
    await vi.waitFor(() => expect(news.fieldNews('S2', 'status')).not.toBeNull())
    // This device's clock is a minute behind the one that stamped the change.
    const behind = Date.now() - 60_000
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(behind)
    news.markFieldsSeen('S2', ['status'])
    expect(news.fieldNews('S2', 'status')).toBeNull()
    expect(news.of('S2')).toBeNull()
  })

  it('keeps each cloud agent’s own time: one that paused is not at work because another called', async () => {
    // An hour past the real clock: the calls the tests above noted (kept for the whole window) are
    // then long over, whatever day this runs. A fixed date stopped holding once that day had passed.
    const later = Date.now() + 3600_000
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(later)
    const here = (key: string, name: string, at: number, ref: string) => ({
      key,
      name,
      scene: null,
      doing: 'read' as const,
      at,
      place: { kind: 'scene' as const, ref },
    })
    // The server's clock is not this device's: only the gaps between its times count.
    const SERVER = 5_000_000
    const cloud = {
      state: reactive({
        agents: null as AgentsInBook | null,
        sync: { id: 'P' },
        peers: [],
      }),
    }
    const { news } = await open(cloud)
    const t0 = Date.now()
    cloud.state.agents = {
      client: 7,
      agents: [here('a', 'Claude', SERVER, 'S1'), here('b', 'Codex', SERVER - 20_000, 'S2')],
      play: null,
    }
    await nextTick()
    const at = (name: string) => news.working.find((a) => a.name === name)?.at
    expect(at('Claude')).toBe(t0)
    expect(at('Codex')).toBe(t0 - 20_000)

    // Claude calls again 30 s later; Codex has not called since.
    vi.setSystemTime(t0 + 30_000)
    cloud.state.agents = {
      client: 7,
      agents: [
        here('a', 'Claude', SERVER + 30_000, 'S3'),
        here('b', 'Codex', SERVER - 20_000, 'S2'),
      ],
      play: null,
    }
    await nextTick()
    expect(at('Claude')).toBe(t0 + 30_000)
    expect(at('Codex')).toBe(t0 - 20_000)
    expect(news.working.find((a) => a.name === 'Claude')?.scene).toBe('S3')
  })
})
