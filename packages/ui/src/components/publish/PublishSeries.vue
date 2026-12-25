<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  EXTENSIONS,
  GENRES,
  isExtensionId,
  localDay,
  type ExtensionId,
  type Release,
  type ReleaseStatus,
  type SeriesFile,
} from '@shiro/core'
import { ArrowDown, ArrowUp } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePenNamesStore } from '../../stores/pennames'
import { useWorkspaceStore } from '../../stores/workspace'

// Publish › Series (board AppPublish): reading order with release month and status, the in-world
// chronology, back matter every book carries, and the series name and numbering. Changes apply to
// every book in the series.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const file = computed(() => workspace.series?.file ?? null)
const books = computed(() => workspace.series?.members.filter((m) => m.kind === 'book') ?? [])
const order = ref<'reading' | 'chronology'>('reading')
const STATUSES: ReleaseStatus[] = ['planned', 'writing', 'editing', 'published']

/** Books in the order shown: reading order, or the chronology when one is set. */
const rows = computed(() => {
  const list = books.value.map((b, i) => ({ ...b, number: i + 1 }))
  if (order.value === 'reading') return list
  const chron = file.value?.chronology ?? []
  const at = (f: string) => {
    const i = chron.indexOf(f)
    return i < 0 ? chron.length + list.findIndex((b) => b.folder === f) : i
  }
  return [...list].sort((a, b) => at(a.folder) - at(b.folder))
})

function release(folder: string): Release {
  return file.value?.releases?.find((r) => r.folder === folder) ?? { folder }
}
function setRelease(folder: string, patch: Partial<Release>) {
  const list = (file.value?.releases ?? []).filter((r) => r.folder !== folder)
  const next = { ...release(folder), ...patch }
  if (!next.date) delete next.date
  void workspace.saveSeries({ releases: [...list, next] })
}
function setMonth(folder: string, month: string) {
  setRelease(folder, { date: month ? `${month}-01` : '' })
}
/** On track, Behind or Planned, from the release date and status. */
function health(folder: string): 'track' | 'behind' | 'planned' | 'published' {
  const r = release(folder)
  if (r.status === 'published') return 'published'
  if (!r.date || !r.status || r.status === 'planned') return 'planned'
  return r.date < localDay().slice(0, 7) ? 'behind' : 'track'
}
function move(folder: string, delta: number) {
  const list = rows.value.map((r) => r.folder)
  const i = list.indexOf(folder)
  const j = i + delta
  if (j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  void workspace.saveSeries({ chronology: list })
}

type Back = NonNullable<SeriesFile['backMatter']>
const back = computed<Back>(
  () => file.value?.backMatter ?? { alsoBy: true, readingOrder: true, teaser: false },
)
function toggle(key: 'alsoBy' | 'readingOrder' | 'newsletter') {
  void workspace.saveSeries({ backMatter: { ...back.value, [key]: !back.value[key] } })
}
// The series' pen name (docs/pen-names): every book takes it, unless it chose its own.
const penNames = usePenNamesStore()
const differ = ref<{ id: string; title: string; penName: string }[]>([])
async function refreshDiffer() {
  differ.value = await penNames.seriesDiffer()
}
onMounted(() => void refreshDiffer())
watch(
  () => file.value?.penName,
  () => void refreshDiffer(),
)
const busy = ref(false)
async function setPenName(value: string) {
  const id = value || null
  busy.value = true
  try {
    await workspace.saveSeries({ penName: id ?? undefined })
    differ.value = await penNames.applyToSeries(id)
  } finally {
    busy.value = false
  }
}
async function useSeries(id: string) {
  await penNames.useSeriesFor(id)
  await refreshDiffer()
}
const seriesPenName = computed(() => {
  const id = file.value?.penName
  return penNames.get(id)?.name ?? ''
})

function rename(e: Event) {
  const name = (e.target as HTMLInputElement).value.trim()
  if (name && name !== file.value?.name) void workspace.saveSeries({ name })
}

// Every book of the series (docs/book): its genre unless a book sets its own, and extensions each
// book has on. A book adds its own; one the series turned on stays on in every book.
const shared = computed<ExtensionId[]>(() =>
  Array.isArray(file.value?.extensions) ? file.value.extensions.filter(isExtensionId) : [],
)
function toggleShared(id: ExtensionId) {
  const next = shared.value.includes(id)
    ? shared.value.filter((x) => x !== id)
    : [...shared.value, id]
  void workspace.saveSeries({
    extensions: EXTENSIONS.map((e) => e.id).filter((x) => next.includes(x)),
  })
}
const setSeriesGenre = (g: string) => void workspace.saveSeries({ genre: g || undefined })
</script>

<template>
  <section v-if="file" class="pub series" :aria-label="t('publish.sections.series')">
    <p class="lede">{{ t('publish.series.lede') }}</p>
    <div class="shiro-islands">
      <section class="shiro-island">
        <div class="head">
          <h3 class="t-section-title">{{ t('publish.series.order') }}</h3>
          <div class="shiro-segmented" role="radiogroup" :aria-label="t('publish.series.order')">
            <button
              v-for="o in ['reading', 'chronology'] as const"
              :key="o"
              type="button"
              role="radio"
              :aria-checked="order === o"
              :class="{ on: order === o }"
              @click="order = o"
            >
              {{ t(`publish.series.${o}`) }}
            </button>
          </div>
        </div>
        <div v-for="(b, i) in rows" :key="b.folder" class="row" data-testid="reading-order-row">
          <span class="num mono-count">{{ b.number }}</span>
          <div class="what">
            <b class="serif">{{ b.title }}</b>
            <small v-if="b.id === workspace.currentId">{{ t('publish.series.thisBook') }}</small>
          </div>
          <template v-if="order === 'reading'">
            <input
              type="month"
              class="month"
              :value="release(b.folder).date?.slice(0, 7) ?? ''"
              :aria-label="t('publish.series.release', { title: b.title })"
              @change="setMonth(b.folder, ($event.target as HTMLInputElement).value)"
            />
            <ShiroSelect
              class="inline"
              :value="release(b.folder).status ?? 'planned'"
              :aria-label="t('publish.series.status', { title: b.title })"
              @change="
                setRelease(b.folder, {
                  status: $event as ReleaseStatus,
                })
              "
            >
              <option v-for="s in STATUSES" :key="s" :value="s">
                {{ t(`publish.series.statuses.${s}`) }}
              </option>
            </ShiroSelect>
            <span
              class="state"
              :class="{
                ok: health(b.folder) === 'track',
                todo: health(b.folder) === 'behind',
                optional: health(b.folder) === 'planned',
              }"
            >
              {{ t(`publish.series.health.${health(b.folder)}`) }}
            </span>
          </template>
          <template v-else>
            <button
              type="button"
              class="icon"
              :disabled="i === 0"
              :aria-label="t('publish.series.earlier', { title: b.title })"
              @click="move(b.folder, -1)"
            >
              <ArrowUp :size="16" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="icon"
              :disabled="i === rows.length - 1"
              :aria-label="t('publish.series.later', { title: b.title })"
              @click="move(b.folder, 1)"
            >
              <ArrowDown :size="16" aria-hidden="true" />
            </button>
          </template>
        </div>
      </section>

      <section class="shiro-island" data-testid="series-book-settings">
        <h3 class="t-section-title">{{ t('publish.series.everyBook') }}</h3>
        <div class="row">
          <div class="what">
            <b>{{ t('book.genre') }}</b>
            <small>{{ t('publish.series.genreHint') }}</small>
          </div>
          <ShiroSelect
            :value="file.genre ?? ''"
            :aria-label="t('book.genre')"
            @change="setSeriesGenre"
          >
            <option value="">{{ t('book.noGenre') }}</option>
            <option v-for="g in GENRES" :key="g.id" :value="g.id">
              {{ t(`book.genres.${g.id}`) }}
            </option>
          </ShiroSelect>
        </div>
        <div v-for="x in EXTENSIONS" :key="x.id" class="row">
          <div class="what">
            <b>{{ t(`world.extensions.${x.id}`) }}</b>
            <small>{{ t(`notebook.about.${x.id}`) }}</small>
          </div>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="shared.includes(x.id)"
            :aria-label="t(`world.extensions.${x.id}`)"
            :data-testid="`series-extension-${x.id}`"
            @click="toggleShared(x.id)"
          />
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.series.back') }}</h3>
        <div v-for="k in ['alsoBy', 'readingOrder', 'newsletter'] as const" :key="k" class="row">
          <div class="what">
            <b>{{ t(`publish.series.backItems.${k}`) }}</b>
            <small>{{ t(`publish.series.backHints.${k}`) }}</small>
          </div>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="!!back[k]"
            :aria-label="t(`publish.series.backItems.${k}`)"
            @click="toggle(k)"
          />
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.series.naming') }}</h3>
        <div class="grid">
          <label class="field">
            {{ t('publish.series.name') }}
            <input :value="file.name" @change="rename" />
          </label>
          <label class="field">
            {{ t('publish.series.numbering') }}
            <ShiroSelect
              :value="file.numbering ?? 'number'"
              @change="
                workspace.saveSeries({
                  numbering: $event as 'number' | 'none',
                })
              "
            >
              <option value="number">
                {{ t('publish.series.numbered', { name: file.name }) }}
              </option>
              <option value="none">{{ t('publish.series.unnumbered') }}</option>
            </ShiroSelect>
          </label>
          <div class="field wide pen" data-testid="series-pen-name">
            <label for="series-pen">{{ t('publish.series.penName') }}</label>
            <ShiroSelect
              id="series-pen"
              :value="file.penName ?? ''"
              :disabled="busy"
              data-testid="series-pen-select"
              @change="setPenName"
            >
              <option value="">{{ t('publish.series.penNone') }}</option>
              <option v-for="p in penNames.list" :key="p.id" :value="p.id">{{ p.name }}</option>
              <option
                v-if="file.penName && !penNames.get(file.penName)"
                :value="file.penName"
                disabled
              >
                {{ t('publish.series.penUnknown') }}
              </option>
            </ShiroSelect>
            <small>{{ t('publish.series.penHint') }}</small>
            <ul v-if="differ.length" class="differ">
              <li v-for="b in differ" :key="b.id">
                <span>{{
                  t('publish.series.penDiffers', { title: b.title, name: b.penName })
                }}</span>
                <button
                  v-if="seriesPenName"
                  type="button"
                  class="shiro-button"
                  @click="useSeries(b.id)"
                >
                  {{ t('publish.series.penUse', { name: seriesPenName }) }}
                </button>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 8px;
}
.head h3 {
  margin: 0;
}
.num {
  width: 20px;
  color: var(--ink-faint);
}
.row b.serif {
  font: var(--type-card-title);
}
.month {
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--lift);
  color: var(--ink);
  font: var(--type-ui-body);
}
.state {
  width: 76px;
  text-align: right;
}
.icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink);
}
.icon:hover:not(:disabled) {
  background: var(--hover);
}
.icon:disabled {
  opacity: 0.35;
}
@media (max-width: 899px) {
  .row {
    flex-wrap: wrap;
  }
}
.pen .shiro-select {
  min-height: 36px;
}
.pen small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.differ {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.differ li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
