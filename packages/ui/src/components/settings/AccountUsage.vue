<script setup lang="ts">
import {
  CREDIT_PACKS,
  FREE_ALLOWANCE,
  creditBounds,
  creditsFor,
  currencyFor,
  formatMoney,
  hasHostedAi,
  type CreditPack,
  type Currency,
} from '@shiro/core'
import { ArrowRight, Ban, Clock, MailCheck, PauseCircle } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useCheckoutStore, type Paid } from '../../stores/checkout'
import { useCreditStop } from '../../composables/useCreditStop'
import { noteTopUp, useCreditsArrival } from '../../composables/useCreditsArrival'
import SignInPanel from './SignInPanel.vue'

// Settings › Usage: what the writer checks often, apart from the plan and its billing (Plan and
// billing, AccountPlan). Tiles: this month's AI credits as a ring of what is left, with the pace so
// far and when it runs the month out; the extra credits, with Buy more; the cloud storage. Under
// them, where this month's credits went by task (every request is on Requests), then the credit
// packs. Shiro Cloud Core has no hosted AI of its own, so it shows no extra credits and no packs.
// An account on the free allowance sees it the way a plan sees its credits, named as free credits,
// with a sentence on what they cover; with none, the tile says why and the one step that helps.
// Hosted AI reads as AI credits, never as money. Signed out there is nothing to count yet.
const { t, te, n, d, locale } = useI18n()
const backend = useBackend()
const account = useAccountStore()
const ai = useAiStore()
/** Whether this app may name a bigger plan: a store's app that sells none never does. */
const { offers } = useCreditStop()
const route = useRoute()
const router = useRouter()

const paid = computed(() => !!account.account && account.account.plan !== 'free')
const hosted = computed(() => hasHostedAi(account.account?.plan))
// The free allowance, until billing says the account has none.
const freeAi = computed(
  () => !hosted.value && ai.freeAi && (!ai.billing || ai.billing.allowance > 0),
)
const signedFree = computed(() => !!account.account && !paid.value)
/** Why the free account has no free credits, when the server says (older ones do not). */
const why = computed(() => (signedFree.value && !freeAi.value ? account.account?.freeAiWhy : null))
const WHY_ICON = { unconfirmed: MailCheck, held: PauseCircle, off: Ban } as const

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

function open(section: string, query: Record<string, string> = {}) {
  void router.push({
    name: route.name ?? 'settings',
    params: { ...route.params, section },
    query,
  })
}

const b = computed(() => ai.billing)
const aiShare = computed(() =>
  b.value && b.value.allowance ? Math.min(1, b.value.used / b.value.allowance) : 0,
)
const renews = computed(() =>
  b.value?.renewsAt ? d(new Date(b.value.renewsAt), { month: 'long', day: 'numeric' }) : '',
)
// What the free credits cover, and what the first plan with hosted AI adds.
const freeCovers = computed(() =>
  offers.value
    ? t('settings.plan.freeCovers', { cloud: t('settings.plan.plans.cloud') })
    : t('settings.plan.freeCoversOnly'),
)
/** What Shiro does past the month's credits, with the ways on this app has. */
const past = computed(() =>
  !backend.store
    ? t('settings.plan.aiNear')
    : t(offers.value ? 'settings.plan.aiNearPlan' : 'settings.plan.aiNearStore'),
)
const RING = 2 * Math.PI * 62
/** The credits ring is a brushed ensō: its stroke runs through this noise. */
const brushId = `${useId()}-brush`
const aiLeft = computed(() => (b.value ? Math.max(0, b.value.allowance - b.value.used) : 0))
const DAY = 86_400_000
const longDay = (ms: number) => d(new Date(ms), { month: 'long', day: 'numeric' })
/**
 * At the pace of the period so far: when this month's credits run out, and how far the extra
 * credits carry past that. Quiet on the period's first day, when one evening says nothing.
 */
const pace = computed(() => {
  const v = b.value
  if (!v || !v.allowance) return ''
  if (aiLeft.value === 0)
    return `${t('settings.plan.usedUp')} ${ai.extraCredits ? '' : past.value}`.trim()
  if (!v.periodStart || !v.renewsAt || !v.used) return ''
  const now = Date.now()
  const days = (now - new Date(v.periodStart).getTime()) / DAY
  if (days < 1) return ''
  const rate = v.used / days
  const renewAt = new Date(v.renewsAt).getTime()
  const out = now + (aiLeft.value / rate) * DAY
  if (out >= renewAt) return t('settings.plan.paceLasts')
  const first = t('settings.plan.paceOut', { date: longDay(out) })
  if (!ai.extraCredits) return `${first} ${past.value}`
  const extraTo = out + (ai.extraCredits / rate) * DAY
  return `${first} ${
    extraTo >= renewAt
      ? t('settings.plan.paceExtraAll')
      : t('settings.plan.paceExtra', { date: longDay(extraTo) })
  }`
})
/** Where this period's credits went, by task, each bar against the largest. */
const spent = computed(() => {
  const rows = b.value?.spent ?? []
  const top = Math.max(1, ...rows.map((r) => r.credits))
  return rows.slice(0, 6).map((r) => ({
    task: r.task,
    credits: r.credits,
    label: te(`settings.aiHistory.task.${r.task}`)
      ? t(`settings.aiHistory.task.${r.task}`)
      : t('settings.aiHistory.task.other'),
    width: `${((r.credits / top) * 100).toFixed(1)}%`,
  }))
})

// Buying credits: Stripe's page and the waiting sheet, which knows when the payment is in and
// gives way to the thank you (payment experience, questions 1 and 3). The packs are priced in the
// account's currency once it paid, else the system region's.
const busy = ref(false)
const failed = ref(false)
const currency = computed<Currency>(
  () =>
    ai.billing?.currency ??
    currencyFor(typeof navigator === 'undefined' ? locale.value : navigator.language),
)
const money = (minor: number) => formatMoney(minor, currency.value, locale.value)
const PACKS: CreditPack[] = ['small', 'medium', 'large', 'studio']
// Any amount between the smallest and the largest pack, in whole units.
const other = ref<number | null>(null)
const bounds = computed(() => creditBounds(currency.value))
const otherCredits = computed(() =>
  other.value ? creditsFor(Math.round(other.value) * 100, currency.value) : null,
)
const pay = useCheckoutStore()
const api = () => backend.cloud?.api
async function start(name: string, get: () => Promise<{ url: string; id?: string }> | undefined) {
  const at = pay.reserve()
  busy.value = true
  failed.value = false
  try {
    const r = await get()
    if (r) pay.start({ kind: 'credits', name, url: r.url, session: r.id, check: creditsIn() }, at)
    else at.drop()
  } catch {
    at.drop()
    failed.value = true
  } finally {
    busy.value = false
  }
}
/** Credits are in once the balance grows. */
function creditsIn(): () => Promise<Paid | null> {
  const before = ai.billing?.credits ?? 0
  return async () => {
    await ai.loadBilling()
    const now = ai.billing?.credits ?? 0
    return now > before ? { kind: 'credits', credits: now - before, balance: now } : null
  }
}
// Extra credits landing (after a top-up): the tile counts up from the balance before the click.
// Stripe's page sends a web writer back here with `?paid=credits`, often before its webhook.
const arrival = useCreditsArrival({
  who: () => account.account?.email,
  balance: () => (ai.billing ? ai.extraCredits : undefined),
  reload: () => ai.loadBilling(),
  expecting: route.query.paid === 'credits',
  held: () => !!pay.waiting || !!pay.paid,
})
onMounted(() => {
  if (route.query.paid === undefined) return
  const query = { ...route.query }
  delete query.paid
  void router.replace({ query })
})
/** A pack, or any amount: notes the balance first, so the tile counts up from it. */
function buyCredits(credits: number, get: () => Promise<{ url: string; id?: string }> | undefined) {
  noteTopUp(account.account?.email, ai.billing?.credits ?? 0)
  return start(t('pay.what.credits', { n: n(credits) }), get)
}
const buy = (pack: CreditPack) =>
  buyCredits(CREDIT_PACKS[pack].credits, () => api()?.buyCredits(pack, currency.value))
const buyOther = () =>
  otherCredits.value &&
  buyCredits(otherCredits.value, () =>
    api()?.buyCredits({ amount: Math.round(other.value!) * 100 }, currency.value),
  )
// The packs: "Buy more" brings them into view; a bigger pack says how many more credits a unit of
// money buys than in the smallest one. A link with `?buy=credits` opens on them.
const packsEl = ref<HTMLElement | null>(null)
const anyAmount = ref(false)
function toPacks() {
  packsEl.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}
watch(
  () => [route.query.buy, packsEl.value] as const,
  ([want, el]) => {
    if (want === 'credits' && el) el.scrollIntoView({ block: 'nearest' })
  },
  { immediate: true },
)
function bonus(p: CreditPack) {
  const rate = (k: CreditPack) => CREDIT_PACKS[k].credits / CREDIT_PACKS[k].price[currency.value]
  const pct = Math.round((rate(p) / rate('small') - 1) * 100)
  return pct >= 1 ? n(pct) : ''
}

const used = computed(() => account.account?.storage.used ?? 0)
const limit = computed(() => account.account?.storage.limit ?? 1)
const share = computed(() => Math.min(1, used.value / limit.value))
function size(bytes: number) {
  const gb = bytes / 1e9
  return gb >= 1
    ? t('settings.plan.gb', { n: n(gb, { maximumFractionDigits: 1 }) })
    : t('settings.plan.mb', { n: n(bytes / 1e6, { maximumFractionDigits: 0 }) })
}
/** The AI column: credits, why there are none, or nothing on a plan without hosted AI. */
const aiTile = computed(() => hosted.value || freeAi.value || !!why.value)
/** The extra credits tile: on a plan with hosted AI, or while a balance is left; not where it is not spent. */
const extraTile = computed(() => ai.spendsExtra && (hosted.value || ai.extraCredits > 0))
</script>

<template>
  <div class="usage">
    <template v-if="account.account">
      <div
        class="bento"
        :class="{ 'no-ai': !aiTile, 'no-extra': aiTile && !extraTile }"
        data-testid="usage-card"
      >
        <section v-if="hosted || freeAi" class="tile ai-tile">
          <span class="kicker">{{
            t(`accountMenu.credits.${freeAi ? 'freeTitle' : 'title'}`)
          }}</span>
          <div
            class="ai-ring"
            :class="{ near: aiShare >= 0.8 }"
            role="meter"
            :aria-valuenow="Math.round(aiShare * 100)"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="t('settings.plan.ai')"
          >
            <svg viewBox="0 0 150 150" aria-hidden="true">
              <defs>
                <filter :id="brushId" x="-10%" y="-10%" width="120%" height="120%">
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.9"
                    numOctaves="2"
                    seed="7"
                    result="noise"
                  />
                  <feDisplacementMap in="SourceGraphic" in2="noise" scale="4" />
                </filter>
              </defs>
              <circle cx="75" cy="75" r="62" class="track" />
              <circle
                v-if="b && aiShare < 1"
                cx="75"
                cy="75"
                r="62"
                class="fill"
                :stroke-dasharray="`${(1 - aiShare) * RING} ${RING}`"
                :filter="`url(#${brushId})`"
                transform="rotate(-80 75 75)"
              />
            </svg>
            <span class="ring-text">
              <b class="ring-n">{{ b ? n(aiLeft) : '–' }}</b>
              <small>{{ t('settings.plan.creditsLeft') }}</small>
            </span>
          </div>
          <small v-if="b" class="centre" data-testid="ai-allowance">{{
            renews
              ? t('settings.plan.usedRenews', { used: n(b.used), date: renews })
              : t('settings.plan.usedOnly', { used: n(b.used) })
          }}</small>
          <!-- The pace speaks of credits, a bigger plan and a key, which the free allowance has
               not: it says what the free credits cover instead. -->
          <small v-if="freeAi" class="centre" data-testid="free-ai-covers">{{ freeCovers }}</small>
          <p v-else-if="pace" class="pace" :class="{ near: aiShare >= 0.8 }">
            <Clock :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span>{{ pace }}</span>
          </p>
        </section>
        <!-- No free credits on this account: why, and the one step that helps. -->
        <section v-else-if="why" class="tile ai-tile why-tile" data-testid="free-ai-why">
          <span class="kicker">{{ t('accountMenu.credits.freeTitle') }}</span>
          <component :is="WHY_ICON[why]" class="why-icon" :size="28" :stroke-width="1.5" />
          <p class="why-text">{{ t(`settings.plan.why.${why}`, { n: n(FREE_ALLOWANCE) }) }}</p>
          <div class="tile-actions">
            <button
              v-if="why === 'unconfirmed'"
              type="button"
              class="shiro-button small"
              data-testid="free-ai-confirm"
              @click="account.confirmOpen = true"
            >
              {{ t('settings.plan.whyConfirm') }}
            </button>
            <button
              v-else
              type="button"
              class="shiro-button small"
              data-testid="free-ai-key"
              @click="open('keys')"
            >
              {{ t('settings.plan.whyKey') }}
            </button>
          </div>
        </section>

        <section
          v-if="extraTile"
          :key="`credits-${arrival.wave.value}`"
          class="tile credits-tile"
          :class="{ arrived: arrival.wave.value > 0 }"
          data-testid="credits-tile"
        >
          <span class="kicker">{{ t('settings.plan.credits') }}</span>
          <b class="tile-big num" data-testid="credits">{{
            b ? n(arrival.shown.value ?? b.credits) : '–'
          }}</b>
          <small
            v-if="arrival.added.value"
            class="arrived-line"
            role="status"
            data-testid="credits-added"
            >{{ t('settings.plan.creditsAdded', { n: n(arrival.added.value) }) }}</small
          >
          <small
            v-else-if="arrival.wait.value !== 'none'"
            class="arriving-line"
            role="status"
            data-testid="credits-arriving"
            ><i v-if="arrival.wait.value !== 'late'" class="arriving-dot" aria-hidden="true" />{{
              t(`settings.plan.creditsArriving.${arrival.wait.value}`)
            }}</small
          >
          <div v-if="b && hosted && !backend.store" class="tile-actions">
            <button
              type="button"
              class="shiro-button small primary"
              data-testid="credits-buy-more"
              @click="toPacks"
            >
              {{ t('settings.plan.buyMore') }}
            </button>
          </div>
        </section>

        <section class="tile storage-tile">
          <span class="kicker">{{ t('settings.plan.storage') }}</span>
          <div class="storage-line">
            <b class="tile-big num">{{ size(used) }}</b>
            <small>{{ t('settings.plan.storageOf', { limit: size(limit) }) }}</small>
          </div>
          <div
            class="meter"
            role="meter"
            :aria-valuenow="Math.round(share * 100)"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="t('settings.plan.storage')"
          >
            <span :style="{ width: `${Math.max(share * 100, share ? 1 : 0)}%` }" />
          </div>
        </section>
      </div>

      <!-- A plan without hosted AI (Core): Shiro's AI is a plan away. -->
      <p v-if="!aiTile" class="fine" data-testid="no-hosted-ai">
        {{
          t('settings.plan.cardNoAi', { plan: t(`settings.plan.plans.${account.account.plan}`) })
        }}
        <button
          v-if="offers"
          type="button"
          class="link"
          data-testid="usage-see-plans"
          @click="open('plan', { switch: 'cloud' })"
        >
          {{ t('settings.usage.seePlans') }}
        </button>
      </p>

      <section v-if="aiTile && spent.length" class="went" data-testid="plan-went">
        <span class="kicker">{{ t('settings.plan.went') }}</span>
        <div v-for="s in spent" :key="s.task" class="went-row">
          <span class="went-name">{{ s.label }}</span>
          <span class="went-bar" aria-hidden="true"><i :style="{ width: s.width }" /></span>
          <span class="went-n">{{ n(s.credits) }}</span>
        </div>
      </section>
      <button
        v-if="hosted || freeAi"
        type="button"
        class="to"
        data-testid="usage-requests"
        @click="open('history')"
      >
        {{ t('settings.usage.requests') }}
        <ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>

      <section
        v-if="paid && hosted && b && !backend.store"
        ref="packsEl"
        class="packs"
        data-testid="packs"
      >
        <span class="kicker">{{ t('settings.plan.credits') }}</span>
        <div class="pack-row">
          <button
            v-for="p in PACKS"
            :key="p"
            type="button"
            class="pack"
            :aria-label="
              t('settings.plan.buy', {
                credits: n(CREDIT_PACKS[p].credits),
                price: money(CREDIT_PACKS[p].price[currency]),
              })
            "
            :disabled="busy"
            :data-testid="`pack-${p}`"
            @click="buy(p)"
          >
            <b class="pack-n num">{{ n(CREDIT_PACKS[p].credits) }}</b>
            <small>{{ t('settings.plan.packCredits') }}</small>
            <span class="pack-price">{{ money(CREDIT_PACKS[p].price[currency]) }}</span>
            <span v-if="bonus(p)" class="pack-bonus">{{
              t('settings.plan.packBonus', { pct: bonus(p) })
            }}</span>
          </button>
        </div>
        <button
          v-if="!anyAmount"
          type="button"
          class="link"
          data-testid="pack-any"
          @click="anyAmount = true"
        >
          {{ t('settings.plan.anyAmount') }}
        </button>
        <form v-else class="pack-other" @submit.prevent="buyOther">
          <label for="usage-other-amount">{{ t('settings.plan.otherAmount') }}</label>
          <input
            id="usage-other-amount"
            v-model.number="other"
            class="shiro-input"
            type="number"
            inputmode="numeric"
            step="1"
            :min="bounds.min / 100"
            :max="bounds.max / 100"
            :placeholder="String(bounds.min / 100)"
            data-testid="pack-other"
          />
          <span class="fine">{{
            otherCredits
              ? t('settings.plan.otherCredits', { credits: n(otherCredits) })
              : t('settings.plan.otherRange', {
                  min: money(bounds.min),
                  max: money(bounds.max),
                })
          }}</span>
          <button type="submit" class="shiro-button small" :disabled="busy || !otherCredits">
            {{ t('settings.plan.buyOther') }}
          </button>
        </form>
        <small class="fine">{{ t('settings.plan.tax') }}</small>
      </section>

      <p v-if="failed" class="error" role="alert">{{ t('settings.plan.failed') }}</p>

      <p class="fine foot">
        {{ t(backend.store ? 'settings.usage.planLineStore' : 'settings.usage.planLine') }}
        <button type="button" class="link" data-testid="usage-to-plan" @click="open('plan')">
          {{ t('settings.sections.plan') }}
        </button>
      </p>
    </template>

    <!-- Signed out: nothing to count yet. -->
    <div v-else class="door" data-testid="usage-signed-out">
      <p class="lede">{{ t('settings.usage.signedOut') }}</p>
      <SignInPanel />
    </div>
  </div>
</template>

<style scoped>
.usage {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  max-width: 760px;
  container-type: inline-size;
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
.lede {
  max-width: 64ch;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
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
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-decoration: underline;
  cursor: pointer;
}
.fine {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.error {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.door {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  max-width: 420px;
}

/* The tiles: the AI tile runs down the first column, the extra credits and the storage beside it. */
.bento {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 10px;
}
.bento.no-ai {
  grid-template-columns: 1fr;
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
.ai-tile {
  grid-row: span 2;
}
/* No extra credits: the storage stands beside the ring on its own. */
.bento.no-extra .ai-tile {
  grid-row: auto;
}
.tile-big {
  font: 400 30px/1.1 var(--font-serif);
  color: var(--ink);
}
.tile .shiro-button:not(.primary) {
  background: var(--sheet-sunken);
}
/* Credits just landed: a soft vermilion wash rises through the tile and settles, once. */
.credits-tile.arrived {
  position: relative;
  isolation: isolate;
  animation: credits-ring 2600ms var(--ease, ease-out) both;
}
.credits-tile.arrived::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: radial-gradient(
    120% 90% at 22% 30%,
    color-mix(in srgb, var(--vermilion) 16%, transparent),
    transparent 70%
  );
  opacity: 0;
  pointer-events: none;
  animation: credits-wash 3200ms ease-out both;
}
@keyframes credits-wash {
  0% {
    opacity: 0;
    transform: scale(0.96);
  }
  25% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: none;
  }
}
@keyframes credits-ring {
  0%,
  100% {
    box-shadow: inset 0 0 0 1px var(--edge);
  }
  30% {
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--vermilion) 45%, var(--edge)),
      0 0 0 4px color-mix(in srgb, var(--vermilion) 8%, transparent);
  }
}
.credits-tile .num {
  font-variant-numeric: tabular-nums;
}
.arrived-line {
  color: var(--vermilion-text);
  animation: credits-line 700ms 600ms ease-out both;
}
@keyframes credits-line {
  from {
    opacity: 0;
    transform: translateY(3px);
  }
}
.arriving-line {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--ink-muted);
}
.arriving-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--vermilion);
  animation: credits-breathe 1800ms ease-in-out infinite;
}
@keyframes credits-breathe {
  0%,
  100% {
    opacity: 0.25;
    transform: scale(0.8);
  }
  50% {
    opacity: 0.9;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .credits-tile.arrived,
  .credits-tile.arrived::before,
  .arrived-line,
  .arriving-dot {
    animation: none;
  }
}
.tile-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: auto;
  padding-top: 6px;
}
.why-tile {
  gap: var(--space-2);
}
.why-icon {
  margin: var(--space-3) 0 var(--space-1);
  color: var(--ink-faint);
}
.why-text {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.ai-ring {
  position: relative;
  display: grid;
  place-items: center;
  width: 168px;
  height: 168px;
  margin: 8px auto 4px;
}
.ai-ring svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.ai-ring circle {
  fill: none;
}
.ai-ring .track {
  stroke: var(--line);
  stroke-width: 3;
}
/* A brushed ensō in ink: what is left of the month's credits. */
.ai-ring .fill {
  stroke: var(--ink);
  stroke-width: 9;
  stroke-linecap: round;
  opacity: 0.9;
}
.ai-ring.near .fill {
  stroke: var(--warning);
}
.ring-text {
  display: grid;
  justify-items: center;
  text-align: center;
}
.ring-n {
  font: 400 38px/1 var(--font-serif);
  font-variant-numeric: tabular-nums;
}
.ai-ring.near .ring-n {
  color: var(--warning);
}
.centre {
  text-align: center;
}
.pace {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 6px 0 0;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--ai-soft);
  font: var(--type-ui-meta);
  color: var(--ink);
}
.pace svg {
  flex: none;
  margin-top: 1px;
  color: var(--ai);
}
.pace.near {
  background: color-mix(in srgb, var(--warning) 14%, transparent);
}
.pace.near svg {
  color: var(--warning);
}
.storage-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
/* Cloud storage as a water level. */
.meter {
  position: relative;
  height: 14px;
  margin-top: 6px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  box-shadow: inset 0 0 0 1px var(--edge);
}
.meter span {
  display: block;
  height: 100%;
  min-width: 8px;
  border-radius: var(--radius-pill);
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--ink) 45%, transparent),
    color-mix(in srgb, var(--ink) 70%, transparent)
  );
}
.went {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.went-row {
  display: grid;
  grid-template-columns: minmax(0, 170px) 1fr 72px;
  gap: 12px;
  align-items: center;
  font: var(--type-ui-body);
}
.went-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.went-bar {
  height: 6px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.went-bar i {
  display: block;
  height: 100%;
  border-radius: var(--radius-pill);
  background: var(--ai);
}
.went-n {
  text-align: end;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
/* Every request, under where the credits went. */
.to {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 6px;
  margin-top: calc(var(--space-3) * -1);
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.to:hover {
  color: var(--ink);
}
.packs {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.pack-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.pack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  padding: 14px 14px 12px;
  border: 0;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  color: var(--ink);
  text-align: start;
  cursor: pointer;
}
.pack:hover:not(:disabled) {
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.pack:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.pack-n {
  font: 400 28px/1.1 var(--font-serif);
  font-variant-numeric: tabular-nums;
}
.pack-price {
  margin-top: 6px;
  font: var(--type-ui-body-strong);
}
.pack-bonus {
  margin-top: 4px;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: var(--ai-soft);
  color: var(--ai);
  font: var(--type-ui-meta);
  font-weight: 600;
}
.pack-other {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.pack-other label {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.pack-other input {
  width: 96px;
}
.packs > .link {
  align-self: flex-start;
}
.foot {
  padding-top: var(--space-3);
  border-top: 1px solid var(--line);
}
@container (max-width: 560px) {
  .bento {
    grid-template-columns: 1fr;
  }
  .ai-tile {
    grid-row: auto;
  }
  .pack-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
