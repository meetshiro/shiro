<script setup lang="ts">
import RollingNumber from './RollingNumber.vue'
import { beatTextOf, openingLine, plainLines, sceneTension, tensionField } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BoardScene } from '../../composables/useBoard'
import type { Tone } from '../../composables/useCardColor'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'
import TensionMeter from './TensionMeter.vue'

// A scene at the Board's Compact zoom (docs/board, "Compact"): its number, title and words on one
// line, one line of what happens under it, so a whole chapter fits a screen and still reads. The
// line is the description; without one, the beat's prompt or the scene's opening line, fainter
// and in italic as on a card. Its tone from Colour by marks the left edge. Its tension shows as a
// small meter before its words when the tension field is on cards, as in All details.
const props = withDefaults(
  defineProps<{
    scene: BoardScene
    untitled: string
    /** The scene's number in the book. */
    number?: number | null
    /** Its label is on its chapter's heading: the dot is left out. */
    quietLabel?: boolean
    tone?: Tone | null
    current?: boolean
    selected?: boolean
    picked?: boolean
  }>(),
  { number: null, tone: null },
)
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const structures = useStructuresStore()
const s = computed(() => props.scene)
/** Whether the project keeps descriptions on cards (the Display menu's Cards show). */
const lineOn = computed(() => {
  void workspace.version
  const off = workspace.vault?.project.details?.offCards
  return !(Array.isArray(off) && off.includes('synopsis'))
})
const line = computed<{ text: string; own: boolean } | null>(() => {
  void workspace.version
  if (!lineOn.value) return null
  // One line: the description's words, without its Markdown.
  const own = plainLines(s.value.info.synopsis)
  if (own) return { text: own, own: true }
  const stand =
    beatTextOf(s.value.node, structures.book) ||
    (s.value.node.words ? openingLine(workspace.vault?.bodyOf(s.value.node.id) ?? '') : '')
  return stand ? { text: stand, own: false } : null
})
const tensionDef = computed(() => tensionField(s.value.fields.map((f) => f.def)))
const tension = computed(() => {
  const d = tensionDef.value
  return d?.card ? sceneTension(s.value.node, [d]) : null
})
/** Its words; a scene not started is outlined, which says so without taking the title's room. */
const words = computed(() =>
  s.value.node.words ? t('board.words', { n: n(s.value.node.words, 'count') }) : '',
)
</script>

<template>
  <div
    class="brief"
    :class="{ todo: !s.node.words, current, selected, picked, toned: !!tone }"
    :style="tone ? { '--tone': tone.color } : undefined"
    :data-tone="tone?.name"
    data-testid="board-brief"
  >
    <span class="head">
      <span v-if="number !== null" class="num"><RollingNumber :value="number" /></span>
      <span
        v-if="s.label && !quietLabel"
        class="dot"
        :style="{ background: `var(--label-${s.label.color})` }"
        :title="s.label.name"
      />
      <b class="name">{{ s.node.title || untitled }}</b>
      <TensionMeter
        v-if="tension !== null"
        class="meter"
        :value="tension"
        :name="tensionDef!.name"
        small
        data-testid="brief-tension"
      />
      <span v-if="words" class="words">{{ words }}</span>
      <span v-else class="sr-only">{{ t('board.notStarted') }}</span>
    </span>
    <span v-if="line" class="line" :class="{ stand: !line.own }">{{ line.text }}</span>
  </div>
</template>

<style scoped>
.brief {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--card);
  box-shadow: 0 0 0 1px var(--card-edge);
  color: var(--ink);
  text-align: left;
  transition:
    transform var(--dur-press) var(--ease-out),
    box-shadow var(--dur-press) var(--ease);
}
[data-contrast='high'] .brief {
  --card-edge: var(--line-control);
}
.brief:hover {
  box-shadow: 0 0 0 1px var(--line-strong);
}
.brief.todo {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--line-strong);
}
.brief.current {
  box-shadow: 0 0 0 1px var(--ink-muted);
}
.brief.selected {
  box-shadow: 0 0 0 1.5px var(--ink);
}
.brief.picked {
  box-shadow:
    var(--shadow-lift),
    0 0 0 2px var(--focus);
  transform: scale(1.02);
}
.brief.toned::before {
  content: '';
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--tone);
}
.head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.num,
.words {
  flex: none;
  font: var(--type-mono-count);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  transform: translateY(-3px);
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font: var(--type-card-title);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.meter {
  align-self: center;
}
.line {
  overflow: hidden;
  font: var(--type-synopsis);
  font-style: normal;
  color: var(--ink-muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.line.stand {
  font-style: italic;
  color: var(--ink-faint);
}
</style>
