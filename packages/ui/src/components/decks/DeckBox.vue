<script setup lang="ts">
import type { DeckPack } from '@shiro/core'
import { computed } from 'vue'
import { useDecksStore } from '../../stores/decks'
import { deckVars } from './deckStyle'

// A deck's box standing on the shelf (docs/decks.md): its face, a spine in the deck's ink with the
// title, and its top. Three faces of one box, none of them in the same plane.
const props = withDefaults(defineProps<{ deck: DeckPack; width?: number }>(), { width: 112 })
const decks = useDecksStore()
const edition = computed(() => decks.edition(props.deck))
const face = computed(() => decks.url(edition.value.box))
const depth = computed(() => Math.round(props.width * 0.32))
const height = computed(() => Math.round((props.width * 120) / 70))
const vars = computed(() => ({
  ...deckVars(props.deck),
  '--w': `${props.width}px`,
  '--h': `${height.value}px`,
  '--d': `${depth.value}px`,
}))
</script>

<template>
  <span class="deck-box" :style="vars" aria-hidden="true">
    <span class="shade" />
    <span class="cube">
      <span class="face">
        <img v-if="face" :src="face" alt="" draggable="false" />
      </span>
      <span class="spine">
        <span>{{ edition.title }}</span>
      </span>
      <span class="top" />
    </span>
  </span>
</template>

<style scoped>
.deck-box {
  position: relative;
  display: block;
  width: var(--w);
  height: var(--h);
  perspective: 900px;
}
.cube {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  transform: rotateX(-7deg) rotateY(24deg);
  transition: transform 350ms var(--ease);
}
.cube > span {
  position: absolute;
  backface-visibility: hidden;
}
.face {
  inset: 0;
  transform: translateZ(calc(var(--d) / 2));
  border-radius: 2px;
  overflow: hidden;
  background: var(--deck-night);
}
.face img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.spine {
  top: 0;
  left: calc(50% - var(--d) / 2);
  width: var(--d);
  height: 100%;
  transform: rotateY(-90deg) translateZ(calc(var(--w) / 2));
  background: var(--deck-ink);
  display: grid;
  place-items: center;
  color: var(--focus-dusk-ink);
}
.spine span {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font: 500 12px/1 var(--font-serif);
  letter-spacing: 0.04em;
  white-space: nowrap;
  opacity: 0.85;
}
.top {
  left: 0;
  top: calc(50% - var(--d) / 2);
  width: 100%;
  height: var(--d);
  transform: rotateX(90deg) translateZ(calc(var(--h) / 2));
  background: color-mix(in srgb, var(--deck-ink) 75%, var(--focus-dusk-ink));
}
.shade {
  position: absolute;
  left: -24%;
  right: -4%;
  bottom: -9px;
  height: 18px;
  border-radius: 50%;
  background: radial-gradient(closest-side, var(--veil), transparent);
}
:global(.deck-shelf-item:hover) .cube,
:global(.deck-shelf-item:focus-visible) .cube {
  transform: rotateX(-9deg) rotateY(14deg) translateY(-6px);
}
@media (prefers-reduced-motion: reduce) {
  .cube {
    transition: none;
  }
}
</style>
