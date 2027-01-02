<script setup lang="ts">
import { stillMotion } from '../../motion'
import type { Positions, RelationLine } from '@shiro/core'
import { Maximize, Minus, Plus } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

// The Web and Focus views of the relationship map (docs/world/relationship-map.md): people and
// groups on a canvas that pans and zooms, lines drawn by type family, labels on hover or focus.
// The page owns the data and the positions; this draws them and reports what the writer does.

export interface CanvasNode {
  id: string
  name: string
  kind: 'character' | 'group' | string
  /** Radius in canvas units. */
  r: number
  initials: string
  face?: string
  pov: boolean
  /** A line under the name: "leads the Guild". */
  meta?: string
  faded: boolean
  centre: boolean
}

export interface CanvasEdge {
  key: string
  from: string
  to: string
  line: RelationLine
  /** Shown on the line when labels are on, or on hover. */
  label: string
  /** Always labelled: the focused person's lines. */
  labelled: boolean
  card: { title: string; detail: string }
  state: 'normal' | 'new' | 'ended' | 'flagged' | 'dim'
  /** Offset of the curve, for a second line between the same pair. */
  bend: number
}

export interface CanvasHull {
  id: string
  name: string
  members: string[]
}

export interface CanvasSuggestion {
  key: string
  a: string
  b: string
  label: string
}

const props = defineProps<{
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  hulls: CanvasHull[]
  suggestions: CanvasSuggestion[]
  positions: Positions
  /** People can be dragged and moved with the keyboard, and the moves are kept. */
  editable: boolean
  /** Refit the view when this changes: a new focus, a new set of people. */
  fitKey: string
  label: string
}>()
const emit = defineEmits<{
  move: [id: string, at: { x: number; y: number }]
  moved: [id: string]
  select: [id: string]
  open: [id: string]
  relate: [from: string, to: string | null, at: { x: number; y: number }]
  escape: []
}>()
const { t } = useI18n()
const uid = useId()

// ---------------------------------------------------------------- shown positions

/** What is drawn: the page's positions, eased into place when they jump (a new focus). */
const shown = ref<Positions>({ ...props.positions })
let frame = 0
const calm = () => stillMotion()
watch(
  () => props.positions,
  (to) => {
    cancelAnimationFrame(frame)
    if (press.value?.moved || calm()) {
      shown.value = { ...to }
      return
    }
    const from = { ...shown.value }
    const start = performance.now()
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 320)
      const e = 1 - (1 - k) ** 3
      const next: Positions = {}
      for (const [id, p] of Object.entries(to)) {
        const a = from[id] ?? p
        next[id] = { x: a.x + (p.x - a.x) * e, y: a.y + (p.y - a.y) * e }
      }
      shown.value = next
      if (k < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  },
  { deep: true },
)
onBeforeUnmount(() => cancelAnimationFrame(frame))
const at = (id: string) => shown.value[id] ?? props.positions[id] ?? { x: 0, y: 0 }
const byId = computed(() => new Map(props.nodes.map((n) => [n.id, n])))

// ---------------------------------------------------------------- view box: pan and zoom

const svg = ref<SVGSVGElement | null>(null)
const box = ref({ x: 0, y: 0, w: 960, h: 560 })
const base = ref(960)
/** The canvas's size on screen. */
const size = ref({ w: 960, h: 560 })
/**
 * Canvas units per pixel on screen. Faces, names and labels are drawn at this scale, so they keep
 * their size whatever the zoom; zooming spreads people out or draws them together.
 */
const k = computed(() =>
  Math.max(box.value.w / Math.max(1, size.value.w), box.value.h / Math.max(1, size.value.h)),
)
/** Fits the view to everyone; on a narrow canvas only as far as names stay apart, unless `all`. */
function fit(all = false) {
  const pts = props.nodes.map((n) => props.positions[n.id] ?? { x: 0, y: 0 })
  if (!pts.length) return
  const el = svg.value
  if (el?.clientWidth) size.value = { w: el.clientWidth, h: el.clientHeight }
  const { w: cw, h: ch } = size.value
  const minX = Math.min(...pts.map((p) => p.x))
  const maxX = Math.max(...pts.map((p) => p.x))
  const minY = Math.min(...pts.map((p) => p.y))
  const maxY = Math.max(...pts.map((p) => p.y))
  // Room around everyone for faces and names, in pixels on screen.
  const kx = (maxX - minX) / Math.max(80, cw - Math.min(220, cw * 0.3))
  const ky = (maxY - minY) / Math.max(80, ch - Math.min(150, ch * 0.3))
  let kk = Math.max(kx, ky, 0.55)
  // A narrow canvas (a phone) cannot hold everyone apart: faces and names keep their size on
  // screen, so fitting them all piles them up. Zoom in until no two collide, at most 3 times past
  // the fit, and let the writer pan and pinch to the rest.
  if (cw < 640 && !all) kk = Math.min(kk, Math.max(apart(), kk / 3))
  const w = cw * kk
  const h = ch * kk
  box.value = { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2 + 8 * kk, w, h }
  base.value = w
}
/**
 * The most canvas units per pixel at which no two people overlap: each pair is apart enough
 * across (names side by side) or down (a face and its name above the next).
 */
function apart(): number {
  const ns = props.nodes
  let k = Infinity
  for (let i = 0; i < ns.length; i++) {
    const a = ns[i]!
    const pa = props.positions[a.id] ?? { x: 0, y: 0 }
    for (let j = i + 1; j < ns.length; j++) {
      const b = ns[j]!
      const pb = props.positions[b.id] ?? { x: 0, y: 0 }
      const across = Math.max(a.r + b.r, (a.name.length + b.name.length) * 3.6) + 10
      const down = a.r + b.r + 26
      const fits = Math.max(Math.abs(pa.x - pb.x) / across, Math.abs(pa.y - pb.y) / down)
      k = Math.min(k, fits)
    }
  }
  return Number.isFinite(k) ? k : 1
}
let resize: ResizeObserver | undefined
onMounted(() => {
  fit()
  if (!svg.value || typeof ResizeObserver === 'undefined') return
  resize = new ResizeObserver(() => {
    const el = svg.value
    if (!el?.clientWidth) return
    const was = size.value
    size.value = { w: el.clientWidth, h: el.clientHeight }
    // Keep the same scale and centre when the canvas changes size.
    const b = box.value
    const kk = Math.max(b.w / was.w, b.h / was.h)
    const cx = b.x + b.w / 2
    const cy = b.y + b.h / 2
    const w = size.value.w * kk
    const h = size.value.h * kk
    box.value = { x: cx - w / 2, y: cy - h / 2, w, h }
    base.value = Math.max(base.value, w)
  })
  resize.observe(svg.value)
})
onBeforeUnmount(() => resize?.disconnect())
watch(
  () => props.fitKey,
  () => requestAnimationFrame(() => fit()),
)
const viewBox = computed(() => `${box.value.x} ${box.value.y} ${box.value.w} ${box.value.h}`)

function zoom(factor: number, around?: { x: number; y: number }) {
  const b = box.value
  const w = Math.min(base.value / 0.4, Math.max(base.value / 2.5, b.w / factor))
  const k = w / b.w
  const c = around ?? { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  box.value = { x: c.x - (c.x - b.x) * k, y: c.y - (c.y - b.y) * k, w, h: b.h * k }
}
function onWheel(e: WheelEvent) {
  zoom(Math.pow(1.0015, -e.deltaY), point(e))
}

/** A pointer's place in canvas units. */
function point(e: { clientX: number; clientY: number }) {
  const el = svg.value
  const m = el?.getScreenCTM()
  if (!el || !m) return { x: 0, y: 0 }
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
  return { x: p.x, y: p.y }
}

// ---------------------------------------------------------------- pointer: pan, drag, relate

type Press =
  | { mode: 'pan'; x: number; y: number; box: { x: number; y: number; w: number; h: number } }
  | { mode: 'drag'; id: string; x: number; y: number; moved: boolean }
  | { mode: 'link'; id: string; x: number; y: number; moved: boolean; to: { x: number; y: number } }
const press = ref<(Press & { moved?: boolean }) | null>(null)

/** Fingers on the canvas, for a pinch: two of them zoom around their middle. */
const fingers = new Map<number, { x: number; y: number }>()
let pinch: { d: number; box: { x: number; y: number; w: number; h: number } } | null = null
function track(e: PointerEvent) {
  if (e.pointerType !== 'touch') return
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (fingers.size === 2) {
    const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }]
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), box: { ...box.value } }
    press.value = null
  }
}
function pinchMove(e: PointerEvent): boolean {
  if (!fingers.has(e.pointerId)) return false
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (!pinch || fingers.size < 2) return false
  const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }]
  const d = Math.hypot(a.x - b.x, a.y - b.y)
  box.value = { ...pinch.box }
  zoom(d / Math.max(1, pinch.d), point({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }))
  return true
}
function untrack(e: PointerEvent) {
  fingers.delete(e.pointerId)
  if (fingers.size < 2) pinch = null
}
/**
 * A double tap opens, as a double click does: touch screens do not always send dblclick. A tap
 * waits a moment before it focuses, so the person is still under the finger for the second one.
 */
let pendingTap: { id: string; timer: ReturnType<typeof setTimeout> } | null = null
let lastOpen = 0
function open(id: string) {
  if (performance.now() - lastOpen < 500) return
  lastOpen = performance.now()
  emit('open', id)
}
function tapped(e: PointerEvent, id: string): boolean {
  if (e.pointerType !== 'touch') return false
  if (pendingTap) clearTimeout(pendingTap.timer)
  if (pendingTap?.id === id) {
    pendingTap = null
    open(id)
    return true
  }
  pendingTap = {
    id,
    timer: setTimeout(() => {
      pendingTap = null
      emit('select', id)
    }, 260),
  }
  return true
}
onBeforeUnmount(() => pendingTap && clearTimeout(pendingTap.timer))

function downCanvas(e: PointerEvent) {
  track(e)
  if (pinch) return
  if (e.button !== 0 || press.value) return
  press.value = { mode: 'pan', x: e.clientX, y: e.clientY, box: { ...box.value } }
  svg.value?.setPointerCapture(e.pointerId)
}
function downNode(e: PointerEvent, id: string) {
  if (e.button !== 0) return
  e.stopPropagation()
  track(e)
  if (pinch) return
  const p = point(e)
  press.value = e.shiftKey
    ? { mode: 'link', id, x: e.clientX, y: e.clientY, moved: false, to: p }
    : { mode: 'drag', id, x: e.clientX, y: e.clientY, moved: false }
  svg.value?.setPointerCapture(e.pointerId)
}
function downHandle(e: PointerEvent, id: string) {
  if (e.button !== 0) return
  e.stopPropagation()
  press.value = { mode: 'link', id, x: e.clientX, y: e.clientY, moved: false, to: point(e) }
  svg.value?.setPointerCapture(e.pointerId)
}
function onMove(e: PointerEvent) {
  if (pinchMove(e)) return
  const p = press.value
  if (!p) return
  const far = Math.hypot(e.clientX - p.x, e.clientY - p.y) > 4
  if (p.mode === 'pan') {
    const el = svg.value
    if (!el) return
    const k = p.box.w / el.clientWidth
    box.value = {
      ...p.box,
      x: p.box.x - (e.clientX - p.x) * k,
      y: p.box.y - (e.clientY - p.y) * Math.max(k, p.box.h / el.clientHeight),
    }
  } else if (p.mode === 'drag') {
    if (!props.editable || (!p.moved && !far)) return
    press.value = { ...p, moved: true }
    emit('move', p.id, point(e))
  } else press.value = { ...p, moved: p.moved || far, to: point(e) }
}
function onUp(e: PointerEvent) {
  untrack(e)
  const p = press.value
  press.value = null
  if (!p || p.mode === 'pan') return
  if (p.mode === 'drag') {
    if (p.moved) emit('moved', p.id)
    else if (!tapped(e, p.id)) emit('select', p.id)
    return
  }
  if (!p.moved) return emit('select', p.id)
  const q = point(e)
  const hit = props.nodes.find(
    (n) => n.id !== p.id && Math.hypot(at(n.id).x - q.x, at(n.id).y - q.y) <= (n.r + 8) * k.value,
  )
  emit('relate', p.id, hit?.id ?? null, q)
}

function onKey(e: KeyboardEvent, id: string) {
  if (e.key === 'Enter') return emit('select', id)
  if (e.key === 'Escape') return emit('escape')
  if (e.key === 'o' || e.key === 'O') return emit('open', id)
  if (!props.editable) return
  const step = e.shiftKey ? 40 : 10
  const delta: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }
  const d = delta[e.key]
  if (!d) return
  e.preventDefault()
  const p = props.positions[id] ?? { x: 0, y: 0 }
  emit('move', id, { x: p.x + d[0], y: p.y + d[1] })
  emit('moved', id)
}

// ---------------------------------------------------------------- hover and labels

const hoverNode = ref<string | null>(null)
const focusNode = ref<string | null>(null)
const hoverEdge = ref<string | null>(null)
const active = computed(() => hoverNode.value ?? focusNode.value)
const handleOn = computed(() => (press.value ? null : active.value))

function curve(e: CanvasEdge) {
  const a = at(e.from)
  const b = at(e.to)
  if (!e.bend)
    return { d: `M ${a.x} ${a.y} L ${b.x} ${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
  const c = {
    x: (a.x + b.x) / 2 + (-(b.y - a.y) / len) * e.bend * k.value,
    y: (a.y + b.y) / 2 + ((b.x - a.x) / len) * e.bend * k.value,
  }
  return {
    d: `M ${a.x} ${a.y} Q ${c.x} ${c.y} ${b.x} ${b.y}`,
    mid: { x: (a.x + 2 * c.x + b.x) / 4, y: (a.y + 2 * c.y + b.y) / 4 },
  }
}
const drawn = computed(() =>
  props.edges
    .filter((e) => byId.value.has(e.from) && byId.value.has(e.to))
    .map((e) => {
      const c = curve(e)
      const tag =
        e.state === 'new' ? t('world.map.isNew') : e.state === 'ended' ? t('world.map.ended') : ''
      const show =
        e.labelled ||
        hoverEdge.value === e.key ||
        (!!active.value && (e.from === active.value || e.to === active.value)) ||
        !!tag
      const text = [tag, show ? e.label : ''].filter(Boolean).join(' · ')
      return { ...e, d: c.d, mid: c.mid, text, w: text.length * 6.6 + 20 }
    }),
)
const hints = computed(() =>
  props.suggestions
    .filter((s) => byId.value.has(s.a) && byId.value.has(s.b))
    .map((s) => {
      const a = at(s.a)
      const b = at(s.b)
      return {
        ...s,
        a1: a,
        b1: b,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        w: s.label.length * 6.4 + 20,
      }
    }),
)
/** The convex hull of some points, for a group's area (monotone chain). */
function convex(pts: { x: number; y: number }[]) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y)
  if (p.length < 3) return p
  const cross = (o: (typeof p)[0], a: (typeof p)[0], b: (typeof p)[0]) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: typeof p = []
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0)
      lower.pop()
    lower.push(q)
  }
  const upper: typeof p = []
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0)
      upper.pop()
    upper.push(q)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}
/**
 * A group's area: its members and the group itself, wrapped by a thick round-joined stroke along
 * their hull, so it hugs them and leaves out whoever stands between.
 */
const hulls = computed(() =>
  props.hulls
    .map((h) => {
      const ids = [h.id, ...h.members].filter((id) => byId.value.has(id))
      if (ids.length < 2) return null
      const kk = k.value
      const pts = convex(ids.map((id) => at(id)))
      const d = `M ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`
      const pad = Math.max(...ids.map((id) => byId.value.get(id)!.r)) + 14
      const top = pts.reduce((a, b) => (b.y < a.y ? b : a))
      return { ...h, d, pad: pad * 2, label: { x: top.x, y: top.y - (pad - 12) * kk } }
    })
    .filter((h): h is NonNullable<typeof h> => !!h),
)
/** The card for a hovered line, placed over the canvas in percent of the view box. */
const card = computed(() => {
  const e = drawn.value.find((x) => x.key === hoverEdge.value)
  if (!e || press.value) return null
  const b = box.value
  return {
    ...e.card,
    left: `${((e.mid.x - b.x) / b.w) * 100}%`,
    top: `${((e.mid.y - b.y) / b.h) * 100}%`,
  }
})
const drawing = computed(() => {
  const p = press.value
  if (!p || p.mode !== 'link' || !p.moved) return null
  return { from: at(p.id), to: p.to }
})
</script>

<template>
  <div class="canvas-wrap" data-own-keys>
    <svg
      ref="svg"
      class="canvas"
      :viewBox="viewBox"
      preserveAspectRatio="xMidYMid meet"
      role="group"
      :aria-label="label"
      data-testid="relation-canvas"
      @pointerdown="downCanvas"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="(untrack($event), (press = null))"
      @wheel.prevent="onWheel"
    >
      <defs>
        <clipPath v-for="n in nodes.filter((x) => x.face)" :id="`${uid}-${n.id}`" :key="n.id">
          <circle :r="n.r - 2" />
        </clipPath>
      </defs>
      <g class="hulls" aria-hidden="true">
        <g v-for="h in hulls" :key="h.id">
          <path :d="h.d" class="hull" :style="{ strokeWidth: `${h.pad}px` }" />
          <text class="hull-name" :transform="`translate(${h.label.x} ${h.label.y}) scale(${k})`">
            {{ h.name }}
          </text>
        </g>
      </g>
      <g class="edges" aria-hidden="true">
        <g v-for="s in hints" :key="s.key" class="hint" data-testid="map-suggestion">
          <line :x1="s.a1.x" :y1="s.a1.y" :x2="s.b1.x" :y2="s.b1.y" />
          <g :transform="`translate(${s.mid.x} ${s.mid.y}) scale(${k})`">
            <rect :x="-s.w / 2" y="-11" :width="s.w" height="22" rx="11" />
            <text dy="4">{{ s.label }}</text>
          </g>
        </g>
        <g
          v-for="e in drawn"
          :key="e.key"
          :class="['edge', `l-${e.line}`, e.state]"
          :data-edge="e.key"
          @pointerenter="hoverEdge = e.key"
          @pointerleave="hoverEdge = hoverEdge === e.key ? null : hoverEdge"
        >
          <path v-if="e.state === 'new' || e.state === 'flagged'" :d="e.d" class="glow" />
          <path :d="e.d" class="stroke" />
          <path :d="e.d" class="hit" />
        </g>
        <line
          v-if="drawing"
          :x1="drawing.from.x"
          :y1="drawing.from.y"
          :x2="drawing.to.x"
          :y2="drawing.to.y"
          class="drawing"
        />
      </g>
      <g
        v-for="n in nodes"
        :key="n.id"
        class="node"
        :class="[n.kind, { faded: n.faded, pov: n.pov, centre: n.centre }]"
        role="button"
        tabindex="0"
        :aria-label="n.name"
        :data-name="n.name"
        data-testid="map-node"
        :transform="`translate(${at(n.id).x} ${at(n.id).y}) scale(${k})`"
        @pointerdown="downNode($event, n.id)"
        @pointerenter="hoverNode = n.id"
        @pointerleave="hoverNode = hoverNode === n.id ? null : hoverNode"
        @focus="focusNode = n.id"
        @blur="focusNode = focusNode === n.id ? null : focusNode"
        @dblclick="open(n.id)"
        @keydown="onKey($event, n.id)"
      >
        <rect
          v-if="n.kind === 'group'"
          :x="-n.r"
          :y="-n.r"
          :width="n.r * 2"
          :height="n.r * 2"
          :rx="n.r / 2.5"
          class="face"
        />
        <circle v-else :r="n.r" class="face" />
        <image
          v-if="n.face"
          :href="n.face"
          :x="-n.r"
          :y="-n.r"
          :width="n.r * 2"
          :height="n.r * 2"
          preserveAspectRatio="xMidYMid slice"
          :clip-path="`url(#${uid}-${n.id})`"
        />
        <text
          v-else
          class="ini"
          :dy="n.r * 0.13"
          :style="{ fontSize: `${Math.round(n.r * 0.72)}px` }"
        >
          {{ n.initials }}
        </text>
        <text class="name" :dy="n.r + 17">{{ n.name }}</text>
        <text v-if="n.meta" class="meta" :dy="n.r + 31">{{ n.meta }}</text>
      </g>
      <g class="labels" aria-hidden="true">
        <template v-for="e in drawn" :key="`t${e.key}`">
          <g
            v-if="e.text"
            :class="['pill', `l-${e.line}`, e.state]"
            :transform="`translate(${e.mid.x} ${e.mid.y}) scale(${k})`"
          >
            <rect :x="-e.w / 2" y="-11" :width="e.w" height="22" rx="11" />
            <text dy="4">{{ e.text }}</text>
          </g>
        </template>
      </g>
      <g
        v-if="handleOn && byId.get(handleOn)"
        class="handle"
        :transform="`translate(${at(handleOn).x + (byId.get(handleOn)!.r + 12) * k} ${at(handleOn).y}) scale(${k})`"
        data-testid="relate-handle"
        @pointerenter="hoverNode = handleOn"
        @pointerdown="downHandle($event, handleOn!)"
      >
        <title>{{ t('world.map.handle', { name: byId.get(handleOn)!.name }) }}</title>
        <circle r="11" />
        <path d="M -5 0 H 5 M 0 -5 V 5" />
      </g>
    </svg>
    <div v-if="card" class="card" :style="{ left: card.left, top: card.top }" role="status">
      <strong>{{ card.title }}</strong>
      <span v-if="card.detail">{{ card.detail }}</span>
    </div>
    <div class="zoom">
      <button type="button" :aria-label="t('world.map.zoomIn')" @click="zoom(1.25)">
        <Plus :size="16" aria-hidden="true" />
      </button>
      <button type="button" :aria-label="t('world.map.zoomOut')" @click="zoom(0.8)">
        <Minus :size="16" aria-hidden="true" />
      </button>
      <button type="button" :aria-label="t('world.map.fit')" @click="fit(true)">
        <Maximize :size="16" aria-hidden="true" />
      </button>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.canvas-wrap {
  position: relative;
  min-width: 0;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--line);
  overflow: hidden;
}
.canvas {
  display: block;
  width: 100%;
  height: 560px;
  touch-action: none;
  user-select: none;
  cursor: grab;
}
@media (max-width: 720px) {
  .canvas {
    height: 420px;
  }
}
/* A phone: most of the screen under the map's one row of controls. */
@media (max-width: 699px) {
  .canvas {
    height: max(360px, calc(100svh - 230px));
  }
}
.hull,
.edge path,
.hint line,
.drawing {
  vector-effect: non-scaling-stroke;
}
.hull {
  fill: color-mix(in srgb, var(--label-slate) 9%, var(--sheet));
  stroke: color-mix(in srgb, var(--label-slate) 9%, var(--sheet));
  stroke-linejoin: round;
  stroke-linecap: round;
}
.hull-name {
  font: 600 11px var(--font-sans);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  fill: var(--label-slate);
  text-anchor: middle;
}
.edge .stroke {
  fill: none;
  stroke-linecap: round;
}
.edge .hit {
  fill: none;
  stroke: transparent;
  stroke-width: 14;
  pointer-events: stroke;
}
.edge .glow {
  fill: none;
  stroke-width: 12;
  stroke-linecap: round;
  opacity: 0.16;
}
.l-kin {
  --c: var(--ink);
  --w: 3;
  --dash: none;
}
.l-love {
  --c: var(--label-plum);
  --w: 2;
  --dash: none;
}
.l-allies {
  --c: var(--label-moss);
  --w: 2;
  --dash: 10 4;
}
.l-enemies {
  --c: var(--label-vermilion);
  --w: 2;
  --dash: 6 4;
}
.l-groups {
  --c: var(--label-slate);
  --w: 2;
  --dash: 1 5;
}
.l-other {
  --c: var(--ink-faint);
  --w: 1.5;
  --dash: none;
}
.edge .stroke,
.edge .glow {
  stroke: var(--c);
}
.edge .stroke {
  stroke-width: var(--w);
  stroke-dasharray: var(--dash);
}
.edge:hover .stroke {
  stroke-width: calc(var(--w) + 1.5);
}
.edge.flagged .stroke,
.edge.flagged .glow {
  stroke: var(--warning);
}
.edge.ended .stroke {
  stroke-dasharray: 2 6;
  opacity: 0.55;
}
.edge.dim {
  opacity: 0.25;
}
.labels {
  pointer-events: none;
}
.pill rect {
  fill: var(--sheet);
  stroke: var(--c);
  stroke-width: 1.5;
}
.pill.ended rect {
  stroke-dasharray: 3 3;
}
.pill text,
.hint text {
  font: 500 12px var(--font-sans);
  fill: var(--ink);
  text-anchor: middle;
  pointer-events: none;
}
.hint line {
  stroke: var(--ai);
  stroke-width: 2.5;
  stroke-dasharray: 1 6;
  stroke-linecap: round;
}
.hint rect {
  fill: var(--ai-soft);
}
.hint text {
  fill: var(--ai);
}
.drawing {
  stroke: var(--ai);
  stroke-width: 2;
  stroke-dasharray: 4 4;
}
.node {
  cursor: pointer;
  outline: none;
}
.node .face {
  fill: var(--sheet-sunken);
  stroke: var(--line-strong);
  stroke-width: 1.5;
}
.node.group .face {
  fill: var(--sheet);
  stroke: var(--label-slate);
}
.node.pov .face,
.node.centre .face {
  stroke: var(--ink);
  stroke-width: 2.5;
}
.node:hover .face {
  stroke: var(--ai);
}
.node:focus-visible .face {
  stroke: var(--focus);
  stroke-width: 3;
}
.node.faded {
  opacity: 0.3;
}
.ini {
  font-family: var(--font-serif);
  font-weight: 500;
  fill: var(--ink);
  text-anchor: middle;
  pointer-events: none;
}
.name,
.meta {
  text-anchor: middle;
  paint-order: stroke;
  stroke: var(--sheet);
  stroke-width: 4px;
  stroke-linejoin: round;
  pointer-events: none;
}
.name {
  font: 500 13px var(--font-sans);
  fill: var(--ink);
}
.meta {
  font: 11px var(--font-sans);
  fill: var(--ink-muted);
}
.handle {
  cursor: crosshair;
}
.handle circle {
  fill: var(--ai);
}
.handle path {
  stroke: var(--on-ai);
  stroke-width: 2.2;
  stroke-linecap: round;
}
.card {
  position: absolute;
  transform: translate(-50%, calc(-100% - 14px));
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
  border-radius: var(--radius-card);
  background: var(--lift);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
  white-space: nowrap;
  pointer-events: none;
}
.card span {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.zoom {
  position: absolute;
  right: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}
.zoom button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  background: transparent;
  color: var(--ink);
}
@media (pointer: coarse) {
  .zoom button {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
.zoom button + button {
  border-top: 1px solid var(--line);
}
.zoom button:hover {
  background: var(--hover);
}
.zoom button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
</style>
