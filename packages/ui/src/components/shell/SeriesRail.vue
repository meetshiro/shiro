<script setup lang="ts">
import { useDeskTabs } from '../../composables/useDeskTabs'
import ItemMenu from '../menu/ItemMenu.vue'
import LensMenuItems from '../menu/LensMenuItems.vue'
import { Globe, Plus } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bookLocale, wordsIn } from '../../i18n/messages'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '../../stores/workspace'
import NameDialog from '../base/NameDialog.vue'
import NewProjectDialog from '../home/NewProjectDialog.vue'
import type { NewProjectDraft } from '../home/NewProjectPage.vue'
import {
  nextBookTemplate,
  spellingOf,
  typeOf,
  type AvailableTemplate,
  type BookTemplate,
} from '@shiro/core'
import { useNotebookName } from '../../composables/useNotebookName'
import { folderMenu } from '../../drop/itemDrag'
import { vItemSpring, type SpringOptions } from '../../drop/itemSpring'

// The nested rail (board AppWriteSeries). In a series, a column of the books' covers in reading
// order sits beside the lens pill, with + Add a book, a divider, then World. The open book's tile
// takes the pill's colour and runs to the column's edge, so the pill comes out of the open book.
// In a universe, a column of series spines sits beside it the same way, and World moves there.
const props = defineProps<{ worldLens: 'world' | 'research'; worldOpen: boolean }>()
const { t } = useI18n()
const notebookName = useNotebookName()
/** A lens's name; the Notebook's is the book's own word for it. */
const lensLabel = (l: string) =>
  l === 'world' || l === 'research' ? notebookName.value : t(`lens.${l}`)
const router = useRouter()
const workspace = useWorkspaceStore()
const desk = useDeskTabs()

const PALETTE = [
  'label-slate',
  'label-plum',
  'label-ochre',
  'label-moss',
  'label-indigo',
  'label-vermilion',
]
const tone = (i: number) => `var(--${PALETTE[i % PALETTE.length]})`

const books = computed(() => workspace.series?.members.filter((m) => m.kind === 'book') ?? [])
const seriesList = computed(() => workspace.universe?.members ?? [])
const openSeries = computed(() => workspace.series?.file.name)

function openBook(id: string | null) {
  if (id && id !== workspace.currentId)
    void router.push({ name: 'lens', params: { projectId: id, lens: 'write' } })
}
/** World, here or (with Cmd or Ctrl, a middle click, or its menu) in a new tab. */
function openWorld(newTab = false) {
  if (!workspace.currentId) return
  const last = newTab ? desk.tabFor('world') : null
  if (last) void desk.open(last, { newTab: true })
  else
    void router.push({
      name: 'lens',
      params: { projectId: workspace.currentId, lens: props.worldLens },
    })
}

/** The Notebook's button under a dragged item: as the lens pill's (LensPill.vue). */
const spring = computed<SpringOptions>(() => ({
  open: props.worldOpen ? null : () => openWorld(),
  hint: t(props.worldOpen ? 'drag.chooseFolder' : 'drag.hold.notebook', {
    notebook: lensLabel(props.worldLens),
  }),
  drop: (item, copy, at) => (folderMenu.value = { item, copy, at }),
}))

const adding = ref(false)
/**
 * A new book in the series: its title, then the template sheet with Next book in this series
 * first (8A), made from the open book: its set-up, who comes back, and where we left them.
 */
const templating = ref(false)
const draft = ref<NewProjectDraft | null>(null)
const nextBook = ref<AvailableTemplate<BookTemplate>[]>([])
async function addBook(title: string) {
  const v = workspace.vault
  if (!v) return
  const language = bookLocale(v.project.language)
  const inBook = await wordsIn(t, language)
  const w = (k: string, p: Record<string, unknown> = {}) => inBook(`templates.next.${k}`, p)
  try {
    const tpl = await nextBookTemplate(
      v,
      {
        name: w('name', { series: workspace.series?.file.name ?? '' }),
        description: w('description', { book: v.project.title }),
        question: w('question'),
        leads: w('leads'),
        everyone: w('everyone'),
        nobody: w('nobody'),
        note: w('note'),
        prompts: [w('prompts.remember'), w('prompts.time'), w('prompts.world')],
        person: w('person'),
      },
      workspace.world ?? undefined,
    )
    nextBook.value = [{ ...tpl, where: 'own' }]
  } catch {
    nextBook.value = []
  }
  draft.value = {
    title,
    type: typeOf(v.project),
    language,
    spelling: spellingOf(v.project),
    ...(nextBook.value.length ? { template: 'next-book' } : {}),
  }
  templating.value = true
}
function added(id: string, lens: 'write' | 'board' = 'write') {
  void router.push({ name: 'lens', params: { projectId: id, lens } })
}
</script>

<template>
  <div class="series-rail">
    <nav v-if="workspace.universe" class="col universe" :aria-label="workspace.universe.file.name">
      <span
        v-for="(s, i) in seriesList"
        :key="s.folder"
        class="spines"
        :class="{ open: s.title === openSeries }"
        :title="s.title"
      >
        <span v-for="k in 3" :key="k" class="spine" :style="{ background: tone(i + k) }" />
      </span>
      <span class="sep" aria-hidden="true" />
      <ItemMenu testid="lens-menu">
        <button
          v-item-spring="spring"
          type="button"
          data-testid="rail-notebook"
          class="world"
          :class="{ on: worldOpen }"
          :aria-current="worldOpen ? 'page' : undefined"
          :title="t('world.owner.universe', { name: workspace.universe.file.name })"
          @click="(e: MouseEvent) => openWorld(e.metaKey || e.ctrlKey)"
          @auxclick="(e: MouseEvent) => e.button === 1 && openWorld(true)"
        >
          <Globe :size="16" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ lensLabel(worldLens) }}</span>
        </button>
        <template #items>
          <LensMenuItems :name="lensLabel(worldLens)" @open="openWorld" />
        </template>
      </ItemMenu>
    </nav>
    <nav class="col books" :aria-label="workspace.series?.file.name">
      <button
        v-for="(b, i) in books"
        :key="b.folder"
        type="button"
        class="book"
        :class="{ open: b.id === workspace.currentId && !worldOpen }"
        :aria-current="b.id === workspace.currentId ? 'true' : undefined"
        :aria-label="`${t('world.book', { n: i + 1 })} · ${b.title}`"
        :title="`${t('world.book', { n: i + 1 })} · ${b.title}`"
        @click="openBook(b.id)"
      >
        <span class="cover" :style="{ background: tone(i) }">
          <span class="n">{{ i + 1 }}</span>
        </span>
      </button>
      <button
        type="button"
        class="add"
        :aria-label="t('rail.addBook')"
        :title="t('rail.addBook')"
        @click="adding = true"
      >
        <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <template v-if="!workspace.universe">
        <span class="sep" aria-hidden="true" />
        <ItemMenu testid="lens-menu">
          <button
            v-item-spring="spring"
            type="button"
            data-testid="rail-notebook"
            class="world"
            :class="{ on: worldOpen }"
            :aria-current="worldOpen ? 'page' : undefined"
            :title="t('world.owner.series', { name: workspace.series?.file.name })"
            @click="(e: MouseEvent) => openWorld(e.metaKey || e.ctrlKey)"
            @auxclick="(e: MouseEvent) => e.button === 1 && openWorld(true)"
          >
            <Globe :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span>{{ lensLabel(worldLens) }}</span>
          </button>
          <template #items>
            <LensMenuItems :name="lensLabel(worldLens)" @open="openWorld" />
          </template>
        </ItemMenu>
      </template>
    </nav>
    <NameDialog
      v-model:open="adding"
      :title="t('rail.addBook')"
      :label="t('rail.bookTitle')"
      @submit="addBook"
    />
    <NewProjectDialog
      v-model:open="templating"
      :initial="draft"
      :series="nextBook"
      @created="added"
      @back="adding = true"
    />
  </div>
</template>

<style scoped>
.series-rail {
  display: flex;
  align-items: flex-start;
  gap: 4px;
}
.col {
  width: 64px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 0;
  border-radius: 28px;
}
.books {
  background: var(--rail-series);
}
.universe {
  background: var(--rail-universe);
}
.book {
  position: relative;
  border: 0;
  padding: 0;
  background: transparent;
  border-radius: 6px;
}
/* The open book's tile takes the pill's colour and runs to the column's edge. */
.book.open::before {
  content: '';
  position: absolute;
  top: -6px;
  bottom: -6px;
  left: -6px;
  right: -18px;
  border-radius: 12px 0 0 12px;
  background: var(--rail);
}
.cover {
  position: relative;
  display: block;
  width: 40px;
  height: 56px;
  border-radius: 4px;
  box-shadow: var(--shadow-card);
}
.n {
  position: absolute;
  left: 5px;
  bottom: 3px;
  font: 500 10px/1 var(--font-serif);
  color: var(--on-ink);
}
.book:hover .cover {
  transform: translateY(-1px);
}
.spines {
  display: flex;
  gap: 2px;
  padding: 4px;
  border-radius: 8px;
}
.spines.open {
  background: var(--rail-series);
}
.spine {
  width: 8px;
  height: 52px;
  border-radius: 2px;
}
.add,
.world {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  border: 0;
  padding: 6px;
  border-radius: 14px;
  background: transparent;
  color: var(--rail-fg);
  font: var(--type-lens-label);
}
.add:hover,
.world:hover,
.world[data-menu-open] {
  background: var(--hover);
  color: var(--ink);
}
.world.on {
  background: var(--sheet);
  color: var(--ink);
}
.sep {
  width: 28px;
  height: 1px;
  background: var(--line-strong);
}

/* The rail on the right: the columns mirrored, the open book's tile running to the left. */
:root[data-rail='right'] .series-rail {
  flex-direction: row-reverse;
}
:root[data-rail='right'] .book.open::before {
  left: -18px;
  right: -6px;
  border-radius: 0 12px 12px 0;
}
</style>
