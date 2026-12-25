import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import AccountMenu from '../src/components/shell/AccountMenu.vue'
import { createShiroI18n } from '../src/i18n'
import { useAccountStore } from '../src/stores/account'
import { memorySecrets } from './cloud-server'

// The account button's sync dot (AccountButton) and the line in its menu read account.syncOf: the
// cloud's state for the book on screen, never another book's, and nothing while it is not known.
// Opening the menu hides the dot, so the menu says the same in words.

function setup() {
  const cloud = new Cloud({
    device: 'Test',
    fetch: () => Promise.reject(new Error('offline')),
    persist: false,
    secrets: memorySecrets(),
  })
  const app = createApp({})
  app.provide(BackendKey, withCloud(new MemoryBackend({ projects: {} }), cloud))
  app.use(createPinia())
  return { cloud, account: app.runWithContext(() => useAccountStore()) }
}

describe('account.syncOf', () => {
  it('says local for a book kept on this computer, and for no book', () => {
    const { cloud, account } = setup()
    cloud.state.sync = { id: 'a', status: 'waiting', waiting: 3 }
    expect(account.syncOf({ id: 'a', storage: 'local' })).toEqual({ status: 'local', waiting: 0 })
    expect(account.syncOf(null)).toEqual({ status: 'local', waiting: 0 })
  })

  it('gives a cloud book its own state, with what waits', () => {
    const { cloud, account } = setup()
    cloud.state.sync = { id: 'a', status: 'waiting', waiting: 3 }
    expect(account.syncOf({ id: 'a', storage: 'cloud' })).toEqual({ status: 'waiting', waiting: 3 })
  })

  it("never shows another book's state", () => {
    const { cloud, account } = setup()
    cloud.state.sync = { id: 'a', status: 'waiting', waiting: 3 }
    expect(account.syncOf({ id: 'b', storage: 'cloud' })).toEqual({ status: null, waiting: 0 })
  })

  it('shows nothing, not "Connecting", while the cloud holds no state for the book', () => {
    const { cloud, account } = setup()
    cloud.state.sync = null
    expect(account.syncOf({ id: 'a', storage: 'cloud' })).toEqual({ status: null, waiting: 0 })
  })
})

describe('the dot and the line in the menu', () => {
  function mountMenu(sync: 'waiting' | 'synced' | null, waiting = 0) {
    const { cloud } = setup()
    const pinia = createPinia()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', name: 'settings', component: { render: () => null } }],
    })
    const backend = withCloud(new MemoryBackend({ projects: {} }), cloud)
    return mount(AccountMenu, {
      props: { initials: 'SH', active: false, sync, waiting },
      attachTo: document.body,
      global: {
        plugins: [pinia, router, createShiroI18n('en')],
        provide: { [BackendKey]: backend },
      },
    })
  }

  it('shows the dot while changes wait, and says so in the open menu', async () => {
    const m = mountMenu('waiting', 2)
    await flushPromises()
    const dot = m.find('.dot.waiting')
    expect(dot.exists()).toBe(true)
    expect(dot.attributes('title')).toBe('2 changes waiting to sync')
    await m.find('[data-testid="account-button"]').trigger('click')
    await flushPromises()
    // The dot steps aside while the menu is open; the menu says it in words.
    expect(m.find('.dot').exists()).toBe(false)
    const line = document.body.querySelector('[data-testid="account-sync"]')
    expect(line?.textContent?.trim()).toBe('2 changes waiting to sync')
    m.unmount()
  })

  it('shows neither when synced, nor when the state is not known', async () => {
    for (const s of ['synced', null] as const) {
      const m = mountMenu(s)
      await flushPromises()
      expect(m.find('.dot').exists()).toBe(false)
      await m.find('[data-testid="account-button"]').trigger('click')
      await flushPromises()
      expect(document.body.querySelector('[data-testid="account-menu"]')).not.toBeNull()
      expect(document.body.querySelector('[data-testid="account-sync"]')).toBeNull()
      m.unmount()
    }
  })
})
