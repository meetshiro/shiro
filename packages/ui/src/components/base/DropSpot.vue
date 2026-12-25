<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { dropSpots, fileDrag, takenDrags } from '../../drop/fileDrag'
import { itemDrag, itemSpots, type DragItem } from '../../drop/itemDrag'

/**
 * A place that takes files, shown while a file is dragged over the window (picks 1A, 2A, 4A).
 *
 * Put it inside the element that takes the drop: it fills that element and keeps it clear of
 * the paper mist (DropMist.vue). It shows a slow dashed ink edge and a label saying what a drop
 * does. Over it, once the element has accepted the drag, a soft vermilion veil. A spot that
 * cannot take these files greys and says why (`refuse`), and its element should refuse the drag.
 *
 * - `compact`: an icon button. Its label shows beside it (`tip` side, after it by default; below
 *   it starts at its left edge),
 *   only while the file is over it; `tipAlways` shows it as long as the file is in the air, for a
 *   small spot inside a larger one (a portrait on its page), so both choices read at once.
 * - `round`: its edge drawn as a circle, for a round slot.
 * - `quiet`: no veil when the file is over it, for a spot whose rows show where it lands.
 * - `bare`: only the clear window, nothing drawn (the text, which shows its own caret).
 *
 * A spot shows for a scene, chapter or passage dragged out of Write when `items` takes it, with
 * `itemLabel` when it says something else for them; `noFiles` keeps it for those alone.
 *
 * A spot inside another takes the file while it is over it: the one around it cools, so only the
 * place the drop will land is lit.
 */
const props = defineProps<{
  label?: string
  refuse?: string | null
  compact?: boolean
  tip?: 'before' | 'after' | 'below'
  tipAlways?: boolean
  round?: boolean
  quiet?: boolean
  bare?: boolean
  items?: (item: DragItem) => boolean
  itemLabel?: string
  noFiles?: boolean
}>()

/** A file or an item this spot takes is in the air. */
const live = computed(
  () =>
    (fileDrag.active && !props.noFiles) ||
    (itemDrag.active && !!itemDrag.item && !!props.items?.(itemDrag.item)),
)
const text = computed(() =>
  itemDrag.active && !fileDrag.active ? (props.itemLabel ?? props.label) : props.label,
)

const root = ref<HTMLElement>()
const hot = ref(false)
let host: HTMLElement | null = null
let cooling: ReturnType<typeof setTimeout> | undefined
// The label sits in the middle of the part of the spot on screen, so a long page shows it too.
const labelY = ref<number | null>(null)
let frame = 0
function placeLabel() {
  const r = root.value?.getBoundingClientRect()
  if (r) {
    const top = Math.max(r.top, 0)
    const bottom = Math.min(r.bottom, innerHeight)
    // A quiet spot's rows show where the file lands: its label keeps to the foot, clear of them.
    labelY.value =
      bottom <= top ? null : props.quiet ? bottom - r.top - 28 : (top + bottom) / 2 - r.top
  }
  frame = requestAnimationFrame(placeLabel)
}
const tipAt = ref<{ x: number; y: number; side: 'before' | 'after' | 'below' } | null>(null)
let tipFrame = 0

// The element's own dragover runs first: one it accepted is a drop that will land here, unless a
// spot inside it took the file first.
function over(e: DragEvent) {
  if (!live.value) return
  clearTimeout(cooling)
  hot.value = e.defaultPrevented && !props.refuse && !takenDrags.has(e)
  if (hot.value || props.refuse) takenDrags.add(e)
}
function leave(e: DragEvent) {
  const to = e.relatedTarget as Node | null
  if (to && host?.contains(to)) return
  // WebKit leaves without saying where to; the next dragover inside puts it back.
  clearTimeout(cooling)
  cooling = setTimeout(() => (hot.value = false), 60)
}
function dropped() {
  clearTimeout(cooling)
  hot.value = false
}

onMounted(() => {
  host = root.value?.parentElement ?? null
  if (!host || !root.value) return
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
  host.addEventListener('dragover', over)
  host.addEventListener('dragleave', leave)
  host.addEventListener('drop', dropped)
  if (!props.noFiles) dropSpots.add(root.value)
})
onBeforeUnmount(() => {
  clearTimeout(cooling)
  cancelAnimationFrame(frame)
  cancelAnimationFrame(tipFrame)
  host?.removeEventListener('dragover', over)
  host?.removeEventListener('dragleave', leave)
  host?.removeEventListener('drop', dropped)
  if (root.value) {
    dropSpots.delete(root.value)
    itemSpots.delete(root.value)
  }
})
watch(live, (on) => {
  cancelAnimationFrame(frame)
  if (!on) hot.value = false
  else if (!props.compact && !props.bare) placeLabel()
})
// Clear of the mist while an item it takes is dragged.
watch(
  () => live.value && itemDrag.active,
  (on) => {
    if (!root.value) return
    if (on) itemSpots.add(root.value)
    else itemSpots.delete(root.value)
  },
)
// The compact label floats above the mist, beside the button: while the file is over it, or
// all the time it is in the air with `tipAlways`, following the button as the page scrolls.
const tipShown = computed(() => props.compact && live.value && (hot.value || !!props.tipAlways))
function placeTip() {
  const r = root.value?.getBoundingClientRect()
  if (!r) return void (tipAt.value = null)
  const side = props.tip ?? 'after'
  tipAt.value =
    side === 'below'
      ? { x: r.left, y: r.bottom + 8, side }
      : { x: side === 'before' ? r.left - 8 : r.right + 8, y: r.top + r.height / 2, side }
  if (props.tipAlways) tipFrame = requestAnimationFrame(placeTip)
}
watch(tipShown, (on) => {
  cancelAnimationFrame(tipFrame)
  if (on) placeTip()
  else tipAt.value = null
})

const state = computed(() => (props.refuse ? 'refuse' : hot.value ? 'hot' : 'ready'))
</script>

<template>
  <span
    ref="root"
    class="drop-spot"
    :class="[state, { shown: live, compact, quiet, bare }]"
    aria-hidden="true"
  >
    <template v-if="live && !bare">
      <svg class="edge" aria-hidden="true">
        <rect width="100%" height="100%" :rx="round ? '50%' : 9" />
      </svg>
      <span class="veil" />
      <span
        v-if="!compact && (refuse || text)"
        class="label"
        :style="labelY === null ? undefined : { top: `${labelY}px` }"
        >{{ refuse || text }}</span
      >
    </template>
    <Teleport to="body">
      <span
        v-if="tipAt && tipShown"
        class="drop-tip"
        :class="[tipAt.side, { always: tipAlways, hot, refuse: !!refuse }]"
        :style="{ left: `${tipAt.x}px`, top: `${tipAt.y}px` }"
        >{{ refuse || text }}</span
      >
    </Teleport>
  </span>
</template>

<style scoped>
.drop-spot {
  position: absolute;
  inset: 0;
  z-index: 20;
  border-radius: inherit;
  pointer-events: none;
}
.edge {
  position: absolute;
  inset: 1px;
  width: calc(100% - 2px);
  height: calc(100% - 2px);
  overflow: visible;
  opacity: 0;
  animation: drop-in 320ms var(--ease, ease) forwards;
}
.edge rect {
  fill: none;
  stroke: var(--ink);
  stroke-opacity: 0.5;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-dasharray: 6 5;
  animation: drop-march 1.6s linear infinite;
}
.veil {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  opacity: 0;
  transition: opacity 240ms ease;
}
.hot .veil {
  opacity: 1;
  background: color-mix(in srgb, var(--vermilion-soft) 72%, transparent);
  box-shadow: inset 0 0 0 1.5px var(--vermilion);
}
.hot:not(.quiet) .edge {
  display: none;
}
.quiet.hot .veil {
  opacity: 0;
}
.refuse .veil {
  opacity: 1;
  background: color-mix(in srgb, var(--desk) 70%, transparent);
}
.refuse .edge rect {
  stroke-opacity: 0.25;
  animation: none;
}
.label {
  position: absolute;
  left: 50%;
  top: 50%;
  max-width: calc(100% - 24px);
  width: max-content;
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: 0 0 0 1px var(--line);
  color: var(--ink);
  font: var(--type-ui-meta);
  text-align: center;
  translate: -50% -50%;
  opacity: 0;
  animation: drop-label 360ms 80ms var(--ease, ease) forwards;
}
.hot:not(.quiet) .label {
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--vermilion) 40%, transparent);
  color: var(--vermilion-text);
  font: var(--type-ui-label);
}
.refuse .label {
  color: var(--ink-muted);
}
.drop-tip {
  position: fixed;
  z-index: 1001;
  translate: 0 -50%;
  padding: 3px 10px;
  border-radius: var(--radius-sm, 4px);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
  pointer-events: none;
  animation: drop-label 200ms var(--ease, ease) forwards;
}
.drop-tip.before {
  translate: -100% -50%;
}
.drop-tip.below {
  translate: 0 0;
}
/* Shown the whole drag: drawn as the label of a large spot, lit the same way once over it. */
.drop-tip.always {
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: 0 0 0 1px var(--line);
  color: var(--ink);
}
.drop-tip.always.hot {
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--vermilion) 40%, transparent);
  color: var(--vermilion-text);
  font: var(--type-ui-label);
}
.drop-tip.always.refuse {
  color: var(--ink-muted);
}
@keyframes drop-in {
  to {
    opacity: 1;
  }
}
@keyframes drop-march {
  to {
    stroke-dashoffset: -22;
  }
}
@keyframes drop-label {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .edge rect {
    animation: none;
  }
}
</style>
