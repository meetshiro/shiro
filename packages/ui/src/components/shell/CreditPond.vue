<script setup lang="ts">
import { computed, useId } from 'vue'
import { RESTING_HERON as HERON, RESTING_HERON_BOX as HERON_BOX } from './restingHeron'

/**
 * The picture at the top of the credit card (CreditCard): a pond whose water is this month's
 * credits, the heron waiting at its edge. Drawn with the theme's tokens, like the update card's
 * pond, so it reads on paper and on ink.
 * `level`: how full the pond is, 0 (dry, the month is used) to 1.
 * `mood`: the sky. `dusk` the month is used (indigo to vermilion, stars), `amber` it runs low,
 * `night` work waits (moon), `dawn` something only a plan runs.
 */
const props = defineProps<{ level: number; mood: 'dusk' | 'amber' | 'night' | 'dawn' }>()

const uid = useId()
const ink = `credit-ink-${uid}`
const brush = `credit-brush-${uid}`
const sky = `credit-sky-${uid}`

// The basin's rim, and the water inside it at its level.
const RIM = { x1: 54, x2: 300, y: 88, deep: 26 }
const water = computed(() => {
  const l = Math.max(0, Math.min(1, props.level))
  if (l <= 0) return null
  const top = RIM.y + RIM.deep * (1 - l)
  // The basin narrows toward its floor: the water's edges sit on its curve.
  const inset = ((RIM.x2 - RIM.x1) / 2) * (1 - Math.sqrt(l)) * 0.9
  const a = RIM.x1 + inset
  const b = RIM.x2 - inset
  return `M${a} ${top} H${b} Q${(a + b) / 2} ${RIM.y + RIM.deep + 6} ${a} ${top} Z`
})
const STARS: [number, number, number][] = [
  [22, 14, 1],
  [70, 26, 0.8],
  [118, 10, 1.1],
  [176, 22, 0.7],
  [224, 12, 0.9],
  [312, 30, 0.8],
]
const starry = computed(() => props.mood === 'dusk' || props.mood === 'night')
</script>

<template>
  <svg
    class="credit-pond"
    :data-mood="mood"
    viewBox="0 0 330 112"
    preserveAspectRatio="xMidYMax slice"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <filter :id="ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.05"
          numOctaves="3"
          seed="11"
          result="n"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale="3"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      <filter :id="brush" filterUnits="userSpaceOnUse" x="-40" y="-40" width="420" height="200">
        <feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="2" seed="5" result="n" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale="4"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      <linearGradient :id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" class="sky-top" />
        <stop offset="0.62" class="sky-mid" />
        <stop offset="1" class="sky-low" />
      </linearGradient>
    </defs>
    <rect width="330" height="112" :fill="`url(#${sky})`" />
    <g v-if="starry" class="stars">
      <circle v-for="([x, y, r], i) in STARS" :key="i" :cx="x" :cy="y" :r="r" />
    </g>
    <circle
      class="sun"
      :cx="mood === 'night' ? 262 : 248"
      :cy="mood === 'night' ? 30 : 52"
      r="17"
    />
    <!-- Far hills, brushed. -->
    <path
      class="hills far"
      d="M0 74 Q46 52 96 66 T196 58 T330 66 V112 H0Z"
      :filter="`url(#${brush})`"
    />
    <path class="hills near" d="M0 88 Q70 76 150 84 T330 82 V112 H0Z" :filter="`url(#${brush})`" />
    <!-- The basin, and what is left in it. -->
    <path
      class="basin"
      :d="`M${RIM.x1} ${RIM.y} Q${(RIM.x1 + RIM.x2) / 2} ${RIM.y + RIM.deep * 2.1} ${RIM.x2} ${RIM.y} Z`"
      :filter="`url(#${brush})`"
    />
    <path v-if="water" class="water" :d="water" />
    <g v-else class="cracks" fill="none" stroke-linecap="round">
      <path d="M150 96 l10 4 l6 -3 M186 98 l-8 5 M208 94 l9 4" />
    </g>
    <g class="bob">
      <svg x="34" y="40" width="54" height="52" :viewBox="HERON_BOX">
        <!-- eslint-disable-next-line vue/no-v-html -- the brand's own drawing -->
        <g fill="currentColor" :filter="`url(#${ink})`" v-html="HERON" />
      </svg>
    </g>
    <g
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      opacity="0.5"
      :filter="`url(#${brush})`"
    >
      <path d="M312 96 q-5 -20 -2 -40" />
      <path d="M318 96 q4 -13 1.5 -26" />
    </g>
  </svg>
</template>

<style scoped>
.credit-pond {
  display: block;
  width: 100%;
  height: 100%;
  color: var(--ink);
  pointer-events: none;
}
/* Each sky keeps its colour strong on paper and on ink: the tokens set the depth. */
[data-mood='dusk'] .sky-top {
  stop-color: color-mix(in srgb, var(--ai) 88%, var(--sheet));
}
[data-mood='dusk'] .sky-mid {
  stop-color: color-mix(in srgb, var(--vermilion) 55%, var(--sheet));
}
[data-mood='dusk'] .sky-low {
  stop-color: color-mix(in srgb, var(--warning) 50%, var(--sheet));
}
[data-mood='amber'] .sky-top {
  stop-color: color-mix(in srgb, var(--warning) 30%, var(--sheet));
}
[data-mood='amber'] .sky-mid {
  stop-color: color-mix(in srgb, var(--warning) 55%, var(--sheet));
}
[data-mood='amber'] .sky-low {
  stop-color: color-mix(in srgb, var(--vermilion) 40%, var(--sheet));
}
[data-mood='night'] .sky-top {
  stop-color: color-mix(in srgb, var(--ai) 95%, #000);
}
[data-mood='night'] .sky-mid {
  stop-color: color-mix(in srgb, var(--ai) 70%, var(--sheet));
}
[data-mood='night'] .sky-low {
  stop-color: color-mix(in srgb, var(--ai) 40%, var(--sheet));
}
[data-mood='dawn'] .sky-top {
  stop-color: color-mix(in srgb, var(--ai) 30%, var(--sheet));
}
[data-mood='dawn'] .sky-mid {
  stop-color: color-mix(in srgb, #f3c78f 70%, var(--sheet));
}
[data-mood='dawn'] .sky-low {
  stop-color: color-mix(in srgb, #efb08a 70%, var(--sheet));
}
.stars circle {
  fill: #fff;
  opacity: 0.8;
}
.sun {
  fill: var(--vermilion);
  opacity: 0.9;
}
[data-mood='night'] .sun {
  fill: #f4efe3;
  opacity: 0.95;
}
.hills.far {
  fill: color-mix(in srgb, var(--ink) 22%, transparent);
}
.hills.near {
  fill: color-mix(in srgb, var(--ink) 38%, transparent);
}
[data-mood='dusk'] .hills.near,
[data-mood='night'] .hills.near {
  fill: color-mix(in srgb, #0d0d0f 62%, transparent);
}
.basin {
  fill: color-mix(in srgb, var(--sheet) 55%, var(--ink) 20%);
}
.water {
  fill: color-mix(in srgb, var(--ai) 70%, #fff 10%);
  opacity: 0.85;
}
.cracks path {
  stroke: color-mix(in srgb, var(--ink) 45%, transparent);
  stroke-width: 1;
}
.bob {
  animation: credit-bob 6s ease-in-out infinite alternate;
}
@keyframes credit-bob {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-1.5px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .bob {
    animation: none;
  }
}
</style>
