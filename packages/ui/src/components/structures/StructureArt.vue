<script setup lang="ts">
import type { BookStructure } from '@shiro/core'
import { computed } from 'vue'

// A book structure drawn in its own geometry (docs/structures): a line through the beats, a
// circle, panels, two lanes or blocks. Only an indication of its shape, never to scale with a book.
const props = defineProps<{ structure: BookStructure }>()

const W = 300
const H = 90
const L = 10
const X = (at: number) => L + (at / 100) * (W - 2 * L)
/** A tension line that rises with the book, turns, and falls off at the end. */
const tension = (t: number) => {
  const base = 0.18 + 0.55 * t + 0.16 * Math.sin(3 * Math.PI * t)
  return t > 0.92 ? base - 0.45 * ((t - 0.92) / 0.08) : base
}
const Y = (v: number) => H - 14 - v * (H - 28)

const art = computed(() => {
  const s = props.structure
  const beats = s.beats
  if (s.art === 'circle') {
    const r = 32
    return {
      kind: 'circle' as const,
      r,
      dots: beats.map((b) => {
        const a = ((-90 + b.at * 3.6) * Math.PI) / 180
        return { x: W / 2 + r * Math.cos(a), y: H / 2 + r * Math.sin(a), name: b.name }
      }),
    }
  }
  if (s.art === 'panels') {
    const n = s.parts.length
    const gap = 8
    const pw = (W - 2 * L - gap * (n - 1)) / n
    return {
      kind: 'panels' as const,
      panels: s.parts.map((p, i) => ({
        x: L + i * (pw + gap),
        w: pw,
        name: p.name,
        twist: n >= 3 && i === n - 2,
      })),
    }
  }
  if (s.art === 'blocks') {
    const cols = Math.min(9, beats.length)
    const cw = (W - 2 * L - (cols - 1) * 4) / cols
    return {
      kind: 'blocks' as const,
      cells: beats.map((b, i) => ({ x: L + (i % cols) * (cw + 4), y: 28, w: cw, name: b.name })),
    }
  }
  if (s.art === 'lanes') {
    const dist = (t: number) =>
      t < 0.5
        ? 1 - 1.6 * t
        : t < 0.75
          ? 0.2 + 3 * (t - 0.5)
          : Math.max(0.05, 0.95 - 3.6 * (t - 0.75))
    const path = (sign: 1 | -1) =>
      Array.from({ length: 51 }, (_, k) => {
        const t = k / 50
        return `${k ? 'L' : 'M'}${X(t * 100).toFixed(1)},${(H / 2 + sign * dist(t) * 30).toFixed(1)}`
      }).join('')
    return { kind: 'lanes' as const, a: path(-1), b: path(1) }
  }
  let d = ''
  for (let k = 0; k <= 60; k++) {
    const t = k / 60
    d += `${k ? 'L' : 'M'}${X(t * 100).toFixed(1)},${Y(tension(t)).toFixed(1)}`
  }
  return {
    kind: 'line' as const,
    d,
    bands: s.parts.map((p, i) => ({
      x: X(i ? s.parts[i - 1]!.to : 0),
      w: X(p.to) - X(i ? s.parts[i - 1]!.to : 0),
      odd: i % 2 === 1,
    })),
    dots: beats.map((b) => ({ x: X(b.at), y: Y(tension(b.at / 100)), name: b.name })),
  }
})
</script>

<template>
  <svg
    class="art"
    :viewBox="`0 0 ${W} ${H}`"
    role="img"
    :aria-label="structure.name"
    preserveAspectRatio="xMidYMid meet"
  >
    <template v-if="art.kind === 'line'">
      <rect
        v-for="(b, i) in art.bands"
        :key="i"
        :x="b.x"
        :y="H - 10"
        :width="b.w"
        height="6"
        :class="b.odd ? 'band odd' : 'band'"
      />
      <path :d="art.d" class="curve" />
      <circle v-for="(p, i) in art.dots" :key="i" :cx="p.x" :cy="p.y" r="3" class="dot">
        <title>{{ p.name }}</title>
      </circle>
    </template>
    <template v-else-if="art.kind === 'circle'">
      <path :d="`M${W / 2 - 46},${H / 2} A46,46 0 0 0 ${W / 2 + 46},${H / 2} Z`" class="half" />
      <circle :cx="W / 2" :cy="H / 2" :r="art.r" class="ring" />
      <circle v-for="(p, i) in art.dots" :key="i" :cx="p.x" :cy="p.y" r="3.2" class="dot">
        <title>{{ p.name }}</title>
      </circle>
    </template>
    <template v-else-if="art.kind === 'panels'">
      <g
        v-for="(p, i) in art.panels"
        :key="i"
        :transform="p.twist ? `rotate(-4 ${p.x + p.w / 2} ${H / 2})` : undefined"
      >
        <rect
          :x="p.x"
          y="16"
          :width="p.w"
          height="58"
          rx="4"
          :class="p.twist ? 'panel twist' : 'panel'"
        />
        <text :x="p.x + p.w / 2" :y="H / 2 + 6" text-anchor="middle" class="label">
          {{ p.name }}
        </text>
      </g>
    </template>
    <template v-else-if="art.kind === 'lanes'">
      <path :d="art.a" class="curve" />
      <path :d="art.b" class="curve accent" />
    </template>
    <template v-else>
      <rect
        v-for="(c, i) in art.cells"
        :key="i"
        :x="c.x"
        :y="c.y"
        :width="c.w"
        height="34"
        rx="3"
        class="panel"
      >
        <title>{{ c.name }}</title>
      </rect>
    </template>
  </svg>
</template>

<style scoped>
.art {
  display: block;
  width: 100%;
  height: auto;
}
.band {
  fill: var(--line-strong);
}
.band.odd {
  fill: var(--line);
}
.curve {
  fill: none;
  stroke: var(--ink);
  stroke-width: 1.6;
  stroke-linecap: round;
}
.curve.accent {
  stroke: var(--vermilion);
}
.dot {
  fill: var(--vermilion);
}
.ring {
  fill: none;
  stroke: var(--ink);
  stroke-width: 1.4;
}
.half {
  fill: var(--vermilion-soft);
}
.panel {
  fill: var(--sheet);
  stroke: var(--line-strong);
}
.panel.twist {
  stroke: var(--vermilion);
  stroke-width: 1.6;
}
.label {
  fill: var(--ink-muted);
  font: var(--type-ui-caption);
}
</style>
