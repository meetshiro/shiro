import type { Account } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import type { Cloud } from '../src/cloud/cloud'
import GiftPanel from '../src/components/settings/GiftPanel.vue'
import { createShiroI18n } from '../src/i18n'

// You › Gifts asks Shiro Cloud for the gifts given when it opens, and again when the window gets
// the focus back (the writer returns from paying), only while it is shown. Each visit used to
// leave a focus listener behind, so one focus sent one GET /v1/gifts per past visit.

const account: Account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-11-01T00:00:00Z',
}

function setup() {
  const gifts = vi.fn(async () => ({ gifts: [] }))
  const cloud = {
    state: reactive({ account, offlineMode: false }),
    api: { gifts },
  } as unknown as Cloud
  const backend = Object.assign(new MemoryBackend({}), { cloud })
  const pinia = createPinia()
  const open = () =>
    mount(GiftPanel, {
      props: { currency: 'usd' },
      global: { plugins: [pinia, createShiroI18n('en')], provide: { [BackendKey]: backend } },
    })
  return { gifts, open }
}

const focus = () => window.dispatchEvent(new Event('focus'))

describe('GiftPanel focus refresh', () => {
  it('asks for the gifts on focus while shown, and stops once it is left', async () => {
    const { gifts, open } = setup()
    const panel = open()
    await flushPromises()
    expect(gifts).toHaveBeenCalledTimes(1)
    focus()
    await flushPromises()
    expect(gifts).toHaveBeenCalledTimes(2)

    panel.unmount()
    gifts.mockClear()
    focus()
    await flushPromises()
    expect(gifts).not.toHaveBeenCalled()
  })

  it('sends one request per focus after three visits, not one per past visit', async () => {
    const { gifts, open } = setup()
    for (let i = 0; i < 2; i++) {
      open().unmount()
      await flushPromises()
    }
    const panel = open()
    await flushPromises()
    gifts.mockClear()
    focus()
    await flushPromises()
    expect(gifts).toHaveBeenCalledTimes(1)

    panel.unmount()
    gifts.mockClear()
    focus()
    await flushPromises()
    expect(gifts).not.toHaveBeenCalled()
  })
})
