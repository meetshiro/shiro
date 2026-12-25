<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  LOOK_DEFAULT,
  defaultPlace,
  dragged,
  frameOf,
  type PageEdge,
  type PagePlace,
} from '../../focus/page'
import { pageFontCss } from '../../focus/fonts'
import { measurePx } from '../../manuscript'
import { useFocusStore } from '../../stores/focus'
import { useUiStore } from '../../stores/ui'
import FocusHeron from './FocusHeron.vue'
import FocusRail from './FocusRail.vue'

// Focus's page over a nook (docs/focus/README.md): a floating sheet of glass where the writer put
// it, dressed as they chose. It lays itself out on Write's column through CSS variables on the
// column's parent (`.main`): the text (`.ms`) and the word count under it read them. With the
// pointer near, a grip on top moves it and four thin corners resize it; both go while the writer
// types.

const { t } = useI18n()
const focus = useFocusStore()
const ui = useUiStore()
const root = ref<HTMLElement | null>(null)
const host = ref<HTMLElement | null>(null)
onMounted(() => (host.value = root.value?.closest<HTMLElement>('.main') ?? null))
const { width, height } = useElementSize(host)

const look = computed(() => focus.look ?? LOOK_DEFAULT)
const place = computed<PagePlace>(
  () => focus.place ?? defaultPlace(focus.collection, measurePx(ui.editor)),
)
/** While a handle is dragged, the place follows the pointer here and is kept on release. */
const live = ref<PagePlace | null>(null)
const room = computed(() => ({ w: width.value, h: height.value }))
const frame = computed(() => frameOf(live.value ?? place.value, room.value))

const VARS = [
  '--fp-left',
  '--fp-top',
  '--fp-width',
  '--fp-height',
  '--fp-radius',
  '--fp-rail-left',
  '--manuscript-font',
  '--manuscript-size',
] as const
watchEffect(() => {
  const el = host.value
  if (!el || !width.value) return
  const f = frame.value
  el.style.setProperty('--fp-left', `${f.left}px`)
  el.style.setProperty('--fp-top', `${f.top}px`)
  el.style.setProperty('--fp-width', `${f.width}px`)
  el.style.setProperty('--fp-height', `${f.height}px`)
  el.style.setProperty('--fp-radius', `${look.value.radius}px`)
  const l = look.value
  const font = pageFontCss(l.font, focus.collection)
  if (font) el.style.setProperty('--manuscript-font', font)
  else el.style.removeProperty('--manuscript-font')
  if (l.size) el.style.setProperty('--manuscript-size', `${l.size}px`)
  else el.style.removeProperty('--manuscript-size')
  el.dataset.tint = l.tint
})
onBeforeUnmount(() => {
  const el = host.value
  if (!el) return
  for (const v of VARS) el.style.removeProperty(v)
  delete el.dataset.tint
})

/** The handles show while the pointer is on the page or near its edges. */
const near = ref(false)
function onPointer(e: PointerEvent) {
  const el = host.value
  if (!el || start) return
  const r = el.getBoundingClientRect()
  const f = frame.value
  const x = e.clientX - r.left
  const y = e.clientY - r.top
  // Near enough to reach the corners or the tab on the edge.
  near.value =
    x > f.left - 56 && x < f.left + f.width + 56 && y > f.top - 24 && y < f.top + f.height + 24
}
onMounted(() => globalThis.addEventListener('pointermove', onPointer, { passive: true }))
onBeforeUnmount(() => globalThis.removeEventListener('pointermove', onPointer))

/** A handle: an edge, a corner (two edges at once), or the frame itself, which moves the page. */
type Handle = PageEdge | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
function apply(from: PagePlace, h: Handle, dx: number, dy: number): PagePlace {
  if (!h.includes('-')) return dragged(from, h as PageEdge, dx, dy, room.value)
  const [v, x] = h.split('-') as [PageEdge, PageEdge]
  return dragged(dragged(from, v, dx, dy, room.value), x, dx, dy, room.value)
}
let start: { x: number; y: number; place: PagePlace; edge: Handle } | null = null
const dragging = ref<Handle | null>(null)
function down(edge: Handle, e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  start = { x: e.clientX, y: e.clientY, place: place.value, edge }
  dragging.value = edge
}
function move(e: PointerEvent) {
  if (!start) return
  live.value = apply(start.place, start.edge, e.clientX - start.x, e.clientY - start.y)
}
function up() {
  if (!start) return
  if (live.value) focus.setPlace(live.value)
  live.value = null
  start = null
  dragging.value = null
}
/** Arrow keys on a handle move it by 16 pixels; Shift by 64. */
function key(edge: Handle, e: KeyboardEvent) {
  const step = e.shiftKey ? 64 : 16
  const d = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }[e.key]
  if (!d) return
  e.preventDefault()
  focus.setPlace(apply(place.value, edge, d[0]!, d[1]!))
}
/** The corners show; the sides resize too, unseen, with the cursor saying so. */
const CORNERS: Handle[] = ['top-left', 'top-right', 'bottom-right', 'bottom-left']
const SIDES: Handle[] = ['right', 'bottom', 'left']

/** The tab sits on the page's right edge, else its left, else just inside its top right. */
const TAB = 40
const rail = computed(() => {
  const f = frame.value
  const w = room.value.w
  if (f.left + f.width + TAB + 8 <= w) return { side: 'right' as const, left: f.left + f.width }
  if (f.left - TAB >= 8) return { side: 'left' as const, left: f.left - TAB }
  return { side: 'left' as const, left: f.left + f.width - TAB - 8 }
})
watchEffect(() => host.value?.style.setProperty('--fp-rail-left', `${rail.value.left}px`))
</script>

<template>
  <div ref="root" class="focus-glass" :data-tint="look.tint" data-testid="focus-page" />
  <div class="focus-frame" :class="{ dragging: !!dragging, near }" data-testid="focus-frame">
    <button
      type="button"
      class="grip"
      :aria-label="t('focusPanel.move')"
      :title="t('focusPanel.pageHint')"
      data-testid="focus-page-move"
      @pointerdown="down('move', $event)"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @keydown="key('move', $event)"
      @dblclick="focus.setPlace(null)"
    />
    <button
      v-for="h in [...CORNERS, ...SIDES]"
      :key="h"
      type="button"
      class="handle"
      :class="[h, CORNERS.includes(h) ? 'corner' : 'side']"
      :aria-label="t('focusPanel.resize')"
      :tabindex="h === 'bottom-right' ? 0 : -1"
      :data-testid="`focus-page-${h}`"
      @pointerdown="down(h, $event)"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @keydown="key(h, $event)"
      @dblclick="focus.setPlace(null)"
    />
  </div>
  <FocusHeron />
  <FocusRail :side="rail.side" :near="near && !dragging" />
</template>

<style scoped>
/* Exactly over the page: the glass behind the text (under it), the handles on its edges (over it). */
.focus-glass,
.focus-frame {
  position: absolute;
  left: var(--fp-left);
  top: var(--fp-top);
  width: var(--fp-width);
  height: var(--fp-height);
  pointer-events: none;
}
.focus-glass {
  z-index: 0;
  border-radius: var(--fp-radius, 10px);
  background: var(--fp-tint);
  box-shadow:
    0 0 0 1px var(--fp-edge),
    var(--shadow-float);
  animation: page-rise 0.6s var(--ease) both;
}
.focus-frame {
  z-index: 3;
}
/* The blur feathers in over its first pixels, so a heron passing behind the edge is softened, not cut. */
.focus-glass::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  backdrop-filter: blur(var(--fp-blur, 18px));
  -webkit-backdrop-filter: blur(var(--fp-blur, 18px));
  mask-image:
    linear-gradient(90deg, transparent, black 14px, black calc(100% - 14px), transparent),
    linear-gradient(transparent, black 14px, black calc(100% - 14px), transparent);
  mask-composite: intersect;
  -webkit-mask-composite: source-in;
}
.focus-glass[data-tint='clear'] {
  box-shadow: none;
}
.focus-glass[data-tint='clear']::before {
  display: none;
}
.grip,
.handle {
  position: absolute;
  z-index: 3;
  padding: 0;
  border: 0;
  background: transparent;
  pointer-events: auto;
}
/* The grip: the whole band along the top of the page moves it, with a small pill on the edge. */
.grip {
  top: -8px;
  left: 28px;
  right: 28px;
  height: 40px;
  cursor: grab;
}
.dragging > .grip {
  cursor: grabbing;
}
.grip::after {
  content: '';
  position: absolute;
  top: 5px;
  left: 50%;
  width: 44px;
  height: 6px;
  margin-left: -22px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 34%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--sheet) 60%, transparent);
  opacity: 0;
  transition:
    opacity 0.2s var(--ease),
    background 0.15s var(--ease);
}
.grip:hover::after,
.dragging > .grip::after {
  background: color-mix(in srgb, var(--ink) 60%, transparent);
}
/* Four thin corners just outside the page, drawn on its own curve; drag one to resize. */
.handle.corner {
  width: 22px;
  height: 22px;
  border: 2px solid color-mix(in srgb, var(--ink) 50%, transparent);
  opacity: 0;
  transition:
    opacity 0.2s var(--ease),
    border-color 0.15s var(--ease);
}
.handle.corner:hover {
  border-color: var(--ink);
}
.handle.top-left {
  top: -6px;
  left: -6px;
  border-right: 0;
  border-bottom: 0;
  border-top-left-radius: calc(var(--fp-radius, 10px) + 6px);
  cursor: nwse-resize;
}
.handle.top-right {
  top: -6px;
  right: -6px;
  border-left: 0;
  border-bottom: 0;
  border-top-right-radius: calc(var(--fp-radius, 10px) + 6px);
  cursor: nesw-resize;
}
.handle.bottom-right {
  bottom: -6px;
  right: -6px;
  border-left: 0;
  border-top: 0;
  border-bottom-right-radius: calc(var(--fp-radius, 10px) + 6px);
  cursor: nwse-resize;
}
.handle.bottom-left {
  bottom: -6px;
  left: -6px;
  border-right: 0;
  border-top: 0;
  border-bottom-left-radius: calc(var(--fp-radius, 10px) + 6px);
  cursor: nesw-resize;
}
/* The sides resize as well, with nothing drawn: only the cursor tells. */
.handle.side.right,
.handle.side.left {
  top: 28px;
  bottom: 28px;
  width: 12px;
  cursor: ew-resize;
}
.handle.side.right {
  right: -6px;
}
.handle.side.left {
  left: -6px;
}
.handle.side.bottom {
  left: 28px;
  right: 28px;
  bottom: -6px;
  height: 12px;
  cursor: ns-resize;
}
.near > .grip::after,
.dragging > .grip::after,
.grip:focus-visible::after,
.near > .corner,
.dragging > .corner,
.focus-frame > .corner:focus-visible {
  opacity: 1;
}
.focus-frame > button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.typing .focus-frame > .grip::after,
.typing .focus-frame > .corner {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .grip::after,
  .handle.corner {
    transition: none;
  }
}
@keyframes page-rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .focus-glass {
    animation: none;
  }
}
</style>
