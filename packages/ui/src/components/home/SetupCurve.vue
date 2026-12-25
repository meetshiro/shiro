<script setup lang="ts">
import { placementsOf, placementsText, type BookTemplate } from '@shiro/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { curveHint, curveTitle } from './curveWords'
import { pageRect } from '../../uiZoom'

/**
 * Where the tension and the setup's second line land across the book, on a book template's setup
 * screen: the tension readers of the genre feel (the outline's `curve`), the second line (`line`,
 * Romance's heat) as the answers set it, rising at each of its cards in turn (the first kiss,
 * then the first night), and the reader's promises along the bottom. The cards the template lets the writer move
 * (`drag`) sit on the curve as handles: dragged, or moved with the arrow keys, they keep their
 * order, and the place is kept in the `at` answer. The title is the line's own, else one made from its
 * label, and the hint names the cards there are to drag in this book.
 */
const props = defineProps<{
  template: BookTemplate
  cards: { id: string; name: string; at: number; promise: boolean }[]
  /** How high the second line goes, 0 to 1: its question's answer among the choices. */
  level: number | null
}>()
const answers = defineModel<Record<string, string>>('answers', { required: true })
const { t, locale } = useI18n()

const W = 1000
const H = 200
const TOP = 34
const BOTTOM = 30
const x = (at: number) => (at / 100) * W
const y = (v: number) => H - BOTTOM - (v / 100) * (H - TOP - BOTTOM)

const curve = computed(() => props.template.extras.curve)
/** The tension at a place in the book, between the curve's points. */
function tension(at: number) {
  const c = curve.value
  if (!c.length) return 50
  if (at <= c[0]![0]) return c[0]![1]
  for (let i = 1; i < c.length; i++) {
    const [x1, y1] = c[i]!
    const [x0, y0] = c[i - 1]!
    if (at <= x1) return y0 + ((y1 - y0) * (at - x0)) / Math.max(1, x1 - x0)
  }
  return c[c.length - 1]![1]
}
const path = (pts: [number, number][]) =>
  pts.map(([a, v], i) => `${i ? 'L' : 'M'}${x(a).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
const tensionPath = computed(() => path(curve.value))

const handles = computed(() =>
  props.template.extras.drag.flatMap((id) => {
    const c = props.cards.find((x) => x.id === id)
    return c ? [{ id, name: c.name, at: c.at }] : []
  }),
)
const at = (id: string) => handles.value.find((h) => h.id === id)?.at

/**
 * The second line: none until its first card, then a step up at each card in turn, the answer's
 * level reached at the last (Romance's heat: up at the first kiss, to the top at the first night).
 * A card the answers leave out of the book is skipped: with the first kiss alone, the heat stays
 * low after it. The steps go in the order the cards fall, not the order `rises` names them, so
 * a card the writer drags past another still draws a line that only climbs.
 */
const linePath = computed(() => {
  const line = props.template.extras.line
  if (!line || props.level === null) return ''
  const top = 15 + props.level * 80
  const rises = line.rises
    .flatMap((id) => {
      const c = props.cards.find((x) => x.id === id)
      return c ? [c.at] : []
    })
    .sort((a, b) => a - b)
  if (!rises.length) return ''
  const pts: [number, number][] = [[0, 4]]
  if (rises.length === 1) {
    pts.push([rises[0]! - 1, 6], [rises[0]! + 1, top * 0.45], [100, top * 0.6])
    return path(pts)
  }
  rises.forEach((a, i) => {
    const after = top * (0.45 + (0.55 * i) / (rises.length - 1))
    const before = i ? top * (0.45 + (0.55 * (i - 1)) / (rises.length - 1) + 0.1) : 6
    pts.push([a - 1, before], [a + 1, after])
  })
  pts.push([100, top * 0.85])
  return path(pts)
})

const promises = computed(() => props.cards.filter((c) => c.promise))

const title = computed(() => curveTitle(props.template.extras.line, !!linePath.value, t))
const hint = computed(() =>
  curveHint(
    handles.value.map((h) => h.name),
    locale.value,
    t,
  ),
)

// ---------------------------------------------------------------- moving a card

const svg = ref<SVGSVGElement>()
const moving = ref<string | null>(null)

function place(id: string, to: number) {
  const ids = handles.value.map((h) => h.id)
  const i = ids.indexOf(id)
  const before = i > 0 ? at(ids[i - 1]!)! + 3 : 3
  const after = i < ids.length - 1 ? at(ids[i + 1]!)! - 3 : 97
  const p = placementsOf(answers.value)
  p[id] = Math.round(Math.min(after, Math.max(before, to)))
  answers.value = { ...answers.value, at: placementsText(p) }
}
function share(e: PointerEvent) {
  const r = svg.value!.getBoundingClientRect()
  return ((e.clientX - r.left) / r.width) * 100
}
function down(e: PointerEvent, id: string) {
  moving.value = id
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (moving.value) place(moving.value, share(e))
}
function up() {
  moving.value = null
}
function key(e: KeyboardEvent, id: string) {
  const d =
    e.key === 'ArrowRight' || e.key === 'ArrowUp'
      ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
        ? -1
        : 0
  if (!d) return
  e.preventDefault()
  place(id, (at(id) ?? 0) + d * (e.shiftKey ? 5 : 1))
}
// ---------------------------------------------------------------- labels that never overlap

/**
 * How far each card's name is lifted above its usual place, in pixels: two cards close on the
 * curve would put their names on one another ("The loss of the mentor" on "The price of magic"),
 * so after each layout a name that would cover one already placed goes up until it is clear
 * (docs/templates/README.md, “Setup screens”). Placed left to right, so the lifts stay put as the
 * writer drags.
 */
const lifts = ref<Record<string, number>>({})
const box = ref<HTMLElement>()
const GAP = 4
function layout() {
  const root = box.value
  if (!root) return
  // The dots first: a name never covers another card's dot.
  const placed: { left: number; right: number; top: number; bottom: number; dot?: string }[] = [
    ...root.querySelectorAll<HTMLElement>('.handle .dot'),
  ].map((el) => {
    const r = pageRect(el)
    const dot = el.closest<HTMLElement>('.handle')!.dataset.id!
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, dot }
  })
  const next: Record<string, number> = {}
  const labels = [...root.querySelectorAll<HTMLElement>('.handle .name')]
    .map((el) => {
      const id = el.closest<HTMLElement>('.handle')!.dataset.id!
      const r = pageRect(el)
      // Where it would be unlifted.
      const was = lifts.value[id] ?? 0
      return { id, left: r.left, right: r.right, top: r.top + was, bottom: r.bottom + was }
    })
    .sort((a, b) => a.left - b.left)
  for (const l of labels) {
    let lift = 0
    for (;;) {
      const hit = placed.find(
        (p) =>
          p.dot !== l.id &&
          l.left < p.right + GAP &&
          p.left < l.right + GAP &&
          l.top - lift < p.bottom + GAP &&
          p.top < l.bottom - lift + GAP,
      )
      if (!hit) break
      lift = l.bottom - hit.top + GAP
    }
    next[l.id] = lift
    placed.push({ left: l.left, right: l.right, top: l.top - lift, bottom: l.bottom - lift })
  }
  if (JSON.stringify(next) !== JSON.stringify(lifts.value)) lifts.value = next
}
watch(
  () => handles.value.map((h) => `${h.id}:${h.at}:${h.name}`).join('|'),
  () => void nextTick(layout),
)
let resized: ResizeObserver | null = null
onMounted(() => {
  void nextTick(layout)
  if (typeof ResizeObserver !== 'undefined' && box.value) {
    resized = new ResizeObserver(() => layout())
    resized.observe(box.value)
  }
})
onBeforeUnmount(() => resized?.disconnect())

/** The cards on the curve the writer has moved, which Put back returns to their places. */
const moved = computed(() => {
  const p = placementsOf(answers.value)
  return handles.value.filter((h) => h.id in p).length
})
function reset() {
  const rest = { ...answers.value }
  delete rest.at
  answers.value = rest
}
</script>

<template>
  <figure class="curve" data-testid="setup-curve">
    <figcaption class="head">
      <span class="title">{{ title }}</span>
      <span class="legend">
        <span><i class="key tension" />{{ t('home.create.setup.curve.tension') }}</span>
        <span v-if="linePath"><i class="key heat" />{{ template.extras.line?.label }}</span>
      </span>
    </figcaption>
    <div class="plot">
      <svg
        ref="svg"
        :viewBox="`0 0 ${W} ${H}`"
        preserveAspectRatio="none"
        class="chart"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
      >
        <line
          v-for="q in [25, 50, 75]"
          :key="q"
          :x1="x(q)"
          :x2="x(q)"
          :y1="TOP"
          :y2="H - BOTTOM"
          class="grid"
        />
        <line :x1="0" :x2="W" :y1="H - BOTTOM" :y2="H - BOTTOM" class="base" />
        <path :d="tensionPath" class="tension" />
        <path v-if="linePath" :d="linePath" class="heat" />
        <g v-for="p in promises" :key="p.id" class="promise">
          <title>{{ p.name }}</title>
          <circle :cx="x(p.at)" :cy="H - BOTTOM" r="4" />
        </g>
      </svg>
      <!-- The handles are HTML over the chart, so they keep their shape however wide it is. -->
      <div ref="box" class="handles">
        <button
          v-for="h in handles"
          :key="h.id"
          type="button"
          role="slider"
          class="handle"
          :class="{ moving: moving === h.id, start: h.at < 15, end: h.at > 85 }"
          :style="{ left: `${h.at}%`, top: `${(y(tension(h.at)) / H) * 100}%` }"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="h.at"
          :aria-valuetext="t('home.create.setup.curve.at', { name: h.name, at: h.at })"
          :aria-label="h.name"
          :data-testid="`setup-drag-${h.id}`"
          :data-id="h.id"
          @pointerdown="down($event, h.id)"
          @pointermove="move"
          @pointerup="up"
          @keydown="key($event, h.id)"
        >
          <span class="dot" />
          <span class="name" :style="lifts[h.id] ? { marginBottom: `${lifts[h.id]}px` } : undefined"
            >{{ h.name }} · {{ h.at }}%</span
          >
        </button>
      </div>
    </div>
    <p v-if="hint" class="foot">
      <span>{{ hint }}</span>
      <button
        v-if="moved"
        type="button"
        class="link"
        data-testid="setup-curve-reset"
        @click="reset"
      >
        {{ t('home.create.setup.curve.reset', moved) }}
      </button>
    </p>
  </figure>
</template>

<style scoped>
.curve {
  position: relative;
  margin: 0;
  padding: var(--space-3) var(--space-4) var(--space-2);
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-2);
  font: var(--type-ui-meta);
}
.title {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.legend {
  display: flex;
  gap: var(--space-3);
  color: var(--ink-muted);
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.key {
  width: 14px;
  height: 2px;
  border-radius: 1px;
}
.key.tension {
  background: var(--ink-muted);
}
.key.heat {
  background: var(--label-vermilion);
}
.chart,
.handles {
  display: block;
  width: 100%;
  height: 170px;
}
.plot {
  position: relative;
  margin-top: 4px;
}
.handles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.chart {
  overflow: visible;
  touch-action: none;
}
.grid {
  stroke: var(--line);
  stroke-dasharray: 4 6;
  vector-effect: non-scaling-stroke;
}
.base {
  stroke: var(--line-strong);
  vector-effect: non-scaling-stroke;
}
.tension,
.heat {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}
.tension {
  stroke: var(--ink-muted);
}
.heat {
  stroke: var(--label-vermilion);
  stroke-dasharray: 6 4;
}
.promise circle {
  fill: var(--label-vermilion);
  opacity: 0.55;
}
.handle {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: auto;
  border: 0;
  padding: 0;
  background: none;
  cursor: grab;
  touch-action: none;
  display: grid;
  justify-items: center;
}
.handle.moving {
  cursor: grabbing;
}
.dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--sheet);
  border: 2px solid var(--label-vermilion);
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.18);
}
.handle:hover .dot,
.handle.moving .dot {
  background: var(--label-vermilion);
}
.handle:focus-visible {
  outline: none;
}
.handle:focus-visible .dot {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.name {
  position: absolute;
  bottom: 22px;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font: var(--type-ui-caption);
  color: var(--ink);
  background: var(--sheet);
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  box-shadow: 0 0 0 1px var(--line);
}
/* Near either end of the book, a card's name runs inwards from its dot, so it stays on the curve. */
.handle.start .name {
  left: 0;
  transform: none;
}
.handle.end .name {
  left: auto;
  right: 0;
  transform: none;
}
.foot {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin: 2px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.link {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  color: var(--ink-muted);
  text-decoration: underline;
  cursor: pointer;
}
</style>
