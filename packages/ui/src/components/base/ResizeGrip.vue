<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { fromPointer } from '../../uiZoom'

// The one handle every resizable panel shares: a quiet pill on the panel's edge that grows on hover
// and runs the panel's full height while it is dragged. Drag it, or focus it and use the arrows,
// Home and End; double-click puts the panel back to its usual width. It sits inside the panel, on
// the edge that faces the sheet: `start` (left edge, dragging left widens) or `end` (right edge).
// It straddles that edge, so the panel must not clip it (no overflow: hidden on the panel itself).
// A `quiet` grip, between columns inside the sheet, shows its pill only under the pointer, in focus
// or in a drag: the column's edge line already says where it is.
const props = withDefaults(
  defineProps<{
    width: number
    min: number
    max: number
    /** The width a double-click goes back to. */
    initial: number
    side?: 'start' | 'end'
    label: string
    /** Keeps the drag line clear of rounded corners, in px. */
    inset?: number
    /** Hides the pill until the grip is hovered, focused or dragged. */
    quiet?: boolean
  }>(),
  { side: 'end', inset: 16, quiet: false },
)
const emit = defineEmits<{ 'update:width': [width: number]; resizing: [on: boolean] }>()

const STEP = 24
const el = ref<HTMLElement>()
const dragging = ref(false)
let drag: { x: number; width: number } | null = null

function clamp(w: number) {
  return Math.round(Math.min(props.max, Math.max(props.min, w)))
}
/** What the panel measures now: a CSS max-width can hold it under the saved width. */
function measured() {
  return el.value?.parentElement?.offsetWidth || props.width
}
function set(w: number) {
  const next = clamp(w)
  if (next !== props.width) emit('update:width', next)
}
function toggle(on: boolean) {
  dragging.value = on
  document.documentElement.classList.toggle('panel-resizing', on)
  emit('resizing', on)
}
function onDown(e: PointerEvent) {
  if (e.button !== 0) return
  drag = { x: e.clientX, width: measured() }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  toggle(true)
  e.preventDefault()
}
function onMove(e: PointerEvent) {
  if (!drag) return
  const dx = fromPointer(e.clientX - drag.x)
  set(drag.width + (props.side === 'start' ? -dx : dx))
}
function onUp() {
  if (!drag) return
  drag = null
  toggle(false)
}
function onKey(e: KeyboardEvent) {
  // Arrows move the edge the way they point.
  const grow = props.side === 'start' ? 'ArrowLeft' : 'ArrowRight'
  const shrink = props.side === 'start' ? 'ArrowRight' : 'ArrowLeft'
  if (e.key === grow) set(props.width + STEP)
  else if (e.key === shrink) set(props.width - STEP)
  else if (e.key === 'Home') set(props.min)
  else if (e.key === 'End') set(props.max)
  else return
  e.preventDefault()
}
onBeforeUnmount(() => {
  if (drag) document.documentElement.classList.remove('panel-resizing')
})
</script>

<template>
  <div
    ref="el"
    class="resize-grip"
    :class="[side, { dragging, quiet }]"
    :style="{ '--grip-inset': `${inset}px` }"
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    :aria-label="label"
    :title="label"
    :aria-valuenow="width"
    :aria-valuemin="min"
    :aria-valuemax="max"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
    @lostpointercapture="onUp"
    @dblclick="set(initial)"
    @keydown="onKey"
  />
</template>

<style scoped>
.resize-grip {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 6;
  width: 12px;
  cursor: col-resize;
  touch-action: none;
}
/* It straddles the edge, centred on the panel's 1px edge line (pane-edge-*), which is the panel's
   first or last pixel: the 3px pill then covers that line with a pixel either side. */
.resize-grip.start {
  left: -5.5px;
}
.resize-grip.end {
  right: -5.5px;
}
/* At rest a short pill says the edge moves; it grows on hover and runs the panel's height in a drag. */
.resize-grip::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 3px;
  height: 32px;
  border-radius: var(--radius-pill);
  background: var(--line-strong);
  opacity: 0.7;
  transform: translate(-50%, -50%);
  transition:
    height 160ms var(--ease),
    opacity 160ms var(--ease),
    background-color 160ms var(--ease);
}
/* A quiet grip leaves the column's edge line alone until the pointer finds it. */
.resize-grip.quiet:not(:hover, :focus-visible, .dragging)::before {
  opacity: 0;
}
.resize-grip:hover::before {
  height: 56px;
  opacity: 1;
  background: var(--ink-muted);
}
.resize-grip.dragging::before {
  height: calc(100% - 2 * var(--grip-inset));
  opacity: 1;
  background: var(--ink-muted);
}
.resize-grip:focus-visible {
  outline: none;
}
.resize-grip:focus-visible::before {
  height: 56px;
  opacity: 1;
  background: var(--focus);
}
@media (prefers-reduced-motion: reduce) {
  .resize-grip::before {
    transition: none;
  }
}
/* No panel resizes on a phone: its panels are sheets of their own. */
@media (max-width: 699px) {
  .resize-grip {
    display: none;
  }
}
</style>
