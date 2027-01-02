<script setup lang="ts">
import {
  activePass,
  CARD_DETAILS,
  extensionsOn,
  isEmptyMatch,
  missingStoryFields,
  SCENE_STEPS,
  sceneInfo,
  storyTimes,
  type CardDetail,
  type Collection,
} from '@shiro/core'
import { ChartNoAxesGantt, ChevronDown, LayoutPanelTop, ListFilter } from 'lucide-vue-next'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuTrigger,
} from 'reka-ui'
import SubmenuTrigger from '../menu/SubmenuTrigger.vue'
import { useMediaQuery } from '@vueuse/core'
import { computed, inject, ref, watch } from 'vue'
import { HEADER_ROOM } from '../shell/headerRoom'
import { useI18n } from 'vue-i18n'
import NameDialog from '../base/NameDialog.vue'
import FieldFilter from './FieldFilter.vue'
import FieldsDialog from './FieldsDialog.vue'
import { PHONE } from '../../composables/phoneNav'
import { useBoard } from '../../composables/useBoard'
import { useBoardRights } from '../../composables/useBoardRights'
import { useSceneDetails } from '../../composables/useSceneDetails'
import { useCardColor } from '../../composables/useCardColor'
import {
  BOARD_ZOOMS,
  CARD_FACES,
  useBoardStore,
  type BoardMode,
  type BoardZoom,
} from '../../stores/board'
import { usePluginsStore } from '../../stores/plugins'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'

// The Board's header, kept quiet: one Filter menu and the view switch. Finding a scene by its
// words is the project's search, in the rail (SearchButton). The Filter menu
// holds a submenu per kind of value (Labels, Status, Keywords, POV, With, Where, the book's beats),
// the project's own fields and the collections; the Labels, Status and Keywords submenus also open
// the editor for the project's values. The switch shows Cards and List, the two layouts of the
// outline; the tools that read the scenes' properties (Timeline, Grid, Charts and a plugin's
// board) are in the Tools menu, each with what it shows and what it still needs, and the button
// takes the tool's name while it shows. Decided on 2026-11-15 (option 2 on the
// Board views page: https://claude.ai/artifact/8UFmpuWsnqUcjFax1a9Nrv). Whiteboards are not a view of the Board: they are pages of the World. Mockups: https://claude.ai/artifact/DFfuS4TVQvhjL1KegZDiph
const { t, locale } = useI18n()
const store = useBoardStore()
const plugins = usePluginsStore()
const board = useBoard()
const workspace = useWorkspaceStore()
/** Renaming a label or status rewrites every scene with it; collections are the book's. */
const rights = useBoardRights()
/**
 * A narrow sheet: the buttons show only their icons. Judged by the room the header has once the
 * drawer has settled, so they change as the drawer starts to slide, not halfway through it.
 */
const room = inject(HEADER_ROOM, null)
const tight = computed(() => !!room && room.value > 0 && room.value <= 1080)

interface Mode {
  id: BoardMode
  label: string
}
const MAIN = ['cards', 'list'] as const
/** On a phone every view is in one menu, named by the one that shows: the row then fits whole. */
const phone = useMediaQuery(PHONE)
const mainModes = computed<Mode[]>(() => MAIN.map((m) => ({ id: m, label: t(`board.${m}`) })))

interface Tool extends Mode {
  /** What it shows, under its name. */
  info: string
  /** What the book still lacks for it to show anything, if it lacks something. */
  needs: string | null
}
/** Scenes with a story time Shiro can read: without one, the Timeline has nothing to lay out. */
const dated = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return 0
  return storyTimes(
    v.scenes().map((s) => sceneInfo(s).storyTime),
    workspace.calendar,
  ).filter(Boolean).length
})
/** The Timeline extension brings story times: with it off, the book has no Timeline at all. */
const timelineOn = computed(() => {
  void workspace.version
  const v = workspace.vault
  return !v || extensionsOn(v.project, v.series).includes('timeline')
})
// A plugin's board panel adds its own tool, after Shiro's (the Structure board, docs/structures).
// Every view reads the scenes' properties (docs/board, "What the Board shows"): a series' threads
// are World's (WorldThreads). A tool whose extension is off is not listed at all (2026-11-23);
// one that only lacks data stays, with what it needs.
const tools = computed<Tool[]>(() => [
  ...(timelineOn.value
    ? [
        {
          id: 'timeline' as const,
          label: t('board.timeline'),
          info: t('board.toolInfo.timeline'),
          needs: dated.value ? null : t('board.toolNeeds.timeline'),
        },
      ]
    : []),
  { id: 'grid', label: t('board.grid'), info: t('board.toolInfo.grid'), needs: null },
  { id: 'charts', label: t('board.chartsMode'), info: t('board.toolInfo.charts'), needs: null },
  ...plugins.panels
    .filter((x) => x.panel.location === 'board')
    .map((x) => ({
      id: `plugin:${x.key}` as const,
      label: (locale.value === 'fr' && x.panel.titleFr) || x.panel.title,
      info: t('board.toolInfo.plugin'),
      needs: null,
    })),
])
/** The tool that shows, if any: the Tools button then takes its name. */
const toolShown = computed(() => tools.value.find((m) => m.id === store.mode) ?? null)
function pickTool(id: unknown) {
  if (typeof id === 'string') store.mode = id as BoardMode
}

/** A plugin's board lays out every scene its own way: Shiro's filters do not apply to it. */
const pluginMode = computed(() => store.mode.startsWith('plugin:'))

type Key = 'label' | 'status' | 'keyword' | 'pov' | 'with' | 'where' | 'beat'
type Editable = 'label' | 'status' | 'keyword'
const editable = (k: Key): k is Editable => k === 'label' || k === 'status' || k === 'keyword'
const structures = useStructuresStore()
const menus = computed(() => [
  { key: 'label' as Key, name: t('board.labels'), options: board.labels.value.map((l) => l.name) },
  { key: 'status' as Key, name: t('board.status'), options: board.statuses.value },
  // Keywords (docs/fields): shown once the project has one, or for the writer who can add them.
  ...(board.values.value.keyword.length || rights.value.all
    ? [{ key: 'keyword' as Key, name: t('board.keywords'), options: board.values.value.keyword }]
    : []),
  { key: 'pov' as Key, name: t('board.pov'), options: board.values.value.pov },
  { key: 'with' as Key, name: t('board.with'), options: board.values.value.with },
  { key: 'where' as Key, name: t('board.where'), options: board.values.value.where },
  // The book's structure (docs/structures): scenes that carry a beat.
  ...(structures.book
    ? [
        {
          key: 'beat' as Key,
          name: t('board.beat'),
          options: structures.book.beats.map((b) => b.name),
        },
      ]
    : []),
])
const active = (k: Key) => store.filter[k]?.length ?? 0
/** The pass under way: its steps filter the scenes it covers (docs/revision, The Board). */
const pass = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? activePass(v.project) : null
})
const activeSteps = computed(() =>
  pass.value && store.filter.step?.pass === pass.value.id ? store.filter.step.steps.length : 0,
)
const activeFields = computed(
  () => Object.values(store.filter.fields ?? {}).filter((m) => !isEmptyMatch(m)).length,
)
/** Values picked across the menu. */
const activeCount = computed(
  () =>
    menus.value.reduce((sum, m) => sum + active(m.key), 0) + activeFields.value + activeSteps.value,
)
const showFields = computed(() => !!board.fields.value.length || rights.value.all)

// The Fields filter has inputs of its own, so it is a popover under the Filter button, opened once
// the menu has closed.
const fieldsOpen = ref(false)
let fieldsNext = false
function openFields() {
  fieldsNext = true
}
function onMenuClosed(e: Event) {
  if (!fieldsNext) return
  fieldsNext = false
  e.preventDefault()
  fieldsOpen.value = true
}

// Edit labels, statuses or keywords opens Fields on that detail, where its options live.
const editingFields = ref(false)
const fieldsFocus = ref<string | undefined>()
function editValues(kind: Editable) {
  fieldsFocus.value = kind === 'keyword' ? 'keywords' : kind
  editingFields.value = true
}
watch(editingFields, (o) => {
  if (!o) fieldsFocus.value = undefined
})

// The Display menu (docs/board): the card face, the zoom and Colour by, which are this device's;
// then what cards show of Shiro's details and the project's fields (docs/fields), which only a
// writer who can change the project's fields can change.
const details = useSceneDetails()
const cardItems = computed(() => [
  ...CARD_DETAILS.map((id) => ({
    id,
    name:
      id === 'synopsis'
        ? t('scene.synopsis')
        : id === 'reading'
          ? t('board.readingMode')
          : details.nameOf(id),
    on: !details.layout.value.offCards.includes(id),
  })),
  ...details.fields.value.map((f) => ({ id: `field:${f.key}`, name: f.name, on: !!f.card })),
])
async function toggleCard(id: string, on: boolean) {
  if (!rights.value.all) return
  if (id.startsWith('field:')) {
    const key = id.slice(6)
    await details.saveDefs(
      details.fields.value.map((f) => (f.key === key ? { ...f, card: on || undefined } : f)),
    )
    return
  }
  const next = JSON.parse(JSON.stringify(details.layout.value)) as typeof details.layout.value
  next.offCards = on
    ? next.offCards.filter((x) => x !== id)
    : [...new Set([...next.offCards, id as CardDetail])]
  await details.saveLayout(next)
}
const color = useCardColor()
function pickFace(f: unknown) {
  if (typeof f === 'string' && (CARD_FACES as readonly string[]).includes(f))
    store.face = f as typeof store.face
}
function pickZoom(z: unknown) {
  if ((BOARD_ZOOMS as readonly unknown[]).includes(z)) store.zoom = z as BoardZoom
}
const LIST_DENSITIES = ['comfortable', 'compact'] as const
function pickDensity(d: unknown) {
  if (d === 'comfortable' || d === 'compact') store.setDensity(d)
}
function pickColor(c: unknown) {
  if (typeof c === 'string') store.colorBy = c
}
/** Tension and Value shift, when the project has neither yet: added in one click. */
const storyMissing = computed(() =>
  missingStoryFields(details.fields.value, {
    tension: t('board.story.tension'),
    shift: t('board.story.shift'),
  }),
)
async function addStoryFields() {
  if (!rights.value.all || !storyMissing.value.length) return
  await details.saveDefs([...details.fields.value, ...storyMissing.value])
}
const naming = ref(false)
async function saveFilters(name: string) {
  const c: Collection = {
    id: crypto.randomUUID(),
    name,
    kind: 'smart',
    filter: { ...store.filter },
  }
  await board.saveCollections([...board.collections.value, c])
  store.filter = {}
  store.collectionId = c.id
}
async function remove(c: Collection) {
  await board.saveCollections(board.collections.value.filter((x) => x.id !== c.id))
  if (store.collectionId === c.id) store.collectionId = null
}
</script>

<template>
  <div class="board-header" :class="{ tight }">
    <span
      v-if="!rights.any"
      class="view-only"
      :title="t('board.viewOnlyHelp')"
      data-testid="board-view-only"
      >{{ t('board.viewOnly') }}</span
    >
    <template v-if="!pluginMode">
      <FieldFilter
        v-model:open="fieldsOpen"
        :fields="board.fields.value"
        :can-edit="rights.all"
        @edit="editingFields = true"
      >
        <DropdownMenuRoot>
          <DropdownMenuTrigger
            class="qb tap-tall"
            :class="{ on: activeCount || board.collection.value }"
            data-filter="menu"
            :title="t('board.filter')"
          >
            <ListFilter :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span class="lbl">{{ board.collection.value?.name ?? t('board.filter') }}</span>
            <span
              v-if="activeCount"
              class="count mono-count"
              :aria-label="t('board.activeFilters', { n: activeCount }, activeCount)"
              >{{ activeCount }}</span
            >
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              class="shiro-menu filter-menu"
              align="end"
              :side-offset="6"
              @close-auto-focus="onMenuClosed"
            >
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('board.filterBy')
              }}</DropdownMenuLabel>
              <DropdownMenuSub v-for="m in menus" :key="m.key">
                <SubmenuTrigger class="shiro-menu-item sub" :data-filter="m.key">
                  <span>{{ m.name }}</span>
                  <span v-if="active(m.key)" class="count mono-count">{{ active(m.key) }}</span>
                </SubmenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent
                    class="shiro-menu"
                    :side-offset="4"
                    :data-filter-values="m.key"
                  >
                    <DropdownMenuCheckboxItem
                      v-for="o in m.options"
                      :key="o"
                      class="shiro-menu-item"
                      :model-value="store.filter[m.key]?.includes(o) ?? false"
                      @select.prevent="store.toggle(m.key, o)"
                    >
                      {{ o }}
                    </DropdownMenuCheckboxItem>
                    <p v-if="!m.options.length" class="empty">{{ t('board.any') }}</p>
                    <template v-if="editable(m.key) && rights.all">
                      <DropdownMenuSeparator class="shiro-menu-sep" />
                      <DropdownMenuItem
                        class="shiro-menu-item"
                        :data-edit="m.key"
                        @select="editValues(m.key as Editable)"
                        >{{ t(`board.edit.${m.key}`) }}</DropdownMenuItem
                      >
                    </template>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
              <DropdownMenuSub v-if="pass">
                <SubmenuTrigger class="shiro-menu-item sub" data-filter="step">
                  <span>{{ t('board.passStep', { name: pass.name }) }}</span>
                  <span v-if="activeSteps" class="count mono-count">{{ activeSteps }}</span>
                </SubmenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent
                    class="shiro-menu"
                    :side-offset="4"
                    data-filter-values="step"
                  >
                    <DropdownMenuCheckboxItem
                      v-for="st in SCENE_STEPS"
                      :key="st"
                      class="shiro-menu-item"
                      :model-value="
                        store.filter.step?.pass === pass.id && store.filter.step.steps.includes(st)
                      "
                      @select.prevent="store.toggleStep(pass.id, st)"
                    >
                      {{ t(`revise.steps.${st}`) }}
                    </DropdownMenuCheckboxItem>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
              <DropdownMenuItem
                v-if="showFields"
                class="shiro-menu-item sub"
                data-filter="fields"
                @select="openFields"
              >
                <span>{{ t('board.fieldsMenu') }}</span>
                <span v-if="activeFields" class="count mono-count">{{ activeFields }}</span>
              </DropdownMenuItem>

              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('board.collections')
              }}</DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                class="shiro-menu-item"
                data-collection=""
                :model-value="!store.collectionId"
                @select="store.collectionId = null"
                >{{ t('board.allScenes') }}</DropdownMenuCheckboxItem
              >
              <DropdownMenuCheckboxItem
                v-for="c in board.collections.value"
                :key="c.id"
                class="shiro-menu-item"
                :data-collection="c.id"
                :model-value="store.collectionId === c.id"
                @select="store.collectionId = c.id"
                >{{ c.name }}</DropdownMenuCheckboxItem
              >
              <template v-if="rights.book || board.filtered.value">
                <DropdownMenuSeparator class="shiro-menu-sep" />
                <DropdownMenuItem
                  v-if="rights.book"
                  class="shiro-menu-item"
                  :disabled="!board.filtered.value || !!store.collectionId"
                  @select="naming = true"
                  >{{ t('board.saveFilters') }}</DropdownMenuItem
                >
                <DropdownMenuItem
                  v-if="board.collection.value && rights.book"
                  class="shiro-menu-item"
                  @select="remove(board.collection.value!)"
                  >{{
                    t('board.deleteCollection', { name: board.collection.value.name })
                  }}</DropdownMenuItem
                >
                <DropdownMenuItem
                  v-if="board.filtered.value"
                  class="shiro-menu-item"
                  data-testid="board-clear"
                  @select="store.clear()"
                  >{{ t('board.clear') }}</DropdownMenuItem
                >
              </template>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </FieldFilter>
      <DropdownMenuRoot v-if="store.mode === 'cards' || store.mode === 'list'">
        <DropdownMenuTrigger
          class="qb tap-tall"
          data-testid="cards-menu"
          :title="t('board.display')"
        >
          <LayoutPanelTop :size="16" :stroke-width="1.8" aria-hidden="true" />
          <span class="lbl">{{ t('board.display') }}</span>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu display-menu" align="end" :side-offset="6">
            <template v-if="store.mode === 'list'">
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('board.table.density')
              }}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                :model-value="store.list.density"
                @update:model-value="pickDensity"
              >
                <DropdownMenuRadioItem
                  v-for="d in LIST_DENSITIES"
                  :key="d"
                  :value="d"
                  class="shiro-menu-item"
                  :data-density="d"
                  @select.prevent="pickDensity(d)"
                  >{{ t(`board.table.densities.${d}`) }}</DropdownMenuRadioItem
                >
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('board.table.columns')
              }}</DropdownMenuLabel>
              <DropdownMenuRadioGroup :model-value="store.face" @update:model-value="pickFace">
                <DropdownMenuRadioItem
                  v-for="f in CARD_FACES"
                  :key="f"
                  :value="f"
                  class="shiro-menu-item"
                  :data-face="f"
                  @select.prevent="pickFace(f)"
                  >{{ t(`board.faces.${f}`) }}</DropdownMenuRadioItem
                >
              </DropdownMenuRadioGroup>
            </template>
            <DropdownMenuLabel v-if="store.mode === 'cards'" class="shiro-menu-label">{{
              t('board.zoom')
            }}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              v-if="store.mode === 'cards'"
              :model-value="store.zoom"
              @update:model-value="pickZoom"
            >
              <DropdownMenuRadioItem
                v-for="z in BOARD_ZOOMS"
                :key="z"
                :value="z"
                class="shiro-menu-item"
                :data-zoom="z"
                @select.prevent="pickZoom(z)"
                >{{ t(`board.zooms.${z}`) }}</DropdownMenuRadioItem
              >
            </DropdownMenuRadioGroup>
            <template v-if="store.mode === 'cards' && store.zoom === 'cards'">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuLabel class="shiro-menu-label">{{ t('board.face') }}</DropdownMenuLabel>
              <DropdownMenuRadioGroup :model-value="store.face" @update:model-value="pickFace">
                <DropdownMenuRadioItem
                  v-for="f in CARD_FACES"
                  :key="f"
                  :value="f"
                  class="shiro-menu-item"
                  :data-face="f"
                  @select.prevent="pickFace(f)"
                  >{{ t(`board.faces.${f}`) }}</DropdownMenuRadioItem
                >
              </DropdownMenuRadioGroup>
            </template>
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuSub>
              <SubmenuTrigger class="shiro-menu-item sub" data-testid="color-by">
                <span>{{ t('board.color.by') }}</span>
                <span class="count">{{ color.active.value?.name ?? t('board.color.none') }}</span>
              </SubmenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent class="shiro-menu" :side-offset="4">
                  <DropdownMenuRadioGroup
                    :model-value="color.active.value?.id ?? ''"
                    @update:model-value="pickColor"
                  >
                    <DropdownMenuRadioItem value="" class="shiro-menu-item" data-color="">{{
                      t('board.color.none')
                    }}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem
                      v-for="o in color.options.value"
                      :key="o.id"
                      :value="o.id"
                      class="shiro-menu-item"
                      :data-color="o.id"
                      >{{ o.name }}</DropdownMenuRadioItem
                    >
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
            <template v-if="store.mode === 'cards' && store.zoom === 'cards'">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('board.cardsShow')
              }}</DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                v-for="c in cardItems"
                :key="c.id"
                class="shiro-menu-item"
                :data-card="c.id"
                :model-value="c.on"
                :disabled="!rights.all"
                @select.prevent="toggleCard(c.id, !c.on)"
                >{{ c.name }}</DropdownMenuCheckboxItem
              >
              <p v-if="store.face !== 'all'" class="empty face-note">
                {{ t('board.faceNote', { face: t(`board.faces.${store.face}`) }) }}
              </p>
            </template>
            <template v-if="rights.all">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuItem
                v-if="storyMissing.length"
                class="shiro-menu-item"
                data-testid="add-story-fields"
                @select="addStoryFields"
                >{{
                  storyMissing.length === 2
                    ? t('board.story.addBoth')
                    : t('board.story.addOne', { name: storyMissing[0]!.name })
                }}</DropdownMenuItem
              >
              <DropdownMenuItem class="shiro-menu-item" @select="editingFields = true">{{
                t('fields.edit')
              }}</DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </template>

    <div v-if="!phone" class="views shiro-segmented">
      <div class="modes" role="radiogroup" :aria-label="t('board.mode')">
        <button
          v-for="m in mainModes"
          :key="m.id"
          type="button"
          role="radio"
          class="tap-tall"
          :aria-checked="store.mode === m.id"
          :class="{ on: store.mode === m.id }"
          :data-mode="m.id"
          @click="store.mode = m.id"
        >
          {{ m.label }}
        </button>
      </div>
    </div>
    <DropdownMenuRoot>
      <DropdownMenuTrigger
        class="tools-button tap-tall"
        :class="{ on: toolShown }"
        :aria-label="toolShown ? t('board.toolsShowing', { view: toolShown.label }) : undefined"
        data-testid="board-more"
      >
        <ChartNoAxesGantt :size="15" :stroke-width="1.7" aria-hidden="true" />
        {{
          toolShown?.label ??
          (phone ? mainModes.find((m) => m.id === store.mode)?.label : t('board.tools'))
        }}
        <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu tools-menu" align="end" :side-offset="6">
          <DropdownMenuRadioGroup
            v-if="phone"
            :model-value="store.mode"
            :aria-label="t('board.mode')"
            @update:model-value="pickTool"
          >
            <DropdownMenuRadioItem
              v-for="m in mainModes"
              :key="m.id"
              :value="m.id"
              class="shiro-menu-item"
              :data-mode="m.id"
              >{{ m.label }}</DropdownMenuRadioItem
            >
          </DropdownMenuRadioGroup>
          <DropdownMenuLabel class="shiro-menu-label">{{
            t('board.toolsTitle')
          }}</DropdownMenuLabel>
          <DropdownMenuRadioGroup :model-value="store.mode" @update:model-value="pickTool">
            <DropdownMenuRadioItem
              v-for="m in tools"
              :key="m.id"
              :value="m.id"
              class="shiro-menu-item tool"
              :data-mode="m.id"
              :aria-label="m.label"
              :aria-description="m.needs ? `${m.info}. ${m.needs}` : m.info"
            >
              <span class="tool-words">
                <span class="tool-name">{{ m.label }}</span>
                <span class="tool-info">{{ m.info }}</span>
              </span>
              <span v-if="m.needs" class="tool-needs" data-testid="tool-needs">{{ m.needs }}</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
    <NameDialog
      v-model:open="naming"
      :title="t('board.newCollection')"
      :label="t('board.collectionName')"
      @submit="saveFilters"
    />
    <FieldsDialog v-model:open="editingFields" :focus="fieldsFocus" />
  </div>
</template>

<style scoped>
/* When the controls are wider than the sheet (a narrow window, the Shiro panel open), the header
   scrolls on its own rather than widening the sheet, which would slide the Board out of view when a
   control takes focus. Its full height keeps focus rings unclipped. */
.board-header {
  display: flex;
  align-items: center;
  align-self: stretch;
  gap: 6px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.board-header::-webkit-scrollbar {
  display: none;
}
.board-header > * {
  flex: none;
}
.qb {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
}
.qb:hover,
.qb[data-state='open'] {
  background: var(--hover);
}
.qb.on {
  background: var(--nav-selected);
}
.count {
  color: var(--ink-faint);
}
.views {
  flex-wrap: nowrap;
  align-self: center;
  align-items: center;
  margin-right: 4px;
}
.modes {
  display: contents;
}
.tools-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  height: 32px;
  margin-right: 4px;
  padding: 0 8px 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.tools-button:hover,
.tools-button[data-state='open'] {
  color: var(--ink);
}
.tools-button.on {
  background: var(--lift);
  color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--edge);
}
.tool {
  gap: 16px;
  min-width: 300px;
  padding-block: 8px;
}
.tool-words {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.tool-name {
  font: var(--type-ui-body-strong);
}
.tool-info {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.tool-needs {
  flex: none;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--warning) 14%, transparent);
  color: var(--ink);
  font: var(--type-ui-caption);
}
.view-only {
  margin-right: 6px;
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.empty {
  margin: 0;
  padding: 6px 10px;
  color: var(--ink-faint);
  font: var(--type-ui-body);
}
.sub {
  display: flex;
  justify-content: space-between;
  gap: var(--space-4);
}
.face-note {
  max-width: 240px;
  font-size: 12px;
}
/* A narrow sheet: the Filter button shows only its icon and count, keeping its name for screen
   readers and as a tooltip. */
.tight .qb:not(.on) .lbl {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
