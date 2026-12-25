<script setup lang="ts" generic="I extends string">
import { nextTick, useTemplateRef, type Component } from 'vue'

// A grid of icons to pick one from, as a radio group: a template's shelf icon, an AI Setup's.
// `none` adds a first choice for no icon at all. Arrows move between icons and pick them. The
// picked icon gives one small spring, so the choice is felt as well as seen.
const model = defineModel<I | null>({ required: true })
const props = defineProps<{
  icons: readonly I[]
  components: Record<I, Component>
  label: string
  /** The name of each icon, for its tooltip and screen readers. */
  nameOf: (icon: I) => string
  /** The label of a "no icon" choice; without it there is none. */
  none?: string
}>()

const grid = useTemplateRef<HTMLDivElement>('grid')
const choices = (): (I | null)[] => (props.none ? [null, ...props.icons] : [...props.icons])

function onKey(e: KeyboardEvent) {
  const step =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -1
        : 0
  if (!step) return
  e.preventDefault()
  const all = choices()
  const i = all.indexOf(model.value)
  const to = all[(i + step + all.length) % all.length] ?? null
  model.value = to
  void nextTick(() => grid.value?.querySelector<HTMLElement>(`[data-icon="${to ?? ''}"]`)?.focus())
}
const focusable = (i: I | null) =>
  model.value === i || (model.value === undefined && i === choices()[0]) ? 0 : -1
</script>

<template>
  <div ref="grid" class="icon-grid" role="radiogroup" :aria-label="label" @keydown="onKey">
    <button
      v-if="none"
      type="button"
      role="radio"
      class="icon none"
      :aria-checked="model === null"
      :aria-label="none"
      :title="none"
      :tabindex="focusable(null)"
      data-icon=""
      @click="model = null"
    >
      {{ none }}
    </button>
    <button
      v-for="i in icons"
      :key="i"
      type="button"
      role="radio"
      class="icon"
      :aria-checked="model === i"
      :aria-label="nameOf(i)"
      :title="nameOf(i)"
      :tabindex="focusable(i)"
      :data-icon="i"
      @click="model = i"
    >
      <component :is="components[i]" :size="18" :stroke-width="1.6" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.icon-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-1);
}
.icon {
  display: inline-grid;
  place-items: center;
  min-width: 36px;
  height: 36px;
  padding: 0 var(--space-2);
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--paper);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
  transition:
    transform var(--dur-press) var(--ease-spring),
    border-color var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.icon:hover {
  color: var(--ink);
  transform: translateY(-1px);
}
.icon[aria-checked='true'] {
  border-color: var(--ink);
  background: var(--hover);
  color: var(--ink);
}
.icon[aria-checked='true'] svg {
  animation: icon-pick var(--dur-pop) var(--ease-spring);
}
.icon:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
@keyframes icon-pick {
  0% {
    transform: scale(0.7) rotate(-10deg);
  }
  60% {
    transform: scale(1.15) rotate(3deg);
  }
}
</style>
