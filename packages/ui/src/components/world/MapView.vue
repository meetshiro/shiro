<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  childMap,
  formatDistance,
  journey,
  lookups,
  mapDistance,
  parentMap,
  pathLength,
  placeOnMaps,
  routeLength,
  shownAt,
  type MapBlock,
  type MapPin,
  type MapPoint,
  type MapRoute,
  type MediaBoard,
} from '@shiro/core'
import { Layers, Trash2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import ShiroSelect from '../base/ShiroSelect.vue'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorld } from '../../composables/useWorld'
import { useStoryStore } from '../../stores/story'
import { useWorkspaceStore } from '../../stores/workspace'
import { traveller } from './mapJourney'
import { ENTRY_DRAG } from './outline'

// A media board as a map (docs/analysis 19): pins, zones and routes over the board's image, as
// shares of it. Drag a place from the outline onto the map, or pick one and click, to pin it;
// draw zones and routes from the toolbar. The scale gives distances; the slider shows the map as
// of a scene, and Journey draws a character's path through the book from the scenes' locations.
const props = defineProps<{ board: MediaBoard }>()
const { t, locale } = useI18n()
const workspace = useWorkspaceStore()
const story = useStoryStore()
const w = useWorld()
const route = useRoute()
const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))

const m = computed(() => props.board.map!)
const aspect = computed(() => m.value.aspect ?? 1)
const VW = 1000
const VH = computed(() => VW * aspect.value)
const urls = useMediaUrls(
  () => workspace.world?.fs,
  computed(() => [m.value.image]),
)

const nameOf = (id: string) => {
  void workspace.worldVersion
  return workspace.world?.get(id)?.name ?? t('world.maps.missing')
}
const places = computed(() => {
  void workspace.worldVersion
  return (workspace.world?.list() ?? []).filter((e) => e.kind === 'place')
})
const characters = computed(() => {
  void workspace.worldVersion
  return (workspace.world?.list() ?? []).filter((e) => e.kind === 'character')
})

async function save(next: MapBlock) {
  await workspace.world?.saveBoard({ ...props.board, map: next })
  workspace.touchWorld()
}

// ---------------------------------------------------------------- as of a scene

const scenes = computed(() => {
  void workspace.version
  return workspace.vault?.scenes().map((s) => ({ id: s.id, title: s.title })) ?? []
})
const at = ref<number | null>(null)
const atIndex = computed(() => at.value ?? Math.max(0, scenes.value.length - 1))
const reading = computed(() => (story.data ? lookups(story.data).order('reading') : null))
const nowScene = computed(() => scenes.value[atIndex.value]?.id ?? null)
const now = computed<number | null>(() =>
  nowScene.value ? (reading.value?.rank(nowScene.value) ?? null) : null,
)
/** Entries that first appear in a later book are not on the map while writing an earlier one. */
function laterBook(entry: string): boolean {
  const first = workspace.world?.get(entry)?.data.first_book
  const book = workspace.bookIndex
  return typeof first === 'number' && book !== null && first > book
}
const rank = (p: string) => reading.value?.rank(p) ?? null
const shown = (x: { entry: string; from?: string; until?: string }) =>
  !laterBook(x.entry) && shownAt(x, rank, now.value)
const pins = computed(() => m.value.pins.filter(shown))
const zones = computed(() => m.value.zones.filter(shown))
const routes = computed(() =>
  m.value.routes.filter((r) => {
    const ends = r.ends.map((e) => m.value.pins.find((p) => p.entry === e))
    return ends.every((p) => p && shown(p))
  }),
)

// ---------------------------------------------------------------- the stage

const stage = ref<HTMLElement>()
function pointAt(e: { clientX: number; clientY: number }): MapPoint | null {
  const r = stage.value?.getBoundingClientRect()
  if (!r || !r.width || !r.height) return null
  const c = (n: number) => Math.min(1, Math.max(0, Math.round(n * 10000) / 10000))
  return [c((e.clientX - r.left) / r.width), c((e.clientY - r.top) / r.height)]
}
const sx = (p: MapPoint) => p[0] * VW
const sy = (p: MapPoint) => p[1] * VH.value
const line = (pts: readonly MapPoint[]) => pts.map((p) => `${sx(p)},${sy(p)}`).join(' ')
const dist = (n: number | null) =>
  n === null || !m.value.scale ? '' : formatDistance(n, m.value.scale.unit, lang.value)

type Tool = 'select' | 'pin' | 'zone' | 'route' | 'measure'
const TOOLS: Tool[] = ['select', 'pin', 'zone', 'route', 'measure']
const tool = ref<Tool>('select')
const place = ref('')
const mode = ref('road')
const modes = computed(() =>
  [
    ...new Set([
      'road',
      'sea',
      'river',
      ...Object.keys(story.travel),
      ...m.value.routes.map((r) => r.mode ?? ''),
    ]),
  ].filter(Boolean),
)
const drawing = ref<MapPoint[]>([])
const routeStart = ref<MapPin | null>(null)
const measure = ref<MapPoint[]>([])
const status = ref('')
watch(tool, (x) => {
  if (x !== 'select') shape.value = null
  drawing.value = []
  routeStart.value = null
  measure.value = []
})

const newId = () => Math.random().toString(36).slice(2, 10)

async function pinAt(entry: string, p: MapPoint) {
  const others = m.value.pins.filter((x) => x.entry !== entry)
  const old = m.value.pins.find((x) => x.entry === entry)
  const pin: MapPin = { ...(old ?? { id: `p_${newId()}` }), entry, x: p[0], y: p[1] }
  await save({ ...m.value, pins: [...others, pin] })
  status.value = t('world.maps.pinned', { name: nameOf(entry) })
  selected.value = pin.id
}

function onStageClick(e: MouseEvent) {
  const p = pointAt(e)
  if (!p) return
  if (tool.value === 'pin') {
    if (place.value) void pinAt(place.value, p)
    else status.value = t('world.maps.pickPlace')
  } else if (tool.value === 'zone') drawing.value = [...drawing.value, p]
  else if (tool.value === 'route' && routeStart.value) drawing.value = [...drawing.value, p]
  else if (tool.value === 'measure')
    measure.value = measure.value.length >= 2 ? [p] : [...measure.value, p]
  else selected.value = null
}

async function finishZone() {
  if (drawing.value.length < 3 || !place.value) return
  await save({
    ...m.value,
    zones: [...m.value.zones, { id: `z_${newId()}`, entry: place.value, points: drawing.value }],
  })
  status.value = t('world.maps.zoneMade', { name: nameOf(place.value) })
  drawing.value = []
}

async function onPinClick(pin: MapPin) {
  if (tool.value === 'route') {
    if (!routeStart.value) {
      routeStart.value = pin
      drawing.value = [[pin.x, pin.y]]
      status.value = t('world.maps.routeFrom', { name: nameOf(pin.entry) })
      return
    }
    if (pin.id === routeStart.value.id) return
    const r: MapRoute = {
      id: `r_${newId()}`,
      ends: [routeStart.value.entry, pin.entry],
      points: [...drawing.value, [pin.x, pin.y]],
      mode: mode.value,
    }
    await save({ ...m.value, routes: [...m.value.routes, r] })
    status.value = t('world.maps.routeMade', {
      a: nameOf(r.ends[0]),
      b: nameOf(r.ends[1]),
      length: dist(routeLength(m.value, r)),
    })
    routeStart.value = null
    drawing.value = []
    return
  }
  if (tool.value === 'measure') {
    const p: MapPoint = [pin.x, pin.y]
    measure.value = measure.value.length >= 2 ? [p] : [...measure.value, p]
    return
  }
  selected.value = pin.id
}
const measured = computed(() =>
  measure.value.length === 2
    ? dist(mapDistance(m.value, measure.value[0]!, measure.value[1]!))
    : '',
)

// Drag a pin to move it; drop an entry from the outline to pin it there.
const dragging = ref<{ id: string; p: MapPoint } | null>(null)
function pinDown(e: PointerEvent, pin: MapPin) {
  if (tool.value !== 'select' || e.button !== 0) return
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  dragging.value = { id: pin.id, p: [pin.x, pin.y] }
}
function pinMove(e: PointerEvent) {
  if (!dragging.value) return
  const p = pointAt(e)
  if (p) dragging.value = { ...dragging.value, p }
}
async function pinUp(pin: MapPin) {
  const d = dragging.value
  dragging.value = null
  if (!d || (d.p[0] === pin.x && d.p[1] === pin.y)) return
  await save({
    ...m.value,
    pins: m.value.pins.map((x) => (x.id === d.id ? { ...x, x: d.p[0], y: d.p[1] } : x)),
  })
}
const pinPoint = (pin: MapPin): MapPoint =>
  dragging.value?.id === pin.id ? dragging.value.p : [pin.x, pin.y]
const over = ref(false)
function onDragOver(e: DragEvent) {
  if (!e.dataTransfer?.types.includes(ENTRY_DRAG)) return
  e.preventDefault()
  e.dataTransfer.dropEffect = 'copy'
  over.value = true
}
function onDrop(e: DragEvent) {
  over.value = false
  const id = e.dataTransfer?.getData(ENTRY_DRAG)
  const p = pointAt(e)
  if (id && p) {
    e.preventDefault()
    void pinAt(id, p)
  }
}

// ---------------------------------------------------------------- the selected pin

const selected = ref<string | null>(typeof route.query.pin === 'string' ? route.query.pin : null)
watch(
  () => route.query.pin,
  (p) => {
    if (typeof p === 'string') selected.value = p
  },
)
const pin = computed(() => m.value.pins.find((p) => p.id === selected.value) ?? null)
const boards = computed(() => {
  void workspace.worldVersion
  return workspace.world?.boards ?? []
})
const inner = (p: MapPin) => childMap(boards.value, props.board.id, p.id)
const crumb = computed(() => parentMap(boards.value, props.board))
async function setPin(patch: Partial<MapPin>) {
  const p = pin.value
  if (!p) return
  const next = { ...p, ...patch }
  for (const k of ['from', 'until'] as const) if (!next[k]) delete next[k]
  await save({ ...m.value, pins: m.value.pins.map((x) => (x.id === p.id ? next : x)) })
}
async function removePin() {
  const p = pin.value
  if (!p) return
  await save({
    ...m.value,
    pins: m.value.pins.filter((x) => x.id !== p.id),
    routes: m.value.routes.filter((r) => !r.ends.includes(p.entry)),
  })
  selected.value = null
}
async function removeRoute(id: string) {
  await save({ ...m.value, routes: m.value.routes.filter((r) => r.id !== id) })
}
async function removeZone(id: string) {
  await save({ ...m.value, zones: m.value.zones.filter((z) => z.id !== id) })
}

// ---------------------------------------------------------------- reshaping

/**
 * A zone or route being reshaped: its points show as handles to drag (or move with the arrow
 * keys), a handle between two points adds one there, and Delete removes one. A route's ends stay
 * on their pins.
 */
const shape = ref<{ kind: 'zone' | 'route'; id: string } | null>(null)
const shapeOf = computed(() => {
  const s = shape.value
  if (!s) return null
  const x =
    s.kind === 'zone'
      ? m.value.zones.find((z) => z.id === s.id)
      : m.value.routes.find((r) => r.id === s.id)
  return x ?? null
})
const shapeName = computed(() => {
  const s = shapeOf.value
  if (!s) return ''
  return 'ends' in s
    ? t('world.maps.routeName', { a: nameOf(s.ends[0]), b: nameOf(s.ends[1]) })
    : t('world.maps.zoneOf', { name: nameOf(s.entry) })
})
const vertexDrag = ref<{ i: number; p: MapPoint } | null>(null)
const shapePoints = computed<MapPoint[]>(() => {
  const s = shapeOf.value
  if (!s) return []
  const d = vertexDrag.value
  return s.points.map((pt, i) => (d && d.i === i ? d.p : pt))
})
/** Which points a handle moves: all of a zone's, a route's between its ends. */
const movable = (i: number) =>
  shape.value?.kind === 'zone' || (i > 0 && i < shapePoints.value.length - 1)
function editShape(kind: 'zone' | 'route', id: string) {
  tool.value = 'select'
  selected.value = null
  shape.value = shape.value?.id === id ? null : { kind, id }
  if (shape.value) status.value = t('world.maps.reshaping', { name: shapeName.value })
}
async function setPoints(points: MapPoint[]) {
  const s = shape.value
  if (!s) return
  if (s.kind === 'zone')
    await save({
      ...m.value,
      zones: m.value.zones.map((z) => (z.id === s.id ? { ...z, points } : z)),
    })
  else
    await save({
      ...m.value,
      routes: m.value.routes.map((r) => (r.id === s.id ? { ...r, points } : r)),
    })
}
function vertexDown(e: PointerEvent, i: number) {
  if (e.button !== 0 || !movable(i)) return
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  vertexDrag.value = { i, p: shapePoints.value[i]! }
}
function vertexMove(e: PointerEvent) {
  if (!vertexDrag.value) return
  const p = pointAt(e)
  if (p) vertexDrag.value = { ...vertexDrag.value, p }
}
async function vertexUp() {
  if (!vertexDrag.value) return
  const points = shapePoints.value
  vertexDrag.value = null
  await setPoints(points)
}
const STEP = 0.005
async function vertexKey(e: KeyboardEvent, i: number) {
  const pts = shapePoints.value
  if ((e.key === 'Delete' || e.key === 'Backspace') && movable(i)) {
    e.preventDefault()
    if (shape.value?.kind === 'zone' && pts.length <= 3) {
      status.value = t('world.maps.zoneMin')
      return
    }
    await setPoints(pts.filter((_, j) => j !== i))
    status.value = t('world.maps.pointRemoved')
    return
  }
  const by: Record<string, MapPoint> = {
    ArrowLeft: [-STEP, 0],
    ArrowRight: [STEP, 0],
    ArrowUp: [0, -STEP],
    ArrowDown: [0, STEP],
  }
  const d = by[e.key]
  if (!d || !movable(i)) return
  e.preventDefault()
  const c = (n: number) => Math.min(1, Math.max(0, Math.round(n * 10000) / 10000))
  const k = e.shiftKey ? 10 : 1
  await setPoints(pts.map((pt, j) => (j === i ? [c(pt[0] + d[0] * k), c(pt[1] + d[1] * k)] : pt)))
}
/** Handles between points: a zone's closes back to its first point. */
const midpoints = computed(() => {
  const pts = shapePoints.value
  const n = shape.value?.kind === 'zone' ? pts.length : pts.length - 1
  return Array.from({ length: Math.max(0, n) }, (_, i) => {
    const a = pts[i]!
    const b = pts[(i + 1) % pts.length]!
    return { after: i, p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as MapPoint }
  })
})
async function addPoint(e: PointerEvent, after: number, p: MapPoint) {
  const pts = [...shapePoints.value]
  pts.splice(after + 1, 0, p)
  await setPoints(pts)
  status.value = t('world.maps.pointAdded')
  // Keep dragging the new point from where it was added.
  if (e.button === 0) vertexDrag.value = { i: after + 1, p }
}
watch(
  () => shapeOf.value,
  (s) => {
    if (!s) shape.value = null
  },
)

const hoverRoute = ref<string | null>(null)
const routeTip = computed(() => {
  const r = m.value.routes.find((x) => x.id === hoverRoute.value)
  if (!r) return ''
  const len = dist(routeLength(m.value, r))
  return t('world.maps.routeTip', {
    a: nameOf(r.ends[0]),
    b: nameOf(r.ends[1]),
    mode: r.mode ?? t('world.maps.noMode'),
    length: len || t('world.maps.noScale'),
  })
})

// ---------------------------------------------------------------- scale and nesting

const scaleWidth = ref<number | null>(m.value.scale?.width ?? null)
const scaleUnit = ref(m.value.scale?.unit ?? 'km')
watch(
  () => m.value.scale,
  (s) => {
    scaleWidth.value = s?.width ?? null
    scaleUnit.value = s?.unit ?? 'km'
  },
)
async function saveScale() {
  const n = scaleWidth.value
  const next = { ...m.value }
  if (n && n > 0) next.scale = { width: n, unit: scaleUnit.value.trim() || 'km' }
  else delete next.scale
  await save(next)
  status.value = t('world.maps.scaleSaved')
}
/** Pins on other maps this map could be inside. */
const parents = computed(() =>
  boards.value
    .filter((b) => b.id !== props.board.id && b.map)
    .flatMap((b) =>
      b.map!.pins.map((p) => ({
        value: `${b.id}/${p.id}`,
        label: `${b.name} › ${nameOf(p.entry)}`,
      })),
    ),
)
const parentValue = computed(() =>
  m.value.parent ? `${m.value.parent.board}/${m.value.parent.pin}` : '',
)
async function setParent(v: string) {
  const next = { ...m.value }
  const [board, pinId] = v.split('/')
  if (board && pinId) next.parent = { board, pin: pinId }
  else delete next.parent
  await save(next)
}

// ---------------------------------------------------------------- journeys

const steps = computed(() => {
  const d = story.data
  if (!d || !traveller.value) return []
  const until = now.value
  const all = boards.value.filter((b) => b.map)
  const here = all.find((b) => b.id === props.board.id) ?? { ...props.board, map: m.value }
  return journey(d, traveller.value)
    .filter((s) => until === null || (reading.value?.rank(s.scene.id) ?? 0) <= until)
    .map((s) => {
      const at = placeOnMaps(d, s.place, all, { ...here, map: m.value })
      const pin = at?.here && shown(at.pin) ? at.pin : undefined
      return {
        scene: s.scene,
        place: s.place,
        pin,
        elsewhere: at && !at.here ? { board: at.board, pin: at.pin } : undefined,
      }
    })
})
const journeyLine = computed(() =>
  steps.value.filter((s) => s.pin).map((s) => [s.pin!.x, s.pin!.y] as MapPoint),
)
const journeyLength = computed(() => dist(pathLength(m.value, journeyLine.value)))
</script>

<template>
  <section
    class="map-view"
    data-testid="map-view"
    :aria-label="t('world.maps.title', { name: board.name })"
  >
    <nav v-if="crumb" class="crumb" :aria-label="t('world.maps.inside')">
      <button
        type="button"
        class="link"
        data-testid="map-crumb"
        @click="w.openBoard(crumb.board.id)"
      >
        {{ crumb.board.name }}
      </button>
      <span aria-hidden="true">›</span>
      <span>{{ nameOf(crumb.pin.entry) }}</span>
    </nav>

    <div class="toolbar" role="toolbar" :aria-label="t('world.maps.tools')">
      <div class="shiro-segmented" role="radiogroup" :aria-label="t('world.maps.tool')">
        <button
          v-for="x in TOOLS"
          :key="x"
          type="button"
          role="radio"
          :aria-checked="tool === x"
          :class="{ on: tool === x }"
          :data-testid="`map-tool-${x}`"
          @click="tool = x"
        >
          {{ t(`world.maps.tools_.${x}`) }}
        </button>
      </div>
      <label v-if="tool === 'pin' || tool === 'zone'" class="field">
        <span>{{ t('world.maps.place') }}</span>
        <ShiroSelect v-model="place" :aria-label="t('world.maps.place')">
          <option value="">{{ t('world.maps.choosePlace') }}</option>
          <option v-for="p in places" :key="p.id" :value="p.id">{{ p.name }}</option>
        </ShiroSelect>
      </label>
      <label v-if="tool === 'route'" class="field">
        <span>{{ t('world.maps.mode') }}</span>
        <ShiroSelect v-model="mode" :aria-label="t('world.maps.mode')">
          <option v-for="x in modes" :key="x" :value="x">{{ x }}</option>
        </ShiroSelect>
      </label>
      <button
        v-if="tool === 'zone'"
        type="button"
        class="shiro-button"
        :disabled="drawing.length < 3 || !place"
        data-testid="map-zone-finish"
        @click="finishZone"
      >
        {{ t('world.maps.finishZone') }}
      </button>
      <label class="field">
        <span>{{ t('world.maps.journey') }}</span>
        <ShiroSelect v-model="traveller" :aria-label="t('world.maps.journey')">
          <option value="">{{ t('world.maps.nobody') }}</option>
          <option v-for="c in characters" :key="c.id" :value="c.id">{{ c.name }}</option>
        </ShiroSelect>
      </label>
    </div>
    <p class="hint">{{ t(`world.maps.hints.${tool}`) }}</p>

    <div
      ref="stage"
      class="stage"
      :class="[`tool-${tool}`, { over }]"
      :style="{ aspectRatio: `1 / ${aspect}` }"
      data-testid="map-stage"
      @pointermove="vertexMove"
      @pointerup="vertexUp"
      @click.self="onStageClick"
      @dragover="onDragOver"
      @dragleave="over = false"
      @drop="onDrop"
    >
      <img v-if="urls[m.image]" class="image" :src="urls[m.image]" alt="" draggable="false" />
      <svg
        class="overlay"
        :viewBox="`0 0 ${VW} ${VH}`"
        preserveAspectRatio="none"
        aria-hidden="true"
        @click="onStageClick"
      >
        <g v-for="z in zones" :key="z.id">
          <polygon
            class="zone"
            :class="{ on: shape?.id === z.id }"
            :points="line(shape?.id === z.id ? shapePoints : z.points)"
            data-testid="map-zone"
            :data-entry="nameOf(z.entry)"
            @click.stop="tool === 'select' ? editShape('zone', z.id) : onStageClick($event)"
          />
        </g>
        <g v-for="r in routes" :key="r.id">
          <polyline
            class="route-hit"
            :points="line(r.points)"
            @pointerenter="hoverRoute = r.id"
            @pointerleave="hoverRoute = null"
            @click.stop="tool === 'select' ? editShape('route', r.id) : onStageClick($event)"
          />
          <polyline
            class="route"
            :class="[
              `mode-${r.mode ?? 'none'}`,
              { hot: hoverRoute === r.id || shape?.id === r.id },
            ]"
            :points="line(shape?.id === r.id ? shapePoints : r.points)"
            data-testid="map-route"
            :data-mode="r.mode"
          />
        </g>
        <polyline
          v-if="drawing.length > 1 || tool === 'zone'"
          class="drawing"
          :points="line(drawing)"
        />
        <polyline
          v-if="journeyLine.length > 1"
          class="journey"
          :points="line(journeyLine)"
          data-testid="journey-path"
        />
        <polyline v-if="measure.length === 2" class="measure" :points="line(measure)" />
        <circle
          v-for="(p, i) in drawing"
          :key="`d${i}`"
          class="vertex"
          :cx="sx(p)"
          :cy="sy(p)"
          r="5"
        />
      </svg>
      <span
        v-for="z in zones"
        :key="`zl${z.id}`"
        class="zone-label"
        :style="{
          left: `${(z.points.reduce((a, p) => a + p[0], 0) / z.points.length) * 100}%`,
          top: `${(z.points.reduce((a, p) => a + p[1], 0) / z.points.length) * 100}%`,
        }"
        >{{ nameOf(z.entry) }}</span
      >
      <button
        v-for="p in pins"
        :key="p.id"
        type="button"
        class="pin"
        :class="{ on: selected === p.id, nested: !!inner(p) }"
        :style="{ left: `${pinPoint(p)[0] * 100}%`, top: `${pinPoint(p)[1] * 100}%` }"
        :aria-label="
          inner(p) ? t('world.maps.pinNested', { name: nameOf(p.entry) }) : nameOf(p.entry)
        "
        :aria-pressed="selected === p.id"
        data-testid="map-pin"
        :data-entry="nameOf(p.entry)"
        @pointerdown="pinDown($event, p)"
        @pointermove="pinMove"
        @pointerup="pinUp(p)"
        @click.stop="onPinClick(p)"
        @dblclick.stop="inner(p) && w.openBoard(inner(p)!.id)"
      >
        <span class="dot" aria-hidden="true" />
        <span class="pin-name">{{ nameOf(p.entry) }}</span>
        <Layers v-if="inner(p)" :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <span
        v-for="(s, i) in steps.filter((x) => x.pin)"
        :key="`j${i}`"
        class="step-no"
        :style="{ left: `${s.pin!.x * 100}%`, top: `${s.pin!.y * 100}%` }"
        aria-hidden="true"
        >{{ i + 1 }}</span
      >
      <template v-if="shape">
        <button
          v-for="mp in midpoints"
          :key="`mid${mp.after}`"
          type="button"
          class="handle mid"
          :style="{ left: `${mp.p[0] * 100}%`, top: `${mp.p[1] * 100}%` }"
          :aria-label="t('world.maps.addPoint', { n: mp.after + 1, name: shapeName })"
          data-testid="map-handle-add"
          @pointerdown.stop="addPoint($event, mp.after, mp.p)"
          @pointermove="vertexMove"
          @pointerup="vertexUp"
          @keydown.enter.prevent="addPoint($event as unknown as PointerEvent, mp.after, mp.p)"
        />
        <template v-for="(pt, i) in shapePoints" :key="`v${i}`">
          <button
            v-if="movable(i)"
            type="button"
            class="handle"
            :style="{ left: `${pt[0] * 100}%`, top: `${pt[1] * 100}%` }"
            :aria-label="t('world.maps.point', { n: i + 1, name: shapeName })"
            data-testid="map-handle"
            @pointerdown.stop="vertexDown($event, i)"
            @pointermove="vertexMove"
            @pointerup="vertexUp"
            @click.stop
            @keydown="vertexKey($event, i)"
          />
        </template>
      </template>
      <p v-if="routeTip" class="tip" role="tooltip" data-testid="route-tip">{{ routeTip }}</p>
    </div>

    <label v-if="scenes.length" class="field slider">
      <span>{{
        t('world.map.asOf', {
          n: atIndex + 1,
          title: scenes[atIndex]?.title || t('write.untitled'),
        })
      }}</span>
      <input
        type="range"
        min="0"
        :max="scenes.length - 1"
        :value="atIndex"
        data-testid="map-slider"
        @input="at = Number(($event.target as HTMLInputElement).value)"
      />
    </label>

    <p v-if="measured" class="measured" data-testid="measure-result">
      {{ t('world.maps.measured', { length: measured }) }}
    </p>
    <p v-else-if="tool === 'measure' && !m.scale" class="hint">{{ t('world.maps.noScale') }}</p>

    <section v-if="pin" class="panel" data-testid="pin-panel" :aria-label="nameOf(pin.entry)">
      <h3>{{ nameOf(pin.entry) }}</h3>
      <div class="actions">
        <button type="button" class="shiro-button" @click="w.openEntry(pin.entry)">
          {{ t('world.maps.openEntry') }}
        </button>
        <button
          v-if="inner(pin)"
          type="button"
          class="shiro-button primary"
          data-testid="pin-open-map"
          @click="w.openBoard(inner(pin)!.id)"
        >
          {{ t('world.maps.openMap', { name: inner(pin)!.name }) }}
        </button>
        <button type="button" class="shiro-button" data-testid="pin-remove" @click="removePin">
          <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('world.maps.removePin')
          }}
        </button>
      </div>
      <label class="field">
        <span>{{ t('world.maps.from') }}</span>
        <ShiroSelect
          :model-value="pin.from ?? ''"
          :aria-label="t('world.maps.from')"
          @update:model-value="setPin({ from: String($event ?? '') })"
        >
          <option value="">{{ t('world.maps.always') }}</option>
          <option v-for="(s, i) in scenes" :key="s.id" :value="s.id">
            {{ i + 1 }} {{ s.title }}
          </option>
        </ShiroSelect>
      </label>
      <label class="field">
        <span>{{ t('world.maps.until') }}</span>
        <ShiroSelect
          :model-value="pin.until ?? ''"
          :aria-label="t('world.maps.until')"
          @update:model-value="setPin({ until: String($event ?? '') })"
        >
          <option value="">{{ t('world.maps.always') }}</option>
          <option v-for="(s, i) in scenes" :key="s.id" :value="s.id">
            {{ i + 1 }} {{ s.title }}
          </option>
        </ShiroSelect>
      </label>
    </section>

    <section v-if="shape" class="panel" data-testid="shape-panel" :aria-label="shapeName">
      <h3>{{ shapeName }}</h3>
      <p class="hint">{{ t('world.maps.reshapeHint') }}</p>
      <div class="actions">
        <button type="button" class="shiro-button" @click="shape = null">
          {{ t('world.maps.doneReshaping') }}
        </button>
      </div>
    </section>

    <section
      v-if="traveller"
      class="panel"
      data-testid="journey"
      :aria-label="t('world.maps.journeyOf', { name: nameOf(traveller) })"
    >
      <h3>{{ t('world.maps.journeyOf', { name: nameOf(traveller) }) }}</h3>
      <p v-if="journeyLength" class="hint">
        {{ t('world.maps.journeyLength', { length: journeyLength }) }}
      </p>
      <ol v-if="steps.length" class="steps">
        <li
          v-for="s in steps"
          :key="s.scene.id"
          data-testid="journey-step"
          :class="{ off: !s.pin }"
        >
          {{ s.scene.title }}: {{ nameOf(s.place) }}
          <button
            v-if="s.elsewhere"
            type="button"
            class="link"
            data-testid="journey-elsewhere"
            @click="w.openBoard(s.elsewhere.board.id, s.elsewhere.pin.id)"
          >
            {{ t('world.maps.journeyOn', { name: s.elsewhere.board.name }) }}
          </button>
        </li>
      </ol>
      <p v-else class="hint">{{ t('world.maps.noJourney') }}</p>
    </section>

    <details class="panel settings">
      <summary>{{ t('world.maps.settings') }}</summary>
      <form class="scale" data-testid="map-scale" @submit.prevent="saveScale">
        <label class="field">
          <span>{{ t('world.maps.scaleWidth') }}</span>
          <input
            v-model.number="scaleWidth"
            type="number"
            min="0"
            step="any"
            :aria-label="t('world.maps.scaleWidth')"
          />
        </label>
        <label class="field">
          <span>{{ t('world.maps.unit') }}</span>
          <input v-model="scaleUnit" type="text" :aria-label="t('world.maps.unit')" />
        </label>
        <button type="submit" class="shiro-button">{{ t('world.maps.saveScale') }}</button>
      </form>
      <label class="field">
        <span>{{ t('world.maps.inside') }}</span>
        <ShiroSelect
          :model-value="parentValue"
          :aria-label="t('world.maps.inside')"
          @update:model-value="setParent(String($event ?? ''))"
        >
          <option value="">{{ t('world.maps.insideNone') }}</option>
          <option v-for="p in parents" :key="p.value" :value="p.value">{{ p.label }}</option>
        </ShiroSelect>
      </label>
      <ul v-if="m.routes.length || m.zones.length" class="list">
        <li v-for="r in m.routes" :key="r.id">
          {{ nameOf(r.ends[0]) }} – {{ nameOf(r.ends[1]) }} · {{ r.mode ?? t('world.maps.noMode') }}
          <template v-if="dist(routeLength(m, r))"> · {{ dist(routeLength(m, r)) }}</template>
          <button
            type="button"
            class="link"
            :aria-pressed="shape?.id === r.id"
            @click="editShape('route', r.id)"
          >
            {{ t('world.maps.reshape') }}
          </button>
          <button
            type="button"
            class="x"
            :aria-label="
              t('world.maps.removeRoute', { a: nameOf(r.ends[0]), b: nameOf(r.ends[1]) })
            "
            @click="removeRoute(r.id)"
          >
            <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </li>
        <li v-for="z in m.zones" :key="z.id">
          {{ t('world.maps.zoneOf', { name: nameOf(z.entry) }) }}
          <button
            type="button"
            class="link"
            :aria-pressed="shape?.id === z.id"
            @click="editShape('zone', z.id)"
          >
            {{ t('world.maps.reshape') }}
          </button>
          <button
            type="button"
            class="x"
            :aria-label="t('world.maps.removeZone', { name: nameOf(z.entry) })"
            @click="removeZone(z.id)"
          >
            <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </details>
    <p class="sr-only" role="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.map-view {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.crumb {
  display: flex;
  gap: 6px;
  align-items: baseline;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.field input {
  padding: 4px 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  width: 110px;
}
.slider input {
  width: 260px;
}
.hint,
.measured {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.measured {
  color: var(--ink);
}
.stage {
  position: relative;
  width: 100%;
  border-radius: var(--radius-card);
  overflow: hidden;
  background: var(--paper-sunken);
  user-select: none;
}
.stage.over {
  outline: 2px dashed var(--focus);
  outline-offset: -2px;
}
.stage:not(.tool-select) {
  cursor: crosshair;
}
.image,
.overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.image {
  object-fit: fill;
  pointer-events: none;
}
.zone {
  fill: color-mix(in srgb, var(--label-indigo) 22%, transparent);
  stroke: var(--label-indigo);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}
.route,
.route-hit,
.drawing,
.journey,
.measure {
  fill: none;
  vector-effect: non-scaling-stroke;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.route {
  stroke: var(--ink);
  stroke-width: 2;
  pointer-events: none;
}
.route.mode-sea,
.route.mode-river {
  stroke: var(--label-indigo);
  stroke-dasharray: 6 5;
}
.route.hot {
  stroke-width: 4;
}
.route-hit {
  stroke: transparent;
  stroke-width: 16;
  pointer-events: stroke;
}
.drawing,
.measure {
  stroke: var(--focus);
  stroke-width: 2;
  stroke-dasharray: 4 4;
}
.journey {
  stroke: var(--vermilion);
  stroke-width: 3;
}
.vertex {
  fill: var(--focus);
}
.zone.on {
  stroke: var(--focus);
}
.handle {
  position: absolute;
  width: 12px;
  height: 12px;
  padding: 0;
  transform: translate(-50%, -50%);
  border: 2px solid var(--focus);
  border-radius: 50%;
  background: var(--sheet);
  cursor: grab;
  touch-action: none;
}
.handle.mid {
  width: 9px;
  height: 9px;
  border-style: dashed;
  opacity: 0.8;
  cursor: copy;
}
.handle:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.pin {
  position: absolute;
  transform: translate(-6px, -6px);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  font-weight: 500;
  cursor: pointer;
  touch-action: none;
}
.pin .dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--vermilion);
  box-shadow: 0 0 0 2px var(--sheet);
}
.pin.on .dot {
  box-shadow:
    0 0 0 2px var(--sheet),
    0 0 0 4px var(--focus);
}
.pin-name {
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--sheet) 85%, transparent);
}
.pin:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.zone-label {
  position: absolute;
  transform: translate(-50%, -50%);
  font: var(--type-ui-label);
  color: var(--ink);
  pointer-events: none;
}
.step-no {
  position: absolute;
  transform: translate(-50%, -150%);
  min-width: 16px;
  padding: 0 4px;
  border-radius: var(--radius-pill);
  background: var(--vermilion);
  color: var(--on-vermilion);
  font: var(--type-mono-count);
  text-align: center;
  pointer-events: none;
}
.tip {
  position: absolute;
  left: 12px;
  bottom: 12px;
  margin: 0;
  padding: 4px 8px;
  border-radius: var(--radius-md);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
}
.panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--sheet);
}
.panel h3 {
  margin: 0;
  color: var(--ink);
}
.panel summary {
  font: var(--type-ui-body-strong);
  color: var(--ink);
  cursor: pointer;
}
.actions,
.scale {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.steps,
.list {
  margin: 0;
  padding-left: 20px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.list {
  list-style: none;
  padding: 0;
}
.steps .off {
  color: var(--ink-muted);
}
.x {
  border: 0;
  padding: 2px 4px;
  background: none;
  color: var(--ink-muted);
}
</style>
