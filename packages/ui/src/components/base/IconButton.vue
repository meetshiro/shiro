<script setup lang="ts">
import { useTooltip } from '../../composables/useTooltip'
import Tooltip from './Tooltip.vue'

// A square, quiet button holding only an icon. Always has an accessible name and a tooltip: the
// shared one (Tooltip.vue), not the browser's `title`, which waits long and may not show at all.
withDefaults(defineProps<{ label: string; size?: number; pressed?: boolean }>(), { size: 32 })
const tip = useTooltip()
</script>

<template>
  <button
    type="button"
    class="icon-button"
    :aria-label="label"
    :aria-pressed="pressed"
    :style="{ width: `${size}px`, height: `${size}px` }"
    v-on="tip.on"
  >
    <slot />
    <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="label" />
  </button>
</template>

<style scoped>
.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  flex: none;
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.icon-button:hover {
  background: var(--hover);
  color: var(--ink);
}
/* By touch it takes a finger a little around it: in height all the way, in width up to half the gap to
   its neighbour, as these sit side by side. A place that wants more puts .tap on it. */
@media (pointer: coarse) {
  :where(.icon-button) {
    position: relative;
  }
  .icon-button:not(.tap, .tap-tall, .tap-wide)::after {
    content: '';
    position: absolute;
    inset: 50% auto auto 50%;
    width: max(100%, 36px);
    height: max(100%, var(--touch-target));
    transform: translate(-50%, -50%);
  }
}
</style>
