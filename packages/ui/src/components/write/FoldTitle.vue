<script setup lang="ts">
import { ChevronDown, ChevronRight } from 'lucide-vue-next'

// The title of a part of the drawer's Notes, which folds it: a chevron, then the title. The count
// or anything else beside it comes in the parent's header, after it.
defineProps<{ id: string; title: string; folded: boolean }>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <h3 :id="id" class="fold-title">
    <button
      type="button"
      class="fold"
      :aria-expanded="!folded"
      data-testid="part-fold"
      @click="$emit('toggle')"
    >
      <ChevronRight v-if="folded" :size="14" :stroke-width="1.8" aria-hidden="true" />
      <ChevronDown v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ title }}</span>
    </button>
  </h3>
</template>

<style scoped>
.fold-title {
  margin: 0;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.fold {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  margin-left: -6px;
  padding: 0 6px 0 2px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.fold svg {
  color: var(--ink-faint);
}
.fold:hover {
  color: var(--ink);
  background: var(--hover);
}
.fold:focus-visible {
  outline: 2px solid var(--focus);
}
</style>
