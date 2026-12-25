<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

// A lens's outline over its page, where it does not fit beside it: a sheet from below on a phone, a
// panel from the left on a tablet. Its name and a close button on top, the outline under them
// filling the rest and scrolling on its own. Write's chapter outline and the Notebook's outline both
// open in it, from the place named at the header's left end (PlaceButton). Esc, the close button
// or a tap on the scrim put it away; the lens closes it once something in it is picked.
defineProps<{ title: string; testid?: string }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()

// Esc puts the sheet away, wherever the focus is.
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) {
    e.stopPropagation()
    open.value = false
  }
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport v-if="open" to="body">
    <div class="outline-scrim" @click="open = false" />
    <div class="outline-sheet" role="dialog" :aria-label="title" :data-testid="testid">
      <div class="head">
        <span class="title">{{ title }}</span>
        <button type="button" class="close" :aria-label="t('inspect.close')" @click="open = false">
          <X :size="18" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <slot />
    </div>
  </Teleport>
</template>

<style scoped>
.outline-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: var(--scrim);
}
.outline-sheet {
  position: fixed;
  z-index: 61;
  top: calc(var(--desk-gap) + env(safe-area-inset-top, 0px));
  bottom: calc(var(--desk-gap) + env(safe-area-inset-bottom, 0px));
  left: calc(var(--desk-gap) + env(safe-area-inset-left, 0px));
  width: min(360px, calc(100 * var(--vw) - 2 * var(--desk-gap)));
  display: flex;
  flex-direction: column;
  padding: 8px 8px 12px;
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  animation: sheet-in var(--dur-drawer) var(--ease-out);
}
@keyframes sheet-in {
  from {
    opacity: 0;
    translate: -12px 0;
  }
}
.head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 0 12px;
  min-height: var(--touch-target);
}
.title {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.close {
  display: grid;
  place-items: center;
  width: var(--touch-target);
  height: var(--touch-target);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
/* The outline takes the room under the head and scrolls inside it. */
.outline-sheet > :slotted(*) {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
}
@media (max-width: 699px) {
  .outline-sheet {
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    width: auto;
    height: 75%;
    padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
    animation-name: sheet-up;
  }
  @keyframes sheet-up {
    from {
      translate: 0 40px;
      opacity: 0;
    }
  }
}
@media (prefers-reduced-motion: reduce) {
  .outline-sheet {
    animation: none;
  }
}
</style>
