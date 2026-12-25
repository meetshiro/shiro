<script setup lang="ts">
import { computed } from 'vue'
import { statusTone } from '../../composables/statusSteps'

// How far something has come through the book's statuses, as one small circle: dotted at the
// first status (nothing begun), a slice per step after it, full with a tick at the last. Its
// colour is the step's tone (statusTone): grey, ochre on the way, moss when done.
const props = withDefaults(
  defineProps<{
    /** The step reached: 0 is the first status, `total - 1` the last. */
    step: number
    total: number
    size?: number
  }>(),
  { size: 13 },
)

const c = computed(() => props.size / 2)
const r = computed(() => props.size / 2 - 1.2)
const frac = computed(() =>
  props.total > 1 ? Math.min(1, Math.max(0, props.step / (props.total - 1))) : 0,
)
const color = computed(() => statusTone(Math.max(0, props.step), props.total))
/** The filled slice, from twelve o'clock clockwise. */
const slice = computed(() => {
  const f = frac.value
  if (f <= 0 || f >= 1) return ''
  const ri = r.value - 2
  const a = f * 2 * Math.PI
  const x = c.value + ri * Math.sin(a)
  const y = c.value - ri * Math.cos(a)
  return `M${c.value} ${c.value} L${c.value} ${c.value - ri} A${ri} ${ri} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`
})
const tick = computed(() => `M${c.value - 2.6} ${c.value + 0.1} l1.8 1.8 l3.2 -3.4`)
</script>

<template>
  <svg
    class="status-ring"
    :width="size"
    :height="size"
    :viewBox="`0 0 ${size} ${size}`"
    aria-hidden="true"
  >
    <circle
      :cx="c"
      :cy="c"
      :r="r"
      fill="none"
      :stroke="color"
      stroke-width="1.2"
      :stroke-dasharray="frac === 0 ? '1.6 1.6' : undefined"
    />
    <template v-if="frac >= 1">
      <circle :cx="c" :cy="c" :r="r" :fill="color" />
      <path
        :d="tick"
        stroke="var(--sheet)"
        stroke-width="1.4"
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </template>
    <path v-else-if="slice" :d="slice" :fill="color" />
  </svg>
</template>

<style scoped>
.status-ring {
  flex: none;
  display: block;
}
</style>
