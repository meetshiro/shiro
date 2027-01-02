<script setup lang="ts">
import { BookOpen, BookText, FileText, Library, Printer } from 'lucide-vue-next'
import {
  STORE_NAMES,
  type Edition,
  type ExportCheck,
  type PresetId,
  type StoreId,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { COPIES, usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import { useNotebookName } from '../../composables/useNotebookName'
import NewMenu, { type NewItem } from '../base/NewMenu.vue'

// Publish › Export, left column (docs/export-styles, 1B): the book's editions, the series' box sets
// and bible under Series, the copies of the project under Copies, New edition, Export all, and the
// checks before export, each leading to its fix.
const { t } = useI18n()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
const route = useRoute()
const router = useRouter()

/** Message keys cannot hold dots ("print-5.5x8.5"). */
const key = (id: string) => id.replace(/\./g, '_')
const nameOf = (e: Edition) => e.name ?? t(`publish.presets.${key(e.from)}`)
pub.editionNames = nameOf

const storeName = (id: StoreId) => STORE_NAMES[id] || t('publish.export.storeNames.other')
const shown = computed(() => pub.editions.filter((e) => !e.hidden))
const hidden = computed(() => pub.editions.filter((e) => e.hidden))
const seriesName = computed(() => workspace.series?.file.name ?? '')
const notebook = useNotebookName()
/** The World's copies only when the book has a World. */
const copies = computed(() =>
  COPIES.filter((c) => (c !== 'worldJson' && c !== 'worldCsv') || workspace.world),
)

const items = computed<(NewItem | null)[]>(() => {
  const make = (kind: 'ebook' | 'print' | 'word', from: PresetId) => ({
    id: kind,
    label: t(`publish.export.newKinds.${kind}`),
    icon: kind === 'print' ? Printer : kind === 'word' ? FileText : BookOpen,
    testid: `new-edition-${kind}`,
    run: () => void pub.createEdition('book', from, t(`publish.export.newNames.${kind}`)),
  })
  const list: (NewItem | null)[] = [
    make('ebook', 'ebook'),
    make('print', 'print-5.5x8.5'),
    make('word', 'manuscript'),
  ]
  if (workspace.series)
    list.push(
      null,
      {
        id: 'box-set',
        label: t('publish.export.newKinds.boxSet'),
        icon: Library,
        testid: 'new-edition-box-set',
        run: () =>
          void pub.createEdition(
            'box-set',
            'ebook',
            t('publish.export.newNames.boxSet', { series: seriesName.value }),
          ),
      },
      {
        id: 'bible',
        label: t('publish.export.newKinds.bible'),
        icon: BookText,
        testid: 'new-edition-bible',
        run: () =>
          void pub.createEdition(
            'bible',
            'print-6x9',
            t('publish.export.newNames.bible', { series: seriesName.value }),
          ),
      },
    )
  return list
})

const doneAll = ref<number | null>(null)
async function exportAll() {
  doneAll.value = null
  doneAll.value = await pub.exportAll(t('publish.snapshot'))
}

const LEVEL_ICON = { error: '!', warn: '•', ok: '✓' } as const

function checkText(c: ExportCheck): string {
  const vars = { ...(c.vars ?? {}) }
  if (c.id === 'store-links' && !vars.store) vars.store = t('publish.export.storeNames.other')
  const n = typeof vars.n === 'number' ? vars.n : 1
  return t(`publish.export.checks.${c.id}`, vars, n)
}

/** Each check leads to where it is fixed. */
function fix(c: ExportCheck) {
  switch (c.fix) {
    case 'details':
    case 'stores':
      void router.replace({ query: { ...route.query, section: 'details' } })
      break
    case 'cover':
      if (pub.edition.kind === 'box-set') pub.tab = 'content'
      else void router.replace({ query: { ...route.query, section: 'cover' } })
      break
    case 'style':
      pub.tab = 'design'
      break
    case 'write':
    case 'images':
      if (workspace.currentId)
        void router.push({
          name: 'lens',
          params: { projectId: workspace.currentId, lens: 'write' },
        })
      break
    default:
      pub.tab = 'content'
  }
}
</script>

<template>
  <nav class="editions" :aria-label="t('publish.export.editions')">
    <div class="head">
      <h3 class="t-section-title">{{ t('publish.export.editions') }}</h3>
      <NewMenu
        :items="items"
        :label="t('publish.export.newEdition')"
        quiet
        align="start"
        data-testid="new-edition"
      />
    </div>
    <div role="radiogroup" :aria-label="t('publish.export.editions')" class="list">
      <button
        v-for="e in shown"
        :key="e.id"
        type="button"
        role="radio"
        :aria-checked="!pub.copy && pub.editionId === e.id"
        :class="{ on: !pub.copy && pub.editionId === e.id }"
        :data-preset="e.id"
        :data-edition="e.id"
        @click="pub.choose(e.id)"
      >
        <span class="name">{{ nameOf(e) }}</span>
        <small v-if="e.stores?.length || e.language" class="sub">{{
          [
            ...(e.language ? [t(`publish.translate.names.${e.language}`)] : []),
            ...(e.stores ?? []).map(storeName),
          ].join(', ')
        }}</small>
      </button>
    </div>
    <template v-if="workspace.series">
      <h3 class="t-section-title group">{{ t('publish.export.seriesGroup') }}</h3>
      <div
        v-if="pub.seriesEditions.length"
        role="radiogroup"
        :aria-label="t('publish.export.seriesGroup')"
        class="list"
      >
        <button
          v-for="e in pub.seriesEditions"
          :key="e.id"
          type="button"
          role="radio"
          :aria-checked="!pub.copy && pub.editionId === e.id"
          :class="{ on: !pub.copy && pub.editionId === e.id }"
          :data-edition="e.id"
          @click="pub.choose(e.id)"
        >
          <span class="name">{{ nameOf(e) }}</span>
          <small class="sub">{{ t(`publish.export.kinds.${e.kind}`) }}</small>
        </button>
      </div>
      <p v-else class="hint">{{ t('publish.export.seriesEmpty') }}</p>
    </template>
    <h3 class="t-section-title group">{{ t('publish.export.copies.title') }}</h3>
    <div
      role="radiogroup"
      :aria-label="t('publish.export.copies.title')"
      class="list"
      data-testid="copies"
    >
      <button
        v-for="c in copies"
        :key="c"
        type="button"
        role="radio"
        :aria-checked="pub.copy === c"
        :class="{ on: pub.copy === c }"
        :data-copy="c"
        @click="pub.copy = c"
      >
        <span class="name">{{ t(`publish.export.copies.items.${c}`, { notebook }) }}</span>
      </button>
    </div>
    <details v-if="hidden.length" class="hidden-list">
      <summary>{{ t('publish.export.hiddenEditions') }}</summary>
      <button
        v-for="e in hidden"
        :key="e.id"
        type="button"
        class="link"
        @click="pub.restoreEdition(e.id)"
      >
        {{ t('publish.export.restore', { name: nameOf(e) }) }}
      </button>
    </details>

    <button
      type="button"
      class="shiro-button block"
      data-testid="export-all"
      :disabled="pub.busy"
      :title="t('publish.export.exportAllHint')"
      @click="exportAll"
    >
      {{ t('publish.export.exportAll') }}
    </button>
    <p v-if="doneAll" class="hint" role="status">
      {{ t('publish.export.exportedAll', { n: doneAll }, doneAll) }}
    </p>
    <p v-for="f in pub.failed" :key="f.name" class="hint error" role="alert">
      {{ t('publish.export.exportAllFailed', f) }}
    </p>

    <section
      class="checks"
      data-testid="export-checks"
      :aria-label="t('publish.export.checks.title')"
    >
      <h3 class="t-section-title">{{ t('publish.export.checks.title') }}</h3>
      <ul>
        <li v-if="!pub.checks.some((c) => c.level !== 'ok')" class="ok">
          <span class="mark" aria-hidden="true">✓</span>{{ t('publish.export.checks.ready') }}
        </li>
        <li v-for="(c, i) in pub.checks" :key="`${c.id}-${i}`" :class="c.level" :data-check="c.id">
          <span class="mark" aria-hidden="true">{{ LEVEL_ICON[c.level] }}</span>
          <button v-if="c.fix" type="button" class="link" @click="fix(c)">
            {{ checkText(c) }}
          </button>
          <span v-else>{{ checkText(c) }}</span>
        </li>
      </ul>
    </section>
  </nav>
</template>

<style scoped>
.editions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 8px;
}
.head h3,
.group {
  margin: 0;
}
/* New edition is a quiet button: its padding hangs into the gutter, so its words line up with
   the list's right edge and the heading keeps it on its line while the column allows. */
.head :deep(.shiro-button) {
  margin-right: -8px;
}
.group {
  margin-top: 16px;
}
.list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.list button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 7px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  text-align: left;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
@media (pointer: coarse) {
  .list button {
    justify-content: center;
    min-height: var(--touch-target);
  }
}
.list button:hover {
  background: var(--hover);
  color: var(--ink);
}
.list button.on {
  background: var(--sheet-sunken);
  color: var(--ink);
  font-weight: 500;
}
.sub {
  font: var(--type-ui-meta);
  font-weight: 400;
  color: var(--ink-muted);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.hint.error {
  color: var(--danger);
}
.hidden-list {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.hidden-list summary {
  cursor: pointer;
}
.hidden-list .link {
  display: block;
  margin-top: 4px;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.shiro-button.block {
  width: 100%;
  justify-content: center;
  margin-top: 16px;
}
.checks {
  margin-top: 16px;
}
.checks h3 {
  margin: 0 0 6px;
}
.checks ul {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.checks li {
  display: flex;
  gap: 6px;
}
.mark {
  flex: none;
  width: 12px;
  text-align: center;
}
.checks li.error {
  color: var(--danger);
}
.checks li.warn .mark {
  color: var(--warning);
}
.checks li.ok .mark {
  color: var(--ink-muted);
}
</style>
