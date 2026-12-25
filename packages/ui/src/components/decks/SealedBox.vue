<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import box from '../../assets/decks/practice-box.webp?url'
import { stillMotion } from '../../motion'

// The Practice Deck's box as the welcome checklist promises it (docs/onboarding/checklist.md): grey
// until it is the writer's, its colour rising from the bottom (`filled`, 0 to 1), held by a cream
// band with Shiro's vermilion seal on it (`seal`, the count it says). `broken` opens the seal: it
// swells into a flash of light and lets go of a few fireflies, like the ones on the box's path,
// that drift up the night while the band drops away: the gift is the writer's. Drawn in the
// checklist's header and in the gift's notice, at any width: the seal, the band and how far the
// fireflies go all scale with the seal. While the colour rises, a fine line of light rides its edge
// up the box.
const props = withDefaults(
  defineProps<{
    filled?: number
    /** What the seal says ("4/7"); none draws no band and no seal. */
    seal?: string | null
    broken?: boolean
  }>(),
  { filled: 1, seal: null, broken: false },
)

/**
 * The fireflies the seal lets go: where each ends up and how far it wanders on the way (in seals,
 * from the seal), its size, when it leaves and how long it glows. Seeded, so the box always lets
 * them go the same way. A phone shows the first ten.
 */
const cut = computed(() => `${(1 - Math.min(1, Math.max(0, props.filled))) * 100}%`)

/** The colour rising: its edge is lit while it climbs. */
const rising = ref(false)
let rise = 0
watch(
  () => props.filled,
  (now, was) => {
    if (now <= was || stillMotion()) return
    rising.value = true
    window.clearTimeout(rise)
    rise = window.setTimeout(() => (rising.value = false), 1100)
  },
)
onBeforeUnmount(() => window.clearTimeout(rise))

const FIREFLIES = (() => {
  let s = 7
  const r = (a: number, b: number) => {
    s = (s * 16807) % 2147483647
    return a + (s / 2147483647) * (b - a)
  }
  return Array.from({ length: 16 }, () => ({
    '--x': `calc(${r(-4, 5.5).toFixed(2)} * var(--seal))`,
    '--y': `calc(${r(-4.4, -0.6).toFixed(2)} * var(--seal))`,
    '--w': `calc(${r(-0.9, 0.9).toFixed(2)} * var(--seal))`,
    '--size': `${r(3, 5).toFixed(1)}px`,
    animationDelay: `${Math.round(r(0, 160))}ms`,
    animationDuration: `${Math.round(r(1700, 2600))}ms`,
  }))
})()
</script>

<template>
  <div class="sealed" :class="{ broken, rising }" :style="{ '--cut': cut }" aria-hidden="true">
    <img class="face grey" :src="box" alt="" draggable="false" />
    <img class="face col" :src="box" alt="" draggable="false" />
    <span class="edge" />
    <template v-if="seal !== null">
      <span class="strap" />
      <span class="seal">
        <span class="disc">{{ seal }}</span>
        <span class="flash" />
        <span class="fireflies">
          <i v-for="(f, i) in FIREFLIES" :key="i" :style="f" />
        </span>
      </span>
    </template>
  </div>
</template>

<style scoped>
.sealed {
  /* The seal's size; the band's follows it. */
  --seal: 34px;
  position: relative;
  aspect-ratio: 240 / 411;
  /* A picture: the band sliding off over a button never takes its click. */
  pointer-events: none;
}
.face {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 5px;
  user-select: none;
}
.face.grey {
  filter: grayscale(1) brightness(0.95) contrast(0.85);
  opacity: 0.42;
}
.face.col {
  clip-path: inset(var(--cut) 0 0 0);
  transition: clip-path 0.9s var(--ease-out) 0.2s;
}
/* The line of light on the colour's edge, rising with it. */
.edge {
  position: absolute;
  left: 0;
  right: 0;
  top: var(--cut);
  height: 2px;
  margin-top: -1px;
  border-radius: 1px;
  background: var(--gift-spark);
  box-shadow:
    0 0 6px var(--gift-spark),
    0 0 14px color-mix(in srgb, var(--gift-spark) 60%, transparent);
  opacity: 0;
  pointer-events: none;
  transition:
    top 0.9s var(--ease-out) 0.2s,
    opacity 0.4s;
}
.rising .edge {
  opacity: 1;
  transition:
    top 0.9s var(--ease-out) 0.2s,
    opacity 0.25s 0.15s;
}
.strap {
  position: absolute;
  left: -5%;
  right: -5%;
  top: 57%;
  height: calc(var(--seal) * 0.44);
  border-radius: 2px;
  background: var(--gift-cream);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.25);
  transition:
    transform 0.5s cubic-bezier(0.55, 0, 0.7, 0.4),
    opacity 0.45s;
}
.seal {
  position: absolute;
  left: 50%;
  top: calc(57% + var(--seal) * 0.22);
  width: var(--seal);
  height: var(--seal);
  margin: calc(var(--seal) / -2) 0 0 calc(var(--seal) / -2);
}
.disc {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--vermilion);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.25),
    0 2px 4px rgb(0 0 0 / 0.3);
  color: var(--gift-cream);
  font: 500 calc(var(--seal) * 0.38) / 1 var(--font-serif);
  font-variant-numeric: tabular-nums;
  transition:
    transform 0.32s var(--ease-out),
    opacity 0.32s;
}
.disc::before {
  content: '';
  position: absolute;
  inset: 9%;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--on-gift-night) 45%, transparent);
}
/* The seal opens: it swells into light and is gone, and the band drops away. */
.broken .disc {
  transform: scale(1.6);
  opacity: 0;
}
.broken .strap {
  transform: translateY(calc(var(--seal) * 0.3));
  opacity: 0;
}
.flash {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(var(--seal) * 2.6);
  height: calc(var(--seal) * 2.6);
  margin: calc(var(--seal) * -1.3);
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--gift-spark) 90%, transparent),
    transparent
  );
  opacity: 0;
}
.broken .flash {
  animation: flash 0.75s var(--ease-out);
}
@keyframes flash {
  from {
    opacity: 0;
    transform: scale(0.2);
  }
  35% {
    opacity: 1;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(1.1);
  }
}
.fireflies {
  position: absolute;
  left: 50%;
  top: 50%;
}
.fireflies i {
  position: absolute;
  width: var(--size);
  height: var(--size);
  margin: calc(var(--size) / -2);
  border-radius: 50%;
  background: var(--gift-spark);
  box-shadow: 0 0 calc(var(--size) * 2) var(--gift-spark);
  opacity: 0;
}
.broken .fireflies i {
  animation-name: firefly;
  animation-timing-function: cubic-bezier(0.2, 0.6, 0.4, 1);
  animation-fill-mode: both;
}
/* Each drifts up and out, flickering as it goes. */
@keyframes firefly {
  0% {
    opacity: 0;
    transform: translate(0, 0);
  }
  8% {
    opacity: 1;
  }
  30% {
    opacity: 0.35;
  }
  45% {
    opacity: 0.95;
    transform: translate(calc(var(--x) * 0.5 + var(--w)), calc(var(--y) * 0.45));
  }
  70% {
    opacity: 0.4;
  }
  82% {
    opacity: 0.85;
  }
  100% {
    opacity: 0;
    transform: translate(var(--x), var(--y));
  }
}
@media (max-width: 699px) {
  .fireflies i:nth-child(n + 11) {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .face.col,
  .strap,
  .disc {
    transition: none;
  }
  .edge {
    display: none;
  }
  .broken .flash,
  .broken .fireflies i {
    animation: none;
  }
}
</style>
