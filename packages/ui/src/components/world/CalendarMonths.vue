<script setup lang="ts">
import {
  dateOfDay,
  dayIndex,
  daysInMonth,
  eraOf,
  formatStoryTime,
  minutesPerDay,
  moonOn,
  parseStoryTime,
  seasonOf,
  sceneInfo,
  storyTimes,
  UNIX_EPOCH_DAY,
  weekdayIndex,
  type Calendar,
  type MoonPhase,
  type StoryTime,
} from '@shiro/core'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// A calendar entry's months (docs/analysis 18.2): a month of the calendar with the World's events
// on their days, each moon's phase in the corner of a day, and seasons as bands; when it is the
// book's calendar, the book's scenes too. The year strip above zooms out to every month of the
// year. It is the World's page of the calendar: the Board's Timeline shows the scenes in story
// order, from their properties alone (docs/board, Timeline). With `iso`, the calendar is the
// Gregorian one standing for ISO dates, in the Calendars folder of a book that has no calendar.
const props = defineProps<{ calendar: Calendar; iso?: boolean }>()
const emit = defineEmits<{ open: [id: string] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const cal = computed<Calendar>(() => props.calendar)
/** Scenes are dated in the book's calendar: shown only on that calendar's page, or with `iso`. */
const own = computed(() =>
  workspace.calendar && workspace.calendar.id === props.calendar.id ? workspace.calendar : null,
)
const withScenes = computed(() => props.iso || !!own.value)
/** The calendar story times are read in: none for ISO dates. */
const reads = computed(() => (props.iso ? null : cal.value))

/** The day index of a story time in the calendar shown, or null for `Day N`. */
function dayOf(st: StoryTime): number | null {
  if (st.kind === 'calendar' && reads.value)
    return Math.floor(st.start / minutesPerDay(reads.value))
  if (st.kind === 'date' && props.iso) return Math.floor(st.start / 1440) + UNIX_EPOCH_DAY
  return null
}

interface Placed {
  id: string
  title: string
  n: number
  day: number
  time: string
  kind: 'scene' | 'event'
}

const placed = computed<Placed[]>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  const language = v?.project.language ?? 'en'
  const out: Placed[] = []
  const scenes = v && withScenes.value ? v.scenes() : []
  const times = storyTimes(
    scenes.map((s) => sceneInfo(s).storyTime),
    reads.value,
  )
  scenes.forEach((s, i) => {
    const st = times[i]
    if (!st) return
    const day = dayOf(st)
    if (day === null) return
    out.push({
      id: s.id,
      title: s.title || t('write.untitled'),
      n: i + 1,
      day,
      time: formatStoryTime(st, language, reads.value),
      kind: 'scene',
    })
  })
  // Events of the World with a date in the calendar.
  for (const e of workspace.world?.list() ?? []) {
    if (e.kind !== 'event' || typeof e.data.date !== 'string') continue
    const st = parseStoryTime(e.data.date, { calendar: reads.value })
    const day = st && dayOf(st)
    if (day === null || day === undefined) continue
    out.push({
      id: e.id,
      title: e.name,
      n: 0,
      day,
      time: formatStoryTime(st!, language, reads.value),
      kind: 'event',
    })
  }
  return out
})

const unplacedDays = computed(() => {
  const v = workspace.vault
  if (!v || !withScenes.value) return 0
  return v
    .scenes()
    .filter(
      (s) => parseStoryTime(sceneInfo(s).storyTime, { calendar: reads.value })?.kind === 'day',
    ).length
})

// ---------------------------------------------------------------- the month shown

const shown = ref<{ year: number; month: number } | null>(null)
watch(
  () => [cal.value, placed.value.length] as const,
  () => {
    if (shown.value && shown.value.month < cal.value.months.length) return
    const first = placed.value.filter((p) => p.kind === 'scene').sort((a, b) => a.day - b.day)[0]
    const d = first ? dateOfDay(cal.value, first.day) : { year: 1, month: 0 }
    shown.value = { year: d.year, month: d.month }
  },
  { immediate: true },
)

function step(by: number) {
  const s = shown.value
  if (!s) return
  let month = s.month + by
  let year = s.year
  const n = cal.value.months.length
  while (month < 0) {
    month += n
    year--
  }
  while (month >= n) {
    month -= n
    year++
  }
  shown.value = { year, month }
}

const yearLabel = (year: number) => {
  const e = eraOf(cal.value, year)
  return e.era ? `${e.year} ${e.era.short}` : String(e.year)
}
const title = computed(() => {
  const s = shown.value
  if (!s) return ''
  return `${cal.value.months[s.month]?.name ?? ''} ${yearLabel(s.year)}`
})

const weekLength = computed(() => cal.value.week.length || 7)
const weekNames = computed(() =>
  cal.value.week.length
    ? cal.value.week
    : Array.from({ length: 7 }, (_, i) => t('world.calendarMonths.weekday', { n: i + 1 })),
)

interface Cell {
  day: number
  index: number
  items: Placed[]
  moons: { name: string; phase: MoonPhase; age: number; lit: number }[]
  season: { name: string; n: number; starts: boolean } | null
}

const weeks = computed<(Cell | null)[][]>(() => {
  const s = shown.value
  const c = cal.value
  if (!s || !c.months.length) return []
  const first = dayIndex(c, { year: s.year, month: s.month, day: 1 })
  if (first === null) return []
  const count = daysInMonth(c, s.year, s.month)
  const lead = c.week.length ? weekdayIndex(c, first) : 0
  const cells: (Cell | null)[] = Array.from({ length: lead }, () => null)
  const byDay = new Map<number, Placed[]>()
  for (const p of placed.value) byDay.set(p.day, [...(byDay.get(p.day) ?? []), p])
  const seasonNames = c.seasons.map((x) => x.name)
  for (let d = 1; d <= count; d++) {
    const index = first + d - 1
    const se = seasonOf(c, { year: s.year, month: s.month, day: d })
    const prev = d > 1 ? seasonOf(c, { year: s.year, month: s.month, day: d - 1 }) : null
    cells.push({
      day: d,
      index,
      items: (byDay.get(index) ?? []).sort((a, b) => a.n - b.n),
      moons: c.moons.map((m) => ({ name: m.name, ...moonOn(m, index) })),
      season: se
        ? {
            name: se.name,
            n: seasonNames.indexOf(se.name),
            starts: d === 1 || prev?.name !== se.name,
          }
        : null,
    })
  }
  while (cells.length % weekLength.value) cells.push(null)
  const out: (Cell | null)[][] = []
  for (let i = 0; i < cells.length; i += weekLength.value)
    out.push(cells.slice(i, i + weekLength.value))
  return out
})

/** Every month of the year shown, with how many scenes fall in it. */
const strip = computed(() => {
  const s = shown.value
  const c = cal.value
  if (!s) return []
  return c.months.map((m, i) => {
    const a = dayIndex(c, { year: s.year, month: i, day: 1 }) ?? 0
    const b = a + daysInMonth(c, s.year, i)
    return {
      i,
      name: m.short ?? m.name,
      full: m.name,
      n: placed.value.filter((p) => p.kind === 'scene' && p.day >= a && p.day < b).length,
    }
  })
})

const phaseName = (p: MoonPhase) => t(`world.calendarMonths.phases.${p}`)

/** The lit part of a moon of radius r, as an SVG path; full and new are drawn as circles. */
function moonPath(age: number, lit: number, r = 5): string {
  if (lit >= 0.98 || lit <= 0.02) return ''
  const rx = Math.abs(2 * lit - 1) * r
  const waxing = age > 0.5
  const gibbous = lit > 0.5
  // Waxing is lit on the right, waning on the left, as seen from the north.
  const outer = waxing ? 1 : 0
  const term = waxing ? (gibbous ? 1 : 0) : gibbous ? 0 : 1
  return `M 0 ${-r} A ${r} ${r} 0 0 ${outer} 0 ${r} A ${rx} ${r} 0 0 ${term} 0 ${-r} Z`
}
</script>

<template>
  <section class="cal" :aria-label="t('world.calendarMonths.title')" data-testid="calendar-view">
    <template v-if="cal.months.length">
      <div class="head">
        <button
          type="button"
          class="icon"
          :aria-label="t('world.calendarMonths.previous')"
          data-testid="calendar-previous"
          @click="step(-1)"
        >
          <ChevronLeft :size="16" aria-hidden="true" />
        </button>
        <h3 class="month" data-testid="calendar-month" aria-live="polite">{{ title }}</h3>
        <button
          type="button"
          class="icon"
          :aria-label="t('world.calendarMonths.next')"
          data-testid="calendar-next"
          @click="step(1)"
        >
          <ChevronRight :size="16" aria-hidden="true" />
        </button>
        <span class="spacer" />
        <span class="name">{{ cal.name }}</span>
      </div>
      <nav
        class="strip"
        :aria-label="t('world.calendarMonths.year', { year: shown ? yearLabel(shown.year) : '' })"
      >
        <button
          type="button"
          class="icon"
          :aria-label="t('world.calendarMonths.previousYear')"
          @click="step(-cal.months.length)"
        >
          <ChevronLeft :size="14" aria-hidden="true" />
        </button>
        <button
          v-for="m in strip"
          :key="m.i"
          type="button"
          class="strip-month"
          :class="{ on: shown?.month === m.i }"
          :aria-current="shown?.month === m.i ? 'true' : undefined"
          :aria-label="t('world.calendarMonths.monthScenes', { month: m.full, n: m.n }, m.n)"
          @click="shown && (shown = { year: shown.year, month: m.i })"
        >
          <span>{{ m.name }}</span>
          <span class="bar" :style="{ '--n': Math.min(m.n, 8) }" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="icon"
          :aria-label="t('world.calendarMonths.nextYear')"
          @click="step(cal.months.length)"
        >
          <ChevronRight :size="14" aria-hidden="true" />
        </button>
      </nav>
      <table class="month-grid" :aria-label="title">
        <thead>
          <tr>
            <th v-for="w in weekNames" :key="w" scope="col">{{ w }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(week, wi) in weeks" :key="wi">
            <td
              v-for="(c, ci) in week"
              :key="ci"
              :class="{ empty: !c, [`season-${(c?.season?.n ?? 0) % 8}`]: !!c?.season }"
              :data-day="c?.day"
              :data-testid="c ? 'calendar-day' : undefined"
            >
              <template v-if="c">
                <div class="top">
                  <span class="num">{{ c.day }}</span>
                  <span class="moons">
                    <svg
                      v-for="m in c.moons"
                      :key="m.name"
                      class="moon"
                      width="12"
                      height="12"
                      viewBox="-6 -6 12 12"
                      role="img"
                      :aria-label="
                        t('world.calendarMonths.moon', { name: m.name, phase: phaseName(m.phase) })
                      "
                      :data-moon="m.name"
                      :data-phase="m.phase"
                      data-testid="moon"
                    >
                      <title>
                        {{
                          t('world.calendarMonths.moon', {
                            name: m.name,
                            phase: phaseName(m.phase),
                          })
                        }}
                      </title>
                      <circle r="5" class="dark" />
                      <circle v-if="m.lit >= 0.98" r="5" class="lit" />
                      <path v-else-if="m.lit > 0.02" :d="moonPath(m.age, m.lit)" class="lit" />
                      <circle r="5" class="rim" />
                    </svg>
                  </span>
                </div>
                <span v-if="c.season?.starts" class="season" data-testid="calendar-season">{{
                  c.season.name
                }}</span>
                <ul class="items">
                  <li v-for="p in c.items" :key="p.id">
                    <button
                      v-if="p.kind === 'scene'"
                      type="button"
                      class="scene"
                      data-testid="calendar-scene"
                      :aria-label="
                        t('world.calendarMonths.scene', { title: p.title, time: p.time })
                      "
                      @click="emit('open', p.id)"
                    >
                      <span class="mono-count">{{ p.n }}</span> {{ p.title }}
                    </button>
                    <span v-else class="event" data-testid="calendar-event">{{ p.title }}</span>
                  </li>
                </ul>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="unplacedDays" class="none">
        {{ t('world.calendarMonths.days', { n: unplacedDays }, unplacedDays) }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.cal {
  align-self: stretch;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.month {
  margin: 0;
  min-width: 160px;
  text-align: center;
  font: var(--type-section-title);
  color: var(--ink);
}
.spacer {
  flex: 1;
}
.name {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.icon {
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
}
.icon:hover {
  background: var(--hover);
}
.icon:focus-visible,
.strip-month:focus-visible,
.scene:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.strip {
  display: flex;
  align-items: stretch;
  gap: 2px;
  overflow-x: auto;
}
.strip-month {
  flex: 1;
  min-width: 48px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.strip-month.on {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.bar {
  width: 100%;
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(
    to right,
    var(--chart-1) calc(var(--n) * 12.5%),
    var(--line) calc(var(--n) * 12.5%)
  );
}
.month-grid {
  width: 100%;
  border-collapse: separate;
  border-spacing: 2px;
  table-layout: fixed;
}
th {
  padding: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
td {
  height: 84px;
  padding: 4px;
  vertical-align: top;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  border-top: 3px solid transparent;
}
td.empty {
  background: transparent;
}
td.season-0 {
  border-top-color: var(--chart-1);
}
td.season-1 {
  border-top-color: var(--chart-2);
}
td.season-2 {
  border-top-color: var(--chart-3);
}
td.season-3 {
  border-top-color: var(--chart-4);
}
td.season-4 {
  border-top-color: var(--chart-5);
}
td.season-5 {
  border-top-color: var(--chart-6);
}
td.season-6 {
  border-top-color: var(--chart-7);
}
td.season-7 {
  border-top-color: var(--chart-8);
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.num {
  font: var(--type-ui-caption);
  color: var(--ink);
}
.moons {
  display: inline-flex;
  gap: 2px;
}
.moon .dark {
  fill: var(--ink-muted);
}
.moon .lit {
  fill: var(--sheet);
}
.moon .rim {
  fill: none;
  stroke: var(--ink-muted);
  stroke-width: 1;
}
.season {
  display: block;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.items {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.scene,
.event {
  display: block;
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.scene:hover {
  background: var(--hover);
}
.event {
  background: transparent;
  color: var(--ink-muted);
  font-style: italic;
}
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
@media (max-width: 640px) {
  td {
    height: 56px;
  }
  .scene .mono-count {
    display: none;
  }
}
</style>
