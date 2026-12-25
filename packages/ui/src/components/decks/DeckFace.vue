<script setup lang="ts">
import type { DeckFile } from '@shiro/core'
import { computed } from 'vue'
import { useDecksStore } from '../../stores/decks'

// One face of a card, from this device (docs/decks.md). Until the file is here, a quiet card of
// the deck's own colour holds its place, so nothing jumps when it arrives. A `turned` face is a
// landscape card (a knot) drawn upright in the print files: shown turned back, to be read.
const props = defineProps<{ file?: DeckFile; alt: string; turned?: boolean }>()
const decks = useDecksStore()
const src = computed(() => decks.url(props.file))
</script>

<template>
  <span class="deck-face" :class="{ waiting: !src, turned }">
    <img v-if="src" :src="src" :alt="alt" draggable="false" />
    <span v-else class="sr-only">{{ alt }}</span>
  </span>
</template>

<style scoped>
.deck-face {
  position: relative;
  display: block;
  aspect-ratio: 70 / 120;
  border-radius: var(--deck-radius, 6px);
  overflow: hidden;
  background: color-mix(in srgb, var(--deck-glow, var(--rail)) 40%, var(--deck-night, var(--rail)));
}
.deck-face img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.turned {
  aspect-ratio: 120 / 70;
}
/* The picture is upright (70 by 120): its width is the box's height, turned a quarter back. */
.turned img {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(100% * 70 / 120);
  height: calc(100% * 120 / 70);
  transform: translate(-50%, -50%) rotate(-90deg);
}
.waiting {
  animation: deck-wait 1.6s var(--ease) infinite alternate;
}
@keyframes deck-wait {
  to {
    opacity: 0.6;
  }
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
@media (prefers-reduced-motion: reduce) {
  .waiting {
    animation: none;
  }
}
</style>
