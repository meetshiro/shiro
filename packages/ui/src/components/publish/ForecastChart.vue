<script setup lang="ts">
import { localDay } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// The book's words over time against the plan: the dashed line from where the book started to the
// target on the deadline, the words written as a solid line, and the pace carried on, dotted, to
// the day the target falls. One scale for everything; labels name values the chart reaches.
const props = defineProps<{
  /** Words in the book at the end of each day, oldest first, ending today. */
  points: { day: string; words: number }[]
  target: number
  deadline: string | null
  finish: string | null
}>()
const { t, n, d } = useI18n()

const W = 320
const H = 120
const L = 8
const R = 40
const T = 10
const B = 18
const ms = (iso: string) => new Date(`${iso}T12:00:00`).getTime()

const span = computed(() => {
  const first = props.points[0]?.day ?? new Date().toISOString().slice(0, 10)
  const last = props.points.at(-1)?.day ?? first
  const ends = [last, props.deadline, props.finish].filter((x): x is string => !!x)
  // The projection may run far past the deadline: show up to a year past the last point at most.
  const cap = ms(last) + 365 * 86_400_000
  const end = Math.min(cap, Math.max(...ends.map(ms)))
  return { start: ms(first), end: Math.max(end, ms(first) + 86_400_000) }
})
const top = computed(() => Math.max(props.target, ...props.points.map((p) => p.words)))
const x = (iso: string) =>
  L +
  ((Math.min(ms(iso), span.value.end) - span.value.start) / (span.value.end - span.value.start)) *
    (W - L - R)
const y = (w: number) => T + (1 - w / top.value) * (H - T - B)

const actual = computed(() =>
  props.points
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.words).toFixed(1)}`)
    .join(' '),
)
const startPoint = computed(() => props.points[0])
const today = computed(() => props.points.at(-1))
const ticks = computed(() => [0, Math.round(top.value / 2), top.value])
const label = computed(() =>
  t('progress.chartLabel', {
    target: n(props.target, 'count'),
    date: props.deadline ? d(new Date(`${props.deadline}T12:00:00`), 'day') : '',
  }),
)
const month = (iso: string) => d(new Date(`${iso}T12:00:00`), 'short')
const endDay = computed(() => localDay(new Date(span.value.end)))
</script>

<template>
  <svg class="chart" :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="label">
    <g class="grid">
      <line v-for="v in ticks" :key="v" :x1="L" :x2="W - R" :y1="y(v)" :y2="y(v)" />
    </g>
    <g class="labels">
      <text v-for="v in ticks" :key="v" :x="W - R + 4" :y="y(v) + 3">{{ n(v, 'count') }}</text>
      <text v-if="startPoint" :x="L" :y="H - 4">{{ month(startPoint.day) }}</text>
      <text :x="W - R" :y="H - 4" text-anchor="end">{{ month(endDay) }}</text>
    </g>
    <line
      v-if="deadline && startPoint"
      class="plan"
      :x1="x(startPoint.day)"
      :y1="y(startPoint.words)"
      :x2="x(deadline)"
      :y2="y(target)"
    />
    <path class="actual" :d="actual" />
    <line
      v-if="finish && today"
      class="ahead"
      :x1="x(today.day)"
      :y1="y(today.words)"
      :x2="x(finish)"
      :y2="y(target)"
    />
    <circle v-if="today" class="dot" :cx="x(today.day)" :cy="y(today.words)" r="3" />
  </svg>
</template>

<style scoped>
.chart {
  display: block;
  width: 100%;
  max-width: 480px;
  height: auto;
}
.grid line {
  stroke: var(--line);
  stroke-width: 1;
}
.labels text {
  font: 400 9px var(--font-sans);
  fill: var(--ink-faint);
}
.plan {
  stroke: var(--line-control);
  stroke-width: 1.5;
  stroke-dasharray: 4 4;
}
.actual {
  fill: none;
  stroke: var(--ink);
  stroke-width: 2;
  stroke-linejoin: round;
}
.ahead {
  stroke: var(--ink);
  stroke-width: 1.5;
  stroke-dasharray: 1 3;
  stroke-linecap: round;
}
.dot {
  fill: var(--ink);
}
</style>
