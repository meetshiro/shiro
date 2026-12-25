<script setup lang="ts">
import { CalendarClock, Fingerprint, ImagePlus, WholeWord } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import InlineValue from '../base/InlineValue.vue'
import { useForecast } from '../../composables/useForecast'
import { usePublishStore } from '../../stores/publish'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'
import BookProcess from './BookProcess.vue'

// The book's first page in the panel (the book as an object): its cover beside its name, subtitle,
// author and series, the back-cover description, then how far the writing is (the words against
// the target, the forecast, and with a book structure one track per part, sized by the share of
// the book it should hold), then the book's process. Each detail is the one Publish › Details
// keeps, edited where it sits; what needs more room opens Publish.
const props = defineProps<{
  /** "94%" typed by the writer, from the text on the sheet; empty when not recorded. */
  typed: string
}>()
const emit = defineEmits<{ authorship: [] }>()
const { t, n, d } = useI18n()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
const router = useRouter()

function publish(section: string) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
    query: { section },
  })
}

const picker = ref<HTMLInputElement>()
async function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await pub.setCover(file)
}

const author = computed(() => pub.author.name)
const seriesLine = computed(() =>
  pub.series
    ? pub.series.number
      ? t('bookPage.seriesNumber', { name: pub.series.name, n: pub.series.number })
      : pub.series.name
    : '',
)

const words = computed(() => {
  void workspace.version
  return workspace.vault?.words ?? 0
})
const target = computed(() => workspace.goals.target ?? 0)
function saveTarget(v: string) {
  const k = Number.parseInt(v.replace(/\D/g, ''), 10)
  const next = { ...workspace.goals, target: Number.isFinite(k) && k > 0 ? k : undefined }
  if (!next.target) delete next.target
  void workspace.setGoals(next)
}
const percent = computed(() =>
  target.value ? Math.min(100, Math.round((100 * words.value) / target.value)) : 0,
)
const fc = useForecast()
// A part is measured against its share of the target, or without one, by the scenes started in it.
const structures = useStructuresStore()
const parts = computed(() =>
  (structures.progress?.parts ?? []).map((x) => {
    const pc = Math.round(x.done * 100)
    const state =
      pc >= 100
        ? t('progress.done')
        : pc === 0
          ? t('progress.notStarted')
          : x.empty
            ? t('progress.partEmpty', { percent: pc, n: x.empty }, x.empty)
            : t('progress.part', { percent: pc })
    return { ...x, pc, state, label: `${x.name}: ${state}` }
  }),
)
const deadline = computed(() => workspace.goals.deadline ?? '')
const deadlineLine = computed(() =>
  deadline.value ? d(new Date(`${deadline.value}T12:00:00`), 'dayMonth') : '',
)
</script>

<template>
  <div class="jacket-page" data-testid="book-page">
    <div class="jacket">
      <button
        type="button"
        class="cover shiro-image-slot"
        :class="{ 'shiro-image-empty': !pub.cover }"
        :aria-label="pub.cover ? t('bookPage.coverOpen') : t('bookPage.coverAdd')"
        :title="pub.cover ? t('bookPage.coverOpen') : t('bookPage.coverAdd')"
        data-testid="book-cover"
        @click="pub.cover ? publish('cover') : picker?.click()"
      >
        <img
          v-if="pub.cover"
          :src="pub.cover.url"
          :alt="t('publish.cover.alt', { title: workspace.vault?.project.title ?? '' })"
        />
        <template v-else>
          <ImagePlus class="mark" :size="20" :stroke-width="1.5" aria-hidden="true" />
          <span class="none">{{ t('bookPage.cover') }}</span>
        </template>
      </button>
      <input
        ref="picker"
        type="file"
        accept="image/jpeg,image/png"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        @change="onPick"
      />
      <div class="facts">
        <InlineValue
          class="name"
          :value="workspace.vault?.project.title ?? ''"
          :label="t('publish.details.title')"
          :placeholder="t('publish.details.addTitle')"
          data-testid="book-name"
          @save="(v) => v && pub.saveProject({ title: v })"
        />
        <InlineValue
          class="subtitle"
          :value="pub.info.subtitle ?? ''"
          :label="t('publish.details.subtitle')"
          :placeholder="t('publish.details.addSubtitle')"
          data-testid="book-subtitle"
          @save="(v) => pub.saveInfo({ subtitle: v || undefined })"
        />
        <button
          type="button"
          class="line"
          :class="{ empty: !author }"
          data-testid="book-author"
          @click="publish('details')"
        >
          {{ author ? t('bookPage.by', { name: author }) : t('bookPage.addAuthor') }}
        </button>
        <button
          v-if="seriesLine"
          type="button"
          class="line"
          data-testid="book-series"
          @click="publish('series')"
        >
          {{ seriesLine }}
        </button>
      </div>
    </div>

    <InlineValue
      class="blurb"
      multiline
      :value="pub.info.description ?? ''"
      :label="t('bookPage.description')"
      :placeholder="t('bookPage.addDescription')"
      data-testid="book-description"
      @save="(v) => pub.saveInfo({ description: v || undefined })"
    />

    <section class="group" :aria-label="t('bookPage.writing')">
      <h3 class="ghead">{{ t('bookPage.writing') }}</h3>
      <div class="row" data-testid="book-words">
        <span class="lbl"
          ><WholeWord :size="16" :stroke-width="1.7" aria-hidden="true" />{{
            t('bookPage.words')
          }}</span
        >
        <span class="words">
          <span class="count">{{ n(words) }}</span>
          <template v-if="target">
            <span class="faint">/</span>
            <InlineValue
              class="target"
              numeric
              :value="String(target)"
              :shown="n(target)"
              :label="t('bookPage.target')"
              data-testid="book-target"
              @save="saveTarget"
            />
            <span class="faint">{{ t('progress.percent', { n: percent }) }}</span>
          </template>
          <span
            v-if="fc.status.value"
            class="status"
            :class="fc.status.value"
            :title="fc.line.value"
            data-testid="book-forecast"
            >{{ fc.statusText.value }}</span
          >
        </span>
      </div>
      <span v-if="target" class="track" aria-hidden="true"
        ><i :style="{ width: `${percent}%` }"
      /></span>
      <div v-if="parts.length" class="parts" data-testid="book-parts">
        <div
          v-for="x in parts"
          :key="x.name"
          class="part"
          :style="{ flexGrow: Math.max(1, x.planned) }"
          data-testid="book-part"
        >
          <span
            class="ptrack"
            role="progressbar"
            :aria-label="x.label"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="x.pc"
          >
            <i :style="{ width: `${x.pc}%` }" />
          </span>
          <span class="pname" :title="x.label"
            ><b>{{ x.name }}</b
            ><span>{{ x.state }}</span></span
          >
        </div>
      </div>
      <div v-if="deadline" class="row">
        <span class="lbl"
          ><CalendarClock :size="16" :stroke-width="1.7" aria-hidden="true" />{{
            t('bookPage.deadline')
          }}</span
        >
        <button type="button" class="val" data-testid="book-deadline" @click="publish('goals')">
          {{ deadlineLine
          }}<span v-if="workspace.dailyGoal" class="faint">
            · {{ t('bookPage.aDay', { n: n(workspace.dailyGoal) }) }}</span
          >
        </button>
      </div>
      <div v-if="typed" class="row">
        <span class="lbl"
          ><Fingerprint :size="16" :stroke-width="1.7" aria-hidden="true" />{{
            t('bookPage.typed')
          }}</span
        >
        <button type="button" class="val" data-testid="book-typed" @click="emit('authorship')">
          {{ props.typed }}
        </button>
      </div>
    </section>

    <BookProcess />
  </div>
</template>

<style scoped>
.jacket-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
  padding: var(--space-3) var(--space-4) var(--space-2);
}
.jacket {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}
/* Drawn as the Publish cover is (.shiro-image-slot): a lifted card, or empty, a faint dashed edge. */
.cover {
  width: 88px;
  aspect-ratio: 2 / 3;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  cursor: pointer;
  --image-slot-inset: 5px;
}
.cover.shiro-image-empty {
  gap: 4px;
  padding: 8px;
}
.cover.shiro-image-empty .mark {
  margin-bottom: 0;
}
.cover.shiro-image-empty .none {
  font: var(--type-ui-meta);
}
.cover:focus-visible,
.line:focus-visible,
.val:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* Empty, its dashed edge turns to the focus colour instead. */
.cover.shiro-image-empty:focus-visible {
  outline: none;
}
.facts {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  padding-top: 2px;
}
.name {
  align-self: stretch;
  font: var(--type-book-title);
  letter-spacing: -0.01em;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.subtitle {
  align-self: stretch;
  font: var(--type-ui-body);
  color: var(--ink);
}
.line,
.val {
  max-width: 100%;
  min-height: 28px;
  margin: 0 -8px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-align: start;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.val {
  margin: 0 0 0 -8px;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.line.empty {
  color: var(--ink-faint);
}
.line:hover,
.val:hover {
  background: var(--hover);
}
.blurb {
  font: var(--type-ui-body);
  line-height: 22px;
}
.group {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.ghead {
  margin: 0;
  padding: var(--space-2) 0 var(--space-1);
  color: var(--ink-muted);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 44%) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.words {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  min-width: 0;
  font: var(--type-ui-body);
  font-variant-numeric: tabular-nums;
}
.words .count,
.words .target {
  flex: none;
  white-space: nowrap;
}
.faint {
  color: var(--ink-faint);
}
.track {
  display: block;
  height: 4px;
  margin: 0 0 var(--space-1) calc(44% + var(--space-2));
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--line-strong);
}
.track i {
  display: block;
  height: 100%;
  background: var(--ink-muted);
}
.status {
  margin-inline-start: auto;
  padding: 1px 8px;
  border: 1px solid currentColor;
  border-radius: var(--radius-pill);
  font-size: 12px;
  line-height: 16px;
  white-space: nowrap;
}
.status.ahead {
  color: var(--success);
}
.status.behind {
  color: var(--warning);
}
/* The book structure's parts, each as wide as its share of the book. */
.parts {
  display: flex;
  gap: 4px;
  padding-top: var(--space-1);
}
.part {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-basis: 0;
  min-width: 0;
}
.ptrack {
  display: block;
  height: 4px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--line-strong);
}
.ptrack i {
  display: block;
  height: 100%;
  background: var(--ink-muted);
}
.pname {
  display: flex;
  flex-direction: column;
  font: var(--type-ui-body);
  font-size: 12px;
  line-height: 14px;
  color: var(--ink-faint);
  white-space: nowrap;
  overflow: hidden;
}
.pname b,
.pname span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.pname b {
  font-weight: 500;
  color: var(--ink);
}
</style>
