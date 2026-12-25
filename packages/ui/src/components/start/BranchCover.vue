<script setup lang="ts">
import { computed, useId } from 'vue'
import { BOUGH_BOX, LEVEL_BOUGHS } from '../onboarding/levelBoughs'

// With AI's cover (2026-12-03, round 3 pick 1D): a paper jacket with the first run's ink
// branch on it (the plum of the empty chat at its fullest, LevelBough's `pro`). It grows with the
// book: its flowers are buds until the book gets that far, all open once the draft is done. The book's name is printed on it at every stage, the pen name under it;
// never the book's kind (round 1: "it should feel like a real cover").
const props = defineProps<{
  /** The book's name. */
  title?: string
  /** The book's pen name, if it has one. */
  author?: string
  /** How far the book has come, 0 to 1. */
  grown: number
  width?: number
}>()

const ink = `cover-ink-${useId()}`
const PETALS = [14, 86, 158, 230, 302]
const bough = LEVEL_BOUGHS.pro
const [W, H] = BOUGH_BOX
const g = computed(() => Math.min(1, Math.max(0, props.grown)))
/** The flowers open in the order they were drawn: as many as the book has come. */
const open = computed(() => Math.round(g.value * bough.blossoms.length))
const flowers = computed(() =>
  bough.blossoms.map(([x, y, r], i) => ({ x, y, r, i, open: i < open.value })),
)
const buds = bough.buds
</script>

<template>
  <div
    class="branch-cover"
    :style="{ width: `${width ?? 160}px` }"
    data-testid="with-ai-cover"
    :data-open="open"
  >
    <span v-if="title" class="title">{{ title }}</span>
    <span v-if="author" class="author">{{ author }}</span>
    <svg class="art" :viewBox="`0 0 ${W} ${H}`" aria-hidden="true" focusable="false">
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
      <g class="wood" :filter="`url(#${ink})`">
        <path v-for="(d, i) in bough.wood" :key="i" :d="d" />
      </g>
      <g class="bloom">
        <g v-for="f in flowers" :key="f.i" :transform="`translate(${f.x} ${f.y})`">
          <g v-if="f.open" class="flower">
            <circle
              v-for="turn in PETALS"
              :key="turn"
              :r="f.r * 0.52"
              :cy="-f.r * 0.56"
              :transform="`rotate(${turn})`"
            />
            <circle class="heart" :r="f.r * 0.2" />
          </g>
          <circle v-else class="bud" :r="f.r * 0.36" />
        </g>
        <circle v-for="([x, y, r], i) in buds" :key="`b${i}`" class="bud" :cx="x" :cy="y" :r="r" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
/* A paper jacket on a closed book: a crease by the spine, a soft shadow under it. */
.branch-cover {
  position: relative;
  aspect-ratio: 2 / 3;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 14% 12% 0 16%;
  border-radius: 2px 6px 6px 2px;
  background: color-mix(in srgb, var(--sheet) 95%, var(--label-ochre) 5%);
  box-shadow:
    0 1px 1px rgb(0 0 0 / 0.14),
    0 14px 26px -14px rgb(0 0 0 / 0.42);
  overflow: hidden;
}
.branch-cover::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 8px;
  background: linear-gradient(
    90deg,
    rgb(0 0 0 / 0.16),
    rgb(255 255 255 / 0.12) 70%,
    rgb(0 0 0 / 0.06)
  );
  pointer-events: none;
}
.title {
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: 20px;
  line-height: 1.08;
  color: var(--ink);
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
  animation: printed 0.6s var(--ease-out, ease-out);
}
.author {
  font: var(--type-ui-caption);
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.art {
  position: absolute;
  left: -14%;
  bottom: 2%;
  width: 124%;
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
.flower {
  transform-box: fill-box;
  transform-origin: center;
  animation: open 0.52s var(--ease-out, ease-out);
}
@keyframes open {
  from {
    scale: 0;
    rotate: -40deg;
    opacity: 0;
  }
}
@keyframes printed {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .flower,
  .title {
    animation: none;
  }
}
</style>
