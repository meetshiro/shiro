<script setup lang="ts">
import { computed, useId } from 'vue'
import type { TipScene } from '../../stores/notices'
import { lightShift } from './tipLight'

// The small painted scene over a tip's card (TipCard) or a lens tour's (LensTour), one per place:
// night for Write, moss for Board, plum for the notebook, ochre for Publish, indigo for Ask Shiro,
// day for Home, and the evening bell (hour) for the offer of a reminder. Its colours come from the card's .tip-paint (styles/tip-scenes.css).
// With `progress` (a lens tour: 0 on its first step, 1 on its last) the light climbs along an
// arc as the steps go on, from low on the left to its usual place (tipLight.ts).
const props = defineProps<{ scene: TipScene; progress?: number | null }>()
const shift = computed(() =>
  props.progress == null ? null : lightShift(props.scene, props.progress),
)
const sky = computed(() =>
  shift.value ? { transform: `translate(${shift.value.dx}px, ${shift.value.dy}px)` } : undefined,
)
const glint = computed(() =>
  shift.value ? { transform: `translate(${shift.value.dx}px, 0px)` } : undefined,
)
const uid = useId()
</script>

<template>
  <svg
    class="art"
    viewBox="0 0 344 88"
    preserveAspectRatio="xMidYMax slice"
    aria-hidden="true"
    focusable="false"
  >
    <!-- Write: the deck's night, a moon, a lit house on the hill. -->
    <template v-if="scene === 'night'">
      <g class="stars">
        <circle cx="40" cy="14" r="0.9" />
        <circle cx="88" cy="30" r="0.7" />
        <circle cx="150" cy="10" r="0.9" />
        <circle cx="205" cy="24" r="0.7" />
        <circle cx="300" cy="12" r="0.9" />
        <circle cx="18" cy="44" r="0.7" />
      </g>
      <g class="sky" :style="sky"><circle class="light" cx="252" cy="34" r="17" /></g>
      <path class="far" d="M0 64C50 46 96 50 140 60s90-8 130-2 70-8 74-8V88H0Z" />
      <path class="near" d="M206 58h22v-9l-11-8-11 8z" />
      <rect class="light" x="213" y="51" width="4" height="4" />
      <path class="near" d="M0 74c70-10 120-4 180 2s110-10 164-6V88H0Z" />
    </template>
    <!-- Board: early light over rows of trees. -->
    <template v-else-if="scene === 'moss'">
      <g class="sky" :style="sky"><circle class="light" cx="74" cy="66" r="22" /></g>
      <path class="far" d="M0 68c80-10 150-4 220-8s100-2 124 2V88H0Z" />
      <g class="near">
        <template v-for="(x, i) in [150, 172, 194, 216, 238, 260, 282, 304]" :key="x">
          <rect :x="x - 1" :y="54 + (i % 2) * 3" width="2" height="16" />
          <circle :cx="x" :cy="52 + (i % 2) * 3" :r="7 - (i % 3)" />
        </template>
      </g>
      <path class="near" d="M0 78c90-8 180-2 344-6V88H0Z" />
    </template>
    <!-- Notebook: stars joined into constellations, a crescent. -->
    <template v-else-if="scene === 'plum'">
      <g class="stars">
        <circle cx="30" cy="20" r="0.9" />
        <circle cx="62" cy="12" r="1.3" />
        <circle cx="96" cy="26" r="1.1" />
        <circle cx="130" cy="16" r="0.9" />
        <circle cx="182" cy="30" r="0.7" />
        <circle cx="226" cy="14" r="1.2" />
        <circle cx="262" cy="32" r="1.1" />
        <circle cx="296" cy="20" r="1.3" />
        <circle cx="12" cy="50" r="0.7" />
        <circle cx="150" cy="46" r="0.7" />
      </g>
      <path class="links" d="M62 12l34 14 34-10M226 14l36 18 34-12" />
      <g class="sky" :style="sky">
        <path class="light" d="M290 46a12 12 0 1 0 12-16 9 9 0 1 1-12 16z" />
      </g>
      <path class="far" d="M0 70c60-12 120-4 170 0s100-10 174-4V88H0Z" />
      <path class="near" d="M0 80c100-8 200 2 344-4V88H0Z" />
    </template>
    <!-- Publish: a low sun over the harbour, a boat going out. -->
    <template v-else-if="scene === 'ochre'">
      <g class="sky" :style="sky"><circle class="light" cx="172" cy="70" r="26" /></g>
      <rect class="far" x="0" y="66" width="344" height="22" />
      <g class="sky" :style="glint">
        <rect class="light glint" x="142" y="72" width="60" height="1.6" rx="0.8" />
        <rect class="light glint" x="148" y="77" width="48" height="1.6" rx="0.8" />
      </g>
      <path class="near" d="M234 62h30l-5 6h-20zM248 62V40l12 20z" />
      <path class="near" d="M0 80c60-4 120 0 344-2V88H0Z" />
    </template>
    <!-- Ask Shiro: a lamp lit over still water. -->
    <template v-else-if="scene === 'indigo'">
      <g class="stars">
        <circle cx="40" cy="18" r="0.9" />
        <circle cx="110" cy="10" r="0.7" />
        <circle cx="180" cy="22" r="0.9" />
        <circle cx="300" cy="14" r="0.7" />
        <circle cx="326" cy="38" r="0.7" />
      </g>
      <rect class="far" x="0" y="62" width="344" height="26" />
      <path class="near" d="M96 30h2.4v34H96zM88 28h18v3H88z" />
      <circle class="light halo" cx="105" cy="34" r="10" />
      <circle class="light" cx="105" cy="34" r="3.2" />
      <rect class="light glint" x="98" y="68" width="14" height="1.4" rx="0.7" />
      <rect class="light glint" x="96" y="73" width="18" height="1.4" rx="0.7" />
      <path class="near" d="M0 80c120-6 230 2 344-4V88H0Z" />
    </template>
    <!-- A declined card: rain on a harbour at night, one lamp still lit. -->
    <template v-else-if="scene === 'rain'">
      <g class="rain">
        <path
          v-for="i in 18"
          :key="i"
          :d="`M${i * 20 - 4} ${(i * 7) % 30}l-5 14`"
          :style="{ animationDelay: `${(i * 137) % 900}ms` }"
        />
      </g>
      <rect class="far" x="0" y="62" width="344" height="26" />
      <path class="near" d="M250 30h2.4v34H250zM242 28h18v3H242z" />
      <circle class="light halo" cx="259" cy="34" r="10" />
      <circle class="light" cx="259" cy="34" r="3.2" />
      <ellipse class="ripple" cx="110" cy="74" rx="14" ry="2" />
      <ellipse class="ripple late" cx="190" cy="70" rx="10" ry="1.6" />
      <rect class="light glint" x="252" y="68" width="14" height="1.4" rx="0.7" />
      <path class="near" d="M0 80c120-6 230 2 344-4V88H0Z" />
    </template>
    <!-- The writer's hour: a rose evening, the sun going down behind the hills, and a temple bell
         ringing in its tower on the near hill. It rings three times as the card comes in. -->
    <template v-else-if="scene === 'hour'">
      <g class="stars">
        <circle cx="34" cy="16" r="0.8" />
        <circle cx="120" cy="10" r="1.2" />
        <circle cx="176" cy="26" r="0.7" />
        <circle cx="318" cy="12" r="0.9" />
      </g>
      <g class="sky" :style="sky"><circle class="light" cx="78" cy="70" r="20" /></g>
      <path class="far" d="M0 66c40-10 84-10 128-2s74 2 110-4 70-6 106-2V88H0Z" />
      <g class="peal">
        <path d="M282.8 31.6A34 34 0 0 1 282.8 60.4M221.2 31.6A34 34 0 0 0 221.2 60.4" />
        <path
          class="two"
          d="M291.9 27.4A44 44 0 0 1 291.9 64.6M212.1 27.4A44 44 0 0 0 212.1 64.6"
        />
        <path
          class="three"
          d="M300.9 23.2A54 54 0 0 1 300.9 68.8M203.1 23.2A54 54 0 0 0 203.1 68.8"
        />
      </g>
      <g class="near">
        <path d="M222 30c9-1 16-4 21-10h18c5 6 12 9 21 10l-2 3h-56z" />
        <rect x="246" y="17.6" width="12" height="2.4" rx="1" />
        <rect x="228" y="33" width="48" height="2.2" />
        <rect x="230" y="33" width="2.6" height="38" />
        <rect x="271.4" y="33" width="2.6" height="38" />
        <rect x="228" y="60" width="48" height="1.8" />
        <rect x="234" y="35" width="0.8" height="9" />
        <rect x="240" y="35" width="0.8" height="9" />
        <rect x="232" y="44" width="10" height="3" rx="1.5" />
      </g>
      <g class="bell">
        <rect class="near" x="251.3" y="35" width="1.4" height="3.4" />
        <path class="near" d="M245 52c0-9 2.6-14 7-14s7 5 7 14l1.6 2.4h-17.2z" />
        <rect class="light glint" x="246.2" y="46" width="11.6" height="0.9" rx="0.45" />
        <rect class="light glint" x="245.4" y="50" width="13.2" height="0.9" rx="0.45" />
      </g>
      <path class="near" d="M0 80c60-6 110-6 160-2 40 3 60-10 100-12s60 4 84 6V88H0Z" />
    </template>
    <!-- Home: daylight, an ink horizon under a vermilion sun. -->
    <template v-else>
      <!-- The sun sets behind the ink line, not over the paper under it. -->
      <clipPath :id="`${uid}-sky`">
        <path d="M0 64c50-14 96-10 140-2s90-10 130-4 70-4 74-4V0H0Z" />
      </clipPath>
      <g :clip-path="`url(#${uid}-sky)`">
        <g class="sky" :style="sky"><circle class="light" cx="262" cy="40" r="14" /></g>
      </g>
      <path class="line" d="M0 64c50-14 96-10 140-2s90-10 130-4 70-4 74-4" />
      <path class="line faint" d="M0 74c70-8 120-4 180 2s110-8 164-6" />
      <path class="near" d="M0 74c70-8 120-4 180 2s110-8 164-6V88H0Z" />
    </template>
  </svg>
</template>

<style scoped>
.art {
  display: block;
  width: 100%;
}
.art .sky {
  transition: transform 900ms var(--ease);
}
.art .stars {
  fill: var(--star);
}
.art .light {
  fill: var(--light);
}
.art .halo {
  opacity: 0.18;
}
.art .glint {
  opacity: 0.45;
}
.art .far {
  fill: color-mix(in srgb, var(--hi) 42%, var(--lo));
}
.art .near {
  fill: var(--lo);
}
.art .rain path {
  fill: none;
  stroke: var(--on);
  stroke-opacity: 0.32;
  stroke-width: 1;
  stroke-linecap: round;
  animation: tip-rain 900ms linear infinite;
}
@keyframes tip-rain {
  from {
    translate: 3px -10px;
    opacity: 0;
  }
  25% {
    opacity: 1;
  }
  to {
    translate: -4px 40px;
    opacity: 0;
  }
}
.art .ripple {
  fill: none;
  stroke: var(--on);
  stroke-opacity: 0.4;
  transform-box: fill-box;
  transform-origin: center;
  animation: tip-ripple 2.4s ease-out infinite;
}
.art .ripple.late {
  animation-delay: 1.1s;
}
@keyframes tip-ripple {
  from {
    scale: 0.2;
    opacity: 1;
  }
  to {
    scale: 1.6;
    opacity: 0;
  }
}
/* The evening bell: it swings a little on its rope and its peal goes out three times as the card
   comes in, then rests. */
.art .bell {
  transform-box: view-box;
  transform-origin: 252px 35px;
  animation: tip-bell 1.6s ease-in-out 3;
}
@keyframes tip-bell {
  0%,
  100% {
    rotate: 0deg;
  }
  25% {
    rotate: 5deg;
  }
  75% {
    rotate: -4deg;
  }
}
.art .peal path {
  fill: none;
  stroke: var(--light);
  stroke-width: 1.2;
  stroke-linecap: round;
  opacity: 0.35;
  animation: tip-peal 1.6s ease-out 3 both;
}
.art .peal .two {
  opacity: 0.22;
  animation-delay: 160ms;
}
.art .peal .three {
  opacity: 0.12;
  animation-delay: 320ms;
}
@keyframes tip-peal {
  from {
    opacity: 0;
  }
  30% {
    opacity: 0.9;
  }
}
@media (prefers-reduced-motion: reduce) {
  .art .rain path,
  .art .ripple,
  .art .bell,
  .art .peal path {
    animation: none;
  }
  .art .sky {
    transition: none;
  }
}
.art .links {
  fill: none;
  stroke: var(--on);
  stroke-opacity: 0.28;
  stroke-width: 0.8;
}
.art .line {
  fill: none;
  stroke: var(--on);
  stroke-width: 1.2;
}
.art .line.faint {
  stroke-opacity: 0.5;
  stroke-width: 1;
}
</style>
