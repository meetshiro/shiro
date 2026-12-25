<script setup lang="ts">
import { LIGHT_MS, type SealLight } from './sealLights'

// The lights going into the Practice Deck's seal (aimLights): one for each checklist line just
// done, and all seven at the reveal. Laid over the thing that holds the slots and the box, which is
// positioned; never takes a click.
defineProps<{ lights: SealLight[] }>()
const duration = `${LIGHT_MS}ms`
</script>

<template>
  <span v-if="lights.length" class="seal-lights" aria-hidden="true">
    <i v-for="(l, i) in lights" :key="i" :style="l" />
  </span>
</template>

<style scoped>
.seal-lights {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}
/* Each rises from its slot, arcs over and goes into the seal. */
.seal-lights i {
  position: absolute;
  left: 0;
  top: 0;
  width: 6px;
  height: 6px;
  margin: -3px;
  border-radius: 50%;
  background: var(--gift-spark);
  box-shadow: 0 0 10px var(--gift-spark);
  opacity: 0;
  animation: light v-bind(duration) cubic-bezier(0.45, 0, 0.4, 1) both;
}
@keyframes light {
  0% {
    opacity: 0;
    transform: translate(var(--x0), var(--y0)) scale(0.5);
  }
  15% {
    opacity: 1;
    transform: translate(var(--x0), calc(var(--y0) - 8px)) scale(1);
  }
  60% {
    opacity: 1;
    transform: translate(var(--mx), var(--my)) scale(1);
  }
  85% {
    opacity: 0.9;
  }
  /* Gone into the seal. */
  100% {
    opacity: 0;
    transform: translate(var(--x1), var(--y1)) scale(0.3);
  }
}
@media (prefers-reduced-motion: reduce) {
  .seal-lights {
    display: none;
  }
}
</style>
