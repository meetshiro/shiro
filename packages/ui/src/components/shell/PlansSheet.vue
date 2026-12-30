<script setup lang="ts">
import {
  PLANS,
  PLAN_PRICES,
  formatMoney,
  wordsFor,
  type BillingInterval,
  type PaidPlan,
} from '@shiro/core'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useBuy } from '../../composables/useBuy'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useCheckoutStore } from '../../stores/checkout'
import { useUiStore } from '../../stores/ui'
import AppStorePlans from '../settings/AppStorePlans.vue'
import CreditPond from './CreditPond.vue'

// The plans, over what the writer was doing (pick 2A): Plus, Pro and Max in words of Shiro a
// month, Pro marked, yearly first, a price being what is paid (the year's or the month's). Continue goes to Stripe's page (a writer already on a plan
// confirms the switch there), then the waiting sheet, then whatever waited for credits runs.
// Not now puts the writer back where they were. Opened by the credit card (`ui.plans`).
// In the iPhone and iPad app the plans are Apple's (AppStorePlans); a plan Apple bills is changed
// with Apple only, which is all the sheet says of it elsewhere.
const { t, n, locale } = useI18n()
const ui = useUiStore()
const ai = useAiStore()
const account = useAccountStore()
const backend = useBackend()
const router = useRouter()
const checkout = useCheckoutStore()
const buy = useBuy()
const shop = useAppStoreStore()

const AI_PLANS: PaidPlan[] = ['cloud', 'cloud-pro', 'cloud-max']
const current = computed(() => account.account?.plan ?? 'free')
/** The plans worth showing: those with more of Shiro's AI than the writer has now. */
const offered = computed(() => {
  const now = current.value
  const has = now === 'free' ? 0 : PLANS[now].allowance
  return AI_PLANS.filter((p) => PLANS[p].allowance > has)
})
const pick = ref<PaidPlan>('cloud-pro')
const interval = ref<BillingInterval>('year')
watch(
  () => ui.plans,
  (open) => {
    if (!open) return
    const want = open.pick
    pick.value =
      want && offered.value.includes(want)
        ? want
        : offered.value.includes('cloud-pro')
          ? 'cloud-pro'
          : (offered.value[0] ?? 'cloud')
    // A writer paying monthly keeps paying monthly unless they choose otherwise.
    interval.value = ai.billing?.interval === 'month' ? 'month' : 'year'
  },
  { immediate: true },
)

const money = (minor: number) => formatMoney(minor, buy.currency.value, locale.value)
const short = (p: string) => t(`settings.plan.short.${p}`)
const billed = computed(() =>
  interval.value === 'year'
    ? t('credit.sheet.billedYear', {
        price: money(PLAN_PRICES[pick.value].year[buy.currency.value]),
      })
    : t('credit.sheet.billedMonth'),
)
const switching = computed(() => current.value !== 'free')

/** What this app can offer here: Shiro's own checkout, Apple's, or nothing. */
const way = computed<'web' | 'apple' | 'none'>(() => {
  // Not known yet: the plans' own place says so, and asks.
  if (backend.store) return (shop.sells || shop.unsure) && offered.value.length ? 'apple' : 'none'
  return shop.byApple || !offered.value.length ? 'none' : 'web'
})
const title = computed(() => {
  if (!backend.store && shop.byApple) return t('appStore.billedBy')
  return t(backend.store && way.value === 'none' ? 'credit.store.notTitle' : 'credit.sheet.title')
})
const lead = computed(() => {
  if (!backend.store) return t(shop.byApple ? 'appStore.elsewhere' : 'credit.sheet.lead')
  if (way.value === 'apple') return t('credit.sheet.lead')
  if (shop.blocked) return t(`appStore.blocked.${shop.blocked}`)
  if (backend.appStore) return t(shop.open ? 'appStore.creditsOnly' : 'appStore.notSold')
  return t('settings.plan.store')
})

function close() {
  ui.plans = null
}
// Bought through Apple: the thank you takes over, and what waited runs.
watch(
  () => checkout.paid,
  (p) => p && backend.store && close(),
)
async function go() {
  if (!account.account) {
    close()
    void router.push({ name: 'settings', params: { section: 'plan' } })
    return
  }
  await buy.plan(pick.value, interval.value)
  if (!buy.failed.value) close()
}
function compare() {
  close()
  void router.push({ name: 'settings', params: { section: 'plan' } })
}
</script>

<template>
  <DialogRoot :open="!!ui.plans" @update:open="(o) => !o && close()">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog plans" data-testid="plans-sheet">
        <div class="scene">
          <CreditPond :level="1" mood="dawn" />
        </div>
        <div class="body">
          <DialogTitle class="title">{{ title }}</DialogTitle>
          <DialogDescription class="lead">{{ lead }}</DialogDescription>
          <AppStorePlans v-if="way === 'apple'" :only="offered" :pick="pick" />
          <template v-if="way === 'web'">
            <div class="plan-interval" role="radiogroup" :aria-label="t('settings.plan.billed')">
              <button
                v-for="i in ['year', 'month'] as const"
                :key="i"
                type="button"
                role="radio"
                :aria-checked="interval === i"
                :data-testid="`plans-interval-${i}`"
                @click="interval = i"
              >
                {{ t(`settings.plan.interval.${i}`)
                }}<span v-if="i === 'year'" class="plan-save">{{ t('settings.plan.save') }}</span>
              </button>
            </div>
            <div class="row" role="radiogroup" :aria-label="t('credit.sheet.title')">
              <button
                v-for="p in offered"
                :key="p"
                type="button"
                role="radio"
                class="plan"
                :aria-checked="pick === p"
                :data-testid="`plans-pick-${p}`"
                @click="pick = p"
              >
                <span class="name">
                  {{ short(p) }}
                  <em v-if="p === 'cloud-pro'" class="rec">{{ t('settings.plan.recommended') }}</em>
                </span>
                <span class="price">{{ money(PLAN_PRICES[p][interval][buy.currency.value]) }}</span>
                <span class="per">{{ t(`settings.plan.per.${interval}`) }}</span>
                <span class="words">{{
                  t('credit.sheet.words', { n: n(wordsFor(PLANS[p].allowance)) })
                }}</span>
                <span class="adds">{{ t(`credit.sheet.adds.${p}`) }}</span>
              </button>
            </div>
            <p class="small">
              {{ billed }} {{ switching ? t('credit.sheet.switchNote') : t('settings.plan.tax') }}
            </p>
          </template>
          <p v-if="buy.failed.value" class="err" role="alert">{{ t('settings.plan.failed') }}</p>
          <div class="actions">
            <button
              v-if="!backend.store && !shop.byApple"
              type="button"
              class="compare"
              data-testid="plans-compare"
              @click="compare"
            >
              {{ t('settings.plan.compare') }}
            </button>
            <span class="gap" />
            <button type="button" class="later" data-testid="plans-not-now" @click="close">
              {{ t('credit.notNow') }}
            </button>
            <button
              v-if="!backend.store && shop.byApple"
              type="button"
              class="shiro-button primary"
              data-testid="plans-apple"
              @click="shop.manage()"
            >
              {{ t('appStore.open') }}
            </button>
            <button
              v-if="way === 'web'"
              type="button"
              class="shiro-button primary"
              :disabled="buy.busy.value"
              data-testid="plans-continue"
              @click="go"
            >
              {{
                account.account
                  ? t('credit.sheet.continue', { plan: short(pick) })
                  : t('settings.plan.joinFor', { plan: short(pick) })
              }}
            </button>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style src="../../styles/plan-cards.css"></style>

<style scoped>
.plans {
  width: min(560px, calc(100 * var(--vw) - 32px));
  padding: 0;
  overflow: hidden auto;
}
.scene {
  height: 132px;
}
.body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 22px 20px;
}
.title {
  margin: 0;
  font: 500 24px/1.2 var(--font-serif, 'EB Garamond', Georgia, serif);
  text-wrap: balance;
}
.lead,
.small,
.err {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.small {
  font-size: 12px;
  line-height: 17px;
}
.err {
  color: var(--danger, var(--vermilion));
}
.row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}
.plan {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 12px 14px 14px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: 12px/16px var(--font-ui, inherit);
  text-align: left;
  cursor: pointer;
  transition: box-shadow var(--dur-press) var(--ease);
}
.plan[aria-checked='true'] {
  background: var(--sheet);
  box-shadow:
    inset 0 0 0 1.5px var(--ai),
    0 6px 18px -10px color-mix(in srgb, var(--ai) 60%, transparent);
}
.plan:focus-visible,
.later:focus-visible,
.compare:focus-visible,
.name {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.rec {
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ai) 14%, transparent);
  color: var(--ai);
  font-size: 11px;
  font-style: normal;
  line-height: 16px;
}
.price {
  margin-top: 6px;
  color: var(--ink);
  font: 500 26px/1.1 var(--font-serif, 'EB Garamond', Georgia, serif);
}
.words {
  margin-top: 8px;
  color: var(--ink);
  font-weight: 500;
}
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.gap {
  flex: 1;
}
.compare {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.compare:hover {
  color: var(--ink);
}
/* Not now, borderless, just left of the button that goes on. */
.later {
  height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body-strong);
  cursor: pointer;
}
.later:hover {
  color: var(--ink);
  background: var(--hover);
}
</style>
