<script setup lang="ts">
import type { BookmarkItem } from '@shiro/core'
import { BookOpen, FileText, Folder, Images, Star, StarOff } from 'lucide-vue-next'
import { DropdownMenuSeparator } from 'reka-ui'
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBookmarks } from '../../composables/useBookmarks'
import type { TabTarget } from '../../composables/useDeskTabs'
import ItemMenu from '../menu/ItemMenu.vue'
import MenuRow from '../menu/MenuRow.vue'
import OpenItems from '../menu/OpenItems.vue'

// The project's bookmarks as a short list: beside Notes in Write and at the top of the World
// index. Each row opens its item; the star beside it takes the bookmark away. Rows drag into a new
// order, or move with Alt+Up and Alt+Down. A right-click opens a row here, in a new tab or beside
// the text, or takes its bookmark away.
defineProps<{
  /** The scene, note, folder, entry or board open now. */
  current?: string | null
}>()
const emit = defineEmits<{ open: [item: BookmarkItem] }>()
const { t } = useI18n()
const { store: bookmarks, kindOf } = useBookmarks()

const titleOf = (b: BookmarkItem) =>
  b.title ||
  (b.type === 'note'
    ? t('notes.untitled')
    : b.kind === 'folder'
      ? t('notes.folder')
      : t('write.untitled'))
const iconOf = (b: BookmarkItem) =>
  b.kind === 'doc'
    ? FileText
    : b.kind === 'folder'
      ? Folder
      : b.kind === 'board'
        ? Images
        : BookOpen
const keyOf = (b: BookmarkItem) => `${b.kind}:${b.id}`
/** What a bookmark opens as a tab: a chapter as one text; a folder of notes has none. */
function targetOf(b: BookmarkItem): TabTarget | null {
  if (b.kind === 'doc') return { kind: 'doc', id: b.id }
  if (b.kind === 'entry') return { kind: 'entry', id: b.id }
  if (b.kind === 'board') return { kind: 'board', id: b.id }
  return b.type === 'chapter' ? { kind: 'text', scope: `chapter:${b.id}` } : null
}

// ---------------------------------------------------------------- order

const list = ref<HTMLElement>()
const said = ref('')
async function moveTo(b: BookmarkItem, target: BookmarkItem, place: 'before' | 'after') {
  await bookmarks.move(b, target, place)
  const items = bookmarks.items
  const n = items.findIndex((x) => keyOf(x) === keyOf(b)) + 1
  said.value = t('bookmarks.moved', { title: titleOf(b), n, total: items.length })
  await nextTick()
  list.value?.querySelector<HTMLElement>(`[data-key="${CSS.escape(keyOf(b))}"] .open`)?.focus()
}
function onKey(e: KeyboardEvent, b: BookmarkItem, i: number) {
  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  e.preventDefault()
  const up = e.key === 'ArrowUp'
  const target = bookmarks.items[up ? i - 1 : i + 1]
  if (target) void moveTo(b, target, up ? 'before' : 'after')
}

const dragging = ref<BookmarkItem | null>(null)
const dropAt = ref<{ key: string; place: 'before' | 'after' } | null>(null)
function onDragStart(e: DragEvent, b: BookmarkItem) {
  dragging.value = b
  e.dataTransfer?.setData('text/plain', titleOf(b))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onDragOver(e: DragEvent, b: BookmarkItem) {
  if (!dragging.value) return
  e.preventDefault()
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  dropAt.value = { key: keyOf(b), place: e.clientY < box.top + box.height / 2 ? 'before' : 'after' }
}
function onDrop(e: DragEvent, b: BookmarkItem) {
  e.preventDefault()
  const from = dragging.value
  const place = dropAt.value?.place ?? 'before'
  onDragEnd()
  if (from && keyOf(from) !== keyOf(b)) void moveTo(from, b, place)
}
function onDragEnd() {
  dragging.value = dropAt.value = null
}
</script>

<template>
  <section
    v-if="bookmarks.items.length"
    class="bookmarks"
    :aria-label="t('bookmarks.list')"
    data-testid="bookmarks"
  >
    <h3 class="t-section-title">{{ t('bookmarks.title') }}</h3>
    <ul ref="list">
      <li
        v-for="(b, i) in bookmarks.items"
        :key="keyOf(b)"
        :data-key="keyOf(b)"
        class="row"
        :class="{
          dragging: dragging && keyOf(dragging) === keyOf(b),
          [`drop-${dropAt?.place}`]: dropAt?.key === keyOf(b),
        }"
        draggable="true"
        @dragstart="(e) => onDragStart(e, b)"
        @dragover="(e) => onDragOver(e, b)"
        @drop="(e) => onDrop(e, b)"
        @dragend="onDragEnd"
      >
        <ItemMenu testid="bookmark-menu">
          <button
            type="button"
            class="open"
            :class="{ on: b.id === current }"
            :aria-current="b.id === current ? 'page' : undefined"
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            :title="`${titleOf(b)} · ${kindOf(b)}`"
            @click="emit('open', b)"
            @keydown="(e) => onKey(e, b, i)"
          >
            <component :is="iconOf(b)" :size="14" :stroke-width="1.7" aria-hidden="true" />
            <span class="name">{{ titleOf(b) }}</span>
            <span class="kind">{{ kindOf(b) }}</span>
          </button>
          <template #items>
            <OpenItems v-if="targetOf(b)" :target="targetOf(b)!" :open="() => emit('open', b)" />
            <DropdownMenuSeparator v-if="targetOf(b)" class="shiro-menu-sep" />
            <MenuRow :icon="StarOff" :label="t('bookmarks.remove')" @select="bookmarks.toggle(b)" />
          </template>
        </ItemMenu>
        <button
          type="button"
          class="unstar"
          :aria-label="t('bookmarks.removeItem', { title: titleOf(b) })"
          :title="t('bookmarks.remove')"
          @click="bookmarks.toggle(b)"
        >
          <Star :size="14" :stroke-width="1.8" fill="currentColor" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <p class="sr-only" role="status">{{ said }}</p>
  </section>
</template>

<style scoped>
.bookmarks h3 {
  margin: 0 0 4px;
  padding: 0 10px;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  display: flex;
  align-items: center;
  border-radius: var(--radius-md);
}
.row:hover,
.row:has(> [data-menu-open]) {
  background: var(--hover);
}
.row.dragging {
  opacity: 0.5;
}
.row.drop-before {
  box-shadow: inset 0 2px 0 var(--focus);
}
.row.drop-after {
  box-shadow: inset 0 -2px 0 var(--focus);
}
.open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 4px 5px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-align: left;
}
.open svg {
  flex: none;
  color: var(--ink-faint);
}
.open:hover,
.open[data-menu-open],
.open.on {
  color: var(--ink);
}
.open.on {
  background: var(--sheet-sunken);
}
.name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kind {
  flex: none;
  margin-left: auto;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.unstar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-right: 2px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--vermilion);
  opacity: 0;
}
.row:hover .unstar,
.unstar:focus-visible {
  opacity: 1;
}
.open:focus-visible,
.unstar:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
</style>
