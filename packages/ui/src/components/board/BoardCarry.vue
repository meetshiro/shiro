<script setup lang="ts">
import { CARRY_WIDTH } from '../../composables/useCardCarry'
import RollingNumber from './RollingNumber.vue'

// The card in hand while a Board card is dragged (docs/board, "Moving cards"): the scene's number,
// title and words, and under them where letting go would put it. Several cards carried together
// are a small fanned stack with their count. useCardCarry moves it; it is only a picture, so screen
// readers hear the move from the Board's live region instead.
defineProps<{
  title: string
  number: number | null
  words: string
  /** How many cards are carried. */
  count: number
  /** Where letting go puts it ("Lands as 23 in Ploy 41"), or why it cannot go there. */
  landing: string
  refused: boolean
  /** The colour of the chapter it would land in. */
  tint: string
  tone: string | null
}>()
</script>

<template>
  <div
    class="carry"
    :class="{ refused, stack: count > 1 }"
    :style="{ '--land': tint, width: `${CARRY_WIDTH}px` }"
    aria-hidden="true"
    data-testid="board-carry"
  >
    <div class="lift">
      <span v-if="count > 2" class="sheet two" />
      <span v-if="count > 1" class="sheet one" />
      <div class="face" :class="{ toned: !!tone }" :style="tone ? { '--tone': tone } : undefined">
        <span class="head">
          <span v-if="number !== null" class="num"><RollingNumber :value="number" /></span>
          <b class="name">{{ title }}</b>
          <span v-if="count > 1" class="count">{{ count }}</span>
          <span v-else-if="words" class="words">{{ words }}</span>
        </span>
        <span class="land">{{ landing }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.carry {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 60;
  pointer-events: none;
  will-change: transform;
}
/* It grows in from the card it was taken from, a little smaller, and settles under the pointer. */
.lift {
  position: relative;
  animation: carry-in var(--dur-slide) var(--ease-out);
}
@keyframes carry-in {
  from {
    transform: scale(0.92);
    opacity: 0;
  }
}
.face {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 14px 10px 16px;
  border-radius: 10px;
  background: var(--card);
  box-shadow:
    var(--shadow-float),
    0 0 0 1.5px var(--land);
  overflow: hidden;
  transition: box-shadow var(--dur-slide) var(--ease);
}
/* Colour by marks its left edge, as on the card. */
.face.toned::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 4px;
  background: var(--tone);
}
.head {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}
.num {
  flex: none;
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font: var(--type-ui-body-strong);
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.words {
  flex: none;
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.count {
  flex: none;
  min-width: 20px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--land);
  color: var(--sheet);
  font: var(--type-ui-caption);
  font-weight: 600;
  text-align: center;
}
.land {
  font: var(--type-ui-caption);
  color: color-mix(in srgb, var(--land) 80%, var(--ink));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color var(--dur-slide) var(--ease);
}
.refused .face {
  box-shadow:
    var(--shadow-float),
    0 0 0 1.5px var(--line-strong);
}
.refused .land {
  color: var(--ink-muted);
}
/* Cards carried with it, fanned behind. */
.sheet {
  position: absolute;
  inset: 0;
  border-radius: 10px;
  background: var(--card);
  box-shadow:
    var(--shadow-card),
    0 0 0 1px var(--line);
}
.sheet.one {
  transform: rotate(-3deg) translate(-3px, 3px);
}
.sheet.two {
  transform: rotate(-6deg) translate(-6px, 6px);
}
@media (prefers-reduced-motion: reduce) {
  .lift {
    animation: none;
  }
}
</style>
