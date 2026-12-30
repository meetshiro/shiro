<script setup lang="ts">
import { localDay } from '@shiro/core'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { todayLine } from '../../composables/todayLine'
import { useRouter } from 'vue-router'
import GoalRing from '../base/GoalRing.vue'
import { useDaySplit } from '../../composables/useDaySplit'
import { useForecast } from '../../composables/useForecast'
import { useRhythmStore } from '../../stores/rhythm'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWriterStore } from '../../stores/writer'

// The goal ring and its popover: today's words (this week's sessions, in a weekly rhythm), the run
// and the book, read at a glance. The book's goals are set in one place, Publish > Goals, where the
// popover's link goes; the rhythm in You > Rhythm (docs/goals).
const { t, n, d } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()
const open = defineModel<boolean>('open', { default: false })
const rhythm = useRhythmStore()
const writer = useWriterStore()
const weekly = computed(() => rhythm.weekly)
const perWeek = computed(() => rhythm.rhythm.perWeek)
const sessions = computed(() => writer.run.week.sessions)
/** The run line: days or weeks in a row, or how to start one. */
const runLine = computed(() => {
  const r = writer.run
  if (rhythm.free) return t('rhythm.free.weekWords', { n: n(r.weekWords, 'count') }, r.weekWords)
  if (weekly.value)
    return r.weeks
      ? t('rhythm.pop.weeks', { n: r.weeks }, r.weeks)
      : t('rhythm.pop.noWeeks', { n: perWeek.value }, perWeek.value)
  return r.days.days ? t('goals.streak', { n: r.days.days }, r.days.days) : t('goals.noStreak')
})
/** Daily: the day this week's run forgave, if any. */
const forgivenLine = computed(() => {
  if (weekly.value || rhythm.free) return ''
  const f = writer.run.days.forgiven[0]
  return f ? t('rhythm.pop.forgiven', { date: d(new Date(`${f}T12:00:00`), 'weekday') }) : ''
})

const done = computed(() => Math.max(0, workspace.today))
/** Today's number, or 0 when the writer has set no daily goal and no deadline. */
const target = computed(() => workspace.dailyGoal)
const words = computed(() => workspace.vault?.words ?? 0)
const bookTarget = computed(() => workspace.goals.target ?? 0)
const pct = (a: number, b: number) => (b ? Math.min(100, Math.round((100 * a) / b)) : 0)
const percent = computed(() => pct(done.value, target.value))
// Without a daily number the ring follows the book target, when there is one.
const daily = computed(() => !!target.value || !bookTarget.value)
const ring = computed(() =>
  weekly.value
    ? { done: sessions.value, target: perWeek.value }
    : daily.value
      ? { done: done.value, target: target.value }
      : { done: words.value, target: bookTarget.value },
)
const tip = computed(() =>
  weekly.value
    ? t('rhythm.pop.tip', { done: sessions.value, n: perWeek.value })
    : daily.value
      ? t('shell.goal', { done: n(done.value, 'count'), target: n(target.value, 'count') })
      : t('goals.book', { words: n(words.value, 'count'), target: n(bookTarget.value, 'count') }),
)
const ringLabel = computed(() =>
  weekly.value
    ? t('rhythm.pop.label', { percent: pct(sessions.value, perWeek.value) })
    : daily.value
      ? t('shell.goalLabel', { percent: percent.value })
      : t('shell.bookLabel', { percent: pct(words.value, bookTarget.value) }),
)

const plan = computed(() => {
  const g = workspace.goals
  if (!g.target || !g.deadline || g.deadline < localDay()) return null
  return t(weekly.value ? 'rhythm.pop.perSession' : 'goals.perDay', {
    n: n(target.value, 'count'),
    target: n(g.target, 'count'),
    date: d(new Date(`${g.deadline}T12:00:00`), 'day'),
  })
})
const fc = useForecast()
const daySplit = useDaySplit()
const split = computed(() => daySplit(workspace.todayStats))
const anyGoal = computed(() => !!(workspace.goals.daily || workspace.goals.target))

function edit() {
  open.value = false
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
    query: { section: 'goals' },
  })
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger class="goal-trigger tap" :aria-label="`${ringLabel}. ${tip}`">
      <GoalRing
        :done="ring.done"
        :target="ring.target"
        :tip="tip"
        :label="ringLabel"
        aria-hidden="true"
      />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent class="goal-pop" align="end" :side-offset="6" :aria-label="t('goals.label')">
        <template v-if="weekly">
          <p class="kicker">{{ t('rhythm.home.thisWeek') }}</p>
          <p class="big" data-testid="goal-sessions">
            {{ t('rhythm.pop.sessions', { done: sessions, n: perWeek }, perWeek) }}
          </p>
          <div class="bar" aria-hidden="true">
            <span :style="{ width: `${pct(sessions, perWeek)}%` }" />
          </div>
          <p class="muted">
            {{ todayLine(t, n, done, target) }}
          </p>
        </template>
        <template v-else>
          <p class="kicker">{{ t('goals.today') }}</p>
          <template v-if="target">
            <p class="big">
              {{ t('goals.of', { done: n(done, 'count'), target: n(target, 'count') }) }}
            </p>
            <div class="bar" aria-hidden="true"><span :style="{ width: `${percent}%` }" /></div>
          </template>
          <p v-else class="big">{{ t('goals.wordsToday', { n: n(done, 'count') }, done) }}</p>
        </template>
        <p v-if="split" class="muted split" :title="t('goals.splitHint')" data-testid="goal-split">
          {{ split }}
        </p>
        <p class="muted" data-testid="goal-run">{{ runLine }}</p>
        <p v-if="forgivenLine" class="muted">{{ forgivenLine }}</p>
        <p v-if="workspace.goals.target" class="muted">
          {{
            t('goals.book', {
              words: n(words, 'count'),
              target: n(workspace.goals.target, 'count'),
            })
          }}
        </p>
        <p v-if="plan" class="muted">{{ plan }}</p>
        <!-- With a deadline the plan line says the rest: only the status, with the finish on hover. -->
        <p
          v-if="fc.forecast.value"
          class="muted"
          :title="fc.status.value ? fc.line.value : undefined"
          data-testid="goal-forecast"
        >
          {{ fc.statusText.value || fc.line.value }}
        </p>
        <div class="goal-foot">
          <button type="button" class="shiro-button" data-testid="goal-edit" @click="edit">
            {{ anyGoal ? t('goals.edit') : t('goals.set') }}
          </button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.goal-trigger {
  display: inline-flex;
  border: 0;
  padding: 0;
  border-radius: var(--radius-md);
  background: transparent;
}
.goal-trigger:hover {
  background: var(--hover);
}
</style>

<style>
.goal-pop {
  z-index: 30;
  width: 300px;
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
}
.goal-pop .kicker {
  margin: 0;
  font: var(--type-overline);
  color: var(--ink-faint);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.goal-pop .big {
  margin: 4px 0 8px;
  font: 500 20px/26px var(--font-serif);
}
.goal-pop .bar {
  height: 4px;
  border-radius: 2px;
  background: var(--line-strong);
  overflow: hidden;
}
.goal-pop .bar span {
  display: block;
  height: 100%;
  background: var(--ink);
}
.goal-pop .muted {
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.goal-pop .goal-foot {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
}
/* Shared with the sprint popover, which holds two fields side by side. */
.goal-pop .row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-2);
}
</style>
