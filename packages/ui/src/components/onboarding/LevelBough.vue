<script setup lang="ts">
import { useId } from 'vue'
import { BOUGH_BOX, LEVEL_BOUGHS } from './levelBoughs'

// One of the first run's three small drawings (docs/onboarding): the plum of the empty chat
// (ShiroSeason.vue) at three ages, in the same ink and the same vermilion. A first book is a young
// shoot with its first bud, a finished book a branch with a few flowers open, writing for a
// living an old bough in full flower. Drawn by studio/first-run/level.mjs.
// It grows as its scene soaks in: the wood from its foot, then the buds and the flowers open one
// after another. Hovered or picked (`.live`, set by the first run), it sways and its flowers
// breathe. Nothing moves with reduced motion.
defineProps<{ level: keyof typeof LEVEL_BOUGHS }>()

const ink = `bough-ink-${useId()}`
/** A blossom's five petals, as turns about its centre. */
const PETALS = [14, 86, 158, 230, 302]
</script>

<template>
  <svg
    class="bough"
    :viewBox="`0 0 ${BOUGH_BOX[0]} ${BOUGH_BOX[1]}`"
    aria-hidden="true"
    focusable="false"
  >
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
    </defs>
    <g class="sway">
      <g class="wood" :filter="`url(#${ink})`">
        <path v-for="(d, i) in LEVEL_BOUGHS[level].wood" :key="i" :d="d" />
      </g>
      <g class="bloom">
        <g
          v-for="([x, y, r], i) in LEVEL_BOUGHS[level].blossoms"
          :key="i"
          :transform="`translate(${x} ${y})`"
        >
          <g class="flower" :style="{ '--k': i }">
            <circle
              v-for="turn in PETALS"
              :key="turn"
              :r="r * 0.52"
              :cy="-r * 0.56"
              :transform="`rotate(${turn})`"
            />
            <circle class="heart" :r="r * 0.2" />
          </g>
        </g>
        <circle
          v-for="([x, y, r], i) in LEVEL_BOUGHS[level].buds"
          :key="`b${i}`"
          class="bud"
          :style="{ '--k': i }"
          :cx="x"
          :cy="y"
          :r="r"
        />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.bough {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}
.wood {
  fill: color-mix(in srgb, var(--ink) 86%, var(--sheet));
}
.bloom {
  fill: var(--vermilion);
}
.bloom .heart {
  fill: var(--sheet);
}

/* Growing: after the card has soaked in, the wood comes out from its foot (bottom left), then the
   buds and the flowers open one after another. */
.bough {
  --grow-at: calc(var(--lead, 0ms) + var(--i, 0) * var(--stagger, 70ms) + 250ms);
}
.wood {
  animation: bough-grow 1100ms var(--ease-out) var(--grow-at) backwards;
}
@keyframes bough-grow {
  from {
    clip-path: inset(100% 100% 0 0);
  }
  to {
    clip-path: inset(0 0 0 0);
  }
}
.flower,
.bud {
  transform-box: fill-box;
  transform-origin: center;
  animation: bough-open 520ms var(--ease-out) backwards;
  animation-delay: calc(var(--grow-at) + 700ms + var(--k) * 110ms);
}
.bud {
  animation-delay: calc(var(--grow-at) + 550ms + var(--k) * 140ms);
}
@keyframes bough-open {
  from {
    scale: 0;
    rotate: -40deg;
    opacity: 0;
  }
}
/* Alive: hovered or picked, the bough sways from its foot and its flowers breathe. */
.sway {
  transform-box: fill-box;
  transform-origin: 0% 100%;
}
.bough.live .sway {
  animation: bough-sway 3.2s var(--ease) infinite alternate;
}
.bough.live .flower {
  animation: bough-breathe 2.4s var(--ease) infinite alternate;
  animation-delay: calc(var(--k) * -380ms);
}
@keyframes bough-sway {
  from {
    rotate: -1.2deg;
  }
  to {
    rotate: 1.4deg;
  }
}
@keyframes bough-breathe {
  from {
    scale: 0.92;
  }
  to {
    scale: 1.08;
  }
}
@media (prefers-reduced-motion: reduce) {
  .wood,
  .flower,
  .bud,
  .bough.live .sway,
  .bough.live .flower {
    animation: none;
  }
}
</style>
