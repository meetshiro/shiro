<script setup lang="ts">
import type { SetupQuestion } from '@shiro/core'
import { computed, useId } from 'vue'

/**
 * A choice question's answers as cards, one picked: the setup screen's (docs/templates, "Setup
 * screens"), and the sheet a scene, chapter, entry or note template opens when it asks
 * (docs/templates/README.md, “Questions when an item is made”). `labelledby` is the id of the
 * question's own line.
 */
const props = defineProps<{
  q: SetupQuestion
  /** The picked choice's id; empty for none shown picked. */
  picked: string
  labelledby: string
  /** Each card's test id is `<testid>-<choice id>`. */
  testid: string
  /**
   * One answer a row, each with its number key (the setup screen's one question at a time): any
   * count and any length of answer line up on one edge.
   */
  rows?: boolean
  /**
   * The first run's cards (With AI's questions, round 3 pick 2A): side by side, each with a small
   * ink sprig over its answer, centred. Over four answers they go back to rows.
   */
  pictured?: boolean
}>()
const emit = defineEmits<{ pick: [id: string] }>()
const ink = `sprig-ink-${useId()}`
/**
 * A sprig a card, each its own (they say nothing of the answer, only that it is one): the stroke,
 * then its blossoms and buds, in the first run's ink and vermilion, in a box 60 by 36.
 */
const SPRIGS: { wood: string; flowers: [number, number][]; buds: [number, number][] }[] = [
  { wood: 'M8 32 C 20 22, 30 16, 52 7', flowers: [[52, 7]], buds: [[30, 17]] },
  {
    wood: 'M6 32 C 20 23, 34 15, 54 10 M28 21 C 26 13, 30 8, 35 4',
    flowers: [[35, 4]],
    buds: [[54, 10]],
  },
  {
    wood: 'M5 30 C 18 30, 30 22, 42 12 M30 22 C 38 24, 46 26, 56 24',
    flowers: [
      [42, 12],
      [56, 24],
    ],
    buds: [],
  },
  {
    wood: 'M10 34 C 16 24, 22 16, 34 10 C 42 6, 48 6, 55 8 M22 17 C 16 12, 12 9, 7 8',
    flowers: [[55, 8]],
    buds: [
      [7, 8],
      [36, 9],
    ],
  },
]
const sprig = (i: number) => SPRIGS[i % SPRIGS.length]!
const PETALS = [14, 86, 158, 230, 302]
/** Pictured, with room for them: four answers or fewer, none with a long line. */
const across = computed(
  () =>
    !!props.pictured &&
    props.q.choices.length <= 4 &&
    props.q.choices.every((c) => (c.description?.length ?? 0) <= 90),
)

/** Arrows move along the answers, Home and End go to the ends, as in any radio group. */
function arrows(e: KeyboardEvent) {
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=radio]')]
  const i = all.indexOf(e.target as HTMLElement)
  if (i < 0) return
  const to =
    e.key === 'ArrowDown' || e.key === 'ArrowRight'
      ? (i + 1) % all.length
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
        ? (i - 1 + all.length) % all.length
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? all.length - 1
            : -1
  if (to < 0) return
  e.preventDefault()
  all[to]?.focus()
}
</script>

<template>
  <div
    class="choices"
    :class="{ many: q.choices.length > 5, rows: rows && !across, across }"
    role="radiogroup"
    :aria-labelledby="labelledby"
    @keydown="arrows"
  >
    <svg v-if="across" class="defs" aria-hidden="true" focusable="false">
      <filter :id="ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.4" numOctaves="2" seed="7" result="n" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale="1.2"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </svg>
    <button
      v-for="c in q.choices"
      :key="c.id"
      type="button"
      role="radio"
      class="choice"
      :aria-checked="picked === c.id"
      :data-testid="`${testid}-${c.id}`"
      @click="emit('pick', c.id)"
    >
      <svg v-if="across" class="sprig" viewBox="0 0 60 36" aria-hidden="true" focusable="false">
        <path class="wood" :d="sprig(q.choices.indexOf(c)).wood" :filter="`url(#${ink})`" />
        <g
          v-for="([x, y], k) in sprig(q.choices.indexOf(c)).flowers"
          :key="`f${k}`"
          class="flower"
          :transform="`translate(${x} ${y})`"
        >
          <circle
            v-for="turn in PETALS"
            :key="turn"
            r="1.9"
            cy="-2"
            :transform="`rotate(${turn})`"
          />
          <circle class="heart" r="0.8" />
        </g>
        <circle
          v-for="([x, y], k) in sprig(q.choices.indexOf(c)).buds"
          :key="`b${k}`"
          class="bud"
          :cx="x"
          :cy="y"
          r="1.6"
        />
      </svg>
      <span v-if="rows && !across" class="key" aria-hidden="true">{{
        q.choices.indexOf(c) < 9 ? q.choices.indexOf(c) + 1 : ''
      }}</span>
      <span class="choice-text">
        <span class="choice-name">{{ c.label }}</span>
        <span v-if="c.description" class="choice-line">{{ c.description }}</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: var(--space-2);
}
.choices.many {
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
}
.choice {
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  background: var(--lift);
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  padding: var(--space-2) var(--space-3);
  cursor: pointer;
}
.choice:hover {
  border-color: var(--field-edge-hover);
}
.choice[aria-checked='true'] {
  border-color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--ink);
}
.choice-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
/* One a row, its number key at the start. */
.choices.rows {
  grid-template-columns: minmax(0, 1fr);
}
.rows .choice {
  flex-direction: row;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
}
.key {
  flex: none;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--line-strong);
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
}
.rows .choice[aria-checked='true'] .key {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--sheet);
}
.choice-name {
  font: var(--type-ui-body-strong);
}
.choice-line {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* Pictured: the first run's cards, side by side, a sprig over each answer, centred. */
.defs {
  position: absolute;
  width: 0;
  height: 0;
}
.choices.across {
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: var(--space-3);
}
.across .choice {
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4) var(--space-3) var(--space-3);
  border-radius: var(--radius-card, 12px);
  text-align: center;
  transition:
    border-color 0.15s,
    transform 0.2s var(--ease-out, ease-out);
}
.across .choice:hover {
  transform: translateY(-1px);
}
.across .choice-text {
  align-items: center;
}
.across .choice-name {
  font: var(--type-ui-body);
  font-weight: 500;
}
.sprig {
  width: 60px;
  height: 36px;
  overflow: visible;
}
.sprig .wood {
  fill: none;
  stroke: color-mix(in srgb, var(--ink) 86%, var(--sheet));
  stroke-width: 2.2;
  stroke-linecap: round;
}
.sprig .flower,
.sprig .bud {
  fill: var(--vermilion);
}
.sprig .heart {
  fill: var(--sheet);
}
.across .choice[aria-checked='true'] .sprig .flower {
  transform-box: fill-box;
  transform-origin: center;
  animation: sprig-open 0.4s var(--ease-out, ease-out);
}
@keyframes sprig-open {
  from {
    scale: 0.4;
  }
}
@media (prefers-reduced-motion: reduce) {
  .across .choice,
  .across .choice[aria-checked='true'] .sprig .flower {
    transition: none;
    animation: none;
  }
}
</style>
