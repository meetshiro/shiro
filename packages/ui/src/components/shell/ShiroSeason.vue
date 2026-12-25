<script setup lang="ts">
import { usePreferredDark } from '@vueuse/core'
import { computed, useId } from 'vue'
import { useUiStore } from '../../stores/ui'
import { RESTING_HERON, RESTING_HERON_BOX, RESTING_HERON_SHAPE } from './restingHeron'
import {
  WINTER_BLOSSOMS,
  WINTER_BUDS,
  WINTER_FALL,
  WINTER_FLAKES,
  WINTER_PERCH,
  WINTER_SNOW,
  WINTER_WOOD,
} from './seasonWinter'

// The season's picture behind an empty chat. It is winter: a plum bough under snow comes in from
// the panel's right edge, the heron roosts on it in front of the moon, a few blossoms have opened
// in the cold and snow drifts down. (The sign-in page has the pond in its first snow; this is the
// same winter, seen from the tree.) The bough is drawn by studio/chat-season/winter.mjs.
//
// It fills the box the panel gives it, the room an empty chat leaves above its words, and is
// drawn from the theme's tokens: ink on paper with the moon left unpainted in Paper, a white
// heron and lit snow at night in Ink. The snow only falls while the panel says so (`.season-fall`
// runs under the pointer or the focus), and holds still with reduced motion.
const ui = useUiStore()
const systemDark = usePreferredDark()
const night = computed(() => ui.theme === 'ink' || (ui.theme === 'system' && systemDark.value))

const uid = useId()
const ink = `season-ink-${uid}`
const soft = `season-soft-${uid}`
const halo = `season-halo-${uid}`
const veil = `season-veil-${uid}`
const air = `season-air-${uid}`

/** The moon: its centre and radius. The night sky is a wash around it, gone by SKY from its centre. */
const MOON = { x: 214, y: 200, r: 66 }
const SKY = 250
/**
 * The heron is a big bird and the bough is not a big tree: it is drawn small enough for the wood
 * to bear it, its foot on the middle of the bough, so the wood and its snow hide the last of the
 * leg and it roosts on the branch rather than balancing on it.
 */
const HERON_WIDTH = 60
const heron = {
  width: HERON_WIDTH,
  height: HERON_WIDTH / RESTING_HERON_SHAPE.ratio,
  x: WINTER_PERCH[0] - HERON_WIDTH * RESTING_HERON_SHAPE.footX,
  y: WINTER_PERCH[1] - (HERON_WIDTH / RESTING_HERON_SHAPE.ratio) * RESTING_HERON_SHAPE.footY,
}
/** A blossom's five petals, as turns about its centre. */
const PETALS = [14, 86, 158, 230, 302]
</script>

<template>
  <div class="season" :class="{ night }" aria-hidden="true" data-testid="shiro-season">
    <svg class="art" viewBox="0 92 400 300" preserveAspectRatio="xMaxYMid meet" focusable="false">
      <defs>
        <filter :id="ink" x="-5%" y="-5%" width="110%" height="110%">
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
        <filter :id="soft" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="2"
            seed="5"
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="2"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <radialGradient
          :id="halo"
          gradientUnits="userSpaceOnUse"
          :cx="MOON.x"
          :cy="MOON.y"
          :r="SKY"
        >
          <stop :offset="MOON.r / SKY" class="sky-near" />
          <stop offset="0.62" class="sky-mid" />
          <stop offset="1" class="sky-far" />
        </radialGradient>
      </defs>
      <circle :cx="MOON.x" :cy="MOON.y" :r="SKY" :fill="`url(#${halo})`" />
      <circle class="moon" :cx="MOON.x" :cy="MOON.y" :r="MOON.r" :filter="`url(#${soft})`" />
      <svg
        class="heron"
        :x="heron.x"
        :y="heron.y"
        :width="heron.width"
        :height="heron.height"
        :viewBox="RESTING_HERON_BOX"
      >
        <!-- eslint-disable-next-line vue/no-v-html -- the brand's own drawing -->
        <g fill="currentColor" :filter="`url(#${ink})`" v-html="RESTING_HERON" />
      </svg>
      <g class="wood" :filter="`url(#${ink})`">
        <path v-for="(d, i) in WINTER_WOOD" :key="i" :d="d" />
      </g>
      <g class="snow" :filter="`url(#${soft})`">
        <path v-for="(d, i) in WINTER_SNOW" :key="i" :d="d" />
      </g>
      <g class="bloom">
        <g v-for="([x, y, r], i) in WINTER_BLOSSOMS" :key="i" :transform="`translate(${x} ${y})`">
          <circle
            v-for="turn in PETALS"
            :key="turn"
            :r="r * 0.52"
            :cy="-r * 0.56"
            :transform="`rotate(${turn})`"
          />
          <circle class="heart" :r="r * 0.2" />
        </g>
        <circle v-for="([x, y, r], i) in WINTER_BUDS" :key="`b${i}`" :cx="x" :cy="y" :r="r" />
      </g>
    </svg>
    <!-- The snow in the air is a picture of its own, so its fall repaints nothing else. -->
    <svg class="air" viewBox="0 92 400 300" preserveAspectRatio="xMaxYMid meet" focusable="false">
      <defs>
        <radialGradient
          :id="veil"
          gradientUnits="userSpaceOnUse"
          :cx="MOON.x"
          :cy="MOON.y"
          :r="SKY"
        >
          <stop offset="0.45" stop-color="white" />
          <stop offset="1" stop-color="black" />
        </radialGradient>
        <mask
          :id="air"
          maskUnits="userSpaceOnUse"
          :x="MOON.x - SKY"
          :y="MOON.y - SKY"
          :width="SKY * 2"
          :height="SKY * 2"
        >
          <circle :cx="MOON.x" :cy="MOON.y" :r="SKY" :fill="`url(#${veil})`" />
        </mask>
      </defs>
      <g :mask="`url(#${air})`">
        <g class="season-fall" :style="{ '--fall': `${WINTER_FALL}px` }">
          <template v-for="dy in [0, -WINTER_FALL]" :key="dy">
            <circle v-for="([x, y, r], i) in WINTER_FLAKES" :key="i" :cx="x" :cy="y + dy" :r="r" />
          </template>
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.season {
  position: relative;
  /* The box is measured, so the picture can step aside when there is no room for it. */
  container-type: size;
  pointer-events: none;
  /* A cold night sky: Shiro's own blue, let down with ink. */
  --season-sky: color-mix(in srgb, var(--ai) 55%, var(--ink));
  --season-sky-depth: 11%;
  --season-moon: var(--sheet);
  --season-wood: color-mix(in srgb, var(--ink) 86%, var(--sheet));
  --season-heron: var(--ink);
  --season-snow: var(--sheet);
  --season-flake: var(--sheet);
  animation: season-in var(--dur-slow) var(--ease-out) both;
}
/* At night the moon glows, the heron and the snow are the lightest things, the wood falls back. */
.season.night {
  --season-sky-depth: 9%;
  --season-moon: color-mix(in srgb, var(--ink) 13%, var(--sheet));
  --season-wood: color-mix(in srgb, var(--ink) 40%, var(--sheet));
  --season-heron: color-mix(in srgb, var(--ink) 92%, var(--sheet));
  --season-snow: color-mix(in srgb, var(--ink) 88%, var(--sheet));
  --season-flake: color-mix(in srgb, var(--ink) 50%, var(--sheet));
}
.art,
.air {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-height: 440px;
  margin: auto;
  /* The sky's wash and the snow run past the picture's box and fade out on the page. */
  overflow: visible;
}
/* Too little room above the chat's words for a picture: none, rather than a small one. */
@container (max-height: 140px) {
  .art,
  .air {
    display: none;
  }
}
.sky-near {
  stop-color: color-mix(in srgb, var(--season-sky) var(--season-sky-depth), transparent);
}
.sky-mid {
  stop-color: color-mix(
    in srgb,
    var(--season-sky) calc(var(--season-sky-depth) * 0.35),
    transparent
  );
}
.sky-far {
  stop-color: color-mix(in srgb, var(--season-sky) 0%, transparent);
}
.moon {
  fill: var(--season-moon);
}
.wood {
  fill: var(--season-wood);
}
.heron {
  color: var(--season-heron);
}
.snow {
  fill: var(--season-snow);
}
.bloom {
  fill: var(--vermilion);
}
.bloom .heart {
  fill: var(--season-snow);
}
.season-fall {
  fill: var(--season-flake);
  animation: season-fall 70s linear infinite paused;
}
@keyframes season-in {
  from {
    opacity: 0;
  }
}
/* One tile down, onto the copy drawn above it: the fall has no seam. */
@keyframes season-fall {
  to {
    transform: translateY(var(--fall));
  }
}
@media (prefers-reduced-motion: reduce) {
  .season-fall {
    animation: none;
  }
}
</style>
