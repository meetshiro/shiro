<script setup lang="ts">
import Marked from '../base/Marked.vue'
import {
  CREDIT_PACKS,
  PLANS,
  PLAN_PRICES,
  formatMoney,
  FREE_ALLOWANCE,
  type PaidPlan,
} from '@shiro/core'
import { Clock } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { FIRST, useCreditStop } from '../../composables/useCreditStop'
import { useFooterFit } from '../../composables/footerFit'
import { useOpenSettings } from '../../composables/useOpenSettings'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useAttentionClaim, useAttentionStore, type AttentionLevel } from '../../stores/attention'
import { useAppStoreStore } from '../../stores/appStore'
import { useCheckoutStore } from '../../stores/checkout'
import { useOnboardingStore } from '../../stores/onboarding'
import { useUiStore } from '../../stores/ui'
import AiButton from '../base/AiButton.vue'
import AiMark from '../base/AiMark.vue'
import CreditPond from './CreditPond.vue'

// The card about the month's AI (picks 1A, 4A, 5A, 6C), with a pond whose water is what is left.
// Shiro Cloud stopped a call (ai.stop), or the month runs low (the runway, once a period at 95%).
// What the writer asked waits, marked "Waiting for credits", and runs by itself once they go on: a
// plan, a pack, their extra credits. Past the month's credits there is no lighter model to fall
// back on (retired 2026-12-05): the card pushes a pack and the next plan, and names the writer's
// own key as the quiet third way. A question asked in the chat has the card
// in the chat, under it, in place of the line that says it waits (ai.creditSlot, set by the reply
// that waits): it never covers the conversation, and it scrolls with it. A stop on anything else
// (Continue and the other actions on the text, images, background work, or a question whose chat is
// closed) is a tooltip in the bottom right corner, with the tips: smaller, without the pond, and
// still, so it reads as an answer to what the writer just did rather than another announcement.
// The month's own news (running low, ready, refilled) keeps the top right corner. Not now folds it
// into the waiting line in the chat, or a small pill where the tooltip was. Not now always sits
// beside the button that goes on, borderless.
const { t, n, d, locale } = useI18n()
const ai = useAiStore()
const ui = useUiStore()
const account = useAccountStore()
const backend = useBackend()
const checkout = useCheckoutStore()
const onboarding = useOnboardingStore()
const attention = useAttentionStore()
const openSettings = useOpenSettings()
const shop = useAppStoreStore()

/** The card's pick between a pack and the next plan, when the month is used. */
const tile = ref<'pack' | 'plan'>('pack')
// Which stop is up and its way on, shared with the With AI stages that wait for it (SH1).
const credit = useCreditStop(tile)
const { plan, next, again, offers, planName, seePlans, addCredits, buy } = credit
const b = computed(() => ai.billing)
const renews = computed(() =>
  b.value?.renewsAt ? d(new Date(b.value.renewsAt), { month: 'long', day: 'numeric' }) : '',
)
const { left, extra } = credit
const money = (minor: number) => formatMoney(minor, buy.currency.value, locale.value)

// ---------------------------------------------------------------- the runway (pick 4A)

const RUNWAY_KEY = 'shiro.runway'
const hidden = ref<string | null>(readHidden())
function readHidden() {
  try {
    return localStorage.getItem(RUNWAY_KEY)
  } catch {
    return null
  }
}
/** The month is 95% used: said once a period, until Hide. */
const runway = computed(() => {
  const x = b.value
  if (!x || !x.allowance || !(ai.paidAi || ai.freeAi)) return false
  if (x.used >= x.allowance || x.used / x.allowance < 0.95) return false
  return hidden.value !== (x.periodStart ?? x.renewsAt ?? '')
})
function hideRunway() {
  const x = b.value
  const key = x?.periodStart ?? x?.renewsAt ?? ''
  hidden.value = key
  try {
    localStorage.setItem(RUNWAY_KEY, key)
  } catch {
    // Private mode: hidden for this session only.
  }
}

// ---------------------------------------------------------------- the free AI is ready (3A)

/**
 * Once, for a writer with AI on whose free allowance has just become theirs (the address
 * confirmed, or an account made confirmed with a link, Google or Apple): Shiro Cloud decides it
 * now rather than at the first call, so the card says "ready" only when it is. Held accounts, AI
 * off, and writers who already used some never see it. Once per account, not per device: the
 * moment it shows, the account notes it (`Account.freeAiSaid`), and this device too, for an
 * older Shiro Cloud or a moment offline.
 */
const READY_KEY = 'shiro.freeReady'
const ready = ref(false)
/** This device showed it: the account's own note of that, coming back, does not hide it. */
let saidHere = false
let asked = ''
function readySeen(id: string) {
  try {
    return (localStorage.getItem(READY_KEY) ?? '').split(',').includes(id)
  } catch {
    return false
  }
}
/** Noted as said for this account, here and on Shiro Cloud: no reload or other device says it again. */
function rememberReady() {
  const id = account.account?.id
  if (!id) return
  saidHere = true
  if (!account.account?.freeAiSaid)
    void backend.cloud?.updateAccount({ freeAiSaid: true }).catch(() => {
      // Offline or an older Shiro Cloud: this device still remembers.
    })
  try {
    const all = (localStorage.getItem(READY_KEY) ?? '').split(',').filter(Boolean)
    if (!all.includes(id)) localStorage.setItem(READY_KEY, [...all, id].slice(-20).join(','))
  } catch {
    // Private mode: shown again next time, which is harmless.
  }
}
function markReady() {
  ready.value = false
  rememberReady()
}
async function checkReady() {
  const a = account.account
  if (!a || !ai.freeAi || ai.off || onboarding.needed || a.onboarding?.ai === false) return
  if (asked === a.id || a.freeAiSaid || readySeen(a.id)) return
  asked = a.id
  let r: { ready: boolean } | undefined
  try {
    r = await backend.cloud?.api.freeReady()
  } catch {
    return
  }
  if (!r?.ready) return
  await ai.loadBilling().catch(() => {})
  if ((ai.billing?.used ?? 0) > 0) return markReady()
  ready.value = true
}
watch(
  () => [account.account?.id, ai.freeAi, ai.off, onboarding.needed] as const,
  () => void checkReady(),
  { immediate: true },
)
function openChat() {
  ui.shiroOpen = true
  if (kind.value === 'refilled') refillDone()
  else markReady()
}

// ---------------------------------------------------------------- the credits are back

/**
 * Once a month, the first time the writer is back after their allowance renewed: the credits are
 * back. Only for a writer who used some of last month's (`Billing.lastUsed`): not on the first
 * period (the ready card, or a plan's thank you, says that), not to one who never uses it, and not
 * once they used some of the new month already. Once per period and account, like the ready card:
 * the moment it shows, the account notes the period (`Account.refillSaid`), and this device too.
 */
const REFILL_KEY = 'shiro.refillSaid'
/** The period the card is up for on this device, until the writer is done with it. */
const refillOpen = ref<string | null>(null)
function refillSeen(id: string, period: string) {
  try {
    const all = JSON.parse(localStorage.getItem(REFILL_KEY) ?? '{}') as Record<string, string>
    return (all[id] ?? '') >= period
  } catch {
    return false
  }
}
function rememberRefill(period: string) {
  const id = account.account?.id
  if (!id) return
  if ((account.account?.refillSaid ?? '') < period)
    void backend.cloud?.updateAccount({ refillSaid: period }).catch(() => {
      // Offline or an older Shiro Cloud: this device still remembers.
    })
  try {
    const all = JSON.parse(localStorage.getItem(REFILL_KEY) ?? '{}') as Record<string, string>
    const keep = Object.entries({ ...all, [id]: period }).slice(-20)
    localStorage.setItem(REFILL_KEY, JSON.stringify(Object.fromEntries(keep)))
  } catch {
    // Private mode: said again next time, which is harmless.
  }
}
/** The period whose refill is to be said now, if any. */
const refillDue = computed(() => {
  const a = account.account
  const x = b.value
  if (!a || !x?.periodStart || !x.allowance || ai.off || !(ai.freeAi || ai.paidAi)) return null
  if (onboarding.needed || onboarding.touring) return null
  if (!x.lastUsed || x.used > 0) return null
  if ((a.refillSaid ?? '') >= x.periodStart || refillSeen(a.id, x.periodStart)) return null
  return x.periodStart
})
function refillDone() {
  refillOpen.value = null
}

// ---------------------------------------------------------------- which card

type Kind =
  | 'used'
  | 'short'
  | 'day'
  | 'more'
  | 'core'
  | 'plan'
  | 'continue'
  | 'out'
  | 'paused'
  | 'low'
  | 'ready'
  | 'refilled'
/** The card up now: once up, it stays while what it says holds, whatever comes after it. */
const up = ref<Kind | null>(null)
const kind = computed<Kind | null>(() => {
  // A call Shiro Cloud stopped (useCreditStop); folded away with Not now, the card is down.
  if (ai.stop && credit.kind.value) return credit.kind.value
  // The month running low waits while any other card is up; the moments below wait for another
  // moment (stores/attention).
  if (runway.value && (up.value === 'low' || !attention.quiet('tip', 'credit'))) return 'low'
  if (refillOpen.value) return 'refilled'
  const moment = up.value === 'ready' || !attention.quiet('moment', 'credit')
  // After the tours: one card at a time on a first visit.
  // Shown on another device meanwhile (an account read from this device's cache, then fresh).
  const readyHere = !(account.account?.freeAiSaid && !saidHere)
  if (readyHere && ready.value && ai.freeAi && !onboarding.touring && moment) return 'ready'
  if (refillDue.value && moment) return 'refilled'
  return null
})
// Said once: noted the moment it shows, not only on a button, so ignoring it is enough.
watch(kind, (k) => {
  up.value = k
  if (k === 'ready') rememberReady()
  if (k === 'refilled' && !refillOpen.value && refillDue.value) {
    refillOpen.value = refillDue.value
    rememberRefill(refillDue.value)
  }
})
/** How much the card asks of the writer, for the other cards (stores/attention). */
const LEVEL: Record<Kind, AttentionLevel> = {
  used: 'needed',
  short: 'needed',
  day: 'needed',
  more: 'needed',
  core: 'needed',
  plan: 'needed',
  continue: 'needed',
  out: 'needed',
  paused: 'needed',
  low: 'tip',
  ready: 'moment',
  refilled: 'moment',
}
useAttentionClaim(
  'credit',
  computed(() => (kind.value ? LEVEL[kind.value] : null)),
  computed(() => !!kind.value),
)

const MOOD = {
  used: 'dusk',
  short: 'amber',
  day: 'night',
  more: 'dawn',
  core: 'dawn',
  plan: 'dawn',
  continue: 'dusk',
  out: 'dusk',
  paused: 'night',
  low: 'amber',
  ready: 'dawn',
  refilled: 'dawn',
} as const
const level = computed(() => {
  const x = b.value
  if (kind.value === 'ready' || kind.value === 'refilled') return 1
  if (!x?.allowance) return kind.value === 'core' || kind.value === 'plan' ? 0.5 : 0
  return Math.max(0, Math.min(1, 1 - x.used / x.allowance))
})

// What the plan the card offers adds, in credits a month and in money.
const offer = computed<PaidPlan>(() => FIRST)
const offerCredits = computed(() => n(PLANS[offer.value].allowance))
/** What the switch from Core costs a month, yearly as the plans sheet opens. */
const coreDiff = computed(() =>
  money(
    Math.round(
      (PLAN_PRICES[FIRST].year[buy.currency.value] -
        PLAN_PRICES['cloud-core'].year[buy.currency.value]) /
        12,
    ),
  ),
)

const title = computed(() => {
  const k = kind.value
  if (!k) return ''
  if (!offers.value && ['more', 'core', 'plan'].includes(k)) return t('credit.store.notTitle')
  if (k === 'core') return t('credit.core.title', { plan: planName(FIRST) })
  if (k === 'paused') return t('credit.paused.title', { date: renews.value })
  if (k === 'low') return t('credit.low.title', { left: n(left.value) })
  // A picture, a short or a clip that neither what is left of the month nor extra credits cover.
  if (k === 'out' && ai.stopMedia) return t('credit.outMedia.title')
  return t(`credit.${k}.title`)
})
const text = computed(() => {
  const k = kind.value
  if (!k) return ''
  // A phone app from a store that sells no plan says what happened and offers nothing to buy.
  if (!offers.value) {
    if (k === 'used' || (k === 'out' && !ai.stopMedia))
      return t('credit.store.back', { date: renews.value })
    if (k === 'short' || k === 'out') return t('credit.store.short')
    if (k === 'day') return t('credit.store.day', { left: n(left.value) })
    if (k === 'more' || k === 'core' || k === 'plan') return t('credit.store.not')
  }
  // The iOS app sells plans and never credits, at Apple's price, which the plans screen shows.
  if (backend.store && k === 'out')
    return ai.stopMedia ? t('appStore.outMedia') : t('appStore.out', { date: renews.value })
  // What a switch costs is Shiro's own price list, which a plan Apple bills does not follow.
  if (k === 'core' && (backend.store || shop.byApple))
    return t('appStore.core', {
      current: planName(plan.value),
      plan: planName(offer.value),
      monthly: offerCredits.value,
    })
  // In the tooltip the gauge says how much is left and when it comes back, and the buttons the
  // ways on: the line only says what is missing.
  if (tip.value && k === 'short') return t('credit.tip.short')
  if (k === 'ready' || k === 'refilled') {
    const all = b.value?.allowance || FREE_ALLOWANCE
    return t(renews.value ? `credit.${k}.text` : `credit.${k}.textNoDate`, {
      n: n(all),
      date: renews.value,
    })
  }
  if (k === 'out' && ai.stopMedia) return t('credit.outMedia.text')
  // Max has no plan above it: the card offers more credits only.
  if (k === 'out' && !next.value) return t('credit.out.textPack', { date: renews.value })
  return t(`credit.${k}.text`, {
    date: renews.value,
    plan: planName(offer.value),
    monthly: offerCredits.value,
    left: n(left.value),
    credits: n(extra.value),
    current: planName(plan.value),
    price: coreDiff.value,
  })
})
const waits = computed(() => {
  const w = ai.waiting
  if (backend.store && !sells.value) return ''
  if (!w || ['low', 'paused', 'ready', 'refilled'].includes(kind.value ?? '')) return ''
  // Short of credits, the card's text already says the request runs once they upgrade.
  if (kind.value === 'short' && !tip.value) return ''
  return w.what === 'action' && w.label
    ? t('credit.waitsAction', { action: w.label })
    : t('credit.waitsQuestion')
})

// ---------------------------------------------------------------- out of credits (pick 5A)

watch([kind, again], () => (tile.value = again.value ? 'plan' : 'pack'), { immediate: true })
const pack = CREDIT_PACKS.small
const nextDiff = computed(() => {
  const now = plan.value as PaidPlan
  const to = next.value
  if (!to || !(now in PLAN_PRICES)) return ''
  const interval = b.value?.interval === 'year' ? 'year' : 'month'
  const per = (p: PaidPlan) =>
    interval === 'year'
      ? PLAN_PRICES[p].year[buy.currency.value] / 12
      : PLAN_PRICES[p].month[buy.currency.value]
  return money(Math.round(per(to) - per(now)))
})
const nextTimes = computed(() => {
  const to = next.value
  if (!to) return ''
  const r = PLANS[to].allowance / PLANS[plan.value as PaidPlan].allowance
  return r === 2 ? t('credit.twice') : t('credit.times', { n: n(Math.round(r * 10) / 10) })
})

// ---------------------------------------------------------------- what the buttons do

function notNow() {
  if (kind.value === 'low') return hideRunway()
  if (kind.value === 'ready') return markReady()
  if (kind.value === 'refilled') return refillDone()
  ai.notNow()
}
function primary() {
  const k = kind.value
  if (!k) return
  if (k === 'ready' || k === 'refilled') return openChat()
  if (k === 'low')
    return ai.paidAi && !backend.store ? addCredits() : seePlans(next.value ?? undefined)
  return credit.primary()
}
const primaryLabel = computed(() => {
  const k = kind.value
  if (k === 'ready' || k === 'refilled') return t('credit.ready.open')
  if (k === 'low')
    return ai.paidAi && !backend.store ? t('credit.addCredits') : t('credit.seePlans')
  return credit.primaryLabel.value
})
/** A second way on, quieter: plans beside the pack. */
const secondary = computed<{ label: string; run: () => void } | null>(() => {
  const k = kind.value
  if (k === 'low' && ai.paidAi && !backend.store && !shop.byApple)
    return { label: t('credit.seePlans'), run: () => seePlans() }
  return null
})
/**
 * A plan's month is used and nothing of Shiro's is left to run it: under a pack and the next plan,
 * the writer's own key, which Settings › Hosted models connects. Quieter than either, on purpose.
 * The free allowance's card keeps to its plan.
 */
const ownKey = computed(() => kind.value === 'out')
function useOwnKey() {
  ai.notNow()
  void openSettings({ section: 'keys' })
}
/** Over the title, on the right: what is left of the month, where the month has an allowance. */
const leftLine = computed(() =>
  b.value?.allowance && kind.value !== 'core' && kind.value !== 'plan'
    ? t('credit.leftShort', { n: n(left.value) })
    : '',
)

// ---------------------------------------------------------------- in the chat

/** The cards that answer a stopped call: for a question in the chat, they stand under it. */
const STOPS: Kind[] = ['used', 'short', 'day', 'more', 'core', 'plan', 'continue', 'out']
const inline = computed(
  () =>
    !!kind.value &&
    STOPS.includes(kind.value) &&
    ai.waiting?.what === 'question' &&
    !!ai.creditSlot,
)
/** Any other stop: a tooltip in the bottom right corner, beside where the tips show. */
const tip = computed(
  () => !!kind.value && (STOPS.includes(kind.value) || kind.value === 'paused') && !inline.value,
)
/** The tooltip's first line, after Shiro's mark: what was asked, so it reads as its answer. */
const askedFor = computed(() => {
  const w = ai.waiting
  if (w?.what === 'action' && w.label) return w.label
  if (w?.what === 'question') return t('credit.tip.question')
  if (kind.value === 'paused') return t('credit.tip.background')
  return t('credit.meta')
})
/** Too heavy for what is left: the same request on Shiro's lighter model, which may fit. */
const lighterTry = computed(() =>
  tip.value && kind.value === 'short' ? (ai.waiting?.lighter ?? null) : null,
)
/** Under the tooltip's gauge: what is left of the month, and when it comes back. */
const gaugeLine = computed(() => {
  const x = b.value
  if (!tip.value || !x?.allowance) return null
  return {
    count: t('credit.tip.count', { left: n(left.value), all: n(x.allowance) }),
    back: renews.value ? t('credit.tip.back', { date: renews.value }) : '',
  }
})
/**
 * The bar under the title: in the chat, what is left of the month, in vermilion; on the runway in
 * the corner, what is used of it.
 */
const METER: Kind[] = ['used', 'short', 'day', 'continue', 'out']
const meter = computed(() => {
  const x = b.value
  const k = kind.value
  if (!x?.allowance || !k) return null
  if ((inline.value || tip.value) && (METER.includes(k) || k === 'paused'))
    return Math.max(0, Math.min(1, left.value / x.allowance))
  if (k === 'low') return Math.min(1, x.used / x.allowance)
  return null
})
const card = ref<HTMLElement | null>(null)
// Up in the chat: brought into view, as a new reply is.
watch(
  () => (inline.value ? kind.value : null),
  async (k) => {
    if (!k) return
    await nextTick()
    const still = matchMedia?.('(prefers-reduced-motion: reduce)').matches
    card.value?.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
  },
)

const acts = ref<HTMLElement | null>(null)
const stacked = useFooterFit(acts, () => [
  kind.value,
  primaryLabel.value,
  secondary.value?.label,
  inline.value,
  lighterTry.value,
])

/** A payment needs a way to pay: the app's own checkout, or the App Store in the iOS app. */
const sells = computed(() => {
  const k = kind.value
  if (k === 'ready' || k === 'refilled') return true
  if (k === 'low') return offers.value
  return credit.sells.value
})

// ---------------------------------------------------------------- after the payment

// Credits bought from here are for using: what waited runs on them. A plan runs it on its month.
// A pack bought elsewhere (Settings, Plan and usage) with nothing waiting is no yes to spending
// it: past the allowance, Shiro still asks first.
watch(
  () => checkout.paid,
  (p) => {
    if (!p || (p.kind !== 'plan' && p.kind !== 'credits')) return
    if (p.kind === 'credits' && (ai.waiting || ai.stop || ai.folded)) ai.creditsOk = true
    if (ai.waiting) ai.resume()
    else ai.stop = null
  },
)

// An address confirmed, or a plan bought elsewhere: Shiro's AI is on, so what waited runs.
watch(
  () => ai.freeAi || ai.paidAi,
  (on, was) => {
    if (on && !was && ai.waiting && !ai.stop) ai.resume()
  },
)

// The month's numbers, for the runway: read when the card first mounts with Shiro's AI on.
onMounted(() => {
  if (ai.paidAi || ai.freeAi) void ai.loadBilling()
})
</script>

<template>
  <Teleport :to="ai.creditSlot ?? 'body'" :disabled="!inline">
    <Transition name="credit">
      <section
        v-if="kind"
        ref="card"
        class="credit over-sheet"
        :class="{ inline, tip }"
        :data-kind="kind"
        role="alertdialog"
        aria-labelledby="credit-title"
        data-testid="credit-card"
      >
        <div v-if="!tip" class="scene">
          <CreditPond :level="level" :mood="MOOD[kind]" />
        </div>
        <div class="body">
          <!-- The tooltip leads with what was asked, under Shiro's mark, and whether it waits. -->
          <div v-if="tip" class="asked" data-testid="credit-asked">
            <AiMark :size="16" />
            <span class="what">{{ askedFor }}</span>
            <span v-if="ai.waiting" class="state" :title="waits">
              <Clock :size="12" :stroke-width="1.8" aria-hidden="true" />{{
                t('credit.tip.waiting')
              }}
            </span>
          </div>
          <div v-else class="meta">
            <span>{{ t('credit.meta') }}</span>
            <span v-if="leftLine" class="count">{{ leftLine }}</span>
          </div>
          <b id="credit-title" class="title">{{ title }}</b>
          <!-- In the tooltip, the line comes before the gauge: what is missing, then how much is left. -->
          <p v-if="tip" class="text" :data-testid="`credit-text-${kind}`">
            <Marked :text="text" />
          </p>
          <!-- The count above, drawn. -->
          <div v-if="meter !== null" class="meter" aria-hidden="true" data-testid="credit-meter">
            <i :class="{ some: meter > 0 }" :style="{ width: `${meter * 100}%` }" />
          </div>
          <div v-if="gaugeLine" class="gauge" data-testid="credit-gauge">
            <span class="count">{{ gaugeLine.count }}</span>
            <span v-if="gaugeLine.back">{{ gaugeLine.back }}</span>
          </div>
          <p v-if="!tip" class="text" :data-testid="`credit-text-${kind}`">
            <Marked :text="text" />
          </p>
          <div v-if="kind === 'out' && sells && !backend.store" class="tiles" role="radiogroup">
            <button
              type="button"
              role="radio"
              class="tile"
              :aria-checked="tile === 'pack'"
              data-testid="credit-tile-pack"
              @click="tile = 'pack'"
            >
              <b>{{ t('pay.what.credits', { n: n(pack.credits) }) }}</b>
              <span class="price">{{ money(pack.price[buy.currency.value]) }}</span>
            </button>
            <button
              v-if="next"
              type="button"
              role="radio"
              class="tile"
              :aria-checked="tile === 'plan'"
              data-testid="credit-tile-plan"
              @click="tile = 'plan'"
            >
              <b>{{ t('credit.usePlan', { plan: planName(next) }) }}</b>
              <span class="price">{{ t('credit.perMonth', { price: nextDiff }) }}</span>
              <span>{{ nextTimes }}</span>
            </button>
          </div>
          <p v-if="kind === 'out' && again && next && sells && !backend.store" class="note">
            {{ t('credit.repeat', { plan: planName(next) }) }}
          </p>
          <!-- The quiet third way: the writer's own key, after a pack and a plan. -->
          <p v-if="ownKey" class="own-key">
            <button type="button" data-testid="credit-own-key" @click="useOwnKey">
              {{ t('credit.ownKey') }}
            </button>
          </p>
          <p v-if="waits && !tip" class="waits">
            <Clock :size="12" :stroke-width="1.8" aria-hidden="true" />{{ waits }}
          </p>
          <!-- The tip card's footer: the quiet way out at the start, a muted second way on, the
             filled button last on the right. -->
          <!-- Too heavy for what is left: the same request on the lighter model, Shiro's own way on. -->
          <AiButton
            v-if="lighterTry"
            chat
            class="try"
            data-testid="credit-try-lighter"
            @click="ai.resumeLighter()"
          >
            {{ t('credit.tip.tryOn', { model: lighterTry.model }) }}
          </AiButton>
          <div ref="acts" class="actions" :class="{ stacked }">
            <button type="button" class="off" data-testid="credit-not-now" @click="notNow">
              {{ kind === 'low' ? t('credit.hide') : t('credit.notNow') }}
            </button>
            <span class="gap" />
            <button
              v-if="secondary && sells"
              type="button"
              class="ghost"
              data-testid="credit-secondary"
              @click="secondary.run"
            >
              {{ secondary.label }}
            </button>
            <button
              v-if="sells"
              type="button"
              class="go"
              :disabled="buy.busy.value"
              :data-testid="
                kind === 'continue'
                  ? 'use-credits'
                  : kind === 'ready' || kind === 'refilled'
                    ? 'credit-open-chat'
                    : 'credit-go'
              "
              @click="primary"
            >
              {{ primaryLabel }}
            </button>
          </div>
        </div>
      </section>
    </Transition>
  </Teleport>
  <!-- Not now while something waits: the tooltip folds into this, in the same corner, which the
       month's news in the top right (running low) leaves alone. A question in the chat folds into
       its waiting line there instead (ShiroTurn). -->
  <button
    v-if="!tip && ai.folded && ai.waiting && !(ai.waiting.what === 'question' && ai.creditSlot)"
    type="button"
    class="folded over-sheet"
    :aria-label="t('credit.waitingOpen')"
    data-testid="credit-folded"
    @click="ai.unfold()"
  >
    <Clock :size="13" :stroke-width="1.8" aria-hidden="true" />{{ t('credit.waiting') }}
  </button>
</template>

<style scoped>
.credit {
  position: fixed;
  /* The window's top right corner, under the header and the notices (--corner-*, base.css). */
  top: var(--corner-top-card);
  right: var(--corner-right);
  z-index: 41;
  display: flex;
  flex-direction: column;
  width: min(344px, calc(100 * var(--vw) - 32px));
  overflow: hidden;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
}
/* As on the tip card: a band of picture, the meta row, the title, a few lines, then the footer. */
.scene {
  height: 88px;
  flex: none;
}
.body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px 18px 14px;
}
.meta {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.meta .count {
  letter-spacing: 0.02em;
  text-transform: none;
  color: var(--ink-faint, var(--ink-muted));
  font-variant-numeric: tabular-nums;
}
.title {
  font: 500 21px/25px var(--font-serif, 'EB Garamond', Georgia, serif);
  text-wrap: balance;
}
.text,
.note,
.waits {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.note {
  font-size: 12px;
  line-height: 17px;
}
.own-key {
  margin: 0;
}
.own-key button {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  text-decoration: underline;
  text-decoration-color: var(--edge);
  text-underline-offset: 3px;
  cursor: pointer;
}
.own-key button:hover {
  color: var(--ink);
  text-decoration-color: currentColor;
}
.waits {
  display: flex;
  text-wrap: pretty;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 17px;
  color: var(--ink-faint, var(--ink-muted));
}
.meter {
  height: 4px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--line, var(--edge));
}
.meter i {
  display: block;
  height: 100%;
  background: var(--warning);
}
.tiles {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: 12px/16px var(--font-ui, inherit);
  text-align: left;
  cursor: pointer;
}
.tile b {
  color: var(--ink);
  font-weight: 600;
}
.tile .price {
  color: var(--ink);
  font: 500 17px/1.3 var(--font-serif, 'EB Garamond', Georgia, serif);
}
.tile[aria-checked='true'] {
  background: var(--sheet);
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.tile:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--edge);
}
.gap {
  flex: 1;
}
.actions.stacked {
  flex-wrap: wrap;
  justify-content: flex-end;
}
.actions.stacked .off {
  order: 1;
  flex-basis: 100%;
  text-align: left;
}
.actions.stacked .gap {
  display: none;
}
.off {
  height: 34px;
  margin-left: -6px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint, var(--ink-muted));
  font: var(--type-ui-caption);
  white-space: nowrap;
  cursor: pointer;
}
.off:hover {
  color: var(--ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.ghost {
  height: 34px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
}
.ghost:hover {
  background: var(--hover);
  color: var(--ink);
}
.go {
  height: 34px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
}
.go:hover {
  background: color-mix(in srgb, var(--ink) 86%, var(--sheet));
}
.go:disabled {
  opacity: 0.55;
}
.off:focus-visible,
.ghost:focus-visible,
.go:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.folded {
  position: fixed;
  /* Where the tooltip was: the stops away from the chat fold into it. */
  right: var(--corner-right);
  bottom: var(--corner-bottom);
  z-index: 41;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.folded:hover {
  color: var(--ink);
}
/* In the chat, under the question that waits: a warm card in the conversation's width, larger, with
   room to touch. */
.credit.inline {
  position: relative;
  top: auto;
  right: auto;
  z-index: auto;
  width: auto;
  margin-top: 2px;
  background: color-mix(in srgb, var(--warning) 7%, var(--sheet));
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--warning) 24%, transparent),
    var(--shadow-card);
}
.inline .scene {
  height: 64px;
}
.inline .body {
  gap: 10px;
  padding: 14px 16px 12px;
}
.inline .title {
  font-size: 23px;
  line-height: 27px;
}
.inline .meta .count {
  color: var(--vermilion-text);
  font-weight: 600;
}
.inline .meter {
  height: 6px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--warning) 16%, var(--sheet));
}
.inline .meter i {
  border-radius: 3px;
  background: var(--vermilion);
}
.inline .actions {
  gap: 8px;
  margin-top: 2px;
  padding-top: 4px;
  border-top: 0;
}
.inline .off,
.inline .ghost,
.inline .go {
  height: var(--touch-target);
}
.inline .go {
  padding: 0 16px;
}
.credit.inline.credit-enter-from,
.credit.inline.credit-leave-to {
  transform: translateY(6px);
}
.credit-enter-active,
.credit-leave-active {
  transition:
    opacity var(--dur-press) var(--ease),
    transform var(--dur-press) var(--ease);
}
.credit-enter-from,
.credit-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
@media (prefers-reduced-motion: reduce) {
  .credit-enter-active,
  .credit-leave-active {
    transition: none;
  }
}
/* Away from the chat: a tooltip in the bottom right corner, with the tips. It leads with what was
   asked under Shiro's mark, says what is missing in a line, then draws what is left of the month on
   a gauge with its count and its date. No pond and no slide: it answers what the writer just did,
   and stays still while they read it. */
.credit.tip {
  top: auto;
  bottom: var(--corner-bottom);
  width: min(320px, calc(100 * var(--vw) - 32px));
  border-radius: var(--radius-lg);
}
.tip .body {
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4) var(--space-3);
}
.asked {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.asked .what {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* A state, so a pill (docs/design, "Shape"). */
.asked .state {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: var(--space-1);
  height: 22px;
  padding: 0 var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-caption);
}
.tip .title {
  margin-top: var(--space-1);
  font: var(--type-card-title);
}
.tip .text {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tip .meter {
  margin-top: var(--space-1);
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.tip .meter i {
  border-radius: var(--radius-pill);
  background: var(--vermilion);
}
/* A few credits still show as a sliver, never as an empty bar. */
.tip .meter i.some {
  min-width: 4px;
}
.gauge {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.gauge .count {
  color: var(--vermilion-text);
  font-weight: 600;
}
.tip .try {
  justify-content: center;
  width: 100%;
  margin-top: var(--space-1);
}
.tip .actions {
  margin-top: 0;
  padding-top: var(--space-1);
  border-top: 0;
}
.credit.tip.credit-enter-from,
.credit.tip.credit-leave-to {
  transform: none;
}
</style>
