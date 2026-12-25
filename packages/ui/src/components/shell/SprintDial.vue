<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

// A kitchen timer for the sprint's length: drag round the dial, or use the arrow keys (5 minutes a
// step, 1 with Shift; Home and End for the ends). An hour is the full turn. Enter is left to the
// form, which starts the sprint.
const props = withDefaults(defineProps<{ min?: number; max?: number }>(), { min: 5, max: 60 })
const minutes = defineModel<number>({ required: true })
const { t } = useI18n()

const C = 110
const R = 86
const clampM = (m: number) => Math.max(props.min, Math.min(props.max, Math.round(m)))
const knob = computed(() => {
  const a = (minutes.value / 60) * 2 * Math.PI - Math.PI / 2
  return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) }
})
const arc = computed(() => {
  const f = minutes.value / 60
  if (f >= 0.999) return `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R}`
  const { x, y } = knob.value
  return `M ${C} ${C - R} A ${R} ${R} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}`
})
const ticks = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * 2 * Math.PI - Math.PI / 2
  const r2 = i % 3 ? 104 : 107
  return {
    x1: C + 101 * Math.cos(a),
    y1: C + 101 * Math.sin(a),
    x2: C + r2 * Math.cos(a),
    y2: C + r2 * Math.sin(a),
  }
})

const el = ref<HTMLElement | null>(null)
const dragging = ref(false)
function fromPointer(e: PointerEvent) {
  const r = el.value!.getBoundingClientRect()
  let a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
  a += Math.PI / 2
  if (a < 0) a += 2 * Math.PI
  const step = e.shiftKey ? 1 : 5
  let m = Math.round(((a / (2 * Math.PI)) * 60) / step) * step
  // At the top the dial is either empty or full: whichever side the hand came from.
  if (m === 0 || m === 60) m = minutes.value > 30 ? 60 : props.min
  minutes.value = clampM(m)
}
function down(e: PointerEvent) {
  dragging.value = true
  el.value?.setPointerCapture(e.pointerId)
  el.value?.focus()
  fromPointer(e)
}
function move(e: PointerEvent) {
  if (dragging.value) fromPointer(e)
}
function up() {
  dragging.value = false
}
function key(e: KeyboardEvent) {
  const s = e.shiftKey ? 1 : 5
  const m = minutes.value
  let next: number
  if (e.key === 'ArrowUp' || e.key === 'ArrowRight')
    next = e.shiftKey ? m + 1 : Math.floor(m / s) * s + s
  else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft')
    next = e.shiftKey ? m - 1 : Math.ceil(m / s) * s - s
  else if (e.key === 'PageUp') next = m + 15
  else if (e.key === 'PageDown') next = m - 15
  else if (e.key === 'Home') next = props.min
  else if (e.key === 'End') next = props.max
  else return
  e.preventDefault()
  minutes.value = clampM(next)
}
</script>

<template>
  <div
    ref="el"
    class="sprint-dial"
    :class="{ dragging }"
    role="slider"
    tabindex="0"
    :aria-label="t('sprint.length')"
    :aria-valuemin="props.min"
    :aria-valuemax="props.max"
    :aria-valuenow="minutes"
    :aria-valuetext="t('sprint.minutesLong', { n: minutes })"
    data-testid="sprint-dial"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @keydown="key"
  >
    <svg viewBox="0 0 220 220" aria-hidden="true">
      <line
        v-for="(x, i) in ticks"
        :key="i"
        :x1="x.x1"
        :y1="x.y1"
        :x2="x.x2"
        :y2="x.y2"
        class="tick"
      />
      <circle :cx="C" :cy="C" :r="R" class="track" />
      <path :d="arc" class="arc" />
      <circle :cx="knob.x" :cy="knob.y" r="11" class="knob" />
    </svg>
    <span class="read" aria-hidden="true">
      <b>{{ minutes }}</b>
      <small>{{ t('sprint.minutesWord', minutes) }}</small>
    </span>
  </div>
</template>

<style scoped>
.sprint-dial {
  position: relative;
  width: 188px;
  aspect-ratio: 1;
  margin: 4px auto 0;
  border-radius: 50%;
  touch-action: none;
  cursor: grab;
  user-select: none;
}
.sprint-dial.dragging {
  cursor: grabbing;
}
.sprint-dial:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 4px;
}
svg {
  display: block;
  width: 100%;
  height: 100%;
}
.tick {
  stroke: var(--ink-faint);
  stroke-width: 1.5;
  stroke-linecap: round;
}
.track {
  fill: none;
  stroke: var(--sheet-sunken);
  stroke-width: 14;
}
.arc {
  fill: none;
  stroke: var(--ink);
  stroke-width: 14;
  stroke-linecap: round;
}
.knob {
  fill: var(--sheet);
  stroke: var(--ink);
  stroke-width: 2.5;
}
.read {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  text-align: center;
  pointer-events: none;
}
.read b {
  font: var(--type-display);
  font-size: 52px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.read small {
  margin-top: 2px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
