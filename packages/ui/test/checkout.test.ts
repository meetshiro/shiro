// @vitest-environment happy-dom
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { BackendKey } from '../src/backend/types'
import { POLL_MS, useCheckoutStore, type Paid } from '../src/stores/checkout'

function setup(browser = false) {
  const opened: string[] = []
  const app = createApp({})
  const pinia = createPinia()
  app.use(pinia)
  app.provide(BackendKey, (browser ? {} : { openExternal: (u: string) => opened.push(u) }) as never)
  return { store: app.runWithContext(() => useCheckoutStore()), opened }
}

/** A tab the browser opens, whose address is set later. */
function fakeTab() {
  return { closed: false, opener: {} as unknown, location: { href: 'about:blank' }, close: vi.fn() }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('checkout', () => {
  it('opens the page, waits, and gives way to what was paid for', async () => {
    vi.useFakeTimers()
    const { store, opened } = setup()
    let paid: Paid | null = null
    const check = vi.fn(async () => paid)
    store.start({ kind: 'plan', name: 'Shiro Cloud Pro', url: 'https://stripe/x', check })
    expect(opened).toEqual(['https://stripe/x'])
    expect(store.waiting?.name).toBe('Shiro Cloud Pro')
    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(check).toHaveBeenCalledTimes(1)
    expect(store.paid).toBeNull()
    paid = { kind: 'plan', plan: 'cloud-pro' }
    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(store.waiting).toBeNull()
    expect(store.paid).toEqual({ kind: 'plan', plan: 'cloud-pro' })
    // Nothing reads the account once the moment shows.
    await vi.advanceTimersByTimeAsync(POLL_MS * 3)
    expect(check).toHaveBeenCalledTimes(2)
    store.close()
    expect(store.paid).toBeNull()
  })

  it('stops on Cancel, and opens the page again on request', async () => {
    vi.useFakeTimers()
    const { store, opened } = setup()
    const check = vi.fn(async () => null)
    store.start({ kind: 'credits', name: '3,000 credits', url: 'https://stripe/y', check })
    store.reopen()
    expect(opened).toEqual(['https://stripe/y', 'https://stripe/y'])
    store.stop()
    await vi.advanceTimersByTimeAsync(POLL_MS * 2)
    expect(check).not.toHaveBeenCalled()
    expect(store.waiting).toBeNull()
  })

  it('in a browser, opens the tab at the click and sends it to Stripe once the address comes', () => {
    const { store } = setup(true)
    const tab = fakeTab()
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as never)
    const reserved = store.reserve()
    // Before any request: a popup opened after an await is blocked.
    expect(open).toHaveBeenCalledTimes(1)
    expect(store.inBrowser).toBe(true)
    store.start(
      { kind: 'plan', name: 'Pro', url: 'https://stripe/z', check: async () => null },
      reserved,
    )
    expect(tab.location.href).toBe('https://stripe/z')
    expect(tab.opener).toBeNull()
    expect(open).toHaveBeenCalledTimes(1)
    store.stop()
  })

  it('closes the reserved tab when the checkout cannot start', () => {
    const { store } = setup(true)
    const tab = fakeTab()
    vi.spyOn(window, 'open').mockReturnValue(tab as never)
    store.reserve().drop()
    expect(tab.close).toHaveBeenCalled()
  })

  it('falls back to a new tab when the browser blocked the reserved one', () => {
    const { store } = setup(true)
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const reserved = store.reserve()
    store.start(
      { kind: 'plan', name: 'Pro', url: 'https://stripe/w', check: async () => null },
      reserved,
    )
    expect(open).toHaveBeenLastCalledWith('https://stripe/w', '_blank', 'noopener')
    store.stop()
  })

  it('in the app, reserves nothing and opens the system browser', () => {
    const { store, opened } = setup()
    const open = vi.spyOn(window, 'open')
    const reserved = store.reserve()
    expect(open).not.toHaveBeenCalled()
    expect(store.inBrowser).toBe(false)
    store.start(
      { kind: 'plan', name: 'Pro', url: 'https://stripe/v', check: async () => null },
      reserved,
    )
    expect(opened).toEqual(['https://stripe/v'])
    store.stop()
  })
})
