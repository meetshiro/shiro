<script setup lang="ts">
import { ChevronDown, ChevronRight } from 'lucide-vue-next'

// Where a lens's outline does not fit beside its page, what the page shows is named at the left end
// of the header ("Chapter 1 › Salt Flats" in Write, "Characters › Nadia" in the Notebook) and opens
// the outline as a sheet over it (OutlineSheet). A phone's one line has room for the name only.
// It fades in as the outline beside the page fades out, and back.
defineProps<{
  shown: boolean
  open: boolean
  /** What holds the page: the chapter, the folder. Left out on a phone. */
  parent?: string
  name: string
  label: string
  testid?: string
}>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <Transition name="place">
    <button
      v-if="shown"
      type="button"
      class="place tap-tall"
      :aria-label="label"
      :aria-expanded="open"
      aria-haspopup="dialog"
      :data-testid="testid"
      @click="$emit('toggle')"
    >
      <span v-if="parent" class="parent">{{ parent }}</span>
      <ChevronRight v-if="parent" :size="12" :stroke-width="1.8" aria-hidden="true" />
      <span class="name">{{ name }}</span>
      <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </Transition>
</template>

<style scoped>
.place {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.place:hover,
.place[aria-expanded='true'] {
  background: var(--hover);
  color: var(--ink);
}
.place:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.place-enter-active,
.place-leave-active {
  transition: opacity var(--dur-drawer) var(--ease);
}
.place-enter-from,
.place-leave-to {
  opacity: 0;
}
.parent {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.name {
  flex: 0 1 auto;
  min-width: 2em;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--ink);
}
.place svg {
  flex: none;
}
@media (max-width: 699px) {
  .parent,
  .parent + svg {
    display: none;
  }
  .place {
    padding: 0 6px;
    font: var(--type-ui-body-strong);
  }
}
</style>
