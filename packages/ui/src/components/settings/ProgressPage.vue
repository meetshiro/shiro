<script setup lang="ts">
import {
  dailyTarget,
  forecast,
  hourGrid,
  isRestDay,
  latestNote,
  localDay,
  mergeSprints,
  nextMilestone,
  onTrack,
  ownWords,
  sprintPaces,
  sprintTotals,
  weekOf,
  weeksBetween,
  writingRecords,
  type DayStats,
  type WeekSummary,
} from '@shiro/core'
import { readProvenanceFrom } from '@shiro/ai'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { todayLine } from '../../composables/todayLine'
import SettingsTitle from './SettingsTitle.vue'
import { useRouter } from 'vue-router'
import ProjectCover from '../base/ProjectCover.vue'
import { useBackend } from '../../backend/types'
import { useHome, type HomeProject } from '../../composables/useHome'
import { AI_WORK_KINDS, useAiWorkStore, type AiWorkKind } from '../../stores/aiWork'
import { useRhythmStore } from '../../stores/rhythm'

// You, Progress: today against the day's goal (this week's sessions, in a weekly rhythm), the words
// of the period as a chart (the year as 52 weeks, weekly), each book and its pace, records, what the
// writing was made of, sprints, and what Shiro's models did. Every number comes from the daily
// tallies, the sprints and the provenance log kept with each project.
const { items, days, run } = useHome()
const rhythmStore = useRhythmStore()
const rhythm = computed(() => rhythmStore.rhythm)
const weekly = computed(() => rhythm.value.mode === 'weekly')
const free = computed(() => rhythm.value.mode === 'free')
const plan = computed(() => ({ rhythm: rhythm.value, days: days.value }))
const { t, n, d, locale } = useI18n()
const router = useRouter()
const backend = useBackend()
const work = useAiWorkStore()
const period = ref<'week' | 'month' | 'year'>('week')
const today = localDay()

const iso = (x: Date) => localDay(x)
/** The writer's own words on a day: Shiro's are not theirs. */
const added = (k: string) => ownWords(days.value[k])

/** The first day of the period. */
const start = computed(() => {
  const from = new Date()
  if (period.value === 'week') from.setDate(from.getDate() - ((from.getDay() + 6) % 7))
  else if (period.value === 'month') from.setDate(1)
  else from.setMonth(0, 1)
  return iso(from)
})
const inPeriod = (k: string) => k >= start.value && k <= today
const total = computed(() =>
  Object.keys(days.value)
    .filter(inPeriod)
    .reduce((s, k) => s + added(k), 0),
)

// ---------------------------------------------------------------- today

/** Today is off the writer's writing days, or in a break. */
const restDay = computed(() => !weekly.value && !free.value && isRestDay(rhythm.value, today))
/** Today's words against the day's target, added up over the books with a goal. */
const goal = computed(() => {
  let target = 0
  for (const p of items.value)
    target += dailyTarget(
      p.activity.goals,
      p.summary.words,
      today,
      ownWords(p.activity.days[today]),
      plan.value,
    )
  return { words: added(today), target }
})
const ring = computed(() => {
  if (weekly.value) return Math.min(1, run.value.week.sessions / rhythm.value.perWeek)
  return goal.value.target ? Math.min(1, goal.value.words / goal.value.target) : 0
})
const runLine = computed(() =>
  free.value
    ? t('rhythm.free.weekWords', { n: n(run.value.weekWords, 'count') }, run.value.weekWords)
    : weekly.value
      ? `${t('rhythm.weeks', { n: run.value.weeks }, run.value.weeks)} · ${t('home.streak')} · ${todayLine(t, n, goal.value.words, goal.value.target)}`
      : `${t('home.streakDays', { n: run.value.days.days }, run.value.days.days)} · ${t('home.streak')}`,
)
const RING = 2 * Math.PI * 28
/** The writer's words on each day they wrote in the period, for the average. */
const perWritingDay = computed(() => {
  const wrote = Object.keys(days.value).filter((k) => inPeriod(k) && added(k) > 0)
  return wrote.length ? Math.round(total.value / wrote.length) : 0
})

// ---------------------------------------------------------------- the chart

interface Cell {
  key: string
  words: number
  level: number
  future: boolean
  date: Date
}
const cell = (c: Date, max: number): Cell => {
  const key = iso(c)
  const a = added(key)
  return {
    key,
    words: a,
    level: a ? Math.min(4, Math.ceil((4 * a) / max)) : 0,
    future: key > today,
    date: new Date(c),
  }
}
const busiest = computed(() => Math.max(1, ...Object.keys(days.value).map(added)))

/** Week and Month: one bar a day, from the first of the period to its last day. */
const bars = computed(() => {
  const out: Cell[] = []
  const c = new Date(`${start.value}T12:00:00`)
  const end = new Date(c)
  if (period.value === 'week') end.setDate(c.getDate() + 6)
  else end.setMonth(c.getMonth() + 1, 0)
  const max = Math.max(1, ...Object.keys(days.value).filter(inPeriod).map(added))
  for (; c <= end; c.setDate(c.getDate() + 1)) out.push(cell(c, max))
  return out
})
const barMax = computed(() => Math.max(1, dayTarget.value, ...bars.value.map((b) => b.words)))
/** The day under each bar: every day of a week, every Monday of a month. */
const barLabel = (c: Cell) =>
  period.value === 'week'
    ? new Intl.DateTimeFormat(locale.value, { weekday: 'narrow' }).format(c.date)
    : c.date.getDay() === 1
      ? String(c.date.getDate())
      : ''

/** The day's target, for the line across the bars. */
const dayTarget = computed(() => goal.value.target)

/** Year: weeks of the year as columns of seven days, Monday first. */
const weeks = computed(() => {
  const now = new Date()
  const from = new Date(now.getFullYear(), 0, 1)
  from.setDate(from.getDate() - ((from.getDay() + 6) % 7))
  const out: Cell[][] = []
  for (
    const c = new Date(from);
    c <= now || out[out.length - 1]?.length !== 7;
    c.setDate(c.getDate() + 1)
  ) {
    if (!out.length || out[out.length - 1]!.length === 7) out.push([])
    out[out.length - 1]!.push(cell(c, busiest.value))
  }
  return out
})
/** Year, weekly: the 52 squares (docs/goals), each held week painted by its words. */
const squares = computed(() => {
  const year = new Date().getFullYear()
  const list = weeksBetween(days.value, `${year}-01-01`, `${year}-12-31`, rhythm.value)
  const most = Math.max(1, ...list.filter((w) => w.held).map((w) => w.words))
  return list.map((w) => ({
    ...w,
    future: w.from > today,
    level: w.held ? Math.max(1, Math.min(4, Math.ceil((4 * w.words) / most))) : 0,
  }))
})
const held = computed(() => squares.value.filter((w) => w.held).length)
const squareLabel = (w: WeekSummary) => {
  const date = d(new Date(`${w.from}T12:00:00`), 'short')
  return w.held
    ? t('rhythm.progress.held', { date, n: w.sessions, words: n(w.words, 'count') }, w.sessions)
    : t('rhythm.progress.notHeld', { date, n: w.sessions }, w.sessions)
}
const pickedWeek = ref<string | null>(null)
const weekDetail = computed(() => squares.value.find((w) => w.from === pickedWeek.value) ?? null)

/** The month each column starts, for the labels over the heatmap. */
const months = computed(() =>
  weeks.value.map((w, i) => {
    const first = w[0]!.date
    const before = weeks.value[i - 1]?.[0]?.date
    // The year's first column belongs to the month before, so it is never named.
    return before && before.getMonth() !== first.getMonth() ? d(first, { month: 'short' }) : ''
  }),
)
const weekdays = computed(() => {
  const f = new Intl.DateTimeFormat(locale.value, { weekday: 'short' })
  // Monday first, and only every other row is named.
  return [0, 1, 2, 3, 4, 5, 6].map((i) => (i % 2 === 0 ? f.format(new Date(2026, 10, 2 + i)) : ''))
})

// ---------------------------------------------------------------- a day in detail

const picked = ref<string | null>(null)
function pick(c: Cell) {
  if (c.future) return
  picked.value = picked.value === c.key ? null : c.key
}
/** What a day was made of, book by book. */
const dayDetail = computed(() => {
  const k = picked.value
  if (!k) return null
  const books = items.value
    .map((p) => ({ title: p.summary.title, stats: p.activity.days[k] }))
    .filter((b): b is { title: string; stats: DayStats } => !!b.stats && b.stats.added > 0)
    .map((b) => ({ title: b.title, words: ownWords(b.stats), ai: b.stats.ai ?? 0 }))
    .sort((a, b) => b.words - a.words)
  const cut = items.value.reduce((s, p) => s + (p.activity.days[k]?.removed ?? 0), 0)
  return { date: new Date(`${k}T12:00:00`), words: added(k), books, cut }
})

// ---------------------------------------------------------------- books

const books = computed(() =>
  items.value
    .map((p) => {
      const words = Object.keys(p.activity.days)
        .filter(inPeriod)
        .reduce((s, k) => s + ownWords(p.activity.days[k]), 0)
      const g = p.activity.goals
      const f = g.target ? forecast(g, p.summary.words, p.activity.days, today, rhythm.value) : null
      return {
        p,
        words,
        target: g.target ?? null,
        deadline: g.deadline ?? null,
        perDay: g.target ? dailyTarget(g, p.summary.words, today, 0, plan.value) : 0,
        ok:
          f?.ahead !== null && f?.ahead !== undefined
            ? f.ahead >= 0
            : onTrack(g, p.summary.words, p.activity.createdAt, today),
      }
    })
    .filter((b) => b.words > 0 || b.target)
    .sort((a, b) => b.words - a.words),
)
/** Into Write, at the scene last worked on. */
function openBook(p: HomeProject) {
  const scene = p.activity.summary?.last?.id
  void router.push({
    name: 'lens',
    params: { projectId: p.summary.id, lens: 'write' },
    query: scene ? { scene } : {},
  })
}
const share = (b: { p: HomeProject; target: number | null }) =>
  b.target ? Math.min(100, (100 * b.p.summary.words) / b.target) : 0

// ---------------------------------------------------------------- records

const allSprints = computed(() =>
  mergeSprints(
    items.value.map((p) => p.activity.sprints.map((s) => ({ ...s, project: p.summary.title }))),
  ),
)
const records = computed(() => writingRecords(days.value, allSprints.value, rhythm.value))
const yearWords = computed(() =>
  Object.keys(days.value)
    .filter((k) => k >= `${new Date().getFullYear()}-01-01`)
    .reduce((s, k) => s + added(k), 0),
)
const milestone = computed(() => {
  const next = nextMilestone(yearWords.value)
  return { next, left: next - yearWords.value }
})

// ---------------------------------------------------------------- what the writing was made of

const made = computed(() => {
  let own = 0
  let ai = 0
  let cut = 0
  for (const [k, s] of Object.entries(days.value)) {
    if (!inPeriod(k)) continue
    own += ownWords(s)
    ai += s.ai ?? 0
    cut += s.removed
  }
  return { own, ai, cut, grew: Math.max(0, own + ai - cut) }
})
const hours = computed(() =>
  hourGrid(
    Object.fromEntries(
      Object.entries(days.value).filter(([k]) => inPeriod(k) || period.value === 'year'),
    ),
  ),
)
/** The grid says something only once a few days have been counted by the hour. */
const showHours = computed(() => hours.value.days >= 5 && !!hours.value.peak)
const hourMax = computed(() => Math.max(1, ...hours.value.cells.flat()))
const peakLine = computed(() => {
  const p = hours.value.peak
  if (!p) return ''
  const f = new Intl.DateTimeFormat(locale.value, { weekday: 'long' })
  return t('home.hoursPeak', {
    day: f.format(new Date(2026, 10, 2 + p.weekday)),
    hour: new Intl.DateTimeFormat(locale.value, { hour: 'numeric' }).format(
      new Date(2026, 10, 2, p.hour),
    ),
  })
})
const HOUR_LABELS = [0, 6, 12, 18]

// ---------------------------------------------------------------- sprints

const sprintsIn = computed(() => sprintTotals(allSprints.value, start.value))
const recent = computed(() => allSprints.value.slice(0, 5))
const paces = computed(() => sprintPaces(allSprints.value))
const paceLine = computed(() => {
  const p = paces.value
  if (p.length < 5) return null
  const max = Math.max(...p.map((x) => x.perHour))
  const points = p
    .map((x, i) => `${(100 * i) / (p.length - 1)},${30 - (28 * x.perHour) / max}`)
    .join(' ')
  return { points, first: p[0]!.perHour, last: p[p.length - 1]!.perHour }
})
/** Where the last sprint stopped, to pick up there. */
const note = computed(() => {
  for (const p of items.value) {
    const l = latestNote(p.activity.sprints)
    if (l) return { ...l, project: p.summary.id, title: p.summary.title }
  }
  return null
})
function startSprint() {
  const l = note.value
  if (!l) return
  void router.push({
    name: 'lens',
    params: { projectId: l.project, lens: 'write' },
    query: { scene: l.scene, sprint: '1' },
  })
}

// ---------------------------------------------------------------- what Shiro did

interface ModelWork extends Partial<Record<AiWorkKind, number>> {
  model: string
  words: number
}
const byModel = ref<ModelWork[]>([])
onMounted(async () => {
  await work.load()
  // Words each model wrote come from each project's provenance log; the rest from this device's
  // count of what the models did.
  const words = new Map<string, number>()
  await Promise.all(
    items.value.map(async (p) => {
      if (p.summary.storage === 'cloud') return
      const lines = await backend
        .fs(p.summary.id)
        .then((fs) => readProvenanceFrom(fs))
        .catch(() => [])
      for (const l of lines)
        if (!l.alternative && inPeriod(l.at.slice(0, 10)))
          words.set(l.model, (words.get(l.model) ?? 0) + l.words)
    }),
  )
  // One row a model: the provenance log names it by id, by display name, or with the provider in
  // front, so rows whose names come to the same thing are added up and labelled with the clearest.
  const out = new Map<string, ModelWork>()
  const key = (model: string) =>
    model
      .replace(/^[a-z-]+\//, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
  const row = (model: string) => {
    const k = key(model)
    const had = out.get(k)
    if (!had) {
      const made: ModelWork = { model, words: 0 }
      out.set(k, made)
      return made
    }
    if (/[A-Z\s]/.test(model) && !/[A-Z\s]/.test(had.model)) had.model = model
    return had
  }
  for (const [model, w] of words) row(model).words += w
  for (const [day, models] of Object.entries(work.log))
    if (inPeriod(day))
      for (const [model, kinds] of Object.entries(models)) {
        const r = row(model)
        for (const k of AI_WORK_KINDS) if (kinds[k]) r[k] = (r[k] ?? 0) + kinds[k]
      }
  byModel.value = [...out.values()]
    .filter((r) => r.words || AI_WORK_KINDS.some((k) => r[k]))
    .sort((a, b) => b.words - a.words || a.model.localeCompare(b.model))
})
const workLine = (r: ModelWork) =>
  AI_WORK_KINDS.filter((k) => r[k]).map((k) => t(`home.work.${k}`, { n: n(r[k]!) }, r[k]!))
</script>

<template>
  <section class="progress">
    <div class="head">
      <SettingsTitle section="progress" />
      <div class="shiro-segmented" role="radiogroup" :aria-label="t('home.period.label')">
        <button
          v-for="p in ['week', 'month', 'year'] as const"
          :key="p"
          type="button"
          role="radio"
          :aria-checked="period === p"
          :class="{ on: period === p }"
          @click="period = p"
        >
          {{ t(`home.period.${p}`) }}
        </button>
      </div>
    </div>

    <!-- Today, against the day's goal. -->
    <div class="card today" data-testid="progress-today">
      <svg class="goal-ring" viewBox="0 0 64 64" aria-hidden="true">
        <circle class="track" cx="32" cy="32" r="28" />
        <circle
          v-if="ring > 0"
          class="arc"
          cx="32"
          cy="32"
          r="28"
          :stroke-dasharray="`${RING * ring} ${RING}`"
          transform="rotate(-90 32 32)"
        />
      </svg>
      <div class="today-text">
        <p v-if="weekly" class="big">
          {{ n(run.week.sessions, 'count') }}
          <span class="small">{{
            run.week.held
              ? t('rhythm.home.ofHeld', { n: rhythm.perWeek })
              : t('rhythm.home.ofWeek', { n: rhythm.perWeek })
          }}</span>
        </p>
        <p v-else class="big">
          {{ n(goal.words, 'count') }}
          <span class="small">{{
            goal.target ? t('home.ofToday', { n: n(goal.target, 'count') }) : t('home.wordsToday')
          }}</span>
        </p>
        <p class="small" data-testid="progress-run">
          {{ runLine }}
          <template v-if="rhythmStore.currentBreak"> · {{ t('rhythm.home.onBreak') }}</template>
          <template v-else-if="restDay"> · {{ t('home.restDay') }}</template>
        </p>
      </div>
      <div class="side">
        <div class="stat">
          <b class="mid">{{ n(total, 'count') }}</b
          ><span class="small">{{ t(`home.wordsIn.${period}`) }}</span>
        </div>
        <div class="stat">
          <b class="mid">{{ n(perWritingDay, 'count') }}</b
          ><span class="small">{{ t('home.perWritingDay') }}</span>
        </div>
      </div>
    </div>

    <!-- The words of the period: bars by day, or the year as a grid. -->
    <div class="card">
      <p v-if="period === 'year' && weekly" class="kicker">
        {{ t('rhythm.progress.year', { n: held }, held) }}
      </p>
      <p v-else class="kicker">{{ t(`home.chart.${period}`) }} · {{ t('home.heatmapNote') }}</p>
      <div v-if="period !== 'year'" class="bars" data-testid="progress-bars">
        <span
          v-if="dayTarget"
          class="target"
          :style="{ bottom: `${Math.min(100, (100 * dayTarget) / barMax)}%` }"
          :title="t('home.dayTarget', { n: n(dayTarget, 'count') })"
        />
        <button
          v-for="b in bars"
          :key="b.key"
          type="button"
          class="bar-day"
          :class="{ future: b.future, on: picked === b.key }"
          :disabled="b.future"
          :title="t('home.dayCell', { date: d(b.date, 'short'), n: n(b.words, 'count') })"
          @click="pick(b)"
        >
          <span class="fill" :style="{ height: `${(100 * b.words) / barMax}%` }" />
        </button>
      </div>
      <div v-if="period !== 'year'" class="bar-labels" aria-hidden="true">
        <span v-for="b in bars" :key="b.key" class="small">{{ barLabel(b) }}</span>
      </div>
      <template v-else-if="weekly">
        <div
          class="squares"
          role="group"
          :aria-label="t('rhythm.progress.year', { n: held }, held)"
          data-testid="progress-squares"
        >
          <button
            v-for="w in squares"
            :key="w.from"
            type="button"
            class="square"
            :class="[
              `l${w.level}`,
              { future: w.future, away: w.onBreak, on: pickedWeek === w.from },
            ]"
            :disabled="w.future"
            :title="squareLabel(w)"
            :aria-label="squareLabel(w)"
            @click="pickedWeek = pickedWeek === w.from ? null : w.from"
          />
        </div>
        <p v-if="weekDetail" class="small week-detail" data-testid="progress-week">
          {{ squareLabel(weekDetail) }}
        </p>
      </template>
      <template v-else>
        <div class="months" aria-hidden="true">
          <span v-for="(m, i) in months" :key="i">{{ m }}</span>
        </div>
        <div class="year">
          <div class="weekdays" aria-hidden="true">
            <span v-for="(w, i) in weekdays" :key="i">{{ w }}</span>
          </div>
          <div
            class="heat"
            role="group"
            :aria-label="t('home.heatmap')"
            data-testid="progress-heatmap"
          >
            <div v-for="(w, i) in weeks" :key="i" class="week">
              <button
                v-for="day in w"
                :key="day.key"
                type="button"
                class="day"
                :class="[
                  `l${day.level}`,
                  { future: day.future, today: day.key === today, on: picked === day.key },
                ]"
                :disabled="day.future"
                :title="t('home.dayCell', { date: d(day.date, 'short'), n: n(day.words, 'count') })"
                @click="pick(day)"
              />
            </div>
          </div>
        </div>
      </template>
      <div v-if="period === 'year' && weekly" class="legend">
        <span class="square l0" aria-hidden="true" />
        <span class="small">{{ t('rhythm.progress.paper') }}</span>
        <span
          v-for="l in [1, 2, 3, 4]"
          :key="l"
          class="square"
          :class="`l${l}`"
          aria-hidden="true"
        />
        <span class="small">{{ t('rhythm.progress.byWords') }}</span>
        <span class="square away" aria-hidden="true" />
        <span class="small">{{ t('rhythm.progress.break') }}</span>
      </div>
      <div v-else-if="period === 'year'" class="legend">
        <span class="small">{{ t('home.less') }}</span>
        <span
          v-for="l in [0, 1, 2, 3, 4]"
          :key="l"
          class="day"
          :class="`l${l}`"
          aria-hidden="true"
        />
        <span class="small">{{ t('home.more') }}</span>
      </div>
      <!-- The day the writer clicked: where its words went. -->
      <div v-if="dayDetail" class="day-detail" data-testid="progress-day">
        <b>{{
          t('home.dayCell', { date: d(dayDetail.date, 'long'), n: n(dayDetail.words, 'count') })
        }}</b>
        <p v-if="dayDetail.books.length" class="small">
          <template v-for="(b, i) in dayDetail.books" :key="b.title"
            ><template v-if="i"> · </template>{{ b.title }} {{ n(b.words, 'count') }}</template
          ><template v-if="dayDetail.cut">
            · {{ t('home.cutWords', { n: n(dayDetail.cut, 'count') }) }}</template
          >
        </p>
        <p v-else class="small">{{ t('home.dayNothing') }}</p>
      </div>
    </div>

    <!-- Each book, how much of it the period holds, and whether its deadline still holds. -->
    <div v-if="books.length" class="card" data-testid="progress-books">
      <p class="kicker">{{ t('home.books') }}</p>
      <ul class="books">
        <li v-for="b in books" :key="b.p.summary.id">
          <!-- Its cover from Publish, else the same cloth placeholder as on Home. It opens the book
               in Write, at the scene last worked on, as Home does. -->
          <button
            type="button"
            class="thumb"
            :aria-label="t('home.open', { title: b.p.summary.title })"
            @click="openBook(b.p)"
          >
            <ProjectCover :project="b.p.summary" :width="40" />
          </button>
          <span class="g-title">{{ b.p.summary.title }}</span>
          <span v-if="b.target" class="pill" :class="{ good: b.ok }">{{
            t(b.ok ? 'home.onTrack' : 'home.behind')
          }}</span>
          <span v-else class="pill">{{ t('home.noGoal') }}</span>
          <span class="mono-count">{{
            b.target
              ? t('home.goalLine', {
                  words: n(b.p.summary.words, 'count'),
                  target: n(b.target, 'count'),
                })
              : n(b.p.summary.words, 'count')
          }}</span>
          <span class="small">
            {{ t(`home.wordsOf.${period}`, { n: n(b.words, 'count') }) }}
            <template v-if="b.target && b.deadline">
              ·
              {{
                t(weekly ? 'rhythm.progress.keepsPace' : 'home.keepsPace', {
                  n: n(b.perDay, 'count'),
                  date: d(new Date(`${b.deadline}T12:00:00`), 'month'),
                })
              }}
            </template>
          </span>
          <span v-if="b.target" class="bar"><span :style="{ width: `${share(b)}%` }" /></span>
        </li>
      </ul>
    </div>

    <!-- Records, and the next round number. -->
    <div class="card" data-testid="progress-records">
      <p class="kicker">{{ t('home.records') }}</p>
      <div class="badges">
        <div class="stat">
          <b class="mid">{{ records.day ? n(records.day.words, 'count') : '—' }}</b>
          <span class="small">{{
            records.day
              ? t('home.bestDay', { date: d(new Date(`${records.day.date}T12:00:00`), 'short') })
              : t('home.bestDayNone')
          }}</span>
        </div>
        <div class="stat">
          <b class="mid">{{ records.week ? n(records.week.words, 'count') : '—' }}</b>
          <span class="small">{{
            records.week
              ? t('home.bestWeek', {
                  date: d(
                    new Date(`${weekOf(records.week.from, rhythm.firstDay)}T12:00:00`),
                    'short',
                  ),
                })
              : t('home.bestWeekNone')
          }}</span>
        </div>
        <div v-if="weekly" class="stat">
          <b class="mid">{{ t('rhythm.weeks', { n: records.weeks }, records.weeks) }}</b>
          <span class="small">{{ t('rhythm.progress.mostWeeks') }}</span>
        </div>
        <div v-else-if="!free" class="stat">
          <b class="mid">{{ t('home.streakDays', { n: records.streak }, records.streak) }}</b>
          <span class="small">{{ t('home.longestStreak') }}</span>
        </div>
        <div class="stat">
          <b class="mid">{{ records.sprint ? n(records.sprint.perHour, 'count') : '—' }}</b>
          <span class="small">{{ t('home.fastestSprint') }}</span>
        </div>
      </div>
      <p class="small next">
        {{
          t('home.nextMilestone', {
            words: n(milestone.next, 'count'),
            left: n(milestone.left, 'count'),
          })
        }}
      </p>
    </div>

    <!-- What the words were made of, and when they were written. -->
    <div v-if="made.own || made.ai || made.cut" class="card" data-testid="progress-made">
      <p class="kicker">{{ t('home.made') }}</p>
      <div class="split" :aria-label="t('home.made')">
        <span class="own" :style="{ flex: Math.max(1, made.own) }" />
        <span v-if="made.ai" class="ai" :style="{ flex: made.ai }" />
      </div>
      <p class="small">
        {{ t('home.typedBy', { n: n(made.own, 'count') })
        }}<template v-if="made.ai">
          · {{ t('home.fromShiro', { n: n(made.ai, 'count') }) }}</template
        >
      </p>
      <p class="small">
        {{ t('home.cutWhileRevising', { n: n(made.cut, 'count') }) }} ·
        {{ t('home.bookGrew', { n: n(made.grew, 'count') }) }}
      </p>
      <template v-if="showHours">
        <div class="hours" data-testid="progress-hours">
          <template v-for="(row, w) in hours.cells" :key="w">
            <span class="small">{{ weekdays[w] || '&nbsp;' }}</span>
            <span
              v-for="(words, h) in row"
              :key="h"
              class="hour"
              :style="{ opacity: words ? 0.15 + (0.85 * words) / hourMax : 0.08 }"
              :title="
                t('home.dayCell', {
                  date: new Intl.DateTimeFormat(locale, { hour: 'numeric' }).format(
                    new Date(2026, 10, 2, h),
                  ),
                  n: n(words, 'count'),
                })
              "
            />
          </template>
          <span />
          <span v-for="h in 24" :key="h" class="small hour-label">{{
            HOUR_LABELS.includes(h - 1) ? h - 1 : ''
          }}</span>
        </div>
        <p class="small">{{ peakLine }}</p>
      </template>
    </div>

    <!-- Sprints: where to pick up, how the pace is going, and the last few. -->
    <div class="card" data-testid="progress-sprints">
      <p class="kicker">{{ t('home.sprints') }}</p>
      <div v-if="note" class="pickup">
        <p class="sentence">{{ t('sprint.lastTime', { note: note.note }) }}</p>
        <p class="small">{{ note.title }}</p>
        <button
          type="button"
          class="shiro-button primary"
          data-testid="progress-sprint"
          @click="startSprint"
        >
          {{ t('home.startSprint') }}
        </button>
      </div>
      <p v-else-if="!allSprints.length" class="small">{{ t('home.sprintsEmpty') }}</p>
      <template v-if="allSprints.length">
        <div class="sprint-stats">
          <div class="stat">
            <b class="mid">{{ n(sprintsIn.count, 'count') }}</b
            ><span class="small">{{ t(`home.sprintsIn.${period}`, sprintsIn.count) }}</span>
          </div>
          <div class="stat">
            <b class="mid">{{ n(sprintsIn.words, 'count') }}</b
            ><span class="small">{{ t('home.sprintWords') }}</span>
          </div>
          <div class="stat">
            <b class="mid">{{ n(sprintsIn.pace, 'count') }}</b
            ><span class="small">{{ t('home.sprintPace') }}</span>
          </div>
        </div>
        <template v-if="paceLine">
          <svg class="pace" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
            <polyline :points="paceLine.points" />
          </svg>
          <p class="small">
            {{
              t('home.paceLine', {
                from: n(paceLine.first, 'count'),
                to: n(paceLine.last, 'count'),
              })
            }}
          </p>
        </template>
        <ul class="sprints">
          <li v-for="s in recent" :key="`${s.project}-${s.at}`">
            <span class="g-title">{{ s.project }}</span>
            <span class="mono-count">{{
              t('home.sprintLine', {
                minutes: Math.max(1, Math.round(s.seconds / 60)),
                words: n(s.words, 'count'),
              })
            }}</span>
            <span class="small">{{ d(new Date(s.at), 'long') }}</span>
            <span v-if="s.target && s.words >= s.target" class="small">{{
              t('home.sprintReached')
            }}</span>
          </li>
        </ul>
      </template>
    </div>

    <!-- What Shiro's models did: the words they wrote, and the work that left no words. -->
    <div v-if="byModel.length" class="card" data-testid="progress-models">
      <p class="kicker">{{ t('home.shiroDid') }}</p>
      <ul class="models">
        <li v-for="r in byModel" :key="r.model">
          <span class="g-title">{{ r.model }}</span>
          <span class="mono-count">{{ t('home.wroteWords', { n: n(r.words, 'count') }) }}</span>
          <span class="small">{{ workLine(r).join(' · ') || t('home.noOtherWork') }}</span>
        </li>
      </ul>
      <p class="small">{{ t('home.shiroDidNote') }}</p>
    </div>
  </section>
</template>

<style scoped>
.progress {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: center;
  justify-content: space-between;
}
h2 {
  margin: 0;
}
.card {
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  padding: 20px;
}
.today {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}
/* Not "ring": Tailwind has a utility of that name (a box-shadow), as it has "overline". */
.goal-ring {
  flex: none;
  width: 64px;
  height: 64px;
}
.goal-ring .track {
  fill: none;
  stroke: var(--line-strong);
  stroke-width: 6;
}
.goal-ring .arc {
  fill: none;
  stroke: var(--ink);
  stroke-width: 6;
  stroke-linecap: round;
}
.today-text {
  flex: 1;
  min-width: 160px;
}
.today-text p {
  margin: 0;
}
.side {
  display: flex;
  gap: 24px;
}
.stat {
  display: flex;
  flex-direction: column;
}
.big {
  font: var(--type-page-title);
}
.mid {
  font: 500 24px/30px var(--font-serif);
}
.small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.kicker {
  margin: 0 0 12px;
  font: var(--type-overline);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
/* Bars: one a day, the day's target across them. */
.bars {
  position: relative;
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 120px;
}
.bars .target {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 1px dashed var(--ink-faint);
}
.bar-day {
  flex: 1;
  display: flex;
  align-items: flex-end;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
}
.bar-labels {
  display: flex;
  gap: 3px;
  margin-top: 6px;
}
.bar-labels span {
  flex: 1;
  text-align: center;
}
.bar-day:hover:not(:disabled) {
  background: var(--hover);
}
.bar-day .fill {
  width: 100%;
  min-height: 2px;
  border-radius: var(--radius-sm);
  background: var(--ink);
}
.bar-day.future .fill {
  background: var(--line-strong);
}
.bar-day.on .fill {
  background: var(--accent, var(--ink));
  outline: 2px solid var(--ink-faint);
}
/* The year, with its months and weekdays. */
.months {
  display: flex;
  gap: 3px;
  margin-bottom: 4px;
  padding-left: 32px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.months span {
  width: 10px;
  white-space: nowrap;
}
.year {
  display: flex;
  gap: 6px;
}
.weekdays {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 26px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.weekdays span {
  height: 10px;
  line-height: 10px;
}
.heat {
  display: flex;
  gap: 3px;
  overflow-x: auto;
}
.week {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.day {
  width: 10px;
  height: 10px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: color-mix(in srgb, var(--ink) 6%, var(--sheet-sunken));
}
.day.l1 {
  background: color-mix(in srgb, var(--ink) 25%, var(--sheet-sunken));
}
.day.l2 {
  background: color-mix(in srgb, var(--ink) 50%, var(--sheet-sunken));
}
.day.l3 {
  background: color-mix(in srgb, var(--ink) 75%, var(--sheet-sunken));
}
.day.l4 {
  background: var(--ink);
}
.day.future {
  opacity: 0.35;
}
.day.today {
  box-shadow: 0 0 0 1.5px var(--ink-faint);
}
.day.on {
  box-shadow: 0 0 0 2px var(--ink);
}
.legend {
  display: flex;
  align-items: center;
  gap: 3px;
  margin-top: 10px;
}
.legend .small {
  margin: 0 6px;
}
.day-detail {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.day-detail p {
  margin: 2px 0 0;
}
/* Lists of books, sprints and models. */
.books,
.sprints,
.models {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.books li,
.sprints li,
.models li {
  display: grid;
  grid-template-columns: auto auto 1fr;
  align-items: baseline;
  gap: 2px 8px;
}
.books li > .small,
.models li > .small {
  grid-column: 1 / -1;
}
/* A book: its cover on the left, beside every line of its row. */
.books li {
  grid-template-columns: auto auto auto 1fr;
  column-gap: 8px;
}
.books li > :is(.small, .bar) {
  grid-column: 2 / -1;
}
.books li > .mono-count {
  grid-column: 4;
}
.thumb {
  grid-row: 1 / span 3;
  align-self: center;
  margin-right: 6px;
  border: 0;
  padding: 0;
  background: transparent;
  border-radius: 4px 7px 7px 4px;
  cursor: pointer;
}
.sprints li {
  grid-template-columns: 1fr auto;
}
.g-title {
  /* As the titles under the covers on Home. */
  font: var(--type-ui-body-strong);
}
.pill {
  justify-self: start;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--sheet);
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.pill.good {
  color: var(--ok, var(--ink));
}
.mono-count {
  justify-self: end;
}
.bar {
  grid-column: 1 / -1;
  height: 4px;
  border-radius: 2px;
  background: var(--line-strong);
  overflow: hidden;
}
.bar > span {
  display: block;
  height: 100%;
  background: var(--ink);
}
.badges {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 16px;
}
.next {
  margin: 14px 0 0;
}
/* Written, from Shiro, and the hours of the week. */
.split {
  display: flex;
  gap: 2px;
  height: 8px;
  margin-bottom: 10px;
  border-radius: 4px;
  overflow: hidden;
}
.split .own {
  background: var(--ink);
}
.split .ai {
  background: color-mix(in srgb, var(--ink) 35%, var(--sheet-sunken));
}
.hours {
  display: grid;
  grid-template-columns: 32px repeat(24, 1fr);
  gap: 2px;
  align-items: center;
  margin: 14px 0 8px;
}
.hour {
  height: 10px;
  border-radius: 2px;
  background: var(--ink);
}
.hour-label {
  text-align: center;
}
.sentence {
  margin: 0 0 4px;
  font: var(--type-synopsis);
}
.pickup {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 16px;
}
.sprint-stats {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}
.pace {
  width: 100%;
  height: 40px;
  margin-bottom: 6px;
}
.pace polyline {
  fill: none;
  stroke: var(--ink);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
}
@media (max-width: 899px) {
  .side {
    width: 100%;
  }
}
/* The year as 52 weeks (weekly rhythm): a held week in warm light, brighter with its words; a week
   that did not hold stays paper, never red; a week in a break has a dashed edge. */
.squares {
  display: grid;
  grid-template-columns: repeat(53, minmax(0, 1fr));
  gap: 3px;
  margin-top: 8px;
}
.square {
  display: block;
  aspect-ratio: 1;
  min-width: 10px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  box-sizing: border-box;
  background: var(--line);
  cursor: pointer;
}
.legend .square {
  width: 12px;
  min-width: 12px;
  cursor: default;
}
.square.l1 {
  background: color-mix(in srgb, var(--vermilion) 18%, var(--sheet-sunken));
}
.square.l2 {
  background: color-mix(in srgb, var(--vermilion) 40%, var(--sheet-sunken));
}
.square.l3 {
  background: color-mix(in srgb, var(--vermilion) 68%, var(--sheet-sunken));
}
.square.l4 {
  background: var(--vermilion);
}
.square.away {
  background: none;
  border: 1.5px dashed var(--line-control);
}
.square.future {
  background: none;
  box-shadow: inset 0 0 0 1px var(--line);
  cursor: default;
}
.square.on {
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}
.week-detail {
  margin: 10px 0 0;
}
</style>
