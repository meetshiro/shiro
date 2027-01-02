<script setup lang="ts">
import {
  SPARE_DAYS,
  breakOn,
  counts,
  dailyTarget,
  daysOfWeek,
  forecast,
  latestNote,
  localDay,
  ownWords,
  onTrack,
  weekOf,
  type DayStats,
} from '@shiro/core'
import { ChevronRight } from 'lucide-vue-next'
import { useMediaQuery } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import LensIcon from '../base/LensIcon.vue'
import ProjectCover from '../base/ProjectCover.vue'
import HomePond from './HomePond.vue'
import HomeWelcomeOffer from './HomeWelcomeOffer.vue'
import { useBookOpen } from '../../composables/useBookOpen'
import type { HomeProject, WriterRun } from '../../composables/useHome'
import { useBackend } from '../../backend/types'
import { usePlaceStore } from '../../stores/place'
import { useRhythmStore } from '../../stores/rhythm'
import { useWelcomeStore } from '../../stores/welcome'
import { useExactTime, useRelativeTime } from '../../composables/useRelativeTime'
import { FIRST_WORDS } from '../../onboarding/checklist'
import { todayGoal } from '../../desk/status'
/** A phone: the book to continue is a small cover beside its title, on the pond's glass. */
const phone = useMediaQuery('(max-width: 699px)')

// Home, Today: continue writing on the pond's glass, today's goal or this week's and the run on a
// slim line of glass at the foot of its column (HomePond), and, in a card under the pond once
// there are any, deadlines (docs/goals) and the welcome offer while it is open (HomeWelcomeOffer).
// No AI on Home.
const props = defineProps<{
  items: HomeProject[]
  today: number
  run: WriterRun
  /** The writer's days, every book merged. */
  days: Record<string, DayStats>
  /** No book yet: the card is there, empty, and says what will fill it. */
  hints?: boolean
  /**
   * The welcome checklist's first words so far, while that line is still to do (null otherwise):
   * with no goal set, the ring fills toward them instead of standing empty.
   */
  firstWords?: number | null
  /** The pond's shape, from the desk (HomePond). */
  rise: number
  column: number
  tail: number
}>()
const { t, n, d, locale } = useI18n()
const router = useRouter()
const ago = useRelativeTime()
const exact = useExactTime()

const rhythmStore = useRhythmStore()
const rhythm = computed(() => rhythmStore.rhythm)
const weekly = computed(() => rhythm.value.mode === 'weekly')
/** Writing freely: no run, only the week's words and the last day written. */
const free = computed(() => rhythm.value.mode === 'free')
const away = computed(() => rhythmStore.currentBreak)
const plan = computed(() => ({ rhythm: rhythm.value, days: props.days }))

const latest = computed(() => props.items[0] ?? null)
// The same goal the desktop's tray shows (desk/status.ts), so the two always agree.
const target = computed(() => todayGoal(props.items, props.days, rhythm.value))
const sessions = computed(() => props.run.week.sessions)
const R = 11
const welcome = useWelcomeStore()
/** The cards under the pond: deadlines, the welcome offer. */
const side = computed(() => deadlines.value.length > 0 || welcome.open)
/** No goal, first words not reached: what the ring fills toward instead. */
const first = computed(() =>
  !target.value && props.firstWords != null && props.firstWords < FIRST_WORDS
    ? props.firstWords
    : null,
)
const ratio = computed(() => {
  if (away.value) return 0
  if (weekly.value) return Math.min(1, sessions.value / rhythm.value.perWeek)
  if (target.value > 0) return Math.min(1, props.today / target.value)
  return first.value !== null ? first.value / FIRST_WORDS : 0
})
/** The last day written: today, yesterday, a weekday this week, else the date. */
function lastWrote(iso: string): string {
  const today = localDay()
  const date = new Date(`${iso}T12:00:00`)
  if (iso === today) return t('rhythm.free.today')
  const ago = Math.round((new Date(`${today}T12:00:00`).getTime() - date.getTime()) / 86_400_000)
  if (ago === 1) return t('rhythm.free.yesterday')
  return d(date, ago < 7 ? 'weekday' : 'short')
}
const dayLabel = (iso: string) => {
  const date = new Date(`${iso}T12:00:00`)
  return t('home.dayCell', { date: d(date, 'weekday'), n: n(ownWords(props.days[iso]), 'count') })
}
// Daily: the last seven days, today last. Weekly and free: this calendar week. A day counts as the run
// counts it (docs/goals).
const week = computed(() => {
  const letter = new Intl.DateTimeFormat(locale.value, { weekday: 'narrow' })
  const today = localDay()
  // Writing freely, the strip is the same calendar week its words are counted in.
  const keys =
    weekly.value || free.value
      ? daysOfWeek(weekOf(today, rhythm.value.firstDay))
      : Array.from({ length: 7 }, (_, i) => {
          const date = new Date()
          date.setDate(date.getDate() - 6 + i)
          return localDay(date)
        })
  return keys.map((key) => {
    const forgiven = !weekly.value && props.run.days.forgiven.includes(key)
    return {
      key,
      letter: letter.format(new Date(`${key}T12:00:00`)),
      wrote: !breakOn(rhythm.value, key) && counts(props.days[key], rhythm.value),
      forgiven,
      now: key === today,
      later: key > today,
      label: forgiven
        ? t('rhythm.home.forgiven', { date: d(new Date(`${key}T12:00:00`), 'weekday') })
        : dayLabel(key),
    }
  })
})
/** The week's rings: the sessions planned, then the two spare days, filled as sessions count. */
const rings = computed(() =>
  Array.from({ length: rhythm.value.perWeek + SPARE_DAYS }, (_, i) => ({
    filled: i < sessions.value,
    spare: i >= rhythm.value.perWeek,
  })),
)
/** Weekly, while the week has not held and still can: what it takes. */
const toHold = computed(() => {
  if (!weekly.value || away.value || props.run.week.held) return 0
  const left = rhythm.value.perWeek - sessions.value
  const today = localDay()
  const open = week.value.filter((x) => x.key > today || (x.key === today && !x.wrote)).length
  return left <= open ? left : 0
})
const runBig = computed(() => {
  const r = props.run
  if (free.value) return t('rhythm.free.weekWords', { n: n(r.weekWords, 'count') }, r.weekWords)
  if (!r.n && r.started && !away.value)
    return weekly.value ? t('rhythm.home.weekOne') : t('rhythm.home.dayOne')
  return weekly.value
    ? t('rhythm.weeks', { n: r.weeks }, r.weeks)
    : t('home.streakDays', { n: r.days.days }, r.days.days)
})
/**
 * A phone's line after the date: the week's sessions or today's words, toward the goal when there
 * is one. Before the first word it only names Progress: a zero says nothing.
 */
const line = computed(() => {
  if (away.value) return t('rhythm.home.onBreak')
  if (weekly.value && sessions.value)
    return t(
      'home.line.sessions',
      { done: n(sessions.value, 'count'), n: rhythm.value.perWeek },
      rhythm.value.perWeek,
    )
  if (!props.today) return t('settings.sections.progress')
  return target.value && !weekly.value
    ? t('home.line.wordsOf', { done: n(props.today, 'count'), target: n(target.value, 'count') })
    : t('home.line.words', { n: n(props.today, 'count') }, props.today)
})
/** Today in full, for a screen reader on that line. */
const summary = computed(() => {
  const label = weekly.value ? t('rhythm.home.thisWeek') : t('home.today')
  const count = away.value
    ? t('rhythm.home.onBreak')
    : weekly.value
      ? `${n(sessions.value, 'count')} ${t('rhythm.home.ofWeek', { n: rhythm.value.perWeek })}`
      : target.value
        ? `${n(props.today, 'count')} ${t('home.todayOf', { target: n(target.value, 'count') })}`
        : `${n(props.today, 'count')} ${t('home.todayWords')}`
  return `${label}: ${count} · ${runBig.value}. ${t('home.seeProgress')}`
})
const runSmall = computed(() => {
  const r = props.run
  if (free.value)
    return r.lastDay
      ? t('rhythm.free.lastWrote', { date: lastWrote(r.lastDay) })
      : t('rhythm.free.noPressure')
  if (away.value) return t('rhythm.home.kept')
  if (!r.n && r.started) return t('rhythm.home.startingAgain')
  if (props.hints && !r.n)
    return weekly.value
      ? t('rhythm.home.emptyWeekly', { n: rhythm.value.perWeek }, rhythm.value.perWeek)
      : t('home.emptyToday.streak')
  return t('home.streak')
})
const deadlines = computed(() =>
  props.items
    .filter(
      (p) =>
        p.activity.goals.target &&
        p.activity.goals.deadline &&
        p.activity.goals.deadline >= localDay(),
    )
    .map((p) => ({
      p,
      ok: (() => {
        // At the recent pace when there is one, as Board and Publish say; else against a straight
        // line from the day the book was started.
        const f = forecast(
          p.activity.goals,
          p.summary.words,
          p.activity.days,
          localDay(),
          rhythm.value,
        )
        if (f?.ahead !== null && f?.ahead !== undefined) return f.ahead >= 0
        return onTrack(p.activity.goals, p.summary.words, p.activity.createdAt, localDay())
      })(),
      perDay: dailyTarget(p.activity.goals, p.summary.words, localDay(), 0, plan.value),
    })),
)
/** The note the writer left after their last sprint in this book, for where to pick up. */
const note = computed(() => (latest.value ? latestNote(latest.value.activity.sprints) : null))
const bookLabel = (p: HomeProject) =>
  p.summary.series
    ? t('home.seriesBook', { series: p.summary.series.name, n: p.summary.series.index })
    : ''
function go(p: HomeProject, lens = 'write', scene?: string) {
  // A Carnet goes back to the page last open (docs/specs/2026-12-06-carnet.md).
  if (p.summary.type === 'carnet') {
    const page = p.summary.lastPage?.id
    return router.push({
      name: 'lens',
      params: { projectId: p.summary.id, lens: 'world' },
      query: page ? { entry: page } : {},
    })
  }
  return router.push({
    name: 'lens',
    params: { projectId: p.summary.id, lens },
    query: scene ? { scene } : {},
  })
}
// The book on the card opens a crack while the card is hovered or focused; Continue writing and
// the cover open it into Write (useBookOpen). Board goes straight there.
const near = ref(false)
const coverBtn = ref<HTMLElement>()
const { opening, open: openBook, back } = useBookOpen()
function write(p: HomeProject) {
  void openBook(p.summary.id, coverBtn.value, () => go(p, 'write', p.activity.summary?.last?.id))
}
const place = usePlaceStore()
const native = useBackend().native
/** Continue, on a phone: the scene opens to write in it, its caret in and the keyboard up. */
function goOn(p: HomeProject) {
  if (phone.value && p.summary.type !== 'carnet') {
    place.writing = true
    native?.keyboard?.()
  }
  write(p)
}
function open(p: HomeProject, lens: string) {
  void go(p, lens)
}
</script>

<template>
  <div class="today">
    <HomePond class="pond" :rise="rise" :column="column" :tail="tail">
      <section
        v-if="latest"
        class="glass continue"
        @mouseenter="near = true"
        @mouseleave="near = false"
        @focusin="near = true"
        @focusout="near = false"
      >
        <button
          ref="coverBtn"
          type="button"
          class="cover-btn"
          :aria-label="t('home.open', { title: latest.summary.title })"
          @click="write(latest)"
        >
          <ProjectCover
            :project="latest.summary"
            :width="phone ? 60 : 104"
            :near="near"
            :opening="opening === latest.summary.id"
            :closing="back === latest.summary.id"
          />
        </button>
        <div class="text">
          <p v-if="ago(latest.at)" class="small">
            <time :datetime="latest.at" :title="exact(latest.at)">{{
              t('home.lastEdit', { when: ago(latest.at) })
            }}</time>
          </p>
          <h2>{{ latest.summary.title }}</h2>
          <p v-if="latest.summary.type === 'carnet'" class="where">
            {{ latest.summary.lastPage?.name }}
          </p>
          <p v-else-if="latest.activity.summary?.last" class="where">
            <template v-if="bookLabel(latest)">{{ bookLabel(latest) }} · </template>
            <template v-if="latest.activity.summary.last.chapter"
              >{{ latest.activity.summary.last.chapter }}
              <ChevronRight :size="14" :stroke-width="1.8" class="chevron" aria-hidden="true" />
            </template>
            {{ latest.activity.summary.last.scene }}
          </p>
          <blockquote
            v-if="latest.summary.type !== 'carnet' && latest.activity.summary?.last?.line"
            class="line"
          >
            {{ latest.activity.summary.last.line }}
          </blockquote>
          <p v-if="note" class="small note" data-testid="home-note">
            {{ t('sprint.lastTime', { note: note.note }) }}
          </p>
          <div class="actions">
            <button type="button" class="shiro-button primary" @click="goOn(latest)">
              <LensIcon :name="latest.summary.type === 'carnet' ? 'world' : 'write'" :size="16" />{{
                t('home.openWhereStopped')
              }}
            </button>
            <button
              v-if="latest.summary.type !== 'carnet'"
              type="button"
              class="shiro-button"
              @click="open(latest, 'board')"
            >
              <LensIcon name="board" :size="16" />{{ t('home.board') }}
            </button>
          </div>
        </div>
      </section>

      <template v-if="!phone" #foot>
        <!-- Today, on one slim line of glass: the count and its ring (or the week's rings), then
             the run; the whole line opens Progress. -->
        <div class="glass stats" :class="{ away, weekly }" data-testid="home-today">
          <RouterLink
            :to="{ name: 'settings', params: { section: 'progress' } }"
            class="see"
            :aria-label="t('home.seeProgress')"
          />
          <span
            v-if="weekly && !away"
            class="rings"
            role="img"
            :aria-label="t('rhythm.home.rings', { done: sessions, n: rhythm.perWeek, spare: 2 })"
          >
            <i v-for="(r, i) in rings" :key="i" :class="{ filled: r.filled, spare: r.spare }" />
          </span>
          <svg
            v-else-if="!away"
            class="goal-ring"
            width="26"
            height="26"
            viewBox="0 0 26 26"
            aria-hidden="true"
          >
            <circle
              cx="13"
              cy="13"
              :r="R"
              fill="none"
              stroke="var(--line-strong)"
              stroke-width="3"
            />
            <circle
              class="goal-arc"
              :class="{ empty: ratio === 0 }"
              pathLength="100"
              cx="13"
              cy="13"
              :r="R"
              fill="none"
              stroke="var(--ink)"
              stroke-width="3"
              :style="{ strokeDasharray: `${ratio * 100} 100` }"
              stroke-linecap="round"
              transform="rotate(-90 13 13)"
            />
          </svg>
          <span class="count">
            <span class="label">{{ weekly ? t('rhythm.home.thisWeek') : t('home.today') }}</span>
            <span v-if="away" class="line1">
              <b class="big faint">{{ t('rhythm.home.onBreak') }}</b>
              <span class="small">{{
                t('rhythm.home.until', { date: d(new Date(`${away.to}T12:00:00`), 'weekday') })
              }}</span>
            </span>
            <span v-else-if="weekly" class="line1">
              <b class="big">{{ n(sessions, 'count') }}</b>
              <span class="small">{{
                run.week.held
                  ? t('rhythm.home.ofHeld', { n: rhythm.perWeek })
                  : t('rhythm.home.ofWeek', { n: rhythm.perWeek })
              }}</span>
            </span>
            <span v-else class="line1">
              <b class="big">{{ n(today, 'count') }}</b>
              <span class="small" data-testid="home-today-of">{{
                target
                  ? t('home.todayOf', { target: n(target, 'count') })
                  : first !== null
                    ? t('home.todayFirst', { n: n(first, 'count'), of: n(FIRST_WORDS, 'count') })
                    : hints && !today
                      ? t('home.emptyToday.ring')
                      : t('home.todayWords')
              }}</span>
            </span>
          </span>
          <span class="streak">
            <b class="mid">{{ runBig }}</b>
            <span class="small">{{
              toHold
                ? toHold === 1
                  ? t('rhythm.home.oneMore')
                  : t('rhythm.home.more', { n: toHold }, toHold)
                : runSmall
            }}</span>
          </span>
          <button
            v-if="away"
            type="button"
            class="shiro-button small end"
            @click="rhythmStore.endBreak()"
          >
            {{ t('rhythm.endBreak') }}
          </button>
          <ChevronRight v-else :size="16" :stroke-width="1.8" class="go" aria-hidden="true" />
        </div>
      </template>
    </HomePond>
    <!-- A phone: Today is a few words after the date (2026-12-29; a ring in the header before);
         they open Progress, where the count and the run are in full. -->
    <Teleport v-if="phone" defer to="#home-today-slot">
      <span class="dot" aria-hidden="true">·</span>
      <RouterLink
        :to="{ name: 'settings', params: { section: 'progress' } }"
        class="today-line tap-tall"
        :aria-label="summary"
        :title="summary"
        data-testid="home-today"
        >{{ line }}<ChevronRight :size="14" :stroke-width="1.8" aria-hidden="true"
      /></RouterLink>
    </Teleport>

    <!-- Deadlines and the welcome offer, under the pond, only once there is one: each its own card. -->
    <aside v-if="side" class="side">
      <section v-if="deadlines.length" class="card">
        <p class="label">{{ t('home.deadlines') }}</p>
        <ul class="deadlines">
          <li v-for="x in deadlines" :key="x.p.summary.id">
            <!-- Its cover from Publish, else the cloth placeholder, as on Progress. It opens the book
                 in Write at the scene last worked on. -->
            <button
              type="button"
              class="thumb"
              :aria-label="t('home.open', { title: x.p.summary.title })"
              @click="go(x.p, 'write', x.p.activity.summary?.last?.id)"
            >
              <ProjectCover :project="x.p.summary" :width="30" />
            </button>
            <span class="dl-title">
              <template v-if="x.p.summary.series"
                >{{
                  t('home.seriesBook', {
                    series: x.p.summary.series.name,
                    n: x.p.summary.series.index,
                  })
                }}
                · </template
              >{{ x.p.summary.title }}
            </span>
            <span class="tag" :class="x.ok ? 'ok' : 'late'">{{
              x.ok ? t('home.onTrack') : t('home.behind')
            }}</span>
            <span class="small dl-line">{{
              t(weekly ? 'rhythm.home.deadlineLine' : 'home.deadlineLine', {
                date: d(new Date(`${x.p.activity.goals.deadline}T12:00:00`), 'month'),
                n: n(x.perDay, 'count'),
              })
            }}</span>
          </li>
        </ul>
      </section>
      <HomeWelcomeOffer />
    </aside>
  </div>
</template>

<style scoped>
/* Home's desk grid places the pond and the card under it (HomeView). */
.today {
  display: contents;
}
.pond {
  grid-area: pond;
  margin-bottom: 28px;
}
.side {
  grid-area: today;
  display: flex;
  flex-direction: column;
  gap: 28px;
  margin-bottom: 28px;
}
/* A phone: today's words after the date, on its line or whole on the next. */
.dot {
  margin: 0 6px;
}
.today-line {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  white-space: nowrap;
  color: var(--ink);
  text-decoration: none;
  font-variant-numeric: tabular-nums;
}
/* A full touch target around the small line. */
.today-line::after {
  content: '';
  position: absolute;
  inset: 50% -8px auto;
  height: var(--touch-target);
  transform: translateY(-50%);
}
.today-line:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
/* The glass of the sign-in page, on the pond. */
.glass {
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--sheet) 82%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
  backdrop-filter: blur(18px) saturate(1.1);
}
.card {
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  padding: 24px;
}
.continue {
  display: flex;
  gap: 28px;
  padding: 20px 28px 20px 20px;
  /* Open water between the book and the column, for the scene to show. */
  flex: 0 1 auto;
  max-width: 680px;
  min-width: 0;
}
.cover-btn {
  flex: none;
  align-self: flex-start;
  border: 0;
  padding: 0;
  background: transparent;
  border-radius: 6px;
}
.text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
h2 {
  margin: 0;
  font: var(--type-ui-stat);
  letter-spacing: -0.01em;
}
.small {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.where {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.chevron {
  display: inline;
  vertical-align: -1px;
  color: var(--ink-faint);
}
.line {
  margin: 12px 0;
  padding-left: 14px;
  border-left: 2px solid var(--line-strong);
  font: italic 400 17px/24px var(--font-serif);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
}
/* Today: one line of glass. The link covers it all; the End the break button sits over it. */
.stats {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px 10px 16px;
  border-radius: 22px;
}
.stats:hover {
  background: color-mix(in srgb, var(--sheet) 90%, transparent);
}
.see {
  position: absolute;
  inset: 0;
  border-radius: inherit;
}
.see:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.goal-ring {
  flex: none;
}
.count {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.label {
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.line1 {
  display: flex;
  align-items: baseline;
  gap: 6px;
  white-space: nowrap;
}
.big {
  font: 500 22px/26px var(--font-serif);
}
.faint {
  color: var(--ink-muted);
}
.streak {
  display: flex;
  flex-direction: column;
  margin-left: auto;
  text-align: right;
  min-width: 0;
}
.streak .small {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mid {
  font: 500 16px/22px var(--font-serif);
  white-space: nowrap;
}
.go {
  flex: none;
  color: var(--ink-faint);
}
.end {
  position: relative;
  flex: none;
}
.rings {
  display: flex;
  flex: none;
  gap: 5px;
}
.rings i {
  box-sizing: border-box;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid var(--ink);
}
.rings i.spare {
  border: 1.5px dashed var(--line-control);
}
.rings i.filled {
  background: var(--ink);
  border-color: var(--ink);
}
.side .label {
  margin: 0 0 12px;
  font: var(--type-ui-body);
}
.deadlines {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
/* A deadline: the book's cover on the left, beside both lines. */
.deadlines li {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 2px 8px;
}
.thumb {
  grid-row: 1 / span 2;
  margin-right: 6px;
  border: 0;
  padding: 0;
  background: transparent;
  border-radius: 4px 7px 7px 4px;
  cursor: pointer;
}
.dl-title {
  font: var(--type-ui-body);
  color: var(--ink);
}
.dl-line {
  grid-column: 2 / -1;
}
.tag {
  align-self: center;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  font: var(--type-ui-caption);
}
.tag.ok {
  color: var(--success);
  box-shadow: inset 0 0 0 1px var(--success);
}
.tag.late {
  color: var(--warning);
  box-shadow: inset 0 0 0 1px var(--warning);
}
/* Narrow: the cover over the text, so the title keeps its line. */
@container home-desk (max-width: 479px) {
  .continue {
    flex-direction: column;
  }
}
/* A phone (2026-12-03, "A"): a small cover beside the title and where the writer was, one
   wide button to go on under them. The last line stays in Write, to keep the heron in view. */
@media (max-width: 699px) {
  .continue {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 2px 14px;
    padding: 14px;
  }
  .text {
    display: contents;
  }
  .cover-btn {
    grid-row: 1 / span 3;
    align-self: center;
  }
  .text > * {
    grid-column: 2;
  }
  .where {
    font: var(--type-ui-meta);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .line {
    display: none;
  }
  .text > .note,
  .actions {
    grid-column: 1 / -1;
  }
  .actions {
    padding-top: 12px;
  }
  .actions .primary {
    flex: 1;
    justify-content: center;
  }
}
@container home-desk (max-width: 939px) {
  .continue {
    max-width: none;
  }
}
/* The arc draws itself in when it appears, and follows the words as they come. */
.goal-arc {
  transition:
    stroke-dasharray var(--dur-drawer) var(--ease),
    opacity var(--dur-press) var(--ease);
  animation: goal-draw var(--dur-slow) var(--ease-out) backwards;
}
.goal-arc.empty {
  opacity: 0;
}
@keyframes goal-draw {
  from {
    stroke-dasharray: 0 100;
  }
}
@media (prefers-reduced-motion: reduce) {
  .goal-arc {
    animation: none;
  }
}
</style>
