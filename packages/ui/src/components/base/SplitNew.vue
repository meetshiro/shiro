<script setup lang="ts">
import { Check, ChevronDown, FolderUp, LayoutGrid, Plus, Search, Upload } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { scanFiles, type DropScan } from '../../drop/scan'
import MenuSubRow from '../menu/MenuSubRow.vue'
import TemplateMenuItems from '../templates/TemplateMenuItems.vue'
import NewGallery from './NewGallery.vue'
import { searchThings, type NewGroup, type NewThing } from './newThings'

// The New at the top of an outline (World's, Research's, Write's): the main button makes at once
// what fits where the writer is ("New character", "New scene"); the arrow opens a search over
// every type, the types at hand (World's pinned tiles, Write's plain rows), one flyout per group
// and Browse all, the gallery of all of them. Under those, Upload files and Upload a folder bring
// files in from the computer as a drop would. Each outline brings its own things and says what they do.

/** What the main button makes where the writer is. */
export interface NewHere {
  /** "New scene". */
  label: string
  /** "Scene": shown after the plus when the whole label doesn't fit. */
  short: string
  /** Where it goes, for the tooltip ("After The harbour"). */
  where?: string
  testid: string
  run: () => void
}
/** The testids of the parts, so each outline keeps its own (its tests find them by these). */
export interface NewIds {
  bar: string
  main: string
  more: string
  menu: string
  search: string
  /** Each flyout's row is `${group}-${id}`. */
  group: string
  browse: string
  files: string
  folder: string
  filesInput: string
  folderInput: string
}

const props = withDefaults(
  defineProps<{
    here: NewHere | null
    /** Plain rows above the flyouts (Write: Scene, Chapter, Part). */
    top?: NewThing[]
    /** Tiles above the flyouts, under a "Pinned" label (World). */
    pinned?: NewThing[]
    pinnedLabel?: string
    /** One flyout each, and the gallery's groups. */
    groups: NewGroup[]
    /** Searched and in the gallery, but no flyout of their own (Write's Story: Prologue…). */
    searchGroups?: NewGroup[]
    /** Ends the menu with Upload files and Upload a folder. */
    upload?: boolean
    /** The file types the picker offers, as an `accept` attribute; none: any file. */
    accept?: string
    ids: NewIds
    /** Bumped to open the menu with its search focused (a shortcut). */
    openAsk?: number
  }>(),
  {
    top: () => [],
    pinned: () => [],
    pinnedLabel: '',
    searchGroups: () => [],
    upload: false,
    accept: undefined,
    openAsk: 0,
  },
)
const emit = defineEmits<{ upload: [scan: DropScan] }>()
const { t } = useI18n()

const open = ref(false)
const query = ref('')
const browsing = ref(false)
const searchField = ref<HTMLInputElement>()
const filePicker = ref<HTMLInputElement>()
const folderPicker = ref<HTMLInputElement>()

/** Everything search and the gallery look through: the extra groups first, then the flyouts. */
const all = computed(() => [...props.searchGroups, ...props.groups])
const found = computed(() => (query.value.trim() ? searchThings(all.value, query.value) : []))

function opened(o: boolean) {
  open.value = o
  if (o) query.value = ''
}
watch(
  () => props.openAsk,
  (n, was) => {
    if (n && n !== was) opened(true)
  },
)

function picked(e: Event) {
  const input = e.target as HTMLInputElement
  const scan = scanFiles(input.files ?? [])
  input.value = ''
  if (scan.files.length || scan.skipped.length) emit('upload', scan)
}

// In a narrow column "New character" would end in an ellipsis: the button says the kind alone,
// after its plus, and keeps the whole of it as its name and tooltip. Narrower still ("Section" in
// Write's resting outline), the plus stands alone rather than end in an ellipsis.
const labelBox = ref<HTMLElement>()
const fullLabel = ref<HTMLElement>()
const shortLabel = ref<HTMLElement>()
const fits = ref(true)
const shortFits = ref(true)
function measure() {
  const box = labelBox.value
  const full = fullLabel.value
  const short = shortLabel.value
  if (box && full) fits.value = full.offsetWidth <= box.clientWidth + 0.5
  if (box && short) shortFits.value = short.offsetWidth <= box.clientWidth + 0.5
}
let sizes: ResizeObserver | undefined
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && labelBox.value) {
    sizes = new ResizeObserver(measure)
    sizes.observe(labelBox.value)
  }
  measure()
})
onBeforeUnmount(() => sizes?.disconnect())
watch(
  () => [props.here?.label, props.here?.short],
  () => void nextTick(measure),
)
const tip = computed(() => {
  const h = props.here
  if (!h) return undefined
  const name = fits.value ? '' : h.label
  return [name, h.where].filter(Boolean).join(' · ') || undefined
})

// The search takes the keys it types; the menu keeps Escape and Tab, and the arrows lead into it.
function searchKeys(e: KeyboardEvent) {
  if (e.key === 'Escape' || e.key === 'Tab') return
  e.stopPropagation()
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    const menu = (e.target as HTMLElement).closest('[role="menu"]')
    menu?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const first = found.value[0]?.items[0]
    if (!first) return
    open.value = false
    first.run()
  }
}
function focusSearch(e: Event) {
  e.preventDefault()
  void nextTick(() => searchField.value?.focus())
}
</script>

<template>
  <div class="split-new">
    <div class="new-bar" :data-testid="ids.bar">
      <button
        v-if="here"
        type="button"
        class="shiro-button primary new-main tap-tall"
        :data-testid="ids.main"
        :data-makes="here.testid"
        :aria-label="here.label"
        :title="tip"
        @click="here.run()"
      >
        <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span ref="labelBox" class="new-label" aria-hidden="true">
          {{ fits ? here.label : shortFits ? here.short : '' }}
          <span ref="fullLabel" class="new-measure">{{ here.label }}</span>
          <span ref="shortLabel" class="new-measure">{{ here.short }}</span>
        </span>
      </button>
      <DropdownMenuRoot :open="open" @update:open="opened">
        <DropdownMenuTrigger
          class="shiro-button primary new-more tap-tall"
          :class="{ alone: !here }"
          :aria-label="t('newMenu.more')"
          :title="t('newMenu.more')"
          :data-testid="ids.more"
        >
          <template v-if="!here">
            <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span class="new-label">{{ t('home.new') }}</span>
          </template>
          <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            class="shiro-menu split-new-menu"
            align="start"
            :side-offset="6"
            :data-testid="ids.menu"
            @open-auto-focus="focusSearch"
            @close-auto-focus.prevent
          >
            <label class="new-search">
              <Search :size="16" :stroke-width="1.8" aria-hidden="true" />
              <input
                ref="searchField"
                v-model="query"
                type="text"
                autocomplete="off"
                :placeholder="t('newMenu.search')"
                :aria-label="t('newMenu.search')"
                :data-testid="ids.search"
                @keydown="searchKeys"
              />
            </label>
            <template v-if="!query.trim()">
              <template v-if="pinned.length">
                <DropdownMenuLabel class="shiro-menu-label">{{ pinnedLabel }}</DropdownMenuLabel>
                <DropdownMenuGroup class="new-tiles">
                  <DropdownMenuItem
                    v-for="thing in pinned"
                    :key="thing.id"
                    class="new-tile"
                    :data-testid="`new-pin-${thing.id}`"
                    @select="thing.run"
                  >
                    <component :is="thing.icon" :size="18" :stroke-width="1.8" aria-hidden="true" />
                    <span>{{ thing.label }}</span>
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator class="shiro-menu-sep" />
              </template>
              <template v-if="top.length">
                <DropdownMenuItem
                  v-for="thing in top"
                  :key="thing.id"
                  class="shiro-menu-item with-icon new-row"
                  :class="{ 'with-hint': thing.hint }"
                  :data-testid="thing.testid"
                  @select="thing.run"
                >
                  <component :is="thing.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
                  <span class="new-text"
                    ><span class="new-name">{{ thing.label }}</span
                    ><span v-if="thing.hint" class="new-hint">{{ thing.hint }}</span></span
                  >
                </DropdownMenuItem>
                <DropdownMenuSeparator v-if="groups.length" class="shiro-menu-sep" />
              </template>
              <MenuSubRow
                v-for="g in groups"
                :key="g.id"
                :icon="g.icon"
                :label="g.label"
                :testid="g.testid ?? `${ids.group}-${g.id}`"
              >
                <TemplateMenuItems
                  v-if="g.templates"
                  :groups="g.templates.groups"
                  @pick="g.templates.pick"
                />
                <DropdownMenuItem
                  v-for="thing in g.templates ? [] : g.items"
                  :key="thing.id"
                  class="shiro-menu-item with-icon new-row"
                  :class="{ have: thing.have, 'with-hint': thing.hint }"
                  :data-testid="thing.testid"
                  @select="thing.run"
                >
                  <component :is="thing.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
                  <span class="new-text"
                    ><span class="new-name">{{ thing.label }}</span
                    ><span v-if="thing.hint" class="new-hint">{{ thing.hint }}</span></span
                  >
                  <Check
                    v-if="thing.have"
                    :size="14"
                    :stroke-width="2"
                    class="new-have"
                    :aria-label="t('newMenu.have')"
                  />
                </DropdownMenuItem>
              </MenuSubRow>
            </template>
            <template v-else>
              <template v-for="g in found" :key="g.id">
                <DropdownMenuLabel class="shiro-menu-label">{{ g.label }}</DropdownMenuLabel>
                <DropdownMenuItem
                  v-for="thing in g.items"
                  :key="thing.id"
                  class="shiro-menu-item with-icon new-row"
                  :class="{ have: thing.have, 'with-hint': thing.hint }"
                  :data-testid="thing.testid"
                  @select="thing.run"
                >
                  <component :is="thing.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
                  <span class="new-text"
                    ><span class="new-name">{{ thing.label }}</span
                    ><span v-if="thing.hint" class="new-hint">{{ thing.hint }}</span></span
                  >
                  <Check
                    v-if="thing.have"
                    :size="14"
                    :stroke-width="2"
                    class="new-have"
                    :aria-label="t('newMenu.have')"
                  />
                </DropdownMenuItem>
              </template>
              <p v-if="!found.length" class="new-none" role="status">
                {{ t('newMenu.none', { q: query.trim() }) }}
              </p>
            </template>
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuItem
              class="shiro-menu-item with-icon"
              :data-testid="ids.browse"
              @select="browsing = true"
            >
              <LayoutGrid :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="shiro-menu-text">{{ t('newMenu.browse') }}</span>
            </DropdownMenuItem>
            <template v-if="upload">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuItem
                class="shiro-menu-item with-icon"
                :data-testid="ids.files"
                @select="filePicker?.click()"
              >
                <Upload :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="shiro-menu-text">{{ t('newMenu.files') }}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                class="shiro-menu-item with-icon"
                :data-testid="ids.folder"
                @select="folderPicker?.click()"
              >
                <FolderUp :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="shiro-menu-text">{{ t('newMenu.folder') }}</span>
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>
    <NewGallery v-model:open="browsing" :groups="all" />
    <input
      v-if="upload"
      ref="filePicker"
      type="file"
      multiple
      hidden
      :accept="accept"
      :data-testid="ids.filesInput"
      @change="picked"
    />
    <input
      v-if="upload"
      ref="folderPicker"
      type="file"
      webkitdirectory
      multiple
      hidden
      :data-testid="ids.folderInput"
      @change="picked"
    />
  </div>
</template>

<style scoped>
/* New and its arrow: one row as wide as the column. */
.new-bar {
  display: flex;
  gap: 4px;
}
.new-main {
  flex: 1;
  min-width: 0;
  border-radius: var(--radius-md) 0 0 var(--radius-md);
}
.new-main .new-label {
  position: relative;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
}
/* The whole label, unseen, measured against the room the button has. */
.new-main .new-measure {
  position: absolute;
  top: 0;
  left: 0;
  visibility: hidden;
  white-space: nowrap;
  pointer-events: none;
}
.new-more {
  flex: none;
  justify-content: center;
  width: 34px;
  padding: 0;
  margin-left: -3px;
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  box-shadow: inset 1px 0 0 color-mix(in srgb, var(--on-ink) 22%, transparent);
}
/* No main button: the arrow is the whole New ("+ New ⌄"). */
.new-more.alone {
  flex: 1;
  width: auto;
  justify-content: flex-start;
  gap: 8px;
  padding: 0 14px;
  margin-left: 0;
  border-radius: var(--radius-md);
  box-shadow: none;
}
.new-more.alone .new-label {
  flex: 1;
  text-align: left;
}
</style>

<style>
/* The menu floats in a portal, outside the scoped styles. */
.split-new-menu {
  width: 304px;
}
.split-new-menu .new-search {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 38px;
  margin: -2px -2px 4px;
  padding: 0 10px;
  border-bottom: 1px solid var(--edge);
  color: var(--ink-muted);
}
.split-new-menu .new-search:focus-within {
  border-bottom-color: var(--focus);
}
.split-new-menu .new-search input {
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
.split-new-menu .new-tiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px;
}
.split-new-menu .new-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 10px 2px 8px;
  border-radius: var(--radius-sm);
  color: var(--ink);
  font: var(--type-ui-meta);
  text-align: center;
  /* A name breaks between its words, or hyphenated, never at any letter ("Whiteboar / d"). */
  overflow-wrap: break-word;
  hyphens: auto;
  text-wrap: balance;
  outline: none;
  cursor: pointer;
}
.split-new-menu .new-tile > svg {
  color: var(--ink-muted);
}
.split-new-menu .new-tile[data-highlighted],
.split-new-menu .new-tile:hover {
  background: var(--hover);
}
.split-new-menu .new-none {
  margin: 0;
  padding: 10px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* A row with a second line (where it goes, Default, Off), and a page the book has (dimmed, ✓). */
.split-new-menu .new-text,
.shiro-menu .new-row .new-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.shiro-menu .new-row.with-hint {
  min-height: 44px;
}
.shiro-menu .new-row .new-hint {
  overflow: hidden;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.shiro-menu .new-row.have .new-text {
  color: var(--ink-muted);
}
.shiro-menu .new-row .new-have {
  flex: none;
  margin-left: auto;
  color: var(--success);
}
</style>
