<script setup lang="ts">
import {
  FREE_ALLOWANCE,
  PLANS,
  RECOMMENDED_PLAN,
  langOf,
  planStorage,
  type BillingInterval,
  type PaidPlan,
} from '@shiro/core'
import { Cloud, History, KeyRound, RefreshCw, Sparkles, UsersRound } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { CONTACT, LEGAL_PAGES } from '../../legal'
import { CARD_PLANS, PLAN_PERKS, aiReach, strokePath, wordsFor } from '../../plans/cards'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import PlanScene from './PlanScene.vue'

// The plans in the iPhone and iPad app, bought through Apple (stores/appStore): in Settings › Plan
// and billing, and in the sheet the credit card opens. Each card says what the plan gives, how
// long it lasts and Apple's own price, the only one shown: never Shiro's price list, a saving, nor
// anywhere else to buy. Under the cards, what Apple asks an app to say beside a subscription, the
// terms and the privacy policy, Restore purchases, and Manage subscription once there is one. An
// account whose plan comes from elsewhere reads that and nothing more. It is also the place's word
// until Shiro Cloud has said whether it sells here: loading, or out of reach with a way to ask again.
const props = defineProps<{
  /** Only these plans: the ones with more of Shiro's AI than now, from a stop. */
  only?: PaidPlan[]
  /** The plan marked first: the one asked for, else the recommended one. */
  pick?: PaidPlan
}>()
const { t, n, locale } = useI18n()
const backend = useBackend()
const account = useAccountStore()
const ai = useAiStore()
const shop = useAppStoreStore()

onMounted(() => void shop.show())

/** The plans are up: Shiro Cloud sells here, and the App Store gave its prices. */
const ready = computed(() => !shop.unsure && shop.shelf === 'ready')

// ---------------------------------------------------------------- the cards

const LENGTHS = ['month', 'year'] as const
/** Highest first, as Apple ranks them; one the App Store does not sell here is left out. */
const plans = (every: BillingInterval) =>
  [...CARD_PLANS]
    .reverse()
    .filter((p) => (!props.only || props.only.includes(p)) && shop.priceOf(p, every))
const lengths = computed(() => LENGTHS.filter((i) => plans(i).length))
/** The length picked here; until then the subscription's own, else the year. */
const wished = ref<BillingInterval | null>(null)
const interval = computed(() => {
  const want = wished.value ?? (shop.byApple ? ai.billing?.interval : null) ?? 'year'
  return lengths.value.includes(want) ? want : (lengths.value[0] ?? 'year')
})
/**
 * How long a plan's card sells for: the length picked, or the month beside the others' year for a
 * plan the App Store sells by the month only (Max), so the best plan is never missing. Never the
 * other way round: a year is not offered to someone who asked for months.
 */
const lengthOf = (p: PaidPlan): BillingInterval =>
  shop.priceOf(p, interval.value) ? interval.value : 'month'
const cards = computed(() =>
  [...CARD_PLANS]
    .reverse()
    .filter((p) => (!props.only || props.only.includes(p)) && shop.priceOf(p, lengthOf(p))),
)
const featured = computed(() => props.pick ?? RECOMMENDED_PLAN)

/** The account's free credits also come with Core, which has none of its own. */
const free = computed(() => account.account?.freeAi === true)
const credits = (p: PaidPlan) =>
  PLANS[p].hostedAi ? PLANS[p].allowance : free.value ? FREE_ALLOWANCE : 0
const aiLine = (p: PaidPlan) =>
  credits(p) ? t('settings.plan.creditsMonth', { n: n(credits(p)) }) : t('settings.plan.cardOwnAi')
const aiSub = (p: PaidPlan) =>
  PLANS[p].hostedAi
    ? t('settings.plan.cardWords', { n: n(wordsFor(PLANS[p].allowance), { notation: 'compact' }) })
    : free.value
      ? t('settings.plan.cardByok')
      : ''
const storage = (p: PaidPlan) =>
  t('settings.plan.cardStorage', {
    size: t('settings.plan.gb', { n: n(planStorage(p) / 1e9, { maximumFractionDigits: 1 }) }),
  })
const PERK_ICONS = { live: UsersRound, history: History, sync: RefreshCw, byok: KeyRound } as const

const isCurrent = (p: PaidPlan) =>
  shop.byApple && ai.billing?.plan === p && ai.billing.interval === lengthOf(p)
const action = (p: PaidPlan) => {
  const plan = t(`settings.plan.short.${p}`)
  if (isCurrent(p)) return t('settings.plan.current')
  return t(shop.byApple ? 'settings.plan.switch' : 'settings.plan.choose', { plan })
}

// ---------------------------------------------------------------- what happened

const note = computed(() => {
  if (shop.busy === 'buying') return t('appStore.buying')
  if (shop.note) return t(`appStore.note.${shop.note}`, { email: CONTACT })
  if (shop.shelf === 'ready' && !shop.allowed) return t('appStore.notAllowed')
  return ''
})
/** Read out at once when nothing more happens by itself. */
const wrong = computed(
  () =>
    !shop.busy &&
    !!shop.note &&
    !['pending', 'unreached', 'later', 'back', 'nothing'].includes(shop.note),
)
const noteEl = ref<HTMLElement | null>(null)
watch(note, async (now) => {
  if (!now) return
  await nextTick()
  noteEl.value?.scrollIntoView?.({ block: 'nearest' })
})

const legal = computed(() => LEGAL_PAGES[langOf(locale.value)])
/** In the app a link opens the system browser, not the app's own window. */
function openOutside(e: MouseEvent) {
  if (!backend.openExternal) return
  e.preventDefault()
  backend.openExternal((e.currentTarget as HTMLAnchorElement).href)
}
</script>

<template>
  <p v-if="shop.blocked" class="line" data-testid="app-store-blocked">
    {{ t(`appStore.blocked.${shop.blocked}`) }}
  </p>
  <section v-else class="shop" data-testid="app-store-plans">
    <p v-if="shop.unreached" class="line" role="status" data-testid="app-store-cloud">
      {{ t('appStore.cloudUnreachable') }}
      <button type="button" class="link" data-testid="app-store-again" @click="shop.show()">
        {{ t('shiro.errors.tryAgain') }}
      </button>
    </p>
    <p v-else-if="shop.unsure" class="line" role="status">{{ t('appStore.loading') }}</p>
    <p v-else-if="shop.shelf === 'unreachable'" class="line" role="status">
      {{ t('appStore.unreachable') }}
      <button type="button" class="link" data-testid="app-store-again" @click="shop.show()">
        {{ t('shiro.errors.tryAgain') }}
      </button>
    </p>
    <p v-else-if="shop.shelf !== 'ready'" class="line" role="status">{{ t('appStore.loading') }}</p>
    <template v-else>
      <div
        v-if="lengths.length > 1"
        class="plan-interval"
        role="radiogroup"
        :aria-label="t('settings.plan.billed')"
      >
        <button
          v-for="i in lengths"
          :key="i"
          type="button"
          role="radio"
          :aria-checked="interval === i"
          :data-testid="`app-store-${i}`"
          @click="wished = i"
        >
          {{ t(`settings.plan.interval.${i}`) }}
        </button>
      </div>
      <div class="plan-cards" role="list" :aria-label="t('settings.plan.tiers')">
        <article
          v-for="p in cards"
          :key="p"
          role="listitem"
          class="pcard"
          :class="{ rec: p === featured }"
          :data-testid="`app-store-card-${p}`"
        >
          <span class="pc-scene">
            <PlanScene :plan="p" />
            <span v-if="p === RECOMMENDED_PLAN" class="pc-stamp">{{
              t('settings.plan.recommended')
            }}</span>
          </span>
          <span class="pc-body">
            <b class="pc-name">{{ t(`settings.plan.short.${p}`) }}</b>
            <span class="pc-who">{{ t(`settings.plan.tierNote.${p}`) }}</span>
            <span class="pc-price">
              <span class="pc-n" :data-testid="`app-store-price-${p}`">{{
                shop.priceOf(p, lengthOf(p))
              }}</span>
              <small>{{ t(`settings.plan.per.${lengthOf(p)}`) }}</small>
            </span>
            <small class="pc-year">{{
              t(lengthOf(p) === 'year' ? 'appStore.yearly' : 'settings.plan.billedMonthly')
            }}</small>
            <span class="pc-lines">
              <span class="pc-line">
                <Sparkles :size="14" :stroke-width="1.8" aria-hidden="true" />{{ aiLine(p) }}
              </span>
              <svg
                class="pc-stroke"
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M1 2 H99" class="track" />
                <path v-if="aiReach(p, free) > 0" :d="strokePath(aiReach(p, free))" class="ink" />
              </svg>
              <small v-if="aiSub(p)" class="pc-sub">{{ aiSub(p) }}</small>
              <span class="pc-line">
                <Cloud :size="14" :stroke-width="1.8" aria-hidden="true" />{{ storage(p) }}
              </span>
            </span>
            <button
              type="button"
              class="pc-cta"
              :class="{ primary: p === featured }"
              :disabled="!!shop.busy || !shop.allowed || isCurrent(p)"
              :data-testid="`app-store-buy-${p}`"
              @click="shop.buy(p, lengthOf(p))"
            >
              {{ action(p) }}
            </button>
          </span>
        </article>
      </div>
    </template>

    <p
      v-if="note"
      ref="noteEl"
      class="line note"
      :class="{ wrong }"
      :role="wrong ? 'alert' : 'status'"
      data-testid="app-store-note"
    >
      {{ note }}
    </p>

    <section v-if="ready" class="plan-every">
      <span class="plan-every-title">{{ t('settings.plan.every') }}</span>
      <ul>
        <li v-for="k in PLAN_PERKS" :key="k">
          <component :is="PERK_ICONS[k]" :size="15" :stroke-width="1.8" aria-hidden="true" />{{
            t(`settings.plan.perks.${k}`)
          }}
        </li>
      </ul>
    </section>
    <p v-if="ready" class="line" data-testid="app-store-charge">
      {{ t('appStore.charge') }}
    </p>
    <div v-if="!shop.unsure || shop.unreached" class="foot">
      <button
        type="button"
        class="link"
        :disabled="!!shop.busy"
        data-testid="app-store-restore"
        @click="shop.restore()"
      >
        {{ t('appStore.restore') }}
      </button>
      <button
        v-if="shop.subscription"
        type="button"
        class="link"
        :disabled="!!shop.busy"
        data-testid="app-store-manage"
        @click="shop.manage()"
      >
        {{ t('appStore.manage') }}
      </button>
      <a :href="legal.terms" target="_blank" rel="noopener" @click="openOutside">{{
        t('appStore.terms')
      }}</a>
      <a :href="legal.privacy" target="_blank" rel="noopener" @click="openOutside">{{
        t('appStore.privacy')
      }}</a>
    </div>
  </section>
</template>

<style src="../../styles/plan-cards.css"></style>

<style scoped>
.shop {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  container-type: inline-size;
}
.line {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-wrap: pretty;
}
.note {
  padding: 10px 14px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
.note.wrong {
  color: var(--danger);
}
/* Apple writes the price: long in some currencies, so it is set smaller than the web's and may
   take the line of its length. */
.pcard .pc-n {
  font-size: 26px;
  overflow-wrap: anywhere;
}
.foot {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
}
.link,
.foot a {
  padding: 6px 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.link:disabled {
  opacity: 0.6;
  cursor: default;
}
</style>
