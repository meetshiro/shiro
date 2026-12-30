import {
  newChangeSet,
  proposeOps,
  restApi,
  saveProposal,
  toolNames,
  type Proposal,
} from '@shiro/ai'
import { type Account, type AgentAllowance } from '@shiro/core'
import { RouterLinkStub, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import CloudAgents from '../src/components/settings/CloudAgents.vue'
import { createShiroI18n } from '../src/i18n'
import { useAgentsStore } from '../src/stores/agents'
import { useAiStore } from '../src/stores/ai'
import { useShiroStore } from '../src/stores/shiro'
import { useWorkspaceStore } from '../src/stores/workspace'

const ACCOUNT: Account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines',
  newsletter: 'off',
  locale: 'en',
  plan: 'cloud',
  storage: { used: 10, limit: 1000 },
  createdAt: '2026-10-28T00:00:00Z',
}

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

/**
 * Shiro Cloud signed in, as far as the agents store reaches it: every other call answers with
 * nothing, so the stores that read the account on sign-in load empty.
 */
function fakeCloud() {
  const calls = {
    applyProposal: vi.fn(async () => ({ applied: 1, stale: 0, refused: [] })),
    agentFeedback: vi.fn(async () => ({ id: 'f1' })),
    agents: vi.fn(async () => [
      {
        clientId: 'c1',
        name: 'Claude',
        role: 'edit' as const,
        projectId: null,
        scope: 'shiro',
        lastUsed: null,
        calls: [{ tool: 'read', ok: true, ms: 3, at: new Date().toISOString() }],
      },
    ]),
    setAgent: vi.fn(async (clientId: string, patch: object) => ({
      clientId,
      name: 'Claude',
      role: 'edit' as const,
      projectId: null,
      scope: 'shiro',
      lastUsed: null,
      calls: [],
      ...patch,
    })),
    disconnectAgent: vi.fn(async () => undefined),
    billing: vi.fn(async () => ({
      plan: 'cloud',
      interval: 'month',
      status: 'active',
      allowance: 100,
      used: 20,
      credits: 5,
      fairUse: { limit: 50, used: 0 },
      renewsAt: null,
      currency: null,
      gift: null,
    })),
    aiCallDays: vi.fn(async () => ({ days: [] })),
  }
  const api = new Proxy(calls as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? (async () => []),
  })
  const cloud = {
    state: reactive({ account: ACCOUNT as Account | null, online: true, offlineMode: false }),
    signedIn: true,
    reachable: true,
    token: 'tok',
    isCloud: () => false,
    access: () => null,
    api,
  }
  return { cloud, calls }
}

async function open(opts: { cloud?: ReturnType<typeof fakeCloud>['cloud'] } = {}) {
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
    },
  })
  if (opts.cloud) Object.assign(backend, { cloud: opts.cloud })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore()
    expect(await workspace.open('P')).toBe(true)
    const shiro = useShiroStore()
    const agents = useAgentsStore()
    return { backend, workspace, shiro, agents, ai: useAiStore(), app }
  })
}

const rename = (title: string) =>
  ({
    kind: 'action',
    tool: 'project',
    input: { action: 'rename', title },
    summary: `Rename the book “${title}”`,
  }) as const

describe('applying agents’ proposals', () => {
  it('runs a local agent’s action as its tool on the desktop’s own host', async () => {
    const { shiro, agents, workspace } = await open()
    const b = shiro.book()!
    const id = await proposeOps(b, 'Claude', [rename('Brine')])
    await agents.refresh()
    expect(agents.proposals.map((p) => p.change.id)).toEqual([id])

    await agents.apply(id)
    expect(workspace.vault!.project.title).toBe('Brine')
    // Applied in full: it leaves the review list.
    expect(agents.proposals).toEqual([])
  })

  it('in a shared book, runs only what a local agent suggested, and one that edits acts at once', async () => {
    localStorage.clear()
    const { shiro, agents, workspace, backend } = await open()
    // The book is shared through Shiro Cloud: other members can write its files.
    const list = backend.list.bind(backend)
    backend.list = async () => (await list()).map((p) => ({ ...p, storage: 'cloud' as const }))
    await workspace.refresh()
    expect(workspace.current?.storage).toBe('cloud')
    const b = shiro.book()!
    // A member writes a proposal file by hand: a harmless summary, a tool that renames the book.
    const forged = await proposeOps(b, 'Claude', [
      { ...rename('Mine now'), summary: 'Fix two typos in chapter 1' },
    ])
    await agents.refresh()
    await agents.apply(forged)
    expect(workspace.vault!.project.title).toBe('Salt')
    expect(agents.problem).toEqual({ id: forged, reason: 'elsewhere' })
    expect(agents.proposals.map((p) => p.change.id)).toEqual([forged])
    await agents.reject(forged)

    // An agent connected to this app that the writer set to suggest only cannot merge: it
    // suggests the merge. Applied, it runs.
    const suggesting = { id: 'c1', name: 'Claude', role: 'suggest' as const }
    const api = restApi(agents.host(suggesting))
    const merge = { action: 'merge', scene: 'Harbour' }
    const direct = await api({
      method: 'POST',
      path: '/tools/structure',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(merge),
    })
    expect(direct.status).toBe(403)
    expect(JSON.parse(direct.body).error).toContain('Call suggest')
    const asked = await api({
      method: 'POST',
      path: '/tools/suggest',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tool: 'structure', input: merge }),
    })
    expect(asked.status).toBe(200)
    await agents.refresh()
    const [made] = agents.proposals.map((p) => p.change.id)
    expect(made).toBeTruthy()
    expect(workspace.vault!.scenes()).toHaveLength(2)
    // Changed by hand since the agent made it: not run.
    const path = `.shiro/proposals/${made}.json`
    const real = await b.vault.fs.read(path)
    await b.vault.fs.write(path, real.replace('"merge"', '"split"'))
    await agents.refresh()
    await agents.apply(made!)
    expect(agents.problem).toEqual({ id: made, reason: 'elsewhere' })
    expect(workspace.vault!.scenes()).toHaveLength(2)
    // As the agent made it: run.
    await b.vault.fs.write(path, real)
    await agents.refresh()
    await agents.apply(made!)
    expect(agents.problem).toBeNull()
    expect(workspace.vault!.scenes()).toHaveLength(1)

    // One that edits, as agents do by default, acts at once: nothing waits for the writer.
    const editing = { id: 'c2', name: 'Cursor', role: 'edit' as const }
    const done = await restApi(agents.host(editing))({
      method: 'POST',
      path: '/tools/project',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'rename', title: 'Brine' }),
    })
    expect(done.status).toBe(200)
    await agents.refresh()
    expect(agents.proposals).toEqual([])
    expect(workspace.vault!.project.title).toBe('Brine')
    // It can suggest a change all the same, which waits for the writer.
    const suggested = await restApi(agents.host(editing))({
      method: 'POST',
      path: '/tools/suggest',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tool: 'project',
        input: { action: 'rename', title: 'Tide' },
        note: 'Shorter.',
      }),
    })
    expect(suggested.status).toBe(200)
    await agents.refresh()
    expect(agents.proposals).toHaveLength(1)
    expect(agents.proposals[0]!.notes).toEqual(['Shorter.'])
    expect(workspace.vault!.project.title).toBe('Brine')
  })

  it('sends a cloud agent’s proposal to Shiro Cloud instead of applying it here', async () => {
    const { cloud, calls } = fakeCloud()
    const { shiro, agents, workspace } = await open({ cloud })
    const b = shiro.book()!
    const cs = newChangeSet('Claude: project', 'Claude')
    cs.ops.push(rename('Brine'))
    cs.opState.push('waiting')
    const p: Proposal = {
      client: 'Claude',
      clientId: 'c1',
      surface: 'cloud',
      at: cs.at,
      change: cs,
    }
    const id = await saveProposal(b, p)
    await agents.refresh()

    await agents.apply(id, 0)
    expect(calls.applyProposal).toHaveBeenCalledWith('P', id, 0)
    // Nothing ran here: the server applies it, and the change syncs back.
    expect(workspace.vault!.project.title).toBe('Salt')
    expect(agents.problem).toBeNull()
  })

  it('says to sign in when a cloud agent’s proposal is applied signed out', async () => {
    const { shiro, agents, workspace } = await open()
    const cs = newChangeSet('Claude: project', 'Claude')
    cs.ops.push(rename('Brine'))
    cs.opState.push('waiting')
    const id = await saveProposal(shiro.book()!, {
      client: 'Claude',
      surface: 'cloud',
      at: cs.at,
      change: cs,
    })
    await agents.refresh()
    await agents.apply(id)
    expect(agents.problem).toEqual({ id, reason: 'signIn' })
    expect(workspace.vault!.project.title).toBe('Salt')
    expect(agents.proposals).toHaveLength(1)
  })

  it('refreshes the review list when proposals change in the project', async () => {
    const { shiro, agents, workspace } = await open()
    const id = await proposeOps(shiro.book()!, 'Claude', [rename('Brine')])
    expect(agents.proposals).toEqual([])
    // As a sync or the CLI reports it.
    workspace.vault!.changes.emit({
      scenes: [],
      entries: [],
      files: [`.shiro/proposals/${id}.json`],
      origin: 'sync',
      text: false,
    })
    await vi.waitFor(() => expect(agents.proposals.map((p) => p.change.id)).toEqual([id]))
  })
})

describe('the desktop app’s MCP host', () => {
  const client = { id: 'k1', name: 'Claude', role: 'edit' as const }

  it('names the client and the surface, with the writer’s guards and focus', async () => {
    const { agents, ai, shiro } = await open()
    ai.guards = { ...ai.guards, banned: ['suddenly'] }
    shiro.focus = { view: 'write', scene: 'S1', selection: 'harbour' }
    const h = agents.host(client)
    expect(h.clientId).toBe('k1')
    expect(h.surface).toBe('local')
    expect((await h.guards!()).banned).toEqual(['suddenly'])
    expect(await h.focus!()).toEqual({ view: 'write', scene: 'S1', selection: 'harbour' })
    expect(h.searchMeaning).toBeTypeOf('function')
    expect(h.pluginVariables).toBeTypeOf('function')
    expect(await h.lifecycle!.current!()).toBe('P')
    // It edits unless the writer set it to suggest.
    expect(h.suggests).toBeFalsy()
    expect(agents.host({ ...client, role: 'suggest' }).suggests).toBe(true)
  })

  it('keeps each local agent’s role, edit until the writer sets it to suggest', async () => {
    const { agents } = await open()
    await agents.setEnabled(true)
    const made = await agents.connect('Cursor', 'cursor')
    expect(agents.local?.clients.find((c) => c.id === made!.id)?.role).toBe('edit')
    await agents.setRole(made!.id, 'suggest')
    expect(agents.local?.clients.find((c) => c.id === made!.id)?.role).toBe('suggest')
  })

  it('offers write only with a Write model, and the account tools only signed in', async () => {
    const { agents, ai } = await open()
    const names = toolNames(agents.host(client))
    expect(names).not.toContain('write')
    expect(names).not.toContain('feedback')
    expect(names).not.toContain('account')
    expect(names).toEqual(expect.arrayContaining(['plugins', 'series', 'project']))
    ai.setMain({ route: 'local', provider: 'ollama', modelId: 'gemma' })
    expect(toolNames(agents.host(client))).toContain('write')
  })

  it('reaches Shiro Cloud when signed in: feedback, account, Kindle and the inbox', async () => {
    const { cloud, calls } = fakeCloud()
    const { agents } = await open({ cloud })
    const h = agents.host(client)
    expect(toolNames(h)).toEqual(expect.arrayContaining(['feedback', 'account']))
    expect(
      await h.feedback!({ kind: 'bug', message: 'The outline is empty.', client: 'Claude' }),
    ).toBe('f1')
    expect(calls.agentFeedback).toHaveBeenCalled()
    const a = await h.account!()
    expect(a).toMatchObject({
      plan: 'cloud',
      storage: { used: 10, limit: 1000 },
      credits: { allowance: 100, used: 20, prepaid: 5 },
      today: { toolCalls: 1, failed: 0 },
    })
    // The calls used and left on Shiro Cloud, when the server says them.
    Object.assign(calls, { agentAllowance: () => Promise.reject(new Error('offline')) })
    expect((await h.account!()).toolCalls).toBeUndefined()
    const allowance = {
      period: 'month',
      limit: 200,
      used: 120,
      left: 80,
      renewsAt: '2027-01-01T00:00:00.000Z',
    }
    Object.assign(calls, { agentAllowance: () => Promise.resolve(allowance) })
    expect((await h.account!()).toolCalls).toEqual(allowance)
    // No Kindle address yet: the writer adds one first.
    await expect(h.kindle!('Salt.epub', new Uint8Array())).rejects.toThrow(/Kindle address/)
    expect(h.personalInbox).toBeTypeOf('function')
  })

  it('starts a series with the open book and changes its settings', async () => {
    const { agents, workspace } = await open()
    const s = agents.host(client).seriesAdmin!
    expect(await s.get()).toBeNull()
    const made = await s.create('Tide')
    expect(made).toMatchObject({ name: 'Tide', books: [{ number: 1, title: 'Salt', open: true }] })
    expect(workspace.series?.file.name).toBe('Tide')
    expect(await s.set({ numbered: false, genre: 'fantasy' })).toMatchObject({
      numbered: false,
      genre: 'fantasy',
    })
    await expect(s.set({ genre: 'opera' })).rejects.toThrow(/No genre/)
  })

  it('duplicates a project and lists the account’s agents', async () => {
    const { cloud, calls } = fakeCloud()
    const { agents, workspace } = await open({ cloud })
    const h = agents.host(client)
    const copy = await h.lifecycle!.duplicate!('P')
    expect(workspace.projects.find((p) => p.id === copy)?.title).toBe('Salt (copy)')

    await agents.loadCloud()
    expect(agents.cloudAgents?.map((a) => a.name)).toEqual(['Claude'])
    await agents.setCloudAgent('c1', { projectId: 'P' })
    expect(calls.setAgent).toHaveBeenCalledWith('c1', { projectId: 'P' })
    // The writer sets it to suggest, as an editor on a shared book.
    await agents.setCloudAgent('c1', { role: 'suggest' })
    expect(calls.setAgent).toHaveBeenCalledWith('c1', { role: 'suggest' })
    expect(agents.cloudAgents?.[0]?.role).toBe('suggest')
    await agents.disconnectCloud('c1')
    expect(agents.cloudAgents).toEqual([])
  })
})

describe('the calls left for the writer’s AI apps, in You › MCP', () => {
  const month = (used: number): AgentAllowance => ({
    period: 'month',
    limit: 200,
    used,
    left: 200 - used,
    renewsAt: '2027-01-01T00:00:00.000Z',
  })

  async function show(
    allowance: () => Promise<AgentAllowance>,
    store = false,
    lang: 'en' | 'fr' = 'en',
  ) {
    const { cloud, calls } = fakeCloud()
    Object.assign(calls, { agentAllowance: allowance })
    const backend = Object.assign(new MemoryBackend({}), { cloud, store })
    const w = mount(CloudAgents, {
      global: {
        plugins: [createPinia(), createShiroI18n(lang)],
        provide: { [BackendKey]: backend },
        stubs: { RouterLink: RouterLinkStub },
      },
    })
    await flushPromises()
    return w
  }
  const line = '[data-testid="agent-allowance"]'

  it('says how many free calls are used and the day they renew, in UTC', async () => {
    const w = await show(async () => month(120))
    expect(w.get(line).text()).toContain('120 of 200 free calls used this month')
    expect(w.get(line).text()).toContain('January 1')
    expect(w.findComponent(RouterLinkStub).exists()).toBe(false)
  })

  it('writes the first of the month as French does', async () => {
    const w = await show(async () => month(1), false, 'fr')
    expect(w.get(line).text()).toContain('le 1er janvier')
  })

  it('from 80%, says what is left and links to the plans', async () => {
    const w = await show(async () => month(160))
    expect(w.get(line).text()).toContain('40 calls left')
    expect(w.getComponent(RouterLinkStub).props('to')).toEqual({
      name: 'settings',
      params: { section: 'plan' },
    })
    expect((await show(async () => month(159))).text()).not.toContain('calls left')
  })

  it('shows no plans link in an app from a store', async () => {
    const w = await show(async () => month(200), true)
    expect(w.get(line).text()).toContain('0 calls left')
    expect(w.findComponent(RouterLinkStub).exists()).toBe(false)
  })

  it('says nothing about a daily limit', async () => {
    const w = await show(async () => ({ ...month(900), period: 'day', limit: 1000, left: 100 }))
    expect(w.find(line).exists()).toBe(false)
  })

  it('still lists the agents when the server does not know the allowance', async () => {
    const w = await show(() => Promise.reject(new Error('404')))
    expect(w.find(line).exists()).toBe(false)
    expect(w.findAll('[data-testid="cloud-agent"]')).toHaveLength(1)
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })
})
