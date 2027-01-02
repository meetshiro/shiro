<script setup lang="ts">
import { useBesideAllowed } from '../../composables/phoneNav'
import { thirdLens, type Bookmark, type Lens } from '@shiro/core'
import { useMediaQuery } from '@vueuse/core'
import {
  ArrowRightToLine,
  Columns2,
  CopyX,
  Plus,
  RotateCcw,
  Rows3,
  Star,
  StarOff,
  X,
} from 'lucide-vue-next'
import {
  ContextMenuContent,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoard } from '../../composables/useBoard'
import { usePlatform } from '../../platform'
import { useBookmarksStore } from '../../stores/bookmarks'
import { useShortcutsStore } from '../../stores/shortcuts'
import { besideOf, parseTab, useDeskTabs } from '../../composables/useDeskTabs'
import { useWorkspaceStore } from '../../stores/workspace'
import LensIcon from '../base/LensIcon.vue'
import MenuRow from '../menu/MenuRow.vue'
import TabPreview from './TabPreview.vue'
import { useNotebookName } from '../../composables/useNotebookName'
import { pageRect } from '../../uiZoom'

// The open tabs, one row per project across Write and World (useDeskTabs). A tab is a link to its
// thing: a click shows it, the cross or a middle click closes it, Delete closes the tab that has
// focus, the arrows move between tabs. Dragged, a tab moves along the row, or into the pane beside
// the text in Write. Its menu opens it beside the text, or closes tabs. World's tabs carry the
// rail's World icon, the Board's and Publish's tabs their own; a tab of several scenes as one text
// (a chapter, a collection, the whole book) carries the rows icon. On the desktop they stand on the
// desk above the sheet as folder tabs (desk), the open one in the sheet's white; when the sheet
// shows what no tab holds, none is lit. Every tab has a cross, the last one too. The + opens a
// blank tab (BlankTab). The row shows only while a tab is open; the pane beside the text has its
// menu in the sheet's header (PanesMenu). The pointer resting on another tab shows what it holds
// (TabPreview).
defineProps<{ desk?: boolean }>()
const { t, te } = useI18n()
const notebookName = useNotebookName()
/** A lens's name; the Notebook's is the book's own word for it. */
const lensLabel = (l: string) =>
  l === 'world' || l === 'research' ? notebookName.value : t(`lens.${l}`)
const workspace = useWorkspaceStore()
const tabs = useDeskTabs()
const { collections } = useBoard()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const bookmarks = useBookmarksStore()

const newTabTitle = computed(() => {
  const keys = shortcuts.show('tab-new', platform.mac)
  return keys ? `${t('tabs.new')} (${keys})` : t('tabs.new')
})

/** The keys that show tab `i` of `n`: Cmd+1 to Cmd+8, and Cmd+9 for the last one past those. */
function tabKeys(i: number, n: number): string {
  if (i < 8) return shortcuts.show(`tab-${i + 1}`, platform.mac)
  return i === n - 1 ? shortcuts.show('tab-last', platform.mac) : ''
}
function titleOf(title: string, i: number, n: number): string {
  const keys = tabKeys(i, n)
  return keys ? `${title} (${keys})` : title
}

const worldLens = computed(() => thirdLens(workspace.current?.type ?? 'novel'))
const items = computed(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  const w = workspace.world
  return tabs.tabs.value.map((key) => {
    const target = parseTab(key)
    let title: string
    let note = false
    let text = false
    if (target.kind === 'blank') title = t('tabs.new')
    else if (target.kind === 'doc') {
      const node = v?.node(target.id)
      note = node?.kind === 'note'
      // A scene named only by its number says its chapter (docs/specs/2026-11-22-scene-names.md).
      title =
        (node &&
          v?.numberedLabel(node, (chapter, title) => t('tabs.numbered', { chapter, title }))) ||
        t(note ? 'notes.untitled' : 'write.untitled')
    } else if (target.kind === 'text') {
      text = true
      const s = target.scope
      if (s === 'book') title = t('continuous.book')
      else if (s.startsWith('chapter:'))
        title = v?.node(s.slice('chapter:'.length))?.title || t('continuous.chapter')
      else
        title =
          collections.value.find((c) => c.id === s.slice('collection:'.length))?.name ??
          t('continuous.collection')
    } else if (target.kind === 'place') title = lensLabel(target.place)
    else if (target.kind === 'entry') title = w?.get(target.id)?.name ?? ''
    else if (target.kind === 'board') title = w?.boards.find((b) => b.id === target.id)?.name ?? ''
    else if (target.kind === 'folder')
      title = target.id.startsWith('own:')
        ? target.id.slice('own:'.length)
        : t(`world.kinds.${target.id}`)
    else if (target.view === 'map') title = t('world.map.title')
    else if (target.view === 'continuity') title = t('world.continuity.title')
    else if (target.view === 'trackers') title = t('world.trackers.title')
    else if (target.view === 'threads') title = t('world.threadsPage.title')
    else if (target.view === 'queue') title = t('world.scan.queue')
    else if (target.view === 'home') title = lensLabel(worldLens.value)
    else title = t('world.kinds.style')
    const kind =
      target.kind === 'entry'
        ? w?.get(target.id)?.kind
        : target.kind === 'board'
          ? 'media'
          : undefined
    const detail = text
      ? t('continuous.asOneText')
      : kind && te(`world.kind.${kind}`)
        ? t(`world.kind.${kind}`)
        : kind === 'media'
          ? t('world.kinds.media')
          : null
    const icon: Lens | null =
      target.kind === 'place'
        ? target.place
        : target.kind !== 'doc' && target.kind !== 'text' && target.kind !== 'blank'
          ? worldLens.value
          : null
    return { key, title, note, text, icon, detail }
  })
})

function onKey(e: KeyboardEvent, key: string) {
  const row = tabs.tabs.value
  const i = row.indexOf(key)
  let next: string | undefined
  if (e.key === 'ArrowRight') next = row[i + 1]
  else if (e.key === 'ArrowLeft') next = row[i - 1]
  else if (e.key === 'Delete') {
    e.preventDefault()
    tabs.close(key)
    return
  } else return
  e.preventDefault()
  if (next) void nextTick(() => document.getElementById(tabId(next))?.focus())
}
/** Ids may hold slashes and colons; the element id only needs to be unique. */
const tabId = (key: string) => `tab-${encodeURIComponent(key)}`

// ---------------------------------------------------------------- preview

/**
 * Only where a pointer can rest on a tab; not for the open tab, nor for a blank one or the Board's
 * and Publish's, which hold no one thing to show.
 */
const canHover = useMediaQuery('(hover: hover) and (pointer: fine)')
const previews = (key: string) => {
  const kind = parseTab(key).kind
  return canHover.value && key !== tabs.current.value && kind !== 'blank' && kind !== 'place'
}
const preview = ref<{ key: string; anchor: { left: number; bottom: number } } | null>(null)
const previewItem = computed(() =>
  preview.value ? (items.value.find((i) => i.key === preview.value!.key) ?? null) : null,
)
let showTimer: ReturnType<typeof setTimeout> | undefined
let hideTimer: ReturnType<typeof setTimeout> | undefined
function onEnter(e: MouseEvent, key: string) {
  clearTimeout(hideTimer)
  clearTimeout(showTimer)
  if (tabs.dragging.value || !previews(key)) {
    preview.value = null
    return
  }
  const box = pageRect(e.currentTarget as HTMLElement)
  const at = { key, anchor: { left: box.left, bottom: box.bottom } }
  // The first card waits a moment; moving along the row, the next shows at once.
  if (preview.value) preview.value = at
  else showTimer = setTimeout(() => (preview.value = at), 450)
}
function onLeave() {
  clearTimeout(showTimer)
  hideTimer = setTimeout(() => (preview.value = null), 200)
}
function keepPreview() {
  clearTimeout(hideTimer)
}
function hidePreview() {
  clearTimeout(showTimer)
  clearTimeout(hideTimer)
  preview.value = null
}
function openPreview() {
  const key = preview.value?.key
  hidePreview()
  if (key) void tabs.show(key)
}
watch(tabs.current, (c) => c === preview.value?.key && hidePreview())
function onWindowKey(e: KeyboardEvent) {
  if (e.key === 'Escape') hidePreview()
}
window.addEventListener('keydown', onWindowKey)
onBeforeUnmount(() => {
  hidePreview()
  window.removeEventListener('keydown', onWindowKey)
})

// ---------------------------------------------------------------- menu

/** The tab the menu was opened on. */
const menuKey = ref<string | null>(null)
function onMenu(key: string) {
  menuKey.value = key
  hidePreview()
}
/** No pane beside the text on a phone. */
const paneOk = useBesideAllowed()
const menuBeside = computed(() => (menuKey.value && paneOk.value ? besideOf(menuKey.value) : null))
/** What the tab holds as a bookmark: a scene, a note, an entry or a board. */
const menuMark = computed<Bookmark | null>(() => {
  const k = menuKey.value
  const target = k ? parseTab(k) : null
  if (target?.kind === 'doc' || target?.kind === 'entry' || target?.kind === 'board')
    return { kind: target.kind, id: target.id }
  return null
})

// ---------------------------------------------------------------- dragging

const MIME = 'application/x-shiro-tab'
/** Where a dragged tab would land: before this tab, or at the end (null). */
const dropBefore = ref<string | null | undefined>(undefined)
function onDragStart(e: DragEvent, key: string) {
  if (!e.dataTransfer) return
  e.dataTransfer.effectAllowed = 'move'
  // Not the link's own address: dropped in the text, a tab must not type it.
  e.dataTransfer.clearData()
  e.dataTransfer.setData(MIME, key)
  tabs.dragging.value = key
  hidePreview()
}
function onDragEnd() {
  tabs.dragging.value = null
  dropBefore.value = undefined
}
function onDragOver(e: DragEvent, key: string | null) {
  if (!tabs.dragging.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  if (key === null) {
    dropBefore.value = null
    return
  }
  // The tab's right half puts the dragged one after it.
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const row = tabs.tabs.value
  dropBefore.value =
    e.clientX < box.left + box.width / 2 ? key : (row[row.indexOf(key) + 1] ?? null)
}
function onDrop(e: DragEvent) {
  const key = e.dataTransfer?.getData(MIME) || tabs.dragging.value
  if (key && dropBefore.value !== undefined) {
    e.preventDefault()
    tabs.move(key, dropBefore.value)
  }
  onDragEnd()
}
</script>

<template>
  <nav class="tabs" :class="{ desk }" :aria-label="t('tabs.label')" data-testid="desk-tabs">
    <ContextMenuRoot :modal="false">
      <ContextMenuTrigger as-child>
        <ul
          @contextmenu.capture="menuKey = null"
          @dragover="onDragOver($event, null)"
          @drop="onDrop"
        >
          <li
            v-for="(tab, i) in items"
            :key="tab.key"
            :class="{
              on: tab.key === tabs.current.value,
              dragged: tab.key === tabs.dragging.value,
              'drop-before': dropBefore === tab.key && tabs.dragging.value !== tab.key,
            }"
            :data-tab="tab.key"
            @contextmenu="onMenu(tab.key)"
            @mouseenter="onEnter($event, tab.key)"
            @mouseleave="onLeave"
            @mousedown="hidePreview"
            @dragover.stop="onDragOver($event, tab.key)"
            @drop.stop="onDrop"
          >
            <a
              :id="tabId(tab.key)"
              href="#"
              class="tab"
              :class="{ note: tab.note }"
              draggable="true"
              :aria-current="tab.key === tabs.current.value ? 'page' : undefined"
              :title="
                previews(tab.key)
                  ? undefined
                  : titleOf(
                      tab.detail ? `${tab.title} · ${tab.detail}` : tab.title,
                      i,
                      items.length,
                    )
              "
              @click.prevent="tabs.show(tab.key)"
              @auxclick.prevent="(e: MouseEvent) => e.button === 1 && tabs.close(tab.key)"
              @keydown="onKey($event, tab.key)"
              @dragstart="onDragStart($event, tab.key)"
              @dragend="onDragEnd"
            >
              <LensIcon v-if="tab.icon" :name="tab.icon" :size="12" class="icon" />
              <Rows3
                v-else-if="tab.text"
                :size="14"
                :stroke-width="1.8"
                class="icon"
                aria-hidden="true"
              />
              <span class="name">{{ tab.title }}</span></a
            >
            <button
              type="button"
              class="close"
              :aria-label="t('tabs.close', { title: tab.title })"
              :title="
                tab.key === tabs.current.value
                  ? shortcuts.titled(t('tabs.closeTab'), 'tab-close')
                  : t('tabs.closeTab')
              "
              @click="tabs.close(tab.key)"
            >
              <X :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </li>
          <li
            v-if="dropBefore === null && tabs.dragging.value"
            class="drop-end"
            aria-hidden="true"
          />
        </ul>
      </ContextMenuTrigger>
      <ContextMenuPortal>
        <ContextMenuContent class="shiro-menu" data-testid="tab-menu">
          <template v-if="menuKey">
            <template v-if="menuBeside || menuMark">
              <MenuRow
                v-if="menuBeside"
                :icon="Columns2"
                :label="t('tabs.openBeside')"
                @select="menuKey && tabs.openBeside(menuKey)"
              />
              <MenuRow
                v-if="menuMark"
                :icon="bookmarks.has(menuMark) ? StarOff : Star"
                :label="bookmarks.has(menuMark) ? t('bookmarks.remove') : t('bookmarks.add')"
                @select="menuMark && bookmarks.toggle(menuMark)"
              />
              <ContextMenuSeparator class="shiro-menu-sep" />
            </template>
            <MenuRow
              :icon="X"
              :label="t('tabs.closeTab')"
              :hint="
                menuKey === tabs.current.value ? shortcuts.show('tab-close', platform.mac) : ''
              "
              @select="menuKey && tabs.close(menuKey)"
            />
            <MenuRow
              :icon="CopyX"
              :label="t('tabs.closeOthers')"
              :disabled="tabs.tabs.value.length < 2"
              @select="menuKey && tabs.closeOthers(menuKey)"
            />
            <MenuRow
              :icon="ArrowRightToLine"
              :label="t('tabs.closeRight')"
              :disabled="tabs.tabs.value.indexOf(menuKey) === tabs.tabs.value.length - 1"
              @select="menuKey && tabs.closeRight(menuKey)"
            />
          </template>
          <template v-else>
            <MenuRow
              :icon="Plus"
              :label="t('tabs.new')"
              :hint="shortcuts.show('tab-new', platform.mac)"
              @select="tabs.openBlank()"
            />
            <MenuRow
              :icon="RotateCcw"
              :label="t('tabs.reopen')"
              :hint="shortcuts.show('tab-reopen', platform.mac)"
              :disabled="!tabs.canReopen()"
              @select="tabs.reopen()"
            />
          </template>
        </ContextMenuContent>
      </ContextMenuPortal>
    </ContextMenuRoot>
    <button
      type="button"
      class="add"
      :aria-label="t('tabs.new')"
      :title="newTabTitle"
      data-testid="new-tab"
      @click="tabs.openBlank()"
    >
      <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <TabPreview
      v-if="preview && previewItem"
      :tab-key="preview.key"
      :title="previewItem.title"
      :detail="previewItem.detail"
      :keys="tabKeys(items.indexOf(previewItem), items.length)"
      :anchor="preview.anchor"
      @enter="keepPreview"
      @leave="onLeave"
      @open="openPreview"
    />
  </nav>
</template>

<style scoped>
.tabs {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 10px 48px 0;
}
ul {
  display: flex;
  gap: 2px;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-x: auto;
  scrollbar-width: none;
}
li {
  position: relative;
  flex: 0 1 auto;
  min-width: 96px;
  max-width: 220px;
  display: flex;
  align-items: center;
  border-radius: var(--radius-md);
}
/* The lit tab is filled like a selected row in a side list; no line runs under the row. */
li:hover {
  background: var(--nav-hover);
}
li.on {
  background: var(--nav-selected);
}
li.dragged {
  opacity: 0.5;
}
/* Where a dragged tab would land. */
li.drop-before {
  box-shadow: inset 2px 0 0 var(--focus);
}
li.drop-end {
  flex: none;
  min-width: 2px;
  width: 2px;
  align-self: stretch;
  background: var(--focus);
}
.tab {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px 0 12px;
  font: var(--type-ui-body-strong);
  line-height: 32px;
  color: var(--ink-muted);
  text-decoration: none;
}
.name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.icon {
  flex: none;
  color: var(--ink-faint);
}
.tab.note {
  font-style: italic;
}
li.on .tab {
  color: var(--ink);
}
li.on .icon {
  color: var(--ink-muted);
}
.tab:focus-visible,
.close:focus-visible,
.add:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
  border-radius: var(--radius-md);
}
.close,
.add {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
}
.close {
  width: 22px;
  height: 22px;
  margin-right: 4px;
  opacity: 0;
}
li:hover .close,
li.on .close,
.close:focus-visible {
  opacity: 1;
}
.close:hover,
.add:hover {
  background: var(--hover);
  color: var(--ink);
}
.add {
  width: 28px;
  height: 28px;
}

/* On the desk: folder tabs standing on the sheet. The open one is the sheet's white, and its
   lower corners curve out into the sheet, as the open lens does into the rail. */
.tabs.desk {
  align-self: stretch;
  align-items: flex-end;
  gap: 2px;
  padding: 0 0 0 10px;
  border-bottom: 0;
}
.desk ul {
  align-self: stretch;
  align-items: flex-end;
  /* Room for the open tab's outward corners, which overflow would otherwise clip. */
  padding: 0 10px;
}
.desk li {
  height: 34px;
  border-radius: 10px 10px 0 0;
}
.desk li.on {
  background: var(--sheet);
}
.desk li.on::before,
.desk li.on::after {
  content: '';
  position: absolute;
  bottom: 0;
  width: 10px;
  height: 10px;
  background: transparent;
  pointer-events: none;
}
.desk li.on::before {
  left: -10px;
  border-bottom-right-radius: 10px;
  box-shadow: 4px 4px 0 4px var(--sheet);
}
.desk li.on::after {
  right: -10px;
  left: auto;
  border-bottom-left-radius: 10px;
  box-shadow: -4px 4px 0 4px var(--sheet);
}
.desk li.drop-end {
  height: 24px;
  align-self: center;
}
.desk .tab {
  line-height: 34px;
  padding-right: 12px;
}
.desk .tab:has(+ .close) {
  padding-right: 4px;
}
.desk .add {
  margin-bottom: 3px;
}
@media (max-width: 699px) {
  .tabs {
    padding: 6px var(--space-4) 0;
  }
}
</style>
