<script setup lang="ts">
import { computed } from 'vue'
import { itemDrag } from '../../drop/itemDrag'

// Beside the pointer while a scene, chapter or passage is dragged out of Write: what a drop where
// it is would do ("Move to Lore", "Hold to open the Notebook"), and a + while Alt makes it a copy.
// The card under the pointer is a picture the system took at the start, so what changes is here.
const shown = computed(() => itemDrag.active && !!itemDrag.item)
const style = computed(() => ({
  transform: `translate(${itemDrag.x + 18}px, ${itemDrag.y + 26}px)`,
}))
</script>

<template>
  <div v-if="shown" class="drag-hint" :style="style" aria-hidden="true" data-testid="drag-hint">
    <span v-if="itemDrag.copy" class="plus" data-testid="drag-copy">+</span>
    <Transition name="hint">
      <span v-if="itemDrag.hint" :key="itemDrag.hint" class="say">{{ itemDrag.hint }}</span>
    </Transition>
  </div>
</template>

<style scoped>
.drag-hint {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 1002;
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.plus {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--focus);
  color: var(--sheet);
  font: 600 13px/1 var(--font-sans);
  animation: pop 300ms var(--ease, ease) both;
}
.say {
  padding: 3px 8px;
  border-radius: var(--radius-sm, 4px);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
}
.hint-enter-active {
  transition: opacity 120ms ease;
}
.hint-enter-from {
  opacity: 0;
}
@keyframes pop {
  from {
    transform: scale(0.4);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .plus {
    animation: none;
  }
}
</style>

<style>
/* The card the system shows under the pointer, drawn once at dragstart (itemDrag.ts). It is put
   on the page for that moment only, out of sight. */
.shiro-drag-card {
  position: fixed;
  top: -200px;
  left: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  max-width: 260px;
  padding: 7px 12px;
  border-radius: 8px;
  background: var(--sheet);
  color: var(--ink);
  box-shadow: 0 0 0 1px var(--line);
  font: var(--type-ui-label);
  white-space: nowrap;
}
.shiro-drag-card .title {
  overflow: hidden;
  text-overflow: ellipsis;
}
.shiro-drag-card .kind {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.shiro-drag-card.passage {
  white-space: normal;
  font: italic 14px/1.5 var(--font-serif);
}
.shiro-drag-card.passage .kind {
  display: none;
}

/* A rail icon the dragged item rests on (itemSpring.ts): a ring fills round it, then it opens. */
@property --spring {
  syntax: '<percentage>';
  inherits: false;
  initial-value: 0%;
}
[data-spring] {
  position: relative;
}
[data-spring][data-holding]::after {
  content: '';
  position: absolute;
  inset: -2px;
  padding: 2px;
  border-radius: 16px;
  background: conic-gradient(var(--focus) var(--spring), transparent 0);
  -webkit-mask:
    linear-gradient(black 0 0) content-box,
    linear-gradient(black 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  animation: spring-fill 700ms linear forwards;
  pointer-events: none;
}
@keyframes spring-fill {
  to {
    --spring: 100%;
  }
}
</style>
