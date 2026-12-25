import {
  welcomeCloseLabel,
  welcomeYear,
  type Currency,
  type PaidPlan,
  type WelcomeOffer,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'

/**
 * The welcome offer (core `welcome.ts`): a year of Shiro Cloud, open for 96 hours after the
 * account was made. No deck comes with it for now (2026-12-06), so there is nothing to choose.
 * Shiro Cloud keeps the clock and answers null once there is nothing to show; the app only reads
 * it, while signed in and online (signed out, Shiro asks no Shiro host anything). Home's Today and You, Plan show it; the long
 * page it links to opens in the browser.
 *
 * Not in an app bought through a store (`backend.store`): payment there is the store's own.
 */
export const useWelcomeStore = defineStore('welcome', () => {
  const backend = useBackend()
  const cloud = backend.cloud
  const offer = ref<WelcomeOffer | null>(null)
  /** Ticks each minute, so the close reads "tonight" on the last day and the offer goes at its end. */
  const now = ref(Date.now())
  setInterval(() => (now.value = Date.now()), 60_000)

  async function load() {
    if (!cloud?.signedIn || !cloud.reachable || backend.store) return (offer.value = null)
    try {
      offer.value = (await cloud.api.welcome()).offer
    } catch {
      // An older server, or offline for a moment: nothing is shown rather than something wrong.
    }
    return offer.value
  }
  if (cloud)
    watch(
      () => [cloud.signedIn && cloud.reachable, cloud.state.account?.plan] as const,
      ([on]) => void (on ? load() : (offer.value = null)),
      { immediate: true },
    )

  /** On sale now: open, and its close still ahead by the app's clock too. */
  const open = computed(
    () => !!offer.value?.open && new Date(offer.value.endsAt).getTime() > now.value,
  )
  /** The close in the writer's own time: a weekday and an hour, or tonight. */
  function close(locale: string) {
    if (!offer.value) return null
    return welcomeCloseLabel(offer.value.endsAt, locale, new Date(now.value))
  }

  /** The smallest welcome year among the plans offered, in minor units (core `welcomeYear`). */
  const fromPrice = (currency: Currency) =>
    Math.min(...(offer.value?.plans ?? []).map((p: PaidPlan) => welcomeYear(p, currency)))

  function openPage(url = offer.value?.url) {
    if (!url) return
    if (backend.openExternal) backend.openExternal(url)
    else window.open(url, '_blank', 'noopener')
  }

  return { offer, open, load, close, fromPrice, openPage }
})
