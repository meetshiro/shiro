<script setup lang="ts">
import {
  calendarSource,
  daysInYear,
  eraOf,
  formatDate,
  parseCalendar,
  readCalendarSource,
  type Entry,
} from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'
import CalendarMonths from './CalendarMonths.vue'

// A calendar entry (docs/analysis 18.1): what the calendar is, read back from its rules, and the
// rules themselves as front matter to edit. Shiro names what it cannot read. Its months show the
// World's events and, on the book's calendar, the book's scenes (CalendarMonths).
const props = defineProps<{ entry: Entry; editable: boolean }>()
const { t } = useI18n()
const w = useWorld()
const router = useRouter()
const workspace = useWorkspaceStore()
function openScene(id: string) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}

const parsed = computed(() => parseCalendar(props.entry.data, props.entry.name, props.entry.id))
const c = computed(() => parsed.value.calendar)

const summary = computed(() => {
  const cal = c.value
  if (!cal || !cal.months.length) return []
  const normal = daysInYear(cal, 1)
  const leap = cal.leap ? Math.max(...[1, 2, 3, 4].map((y) => daysInYear(cal, y))) : normal
  const lines = [
    t('world.calendar.year', { months: cal.months.length, days: normal }, cal.months.length),
  ]
  if (leap !== normal) lines.push(t('world.calendar.leap', { days: leap }))
  if (cal.week.length) lines.push(t('world.calendar.week', { days: cal.week.join(', ') }))
  if (cal.hours !== 24 || cal.minutes !== 60)
    lines.push(t('world.calendar.day', { hours: cal.hours, minutes: cal.minutes }))
  if (cal.eras.length)
    lines.push(t('world.calendar.eras', { eras: cal.eras.map((e) => e.name).join(', ') }))
  if (cal.moons.length)
    lines.push(
      t(
        'world.calendar.moons',
        {
          moons: cal.moons
            .map((m) => t('world.calendar.moon', { name: m.name, days: m.cycle }))
            .join(', '),
        },
        cal.moons.length,
      ),
    )
  if (cal.seasons.length)
    lines.push(t('world.calendar.seasons', { seasons: cal.seasons.map((s) => s.name).join(', ') }))
  const first = { year: 1, month: 0, day: 1 }
  lines.push(
    t('world.calendar.first', {
      date: formatDate(cal, first),
      era: eraOf(cal, 1).era?.name ?? '',
    }),
  )
  return lines
})

const source = ref('')
const error = ref('')
const saved = ref('')
watch(
  () => props.entry,
  (e) => {
    source.value = calendarSource(e.data)
    error.value = ''
  },
  { immediate: true },
)
async function save() {
  const patch = readCalendarSource(source.value)
  if (!patch) {
    error.value = t('world.calendar.unreadable')
    return
  }
  error.value = ''
  await w.update(props.entry.id, patch)
  saved.value = t('world.calendar.saved')
}
</script>

<template>
  <section class="calendar" :aria-label="t('world.calendar.title')" data-testid="calendar-details">
    <h2 class="title">{{ t('world.calendar.title') }}</h2>
    <ul v-if="summary.length" class="summary" data-testid="calendar-summary">
      <li v-for="l in summary" :key="l">{{ l }}</li>
    </ul>
    <CalendarMonths v-if="c && !c.engine && c.months.length" :calendar="c" @open="openScene" />
    <ul v-if="parsed.problems.length" class="problems" role="alert" data-testid="calendar-problems">
      <li v-for="p in parsed.problems" :key="p">{{ p }}</li>
    </ul>
    <label class="source">
      <span>{{ t('world.calendar.rules') }}</span>
      <textarea
        v-model="source"
        spellcheck="false"
        rows="14"
        :readonly="!editable"
        data-testid="calendar-source"
      />
    </label>
    <p class="hint">{{ t('world.calendar.hint') }}</p>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
    <div v-if="editable" class="actions">
      <button type="button" class="shiro-button primary" data-testid="calendar-save" @click="save">
        {{ t('world.calendar.save') }}
      </button>
    </div>
    <p class="sr-only" role="status">{{ saved }}</p>
  </section>
</template>

<style scoped>
.calendar {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.title {
  margin: 0;
  font: var(--type-section-title);
  color: var(--ink);
}
.summary,
.problems {
  margin: 0;
  padding-left: 18px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.problems,
.err {
  color: var(--danger);
}
.source {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
textarea {
  padding: 8px 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: 13px/1.5 var(--font-mono);
  resize: vertical;
}
textarea:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.hint,
.err {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  justify-content: flex-end;
}
</style>
