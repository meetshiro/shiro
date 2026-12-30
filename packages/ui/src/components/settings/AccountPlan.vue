<script setup lang="ts">
import {
  CURRENCIES,
  FREE_ALLOWANCE,
  FREE_STORAGE,
  PLANS,
  PLAN_PRICES,
  RECOMMENDED_PLAN,
  currencyFor,
  formatMoney,
  hasHostedAi,
  planStorage,
  type BillingInterval,
  type Currency,
  type PaidPlan,
} from '@shiro/core'
import {
  ArrowRight,
  Check,
  Cloud,
  History,
  KeyRound,
  Minus,
  RefreshCw,
  Sparkles,
  UsersRound,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useCheckoutStore, type Paid, type PaidKind } from '../../stores/checkout'
import { useNoticesStore } from '../../stores/notices'
import { CARD_PLANS, PLAN_PERKS, aiReach as reach, strokePath, wordsFor } from '../../plans/cards'
import AppleBilling from './AppleBilling.vue'
import AppStorePlans from './AppStorePlans.vue'
import EndPlanDialog from './EndPlanDialog.vue'
import PlanPayments from './PlanPayments.vue'
import PlanScene from './PlanScene.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import SignInPanel from './SignInPanel.vue'
import WelcomeOfferPlans from './WelcomeOfferPlans.vue'

// Settings › Plan and billing: the plan, its card and its payments. The plan tile ends on a glance
// at what the plan holds right now (this month's AI credits and the storage, each a meter), which
// opens Usage (AccountUsage), where the detail is.
// Signed out: every way to use Shiro in one table, one row each (this computer, a free account,
// then the four Shiro Cloud plans), with a column for each thing they differ in and the price at
// the end. The row is the pick, and one button below follows it. Once a plan is picked while
// signed out, the sign-in opens in place; a Cloud pick goes on to checkout after. Below about
// 520px the rows become cards.
// On a free account: the plan tile, then the four Cloud plans as cards (only what sets them apart:
// AI and storage), each with its own button straight to checkout; what every plan has once under
// them, and the table on request. A price reads as what is paid: the year's total with what it
// saves, or the month's; the toggle's Yearly carries its saving as a badge.
// Nothing promises free credits the account does not have. Gifts have their own page (GiftsPage)
// and codes their dialog (RedeemDialog), from the account menu.
// On Cloud: the plan tile, with Change plan (the same table, where only the Cloud rows can be
// picked), Manage billing and End my plan; then every payment with its receipt. Hosted AI reads
// as AI credits a month, never as money; Pro is marked as the recommended plan and picked first.
// Checkout and the billing portal open in the browser; Stripe adds tax there. Prices are set by
// hand per currency (PLAN_PRICES); the first guess comes from the system's region, and once the
// writer paid, their account's currency is the only one.
// In the iPhone and iPad app, once Shiro Cloud sells there, the plans are Apple's (AppStorePlans).
// A plan Apple bills has none of Stripe's actions in any app: only who bills it and the way to
// Apple's subscriptions (AppleBilling).
const { t, n, d, locale } = useI18n()
const backend = useBackend()
const account = useAccountStore()
const ai = useAiStore()
const shop = useAppStoreStore()

const paid = computed(() => !!account.account && account.account.plan !== 'free')
const hosted = computed(() => hasHostedAi(account.account?.plan))
// The free allowance, until billing says the account has none.
const freeAi = computed(
  () => !hosted.value && ai.freeAi && (!ai.billing || ai.billing.allowance > 0),
)
const busy = ref(false)
const failed = ref(false)
/** Signed in on a free account: the account's tiles first, then the plans as cards. */
const signedFree = computed(() => !!account.account && !paid.value)
/**
 * Whether the page may promise the free credits: signed out (an account usually gets them), or
 * an account that has them or a plan with hosted AI. Otherwise the plans do not count on them.
 */
const freeOffered = computed(
  () => !account.account || account.account.freeAi === true || hosted.value,
)

// Back from a checkout in the browser: read the plan and credits again.
// Billing is read on a paid plan and on the free allowance: both have credits to show.
const billed = computed(() => paid.value || ai.freeAi)
async function refresh() {
  await backend.cloud?.refresh()
  if (billed.value) await ai.loadBilling()
}
onMounted(() => {
  void account.restore().then(() => (billed.value ? ai.loadBilling() : null))
  window.addEventListener('focus', refresh)
})
onBeforeUnmount(() => window.removeEventListener('focus', refresh))
watch(billed, (p) => p && void ai.loadBilling())

const PAID = CARD_PLANS
/** A way to use Shiro: a row of the table. */
type Way = 'local' | 'account' | PaidPlan
const isPaid = (w: Way): w is PaidPlan => w !== 'local' && w !== 'account'
const GROUPS = [
  { key: 'free', ways: ['local', 'account'] as Way[] },
  { key: 'cloud', ways: PAID as Way[] },
] as const
/** Hosted AI credits a month: the plan's own, else the free allowance every account gets. */
const aiCredits = (w: Way) =>
  w === 'local'
    ? 0
    : isPaid(w) && PLANS[w].hostedAi
      ? PLANS[w].allowance
      : freeOffered.value
        ? FREE_ALLOWANCE
        : 0
const sync = (w: Way) =>
  w === 'local' ? null : size(w === 'account' ? FREE_STORAGE : planStorage(w))
/** The Shiro Cloud group's note: the storage the plans run from and to. */
const groupNote = (key: (typeof GROUPS)[number]['key']) =>
  key === 'cloud'
    ? t('settings.plan.groupNote.cloud', {
        min: size(Math.min(...PAID.map(planStorage))),
        max: size(Math.max(...PAID.map(planStorage))),
      })
    : t(`settings.plan.groupNote.${key}`)
const people = (w: Way) => isPaid(w)
// Which row the writer stands on: this computer, a free account or their Cloud plan.
const here = computed<Way>(() =>
  !account.account ? 'local' : paid.value ? (account.account.plan as PaidPlan) : 'account',
)
// Signed out, both free rows can be picked; signed in, only the Cloud plans.
const pickable = (w: Way) => isPaid(w) || !account.account
const nameOf = (w: Way) => t(`settings.plan.short.${w}`)
const noteOf = (w: Way) =>
  isPaid(w) ? t(`settings.plan.tierNote.${w}`) : t(`settings.plan.wayNote.${w}`)

const interval = ref<BillingInterval>('year')
const choice = ref<Way>(RECOMMENDED_PLAN)
/** The Cloud plan the button checks out or switches to. */
const tier = computed<PaidPlan>(() => (isPaid(choice.value) ? choice.value : RECOMMENDED_PLAN))
function choose(w: Way) {
  if (pickable(w)) choice.value = w
}
const showPlans = ref(false)
/** A free account's full table, under the cards. */
const compare = ref(false)
/** How far a plan card's brush stroke runs under its AI line (plans/cards.ts). */
const aiReach = (p: PaidPlan) => reach(p, freeOffered.value)
/** Under a card's AI line: the words its credits rewrite, or the writer's own key beside Core's. */
const cardWords = (p: PaidPlan) =>
  PLANS[p].hostedAi
    ? t('settings.plan.cardWords', { n: n(wordsFor(PLANS[p].allowance), { notation: 'compact' }) })
    : freeOffered.value
      ? t('settings.plan.cardByok')
      : ''
/** What every Cloud plan has, said once under the cards rather than on each. */
const PERK_ICONS = { live: UsersRound, history: History, sync: RefreshCw, byok: KeyRound } as const
const PERKS = PLAN_PERKS.map((key) => ({ key, icon: PERK_ICONS[key] }))
/** A plan card's AI line: its credits, else the free ones, else the writer's own key. */
const cardAi = (p: PaidPlan) =>
  PLANS[p].hostedAi
    ? t('settings.plan.creditsMonth', { n: n(PLANS[p].allowance) })
    : freeOffered.value
      ? t('settings.plan.creditsMonth', { n: n(FREE_ALLOWANCE) })
      : t('settings.plan.cardOwnAi')
watch(
  () => account.account?.plan,
  (p) => {
    if (p && p !== 'free') choice.value = p
  },
  { immediate: true },
)
// From the stop card on Core (`?switch=cloud`) or a plan's button on the website
// (`?switch=cloud-max&interval=month`): the plans open on the one to switch to, at that interval,
// and on a free account that plan's card is the one inked, scrolled into view.
const route = useRoute()
const router = useRouter()
const wanted = ref<PaidPlan | null>(null)
/** The card inked, with the filled button: the plan asked for, else the recommended one. */
const featured = computed(() => wanted.value ?? RECOMMENDED_PLAN)
watch(
  () => [route.query.switch, route.query.interval],
  async ([want, every]) => {
    if (every === 'month' || every === 'year') interval.value = every
    if (typeof want === 'string' && PAID.includes(want as PaidPlan)) {
      choice.value = want as PaidPlan
      wanted.value = want as PaidPlan
      showPlans.value = true
      await nextTick()
      document
        .querySelector(`[data-testid="plan-card-${want}"]`)
        ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    }
  },
  { immediate: true },
)

const wished = ref<Currency>(
  currencyFor(typeof navigator === 'undefined' ? locale.value : navigator.language),
)
const currency = computed<Currency>(() => ai.billing?.currency ?? wished.value)
const locked = computed(() => !!ai.billing?.currency)
const money = (minor: number) => formatMoney(minor, currency.value, locale.value)
// A price reads as what is paid: the year's total, or the month's.

// Paying opens Stripe's page and the waiting sheet, which knows when the payment is in and
// gives way to the thank you (payment experience, questions 1 and 3).
const pay = useCheckoutStore()
async function go(get: () => Promise<{ url: string; id?: string }> | undefined) {
  // In a browser, the tab is taken now: once the request is back, it would be blocked.
  const at = pay.reserve()
  busy.value = true
  failed.value = false
  try {
    const r = await get()
    if (r) at.go(r.url)
    else at.drop()
  } catch (e) {
    at.drop()
    failed.value = !shop.refusedForApple(e)
  } finally {
    busy.value = false
  }
}
const api = () => backend.cloud?.api
const manage = () => go(() => api()?.portal())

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
function checkout() {
  const want = tier.value
  const before = account.account?.plan ?? 'free'
  return start(
    'plan',
    t(`settings.plan.plans.${want}`),
    () => api()?.checkout(want, interval.value, currency.value),
    async () => {
      await backend.cloud?.refresh()
      const now = account.account?.plan
      if (!now || now === 'free' || now === before) return null
      void ai.loadBilling()
      return { kind: 'plan', plan: now as PaidPlan }
    },
  )
}
/**
 * On a Stripe plan, the picked plan and interval: the billing portal opens on confirming that one
 * switch (with what it costs today), and the thank you plays once the plan or interval changed.
 */
function switchTo() {
  // A gift has no Stripe plan to switch: the portal, as before.
  if (b.value?.gift) return manage()
  const want = tier.value
  const every = interval.value
  const before = account.account?.plan
  const was = ai.billing?.interval
  return start(
    'plan',
    t(`settings.plan.plans.${want}`),
    () => api()?.switchPlan(want, every),
    async () => {
      await backend.cloud?.refresh()
      await ai.loadBilling()
      const now = account.account?.plan
      if (!now || now === 'free' || (now === before && ai.billing?.interval === was)) return null
      return { kind: 'plan', plan: now as PaidPlan }
    },
  )
}
/** What a year saves against twelve months, in the currency shown. */
const saving = (p: PaidPlan) =>
  PLAN_PRICES[p].month[currency.value] * 12 - PLAN_PRICES[p].year[currency.value]
/** Under a card's price: what yearly saves, or that monthly is billed monthly. */
const priceNote = (p: PaidPlan) =>
  interval.value === 'year'
    ? t('settings.plan.saveYear', { amount: money(saving(p)) })
    : t('settings.plan.billedMonthly')
/** A card's own button: that plan, straight to checkout in the browser. */
function chooseCard(p: PaidPlan) {
  choice.value = p
  void pick('cloud')
}
/** Under Subscribe: what the pick costs, before tax. */
const due = computed(() =>
  t('settings.plan.due', {
    price: t(`settings.plan.price.${interval.value}`, {
      price: money(PLAN_PRICES[tier.value][interval.value][currency.value]),
    }),
  }),
)
/** The plan and interval the writer is on: nothing to switch to. */
const current = computed(
  () => tier.value === account.account?.plan && interval.value === b.value?.interval,
)
// A declined renewal (question 5): the plan holds for its grace; the card is fixed on Stripe's
// page. A link with `?fix=card` (the email's button) opens it at once.
const fixCard = () => go(() => api()?.updateCard())
const declined = computed(() =>
  b.value?.status === 'past_due' && b.value.graceUntil
    ? d(new Date(b.value.graceUntil), { month: 'long', day: 'numeric' })
    : '',
)
onMounted(() => {
  if (route.query.fix === 'card' && !backend.store && !shop.byApple) void fixCard()
})

// Ending the plan (question 6): for the end of the paid time, with Keep.
const notices = useNoticesStore()
const endOpen = ref(false)
const ends = computed(() =>
  b.value?.cancelAt
    ? d(new Date(b.value.cancelAt), { year: 'numeric', month: 'long', day: 'numeric' })
    : '',
)
/** The end of the time paid for: the day a plan ended now would stop. */
const periodEnds = computed(() => {
  const at = b.value?.periodEnd ?? b.value?.renewsAt
  return at ? d(new Date(at), { year: 'numeric', month: 'long', day: 'numeric' }) : ''
})
const planName = computed(() =>
  account.account ? t(`settings.plan.plans.${account.account.plan}`) : '',
)
async function endPlan(end: boolean) {
  const name = planName.value
  busy.value = true
  try {
    await api()?.endPlan(end)
    await ai.loadBilling()
    endOpen.value = false
    notices.say({
      text: end
        ? t('pay.end.ended', { plan: name, date: ends.value || periodEnds.value })
        : t('pay.end.kept', { plan: name }),
      colour: end ? 'slate' : 'moss',
    })
  } catch (e) {
    if (!shop.refusedForApple(e)) notices.say({ text: t('pay.end.failed'), colour: 'vermilion' })
  } finally {
    busy.value = false
  }
}

// Signed out, a pick opens the sign-in where the writer is; a Cloud pick continues to checkout.
const want = ref<null | 'account' | 'cloud'>(null)
const door = ref<HTMLElement | null>(null)
async function pick(w: 'account' | 'cloud') {
  if (account.account) {
    if (w === 'cloud' && !backend.store) void checkout()
    return
  }
  want.value = w
  await nextTick()
  door.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}
watch(
  () => account.account,
  (a) => {
    if (a && want.value === 'cloud' && a.plan === 'free' && !backend.store) void checkout()
    if (a) want.value = null
  },
)

// On Cloud.
const b = computed(() => ai.billing)
// A redeemed gift: when it ends, and whether a plan already follows it.
const giftEnds = computed(() =>
  b.value?.gift
    ? d(new Date(b.value.gift.endsAt), { year: 'numeric', month: 'long', day: 'numeric' })
    : '',
)
const afterGift = computed(() => !!b.value?.gift && !b.value.gift.next)
function size(bytes: number) {
  const gb = bytes / 1e9
  return gb >= 1
    ? t('settings.plan.gb', { n: n(gb, { maximumFractionDigits: 1 }) })
    : t('settings.plan.mb', { n: n(bytes / 1e6, { maximumFractionDigits: 0 }) })
}
// The glance under the plan: this month's AI credits (the plan's, or the free ones) and the
// storage. Without hosted AI or free credits, the AI side names the writer's own key instead.
const glanceAi = computed(() => {
  const bill = b.value
  if ((hosted.value || freeAi.value) && bill && bill.allowance > 0) {
    const left = Math.max(0, bill.allowance - bill.used)
    return {
      label: t(hosted.value ? 'settings.plan.glance.ai' : 'settings.plan.glance.freeAi'),
      value: t('settings.plan.glance.left', { left: n(left), total: n(bill.allowance) }),
      share: left / bill.allowance,
      note: [
        bill.renewsAt
          ? t('settings.plan.glance.renews', {
              date: d(new Date(bill.renewsAt), { month: 'long', day: 'numeric' }),
            })
          : '',
        ai.extraCredits > 0 ? t('settings.plan.glance.extra', { n: n(ai.extraCredits) }) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    }
  }
  // Credits still loading: nothing yet, rather than a key the writer may not need.
  if (hosted.value || freeAi.value) return null
  return {
    label: t('settings.plan.glance.ai'),
    value: t('settings.plan.glance.own'),
    share: null,
    note: t('settings.plan.glance.ownHint'),
  }
})
const glanceStorage = computed(() => {
  const s = account.account?.storage
  if (!s) return null
  const share = s.limit ? Math.min(1, s.used / s.limit) : 0
  return {
    value: t('settings.plan.glance.used', { used: size(s.used), limit: size(s.limit) }),
    share,
    note: t('settings.plan.glance.free', { n: size(Math.max(0, s.limit - s.used)) }),
  }
})
/** Usage: the AI credits, the extra ones and the storage. */
function toUsage() {
  void router.push({
    name: route.name ?? 'settings',
    params: { ...route.params, section: 'usage' },
  })
}
</script>

<template>
  <div class="plan">
    <span class="sr-only" data-testid="plan-name">{{
      account.account ? t(`settings.plan.plans.${account.account.plan}`) : ''
    }}</span>

    <!-- A declined renewal: the plan holds until the date, and the card is fixed on Stripe. -->
    <div v-if="declined" class="declined" role="status" data-testid="plan-declined">
      <span class="declined-art" aria-hidden="true">
        <svg viewBox="0 0 64 40">
          <path d="M8 6l-3 9M22 2l-3 9M36 6l-3 9M50 2l-3 9M60 8l-3 9" class="rain" />
          <ellipse cx="32" cy="34" rx="22" ry="3" class="pool" />
          <ellipse cx="32" cy="34" rx="10" ry="1.4" class="ring" />
        </svg>
      </span>
      <p>{{ t('pay.declined.banner', { plan: planName, date: declined }) }}</p>
      <button
        v-if="!backend.store && !shop.byApple"
        type="button"
        class="shiro-button small primary"
        :disabled="busy"
        data-testid="plan-fix-card"
        @click="fixCard"
      >
        {{ t('pay.declined.act') }}
      </button>
    </div>

    <!-- The welcome offer, on top of the plans while it is open. -->
    <WelcomeOfferPlans v-if="account.account && !backend.store" :currency="currency" />

    <!-- The plan: what the writer is on, until when, and the ways to change or end it; then a
         glance at its AI credits and storage, which opens Usage (AccountUsage). -->
    <div v-if="paid || signedFree" class="plan-row" data-testid="plan-card">
      <section class="tile plan-tile">
        <span class="plan-art"><PlanScene :plan="account.account!.plan" /></span>
        <span class="kicker">{{ t('settings.plan.planKicker') }}</span>
        <b class="tile-big plan-big">{{ t(`settings.plan.plans.${account.account!.plan}`) }}</b>
        <span v-if="ends" class="ends-pill" data-testid="plan-ends">{{
          t('pay.end.pill', { date: ends })
        }}</span>
        <small v-if="b?.interval && paid && !ends" data-testid="plan-renews">{{
          periodEnds
            ? t('pay.renews', {
                interval: t(`settings.plan.interval.${b.interval}`),
                date: periodEnds,
              })
            : t(`settings.plan.interval.${b.interval}`)
        }}</small>
        <small v-if="signedFree && b?.status === 'canceled'" data-testid="plan-ended">{{
          t('pay.end.endedFree')
        }}</small>
        <small v-else-if="signedFree">{{ t('settings.plan.freeNote') }}</small>
        <small v-else-if="!hosted && !freeAi" data-testid="no-hosted-ai">{{
          t('settings.plan.cardNoAi', { plan: t(`settings.plan.plans.${account.account!.plan}`) })
        }}</small>
        <small v-if="b?.gift" data-testid="plan-gift">{{
          b.gift.next
            ? t('settings.plan.giftThen', {
                date: giftEnds,
                plan: t(`settings.plan.plans.${b.gift.next}`),
              })
            : t('settings.plan.giftUntil', { date: giftEnds })
        }}</small>
        <AppleBilling />
        <div v-if="!signedFree && !shop.byApple" class="tile-actions">
          <button
            v-if="!backend.store"
            type="button"
            class="shiro-button small"
            @click="showPlans = !showPlans"
          >
            {{ t(showPlans ? 'settings.plan.hidePlans' : 'settings.plan.changePlan') }}
          </button>
          <button
            v-if="ends && !backend.store"
            type="button"
            class="shiro-button small primary"
            :disabled="busy"
            data-testid="plan-keep"
            @click="endPlan(false)"
          >
            {{ t('pay.end.keep', { plan: planName }) }}
          </button>
          <button
            v-if="!backend.store && !afterGift"
            type="button"
            class="shiro-button small"
            :disabled="busy"
            @click="manage"
          >
            {{ t('settings.plan.manage') }}
          </button>
        </div>
        <button
          v-if="
            !signedFree &&
            !backend.store &&
            !shop.byApple &&
            !b?.gift &&
            !ends &&
            b?.status !== 'canceled'
          "
          type="button"
          class="end-link"
          data-testid="plan-end"
          @click="endOpen = true"
        >
          {{ t('pay.end.ask') }}
        </button>
      </section>

      <div class="glance" data-testid="plan-glance">
        <button
          v-if="glanceAi"
          type="button"
          class="glance-item"
          data-testid="plan-glance-ai"
          @click="toUsage"
        >
          <span class="glance-label">
            <Sparkles :size="14" :stroke-width="1.8" aria-hidden="true" />{{ glanceAi.label }}
          </span>
          <b class="glance-value num">{{ glanceAi.value }}</b>
          <span
            v-if="glanceAi.share !== null"
            class="glance-meter"
            role="meter"
            :aria-label="glanceAi.label"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="Math.round(glanceAi.share * 100)"
          >
            <span :style="{ width: `${glanceAi.share * 100}%` }" />
          </span>
          <small v-if="glanceAi.note">{{ glanceAi.note }}</small>
        </button>
        <button
          v-if="glanceStorage"
          type="button"
          class="glance-item"
          data-testid="plan-glance-storage"
          @click="toUsage"
        >
          <span class="glance-label">
            <Cloud :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              t('settings.plan.glance.storage')
            }}
          </span>
          <b class="glance-value num">{{ glanceStorage.value }}</b>
          <span
            class="glance-meter"
            role="meter"
            :aria-label="t('settings.plan.glance.storage')"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="Math.round(glanceStorage.share * 100)"
          >
            <span
              :style="{
                width: `${Math.max(glanceStorage.share * 100, glanceStorage.share ? 1 : 0)}%`,
              }"
            />
          </span>
          <small>{{ glanceStorage.note }}</small>
        </button>
        <button type="button" class="to-usage" data-testid="plan-to-usage" @click="toUsage">
          {{ t('settings.plan.toUsage') }}
          <ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>

    <!-- The iPhone and iPad app sells the plans through Apple, at Apple's prices. -->
    <AppStorePlans
      v-if="account.account && (shop.open || shop.unsure)"
      :pick="wanted ?? undefined"
    />
    <!-- Any other phone app from a store shows no plan to buy and no price (decision B6). -->
    <p v-else-if="backend.store" class="fine" data-testid="plan-store">
      {{ t(backend.appStore ? 'appStore.notSold' : 'settings.plan.store') }}
    </p>
    <template v-else-if="(!paid || showPlans) && !shop.byApple">
      <div v-if="!account.account" class="head">
        <h3 class="t-book-title">{{ t('settings.plan.headline') }}</h3>
        <p class="lede">{{ t('settings.plan.pitch') }}</p>
      </div>

      <div class="billed">
        <div class="plan-interval" role="radiogroup" :aria-label="t('settings.plan.billed')">
          <button
            v-for="i in ['month', 'year'] as const"
            :key="i"
            type="button"
            role="radio"
            :aria-checked="interval === i"
            @click="interval = i"
          >
            {{ t(`settings.plan.interval.${i}`)
            }}<span v-if="i === 'year'" class="plan-save">{{ t('settings.plan.save') }}</span>
          </button>
        </div>
        <ShiroSelect
          v-if="!locked"
          v-model="wished"
          class="currency"
          data-testid="plan-currency"
          :aria-label="t('settings.plan.currency')"
        >
          <option v-for="c in CURRENCIES" :key="c" :value="c">
            {{ t(`settings.plan.currencies.${c}`) }}
          </option>
        </ShiroSelect>
      </div>

      <div
        v-if="signedFree"
        class="plan-cards"
        role="list"
        :aria-label="t('settings.plan.tiers')"
        data-testid="plan-cards"
      >
        <article
          v-for="p in PAID"
          :key="p"
          role="listitem"
          class="pcard"
          :class="{ rec: p === featured }"
          :data-testid="`plan-card-${p}`"
        >
          <span class="pc-scene">
            <PlanScene :plan="p" />
            <span v-if="p === RECOMMENDED_PLAN" class="pc-stamp">{{
              t('settings.plan.recommended')
            }}</span>
          </span>
          <span class="pc-body">
            <b class="pc-name">{{ nameOf(p) }}</b>
            <span class="pc-who">{{ t(`settings.plan.tierNote.${p}`) }}</span>
            <span class="pc-price">
              <span class="pc-n">{{ money(PLAN_PRICES[p][interval][currency]) }}</span>
              <small>{{ t(`settings.plan.per.${interval}`) }}</small>
              <small class="pc-tax" :title="t('settings.plan.tax')">{{
                t('settings.plan.taxTag')
              }}</small>
            </span>
            <small class="pc-year">{{ priceNote(p) }}</small>
            <span class="pc-lines">
              <span class="pc-line">
                <Sparkles :size="14" :stroke-width="1.8" aria-hidden="true" />{{ cardAi(p) }}
              </span>
              <svg
                class="pc-stroke"
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M1 2 H99" class="track" />
                <path v-if="aiReach(p) > 0" :d="strokePath(aiReach(p))" class="ink" />
              </svg>
              <small v-if="cardWords(p)" class="pc-sub">{{ cardWords(p) }}</small>
              <span class="pc-line">
                <Cloud :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('settings.plan.cardStorage', { size: size(planStorage(p)) })
                }}
              </span>
            </span>
            <button
              v-if="!backend.store"
              type="button"
              class="pc-cta"
              :class="{ primary: p === featured }"
              :disabled="busy"
              :data-testid="`plan-choose-${p}`"
              @click="chooseCard(p)"
            >
              {{ t('settings.plan.choose', { plan: nameOf(p) }) }}
            </button>
          </span>
        </article>
      </div>
      <p v-if="signedFree && !backend.store" class="plan-terms" data-testid="plan-due">
        {{ t('settings.plan.terms') }}
      </p>
      <section v-if="signedFree" class="plan-every" data-testid="plan-every">
        <span class="plan-every-title">{{ t('settings.plan.every') }}</span>
        <ul>
          <li v-for="k in PERKS" :key="k.key">
            <component :is="k.icon" :size="15" :stroke-width="1.8" aria-hidden="true" />{{
              t(`settings.plan.perks.${k.key}`)
            }}
          </li>
        </ul>
      </section>

      <div v-if="!signedFree || compare" class="ways">
        <table data-testid="plan-compare" :aria-label="t('settings.plan.tiers')">
          <thead>
            <tr>
              <td />
              <th v-for="c in ['sync', 'ai', 'people', 'history']" :key="c" scope="col">
                {{ t(`settings.plan.cols.${c}`) }}
              </th>
              <td />
            </tr>
          </thead>
          <tbody v-for="g in GROUPS" :key="g.key">
            <tr class="group">
              <th colspan="6" scope="colgroup">
                <span class="kicker">{{ t(`settings.plan.groups.${g.key}`) }}</span>
                <small>{{ groupNote(g.key) }}</small>
              </th>
            </tr>
            <tr
              v-for="w in g.ways"
              :key="w"
              class="way"
              :class="{ on: choice === w, off: !pickable(w) }"
              :data-testid="`plan-${w}`"
              @click="choose(w)"
            >
              <th scope="row" class="name">
                <label>
                  <input
                    v-model="choice"
                    type="radio"
                    name="plan-way"
                    :value="w"
                    :disabled="!pickable(w)"
                  />
                  <span class="name-text">
                    <span class="name-title">
                      <b>{{ nameOf(w) }}</b>
                      <span v-if="here === w" class="chip">{{
                        t(paid ? 'settings.plan.current' : 'settings.plan.here')
                      }}</span>
                      <span
                        v-else-if="w === RECOMMENDED_PLAN"
                        class="chip rec"
                        data-testid="plan-recommended"
                        >{{ t('settings.plan.recommended') }}</span
                      >
                    </span>
                    <small>{{ noteOf(w) }}</small>
                  </span>
                </label>
              </th>
              <td
                class="feat"
                :class="{ none: !sync(w) }"
                :data-label="t('settings.plan.cols.sync')"
              >
                <span v-if="sync(w)">{{ sync(w) }}</span>
                <Minus
                  v-else
                  :size="16"
                  :stroke-width="1.8"
                  class="no"
                  :aria-label="t('settings.plan.no')"
                />
              </td>
              <td
                class="feat"
                :class="{ none: !aiCredits(w) }"
                :data-label="t('settings.plan.cols.ai')"
              >
                <span v-if="aiCredits(w)" class="credits-n">{{
                  t('settings.plan.creditsMonth', { n: n(aiCredits(w)) })
                }}</span>
                <Minus
                  v-else
                  :size="16"
                  :stroke-width="1.8"
                  class="no"
                  :aria-label="t('settings.plan.no')"
                />
              </td>
              <td
                v-for="c in ['people', 'history']"
                :key="c"
                class="feat"
                :class="{ none: !people(w) }"
                :data-label="t(`settings.plan.cols.${c}`)"
              >
                <Check
                  v-if="people(w)"
                  :size="16"
                  :stroke-width="1.8"
                  :aria-label="t('settings.plan.yes')"
                />
                <Minus
                  v-else
                  :size="16"
                  :stroke-width="1.8"
                  class="no"
                  :aria-label="t('settings.plan.no')"
                />
              </td>
              <td class="price">
                <template v-if="isPaid(w)">
                  <b>{{
                    t(`settings.plan.price.${interval}`, {
                      price: money(PLAN_PRICES[w][interval][currency]),
                    })
                  }}</b>
                  <small v-if="interval === 'year'">{{
                    t('settings.plan.saveYear', { amount: money(saving(w)) })
                  }}</small>
                </template>
                <b v-else>{{ t('settings.plan.free') }}</b>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="fine always">
        {{ t('settings.plan.always') }}
        <button
          v-if="signedFree"
          type="button"
          class="link"
          data-testid="plan-compare-toggle"
          @click="compare = !compare"
        >
          {{ t(compare ? 'settings.plan.hideCompare' : 'settings.plan.compare') }}
        </button>
      </p>

      <section class="tiers-foot-wrap">
        <div v-if="choice === 'account' && !account.account" class="tiers-foot">
          <button
            type="button"
            class="shiro-button primary"
            data-testid="plan-pick-account"
            @click="pick('account')"
          >
            {{ t('settings.plan.createFree') }}
          </button>
        </div>
        <div v-else-if="isPaid(choice) && !signedFree" class="tiers-foot">
          <button
            v-if="afterGift"
            type="button"
            class="shiro-button primary"
            :disabled="busy"
            data-testid="plan-after-gift"
            @click="checkout"
          >
            {{
              t('settings.plan.keepAfterGift', {
                plan: t(`settings.plan.plans.${tier}`),
                date: giftEnds,
              })
            }}
          </button>
          <button
            v-else-if="paid"
            type="button"
            class="shiro-button primary"
            :disabled="busy || current"
            data-testid="plan-switch"
            @click="switchTo"
          >
            {{ t('settings.plan.switch', { plan: t(`settings.plan.plans.${tier}`) }) }}
          </button>
          <button
            v-else
            type="button"
            class="shiro-button primary"
            :disabled="busy"
            data-testid="plan-subscribe"
            @click="pick('cloud')"
          >
            {{ t('settings.plan.subscribe', { plan: t(`settings.plan.plans.${tier}`) }) }}
          </button>
          <small class="fine" data-testid="plan-due">{{
            paid ? t('settings.plan.tax') : due
          }}</small>
        </div>
      </section>

      <div v-if="!account.account && want" ref="door" class="door">
        <small v-if="want === 'cloud'" class="fine">{{ t('settings.plan.joinForHint') }}</small>
        <SignInPanel
          :title="
            want === 'cloud'
              ? t('settings.plan.joinFor', { plan: t(`settings.plan.plans.${tier}`) })
              : t('settings.plan.joinFree')
          "
        />
      </div>
    </template>

    <p v-if="failed" class="error" role="alert">{{ t('settings.plan.failed') }}</p>
    <PlanPayments v-if="account.account && !backend.store" />
    <EndPlanDialog
      v-if="endOpen"
      :plan="planName"
      :date="periodEnds"
      :core="account.account?.plan === 'cloud-core'"
      :busy="busy"
      @keep="endOpen = false"
      @end="endPlan(true)"
    />
  </div>
</template>

<style src="../../styles/plan-cards.css"></style>

<style scoped>
.plan {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  max-width: 760px;
  container-type: inline-size;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.head h3 {
  margin: 0;
  text-wrap: balance;
}
.lede {
  max-width: 64ch;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.billed {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}
/* A free account's Cloud plans: one card each, with its own button. */
.plan-terms {
  margin-top: calc(-1 * var(--space-2));
}
/* Every way to use Shiro, one row each: what it has across, the price at the end. A table keeps
   its row lines; the picked row sits on the selected fill. */
.ways {
  container-type: inline-size;
  margin-top: calc(-1 * var(--space-2));
}
table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
th,
td {
  padding: 10px 8px;
  text-align: center;
  vertical-align: middle;
}
thead th {
  padding-bottom: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  vertical-align: bottom;
}
.group th {
  padding: 18px 12px 6px;
  text-align: start;
  font-weight: inherit;
}
tbody:first-of-type .group th {
  padding-top: 6px;
}
.group .kicker {
  font: var(--type-ui-meta);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink);
}
.group small {
  display: inline;
  margin-inline-start: var(--space-2);
}
.way > * {
  border-bottom: 1px solid var(--line);
}
.way:last-child > * {
  border-bottom-color: transparent;
}
.way {
  cursor: pointer;
}
.way.off {
  cursor: default;
}
.way:not(.off):hover > *,
.way.on > * {
  background: var(--nav-selected);
  border-bottom-color: transparent;
}
.way > :first-child {
  border-start-start-radius: var(--radius-md);
  border-end-start-radius: var(--radius-md);
}
.way > :last-child {
  border-start-end-radius: var(--radius-md);
  border-end-end-radius: var(--radius-md);
}
.name {
  text-align: start;
  font-weight: inherit;
  padding-inline-start: 12px;
}
.name label {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  cursor: inherit;
}
.name input {
  margin: 3px 0 0;
  accent-color: var(--ink);
}
.way.off .name input {
  visibility: hidden;
}
.name-text {
  min-width: 0;
}
.name-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.feat {
  white-space: nowrap;
}
.feat svg {
  display: block;
  margin: 0 auto;
}
.no {
  color: var(--ink-faint);
}
.credits-n {
  font: var(--type-ui-meta);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.price {
  text-align: end;
  white-space: nowrap;
  padding-inline-end: 12px;
  font-variant-numeric: tabular-nums;
}
.price b {
  font: var(--type-ui-body);
  color: var(--ink);
}
.chip {
  display: inline-block;
  padding: 1px 7px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  font-weight: 600;
  color: var(--ink-muted);
  white-space: nowrap;
}
.way.on .chip,
.way:hover .chip {
  background: var(--sheet);
}
.chip.rec {
  background: var(--ai-soft);
  color: var(--ai);
}
.always {
  margin-top: calc(-1 * var(--space-3));
  padding-inline: 12px;
}
.tiers-foot-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

/* Narrow (a phone, a thin window): each row becomes a card, what it has as small chips. */
@container (max-width: 520px) {
  table,
  tbody,
  tr,
  th,
  td {
    display: block;
  }
  thead {
    display: none;
  }
  .way {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    margin-bottom: var(--space-2);
    padding: 10px 12px;
    border-radius: var(--radius-md);
    background: var(--sheet-sunken);
  }
  .way > * {
    border: 0;
    padding: 0;
    background: none !important;
    border-radius: 0 !important;
  }
  .way.on {
    background: var(--sheet);
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  .way:not(.off):hover {
    background: var(--nav-selected);
  }
  .name {
    flex: 1 1 60%;
    order: 0;
  }
  .price {
    order: 1;
    padding: 0;
  }
  .price small {
    display: none;
  }
  .feat {
    order: 2;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0 8px;
    border-radius: var(--radius-pill) !important;
    background: var(--sheet) !important;
    font: var(--type-ui-meta);
    color: var(--ink-muted);
  }
  .way.on .feat {
    background: var(--sheet-sunken) !important;
  }
  .feat::before {
    content: attr(data-label);
  }
  .feat.none,
  .feat svg {
    display: none;
  }
  .group th {
    padding: 12px 2px 6px;
  }
  .always {
    padding-inline: 2px;
  }
}

.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-decoration: underline;
  cursor: pointer;
}
.tiers-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-3);
}
.fine {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.door {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-width: 420px;
}

/* On Cloud: tiles. The AI tile runs down the first column; storage takes the two others. */
.kicker {
  font: var(--type-ui-meta);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.num {
  font-variant-numeric: tabular-nums;
}
/* The plan, across the page, and under it in the same card a glance at what it holds now. */
.plan-row {
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: var(--lift);
  box-shadow: inset 0 0 0 1px var(--edge);
  overflow: hidden;
}
.plan-row > .tile {
  background: none;
  box-shadow: none;
  border-radius: 0;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 16px 18px;
  border-radius: 14px;
  background: var(--lift);
  box-shadow: inset 0 0 0 1px var(--edge);
}
.tile-big {
  font: 400 30px/1.1 var(--font-serif);
  color: var(--ink);
}
.plan-big {
  font-size: 28px;
}
.tile .shiro-button:not(.primary) {
  background: var(--sheet-sunken);
}
/* The plan's scene, faint, in the Plan tile's corner. */
.plan-tile {
  position: relative;
  overflow: hidden;
  padding-bottom: 38px;
}
.plan-tile > :not(.plan-art) {
  position: relative;
}
.plan-art {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 280px;
  height: 84px;
  color: var(--ink);
  opacity: 0.55;
  pointer-events: none;
}
/* The glance: the AI credits and the storage, each a meter, and the way to Usage. Each opens
   Usage. */
.glance {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
  align-items: stretch;
  border-top: 1px solid var(--edge);
  background: var(--sheet-sunken);
}
.glance-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 12px 18px 14px;
  border: 0;
  background: none;
  text-align: start;
  font: inherit;
  color: var(--ink);
  cursor: pointer;
  transition: background-color var(--dur-fast, 120ms) ease;
}
.glance-item + .glance-item {
  border-inline-start: 1px solid var(--edge);
}
.glance-item:hover {
  background: var(--nav-selected);
}
.glance-item:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: -2px;
}
.glance-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.glance-value {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.glance-item small {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.glance-meter {
  display: block;
  height: 4px;
  margin: 2px 0;
  border-radius: 2px;
  background: var(--line);
  overflow: hidden;
}
.glance-meter > span {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--ink);
}
.to-usage {
  display: inline-flex;
  align-items: center;
  align-self: center;
  gap: 6px;
  padding: 0 18px;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
  cursor: pointer;
}
.to-usage:hover {
  color: var(--ink);
}
@container (max-width: 520px) {
  .glance {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .glance-item {
    padding-inline: 14px;
  }
  .to-usage {
    grid-column: 1 / -1;
    padding: 10px 18px 12px;
    align-self: flex-start;
    border-top: 1px solid var(--edge);
    width: 100%;
  }
}
.tile-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: auto;
  padding-top: 6px;
}
.currency {
  margin-inline-start: auto;
}

.error {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.deck-code {
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.ends-pill {
  justify-self: start;
  width: fit-content;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--vermilion) 12%, transparent);
  color: var(--vermilion);
  font: var(--type-ui-caption);
}
.end-link {
  justify-self: start;
  width: fit-content;
  margin-top: 2px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.end-link:hover {
  color: var(--ink);
}
.declined {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: var(--radius-card);
  background: linear-gradient(100deg, var(--tip-indigo-mid), var(--tip-indigo-lo));
  color: var(--on-tip-indigo);
}
.declined p {
  flex: 1;
  margin: 0;
  font: var(--type-ui-body);
  line-height: 20px;
}
.declined .shiro-button {
  flex: none;
}
.declined-art {
  flex: none;
  width: 56px;
  height: 36px;
}
.declined-art svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.declined-art .rain {
  fill: none;
  stroke: var(--on-tip-indigo);
  stroke-opacity: 0.55;
  stroke-width: 1.4;
  stroke-linecap: round;
  animation: plan-rain 1.1s linear infinite;
}
.declined-art .pool {
  fill: color-mix(in srgb, var(--on-tip-indigo) 16%, transparent);
}
.declined-art .ring {
  fill: none;
  stroke: var(--tip-indigo-light);
  stroke-opacity: 0.7;
  transform-origin: 32px 34px;
  animation: plan-ripple 2.2s var(--ease-out) infinite;
}
@keyframes plan-rain {
  from {
    translate: 2px -6px;
    opacity: 0;
  }
  30% {
    opacity: 1;
  }
  to {
    translate: -2px 8px;
    opacity: 0;
  }
}
@keyframes plan-ripple {
  from {
    scale: 0.3;
    opacity: 1;
  }
  to {
    scale: 1.8;
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .declined-art .rain,
  .declined-art .ring {
    animation: none;
  }
}
</style>
