<script setup lang="ts" generic="T extends string | number">
import { ChevronsUpDown } from 'lucide-vue-next'
import { computed } from 'vue'

// One option of the Write bar, set from the keyboard without opening anything: the arrows step
// through the values, Enter writes, a click or Space takes the next value.
const props = defineProps<{ options: { value: T; label: string }[]; label: string }>()
const model = defineModel<T>({ required: true })
const emit = defineEmits<{ submit: [] }>()

const index = computed(() =>
  Math.max(
    0,
    props.options.findIndex((o) => o.value === model.value),
  ),
)
function go(i: number) {
  const n = props.options.length
  if (n) model.value = props.options[(i + n) % n]!.value
}
function onKey(e: KeyboardEvent) {
  const last = props.options.length - 1
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') go(index.value + 1)
  else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') go(index.value - 1)
  else if (e.key === 'Home') go(0)
  else if (e.key === 'End') go(last)
  else if (e.key === 'Enter') emit('submit')
  else return
  e.preventDefault()
}
</script>

<template>
  <button
    type="button"
    class="stepper"
    role="spinbutton"
    :aria-label="label"
    :aria-valuenow="index"
    :aria-valuemin="0"
    :aria-valuemax="options.length - 1"
    :aria-valuetext="options[index]?.label"
    @click="go(index + 1)"
    @keydown="onKey"
  >
    {{ options[index]?.label }}
    <ChevronsUpDown :size="14" :stroke-width="1.8" aria-hidden="true" />
  </button>
</template>

<style scoped>
.stepper {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
}
.stepper svg {
  color: var(--ink-faint);
}
</style>
