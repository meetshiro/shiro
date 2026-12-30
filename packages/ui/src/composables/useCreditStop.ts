import { CREDIT_PACKS, hasHostedAi, type PaidPlan } from '@shiro/core'
import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import { useAccountStore } from '../stores/account'
import { useAiStore } from '../stores/ai'
import { useAppStoreStore } from '../stores/appStore'
import { useUiStore } from '../stores/ui'
import { useBuy } from './useBuy'

/** Shiro's plan above the writer's, for the out-of-credits card; Max has none. */
const NEXT: Partial<Record<PaidPlan, PaidPlan>> = { cloud: 'cloud-pro', 'cloud-pro': 'cloud-max' }
/** The plan a writer without Shiro's AI is shown first: the smallest that has it. */
export const FIRST: PaidPlan = 'cloud'

/** The cards that answer a call Shiro Cloud stopped. */
export type StopKind = 'used' | 'short' | 'day' | 'more' | 'core' | 'plan' | 'continue' | 'out'

/**
 * A call Shiro Cloud stopped, and its way on (picks 1A, 5A): which "no" it is, and the plans or
 * credits action that answers it. The credit card says it in its corner; a With AI stage that
 * waits for it offers the same action in its own place (SH1), so the two never disagree.
 * `tile` is the card's pick between a pack and the next plan; elsewhere the pack, or the plan when
 * the writer ran out last period too.
 */
export function useCreditStop(tile?: Ref<'pack' | 'plan'>) {
  const { t, n } = useI18n()
  const ai = useAiStore()
  const ui = useUiStore()
  const account = useAccountStore()
  const backend = useBackend()
  const buy = useBuy()
  const shop = useAppStoreStore()

  const plan = computed(() => account.account?.plan ?? 'free')
  const b = computed(() => ai.billing)
  const left = computed(() => Math.max(0, (b.value?.allowance ?? 0) - (b.value?.used ?? 0)))
  const extra = computed(() => (ai.paidAi ? ai.extraCredits : 0))
  const planName = (p: string) => t(`settings.plan.plans.${p}`)

  /** Which stop is up: also while it is folded away with Not now and its request still waits. */
  const kind = computed<StopKind | 'paused' | null>(() => {
    const s = ai.stop ?? (ai.waiting ? ai.folded : null)
    if (s === 'plan') {
      if (ai.freeAi) {
        if (ai.stopNeedsPlan) return 'more'
        // Shiro Cloud says which "no" this is; an older server does not, and the count decides.
        const why = ai.stopReason
        if (why === 'day') return 'day'
        if (why === 'model') return 'more'
        if (why === 'none' || why === 'unconfirmed') return 'plan'
        if (why === 'used' || why === 'short') return why
        // An account Shiro Cloud gave no free allowance (billing read again says none) has no
        // credits to have used and no day they come back: what it lacks is a plan.
        if (b.value && !b.value.allowance) return 'plan'
        return left.value <= 0 ? 'used' : 'short'
      }
      if (plan.value === 'cloud-core') return 'core'
      return 'plan'
    }
    // Asked again after the writer said yes to their extra credits: the balance does not cover
    // this request, so the card offers more credits instead of the same question.
    if (s === 'credits') return extra.value > 0 && !ai.creditsOk ? 'continue' : 'out'
    if (s === 'paused') return 'paused'
    return null
  })

  /**
   * The plan above the writer's, shown beside the pack whenever the month is used. Max has none,
   * nor has a plan Apple bills outside its own app: only Apple can change that one.
   */
  const next = computed<PaidPlan | null>(() => {
    if (shop.byApple && !shop.inApp) return null
    const p = plan.value as PaidPlan
    return hasHostedAi(p) ? (NEXT[p] ?? null) : null
  })
  /** The writer ran out last period too: the next plan is picked first, and the note says why. */
  const again = computed(() => b.value?.wall === 'last' && !!next.value)
  /**
   * Whether this app may name a plan to go on with. Always outside the stores' apps; in the iPhone
   * and iPad app, while Shiro Cloud sells there and a plan above the writer's exists. Otherwise
   * a store's app says what happened and no more.
   */
  const offers = computed(
    () => !backend.store || (shop.sells && (!hasHostedAi(plan.value) || !!next.value)),
  )
  const picked = computed(() => tile?.value ?? (again.value ? 'plan' : 'pack'))

  function seePlans(pick?: PaidPlan) {
    ui.plans = pick ? { pick } : {}
    ai.notNow()
  }
  function addCredits() {
    void buy.pack('small')
  }
  /** The way on for the stop that is up. */
  function primary() {
    const k = kind.value
    if (!k) return
    if (k === 'continue') return ai.useCredits()
    if (k === 'core' || k === 'short') return seePlans(FIRST)
    if (k === 'out') {
      // The iOS app sells plans through Apple, and never credits.
      if (backend.store) return seePlans(next.value ?? undefined)
      if (picked.value === 'plan' && next.value)
        return void buy.plan(next.value, b.value?.interval ?? 'month')
      return addCredits()
    }
    if (k === 'paused')
      return extra.value > 0
        ? ai.useCredits()
        : ai.paidAi && !backend.store
          ? addCredits()
          : seePlans(next.value ?? undefined)
    return seePlans()
  }
  const primaryLabel = computed(() => {
    const k = kind.value
    if (k === 'continue') return t('credit.useCredits')
    if (k === 'core') return t('credit.switchTo', { plan: planName(FIRST) })
    if (k === 'short') return t('credit.upgradeTo', { plan: t(`settings.plan.short.${FIRST}`) })
    if (k === 'out' && backend.store) return t('credit.seePlans')
    if (k === 'out')
      return picked.value === 'plan' && next.value
        ? t('credit.usePlan', { plan: planName(next.value) })
        : t('credit.addPack', { n: n(CREDIT_PACKS.small.credits) })
    if (k === 'paused')
      return extra.value > 0
        ? t('credit.useCredits')
        : ai.paidAi && !backend.store
          ? t('credit.addCredits')
          : t('credit.seePlans')
    return t('credit.seePlans')
  })
  /** A payment needs a way to pay: the app's own checkout, or the App Store in the iOS app. */
  const sells = computed(() => {
    const k = kind.value
    if (k === 'continue') return true
    if (k === 'paused' && extra.value > 0) return true
    return offers.value
  })

  return {
    kind,
    plan,
    left,
    extra,
    next,
    again,
    offers,
    planName,
    seePlans,
    addCredits,
    primary,
    primaryLabel,
    sells,
    buy,
  }
}
