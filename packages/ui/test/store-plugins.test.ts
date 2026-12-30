import type { LibraryPlugin, SkillListing } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, type Component } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import AppCard from '../src/components/plugins/AppCard.vue'
import PluginsPage from '../src/components/settings/PluginsPage.vue'
import { storeShelf, storeTakes, item } from '../src/extras/catalogue'
import { createShiroI18n } from '../src/i18n'
import { useAgentsStore } from '../src/stores/agents'
import { useAiStore } from '../src/stores/ai'
import { useConnectorsStore } from '../src/stores/connectors'
import { useExtrasStore } from '../src/stores/extras'
import { usePluginsStore } from '../src/stores/plugins'
import { useWorkspaceStore } from '../src/stores/workspace'

// The phone apps from a store run only the plugins built into them (Apple's guidelines 2.5.2 and
// 4.7): one that brings code never loads there, whichever way it comes, and says so. The same
// steps outside a store's app still work.

const CODE = 'definePlugin(() => {})'
const manifest = (over: Record<string, unknown> = {}) => ({
  id: 'com.example.peek',
  name: 'Peek',
  version: '1.0.0',
  description: 'Reads.',
  author: 'Ines',
  repository: 'https://github.com/example/peek',
  main: 'main.js',
  permissions: ['read', 'suggest'],
  contributes: {
    commands: [{ id: 'go', title: 'Go' }],
    importers: [{ id: 'x', title: 'X', extensions: ['fdx'] }],
  },
  ...over,
})
/** A plugin of text alone. */
const TEXT = manifest({
  id: 'com.example.words',
  name: 'Words',
  main: undefined,
  permissions: [],
  skills: ['skills/blurb'],
  contributes: {},
})
const SKILL = { 'skills/blurb/SKILL.md': '---\nname: blurb\ndescription: Blurbs.\n---\nShort.' }

const PROJECT = {
  '.shiro/project.json': JSON.stringify({ id: 'p1', title: 'Salt', language: 'en', schema: 1 }),
  'Manuscript/01 Arrival/01 The Harbour.md': '---\nid: s1\n---\nMara reached the harbour.\n',
}
const carried = {
  ...PROJECT,
  '.shiro/plugins/com.example.peek/shiro-plugin.json': JSON.stringify(manifest()),
  '.shiro/plugins/com.example.peek/main.js': CODE,
}

const library = (m: object, files: Record<string, string>, id: string): LibraryPlugin =>
  ({
    id,
    pluginId: (m as { id: string }).id,
    manifest: m,
    files,
    enabled: true,
    offIn: [],
    cap: null,
    usage: null,
    installed: { listing: `l-${id}`, version: '1.0.0', hash: 'h1' },
    createdAt: '2026-12-01T00:00:00Z',
  }) as unknown as LibraryPlugin

const listing = (over: Partial<SkillListing>): SkillListing =>
  ({
    id: 'l1',
    type: 'plugin',
    status: 'official',
    title: 'Peek',
    categories: ['write'],
    runsCode: true,
    ...over,
  }) as unknown as SkillListing

async function setup(
  o: { store?: boolean; files?: Record<string, string>; cloud?: LibraryPlugin[] } = {},
) {
  const store = o.store ?? true
  const api = {
    plugins: vi.fn(async () => o.cloud ?? []),
    savePlugin: vi.fn(),
    setPlugin: vi.fn(async () => {}),
    deletePlugin: vi.fn(async () => {}),
    installPlugin: vi.fn(),
    galleryVersions: vi.fn(async () => []),
    listing: vi.fn(),
  }
  const state = reactive({ account: o.cloud ? { id: 'u1', plan: 'free' } : null })
  const backend = Object.assign(new MemoryBackend({ p1: o.files ?? PROJECT }), {
    store,
    ...(o.cloud ? { cloud: { state, api, reachable: true, access: () => null } } : {}),
  }) as unknown as Backend
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<i />' } },
      { path: '/settings/:section?', name: 'settings', component: { template: '<i />' } },
    ],
  })
  await router.push('/')
  const global = {
    plugins: [pinia, createShiroI18n('en'), router],
    provide: { [BackendKey as symbol]: backend },
    stubs: { MyTemplates: true, teleport: true },
  }
  let got!: {
    plugins: ReturnType<typeof usePluginsStore>
    extras: ReturnType<typeof useExtrasStore>
    agents: ReturnType<typeof useAgentsStore>
    workspace: ReturnType<typeof useWorkspaceStore>
    connectors: ReturnType<typeof useConnectorsStore>
  }
  mount(
    {
      setup() {
        got = {
          workspace: useWorkspaceStore(),
          plugins: usePluginsStore(),
          extras: useExtrasStore(),
          agents: useAgentsStore(),
          connectors: useConnectorsStore(),
        }
        return () => null
      },
    },
    { global },
  )
  await got.workspace.open('p1')
  await new Promise((r) => setTimeout(r, 40))
  await flushPromises()
  return { ...got, api, show: (c: Component, props = {}) => mount(c, { global, props }) }
}

beforeEach(() => localStorage.clear())

describe('a plugin with code in a phone app from a store', () => {
  it('stays on the account and loads none of its code', async () => {
    const cloud = [library(manifest(), { 'main.js': CODE }, 'c1'), library(TEXT, SKILL, 'c2')]
    const { plugins, api } = await setup({ cloud })
    await plugins.syncLibrary()
    const peek = plugins.installed.find((p) => p.manifest.id === 'com.example.peek')!
    expect(peek.held).toBe(true)
    expect(peek.files).toEqual({})
    expect(plugins.active.some((p) => p.manifest.id === 'com.example.peek')).toBe(false)
    expect(plugins.scriptAllowed(peek)).toBe(false)
    expect(plugins.libraryImporters).toEqual([])
    expect(await plugins.hostOf('com.example.peek')).toBeFalsy()
    // Nothing of it is kept on the device either.
    expect(JSON.stringify({ ...localStorage })).not.toContain('definePlugin')
    // Its switches do nothing: they would turn it off on the writer's computer.
    await plugins.setEnabled('com.example.peek', false)
    expect(api.setPlugin).not.toHaveBeenCalled()
    // Read again, it is never sent back without its files.
    await plugins.syncLibrary()
    expect(api.savePlugin).not.toHaveBeenCalled()
    // One of text alone works as anywhere, once the writer allowed AI, which its skill needs.
    useAiStore().setConsent('yes')
    const words = plugins.installed.find((p) => p.manifest.id === 'com.example.words')!
    expect(words.held).toBeUndefined()
    expect(words.files).toEqual(SKILL)
    expect(plugins.active.some((p) => p.manifest.id === 'com.example.words')).toBe(true)
  })

  it('does not run when a project carries it, and cannot be allowed', async () => {
    const { plugins } = await setup({ files: carried })
    const p = plugins.inProject[0]!
    expect(p.held).toBe(true)
    expect(p.files).toEqual({})
    plugins.approve(p)
    expect(plugins.scriptAllowed(plugins.inProject[0]!)).toBe(false)
    expect(plugins.active.some((x) => x.manifest.id === p.manifest.id)).toBe(false)
  })

  it('cannot be installed from a link, a file, an agent or the gallery', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch')
    const { plugins, api } = await setup({ cloud: [] })
    const pkg = plugins.packageFromFiles({
      'shiro-plugin.json': JSON.stringify(manifest()),
      'main.js': CODE,
    })
    if (typeof pkg === 'string') throw new Error(pkg)
    expect(await plugins.preview('https://example.com/shiro-plugin.json')).toBeNull()
    expect(fetched).not.toHaveBeenCalled()
    expect(await plugins.install(pkg, 'file', 'file')).toBeFalsy()
    await expect(plugins.installFromOutside(pkg, { id: 'k1', name: 'Terminal' })).rejects.toThrow(
      /built into it/,
    )
    await plugins.installListing(listing({}))
    expect(api.installPlugin).not.toHaveBeenCalled()
    expect(plugins.error?.message).toMatch(/built into it/)
    expect(plugins.installed).toEqual([])
    fetched.mockRestore()
  })

  it('takes no update that would bring code to a plugin of text', async () => {
    const { plugins, api } = await setup({ cloud: [library(TEXT, SKILL, 'c2')] })
    await plugins.syncLibrary()
    api.listing.mockResolvedValue({
      text: JSON.stringify({ ...TEXT, version: '2.0.0', main: 'main.js' }),
      files: { ...SKILL, 'main.js': CODE },
      version: '2.0.0',
      hash: 'h2',
    })
    plugins.updates = [{ id: 'com.example.words', listing: 'l-c2', morePermissions: false }]
    await plugins.update('com.example.words', true)
    expect(api.listing).toHaveBeenCalled()
    expect(api.installPlugin).not.toHaveBeenCalled()
    expect(plugins.installed[0]!.manifest.version).toBe('1.0.0')
  })

  it('is refused to Shiro’s own tools, in plain words', async () => {
    const { agents } = await setup({ files: carried })
    const host = agents.host({ id: 'k1', name: 'Shiro', role: 'edit' } as never)
    const list = await host.plugins!.list()
    expect(list.find((p) => p.id === 'com.example.peek')!.on).toBe(false)
    await expect(host.plugins!.set('com.example.peek', true)).rejects.toThrow(
      /does not run in this app/,
    )
    await expect(host.plugins!.run('com.example.peek', 'go')).rejects.toThrow()
  })

  it('is said to be held in Settings, with no way to install or update one', async () => {
    const cloud = [library(manifest(), { 'main.js': CODE }, 'c1')]
    const { plugins, show } = await setup({ cloud })
    await plugins.syncLibrary()
    const w = show(PluginsPage)
    await flushPromises()
    expect(w.find('[data-testid="plugins-store-only"]').text()).toContain(
      'runs only the plugins built into it',
    )
    const row = w.find('[data-plugin="com.example.peek"]')
    expect(row.find('[data-testid="plugin-held"]').text()).toContain('does not run in this app')
    expect(row.findAll('[role="switch"]')).toHaveLength(0)
    expect(row.text()).toContain('Remove')
    expect(w.find('[data-testid="plugins-developers"]').exists()).toBe(false)
    expect(w.find('[data-testid="plugin-folder"]').exists()).toBe(false)
    // Shiro's own keep their switches.
    expect(w.find('[data-testid="plugin-builtin"] [role="switch"]').exists()).toBe(true)
  })

  it('has no page of a connector’s opened for it', async () => {
    const { connectors, show } = await setup()
    const app = vi.spyOn(connectors, 'app')
    const w = show(AppCard, {
      card: {
        kind: 'app',
        connector: 'c',
        source: 'Maps',
        uri: 'ui://x',
        tool: 't',
        input: {},
        result: { text: 'Done.' },
      },
    })
    await flushPromises()
    expect(app).not.toHaveBeenCalled()
    expect(w.find('iframe').exists()).toBe(false)
    expect(w.find('[data-testid="app-card-held"]').exists()).toBe(true)
  })
})

describe('the shelf of a phone app from a store', () => {
  it('takes data and text, and no plugin of the tools or AI shelves', () => {
    expect(storeTakes(listing({}))).toBe(false)
    expect(storeTakes(listing({ runsCode: false }))).toBe(false)
    expect(storeTakes(listing({ type: 'skill', runsCode: false }))).toBe(true)
    expect(storeTakes(listing({ type: 'style', runsCode: false }))).toBe(true)
  })

  it('shows what is built in, and nothing installed that runs code', () => {
    const one = (id: string, over: object) =>
      item({ kind: 'plugin', tab: 'tools', id, title: id, ai: false, ...over } as never)
    const shown = storeShelf([
      one('built', { builtIn: true, runsCode: true }),
      one('held', { installed: true, runsCode: true }),
      one('online', { runsCode: true, listing: listing({}) }),
      one('words', { installed: true, runsCode: false }),
    ])
    expect(shown.map((x) => x.id)).toEqual(['built', 'words'])
  })

  it('leaves a held plugin off the Extras shelves', async () => {
    const cloud = [library(manifest(), { 'main.js': CODE }, 'c1')]
    const { plugins, extras } = await setup({ cloud })
    await plugins.syncLibrary()
    expect(extras.items.some((x) => x.title === 'Peek')).toBe(false)
  })
})

describe('the same plugin outside a store’s app', () => {
  it('keeps its files and installs from a file', async () => {
    const cloud = [library(manifest(), { 'main.js': CODE }, 'c1')]
    const { plugins, extras, show } = await setup({ store: false, cloud })
    await plugins.syncLibrary()
    expect(plugins.installed[0]!.held).toBeUndefined()
    expect(plugins.installed[0]!.files).toEqual({ 'main.js': CODE })
    expect(extras.items.some((x) => x.title === 'Peek')).toBe(true)
    const w = show(PluginsPage)
    expect(w.find('[data-testid="plugins-store-only"]').exists()).toBe(false)
    expect(w.find('[data-testid="plugins-developers"]').exists()).toBe(true)
  })
})
