<script setup lang="ts" generic="T extends string">
import { nextTick, useTemplateRef } from 'vue'

/**
 * A quiet filter as words in a row, the one in use underlined: Home's All · Fiction · Non-fiction
 * over the projects, the template shelf's over its books. A radio group: the arrows, Home and End
 * move along it and pick, as they do on any row of choices. `apart` sets one choice off from the
 * rest, such as All, which is no filter at all, before the kinds it would filter by.
 */
const props = defineProps<{ options: { id: T; label: string }[]; label: string; apart?: T }>()
const model = defineModel<T>({ required: true })
const row = useTemplateRef<HTMLDivElement>('row')

function onKey(e: KeyboardEvent) {
  const n = props.options.length
  const i = props.options.findIndex((o) => o.id === model.value)
  const to =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? (i + 1) % n
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? (i - 1 + n) % n
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? n - 1
            : -1
  if (to < 0) return
  e.preventDefault()
  model.value = props.options[to]!.id
  void nextTick(() => row.value?.querySelectorAll<HTMLElement>('button')[to]?.focus())
}
</script>

<template>
  <div ref="row" class="text-filters" role="radiogroup" :aria-label="label" @keydown="onKey">
    <button
      v-for="o in options"
      :key="o.id"
      type="button"
      role="radio"
      :aria-checked="model === o.id"
      :tabindex="model === o.id ? 0 : -1"
      :data-filter="o.id"
      :class="{ on: model === o.id, apart: apart === o.id }"
      @click="model = o.id"
    >
      {{ o.label }}
    </button>
  </div>
</template>

<style scoped>
.text-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
}
.text-filters button {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink-faint);
  font: var(--type-ui-body);
  white-space: nowrap;
  cursor: pointer;
}
.text-filters button.apart::after {
  content: '';
  display: inline-block;
  vertical-align: middle;
  margin: -2px 0 0 18px;
  width: 1px;
  height: 12px;
  background: var(--line-strong);
}
/* By touch, each filter takes a finger's height and the gap to its neighbours (a layer before it,
   as the divider is after it). */
@media (pointer: coarse) {
  .text-filters button {
    position: relative;
  }
  .text-filters button::before {
    content: '';
    position: absolute;
    top: 50%;
    left: -9px;
    right: -9px;
    height: var(--touch-target);
    transform: translateY(-50%);
  }
}
.text-filters button:hover {
  color: var(--ink);
}
.text-filters button.on {
  color: var(--ink);
  font-weight: 500;
  text-decoration: underline;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 6px;
}
.text-filters button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 4px;
  border-radius: 2px;
}
</style>
