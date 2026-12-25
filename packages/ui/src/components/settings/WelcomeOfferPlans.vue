<script setup lang="ts">
import {
  PLAN_PRICES,
  RECOMMENDED_PLAN,
  WELCOME_OFF,
  formatMoney,
  welcomeYear,
  type Currency,
  type PaidPlan,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useCheckoutStore } from '../../stores/checkout'
import { useWelcomeStore } from '../../stores/welcome'

// You, Plan: the welcome offer on top of the plans while it is open (core welcome.ts). One offer
// with AI off (Core), three with AI on (Plus, Pro marked as recommended, Max), each a year,
// straight to checkout; the letter opens in the browser. The close reads as a day and an hour,
// never a ticking clock. No deck comes with the year for now (2026-12-06). The first year is
// `WELCOME_OFF` off (core `welcomeYear`), then the plan renews at its own yearly price.
const props = defineProps<{ currency: Currency }>()
const { t, locale } = useI18n()
const backend = useBackend()
const account = useAccountStore()
const welcome = useWelcomeStore()
const pay = useCheckoutStore()
const busy = ref(false)
const failed = ref(false)

const money = (minor: number) => formatMoney(minor, props.currency, locale.value)
const until = computed(() => {
  const c = welcome.close(locale.value)
  if (!c) return ''
  return c.tonight
    ? t('welcomeOffer.tonight', { time: c.time })
    : t('welcomeOffer.until', { day: c.day, time: c.time })
})
const plans = computed(() => welcome.offer?.plans ?? [])

async function take(plan: PaidPlan) {
  const at = pay.reserve()
  busy.value = true
  failed.value = false
  try {
    const r = await backend.cloud?.api.welcomeCheckout(plan, props.currency)
    if (!r) return at.drop()
    pay.start(
      {
        kind: 'plan',
        name: t(`settings.plan.plans.${plan}`),
        url: r.url,
        session: r.id,
        check: async () => {
          await backend.cloud?.refresh()
          const now = account.account?.plan
          if (!now || now === 'free') return null
          await welcome.load()
          return { kind: 'plan', plan: now as PaidPlan }
        },
      },
      at,
    )
  } catch {
    at.drop()
    failed.value = true
    void welcome.load()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="welcome.open" class="welcome" data-testid="plan-welcome-offer">
    <div class="head">
      <span class="kicker">{{ t('welcomeOffer.label') }}</span>
      <h3>{{ t('welcomeOffer.title') }}</h3>
      <p class="until">{{ until }}</p>
      <p class="note">{{ t('welcomeOffer.note', { off: WELCOME_OFF }) }}</p>
    </div>
    <div class="offers" :class="`n${plans.length}`">
      <div
        v-for="p in plans"
        :key="p"
        class="offer"
        :class="{ rec: p === RECOMMENDED_PLAN && plans.length > 1 }"
      >
        <span v-if="p === RECOMMENDED_PLAN && plans.length > 1" class="badge">{{
          t('welcomeOffer.recommended')
        }}</span>
        <b class="name">{{ t(`settings.plan.plans.${p}`) }}</b>
        <span class="price">{{
          t('welcomeOffer.year', { price: money(welcomeYear(p, currency)) })
        }}</span>
        <small>{{
          t('welcomeOffer.perMonth', { price: money(welcomeYear(p, currency) / 12) })
        }}</small>
        <small class="renews">{{
          t('welcomeOffer.renews', { price: money(PLAN_PRICES[p].year[currency]) })
        }}</small>
        <button
          type="button"
          class="shiro-button small primary"
          :disabled="busy"
          :data-testid="`welcome-take-${p}`"
          @click="take(p)"
        >
          {{ t('welcomeOffer.take') }}
        </button>
      </div>
    </div>
    <p v-if="failed" class="failed" role="alert">{{ t('settings.plan.failed') }}</p>
    <button type="button" class="shiro-button small letter" @click="welcome.openPage()">
      {{ t('welcomeOffer.letter') }}
    </button>
  </section>
</template>

<style scoped>
.welcome {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  margin-bottom: 16px;
}
.kicker {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
h3 {
  margin: 2px 0 0;
}
.until {
  margin: 4px 0 0;
  font: var(--type-ui-body);
  font-weight: 600;
}
.note {
  margin: 4px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.offers {
  display: grid;
  gap: 10px;
}
.offers.n3 {
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
}
.offers.n1 {
  max-width: 280px;
}
.offer {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px;
  border-radius: var(--radius-md);
  border: 1px solid var(--line-control);
  background: var(--sheet);
}
.offer.rec {
  border: 2px solid var(--ink);
  padding: 15px;
}
.badge {
  position: absolute;
  top: -10px;
  left: 14px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--ink);
  color: var(--sheet);
  font: var(--type-ui-meta);
}
.name {
  font: var(--type-ui-body);
  font-weight: 600;
}
.price {
  font: var(--type-ui-body);
}
small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
small.renews {
  margin-bottom: 8px;
}
.offer button {
  margin-top: auto;
}
.letter {
  align-self: flex-start;
}
.failed {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-meta);
}
</style>
