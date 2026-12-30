import {
  APP_STORE_CLAIM_MAX,
  APP_STORE_LEVELS,
  APP_STORE_PLAN_ERROR,
  APP_STORE_PRODUCT_IDS,
  APP_STORE_SUBSCRIPTIONS_URL,
  CloudError,
  appStorePlan,
  appStoreProduct,
  type AppStoreOffer,
  type AppStoreVerdict,
  type Billing,
  type BillingInterval,
  type PaidPlan,
  type Plan,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useAiStore } from './ai'
import { useCheckoutStore } from './checkout'

/**
 * What the plans screen says after a tap, by its key in `appStore.note`. Cancelling says nothing.
 * - `pending`: someone else has to approve the purchase.
 * - `unreached`: paid, and Shiro Cloud has not heard it yet. It is told again by itself.
 * - `later`: a lower plan or another length, which starts at the renewal.
 * - `cloudOffline`: Shiro Cloud could not be asked, so nothing was bought or restored.
 * - `offline`, `notAllowed`, `unavailable`, `failed`: the App Store's own no.
 * - `refused`: Shiro Cloud does not take what Apple signed.
 * - `other`: this Apple account pays for another Shiro account's plan.
 * - `otherApple`: another Apple account pays for this Shiro account's plan, so nothing was bought.
 * - `twice`: paid, beside a better plan of Apple's the account has already.
 * - `back`, `nothing`: what Restore purchases found.
 */
export type AppStoreNote =
  | 'pending'
  | 'unreached'
  | 'later'
  | 'cloudOffline'
  | 'offline'
  | 'notAllowed'
  | 'unavailable'
  | 'failed'
  | 'refused'
  | 'other'
  | 'otherApple'
  | 'twice'
  | 'back'
  | 'nothing'

/** Seconds between two tries of what Shiro Cloud did not answer, the last for all that follow. */
const WAITS = [5, 15, 60, 300]

/**
 * Shiro Cloud's plans through Apple's In-App Purchase, in the iPhone and iPad app
 * (`Backend.appStore`), and what every app says of a plan Apple bills. Shiro Cloud decides what a
 * purchase means: this hands it what StoreKit signed and shows the billing it answers. A
 * transaction is finished only once Shiro Cloud has it, so one that was lost on the way comes back
 * at the next start. Without `Backend.appStore`, or until Shiro Cloud says it sells there, the app
 * is one that sells nothing (`Backend.store`).
 */

export const useAppStoreStore = defineStore('appStore', () => {
  const backend = useBackend()
  const bridge = backend.appStore ?? null
  const cloud = backend.cloud ?? null
  const ai = useAiStore()
  const checkout = useCheckoutStore()
  const who = computed(() => cloud?.state.account?.id ?? null)
  const planNow = (): Plan => cloud?.state.account?.plan ?? 'free'

  // ---------------------------------------------------------------- a plan Apple bills

  /** Apple bills the plan the account is on now: only the writer can change it, with Apple. */
  const byApple = computed(
    () =>
      !!who.value &&
      ai.billing?.source === 'apple' &&
      (ai.billing.status === 'active' || ai.billing.status === 'past_due'),
  )
  /** The account's App Store subscription: its plan, or one waiting behind another plan. */
  const subscription = computed(() => (who.value && ai.billing?.apple) || null)
  /**
   * Whether a Stripe route refused because Apple bills the plan (its 409): the billing here was
   * out of date, so it is read again and the page says who bills.
   */
  function refusedForApple(e: unknown): boolean {
    if (!(e instanceof CloudError) || e.code !== APP_STORE_PLAN_ERROR) return false
    void ai.loadBilling()
    return true
  }
  /** This app has a way to Apple's subscriptions. An Android store build only says who bills. */
  const canManage = computed(() => !!bridge || !backend.store)

  // ---------------------------------------------------------------- whether plans are sold here

  const offer = ref<AppStoreOffer | null>(null)
  /** Shiro Cloud takes App Store purchases from this app. */
  const open = computed(() => !!bridge && !!offer.value?.open && !!offer.value.accountToken)
  /** Why there is nothing to buy: the account's plan comes from elsewhere. */
  const blocked = computed(() => (open.value ? (offer.value?.blocked ?? null) : null))
  /** A plan can be bought here now. */
  const sells = computed(() => open.value && !blocked.value)

  /**
   * Whether this app has a plan to offer: always outside the stores' apps, and in the iPhone and
   * iPad app while plans are sold there. Where it does not, no text names a paid plan.
   */
  const offersPlans = computed(() => !backend.store || sells.value)

  /** What came of asking Shiro Cloud whether it sells here, for this account. */
  const asked = ref<'no' | 'asking' | 'answered' | 'unreachable'>('no')
  /**
   * Not known yet: the plans' place says it is loading, or that Shiro Cloud cannot be reached
   * (`unreached`), and never that nothing is sold.
   */
  const unsure = computed(() => !!bridge && !!who.value && asked.value !== 'answered')
  const unreached = computed(
    () =>
      unsure.value &&
      (asked.value === 'unreachable' || (asked.value === 'no' && !cloud?.reachable)),
  )

  /** Reads the offer again. False when Shiro Cloud could not be asked: what was read stays. */
  async function loadOffer(): Promise<boolean> {
    const id = who.value
    if (!bridge || !cloud || !id) {
      offer.value = null
      return false
    }
    if (asked.value !== 'answered') asked.value = 'asking'
    try {
      const r = await cloud.api.appStore()
      if (who.value === id) {
        if (asked.value !== 'answered') tries = 0
        offer.value = r
        asked.value = 'answered'
      }
      return true
    } catch (e) {
      if (who.value !== id) return false
      // An older Shiro Cloud: it sells nothing here.
      if (e instanceof CloudError && e.status === 404) {
        offer.value = null
        asked.value = 'answered'
      } else if (asked.value === 'asking') {
        asked.value = 'unreachable'
        tryAgain()
      }
      return false
    }
  }

  // Online and Shiro Cloud did not answer (a deploy, an error, too many requests): nothing this
  // listens to will change, so it asks again by itself, less and less often.
  let tries = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function tryAgain() {
    timer ??= setTimeout(
      () => {
        timer = undefined
        // Hidden or offline, the way back brings it (below).
        if (cloud?.reachable && globalThis.document?.visibilityState !== 'hidden') catchUp()
      },
      WAITS[Math.min(tries++, WAITS.length - 1)]! * 1000,
    )
  }
  function catchUp() {
    if (unsure.value) void loadOffer()
    flush()
  }

  // ---------------------------------------------------------------- Apple's prices

  const shelf = ref<'idle' | 'loading' | 'ready' | 'unreachable'>('idle')
  /** Apple's own price for each product it sells here, as it writes it. The only one shown. */
  const prices = ref<Record<string, string>>({})
  /** False under a parental control that forbids purchases. */
  const allowed = ref(true)
  const priceOf = (plan: PaidPlan, interval: BillingInterval) =>
    prices.value[appStoreProduct(plan, interval) ?? ''] ?? null

  async function loadShelf() {
    if (!bridge) return
    if (shelf.value !== 'ready') shelf.value = 'loading'
    const [may, list] = await Promise.all([
      bridge.allowed().catch(() => true),
      bridge.products(APP_STORE_PRODUCT_IDS).catch(() => []),
    ])
    allowed.value = may
    const found = list.filter((p) => appStorePlan(p.id) && p.displayPrice)
    // A second look that finds nothing (offline for a moment) keeps the prices already read.
    if (!found.length) {
      if (shelf.value !== 'ready') shelf.value = 'unreachable'
      return
    }
    prices.value = Object.fromEntries(found.map((p) => [p.id, p.displayPrice]))
    shelf.value = 'ready'
  }
  /** The plans screen shows: the offer and Apple's prices, both read afresh. */
  async function show() {
    flush()
    await Promise.all([loadOffer(), loadShelf()])
  }

  // ---------------------------------------------------------------- handing it to Shiro Cloud

  /** One exchange with Shiro Cloud at a time, so a purchase and what `listen` hears never cross. */
  let line: Promise<unknown> = Promise.resolve()
  function inLine<T>(run: () => Promise<T>): Promise<T> {
    const next = line.then(run, run)
    line = next.catch(() => {})
    return next
  }
  /** Signed transactions Shiro Cloud has not heard yet. */
  const undelivered = new Set<string>()

  /**
   * Hands over what Apple signed, finishes what Shiro Cloud has on record, and takes the billing it
   * answers. Throws when it cannot be reached: nothing is finished then.
   */
  async function claim(signed: string[]): Promise<AppStoreVerdict[]> {
    const id = who.value
    if (!cloud || !bridge || !id) throw new Error('signed out')
    const verdicts: AppStoreVerdict[] = []
    let billing: Billing | null = null
    for (let i = 0; i < signed.length; i += APP_STORE_CLAIM_MAX) {
      const part = signed.slice(i, i + APP_STORE_CLAIM_MAX)
      const r = await cloud.api.claimAppStore(part)
      for (const s of part) undelivered.delete(s)
      for (const x of r.results) {
        verdicts.push(x.verdict)
        // Not finished after all: StoreKit gives it again, and Shiro Cloud answers the same.
        if (x.finish && x.transactionId) await bridge.finish(x.transactionId).catch(() => {})
      }
      billing = r.billing
    }
    tries = 0
    if (billing && who.value === id) {
      await cloud.refresh()
      if (who.value === id) ai.billing = billing
    }
    return verdicts
  }

  /**
   * The thank you, for a plan that starts or goes up from `before`. Not for a renewal, nor for a
   * lower plan taking over, which bring nothing new.
   */
  function celebrate(before: Plan): boolean {
    const now = ai.billing?.plan
    if (!byApple.value || !now || now === 'free') return false
    if (before !== 'free' && APP_STORE_LEVELS[now] >= APP_STORE_LEVELS[before]) return false
    note.value = null
    checkout.show({ kind: 'plan', plan: now })
    return true
  }

  /** What `listen` heard, or a purchase Shiro Cloud was not reached for. */
  function flush() {
    if (!undelivered.size) return
    void inLine(async () => {
      if (!undelivered.size || !who.value || !cloud?.reachable) return
      const before = planNow()
      let told: AppStoreVerdict[]
      try {
        told = await claim([...undelivered])
      } catch {
        // Kept: tried again in a moment, when back online, and at the next start.
        return tryAgain()
      }
      await loadOffer()
      if (!celebrate(before) && note.value === 'unreached') note.value = noteOf(told)
    })
  }

  /**
   * Who bills the account now. Asked for here, since the AI's own reading (`ai.loadBilling`) leaves
   * out an account with no plan and no allowance, which may have started one on another device.
   */
  async function readBilling(): Promise<boolean> {
    const id = who.value
    try {
      const b = await cloud!.api.billing()
      if (who.value !== id) return false
      if (b.plan !== planNow()) await cloud!.refresh()
      if (who.value === id && (b.plan !== 'free' || ai.billing)) ai.billing = b
      return true
    } catch {
      return false
    }
  }

  /** What to say of a payment that brought no plan now. */
  function noteOf(told: AppStoreVerdict[]): AppStoreNote | null {
    if (told.includes('active')) return null
    // Behind a plan from elsewhere, the page says that one is running, and that Apple bills too.
    if (told.includes('waiting')) return blocked.value ? null : 'twice'
    if (told.includes('other_account')) return 'other'
    return told.includes('refused') ? 'refused' : null
  }

  /**
   * Whether the plan Apple bills is paid by another Apple account than this device's, which holds
   * `found`. Apple would then sell a second subscription, not change the first. A period that is
   * over is not one, nor a sandbox plan: reviewers have an Apple account each, and pay nothing.
   */
  function paidByAnother(found: AppStoreVerdict[]): boolean {
    const b = ai.billing
    if (!byApple.value || !b || b.apple?.sandbox || found.includes('active')) return false
    return b.status === 'past_due' || !b.periodEnd || Date.parse(b.periodEnd) > Date.now()
  }

  // ---------------------------------------------------------------- what the writer does

  const busy = ref<'buying' | 'restoring' | 'managing' | null>(null)
  /** The product whose sheet is up. */
  const buying = ref<string | null>(null)
  const note = ref<AppStoreNote | null>(null)

  async function during(what: 'buying' | 'restoring' | 'managing', run: () => Promise<void>) {
    if (!bridge || busy.value) return
    busy.value = what
    note.value = null
    try {
      await inLine(run)
    } catch {
      note.value = 'failed'
    } finally {
      busy.value = null
      buying.value = null
    }
  }

  function buy(plan: PaidPlan, interval: BillingInterval) {
    const product = appStoreProduct(plan, interval)
    if (!product) return Promise.resolve()
    return during('buying', async () => {
      const id = who.value
      const before = planNow()
      buying.value = product
      // Shiro Cloud first: nothing is paid for while it cannot say whose plan it would be, or when
      // a plan was started elsewhere since the screen opened.
      const [reached, known] = await Promise.all([loadOffer(), readBilling()])
      if (!reached || !known) return void (note.value = 'cloudOffline')
      const token = offer.value?.accountToken
      if (!sells.value || !token) return
      // What this Apple account already pays for is claimed first: buying would change that
      // subscription, and it may be another Shiro account's.
      const held = await bridge!.owned()
      let found: AppStoreVerdict[] = []
      if (held.length) {
        try {
          found = await claim(held)
        } catch {
          return void (note.value = 'cloudOffline')
        }
        if (found.includes('other_account')) return void (note.value = 'other')
        if (found.includes('refused')) return void (note.value = 'refused')
        if (found.includes('waiting')) {
          await loadOffer()
          return void (note.value = noteOf(found))
        }
        if (byApple.value && ai.billing?.plan === plan && ai.billing.interval === interval) {
          if (!celebrate(before)) note.value = 'back'
          return
        }
      }
      if (who.value !== id) return
      if (paidByAnother(found)) return void (note.value = 'otherApple')
      const r = await bridge!.buy(product, token)
      if (r.state === 'cancelled') return
      if (r.state === 'pending') return void (note.value = 'pending')
      if (r.state === 'failed')
        return void (note.value = r.why === 'not_allowed' ? 'notAllowed' : r.why)
      undelivered.add(r.signed)
      let told: AppStoreVerdict[]
      try {
        told = await claim([r.signed])
      } catch {
        tryAgain()
        return void (note.value = 'unreached')
      }
      if (told.includes('active')) {
        if (!celebrate(before)) note.value = 'later'
        return
      }
      if (told.includes('waiting')) await loadOffer()
      note.value = noteOf(told) ?? (told.includes('waiting') ? null : 'refused')
    })
  }

  /** Restore purchases, from the writer's tap only: Apple may ask for their password. */
  function restore() {
    return during('restoring', async () => {
      let signed: string[] | null
      try {
        signed = await bridge!.restore()
      } catch {
        return void (note.value = 'offline')
      }
      if (!signed) return
      if (!signed.length) return void (note.value = 'nothing')
      let found: AppStoreVerdict[]
      try {
        found = await claim(signed)
      } catch {
        return void (note.value = 'cloudOffline')
      }
      await loadOffer()
      if (found.includes('active')) note.value = 'back'
      else note.value = noteOf(found) ?? (found.includes('waiting') ? null : 'nothing')
    })
  }

  function openPage() {
    if (backend.openExternal) backend.openExternal(APP_STORE_SUBSCRIPTIONS_URL)
    else window.open(APP_STORE_SUBSCRIPTIONS_URL, '_blank', 'noopener')
  }
  /**
   * Where the subscription is changed or cancelled: Apple's sheet in the iOS app, after which
   * Shiro Cloud is told again what the Apple account holds, and Apple's page anywhere else.
   */
  async function manage() {
    if (!bridge) return openPage()
    await during('managing', async () => {
      const before = planNow()
      // Apple's sheet did not open: its page has the same.
      await bridge.manage().catch(openPage)
      try {
        const held = await bridge.owned()
        if (held.length) await claim(held)
      } catch {
        // Apple tells Shiro Cloud too: the billing below, or the next read, has it.
      }
      await cloud?.refresh()
      await ai.loadBilling()
      await loadOffer()
      celebrate(before)
    })
  }

  // ---------------------------------------------------------------- from the app's start

  if (bridge) {
    bridge.listen((signed) => {
      undelivered.add(signed)
      flush()
    })
    // Signed in, or as someone else, or back online: what was read is this account's own.
    watch(who, () => {
      offer.value = null
      asked.value = 'no'
      note.value = null
    })
    watch(
      () => (cloud?.reachable ? who.value : null),
      (id) => {
        if (!id) return
        void loadOffer()
        flush()
      },
      { immediate: true },
    )
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && cloud?.reachable) catchUp()
      })
  }

  return {
    byApple,
    subscription,
    canManage,
    refusedForApple,
    inApp: !!bridge,
    open,
    blocked,
    sells,
    offersPlans,
    unsure,
    unreached,
    shelf,
    allowed,
    priceOf,
    show,
    busy,
    buying,
    note,
    buy,
    restore,
    manage,
  }
})
