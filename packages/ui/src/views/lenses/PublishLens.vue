<script setup lang="ts">
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { ChevronLeft, ListTree } from 'lucide-vue-next'
import { authorOf, extensionsOn, readPublish } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import ResizeGrip from '../../components/base/ResizeGrip.vue'
import SectionList from '../../components/base/SectionList.vue'
import PropertiesEditor from '../../components/board/PropertiesEditor.vue'
import ValuesEditor from '../../components/board/ValuesEditor.vue'
import PublishAi from '../../components/publish/PublishAi.vue'
import PublishAiReport from '../../components/publish/PublishAiReport.vue'
import PublishAuthorship from '../../components/publish/PublishAuthorship.vue'
import PublishCoauthors from '../../components/publish/PublishCoauthors.vue'
import PublishCover from '../../components/publish/PublishCover.vue'
import PublishDetails from '../../components/publish/PublishDetails.vue'
import PublishExport from '../../components/publish/PublishExport.vue'
import PublishGoals from '../../components/publish/PublishGoals.vue'
import PublishKdp from '../../components/publish/PublishKdp.vue'
import PublishReview from '../../components/publish/PublishReview.vue'
import PublishSeries from '../../components/publish/PublishSeries.vue'
import PublishStorage from '../../components/publish/PublishStorage.vue'
import PublishTranslate from '../../components/publish/PublishTranslate.vue'
import PublishTrash from '../../components/publish/PublishTrash.vue'
import GrammarSettings from '../../components/settings/GrammarSettings.vue'
import StructurePage from '../../components/settings/StructurePage.vue'
import StoryTimePage from '../../components/settings/StoryTimePage.vue'
import WritingPage from '../../components/settings/WritingPage.vue'
import BookPage from '../../components/settings/BookPage.vue'
import TemplatesPage from '../../components/settings/TemplatesPage.vue'
import NotebookPage from '../../components/settings/NotebookPage.vue'
import CarnetDetails from '../../components/settings/CarnetDetails.vue'
import { useReaderNews, type ReaderPage } from '../../composables/useReaderNews'
import { useWhatsNew } from '../../composables/useWhatsNew'
import { useCommentsStore } from '../../stores/comments'
import { usePublishStore } from '../../stores/publish'
import { PANEL_WIDTHS, useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Publish: the section list on the left (Series joins it in a series), the section on the right.
// The section is in the URL (`?section=`), so links from the KDP checklist and Preview land on it.
// On a phone the list and the section take turns; short of room in a pane, the list folds into a
// button that shows it over the section, as the World's outline does.
// The project group holds the book's own settings too (how Write shows it, labels and statuses,
// structure, grammar), kept with the book so co-writers share them; You holds only the writer's.
// Readers have a group of their own between the two: Feedback (reviews and beta reads, before the
// book is out) and Copies to give (the finished book), then two quieter rows that lead to the
// people in You (the reader list, the pen name's author page). Books in Publish, people in You.
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const workspace = useWorkspaceStore()
const ui = useUiStore()
usePublishStore()
const comments = useCommentsStore()
void comments.pull()
const { news, markSeen } = useReaderNews()
// Something new in the book's template marks Book, as Feedback is marked (docs/templates/README.md,
// “What's new”).
const { news: templateNews } = useWhatsNew()

const BOOK = ['details', 'cover', 'export', 'kdp', 'aiReport', 'authorship', 'translate'] as const
const READERS = ['feedback', 'copies'] as const
/** Rows of the Readers group that open You, not a Publish page. */
const OUT = ['readerList', 'authorPage'] as const
/** Sections renamed since: old links (the KDP checklist, the CLI's docs, bookmarks) still land. */
const RENAMED: Record<string, string> = { review: 'feedback' }
const PROJECT = [
  'book',
  'templates',
  'notebook',
  'goals',
  'coauthors',
  'writing',
  'storyTime',
  'labels',
  'structure',
  'grammar',
  'ai',
  'storage',
  'trash',
] as const
const timelineOn = computed(() => {
  void workspace.version
  const v = workspace.vault
  return !v || extensionsOn(v.project, v.series).includes('timeline')
})
/**
 * A Carnet's settings (docs/specs/2026-12-06-carnet.md): this lens with only what a Carnet has, in
 * one group. Nothing to publish, no readers, none of a book's own settings.
 */
const CARNET = ['details', 'notebook', 'grammar', 'ai', 'coauthors', 'storage', 'trash'] as const
const carnet = computed(() => {
  void workspace.version
  return !!workspace.vault?.isCarnet
})
const groups = computed(() =>
  carnet.value
    ? [
        {
          title: workspace.vault?.project.title ?? t('carnet.name'),
          hint: t('carnet.settings.hint'),
          home: true,
          items: CARNET.map((s) => ({ id: s, label: t(`carnet.settings.sections.${s}`) })),
        },
      ]
    : bookGroups.value,
)
const bookGroups = computed(() => [
  {
    title: workspace.vault?.project.title ?? t('publish.groupHints.book'),
    hint: t('publish.groupHints.book'),
    home: true,
    items: [...BOOK, ...(workspace.series ? (['series'] as const) : [])].map((s) => ({
      id: s,
      label: t(`publish.sections.${s}`),
    })),
  },
  {
    title: t('publish.groups.readers'),
    hint: t('publish.groupHints.readers'),
    items: [
      ...READERS.map((s) => ({
        id: s,
        label: t(`publish.sections.${s}`),
        count: news.value[s],
        countLabel: t(`publish.readerNews.${s}`, { n: news.value[s] }, news.value[s]),
      })),
      ...OUT.map((s) => ({ id: s, label: t(`publish.sections.${s}`), external: true })),
    ],
  },
  {
    title: t('publish.groups.project'),
    hint: t('publish.groupHints.project'),
    // Story time comes with the Timeline extension (Settings › Notebook).
    items: PROJECT.filter((s) => s !== 'storyTime' || timelineOn.value).map((s) => {
      const count = s === 'book' ? (templateNews.value?.items.length ?? 0) : 0
      return {
        id: s,
        label: t(`publish.sections.${s}`),
        ...(count ? { count, countLabel: t('templates.whatsNew.count', { n: count }, count) } : {}),
      }
    }),
  },
])
const ids = computed<string[]>(() => groups.value.flatMap((g) => g.items.map((i) => i.id)))
const section = computed(() => {
  const asked = typeof route.query.section === 'string' ? route.query.section : ''
  const s = RENAMED[asked] ?? asked
  return ids.value.includes(s) && !(OUT as readonly string[]).includes(s) ? s : 'details'
})
// On Feedback or Copies to give, what readers sent is seen, also when more arrives meanwhile.
watch(
  [section, news],
  ([s]) => {
    if ((READERS as readonly string[]).includes(s)) markSeen(s as ReaderPage)
  },
  { immediate: true },
)
// The section scrolls on its own, so a new section starts at the top.
const body = ref<HTMLElement>()
watch(section, () => body.value?.scrollTo({ top: 0 }))
function go(id: string) {
  if (id === 'readerList' || id === 'authorPage') return toYou(id)
  void router.replace({ query: { ...route.query, section: id } })
}
/** The reader list and the author page are the pen name's, in You: this book's pen name opens. */
function toYou(id: 'readerList' | 'authorPage') {
  const v = workspace.vault
  const penName = v ? authorOf(readPublish(v.project), v.project.language)?.penName : undefined
  void router.push({
    name: 'settings',
    params: { section: id === 'readerList' ? 'readers' : 'penNames' },
    query: {
      ...(penName ? { penName } : {}),
      ...(id === 'authorPage' && penName ? { tab: 'page' } : {}),
    },
  })
}
const phone = useMediaQuery('(max-width: 699px)')
const listing = computed(() => phone.value && typeof route.query.section !== 'string')
function toList() {
  const query = { ...route.query }
  delete query.section
  void router.replace({ query })
}
const root = ref<HTMLElement>()
const { width } = useElementSize(root)
const compact = computed(() => !phone.value && width.value > 0 && width.value < 640)
const showList = ref(false)
watch(section, () => (showList.value = false))
</script>

<template>
  <div ref="root" class="publish" :class="{ wide: section === 'export', compact }">
    <button
      v-if="compact"
      type="button"
      class="nav-fold"
      :aria-expanded="showList"
      :aria-label="t('shell.showList')"
      :title="t('shell.showList')"
      @click="showList = !showList"
    >
      <ListTree :size="16" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <SectionList
      v-if="phone ? listing : compact && showList"
      :class="{ 'nav-floating': compact }"
      :label="t(carnet ? 'carnet.settings.title' : 'lens.publish')"
      :groups="groups"
      :active="listing ? '' : section"
      @select="go"
      @keydown.escape="showList = false"
    />
    <!-- Beside the section the list is a column with a grip on its right edge, as World's outline. -->
    <div
      v-else-if="!phone && !compact"
      class="nav-col pane-edge-end"
      :style="{ '--nav-width': `${ui.panelWidth('publishNav')}px` }"
    >
      <SectionList
        class="list-fill"
        :label="t(carnet ? 'carnet.settings.title' : 'lens.publish')"
        :groups="groups"
        :active="section"
        @select="go"
      />
      <ResizeGrip
        side="end"
        :width="ui.panelWidth('publishNav')"
        :min="PANEL_WIDTHS.publishNav.min"
        :max="PANEL_WIDTHS.publishNav.max"
        :initial="PANEL_WIDTHS.publishNav.default"
        :label="t('panels.resizeList')"
        quiet
        data-testid="publish-list-grip"
        @update:width="ui.setPanelWidth('publishNav', $event)"
      />
    </div>
    <div
      v-if="!listing"
      ref="body"
      class="body page-in"
      :class="{ ships: ['details', 'cover', 'kdp'].includes(section) }"
    >
      <button v-if="phone" type="button" class="nav-back" @click="toList">
        <ChevronLeft :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('shell.backToList') }}
      </button>
      <div v-if="carnet && section === 'details'" class="settings-page"><CarnetDetails /></div>
      <PublishDetails v-else-if="section === 'details'" @go="go" />
      <PublishCover v-else-if="section === 'cover'" />
      <PublishExport v-else-if="section === 'export'" />
      <PublishKdp v-else-if="section === 'kdp'" @go="go" />
      <PublishAiReport v-else-if="section === 'aiReport'" @go="go" />
      <PublishAuthorship v-else-if="section === 'authorship'" @go="go" />
      <PublishReview v-else-if="section === 'feedback'" mode="feedback" />
      <PublishReview v-else-if="section === 'copies'" mode="copies" />
      <PublishTranslate v-else-if="section === 'translate'" />
      <PublishSeries v-else-if="section === 'series'" />
      <PublishGoals v-else-if="section === 'goals'" />
      <PublishCoauthors v-else-if="section === 'coauthors'" />
      <section
        v-else-if="section === 'labels'"
        class="shiro-islands"
        :aria-label="t('publish.sections.labels')"
      >
        <section
          v-for="kind in ['label', 'status', 'keyword'] as const"
          :key="kind"
          class="shiro-island"
        >
          <h3 class="t-section-title">
            {{ t(`values.${kind === 'status' ? 'statuses' : `${kind}s`}`) }}
          </h3>
          <ValuesEditor :kind="kind" />
        </section>
        <section class="shiro-island">
          <h3 class="t-section-title">{{ t('properties.title') }}</h3>
          <PropertiesEditor />
        </section>
      </section>
      <div v-else-if="section === 'structure'" class="settings-page"><StructurePage /></div>
      <div v-else-if="section === 'grammar'" class="settings-page"><GrammarSettings /></div>
      <div v-else-if="section === 'writing'" class="settings-page"><WritingPage /></div>
      <div v-else-if="section === 'book'" class="settings-page"><BookPage /></div>
      <div v-else-if="section === 'templates'" class="settings-page"><TemplatesPage /></div>
      <div v-else-if="section === 'notebook'" class="settings-page"><NotebookPage /></div>
      <div v-else-if="section === 'storyTime'" class="settings-page"><StoryTimePage /></div>
      <PublishAi v-else-if="section === 'ai'" />
      <PublishTrash v-else-if="section === 'trash'" />
      <PublishStorage v-else />
    </div>
  </div>
</template>

<style scoped>
/* The section list and the section scroll apart, so the list stays put. */
.publish {
  position: relative;
  flex: 1;
  display: flex;
  gap: 28px;
  min-height: 0;
  padding-left: var(--nav-inset);
}
/* The column holds the list and its grip; the list scrolls inside, as wide as the grip leaves it. */
.nav-col {
  position: relative;
  flex: 0 0 var(--nav-width);
  width: var(--nav-width);
  display: flex;
  min-height: 0;
}
.nav-col > .list-fill {
  flex: 1;
  min-width: 0;
  padding: 20px 12px 40px 0;
  overflow-y: auto;
}
.publish > .sections.nav-floating {
  padding: 10px 8px;
}
.compact {
  padding-left: 52px;
}
.body {
  flex: 1;
  min-width: 0;
  padding: 20px 40px 40px 0;
  overflow: auto;
  container: publish-body / inline-size;
}
/* The header floats over the sheet's top right corner, so the list and the page start at the top.
   Preview and Export EPUB sit beside the page (720px wide) while there is room for them; short of
   it, the page steps down below them. Export keeps clear of them on its own. */
@container publish-body (max-width: 980px) {
  .ships > .pub {
    padding-top: calc(var(--sheet-header-h) - 20px);
  }
}
@media (max-width: 699px) {
  .publish {
    flex-direction: column;
    gap: 16px;
    padding: 16px;
    overflow: auto;
  }
  .publish > .sections {
    flex: none;
    padding: 0;
    overflow: visible;
  }
  .body {
    padding: 0;
    overflow: visible;
  }
}
</style>
