<script setup lang="ts">
import ItemMenu from '../menu/ItemMenu.vue'
import { haptic } from '../../native/haptics'
import SceneMenuItems from '../menu/SceneMenuItems.vue'
import {
  LABEL_COLORS,
  moveBeat,
  plotGrid,
  savePlotlines,
  setBeat,
  structureBeatsOf,
  type PlotGrid,
} from '@shiro/core'
import { Plus } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStructuresStore } from '../../stores/structures'
import { useBoardRights } from '../../composables/useBoardRights'
import { useWorkspaceStore } from '../../stores/workspace'
import NameDialog from '../base/NameDialog.vue'

// Board, Grid mode (spec 6.8): scenes in manuscript order as columns, plotlines as rows, a short
// beat in each cell. Beats live in each scene's front matter, so Cards and List stay in sync.
// A beat moves by drag and drop, or with Alt and the arrow keys.
const props = defineProps<{ sceneIds: string[] }>()
const emit = defineEmits<{ open: [id: string] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
// The book beat each scene carries, when the book has a structure (docs/structures).
const structures = useStructuresStore()
const beatsOf = (id: string) => {
  const n = structures.book ? workspace.vault?.node(id) : null
  return n ? structureBeatsOf(n).join(', ') : ''
}

const grid = computed<PlotGrid | null>(() => {
  void workspace.version
  return workspace.vault ? plotGrid(workspace.vault) : null
})
const only = ref<string | null>(null)
const scenes = computed(() => {
  const g = grid.value
  if (!g) return []
  const keep = new Set(props.sceneIds)
  return g.scenes.filter(
    (s) => keep.has(s.id) && (!only.value || s.beats[only.value] !== undefined),
  )
})
const idle = computed(() => new Set(grid.value?.idle ?? []))

const editing = ref<{ scene: string; plotline: string } | null>(null)
/** A beat is in its scene's file; plotlines are the project's. */
const rights = useBoardRights()
const mayEdit = (scene: string) => {
  const n = workspace.vault?.node(scene)
  return !!n && rights.value.scene(n.path)
}
const draft = ref('')
const error = ref('')
const naming = ref(false)
const announce = ref('')
const cellEls = new Map<string, HTMLElement>()
const key = (scene: string, plotline: string) => `${scene}\u0000${plotline}`

function edit(scene: string, plotline: string) {
  if (!mayEdit(scene)) return
  editing.value = { scene, plotline }
  draft.value = grid.value?.scenes.find((s) => s.id === scene)?.beats[plotline] ?? ''
  void nextTick(() => document.getElementById('beat-input')?.focus())
}

async function save() {
  const e = editing.value
  const v = workspace.vault
  if (!e || !v) return
  editing.value = null
  const had = grid.value?.scenes.find((s) => s.id === e.scene)?.beats[e.plotline]
  const text = draft.value.trim()
  // An empty cell that was empty stays empty; clearing a beat removes it.
  if (!text && had === undefined) return focusCell(e.scene, e.plotline)
  await setBeat(v, e.scene, e.plotline, text || null)
  workspace.touch()
  focusCell(e.scene, e.plotline)
}

function cancelEdit() {
  const e = editing.value
  editing.value = null
  if (e) focusCell(e.scene, e.plotline)
}

function focusCell(scene: string, plotline: string) {
  void nextTick(() => cellEls.get(key(scene, plotline))?.focus())
}

async function move(plotline: string, from: string, to: string) {
  const v = workspace.vault
  if (!v || from === to || !mayEdit(from) || !mayEdit(to)) return
  error.value = ''
  try {
    await moveBeat(v, plotline, from, to)
    workspace.touch()
    const title = scenes.value.find((s) => s.id === to)?.title ?? ''
    announce.value = t('board.gridView.moved', { plotline, scene: title })
    focusCell(to, plotline)
  } catch {
    error.value = t('board.gridView.taken')
  }
}

function onKey(e: KeyboardEvent, scene: string, plotline: string) {
  if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
  e.preventDefault()
  const i = scenes.value.findIndex((s) => s.id === scene)
  const next = scenes.value[i + (e.key === 'ArrowLeft' ? -1 : 1)]
  if (next && grid.value?.scenes.find((s) => s.id === scene)?.beats[plotline] !== undefined)
    void move(plotline, scene, next.id)
}

const dragging = ref<{ scene: string; plotline: string } | null>(null)
function onDrop(scene: string, plotline: string) {
  const d = dragging.value
  dragging.value = null
  if (d && d.plotline === plotline) {
    haptic('drop')
    void move(plotline, d.scene, scene)
  }
}

async function addPlotline(name: string) {
  const v = workspace.vault
  const g = grid.value
  if (!v || !g || !rights.value.book || g.plotlines.some((p) => p.name === name)) return
  const color = LABEL_COLORS[g.plotlines.length % LABEL_COLORS.length]!
  await savePlotlines(v, [...g.plotlines, { name, color }])
  workspace.touch()
}
</script>

<template>
  <div v-if="grid" class="grid-wrap">
    <div class="tools">
      <button v-if="rights.book" type="button" class="tool" @click="naming = true">
        <Plus :size="14" aria-hidden="true" />{{ t('board.gridView.addPlotline') }}
      </button>
      <span v-if="only" class="only">
        {{ t('board.gridView.only', { plotline: only }) }}
        <button type="button" class="tool" @click="only = null">
          {{ t('board.gridView.showAll') }}
        </button>
      </span>
      <span v-if="error" class="err" role="alert">{{ error }}</span>
    </div>
    <div class="scroll">
      <table class="grid" :aria-label="t('board.gridView.label')">
        <thead>
          <tr>
            <th scope="col" class="corner">{{ t('board.gridView.plotlines') }}</th>
            <th
              v-for="s in scenes"
              :key="s.id"
              scope="col"
              :class="{ idle: idle.has(s.id) }"
              :title="idle.has(s.id) ? t('board.gridView.idle') : undefined"
            >
              <ItemMenu testid="scene-menu">
                <button type="button" class="scene" @click="emit('open', s.id)">
                  <span class="mono-count">{{ s.n }}</span>
                  <span class="name">{{ s.title || t('write.untitled') }}</span>
                  <!-- Where it is in the book: its part, then its chapter ("Arrival › The harbour"). -->
                  <span
                    v-if="s.chapter || s.part"
                    class="chapter"
                    :title="[s.part, s.chapter].filter(Boolean).join(' › ')"
                    >{{ [s.part, s.chapter].filter(Boolean).join(' › ') }}</span
                  >
                  <span v-if="beatsOf(s.id)" class="book-beat">{{ beatsOf(s.id) }}</span>
                </button>
                <template #items><SceneMenuItems :id="s.id" panel /></template>
              </ItemMenu>
              <span v-if="idle.has(s.id)" class="flag">{{ t('board.gridView.idleShort') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in grid.plotlines" :key="p.name">
            <th scope="row">
              <button
                type="button"
                class="plotline"
                :aria-pressed="only === p.name"
                :title="t('board.gridView.filter')"
                @click="only = only === p.name ? null : p.name"
              >
                <span class="dot" :style="{ background: `var(--label-${p.color})` }" />
                {{ p.name }}
              </button>
            </th>
            <td
              v-for="s in scenes"
              :key="s.id"
              :class="{ has: s.beats[p.name] !== undefined }"
              @dragover="mayEdit(s.id) && $event.preventDefault()"
              @drop="onDrop(s.id, p.name)"
            >
              <input
                v-if="editing && editing.scene === s.id && editing.plotline === p.name"
                id="beat-input"
                v-model="draft"
                class="beat-input"
                :aria-label="t('board.gridView.beatFor', { plotline: p.name, scene: s.title })"
                @keydown.enter.prevent="save"
                @keydown.esc.prevent="cancelEdit"
                @blur="save"
              />
              <button
                v-else
                :ref="(el) => el && cellEls.set(key(s.id, p.name), el as HTMLElement)"
                type="button"
                class="cell"
                :draggable="s.beats[p.name] !== undefined && mayEdit(s.id)"
                :aria-disabled="!mayEdit(s.id) || undefined"
                :aria-label="
                  s.beats[p.name] !== undefined
                    ? t('board.gridView.beat', {
                        plotline: p.name,
                        scene: s.title,
                        beat: s.beats[p.name] || t('board.gridView.noNote'),
                      })
                    : t('board.gridView.addBeat', { plotline: p.name, scene: s.title })
                "
                @click="edit(s.id, p.name)"
                @keydown="onKey($event, s.id, p.name)"
                @dragstart="dragging = { scene: s.id, plotline: p.name }"
                @dragend="dragging = null"
              >
                <template v-if="s.beats[p.name] !== undefined">
                  <span class="bar" :style="{ background: `var(--label-${p.color})` }" />
                  {{ s.beats[p.name] }}
                </template>
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="rights.any" class="hint">{{ t('board.gridView.hint') }}</p>
    <div class="sr-only" aria-live="polite">{{ announce }}</div>
    <NameDialog
      v-model:open="naming"
      :title="t('board.gridView.addPlotline')"
      :label="t('board.gridView.plotlineName')"
      @submit="addPlotline"
    />
  </div>
</template>

<style scoped>
.book-beat {
  display: block;
  margin-top: 2px;
  font: var(--type-ui-body);
  font-size: 12px;
  color: var(--vermilion-text);
}
.grid-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  padding: 8px 20px 16px;
}
.tools {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  line-height: 28px;
}
.tool:hover {
  background: var(--hover);
}
.err {
  color: var(--danger);
}
.scroll {
  overflow: auto;
  min-height: 0;
  flex: 1;
}
.grid {
  border-collapse: separate;
  border-spacing: 0;
  font: var(--type-ui-body);
}
th,
td {
  border-bottom: 1px solid var(--line);
  border-right: 1px solid var(--line);
  vertical-align: top;
}
thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--sheet);
  min-width: 148px;
  max-width: 148px;
  padding: 6px 8px;
  text-align: left;
  font-weight: 400;
}
thead th.idle {
  background: var(--sheet-sunken);
}
/* A tint over the header's own ground, which stays opaque so the grid scrolls under it. */
thead th:has(> [data-menu-open]) {
  background-image: linear-gradient(var(--hover), var(--hover));
}
.corner,
tbody th {
  position: sticky;
  left: 0;
  z-index: 2;
  background: var(--sheet);
  min-width: 160px;
  max-width: 160px;
  padding: 6px 8px;
  text-align: left;
  color: var(--ink-muted);
  font-weight: 500;
}
.scene {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  text-align: left;
  font: inherit;
}
.scene .name {
  font: var(--type-ui-body-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 132px;
}
.chapter,
.flag {
  color: var(--ink-muted);
}
.scene .chapter {
  max-width: 132px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.flag {
  display: block;
  margin-top: 2px;
  color: var(--danger);
}
.plotline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  text-align: left;
}
.plotline[aria-pressed='true'] {
  text-decoration: underline;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}
td {
  min-width: 148px;
  max-width: 148px;
  height: 64px;
  padding: 0;
}
.cell {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  min-height: 64px;
  padding: 8px 8px 8px 12px;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  overflow: hidden;
}
.cell:hover {
  background: var(--hover);
}
td.has .cell {
  cursor: grab;
}
.bar {
  position: absolute;
  left: 4px;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 2px;
}
.beat-input {
  width: 100%;
  height: 64px;
  padding: 8px;
  border: 1px solid var(--field-edge);
  border-radius: 0;
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
