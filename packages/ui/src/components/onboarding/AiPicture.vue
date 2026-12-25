<script setup lang="ts">
import { useI18n } from 'vue-i18n'

// The AI question's three drawings (docs/onboarding), from 0 to max, in the first run's ink and
// vermilion: a "Do not disturb" hanger on a closed door for "Keep it far away", a desk bell for
// "Little bit. Chat only" (help comes only when you ring), and the bell cart, loaded and gilded, for
// "I think it's magic" (everything brought to you). Each is put down as its card soaks in. Hovered
// or picked (`live`, set by the first run), the hanger sways on its knob, the bell is pressed and
// rings with a spark, and the cart rolls to and fro under its sparks. Nothing moves with reduced
// motion.
// The roll sits inside the cart's own group, so the cart never fades out and in again when the
// pointer leaves it.
defineProps<{ kind: 'bell' | 'door' | 'cart'; live?: boolean }>()
const { t } = useI18n()
/** A four-pointed spark, centred on 0 0. */
const SPARK = 'M0 -5 L1.3 -1.3 L5 0 L1.3 1.3 L0 5 L-1.3 1.3 L-5 0 L-1.3 -1.3 Z'
</script>

<template>
  <svg
    class="ai-picture"
    :class="[kind, { live }]"
    viewBox="0 0 132 72"
    aria-hidden="true"
    focusable="false"
  >
    <template v-if="kind === 'bell'">
      <g class="ring">
        <path d="M34 46 a36 36 0 0 1 9 -19" />
        <path d="M98 46 a36 36 0 0 0 -9 -19" />
      </g>
      <path class="spark" :d="SPARK" transform="translate(24 24)" />
      <path class="spark late" :d="SPARK" transform="translate(110 18) scale(.75)" />
      <g class="knob">
        <rect x="64.5" y="23" width="3" height="10" rx="1" />
        <ellipse cx="66" cy="23" rx="7" ry="2.4" />
      </g>
      <g class="body">
        <path class="dome" d="M40 58 a26 25 0 0 1 52 0 z" />
        <path class="shine" d="M50 50 a17 17 0 0 1 9 -10" />
        <rect class="base" x="32" y="58" width="68" height="7" rx="2" />
      </g>
    </template>
    <template v-else-if="kind === 'cart'">
      <path class="spark" :d="SPARK" transform="translate(20 20)" />
      <path class="spark late" :d="SPARK" transform="translate(114 12) scale(.75)" />
      <path class="spark later" :d="SPARK" transform="translate(110 40) scale(.6)" />
      <g class="trolley">
        <g class="roll">
          <path class="arch" d="M36 58 V18 a30 13 0 0 1 60 0 V58" />
          <rect class="case" x="42" y="36" width="27" height="21" rx="3" />
          <path class="strap" d="M51 36 v-3 h9 v3" />
          <rect class="box" x="71" y="42" width="21" height="15" rx="2" />
          <path class="strap" d="M75 49.5 h13" />
          <rect class="box" x="48" y="25" width="18" height="11" rx="2" />
          <rect class="deck" x="30" y="57" width="72" height="5" rx="2" />
          <circle class="wheel" cx="40" cy="66" r="4" />
          <circle class="wheel" cx="92" cy="66" r="4" />
        </g>
      </g>
    </template>
    <template v-else>
      <path class="panel" d="M36 72 V4 a3 3 0 0 1 3 -3 h54 a3 3 0 0 1 3 3 V72" />
      <g class="hanger">
        <path class="card" d="M50 8 h32 v58 a3 3 0 0 1 -3 3 h-26 a3 3 0 0 1 -3 -3 z" />
        <circle class="hole" cx="66" cy="17" r="5" />
        <text x="66" y="36">{{ t('onboarding.ai.doorTop') }}</text>
        <text x="66" y="46">{{ t('onboarding.ai.doorBottom') }}</text>
        <circle class="seal" cx="66" cy="58" r="3.2" />
      </g>
      <circle class="knob-dot" cx="66" cy="17" r="2.4" />
    </template>
  </svg>
</template>

<style scoped>
.ai-picture {
  width: 132px;
  height: 72px;
  overflow: visible;
  color: var(--ink);
  --at: calc(var(--lead, 0ms) + var(--i, 0) * var(--stagger, 60ms) + 300ms);
}
.ai-picture * {
  transform-box: fill-box;
}

/* The bell: a vermilion dome on an ink base, rung from its knob. */
.dome {
  fill: var(--vermilion);
}
.shine {
  fill: none;
  stroke: color-mix(in srgb, white 70%, transparent);
  stroke-width: 1.6;
  stroke-linecap: round;
}
.base {
  fill: var(--sheet);
  stroke: currentColor;
  stroke-width: 1.4;
}
.knob {
  fill: currentColor;
}
.ring path {
  fill: none;
  stroke: var(--vermilion);
  stroke-width: 1.6;
  stroke-linecap: round;
  opacity: 0;
}
.spark {
  fill: var(--vermilion);
  opacity: 0;
}
.bell .body,
.bell .knob {
  transform-origin: 50% 100%;
  animation: ai-in 520ms var(--ease-out) var(--at) backwards;
}
.bell.live .knob {
  animation: ai-press 2.4s var(--ease) infinite;
}
.bell.live .ring path {
  transform-origin: center;
  animation: ai-ring 2.4s var(--ease-out) infinite;
}
.bell.live .spark {
  transform-origin: center;
  animation: ai-spark 2.4s var(--ease-out) infinite;
}
.bell.live .spark.late {
  animation-delay: 160ms;
}
@keyframes ai-press {
  0%,
  38%,
  56%,
  100% {
    translate: 0 0;
  }
  46% {
    translate: 0 3px;
  }
}
@keyframes ai-ring {
  0%,
  44% {
    opacity: 0;
    scale: 0.7;
  }
  52% {
    opacity: 1;
  }
  90%,
  100% {
    opacity: 0;
    scale: 1.3;
  }
}
@keyframes ai-spark {
  0%,
  46% {
    opacity: 0;
    scale: 0.3;
  }
  60% {
    opacity: 1;
    scale: 1;
  }
  90%,
  100% {
    opacity: 0;
    scale: 0.6;
  }
}

/* The bell cart: a gilded arch over a deck of luggage, the big case vermilion. */
.arch {
  fill: none;
  stroke: var(--meet-gilt);
  stroke-width: 2.4;
  stroke-linecap: round;
}
.case {
  fill: var(--vermilion);
}
.box,
.deck,
.wheel {
  fill: var(--sheet);
  stroke: currentColor;
  stroke-width: 1.3;
  stroke-linejoin: round;
}
.strap {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.3;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.cart .trolley {
  transform-origin: 50% 100%;
  animation: ai-in 520ms var(--ease-out) var(--at) backwards;
}
.cart.live .roll {
  animation: ai-roll 2.8s var(--ease) infinite;
}
.cart.live .spark {
  transform-origin: center;
  animation: ai-spark 2.4s var(--ease-out) infinite;
}
.cart.live .spark.late {
  animation-delay: 400ms;
}
.cart.live .spark.later {
  animation-delay: 900ms;
}
@keyframes ai-roll {
  0%,
  100% {
    translate: -3px 0;
  }
  50% {
    translate: 3px 0;
  }
}

/* The door: a closed door's edge, and the hanger on its knob. */
.panel {
  fill: color-mix(in srgb, var(--ink) 6%, transparent);
  stroke: currentColor;
  stroke-width: 1.3;
}
.card {
  fill: var(--sheet);
  stroke: currentColor;
  stroke-width: 1.3;
  stroke-linejoin: round;
}
.hole {
  fill: color-mix(in srgb, var(--ink) 6%, var(--sheet));
  stroke: currentColor;
  stroke-width: 1.1;
}
.knob-dot {
  fill: currentColor;
}
.seal {
  fill: var(--vermilion);
}
text {
  fill: currentColor;
  font-family: var(--font-serif);
  font-size: 8.5px;
  text-anchor: middle;
}
.hanger {
  transform-origin: 50% 15%;
  animation: ai-hang 620ms var(--ease-out) var(--at) backwards;
}
.door.live .hanger {
  animation: ai-sway 3.6s var(--ease) infinite;
}
@keyframes ai-hang {
  from {
    opacity: 0;
    translate: 0 -6px;
    rotate: -8deg;
  }
}
@keyframes ai-sway {
  0%,
  100% {
    rotate: -5deg;
  }
  50% {
    rotate: 5deg;
  }
}

@keyframes ai-in {
  from {
    opacity: 0;
    scale: 0.85;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ai-picture *,
  .ai-picture.live * {
    animation: none !important;
  }
}
</style>
