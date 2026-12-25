<script setup lang="ts">
import { langOf } from '@shiro/core'
import { whoKnows, type WhoKnowsData } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useStoryStore } from '../../stores/story'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'

// Who knows what (docs/analysis 8 and 16.2), on the Secrets folder's page in World: characters and
// the reader by secret, where each learns it, read from `knows` facts in story order, the reader in
// reading order; the last row says where the reader knows first or learns later. Secrets are World
// entries, so the matrix is World's: it was a view of the Board's Charts until 2026-11-12. A secret
// entry's own page has its Who knows part.
const { t, locale } = useI18n()
const workspace = useWorkspaceStore()
const story = useStoryStore()
const router = useRouter()
const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))

/** The open book by default; All books draws the series (docs/analysis 4.3). */
const book = ref<string>('')
watch(
  () => workspace.vault?.project.id,
  (id) => (book.value = id ?? ''),
  { immediate: true },
)
const books = computed(() => story.data?.books ?? [])

const knows = computed<WhoKnowsData | null>(() => {
  const d = story.data
  return d ? whoKnows(d, { book: book.value || undefined, lang: lang.value }) : null
})
const cell = (row: string, col: string) => knows.value?.cells[row]?.[col] ?? null
/** A cell's words: where the holder learns it, and how they hold it when it is not knowing. */
function text(row: string, col: string): string {
  const c = cell(row, col)
  if (!c) return ''
  return c.stance === 'knows' ? c.title : `${c.title} (${t(`here.stances.${c.stance}`)})`
}
function openScene(id: string) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}
</script>

<template>
  <section
    v-if="knows && knows.columns.length"
    class="who"
    :aria-label="t('world.whoKnowsWhat.title')"
    data-testid="who-knows-what-page"
  >
    <div class="head">
      <h2 class="t-section-title">{{ t('world.whoKnowsWhat.title') }}</h2>
      <ShiroSelect
        v-if="books.length > 1"
        v-model="book"
        class="pick"
        :aria-label="t('board.charts.book')"
      >
        <option v-for="b in books" :key="b.id" :value="b.id">
          {{ t('world.book', { n: b.number }) }}
        </option>
        <option value="">{{ t('world.continuity.allBooks') }}</option>
      </ShiroSelect>
    </div>
    <p class="lede">{{ t('world.whoKnowsWhat.lede') }}</p>
    <div class="wrap">
      <table class="table" data-testid="who-knows-what">
        <caption class="sr-only">
          {{
            t('world.whoKnowsWhat.title')
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col" />
            <th v-for="c in knows.columns" :key="c.id" scope="col">
              {{ c.label
              }}<span v-if="c.truth === 'false'" class="tag">{{
                t('world.whoKnowsWhat.false')
              }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in knows.rows" :key="r.id" :class="{ reader: r.id === 'reader' }">
            <th scope="row">{{ r.label }}</th>
            <td
              v-for="c in knows.columns"
              :key="c.id"
              :class="[cell(r.id, c.id)?.stance, { none: !cell(r.id, c.id) }]"
            >
              <button
                v-if="cell(r.id, c.id)"
                type="button"
                class="link"
                @click="openScene(cell(r.id, c.id)!.scene)"
              >
                {{ text(r.id, c.id) }}
              </button>
              <span v-else class="sr-only">{{ t('world.whoKnowsWhat.notKnown') }}</span>
            </td>
          </tr>
          <tr class="irony">
            <th scope="row">{{ t('world.whoKnowsWhat.irony') }}</th>
            <td v-for="c in knows.columns" :key="c.id">
              {{ knows.irony[c.id] ? t(`world.whoKnowsWhat.ironyOf.${knows.irony[c.id]}`) : '' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.who {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.lede {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.wrap {
  overflow-x: auto;
}
.table {
  border-collapse: collapse;
  font: var(--type-ui-body);
  color: var(--ink);
}
.table th,
.table td {
  padding: 3px 8px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
}
td.believes,
td.suspects {
  font-style: italic;
}
tr.reader th {
  font-weight: 600;
}
tr.irony td,
tr.irony th {
  color: var(--ink-muted);
}
.tag {
  margin-left: 6px;
  color: var(--ink-muted);
}
</style>
