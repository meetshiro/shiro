<script setup lang="ts">
import { computed } from 'vue'
import { MAKERS, makerName, makerOf, type Maker } from '../../settings/makers'

// The mark beside a model's name: its maker's mark in ink, the same on every list of models. A
// maker Shiro has no mark for shows its initial in an outlined square of the same size.
const props = defineProps<{
  maker?: string
  /** The model's ID or name, when the maker alone does not say. */
  model?: string
  size?: number
}>()
const id = computed(() => makerOf(props.maker, props.model))
const mark = computed<Maker | undefined>(() => (id.value ? MAKERS[id.value] : undefined))
const letter = computed(() =>
  makerName(id.value, props.maker)
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    .charAt(0)
    .toUpperCase(),
)
</script>

<template>
  <!-- eslint-disable vue/no-v-html -- the marks are bundled constants, never the writer's text -->
  <svg
    v-if="mark"
    class="mark"
    :width="size ?? 16"
    :height="size ?? 16"
    viewBox="0 0 24 24"
    fill="currentColor"
    :fill-rule="mark.evenodd ? 'evenodd' : undefined"
    aria-hidden="true"
    v-html="mark.svg"
  />
  <span v-else class="initial" :style="{ '--size': `${size ?? 16}px` }" aria-hidden="true">{{
    letter
  }}</span>
</template>

<style scoped>
.mark {
  flex: none;
  color: var(--ink);
}
.initial {
  display: inline-grid;
  place-items: center;
  flex: none;
  box-sizing: border-box;
  width: var(--size);
  height: var(--size);
  border: 1.3px solid currentColor;
  border-radius: calc(var(--size) / 3.4);
  color: var(--ink-muted);
  font: var(--type-ui-label);
  font-size: calc(var(--size) * 0.56);
  font-weight: 600;
  line-height: 1;
}
</style>
