<script setup lang="ts">
import { computed } from 'vue'

// A small drawing of one page look: the same three lines of text, closer together or further
// apart for line spacing, and narrower or wider between the page's edges for page width. Used on
// the line spacing and width choices in Write's Display card and in Settings › Appearance.
const props = defineProps<{ kind: 'leading' | 'width'; value: string }>()

const LEADING: Record<string, number> = { tight: 3, normal: 4.5, loose: 6 }
const WIDTH: Record<string, number> = { narrow: 8, normal: 12, wide: 16 }

/** The three lines of text, the last one shorter, as a paragraph ends. */
const lines = computed(() => {
  if (props.kind === 'leading') {
    const gap = LEADING[props.value] ?? 4.5
    return [-1, 0, 1].map((n, i) => ({
      x1: 3,
      x2: i === 2 ? 13 : 19,
      y: 9 + n * gap,
    }))
  }
  const w = WIDTH[props.value] ?? 12
  const x1 = 11 - w / 2
  return [4.5, 9, 13.5].map((y, i) => ({ x1, x2: x1 + (i === 2 ? w * 0.6 : w), y }))
})
</script>

<template>
  <svg
    class="page-look"
    viewBox="0 0 22 18"
    width="22"
    height="18"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <template v-if="kind === 'width'">
      <!-- The page's edges, faint, so the width reads against them. -->
      <line class="edge" x1="1" y1="2" x2="1" y2="16" />
      <line class="edge" x1="21" y1="2" x2="21" y2="16" />
    </template>
    <line
      v-for="(l, i) in lines"
      :key="i"
      :x1="l.x1"
      :x2="l.x2"
      :y1="l.y"
      :y2="l.y"
      stroke-width="1.7"
    />
  </svg>
</template>

<style scoped>
.page-look {
  display: block;
  flex: none;
}
.page-look .edge {
  stroke-width: 1.2;
  opacity: 0.4;
}
</style>
