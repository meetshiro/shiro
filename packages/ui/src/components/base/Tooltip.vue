<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { pageRect, pageWindow } from '../../uiZoom'

// The shared tooltip: a small inked card under (or over) the element it names. It shows the
// element's name, and can add a line on what it does and a line on what it holds. Pair it with
// useTooltip(), which handles the delay, focus and dismissal; see docs/design/README.md.
const props = defineProps<{
  id: string
  /** The element it points at; null hides it. */
  anchor: HTMLElement | null
  label: string
  /** What the element does, in one sentence. */
  hint?: string
  /** What is in it now ("3 notes"). */
  status?: string
}>()

const GAP = 6
const MARGIN = 8
const card = ref<HTMLElement | null>(null)
const pos = ref({ x: 0, y: 0, arrow: 0, above: false, ready: false })

async function place(moving: boolean) {
  const a = props.anchor
  // Moving from one element to the next keeps the card up; a fresh one fades in.
  if (!moving) pos.value.ready = false
  if (!a) return
  await nextTick()
  const c = card.value
  if (!c) return
  const r = pageRect(a)
  const w = c.offsetWidth
  const h = c.offsetHeight
  const { width: vw, height: vh } = pageWindow()
  const centre = r.left + r.width / 2
  const x = Math.min(Math.max(centre - w / 2, MARGIN), Math.max(MARGIN, vw - w - MARGIN))
  const above = r.bottom + GAP + h > vh - MARGIN && r.top - GAP - h >= MARGIN
  const y = above ? r.top - GAP - h : r.bottom + GAP
  // The arrow stays on the element even when the card is pushed back inside the window.
  const arrow = Math.min(Math.max(centre - x, 12), w - 12)
  pos.value = { x, y, arrow, above, ready: true }
}

watch(
  () => [props.anchor, props.label, props.hint, props.status] as const,
  (now, before) => place(!!now[0] && !!before?.[0]),
  { immediate: true },
)

const style = computed(() => ({
  left: `${pos.value.x}px`,
  top: `${pos.value.y}px`,
  '--arrow-x': `${pos.value.arrow}px`,
}))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="anchor"
      :id="id"
      ref="card"
      role="tooltip"
      class="tooltip"
      :class="{ above: pos.above, ready: pos.ready }"
      :style="style"
      data-testid="tooltip"
    >
      <span class="name">{{ label }}</span>
      <span v-if="hint" class="hint">{{ hint }}</span>
      <span v-if="status" class="status">{{ status }}</span>
    </div>
  </Teleport>
</template>

<style scoped>
.tooltip {
  position: fixed;
  z-index: 100;
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-width: 240px;
  padding: 6px 10px 7px;
  border-radius: var(--radius-md);
  background: var(--ink);
  color: var(--on-ink);
  box-shadow: var(--shadow-float);
  pointer-events: none;
  opacity: 0;
  transform: translateY(-3px);
}
.tooltip.above {
  transform: translateY(3px);
}
.tooltip.ready {
  opacity: 1;
  transform: none;
  transition:
    opacity 120ms var(--ease),
    transform 120ms var(--ease);
}
/* The arrow: a small square turned on its corner, behind the card's top (or bottom) edge. */
.tooltip::before {
  content: '';
  position: absolute;
  top: -4px;
  left: calc(var(--arrow-x) - 4px);
  width: 8px;
  height: 8px;
  border-radius: 1px;
  background: inherit;
  transform: rotate(45deg);
}
.tooltip.above::before {
  top: auto;
  bottom: -4px;
}
.name {
  font: var(--type-ui-label);
}
.hint {
  font: var(--type-ui-meta);
  opacity: 0.78;
}
.status {
  font: var(--type-ui-caption);
  margin-top: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .tooltip,
  .tooltip.above,
  .tooltip.ready {
    transform: none;
    transition: none;
  }
}
</style>
