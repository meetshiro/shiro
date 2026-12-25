import type { PaidPlan } from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { useBackend } from '../backend/types'

/** What a checkout pays for. */
export type PaidKind = 'plan' | 'credits' | 'item' | 'course' | 'deck' | 'gift'

/** What a payment brought, for the moment that says so (PaidMoment). */
export interface Paid {
  kind: PaidKind
  /** A plan: the plan now held. */
  plan?: PaidPlan
  /** Credits: how many came in, and the balance now. */
  credits?: number
  balance?: number
  /** An item, a course, a deck or a gift: its name. */
  name?: string
  /** A nook: shown as a nook, with Step in. */
  nook?: boolean
  /** The one thing to do next ("Step in", "Start lesson 1", "Open the card"). */
  action?: { label: string; run: () => unknown }
}

export interface Waiting {
  kind: PaidKind
  /** What is being paid for, as the sheet names it ("Shiro Cloud Pro", "3,000 credits"). */
  name: string
  url: string
  /**
   * The Checkout session's id: each round asks Shiro Cloud to confirm it from Stripe first, so
   * the payment shows the moment it goes through rather than when Stripe's webhook arrives.
   */
  session?: string
  /** Reads the account again; what the payment brought once it went through, else null. */
  check: () => Promise<Paid | null>
}

/** How often the account is read while the writer pays, and for how long at most. */
export const POLL_MS = 3000
export const WAIT_MS = 30 * 60_000

/**
 * Where Stripe's page will show, taken at the click (`reserve`). A browser lets a page open a tab
 * only while it handles the click, and the checkout's address comes after a request, so in a
 * browser the tab opens empty at once and goes to Stripe when the address arrives. In the app,
 * the system browser opens the page, so nothing is taken.
 */
export interface Reserved {
  /** Sends the tab to the page (or opens it, when nothing could be taken). */
  go(url: string): void
  /** The checkout did not start: the empty tab closes. */
  drop(): void
}

/**
 * A checkout, from the click to the thank you (payment experience, questions 1 and 3). Stripe's
 * page opens in the browser; meanwhile the app shows the waiting sheet (CheckoutSheet) and reads
 * the account every few seconds and whenever the window comes back, so it knows the moment the
 * payment goes through, even in the Mac app where nothing returns to it. Then the sheet gives way
 * to what was paid for (PaidMoment). Closing the sheet stops the waiting; nothing was charged
 * unless the writer paid on Stripe's page.
 */
export const useCheckoutStore = defineStore('checkout', () => {
  const backend = useBackend()
  const waiting = shallowRef<Waiting | null>(null)
  const paid = shallowRef<Paid | null>(null)
  /** Reading the account right now. */
  const checking = ref(false)
  let timer: ReturnType<typeof setInterval> | undefined
  let since = 0

  /** In a browser tab (the web app), not the app: the page opens in another tab of it. */
  const inBrowser = !backend.openExternal

  function open(url: string) {
    if (backend.openExternal) backend.openExternal(url)
    else window.open(url, '_blank', 'noopener')
  }

  /** Call during the click, before any request (see `Reserved`). */
  function reserve(): Reserved {
    const tab = inBrowser ? window.open('', '_blank') : null
    return {
      go(url) {
        if (!tab || tab.closed) return open(url)
        // Stripe's page gets no handle back to Shiro, as with `noopener`.
        tab.opener = null
        tab.location.href = url
      },
      drop() {
        if (tab && !tab.closed) tab.close()
      },
    }
  }

  async function check() {
    const w = waiting.value
    if (!w || checking.value) return
    if (Date.now() - since > WAIT_MS) return stop()
    checking.value = true
    try {
      if (w.session) await backend.cloud?.api.confirmCheckout(w.session).catch(() => null)
      const got = await w.check()
      if (got && waiting.value === w) {
        stop()
        paid.value = got
      }
    } catch {
      // Offline for a moment: the next round tries again.
    } finally {
      checking.value = false
    }
  }
  const onFocus = () => document.visibilityState === 'visible' && void check()

  /** Opens Stripe's page (in the tab taken at the click, when there is one) and waits for the payment. */
  function start(w: Waiting, at?: Reserved) {
    stop()
    paid.value = null
    waiting.value = w
    since = Date.now()
    if (at) at.go(w.url)
    else open(w.url)
    timer = setInterval(() => void check(), POLL_MS)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
  }

  /** The page again, when the writer closed the tab by mistake. */
  function reopen() {
    if (waiting.value) open(waiting.value.url)
  }

  function stop() {
    clearInterval(timer)
    timer = undefined
    waiting.value = null
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onFocus)
  }

  /** The thank you is read: back to work. */
  function close() {
    paid.value = null
  }

  /** Shows a moment without a checkout (a redeemed gift, a test). */
  function show(p: Paid) {
    stop()
    paid.value = p
  }

  return {
    waiting,
    paid,
    checking,
    inBrowser,
    reserve,
    start,
    reopen,
    stop,
    close,
    show,
    check,
  }
})
