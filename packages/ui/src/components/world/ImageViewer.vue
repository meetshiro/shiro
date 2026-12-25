<script setup lang="ts">
import { ChevronLeft, ChevronRight, Info, Minus, Plus, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorkspaceStore } from '../../stores/workspace'

// The picture viewer (docs/world/pictures.md, pick 7A): a picture over the whole app, fitted to the
// window. Scroll or pinch zooms around the pointer, dragging pans, a double click switches between
// fitted and actual size; the arrows (and ← →) step through the other pictures of the same place,
// I shows the name and caption, Esc closes. Opened from a picture page and from entry galleries.
export interface ViewerItem {
  path: string
  name: string
  caption?: string
}
const open = defineModel<boolean>('open', { required: true })
const index = defineModel<number>('index', { default: 0 })
const props = defineProps<{
  items: ViewerItem[]
  /** Where the pictures are, for the counter: "Pictures". */
  where?: string
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const item = computed(() => props.items[Math.min(index.value, props.items.length - 1)])
// The picture shown and its neighbours, so stepping does not wait for the file.
const near = computed(() =>
  [index.value - 1, index.value, index.value + 1]
    .map((i) => props.items[i]?.path)
    .filter((p): p is string => !!p),
)
const urls = useMediaUrls(() => workspace.world?.fs, near)

const stage = ref<HTMLElement>()
const natural = ref({ w: 0, h: 0 })
const scale = ref(1)
const tx = ref(0)
const ty = ref(0)
const info = ref(true)
const fit = computed(() => {
  const el = stage.value
  const { w, h } = natural.value
  if (!el || !w || !h) return 1
  return Math.min((el.clientWidth - 48) / w, (el.clientHeight - 48) / h, 1)
})
const fitted = computed(() => Math.abs(scale.value - fit.value) < 0.001 && !tx.value && !ty.value)
const percent = computed(() => `${Math.round(scale.value * 100)}%`)

function toFit() {
  scale.value = fit.value
  tx.value = 0
  ty.value = 0
}
function onLoad(e: Event) {
  const img = e.target as HTMLImageElement
  natural.value = { w: img.naturalWidth, h: img.naturalHeight }
  void nextTick(toFit)
}
watch(item, () => (natural.value = { w: 0, h: 0 }))

/** Zooms to `next`, keeping the point under (cx, cy) (from the stage's centre) where it is. */
function zoomTo(next: number, cx = 0, cy = 0) {
  const s = Math.min(8, Math.max(fit.value * 0.5, next))
  const k = s / scale.value
  tx.value = cx - (cx - tx.value) * k
  ty.value = cy - (cy - ty.value) * k
  scale.value = s
}
const fromCentre = (e: { clientX: number; clientY: number }) => {
  const r = stage.value!.getBoundingClientRect()
  return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2] as const
}
function onWheel(e: WheelEvent) {
  e.preventDefault()
  const [cx, cy] = fromCentre(e)
  zoomTo(scale.value * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), cx, cy)
}
function onDouble(e: MouseEvent) {
  if (!fitted.value) return toFit()
  const [cx, cy] = fromCentre(e)
  zoomTo(1, cx, cy)
}
let drag: { x: number; y: number; tx: number; ty: number } | null = null
function onDown(e: PointerEvent) {
  if (e.button !== 0) return
  drag = { x: e.clientX, y: e.clientY, tx: tx.value, ty: ty.value }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onMove(e: PointerEvent) {
  if (!drag) return
  tx.value = drag.tx + e.clientX - drag.x
  ty.value = drag.ty + e.clientY - drag.y
}
const onUp = () => (drag = null)

function step(d: number) {
  const n = props.items.length
  if (n < 2) return
  index.value = (index.value + d + n) % n
}
function onKey(e: KeyboardEvent) {
  if (!open.value) return
  const k = e.key
  if (k === 'Escape') open.value = false
  else if (k === 'ArrowLeft') step(-1)
  else if (k === 'ArrowRight') step(1)
  else if (k === '+' || k === '=') zoomTo(scale.value * 1.25)
  else if (k === '-') zoomTo(scale.value / 1.25)
  else if (k === '0') toFit()
  else if (k === '1') zoomTo(1)
  else if (k === 'i' || k === 'I') info.value = !info.value
  else return
  e.preventDefault()
  e.stopPropagation()
}
watch(
  open,
  (o) => {
    if (o) window.addEventListener('keydown', onKey, true)
    else window.removeEventListener('keydown', onKey, true)
  },
  { immediate: true },
)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && item"
      class="viewer"
      role="dialog"
      aria-modal="true"
      :aria-label="item.name"
      data-testid="image-viewer"
    >
      <div class="bar">
        <span class="count">{{
          items.length > 1
            ? where
              ? t('world.viewer.countIn', { n: index + 1, of: items.length, where })
              : t('world.viewer.count', { n: index + 1, of: items.length })
            : ''
        }}</span>
        <span class="tools">
          <button
            type="button"
            class="tool"
            :aria-label="t('world.viewer.zoomOut')"
            :title="t('world.viewer.zoomOut')"
            @click="zoomTo(scale / 1.25)"
          >
            <Minus :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="tool wide"
            :aria-pressed="fitted"
            data-testid="viewer-fit"
            @click="toFit"
          >
            {{ t('world.viewer.fit') }}
          </button>
          <button
            type="button"
            class="tool wide num"
            :title="t('world.viewer.actual')"
            data-testid="viewer-zoom"
            @click="zoomTo(1)"
          >
            {{ percent }}
          </button>
          <button
            type="button"
            class="tool"
            :aria-label="t('world.viewer.zoomIn')"
            :title="t('world.viewer.zoomIn')"
            @click="zoomTo(scale * 1.25)"
          >
            <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="tool"
            :aria-pressed="info"
            :aria-label="t('world.viewer.info')"
            :title="t('world.viewer.info')"
            @click="info = !info"
          >
            <Info :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="tool"
            :aria-label="t('world.viewer.close')"
            :title="t('world.viewer.close')"
            data-testid="viewer-close"
            @click="open = false"
          >
            <X :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </span>
      </div>
      <div
        ref="stage"
        class="stage"
        :class="{ grab: !fitted }"
        @wheel="onWheel"
        @dblclick="onDouble"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      >
        <img
          v-if="urls[item.path]"
          :key="item.path"
          :src="urls[item.path]"
          :alt="item.caption || item.name"
          draggable="false"
          :style="{
            width: natural.w ? `${natural.w}px` : undefined,
            transform: `translate(-50%, -50%) translate(${tx}px, ${ty}px) scale(${scale})`,
            visibility: natural.w ? 'visible' : 'hidden',
          }"
          @load="onLoad"
        />
        <button
          v-if="items.length > 1"
          type="button"
          class="arrow prev"
          :aria-label="t('world.viewer.previous')"
          data-testid="viewer-prev"
          @pointerdown.stop
          @click="step(-1)"
        >
          <ChevronLeft :size="20" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          v-if="items.length > 1"
          type="button"
          class="arrow next"
          :aria-label="t('world.viewer.next')"
          data-testid="viewer-next"
          @pointerdown.stop
          @click="step(1)"
        >
          <ChevronRight :size="20" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <div v-if="info" class="about">
        <span class="name">{{ item.name }}</span>
        <span v-if="item.caption" class="caption">{{ item.caption }}</span>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* The viewer is a dark room in both themes: a picture reads best on near-black. */
.viewer {
  --v-ground: var(--focus-dusk);
  --v-ink: var(--focus-dusk-ink);
  --v-muted: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
  --v-tool: color-mix(in srgb, var(--focus-dusk-ink) 8%, transparent);
  --v-tool-on: color-mix(in srgb, var(--focus-dusk-ink) 18%, transparent);
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  grid-template-rows: auto 1fr auto;
  background: var(--v-ground);
  color: var(--v-ink);
  font: var(--type-ui-body);
}
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
}
.count {
  color: var(--v-muted);
  font-variant-numeric: tabular-nums;
}
.tools {
  display: flex;
  gap: 4px;
}
.tool {
  display: grid;
  place-items: center;
  min-width: 30px;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--v-tool);
  color: var(--v-ink);
  font: var(--type-ui-body);
}
.tool:hover,
.tool[aria-pressed='true'] {
  background: var(--v-tool-on);
}
.num {
  min-width: 56px;
  font-variant-numeric: tabular-nums;
}
.stage {
  position: relative;
  overflow: hidden;
  touch-action: none;
  cursor: zoom-in;
}
.stage.grab {
  cursor: grab;
}
.stage.grab:active {
  cursor: grabbing;
}
.stage img {
  position: absolute;
  top: 50%;
  left: 50%;
  max-width: none;
  transform-origin: center;
  user-select: none;
}
.arrow {
  position: absolute;
  top: 50%;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin-top: -20px;
  border: 0;
  border-radius: 50%;
  background: var(--v-tool);
  color: var(--v-ink);
}
.arrow:hover {
  background: var(--v-tool-on);
}
.prev {
  left: 16px;
}
.next {
  right: 16px;
}
.about {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 12px 16px 18px;
  text-align: center;
}
.about .name {
  font: var(--type-card-title);
}
.about .caption {
  font: var(--type-synopsis);
  color: var(--v-muted);
}
.tool:focus-visible,
.arrow:focus-visible {
  outline: 2px solid var(--v-ink);
  outline-offset: 2px;
}
</style>
