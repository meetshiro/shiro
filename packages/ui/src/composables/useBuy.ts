import { noteTopUp } from './useCreditsArrival'
import {
  CREDIT_PACKS,
  currencyFor,
  type BillingInterval,
  type CreditPack,
  type Currency,
  type PaidPlan,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import { useAccountStore } from '../stores/account'
import { useAiStore } from '../stores/ai'
import { useAppStoreStore } from '../stores/appStore'
import { useCheckoutStore, type Paid, type PaidKind } from '../stores/checkout'

/**
 * A plan or a credit pack bought from where the writer is (the plans sheet, the credit card): the
 * tab taken at the click, Stripe's page, the waiting sheet, then the thank you (stores/checkout).
 * Whatever waited for credits runs once the payment is in (stores/ai `resume`).
 */
export function useBuy() {
  const { t, n, locale } = useI18n()
  const backend = useBackend()
  const account = useAccountStore()
  const ai = useAiStore()
  const pay = useCheckoutStore()
  const shop = useAppStoreStore()
  const busy = ref(false)
  const failed = ref(false)
  /** What the writer pays in: the currency of their first payment, else their locale's. */
  const currency = computed<Currency>(
    () =>
      ai.billing?.currency ??
      currencyFor(typeof navigator === 'undefined' ? locale.value : navigator.language),
  )

  async function start(
    kind: PaidKind,
    name: string,
    get: () => Promise<{ url: string; id?: string }> | undefined,
    check: () => Promise<Paid | null>,
  ) {
    const at = pay.reserve()
    busy.value = true
    failed.value = false
    try {
      const r = await get()
      if (r) pay.start({ kind, name, url: r.url, session: r.id, check }, at)
      else at.drop()
    } catch (e) {
      at.drop()
      failed.value = !shop.refusedForApple(e)
    } finally {
      busy.value = false
    }
  }

  function plan(want: PaidPlan, interval: BillingInterval) {
    const before = account.account?.plan ?? 'free'
    // Already on a Stripe plan: Stripe's page confirms the switch (with what it costs today).
    const b = ai.billing
    const switching =
      before !== 'free' && (b?.status === 'active' || b?.status === 'past_due') && !b.gift
    return start(
      'plan',
      t(`settings.plan.plans.${want}`),
      () =>
        switching
          ? backend.cloud?.api.switchPlan(want, interval)
          : backend.cloud?.api.checkout(want, interval, currency.value),
      async () => {
        await backend.cloud?.refresh()
        const now = account.account?.plan
        if (!now || now === 'free' || now === before) return null
        await ai.loadBilling()
        return { kind: 'plan', plan: now as PaidPlan }
      },
    )
  }

  function pack(which: CreditPack) {
    const before = ai.billing?.credits ?? 0
    noteTopUp(account.account?.email, before)
    return start(
      'credits',
      t('pay.what.credits', { n: n(CREDIT_PACKS[which].credits) }),
      () => backend.cloud?.api.buyCredits(which, currency.value),
      async () => {
        await ai.loadBilling()
        const now = ai.billing?.credits ?? 0
        return now > before ? { kind: 'credits', credits: now - before, balance: now } : null
      },
    )
  }

  return { busy, failed, currency, plan, pack }
}
