<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { stillMotion } from '../../motion'

// A count in the Prose view that moves when it changes: the old value slides out and the new one
// in, downwards when it drops and upwards when it grows. With `rise`, it counts up from zero when
// it first shows (the report reading in). Reduced motion: the
// value just changes.
// While it moves, the old value is hidden from screen readers; `data-value` holds the number.
const props = defineProps<{
  value: number
  /** The value as shown; the number itself when left out. */
  text?: string
  /** Count up from zero on first show. */
  rise?: boolean
  format?: (n: number) => string
}>()

const shown = (n: number) => props.format?.(n) ?? String(n)
const label = () => props.text ?? shown(props.value)

const now = ref(label())
const was = ref<string | null>(null)
const down = ref(true)
const run = ref(0)
let timer: ReturnType<typeof setTimeout> | undefined
let frame = 0

watch(
  () => [props.value, label()] as const,
  ([v, text], [old, oldText]) => {
    if (text === oldText) return
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    if (stillMotion()) {
      now.value = text
      was.value = null
      return
    }
    down.value = v < old
    was.value = now.value
    now.value = text
    run.value++
    timer = setTimeout(() => (was.value = null), 360)
  },
)

onMounted(() => {
  if (!props.rise || stillMotion() || props.text !== undefined || props.value < 2) return
  const to = props.value
  const start = performance.now()
  const tick = (t: number) => {
    const k = Math.min(1, (t - start) / 600)
    now.value = shown(Math.round(to * (1 - (1 - k) ** 3)))
    if (k < 1) frame = requestAnimationFrame(tick)
  }
  now.value = shown(0)
  frame = requestAnimationFrame(tick)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  cancelAnimationFrame(frame)
})
</script>

<template>
  <span class="rolling" :class="{ down }" :data-value="value"
    ><span v-if="was !== null" :key="`was-${run}`" class="leave" aria-hidden="true">{{ was }}</span
    ><span :key="`now-${run}`" :class="{ enter: was !== null }">{{ now }}</span></span
  >
</template>

<style scoped>
.rolling {
  display: inline-grid;
  overflow: hidden;
  vertical-align: bottom;
  font-variant-numeric: tabular-nums;
}
.rolling > span {
  grid-area: 1 / 1;
}
.leave {
  animation: roll-leave-up 320ms cubic-bezier(0.3, 0.7, 0.2, 1) forwards;
}
.enter {
  animation: roll-enter-up 320ms cubic-bezier(0.3, 0.7, 0.2, 1);
}
.down .leave {
  animation-name: roll-leave-down;
}
.down .enter {
  animation-name: roll-enter-down;
}
@keyframes roll-leave-down {
  to {
    transform: translateY(75%);
    opacity: 0;
  }
}
@keyframes roll-enter-down {
  from {
    transform: translateY(-75%);
    opacity: 0;
  }
}
@keyframes roll-leave-up {
  to {
    transform: translateY(-75%);
    opacity: 0;
  }
}
@keyframes roll-enter-up {
  from {
    transform: translateY(75%);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .leave {
    display: none;
  }
  .enter {
    animation: none;
  }
}
</style>
