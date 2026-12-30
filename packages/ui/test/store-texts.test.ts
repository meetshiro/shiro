import type { Task } from '@shiro/ai'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { reactive, type Component } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { AppStorePurchases } from '../src/appStore'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import ProvidersPage from '../src/components/settings/ProvidersPage.vue'
import WebhooksPage from '../src/components/settings/WebhooksPage.vue'
import ModeCards from '../src/components/shell/ModeCards.vue'
import ShiroTask from '../src/components/shell/ShiroTask.vue'
import ProjectSnapshots from '../src/components/write/ProjectSnapshots.vue'
import { useFallbackText } from '../src/composables/useFallbackLine'
import { useFileDrops } from '../src/drop/useFileDrops'
import { createShiroI18n, messages } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'
import { useAppStoreStore } from '../src/stores/appStore'
import { useNoticesStore } from '../src/stores/notices'
import { useWorkspaceStore } from '../src/stores/workspace'
import UserView from '../src/views/UserView.vue'

// What a phone app says where a plan or extra credits are missing. An app that sells no plan names
// none as something to get; the iPhone and iPad app, which sells the plans, never speaks of extra
// credits, which are neither sold nor used there.

type Kind = 'web' | 'ios' | 'store'
/** `ios` sells plans through Apple; `store` is a phone app that sells nothing. */
async function app(kind: Kind) {
  const pinia = createPinia()
  const state = reactive({
    account: {
      id: 'u1',
      email: 'ines@example.com',
      name: 'Ines',
      locale: 'en',
      plan: 'free',
      freeAi: false,
      storage: { used: 900, limit: 1000 },
      createdAt: '2026-11-01T00:00:00Z',
    },
  })
  const bridge = {
    allowed: async () => true,
    products: async () => [],
    owned: async () => [],
    listen: () => () => undefined,
  } as unknown as AppStorePurchases
  const backend = Object.assign(new MemoryBackend({}), {
    store: kind !== 'web',
    ...(kind === 'ios' ? { appStore: bridge } : {}),
    cloud: {
      state,
      reachable: false,
      api: {},
      role: () => 'owner',
      access: () => ({ role: 'owner' }),
      refresh: async () => undefined,
      restore: async () => undefined,
      onChange: () => () => undefined,
    },
  }) as unknown as Backend
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<i />' } },
      { path: '/settings/:section?', name: 'settings', component: { template: '<i />' } },
    ],
  })
  await router.push('/settings/profile')
  const global = {
    plugins: [pinia, createShiroI18n('en'), router],
    provide: { [BackendKey as symbol]: backend },
    // The mode rows are items of a menu, which is not open here.
    stubs: { DropdownMenuItem: { template: '<div><slot /></div>' } },
  }
  let shop!: ReturnType<typeof useAppStoreStore>
  const inside = <T>(use: () => T): T => {
    let got!: T
    mount({ setup: () => ((got = use()), () => null) }, { global })
    return got
  }
  inside(() => (shop = useAppStoreStore()))
  // Whether Apple's shelf is open is app-store.test.ts's; here it is.
  // AI is allowed on this device, so its pages are there.
  inside(() => useAiStore().setConsent('yes'))
  if (kind === 'ios') Object.defineProperty(shop, 'offersPlans', { value: true })
  return { inside, show: (c: Component, props = {}) => mount(c, { global, props }) }
}

beforeEach(() => localStorage.clear())

describe('what a phone app that sells no plan says', () => {
  it('names no plan where Max needs a model', async () => {
    const props = { mode: 'auto', via: null, current: 'Small', blocked: true }
    const text = async (kind: Kind) => (await app(kind)).show(ModeCards, props).text()
    expect(await text('web')).toContain('try Shiro Cloud')
    expect(await text('ios')).toContain('try Shiro Cloud')
    expect(await text('store')).toContain('your own key')
    expect(await text('store')).not.toContain('Shiro Cloud')
  })

  it('names no plan in the reason a request moved to another model', async () => {
    const f = {
      why: 'plan',
      from: { route: 'cloud', provider: 'anthropic', modelId: 'x' },
      to: { route: 'key', provider: 'openai', modelId: 'y' },
    }
    const why = async (kind: Kind) => (await app(kind)).inside(useFallbackText)(f as never).why
    expect(await why('web')).toContain('comes with a Shiro Cloud plan')
    expect(await why('ios')).toContain('comes with a Shiro Cloud plan')
    expect(await why('store')).toContain('does not come with this account')
  })

  it('names no larger plan when a drop has no room', async () => {
    const said = async (kind: Kind) => {
      const a = await app(kind)
      a.inside(() => {
        const w = useWorkspaceStore()
        Object.defineProperty(w, 'current', { value: { id: 'p1', storage: 'cloud' } })
      })
      const drops = a.inside(useFileDrops)
      const file = { path: 'a.png', name: 'a.png', size: 5000, read: async () => new Uint8Array() }
      await drops.admit({ files: [file], folders: [], skipped: [], overflow: false }, 'World')
      return useNoticesStore()
        .list.map((n) => n.text)
        .join(' ')
    }
    expect(await said('web')).toContain('larger plan')
    expect(await said('store')).toMatch(/Make room, then drop it again/)
  })

  it('names none in Settings, on webhooks, models and the days of a project', async () => {
    for (const [page, web, store] of [
      [WebhooksPage, 'Webhooks come with Shiro Cloud', 'Webhooks do not come with this account'],
      [ProvidersPage, 'Not on a plan with AI', 'No hosted AI on this account'],
    ] as const) {
      expect((await app('web')).show(page).text()).toContain(web)
      expect((await app('store')).show(page).text()).toContain(store)
      expect((await app('store')).show(page).text()).not.toContain(web)
    }
    const a = await app('store')
    a.inside(() =>
      Object.defineProperty(useWorkspaceStore(), 'current', {
        value: { id: 'p1', storage: 'cloud' },
      }),
    )
    expect(a.show(ProjectSnapshots).text()).not.toMatch(/free account|90 days/)
  })
})

describe('extra credits in a phone app', () => {
  const task = {
    id: 't',
    goal: 'Edit',
    approach: '',
    items: [],
    skills: [],
    untouched: [],
    chapters: [],
    estimate: { inputTokens: 1, outputTokens: 1, minutes: 1, cost: null },
    usage: { inputTokens: 0, outputTokens: 0 },
    checkpoints: [],
    log: [],
    state: 'paused',
    waitingFor: 'credits',
  } as unknown as Task

  it('are not offered to go on with in the iPhone and iPad app', async () => {
    const props = { turnId: 't', task, v: 1 }
    expect((await app('web')).show(ShiroTask, props).text()).toContain('Continue on credits')
    const ios = (await app('ios')).show(ShiroTask, props).text()
    expect(ios).toContain('Resume once it renews')
    expect(ios).not.toContain('Continue on credits')
  })

  it('are found by no search in the settings of a store’s app', async () => {
    const found = async (kind: Kind, word: string) => {
      const w = (await app(kind)).show(UserView)
      await flushPromises()
      // The settings open in a dialog, over the page.
      const field = document.querySelector<HTMLInputElement>('[data-testid="settings-search"]')!
      field.value = word
      field.dispatchEvent(new Event('input'))
      await flushPromises()
      const list = field.closest('nav, aside')!.textContent!
      w.unmount()
      return list
    }
    expect(await found('web', 'buy cred')).toContain('Buy credits')
    for (const kind of ['ios', 'store'] as const) {
      expect(await found(kind, 'buy cred')).not.toContain('Buy credits')
      expect(await found(kind, 'top up')).not.toContain('Top up')
    }
    expect(await found('store', 'upgrade')).not.toContain('Upgrade')
  })

  it('are in no text that asks for a plan, or that a store’s app has of its own', () => {
    const flat = (o: object, p = ''): [string, string][] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === 'string' ? [[p + k, v] as [string, string]] : flat(v, `${p}${k}.`),
      )
    const extra = /extra|supplémentaire|zusätzlich|adicional|अतिरिक्त|追加クレジット/i
    for (const [lang, tree] of Object.entries(messages))
      for (const [key, text] of flat(tree))
        if (/^(images|clips)\.none$|[a-z]Store$|^credit\.store\.|^appStore\./.test(key))
          // The Extras shelf is a place of the app.
          if (key !== 'extras.openHintStore') expect(text, `${lang} ${key}`).not.toMatch(extra)
  })
})
