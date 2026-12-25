<script setup lang="ts">
import type { BookPage } from '@shiro/core'
import { ChevronRight, Eye, EyeOff, Trash2 } from 'lucide-vue-next'
import { DropdownMenuSeparator } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { askPage, foldSide, sideFolded, useBookPages } from '../../composables/useBookPages'
import { useCoverUrl } from '../../composables/useCoverUrl'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useWorkspaceStore } from '../../stores/workspace'
import ItemMenu from '../menu/ItemMenu.vue'
import MenuRow from '../menu/MenuRow.vue'
import OpenItems from '../menu/OpenItems.vue'

// The book's pages on one side of the story in Write's outline (docs/write/book-pages.md): "Front"
// above the first part and "Back" after the last, in the small capitals of a part's name, each
// folding by its arrow (Back starts folded, so the outline is about the story). Front holds the
// cover once one is set, with its thumbnail, then the title page, then the pages in print order.
// A page the writer writes opens as a scene does; one Shiro makes from Details is in a quieter
// ink and shows its page in the whole book; one switched off waits in the faintest ink, and
// opening it switches it on. A book with no pages on a side (a blank book) has no heading there:
// its cover and title page are plain rows, as before.
const props = defineProps<{
  side: 'front' | 'back'
  /** The whole book's title page is in view (front only). */
  titleOn?: boolean
  /** The page or leaf in view: a page's id, or `cover`. */
  on?: string | null
  /** Rows sit this far in under the heading, as a part's do. */
  indent: number
}>()
const emit = defineEmits<{ title: [] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const pages = useBookPages()
const { rights } = useSceneMenu()

const list = computed(() => pages.pages.value[props.side])
const cover = computed(() => (props.side === 'front' ? pages.cover.value : null))
const coverUrl = useCoverUrl(cover)
/** A side with pages has its heading; the front's rows show under it when it is open. */
const grouped = computed(() => list.value.length > 0)
const book = computed(() => workspace.currentId ?? '')
const folded = computed(() => {
  void pages.pages.value
  return grouped.value && sideFolded(book.value, props.side)
})
const toggle = () => foldSide(book.value, props.side, !folded.value)
const inset = computed(() => (grouped.value ? `${props.indent}px` : '0px'))

/** Delete or Backspace on a page's row removes it, as its menu's Remove page does (with Undo). */
function keyPage(e: KeyboardEvent, p: BookPage) {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return
  if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
  e.preventDefault()
  if (!rights.value.book) return
  const rows = [...(box.value?.querySelectorAll<HTMLElement>('[data-testid="outline-page"]') ?? [])]
  const at = rows.findIndex((r) => r.dataset.id === p.node.id)
  const next = (rows[at + 1] ?? rows[at - 1])?.dataset.id
  void pages.remove(p.node.id).then(async () => {
    await nextTick()
    if (next) box.value?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus()
  })
}

const why = (p: BookPage) => (p.off ? t('pages.offHint') : p.made ? t('pages.madeHint') : undefined)
const isFolder = (p: BookPage) => p.node.kind === 'folder'

// The page in view is in view in the outline too: its side opens, and the list scrolls to it.
const box = ref<HTMLElement>()
watch(
  () => props.on,
  async (id) => {
    if (!id || (id !== 'cover' && !list.value.some((p) => p.node.id === id))) return
    if (folded.value) foldSide(book.value, props.side, false)
    await nextTick()
    box.value
      ?.querySelector<HTMLElement>(id === 'cover' ? '.cover-row' : `[data-id="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  },
)
</script>

<template>
  <section
    v-if="grouped || side === 'front'"
    ref="box"
    class="pages"
    :class="[side, { grouped }]"
    :style="{ '--inset': inset }"
    :aria-label="t(`pages.${side}`)"
    :data-testid="`outline-pages-${side}`"
    :data-pages-side="side"
  >
    <div v-if="grouped" class="head">
      <button
        type="button"
        class="twist"
        :aria-expanded="!folded"
        :aria-label="t('chapterPage.fold', { name: t(`pages.${side}`) })"
        :data-testid="`outline-pages-fold-${side}`"
        @click="toggle"
      >
        <ChevronRight
          :size="14"
          :stroke-width="1.8"
          class="chev"
          :class="{ down: !folded }"
          aria-hidden="true"
        />
      </button>
      <button type="button" class="fold" @click="toggle">
        <span class="label">{{ t(`pages.${side}`) }}</span>
        <span class="rule" aria-hidden="true" />
        <span v-if="folded" class="count">{{ list.length }}</span>
      </button>
    </div>
    <template v-if="!folded">
      <a
        v-if="cover"
        href="#"
        class="nav-row scene page-row cover-row"
        :class="{ on: on === 'cover' }"
        :aria-current="on === 'cover' ? 'page' : undefined"
        data-testid="outline-cover"
        @click.prevent="askPage('cover', 'leaf')"
      >
        <img v-if="coverUrl" :src="coverUrl" alt="" class="thumb" />
        <span v-else class="thumb" aria-hidden="true" />
        <span class="name">{{ t('pages.cover') }}</span>
      </a>
      <a
        v-if="side === 'front'"
        href="#"
        class="nav-row scene page-row title-row"
        :class="{ on: titleOn }"
        :aria-current="titleOn ? 'page' : undefined"
        data-testid="outline-title-page"
        @click.prevent="emit('title')"
      >
        <span class="name">{{ t('continuous.titlePage') }}</span>
      </a>
      <ItemMenu v-for="p in list" :key="p.node.id" testid="page-menu">
        <a
          href="#"
          class="nav-row scene page-row"
          :class="{ on: on === p.node.id, made: p.made, off: p.off }"
          :aria-current="on === p.node.id ? 'page' : undefined"
          :title="why(p)"
          :data-page="p.kind"
          :data-id="p.node.id"
          data-testid="outline-page"
          @click.prevent="pages.openOrStart(p)"
          @keydown="keyPage($event, p)"
        >
          <span class="name">{{ p.node.title }}</span>
        </a>
        <template #items>
          <OpenItems
            v-if="!p.made && !isFolder(p)"
            :target="{ kind: 'doc', id: p.node.id }"
            no-beside
          />
          <DropdownMenuSeparator v-if="!p.made && !isFolder(p)" class="shiro-menu-sep" />
          <MenuRow
            v-if="rights.book"
            :icon="p.off ? Eye : EyeOff"
            :label="p.off ? t('pages.putIn') : t('pages.leaveOut')"
            data-testid="menu-page-off"
            @select="pages.setOff(p.node.id, !p.off)"
          />
          <MenuRow
            v-if="rights.book"
            :icon="Trash2"
            :label="t('pages.remove')"
            danger
            data-testid="menu-page-remove"
            @select="pages.remove(p.node.id)"
          />
        </template>
      </ItemMenu>
    </template>
  </section>
</template>

<style scoped>
.pages {
  display: flex;
  flex-direction: column;
  flex: none;
}
.pages.front {
  margin-bottom: 4px;
}
.pages.back.grouped {
  margin-top: 12px;
}
/* The heading: as a part's, small capitals on a rule that runs to the edge. */
.head {
  position: relative;
  display: flex;
  align-items: center;
  min-height: var(--nav-row-dense);
}
.twist {
  position: absolute;
  left: 4px;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
.chev {
  transition: transform var(--dur-fast) var(--ease);
}
.chev.down {
  transform: rotate(90deg);
}
.fold {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px 0 28px;
  min-height: var(--nav-row-dense);
  border: 0;
  background: transparent;
  font: var(--type-ui-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
  cursor: pointer;
  text-align: left;
}
.fold:hover {
  color: var(--ink);
}
.rule {
  flex: 1;
  min-width: var(--space-4);
  height: 1px;
  background: var(--line);
}
.count {
  font: var(--type-ui-meta);
  letter-spacing: 0;
  text-transform: none;
  color: var(--ink-faint);
}
.page-row {
  position: relative;
  gap: 8px;
  padding-left: calc(var(--outline-text-inset) + var(--inset));
  min-width: 0;
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Made from Details: a quieter ink. Waiting to be switched on: the faintest. */
.page-row.made .name {
  color: var(--ink-faint);
}
.page-row.off .name {
  color: var(--ink-faint);
  font-style: italic;
}
.thumb {
  flex: none;
  width: 12px;
  height: 17px;
  border-radius: 2px;
  object-fit: cover;
  background: var(--line);
  box-shadow: 0 0 0 0.5px var(--line-strong, var(--line));
}
</style>
