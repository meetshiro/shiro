<script setup lang="ts">
import {
  beatTextOf,
  fieldValue,
  openingLine,
  parseShift,
  RATING_MAX,
  scenePass,
  structureBeatsOf,
  turnOf,
  type PassDef,
} from '@shiro/core'
import { ArrowUpRight, Check, GripVertical, PanelRight } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BoardColumn, BoardScene } from '../../composables/useBoard'
import { useFieldFormat } from '../../composables/useFieldFormat'
import { statusTone } from '../../composables/statusSteps'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'
import type { ListColumn } from './listColumns'
import RollingNumber from './RollingNumber.vue'
import StatusRing from './StatusRing.vue'
import TensionMeter from './TensionMeter.vue'
import MarkdownText from '../base/MarkdownText.vue'
import AgentFace from '../write/AgentFace.vue'
import { useSceneNews } from '../../composables/useSceneNews'

// What one List mode cell shows of its scene (docs/board, "List"). The table around it owns the
// cell itself (its focus, its editing, its drag); this only draws the value: figures as figures,
// tension as its meter, a value shift by the way it turns, the words against the scene's aim.
// What the scene's chapter says once on its heading (its status, its label) the cell keeps quiet.
const props = defineProps<{
  column: ListColumn
  scene: BoardScene
  /** The scene's chapter, when the list is in the book's order: what it says once. */
  chapter: BoardColumn | null
  number: number | null
  statuses: string[]
  passCovers: (pass: string, scene: string) => boolean
  /** Who the point of view is, left out of the cast when its own column shows. */
  povShown: boolean
}>()
const emit = defineEmits<{ open: []; details: [] }>()
const { t, n } = useI18n()
const format = useFieldFormat()
const structures = useStructuresStore()
const workspace = useWorkspaceStore()

const info = computed(() => props.scene.info)
const node = computed(() => props.scene.node)
/** What an outside agent changed in the scene, not looked at yet: its face by the title. */
const agent = props.column.kind === 'title' ? useSceneNews(() => props.scene.node.id) : null
const agentNote = computed(() => agent?.item.value ?? null)

/** The status, faint when it is the one most of the chapter has, which its heading says. */
const sameStatus = computed(
  () =>
    !!props.chapter &&
    props.chapter.status !== null &&
    (info.value.status ?? '') === props.chapter.status,
)
const sameLabel = computed(
  () => !!props.chapter?.label && props.chapter.label.name === props.scene.label?.name,
)
const statusStep = computed(() => {
  const s = info.value.status
  return s ? Math.max(0, props.statuses.indexOf(s)) : 0
})
const statusColor = computed(() => statusTone(statusStep.value, props.statuses.length))

/** No description: what the beat asks for, else the scene's first sentence, fainter. */
const standIn = computed(() => {
  if (props.column.kind !== 'synopsis' || info.value.synopsis) return ''
  const beat = beatTextOf(node.value, structures.book)
  if (beat) return beat
  void workspace.version
  return openingLine(workspace.vault?.bodyOf(node.value.id) ?? '')
})

const cast = computed(() =>
  (props.povShown ? info.value.cast.filter((c) => c !== info.value.pov) : info.value.cast).join(
    ', ',
  ),
)

const value = computed(() => (props.column.def ? fieldValue(node.value, props.column.def) : null))
const tension = computed(() => {
  const v = value.value
  return typeof v === 'number' ? v : null
})
const shift = computed(() =>
  props.column.def ? parseShift(node.value.meta[props.column.def.key]) : null,
)
const turn = computed(() => (shift.value ? turnOf(shift.value) : null))
const minus = (c: string) => (c === '-' ? '−' : '+')

function stepOf(p: PassDef) {
  if (!props.passCovers(p.id, node.value.id)) return null
  const at = scenePass(node.value, p.id)
  const text = t(`revise.steps.${at.step}`)
  return {
    step: at.step,
    text:
      at.step === 'doing' && p.checklist.length
        ? `${text} · ${at.checks.length}/${p.checklist.length}`
        : text,
  }
}
const step = computed(() => (props.column.pass ? stepOf(props.column.pass) : null))

/** The words against what the scene aims for, as a thin bar under the figure. */
const aim = computed(() => structures.progress?.aims[node.value.id] ?? info.value.target ?? null)
const aimShare = computed(() => (aim.value ? Math.min(1, node.value.words / aim.value) : null))
const wordsTitle = computed(() =>
  aim.value
    ? t('board.table.wordsOfAim', { n: n(node.value.words, 'count'), aim: n(aim.value, 'count') })
    : undefined,
)

const DAY = 86_400_000
const edited = computed(() => {
  void workspace.version
  const at = workspace.vault?.editedAt(node.value.id) ?? null
  if (at === null) return ''
  const days = Math.floor((Date.now() - at) / DAY)
  if (days < 1) return t('board.table.ago.today')
  if (days < 7) return t('board.table.ago.days', { n: days }, days)
  if (days < 35)
    return t('board.table.ago.weeks', { n: Math.floor(days / 7) }, Math.floor(days / 7))
  return t('board.table.ago.months', { n: Math.floor(days / 30) }, Math.floor(days / 30))
})
</script>

<template>
  <span v-if="column.kind === 'number'" class="numcell">
    <GripVertical class="grip" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span v-if="number !== null" class="no"><RollingNumber :value="number" /></span>
  </span>
  <span v-else-if="column.kind === 'title'" class="titlecell">
    <span class="name" :class="{ untitled: !node.title }">{{
      node.title || t('write.untitled')
    }}</span>
    <span
      v-if="agentNote"
      class="agent-note"
      :data-agent="agent!.tone.value"
      :title="agent!.line.value"
      data-testid="list-agent-news"
      ><AgentFace :name="agent!.by.value" :size="16" /><span class="sr-only">{{
        agent!.line.value
      }}</span></span
    >
    <span class="acts">
      <button
        type="button"
        class="act"
        tabindex="-1"
        :aria-label="t('board.details')"
        :title="t('board.details')"
        data-testid="list-details"
        @click.stop="emit('details')"
        @dblclick.stop
      >
        <PanelRight :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="act"
        tabindex="-1"
        :aria-label="t('board.open')"
        :title="t('board.open')"
        data-testid="list-open"
        @click.stop="emit('open')"
        @dblclick.stop
      >
        <ArrowUpRight :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </span>
  </span>
  <MarkdownText
    v-else-if="column.kind === 'synopsis' && info.synopsis"
    class="clamp"
    :text="info.synopsis"
    compact
    inert
  />
  <span v-else-if="column.kind === 'synopsis'" class="clamp" :class="{ stand: !!standIn }">{{
    standIn
  }}</span>
  <span v-else-if="column.kind === 'status'" class="chip" :class="{ same: sameStatus }">
    <template v-if="info.status">
      <StatusRing :step="statusStep" :total="statuses.length" :size="11" />
      <span :style="{ '--tone': statusColor }">{{ info.status }}</span>
    </template>
  </span>
  <span v-else-if="column.kind === 'label'" class="chip" :class="{ same: sameLabel }">
    <template v-if="scene.label || info.label">
      <i
        class="dot"
        :style="{
          background: scene.label ? `var(--label-${scene.label.color})` : 'var(--ink-faint)',
        }"
        aria-hidden="true"
      />{{ info.label }}
    </template>
  </span>
  <span v-else-if="column.kind === 'keywords'" class="kwlist">
    <span v-for="k in scene.keywords" :key="k.name" class="kw"
      ><i class="dot" :style="{ background: `var(--label-${k.color})` }" aria-hidden="true" />{{
        k.name
      }}</span
    >
  </span>
  <span v-else-if="column.kind === 'pov'">{{ info.pov ?? '' }}</span>
  <span v-else-if="column.kind === 'cast'">{{ cast }}</span>
  <span v-else-if="column.kind === 'place'">{{ info.location ?? '' }}</span>
  <span v-else-if="column.kind === 'storyTime'">{{ info.storyTime ?? '' }}</span>
  <span v-else-if="column.kind === 'beat'">{{ structureBeatsOf(node).join(', ') }}</span>
  <span v-else-if="column.kind === 'tension'" class="meter">
    <template v-if="tension !== null">
      <TensionMeter
        v-if="column.def?.type === 'rating' || tension <= RATING_MAX"
        :value="Math.min(RATING_MAX, Math.max(0, Math.round(tension)))"
        :name="column.def?.name ?? ''"
        small
      />
      <span class="fig">{{ n(tension) }}</span>
    </template>
  </span>
  <span
    v-else-if="column.kind === 'shift'"
    class="shift"
    :class="turn ?? ''"
    :title="
      shift ? t(`board.shift.says.${turn}`, { value: shift.value || column.def?.name }) : undefined
    "
  >
    <template v-if="shift">
      <span v-if="shift.value" class="stake">{{ shift.value }}</span>
      <span class="turn">{{ minus(shift.from) }} → {{ minus(shift.to) }}</span>
    </template>
  </span>
  <span v-else-if="column.kind === 'field'">
    <Check
      v-if="column.def?.type === 'checkbox' && value === true"
      class="tick"
      :size="15"
      :stroke-width="2"
      :aria-label="t('fields.yes')"
    />
    <template v-else-if="value !== null && value !== false && column.def">{{
      format(column.def, value)
    }}</template>
  </span>
  <span v-else-if="column.kind === 'pass'" class="step" :data-step="step?.step ?? undefined">{{
    step?.text ?? ''
  }}</span>
  <span v-else-if="column.kind === 'edited'" class="quiet">{{ edited }}</span>
  <span v-else-if="column.kind === 'words'" class="words" :title="wordsTitle">
    <span class="fig">{{ node.words ? n(node.words, 'count') : '' }}</span>
    <span v-if="aimShare !== null" class="aim" aria-hidden="true"
      ><i :class="{ full: aimShare >= 1 }" :style="{ width: `${aimShare * 100}%` }"
    /></span>
  </span>
</template>

<style scoped>
.numcell {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  width: 100%;
}
.grip {
  color: var(--ink-faint);
  opacity: 0;
  cursor: grab;
  transition: opacity var(--dur-fast, 120ms) var(--ease);
}
tr:hover .grip,
td:focus .grip {
  opacity: 1;
}
.no {
  min-width: 2ch;
  text-align: right;
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.titlecell {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
}
.name {
  flex: 1;
  min-width: 0;
  font: var(--type-ui-body-strong);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.name.untitled {
  color: var(--ink-faint);
  font-weight: 400;
}
.agent-note {
  display: inline-flex;
  flex: none;
  margin-top: 1px;
}
.acts {
  display: inline-flex;
  flex: none;
  gap: 2px;
  opacity: 0;
  transition: opacity var(--dur-fast, 120ms) var(--ease);
}
tr:hover .acts,
td:focus-within .acts,
tr[aria-selected='true'] .acts {
  opacity: 1;
}
.act {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
.act:hover {
  background: var(--hover);
  color: var(--ink);
}
.clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--clamp, 2);
  line-clamp: var(--clamp, 2);
  overflow: hidden;
  color: var(--ink-muted);
}
/* What stands in for a description: fainter, marked by a rule like a quote, as on cards. */
.clamp.stand {
  padding-left: 8px;
  box-shadow: inset 2px 0 0 var(--line);
  color: var(--ink-faint);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  transition: color var(--dur-fast, 120ms) var(--ease);
}
/* Said once on the chapter's heading: quiet here, until the row is under the pointer or chosen. */
.chip.same {
  color: transparent;
}
.chip.same :deep(svg),
.chip.same .dot {
  opacity: 0;
}
tr:hover .chip.same,
td:focus .chip.same,
tr[aria-selected='true'] .chip.same {
  color: var(--ink-faint);
}
tr:hover .chip.same :deep(svg),
tr:hover .chip.same .dot,
td:focus .chip.same :deep(svg),
td:focus .chip.same .dot {
  opacity: 0.6;
}
.dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
}
.kwlist {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
}
.kw {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.meter {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.fig {
  font-variant-numeric: tabular-nums;
}
.meter .fig {
  min-width: 2ch;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
}
.shift {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  white-space: nowrap;
}
.turn {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.shift.up .turn {
  color: var(--label-moss);
}
.shift.down .turn {
  color: var(--label-vermilion);
}
.shift.flat .turn {
  color: var(--label-slate);
}
.tick {
  color: var(--ink);
  vertical-align: -3px;
}
.step {
  white-space: nowrap;
}
.step[data-step='todo'],
.step[data-step='skip'] {
  color: var(--ink-faint);
}
.step[data-step='done'] {
  color: var(--ink);
}
.quiet {
  color: var(--ink-faint);
  white-space: nowrap;
}
.words {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
}
.aim {
  display: block;
  width: 44px;
  height: 2px;
  border-radius: 1px;
  background: var(--line);
  overflow: hidden;
}
.aim i {
  display: block;
  height: 100%;
  background: var(--label-ochre);
}
.aim i.full {
  background: var(--label-moss);
}
@media (prefers-reduced-motion: reduce) {
  .grip,
  .acts,
  .chip {
    transition: none;
  }
}
</style>
