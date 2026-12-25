<script setup lang="ts">
import { formatDate, parseCalendar, readTravel } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ShiroSelect from '../base/ShiroSelect.vue'
import { useProjectRole } from '../../composables/useProjectRole'
import { useWorld } from '../../composables/useWorld'
import { usePluginStoryStore } from '../../stores/pluginStory'
import { useWorkspaceStore } from '../../stores/workspace'

// Publish › Project › Story time (docs/analysis 18.2): the calendar the book's story times are
// read in. None reads ISO dates and `Day N`, as before; a calendar entry of the World reads its
// own formats first. In a series, one calendar can serve every book.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const w = useWorld()
const role = useProjectRole()
const editable = role.full

const calendars = computed(() => {
  void workspace.worldVersion
  return (workspace.world?.list() ?? []).filter((e) => e.kind === 'calendar')
})
const seriesValue = computed(() => {
  void workspace.version
  const c = workspace.vault?.series?.calendar
  return typeof c === 'string' ? c : ''
})
const own = computed(() => {
  void workspace.version
  return workspace.vault?.project.calendar ?? ''
})
const nameOf = (ref: string) => ref.replace(/^\[\[|\]\]$/g, '')
const current = computed(() => nameOf(own.value || seriesValue.value))
const forSeries = ref(!!seriesValue.value && !own.value)
const message = ref('')

async function pick(name: string) {
  const v = workspace.vault
  if (!v) return
  const link = name ? `[[${name}]]` : undefined
  if (forSeries.value && workspace.series) {
    await workspace.saveSeries({ calendar: link })
    if (v.project.calendar) await v.saveProject({ calendar: undefined })
  } else await v.saveProject({ calendar: link })
  workspace.touch()
  message.value = name ? t('publish.storyTime.saved', { name }) : t('publish.storyTime.none')
}
async function setForSeries(on: boolean) {
  forSeries.value = on
  if (current.value) await pick(current.value)
}

// Travel speeds (docs/analysis 19.2): per route mode, per day, in the maps' unit. They go where
// the calendar goes: the series' file when it serves every book, else the project's.
const seriesTravel = computed(() => {
  void workspace.version
  return readTravel(workspace.vault?.series?.travel)
})
const ownTravel = computed(() => {
  void workspace.version
  return readTravel(workspace.vault?.project.travel)
})
const speeds = computed(() =>
  Object.keys(ownTravel.value).length ? ownTravel.value : seriesTravel.value,
)
const newMode = ref('')
const newSpeed = ref<number | null>(null)
async function saveSpeeds(next: Record<string, number>) {
  const v = workspace.vault
  if (!v) return
  const travel = Object.keys(next).length ? next : undefined
  if (forSeries.value && workspace.series) {
    await workspace.saveSeries({ travel })
    if (v.project.travel) await v.saveProject({ travel: undefined })
  } else await v.saveProject({ travel })
  workspace.touch()
  message.value = t('publish.storyTime.speedsSaved')
}
function setSpeed(mode: string, raw: string) {
  const n = Number(raw.replace(',', '.'))
  const next = { ...speeds.value }
  if (Number.isFinite(n) && n > 0) next[mode] = n
  else delete next[mode]
  void saveSpeeds(next)
}
function addSpeed() {
  const mode = newMode.value.trim()
  const n = newSpeed.value
  if (!mode || !n || n <= 0) return
  void saveSpeeds({ ...speeds.value, [mode]: n })
  newMode.value = ''
  newSpeed.value = null
}

const problems = computed(() => {
  const e = calendars.value.find((x) => x.name === current.value)
  return e ? parseCalendar(e.data, e.name).problems : []
})
/** A date as the book now reads it: the first day of year 1, in the calendar's format. */
// Calendars that plugins offer (docs/analysis 20.2): added to the World as the writer's own
// entries, which they can then pick and edit.
const pluginStory = usePluginStoryStore()
const offered = computed(() =>
  pluginStory.calendarFiles.map((c) => ({
    ...c,
    added: calendars.value.some((e) => e.name === c.name),
  })),
)
async function addOffered(c: (typeof offered.value)[number]) {
  const e = await pluginStory.addCalendar(c)
  if (e) message.value = t('publish.storyTime.pluginAdded', { name: c.name })
}

const example = computed(() => {
  const c = workspace.calendar
  return c && c.months.length ? formatDate(c, { year: 1, month: 0, day: 1 }) : ''
})
</script>

<template>
  <div class="story-time" data-testid="story-time-settings">
    <p class="intro">{{ t('publish.storyTime.hint') }}</p>
    <label class="row">
      <span>
        <b>{{ t('publish.storyTime.calendar') }}</b>
        <small v-if="example">{{ t('publish.storyTime.example', { date: example }) }}</small>
        <small v-else>{{ t('publish.storyTime.isoHint') }}</small>
      </span>
      <ShiroSelect
        :model-value="current"
        :aria-label="t('publish.storyTime.calendar')"
        :disabled="!editable"
        @update:model-value="pick(String($event ?? ''))"
      >
        <option value="">{{ t('publish.storyTime.noCalendar') }}</option>
        <option v-for="c in calendars" :key="c.id" :value="c.name">{{ c.name }}</option>
      </ShiroSelect>
    </label>
    <label v-if="workspace.series" class="check">
      <input
        type="checkbox"
        :checked="forSeries"
        :disabled="!editable"
        @change="setForSeries(($event.target as HTMLInputElement).checked)"
      />
      {{ t('publish.storyTime.series', { name: workspace.series.file.name }) }}
    </label>
    <ul v-if="problems.length" class="problems" role="alert">
      <li v-for="p in problems" :key="p">{{ p }}</li>
    </ul>
    <p v-if="!calendars.length" class="intro">
      {{ t('publish.storyTime.noneYet') }}
      <button type="button" class="link" @click="w.create('calendar')">
        {{ t('publish.storyTime.make') }}
      </button>
    </p>
    <section
      v-if="offered.length"
      class="offered"
      data-testid="plugin-calendars"
      :aria-label="t('publish.storyTime.fromPlugins')"
    >
      <h3>{{ t('publish.storyTime.fromPlugins') }}</h3>
      <div v-for="c in offered" :key="c.plugin.id + c.file" class="speed">
        <span>{{ c.name }}</span>
        <small>{{ t('publish.storyTime.fromPlugin', { name: c.plugin.name }) }}</small>
        <button
          v-if="!c.added"
          type="button"
          class="shiro-button"
          :disabled="!editable"
          @click="addOffered(c)"
        >
          {{ t('publish.storyTime.addToWorld') }}
        </button>
        <small v-else>{{ t('publish.storyTime.inWorld') }}</small>
      </div>
    </section>
    <section class="speeds" data-testid="travel-speeds" :aria-label="t('publish.storyTime.speeds')">
      <h3>{{ t('publish.storyTime.speeds') }}</h3>
      <p class="intro">{{ t('publish.storyTime.speedsHint') }}</p>
      <label v-for="(n, mode) in speeds" :key="mode" class="speed">
        <span>{{ mode }}</span>
        <input
          type="number"
          min="0"
          step="any"
          :value="n"
          :disabled="!editable"
          :aria-label="t('publish.storyTime.speedOf', { mode })"
          @change="setSpeed(String(mode), ($event.target as HTMLInputElement).value)"
        />
        <small>{{ t('publish.storyTime.perDay') }}</small>
      </label>
      <form v-if="editable" class="speed" @submit.prevent="addSpeed">
        <input
          v-model="newMode"
          type="text"
          :aria-label="t('publish.storyTime.mode')"
          :placeholder="t('publish.storyTime.modeHint')"
        />
        <input
          v-model.number="newSpeed"
          type="number"
          min="0"
          step="any"
          :aria-label="t('publish.storyTime.speed')"
        />
        <button type="submit" class="shiro-button">{{ t('publish.storyTime.addSpeed') }}</button>
      </form>
    </section>
    <p class="sr-only" role="status">{{ message }}</p>
  </div>
</template>

<style scoped>
.story-time {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.intro {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.row span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row b {
  font: var(--type-ui-meta);
  font-weight: 500;
  color: var(--ink);
}
.row small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.problems {
  margin: 0;
  padding-left: 18px;
  font: var(--type-ui-body);
  color: var(--danger);
}
.offered,
.speeds {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
}
.offered h3,
.speeds h3 {
  margin: 0;
  color: var(--ink);
}
.speed {
  display: grid;
  grid-template-columns: 140px 120px 1fr;
  gap: 12px;
  align-items: center;
  font: var(--type-ui-body);
  color: var(--ink);
}
.speed small {
  color: var(--ink-muted);
}
.speed input {
  padding: 4px 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.speed input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
