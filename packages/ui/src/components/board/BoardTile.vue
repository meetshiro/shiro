<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BoardScene } from '../../composables/useBoard'
import type { Tone } from '../../composables/useCardColor'

// A scene zoomed out (docs/board, "Tiles"): a small block as tall as the scene is long against
// the book's longest, in its tone from Colour by, so the whole book's shape fits on a screen.
// Its title shows when there is room; its name, words and tone are in its label either way.
const props = defineProps<{
  scene: BoardScene
  /** The book's longest scene, in words. */
  longest: number
  tone: Tone | null
  selected?: boolean
  current?: boolean
  picked?: boolean
  untitled: string
}>()
const { t, n } = useI18n()
const MIN = 14
const MAX = 72
const height = computed(() => {
  const w = props.scene.node.words
  if (!w || !props.longest) return MIN
  return Math.round(MIN + (MAX - MIN) * Math.sqrt(w / props.longest))
})
const title = computed(() => {
  const s = props.scene
  const words = s.node.words
    ? t('board.words', { n: n(s.node.words, 'count') })
    : t('board.notStarted')
  return [s.node.title || props.untitled, props.tone?.name, words].filter(Boolean).join(' · ')
})
</script>

<template>
  <div
    class="tile"
    :class="{ todo: !scene.node.words, toned: !!tone, selected, current, picked }"
    :style="{ height: `${height}px`, ...(tone ? { '--tone': tone.color } : {}) }"
    :title="title"
    data-testid="board-tile"
  >
    <span v-if="height >= 28" class="name">{{ scene.node.title || untitled }}</span>
  </div>
</template>

<style scoped>
.tile {
  display: flex;
  align-items: flex-start;
  padding: 3px 6px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--card);
  box-shadow: 0 0 0 1px var(--card-edge);
  color: var(--ink);
  transition:
    transform var(--dur-press) var(--ease-out),
    box-shadow var(--dur-press) var(--ease);
}
.tile.toned {
  background: color-mix(in srgb, var(--tone) 75%, var(--sheet));
  box-shadow: 0 0 0 1px var(--tone);
}
.tile.todo {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--line-strong);
}
.tile.todo.toned {
  box-shadow: inset 0 0 0 1.5px var(--tone);
}
.tile.current {
  box-shadow: 0 0 0 1px var(--ink-muted);
}
.tile.selected {
  box-shadow: 0 0 0 1.5px var(--ink);
}
.tile.picked {
  box-shadow:
    var(--shadow-lift),
    0 0 0 2px var(--focus);
  transform: scale(1.04);
}
.name {
  overflow: hidden;
  font: var(--type-ui-caption);
  font-size: 12px;
  line-height: 15px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
