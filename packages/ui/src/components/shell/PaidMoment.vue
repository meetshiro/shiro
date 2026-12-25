<script setup lang="ts">
import { PLANS, type PaidPlan } from '@shiro/core'
import { usePreferredReducedMotion } from '@vueuse/core'
import { History, KeyRound, Users, Cloud } from 'lucide-vue-next'
import AiMark from '../base/AiMark.vue'
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from 'vue'
import { DialogContent, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { useI18n } from 'vue-i18n'
import { useCheckoutStore, type Paid } from '../../stores/checkout'
import BrandArt from '../base/BrandArt.vue'
import FestiveGlass from './FestiveGlass.vue'

/**
 * What a payment brought, once it went through (payment experience, questions 3 and 4). A plan:
 * the window fogs, fireworks go off behind it and a sparkler draws the ensō through the fog
 * (FestiveGlass), the vermilion heron seal lands in the clear ring; then the plan's name (Shiro in
 * the wordmark's lettering), a line on what changed, and what the plan opened, one column each
 * (its AI, storage, history, people). Credits count up
 * into the balance; a nook offers Step in; a course its first lesson; a gift its card. Each closes
 * on its one action, Close or Escape. Reduced motion shows the same page without the flight.
 * A modal dialog of its own, drawn at the end of the page: over You or Extras, where a payment
 * usually starts, it is the layer screen readers and the keyboard find, and Escape closes it
 * first, never the dialog under it.
 */
const { t, n } = useI18n()
const checkout = useCheckoutStore()
const motion = usePreferredReducedMotion()

const p = computed<Paid | null>(() => checkout.paid)
const plan = computed<PaidPlan | null>(() => p.value?.plan ?? null)
const planName = computed(() => (plan.value ? t(`settings.plan.plans.${plan.value}`) : ''))

// ---------------------------------------------------------------- what the plan opened

type Perk = 'credits' | 'ownAi' | 'storage' | 'history' | 'people'
const ICON: Record<Perk, Component> = {
  credits: AiMark,
  ownAi: KeyRound,
  storage: Cloud,
  history: History,
  people: Users,
}
const GB = 1e9
/** What the plan opened, one column each: its AI (credits, or the writer's own on Core) first. */
const perks = computed(() => {
  const pl = plan.value
  if (!pl) return []
  const terms = PLANS[pl]
  const list: { key: Perk; n?: string }[] = [
    terms.hostedAi ? { key: 'credits', n: n(terms.allowance) } : { key: 'ownAi' },
    { key: 'storage', n: n(terms.storage / GB) },
    { key: 'history' },
    { key: 'people' },
  ]
  return list.map((x) => ({
    key: x.key,
    icon: ICON[x.key],
    title: t(`pay.perks.${x.key}.title`, { n: x.n }),
    line: t(`pay.perks.${x.key}.line`),
  }))
})

// ---------------------------------------------------------------- credits count up

const shown = ref(0)
let frame = 0
watch(
  () => p.value?.kind === 'credits' && p.value.balance,
  (on) => {
    cancelAnimationFrame(frame)
    const to = p.value?.balance ?? 0
    const from = Math.max(0, to - (p.value?.credits ?? 0))
    if (!on || motion.value === 'reduce') {
      shown.value = to
      return
    }
    shown.value = from
    const start = performance.now() + 700
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / 1400))
      shown.value = Math.round(from + (to - from) * (1 - (1 - k) ** 3))
      if (k < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  },
  { immediate: true },
)
onBeforeUnmount(() => cancelAnimationFrame(frame))

// ---------------------------------------------------------------- the festive glass

const crest = ref<HTMLElement | null>(null)
const glass = ref<InstanceType<typeof FestiveGlass> | null>(null)
const paidEl = ref<InstanceType<typeof DialogContent> | null>(null)
const primary = ref<HTMLButtonElement | null>(null)
/** While the plan's moment plays, a click on the glass jumps to the end instead of closing. */
const playing = ref(false)
let playTimer: ReturnType<typeof setTimeout> | undefined
watch(
  p,
  async (now) => {
    clearTimeout(playTimer)
    playing.value = now?.kind === 'plan' && motion.value !== 'reduce'
    if (!now) return
    await nextTick()
    primary.value?.focus({ preventScroll: true })
    if (playing.value) playTimer = setTimeout(() => (playing.value = false), 3600)
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(playTimer))
function onGlass() {
  if (!playing.value) return checkout.close()
  playing.value = false
  glass.value?.skip()
  for (const a of (paidEl.value?.$el as HTMLElement | undefined)?.getAnimations({
    subtree: true,
  }) ?? [])
    a.finish()
}

/** The plan's name with "Shiro" set in the wordmark's lettering. */
const titleParts = computed(() =>
  t('pay.plan.title', { plan: planName.value })
    .split(/(Shiro)/)
    .filter(Boolean)
    .map((text) => ({ text, mark: text === 'Shiro' })),
)

async function act() {
  const a = p.value?.action
  checkout.close()
  await a?.run()
}
</script>

<template>
  <DialogRoot :open="!!p" @update:open="(open) => open || checkout.close()">
    <DialogPortal>
      <Transition name="paid">
        <DialogContent
          v-if="p"
          ref="paidEl"
          force-mount
          class="paid"
          :class="[p.kind, { playing }]"
          :aria-describedby="undefined"
          data-testid="paid-moment"
          @open-auto-focus.prevent
        >
          <FestiveGlass v-if="p.kind === 'plan'" ref="glass" :anchor="() => crest" />
          <div class="veil" aria-hidden="true" @click="onGlass" />
          <div class="stage">
            <div ref="crest" class="crest" aria-hidden="true">
              <span class="ink" />
              <span v-if="p.kind === 'gift'" class="envelope">
                <svg viewBox="0 0 120 84">
                  <rect x="2" y="2" width="116" height="80" rx="6" class="paper" />
                  <path d="M2 8l58 42L118 8" class="flap" />
                </svg>
              </span>
              <BrandArt name="seal" class="seal" />
            </div>

            <span class="kicker soak">{{ t('pay.thanks') }}</span>

            <!-- A plan: its name, a line, and what it opened. -->
            <template v-if="p.kind === 'plan'">
              <DialogTitle as="h2" class="title soak">
                <template v-for="(part, i) in titleParts" :key="i">
                  <span v-if="part.mark" class="wordmark">{{ part.text }}</span>
                  <template v-else>{{ part.text }}</template>
                </template>
              </DialogTitle>
              <p class="line intro soak">{{ t('pay.plan.intro') }}</p>
              <ul class="perks soak">
                <li
                  v-for="x in perks"
                  :key="x.key"
                  class="perk"
                  :data-testid="`paid-perk-${x.key}`"
                >
                  <component :is="x.icon" class="perk-icon" :size="20" :stroke-width="1.8" />
                  <b>{{ x.title }}</b>
                  <small>{{ x.line }}</small>
                </li>
              </ul>
              <div class="acts soak">
                <button
                  ref="primary"
                  type="button"
                  class="shiro-button primary"
                  data-testid="paid-close"
                  @click="checkout.close()"
                >
                  {{ t('pay.plan.back') }}
                </button>
              </div>
            </template>

            <!-- Credits, an item, a course or a gift: one line and one thing to do. -->
            <template v-else>
              <DialogTitle as="h2" class="title soak">
                {{
                  p.kind === 'credits'
                    ? t('pay.credits.title')
                    : p.kind === 'gift'
                      ? t('pay.gift.title')
                      : t('pay.item.title', { name: p.name })
                }}
              </DialogTitle>
              <p v-if="p.kind === 'credits'" class="count soak" data-testid="paid-credits">
                <b class="num">{{ n(shown) }}</b>
                <small>{{ t('pay.credits.unit') }}</small>
              </p>
              <p class="line soak">
                {{
                  p.kind === 'credits'
                    ? t('pay.credits.line', { n: n(p.credits ?? 0) })
                    : p.kind === 'gift'
                      ? t('pay.gift.line')
                      : p.kind === 'course'
                        ? t('pay.course.line')
                        : p.kind === 'deck'
                          ? t('pay.deck.line')
                          : p.nook
                            ? t('pay.item.nookLine')
                            : t('pay.item.line')
                }}
              </p>
              <div class="acts soak">
                <button
                  v-if="p.action"
                  ref="primary"
                  type="button"
                  class="shiro-button primary"
                  data-testid="paid-act"
                  @click="act"
                >
                  {{ p.action.label }}
                </button>
                <button
                  :ref="p.action ? undefined : 'primary'"
                  type="button"
                  class="shiro-button"
                  :class="{ primary: !p.action }"
                  data-testid="paid-close"
                  @click="checkout.close()"
                >
                  {{ t('pay.close') }}
                </button>
              </div>
            </template>
          </div>
        </DialogContent>
      </Transition>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.paid {
  position: fixed;
  inset: 0;
  z-index: 96;
  /* A short window scrolls the page. */
  overflow-y: auto;
  display: grid;
  place-items: center;
  --stamp: 1500ms;
  --after: 900ms;
}
.paid:not(.plan) {
  --after: 650ms;
}
/* The window behind goes out of focus under the desk's colour, as the first run does. */
.veil {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    ellipse 70% 70% at 50% 44%,
    color-mix(in srgb, var(--desk) 90%, transparent),
    color-mix(in srgb, var(--desk) 55%, transparent)
  );
  -webkit-backdrop-filter: var(--stage-blur, blur(14px));
  backdrop-filter: var(--stage-blur, blur(14px));
}
.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: min(760px, calc(100 * var(--vw) - 32px));
  max-height: 100%;
  padding: 24px 0;
  text-align: center;
  color: var(--ink);
}

/* The seal: pressed into the page, a little ink spreading under it. */
.crest {
  position: relative;
  width: 104px;
  height: 104px;
  margin-bottom: 14px;
  color: var(--vermilion);
}
.paid:not(.plan) .crest {
  width: 76px;
  height: 76px;
}
.seal {
  position: relative;
  width: 100%;
  height: 100%;
  animation: paid-stamp var(--stamp) var(--ease-out) backwards;
}
@keyframes paid-stamp {
  0% {
    opacity: 0;
    scale: 2.4;
    rotate: -8deg;
    filter: blur(6px);
  }
  28% {
    opacity: 1;
    scale: 0.92;
    rotate: 0deg;
    filter: blur(0);
  }
  36% {
    scale: 1.05;
  }
  46%,
  100% {
    scale: 1;
  }
}
.ink {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    color-mix(in srgb, var(--vermilion) 22%, transparent) 40%,
    transparent 70%
  );
  opacity: 0;
  animation: paid-ink 1600ms var(--ease-out) 420ms forwards;
}
@keyframes paid-ink {
  0% {
    opacity: 0.9;
    scale: 0.8;
  }
  100% {
    opacity: 0;
    scale: 2.6;
  }
}
/* A plan: the seal lands in the ensō once the sparkler is done, and the words follow it. */
.plan {
  --after: 3300ms;
}
.plan .veil {
  background: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
.plan .seal {
  animation: paid-land 700ms var(--ease-out) 3000ms backwards;
}
.plan .ink {
  animation-delay: 3100ms;
}
@keyframes paid-land {
  0% {
    opacity: 0;
    scale: 0.86;
    filter: blur(5px);
  }
  60% {
    opacity: 1;
    scale: 1.05;
    filter: blur(0);
  }
}
/* "Shiro" in a title is set like the wordmark: lower-case sans, tight. */
.wordmark {
  font: 600 0.9em/1 var(--font-sans);
  letter-spacing: -0.035em;
  text-transform: lowercase;
}
.envelope {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 150px;
  translate: -50% -46%;
  animation: paid-envelope 700ms var(--ease-out) backwards;
}
.envelope svg {
  display: block;
  width: 100%;
  overflow: visible;
}
.envelope .paper {
  fill: var(--lift);
  stroke: var(--edge);
}
.envelope .flap {
  fill: none;
  stroke: var(--edge);
  stroke-width: 1.4;
}
@keyframes paid-envelope {
  from {
    opacity: 0;
    translate: -50% -20%;
  }
}

.kicker {
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--vermilion);
}
.title {
  margin: 0;
  font: 500 34px/40px var(--font-serif);
  text-wrap: balance;
}
.paid:not(.plan) .title {
  font-size: 28px;
  line-height: 34px;
}
.line {
  max-width: 420px;
  margin: 0;
  font: var(--type-ui-body);
  line-height: 21px;
  color: var(--ink-muted);
}
.count {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 4px 0;
}
.count .num {
  font: 500 44px/1 var(--font-serif);
  font-variant-numeric: tabular-nums;
}
.count small {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}

.intro {
  max-width: 460px;
  margin-bottom: 6px;
  text-wrap: balance;
}
/* What the plan opened: two rows of two, each title on one line. Lines run between the columns,
   never across. */
.perks {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  row-gap: 22px;
  width: min(620px, 100%);
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}
.perk {
  position: relative;
  display: grid;
  justify-items: center;
  align-content: start;
  gap: 6px;
  padding: 6px 24px;
}
.perk:nth-child(even)::before {
  content: '';
  position: absolute;
  inset: 8px auto 8px 0;
  width: 1px;
  background: var(--edge);
}
.perk-icon {
  margin-bottom: 4px;
  color: var(--vermilion);
}
.perk b {
  font: 500 19px/24px var(--font-serif);
  white-space: nowrap;
}
.perk small {
  font: var(--type-ui-caption);
  line-height: 18px;
  color: var(--ink-muted);
  text-wrap: pretty;
}
.acts {
  display: flex;
  gap: 8px;
  justify-content: center;
  margin-top: 12px;
}

/* What follows the seal soaks in under it, one line after the other. */
.soak {
  animation: paid-soak var(--dur-moment) var(--ease-out) backwards;
  animation-delay: var(--after);
}
.soak + .soak {
  animation-delay: calc(var(--after) + 90ms);
}
.soak + .soak + .soak {
  animation-delay: calc(var(--after) + 180ms);
}
.soak + .soak + .soak + .soak {
  animation-delay: calc(var(--after) + 270ms);
}
.soak + .soak + .soak + .soak + .soak {
  animation-delay: calc(var(--after) + 360ms);
}
@keyframes paid-soak {
  from {
    opacity: 0;
    translate: 0 8px;
    filter: blur(4px);
  }
}

.paid-enter-active .veil {
  transition: opacity var(--dur-moment) var(--ease);
}
.paid-leave-active {
  transition: opacity var(--dur-slide) var(--ease);
}
.paid-enter-from .veil,
.paid-leave-to {
  opacity: 0;
}

/* A phone: one column, so each title still fits on its line. */
@media (max-width: 560px) {
  .perks {
    grid-template-columns: 1fr;
    row-gap: 16px;
  }
  .perk:nth-child(even)::before {
    display: none;
  }
  .title {
    font-size: 28px;
    line-height: 34px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .seal,
  .plan .seal,
  .ink,
  .envelope,
  .soak {
    animation: none;
  }
  .ink {
    opacity: 0;
  }
}
</style>
