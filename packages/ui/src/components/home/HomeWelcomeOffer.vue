<script setup lang="ts">
import { currencyFor, formatMoney, type Currency } from '@shiro/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { useWelcomeStore } from '../../stores/welcome'

// Home's right column, under the checklist: the welcome offer while it is open (core welcome.ts),
// as its own card. A sealed letter, in a plum dusk of its own so it never reads as the checklist's
// Practice Deck; under the title the time left ticks down, days to seconds, and the card's foot
// says when it closes and opens the letter. The long page opens in the browser. Nothing at all
// when the offer is not open. No deck comes with the year for now (2026-12-06), so none is drawn.
const { t, locale } = useI18n()
const welcome = useWelcomeStore()
const ai = useAiStore()

const currency = computed<Currency>(() => ai.billing?.currency ?? currencyFor(locale.value))
const aiOn = computed(() => !welcome.offer?.plans.includes('cloud-core'))
const line = computed(() =>
  t(aiOn.value ? 'welcomeOffer.lineAiOn' : 'welcomeOffer.lineAiOff', {
    price: formatMoney(welcome.fromPrice(currency.value), currency.value, locale.value),
  }),
)
const until = computed(() => {
  const c = welcome.close(locale.value)
  if (!c) return ''
  return c.tonight
    ? t('welcomeOffer.tonight', { time: c.time })
    : t('welcomeOffer.until', { day: c.day, time: c.time })
})

/** The clock: its own second's tick, only while the offer is open on screen. */
const now = ref(Date.now())
let tick = 0
watch(
  () => welcome.open,
  (open) => {
    window.clearInterval(tick)
    if (open) tick = window.setInterval(() => (now.value = Date.now()), 1000)
  },
  { immediate: true },
)
onBeforeUnmount(() => window.clearInterval(tick))

const clock = computed(() => {
  const end = welcome.offer ? new Date(welcome.offer.endsAt).getTime() : 0
  const left = Math.max(0, Math.floor((end - now.value) / 1000))
  const pad = (x: number) => String(x).padStart(2, '0')
  return [
    { n: pad(Math.floor(left / 86_400)), unit: t('welcomeOffer.clock.d') },
    { n: pad(Math.floor(left / 3600) % 24), unit: t('welcomeOffer.clock.h') },
    { n: pad(Math.floor(left / 60) % 60), unit: t('welcomeOffer.clock.m') },
    { n: pad(left % 60), unit: t('welcomeOffer.clock.s') },
  ]
})

/** Where the fireflies start off the seal, how far they wander, when they leave. */
const FLIES = [
  { x: 30, y: 40, dx: '14px', at: '0s' },
  { x: 118, y: 20, dx: '-10px', at: '2s' },
  { x: 136, y: 70, dx: '8px', at: '3.6s' },
  { x: 20, y: 88, dx: '-6px', at: '1.4s' },
]
</script>

<template>
  <section v-if="welcome.open" class="offer" data-testid="home-welcome-offer">
    <div class="band gift-night">
      <!-- The sealed letter. -->
      <svg class="art" viewBox="0 0 150 132" aria-hidden="true">
        <g class="env">
          <g transform="translate(15 -22) rotate(-7 60 92)">
            <rect x="8" y="58" width="104" height="66" rx="3" class="paper" />
            <path d="M8 124 52 92h16l44 32" class="fold" />
            <path d="M8 58l52 38 52-38z" class="flap" />
            <circle cx="60" cy="95" r="12" class="wax" />
            <circle cx="60" cy="95" r="12" class="wax-rim" />
            <path d="M54 97c2-6 9-8 13-3" class="wax-mark" stroke-linecap="round" />
            <circle class="glint" cx="55" cy="90" r="2.4" />
          </g>
        </g>
        <circle
          v-for="(f, i) in FLIES"
          :key="i"
          class="fly"
          :cx="f.x"
          :cy="f.y"
          r="1.6"
          :style="{ '--dx': f.dx, animationDelay: f.at }"
        />
      </svg>
      <div class="about">
        <span class="eyebrow">{{ t('welcomeOffer.label') }}</span>
        <p class="name">{{ t('welcomeOffer.heading') }}</p>
        <div class="clock" aria-hidden="true" data-testid="home-welcome-clock">
          <span v-for="(c, i) in clock" :key="i" class="unit">
            <b>{{ c.n }}</b>
            <small>{{ c.unit }}</small>
          </span>
        </div>
      </div>
    </div>
    <div class="body">
      <p class="line">{{ line }}</p>
      <div class="foot">
        <span class="until">{{ until }}</span>
        <button type="button" class="shiro-button primary" @click="welcome.openPage()">
          {{ t('welcomeOffer.letter') }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* A card of the column, as the checklist above it: a night band, then the sheet. */
.offer {
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--sheet-sunken);
}
/* The checklist's `.gift-night`, in the offer's own plum. */
.band.gift-night {
  --night-hi: var(--offer-night-hi);
  --night-mid: var(--offer-night-mid);
  --night-lo: var(--offer-night-lo);
  --glow-at: 72px 96px;
  display: grid;
  grid-template-columns: 132px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 18px 22px 18px 10px;
}
.art {
  width: 132px;
  height: 116px;
  overflow: visible;
}
.about {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.eyebrow {
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--on-night-muted);
}
.name {
  margin: 0;
  font: 500 26px/28px var(--font-serif);
  letter-spacing: -0.01em;
  text-wrap: balance;
  color: var(--on-night);
}
/* The time left: four figures and their units, ticking each second. */
.clock {
  display: flex;
  gap: 4px;
  margin-top: 4px;
}
.unit {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 38px;
  padding: 4px 2px 3px;
  border-radius: var(--radius-sm);
  background: rgb(255 255 255 / 0.08);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--on-gift-night) 12%, transparent);
}
.unit b {
  font: 500 19px/20px var(--font-serif);
  font-variant-numeric: tabular-nums;
  color: var(--on-night);
}
.unit small {
  font: var(--type-ui-meta);
  font-size: 10px;
  line-height: 12px;
  color: var(--on-night-faint);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 22px 18px;
}
.line {
  margin: 0;
  font: var(--type-ui-body);
  font-size: 15px;
  line-height: 22px;
  text-wrap: pretty;
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
.until {
  font: var(--type-ui-meta);
  font-size: 13px;
  color: var(--ink-muted);
}

/* The drawing. */
.paper {
  fill: var(--gift-cream);
}
.fold {
  fill: none;
  stroke: var(--offer-fold);
  stroke-width: 1.2;
}
.flap {
  fill: var(--offer-flap);
  stroke: var(--offer-fold);
}
.wax {
  fill: var(--offer-wax);
}
.wax-rim {
  fill: none;
  stroke: var(--offer-wax-rim);
  stroke-width: 2.5;
  stroke-dasharray: 3 2;
}
.wax-mark {
  fill: none;
  stroke: var(--offer-wax-mark);
  stroke-width: 1.6;
}
.glint {
  fill: var(--offer-glint);
  opacity: 0;
  animation: glint 4s ease-in-out infinite;
}
.fly {
  fill: var(--gift-spark);
  opacity: 0;
  animation: fly 6s ease-in-out infinite;
}
/* A hover tips the letter. */
.env {
  transform-box: fill-box;
  transform-origin: 30% 100%;
  transition: transform 0.5s cubic-bezier(0.3, 1.4, 0.5, 1);
}
.offer:hover .env {
  transform: rotate(-5deg) translateY(4px);
}
@keyframes glint {
  0%,
  70%,
  100% {
    opacity: 0;
  }
  80% {
    opacity: 0.9;
  }
}
@keyframes fly {
  0% {
    opacity: 0;
    transform: translate(0, 0);
  }
  30% {
    opacity: 0.9;
  }
  100% {
    opacity: 0;
    transform: translate(var(--dx), -46px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .glint,
  .fly {
    animation: none;
  }
}
:root[data-motion='reduce'] .glint,
:root[data-motion='reduce'] .fly {
  animation: none;
}
</style>
