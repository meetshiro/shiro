<script setup lang="ts">
import { bestMinute, localDay, reachedAt, sprintPace, sprintWeek, usualPace } from '@shiro/core'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { todayLine } from '../../composables/todayLine'
import DialogHeron from '../base/DialogHeron.vue'
import GoalRing from '../base/GoalRing.vue'
import { clock, useSprintStore } from '../../stores/sprint'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWriterStore } from '../../stores/writer'

// After a sprint, a ledger: the words first, the pace against the writer's own usual, the words of
// each minute, the target as "47 of 250" (what is left can carry into the next sprint), where the
// day stands, the week's sprints as a strip, and where the writer stopped, with a note for next
// time. With breaks on, it stays open through the break and counts down to the next sprint.
const { t, n, locale } = useI18n()
const sprint = useSprintStore()
const workspace = useWorkspaceStore()
const writer = useWriterStore()

const last = computed(() => sprint.cycle.at(-1) ?? null)
const onBreak = computed(() => sprint.here && sprint.run?.phase === 'break')
const hit = computed(() => !!last.value?.target && last.value.words >= last.value.target)
/** The heron on the summary: it lands when the target is reached, dozes through a break. */
const heron = computed(() =>
  onBreak.value ? 'heron-offline' : hit.value ? 'heron-land' : 'heron-empty',
)
const cycleWords = computed(() => sprint.cycle.reduce((s, x) => s + x.words, 0))
const today = computed(() => Math.max(0, workspace.today))
const pace = computed(() => (last.value ? sprintPace(last.value.words, last.value.seconds) : 0))
/** The usual pace before this cycle, to compare with: the writer against themselves only. */
const usual = computed(() => usualPace(sprint.history.filter((x) => !sprint.cycle.includes(x))))

// The minutes: a bar for each, the best one in ink.
const minutes = computed(() => {
  const per = last.value?.perMinute
  return per && per.length >= 2 && last.value!.words > 0 ? per : null
})
const best = computed(() => (minutes.value ? bestMinute(minutes.value) : null))
const tallest = computed(() => Math.max(1, ...(minutes.value ?? [])))
const reached = computed(() => {
  const s = last.value
  if (!s?.target || !hit.value || !s.perMinute) return null
  const at = reachedAt(s.perMinute, s.target)
  return at === null ? null : clock(at * 1000)
})
const share = computed(() =>
  last.value?.target ? Math.min(100, Math.round((100 * last.value.words) / last.value.target)) : 0,
)
const short = computed(() =>
  last.value?.target && !hit.value ? last.value.target - last.value.words : 0,
)
/** What is left of the target goes into the next sprint, unless the writer turns it off. */
const carry = ref(true)

// The week: each day's sprints as dots, sized by their words.
const week = computed(() => sprintWeek(sprint.history, localDay()))
const weekCount = computed(() => week.value.reduce((s, d) => s + d.words.length, 0))
const weekWords = computed(() =>
  week.value.reduce((s, d) => s + d.words.reduce((a, w) => a + w, 0), 0),
)
const dot = (w: number) => Math.round(Math.max(5, Math.min(14, 4 + Math.sqrt(w) / 2)))
const weekday = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d).toLocaleDateString(locale.value, { weekday: 'narrow' })
}

// A note for next time, kept with the sprint once the summary closes, however it closes. It waits
// behind "Add a note" unless the sprint already has one.
const note = ref('')
const noting = ref(false)
const noteField = ref<HTMLTextAreaElement | null>(null)
watch(
  () => last.value?.at,
  () => {
    note.value = last.value?.note ?? ''
    noting.value = !!note.value
    carry.value = true
  },
  { immediate: true },
)
watch(
  () => sprint.summaryOpen,
  (o, was) => {
    if (was && !o && note.value.trim() !== (last.value?.note ?? ''))
      void sprint.saveNote(note.value)
  },
)
async function addNote() {
  noting.value = true
  await nextTick()
  noteField.value?.focus()
}
function noteKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    sprint.summaryOpen = false
  }
}

async function again() {
  await sprint.start({}, last.value?.scene, carry.value && short.value ? short.value : undefined)
}
</script>

<template>
  <DialogRoot v-model:open="sprint.summaryOpen">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <!-- Time can run out mid-sentence: keys still being typed must not press a button. -->
      <DialogContent
        v-if="last"
        class="shiro-dialog sprint-summary"
        tabindex="-1"
        @open-auto-focus.prevent="($event.target as HTMLElement | null)?.focus()"
        @focus-outside.prevent
      >
        <DialogHeron :name="heron" />
        <DialogTitle class="shiro-dialog-title">{{ t('sprint.done') }}</DialogTitle>
        <p class="words">{{ t('sprint.wrote', { words: n(last.words, 'count') }, last.words) }}</p>
        <p class="shiro-dialog-text">
          {{
            t(
              'sprint.took',
              {
                minutes: Math.max(1, Math.round(last.seconds / 60)),
                pace: n(pace, 'count'),
              },
              pace,
            )
          }}
        </p>
        <p v-if="usual && last.seconds >= 300" class="shiro-dialog-text" data-testid="sprint-usual">
          {{
            pace > usual
              ? t('sprint.aboveUsual', { usual: n(usual, 'count') })
              : t('sprint.usual', { usual: n(usual, 'count') })
          }}
        </p>

        <figure v-if="minutes" class="minutes" data-testid="sprint-minutes">
          <div
            class="bars"
            role="img"
            :aria-label="
              t('sprint.minutesChart', { words: minutes.map((w) => n(w, 'count')).join(', ') })
            "
          >
            <i
              v-for="(w, i) in minutes"
              :key="i"
              :class="{ best: best?.index === i }"
              :style="{ height: `${Math.max(4, (w / tallest) * 100)}%` }"
              :title="t('sprint.minuteTip', { n: i + 1, words: n(w, 'count') }, w)"
            />
          </div>
          <figcaption>
            <span>1</span>
            <span v-if="best">{{
              t('sprint.best', { n: best.index + 1, words: n(best.words, 'count') }, best.words)
            }}</span>
            <span>{{ minutes.length }}</span>
          </figcaption>
        </figure>

        <div v-if="last.target" class="target" data-testid="sprint-target">
          <p class="line">
            <span>{{
              t('sprint.of', { words: n(last.words, 'count'), target: n(last.target, 'count') })
            }}</span>
            <span class="muted">{{
              hit
                ? reached
                  ? t('sprint.reachedAt', { time: reached })
                  : t('sprint.reachedShort')
                : `${share}%`
            }}</span>
          </p>
          <div class="bar" aria-hidden="true"><span :style="{ width: `${share}%` }" /></div>
          <p v-if="hit" class="shiro-dialog-text">
            {{
              last.words > last.target
                ? t('sprint.past', { n: n(last.words - last.target, 'count') })
                : t('sprint.reached', { target: n(last.target, 'count') })
            }}
          </p>
          <label v-else-if="!onBreak" class="carry">
            <input v-model="carry" type="checkbox" role="switch" data-testid="sprint-carry" />
            {{ t('sprint.carry', { n: n(short, 'count') }, short) }}
          </label>
        </div>

        <div class="day">
          <p class="shiro-dialog-text today">
            <GoalRing v-if="workspace.dailyGoal" :done="today" :target="workspace.dailyGoal" />
            {{ todayLine(t, n, today, workspace.dailyGoal) }}
          </p>
          <p v-if="writer.run.n" class="shiro-dialog-text">
            {{
              writer.run.mode === 'weekly'
                ? t('rhythm.pop.weeks', { n: writer.run.n }, writer.run.n)
                : t('goals.streak', { n: writer.run.n }, writer.run.n)
            }}
          </p>
          <p v-if="sprint.cycle.length > 1" class="shiro-dialog-text">
            {{
              t(
                'sprint.cycle',
                { n: sprint.cycle.length, words: n(cycleWords, 'count') },
                sprint.cycle.length,
              )
            }}
          </p>
        </div>

        <figure
          v-if="weekCount > 1"
          class="week"
          role="img"
          :aria-label="t('sprint.week', { n: weekCount, words: n(weekWords, 'count') }, weekCount)"
          data-testid="sprint-week"
        >
          <span v-for="d in week" :key="d.day" class="day-col">
            <span class="dots">
              <i
                v-for="(w, i) in d.words"
                :key="i"
                :style="{ width: `${dot(w)}px`, height: `${dot(w)}px` }"
              />
            </span>
            <small>{{ weekday(d.day) }}</small>
          </span>
        </figure>

        <template v-if="sprint.canNote">
          <p v-if="sprint.lastLine" class="stopped" data-testid="sprint-stopped">
            {{ t('sprint.stoppedAt', { line: sprint.lastLine }) }}
          </p>
          <label v-if="noting" class="shiro-field note">
            {{ t('sprint.note') }}
            <textarea
              ref="noteField"
              v-model="note"
              class="shiro-input"
              rows="2"
              maxlength="500"
              :placeholder="t('sprint.notePlaceholder')"
              data-testid="sprint-note"
              @keydown="noteKey"
            />
            <small>{{ t('sprint.noteHint') }}</small>
          </label>
          <button
            v-else
            type="button"
            class="add-note"
            data-testid="sprint-add-note"
            @click="addNote"
          >
            {{ t('sprint.addNote') }}
          </button>
        </template>

        <p v-if="onBreak" class="shiro-dialog-text next" role="timer">
          {{ t('sprint.nextIn', { time: clock(sprint.left) }) }}
        </p>
        <div class="shiro-dialog-actions">
          <template v-if="onBreak">
            <button type="button" class="shiro-button" @click="sprint.stop()">
              {{ t('sprint.stop') }}
            </button>
            <button type="button" class="shiro-button primary" @click="sprint.skipBreak()">
              {{ t('sprint.skipBreak') }}
            </button>
          </template>
          <template v-else>
            <button type="button" class="shiro-button" @click="sprint.summaryOpen = false">
              {{ t('sprint.close') }}
            </button>
            <button type="button" class="shiro-button primary" @click="again">
              {{
                carry && short
                  ? t('sprint.againLeft', { n: n(short, 'count') }, short)
                  : t('sprint.again')
              }}
            </button>
          </template>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
/* The heron stands on the top edge. */
.sprint-summary {
  overflow: visible;
}
.sprint-summary:focus {
  outline: none;
}
.sprint-summary .words {
  margin: 0 0 4px;
  font: var(--type-display);
  font-variant-numeric: tabular-nums;
}
.sprint-summary .day {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: var(--space-4);
}
.sprint-summary .today {
  display: flex;
  align-items: center;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}
.sprint-summary .next {
  margin-top: var(--space-4);
  color: var(--ink);
}
</style>

<style scoped>
.minutes {
  margin: var(--space-4) 0 0;
}
.bars {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 56px;
}
.bars i {
  flex: 1;
  min-width: 2px;
  border-radius: 2px 2px 1px 1px;
  background: var(--line-strong);
}
.bars i.best {
  background: var(--ink);
}
figcaption {
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.target {
  margin-top: var(--space-4);
}
.target .line {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 6px;
  font: var(--type-ui-body);
  font-variant-numeric: tabular-nums;
}
.target .muted {
  color: var(--ink-muted);
}
.target .bar {
  height: 4px;
  border-radius: 2px;
  background: var(--line-strong);
  overflow: hidden;
}
.target .bar span {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--ink);
}
.target .shiro-dialog-text {
  margin-top: 6px;
}
.carry {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: var(--space-3);
  font: var(--type-ui-body);
}
.carry input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--ink);
}
.week {
  display: flex;
  justify-content: space-between;
  margin: var(--space-4) 0 0;
  padding-top: var(--space-3);
  border-top: 1px solid var(--line);
}
.day-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  flex: 1;
}
.dots {
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  justify-content: flex-start;
  gap: 3px;
  min-height: 34px;
}
.dots i {
  border-radius: 50%;
  background: var(--ink);
}
.day-col small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.stopped {
  margin: var(--space-4) 0 0;
  padding-left: 12px;
  border-left: 2px solid var(--line-strong);
  font: italic 400 17px/1.45 var(--font-serif);
  color: var(--ink-muted);
}
.note {
  margin-top: var(--space-3);
}
.note textarea {
  width: 100%;
  resize: vertical;
  font: var(--type-ui-body);
}
.add-note {
  align-self: flex-start;
  margin-top: var(--space-3);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.add-note:hover {
  color: var(--ink);
}
</style>
