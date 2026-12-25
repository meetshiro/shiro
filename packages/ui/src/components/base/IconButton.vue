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
</style>
