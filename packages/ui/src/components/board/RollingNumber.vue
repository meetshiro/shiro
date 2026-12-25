<script setup lang="ts">
import { ref, watch } from 'vue'

// A number that rolls to its new value, as a counter does: up when it grows, down when it shrinks.
// The Board's scene numbers use it, so the cards a moving card passes renumber as it goes
// (docs/board, "Moving cards"). With reduced motion it changes in place.
const props = defineProps<{ value: number }>()
const dir = ref<'up' | 'down'>('up')
watch(
  () => props.value,
  (v, old) => (dir.value = v >= old ? 'up' : 'down'),
  { flush: 'sync' },
)
</script>

<template>
  <span class="roll"
    ><Transition :name="`roll-${dir}`"
      ><span :key="value" class="roll-n">{{ value }}</span></Transition
    ></span
  >
</template>

<style scoped>
/* Both numbers share one cell while they pass, so the width holds. */
.roll {
  display: inline-grid;
  overflow: hidden;
  vertical-align: bottom;
}
.roll-n {
  grid-area: 1 / 1;
}
.roll-up-enter-active,
.roll-up-leave-active,
.roll-down-enter-active,
.roll-down-leave-active {
  transition:
    transform var(--dur-slide) var(--ease),
    opacity var(--dur-slide) var(--ease);
}
.roll-up-enter-from,
.roll-down-leave-to {
  transform: translateY(70%);
  opacity: 0;
}
.roll-up-leave-to,
.roll-down-enter-from {
  transform: translateY(-70%);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .roll-up-enter-from,
  .roll-up-leave-to,
  .roll-down-enter-from,
  .roll-down-leave-to {
    transform: none;
  }
}
</style>
