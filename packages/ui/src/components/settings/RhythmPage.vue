<script setup lang="ts">
import { MAX_BREAK_DAYS, MAX_PER_WEEK, MIN_PER_WEEK, localDay, shiftDay } from '@shiro/core'
import { Minus, Plus } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { digitsOf, regroup, skipSeparator } from '../../composables/groupedDigits'
import { useDaysInWords } from '../../composables/useDaysInWords'
import { useNoticesStore } from '../../stores/notices'
import { useRemindersStore } from '../../stores/reminders'
import { useRhythmStore } from '../../stores/rhythm'

// You › Rhythm (docs/goals): how Shiro counts the writer's writing, for every book. Freely (no run,
// no reminders, only the words), a few times a week (sessions that hold a week) or every day (a run
// of days, with writing days), what makes a day count, forgiving a slip, and a break. Switching
// works the run out again from the days.
const { t, d, n } = useI18n()
const group = (x: number) => n(x, 'count')
const store = useRhythmStore()
const notices = useNoticesStore()
const reminders = useRemindersStore()
const r = computed(() => store.rhythm)
const weekly = computed(() => store.weekly)
const free = computed(() => store.free)
const daily = computed(() => !weekly.value && !free.value)
const ALL = [0, 1, 2, 3, 4, 5, 6]
const { words: daysInWords, name, WEEK } = useDaysInWords()
/** Turns a writing day on or off; one day at least stays on, and all seven are every day. */
function toggleDay(i: number) {
  const set = new Set(r.value.writingDays ?? ALL)
  if (set.has(i)) set.delete(i)
  else set.add(i)
  if (!set.size) return
  store.set({ writingDays: set.size === 7 ? undefined : [...set] })
}
const on = (i: number) => !r.value.writingDays || r.value.writingDays.includes(i)

const minimumOn = computed(() => !!r.value.minimum)
const minimumDraft = ref(r.value.minimum ?? 200)
function setMinimum(on: boolean) {
  store.set({ minimum: on ? Math.max(1, minimumDraft.value || 200) : undefined })
}
function saveMinimum(v: number) {
  minimumDraft.value = v
  if (Number.isInteger(v) && v > 0) store.set({ minimum: v })
}

const today = localDay()
const lastDay = shiftDay(today, MAX_BREAK_DAYS - 1)
const breakTo = ref(shiftDay(today, 6))
const longDate = (iso: string) => d(new Date(`${iso}T12:00:00`), 'day')
function takeBreak() {
  store.startBreak(breakTo.value || today)
  if (reminders.notices.breaks && store.currentBreak)
    notices.say({
      text: t('rhythm.notice.break', { date: longDate(store.currentBreak.to) }),
      key: 'rhythm-break',
    })
}
</script>

<template>
  <p class="intro">{{ t('rhythm.page.intro') }}</p>
  <div class="shiro-islands" data-testid="rhythm-page">
    <section class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('rhythm.page.keepCount') }}</b>
          <small>{{ t('rhythm.page.keepCountHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('rhythm.page.keepCount')">
          <button
            type="button"
            role="radio"
            data-testid="rhythm-free"
            :aria-checked="free"
            :class="{ on: free }"
            @click="store.set({ mode: 'free' })"
          >
            {{ t('rhythm.freely') }}
          </button>
          <button
            type="button"
            role="radio"
            data-testid="rhythm-weekly"
            :aria-checked="weekly"
            :class="{ on: weekly }"
            @click="store.set({ mode: 'weekly' })"
          >
            {{ t('rhythm.fewTimes') }}
          </button>
          <button
            type="button"
            role="radio"
            data-testid="rhythm-daily"
            :aria-checked="daily"
            :class="{ on: daily }"
            @click="store.set({ mode: 'daily' })"
          >
            {{ t('rhythm.everyDay') }}
          </button>
        </div>
      </div>

      <p v-if="free" class="small free-note" data-testid="rhythm-free-note">
        {{ t('rhythm.page.freeHint') }}
      </p>

      <div v-if="weekly" class="row">
        <div>
          <b>{{ t('rhythm.page.perWeek') }}</b>
          <small>{{ t('rhythm.page.perWeekHint', { n: r.perWeek }, r.perWeek) }}</small>
        </div>
        <div class="stepper">
          <button
            type="button"
            class="action icon"
            :aria-label="t('rhythm.page.fewer')"
            :disabled="r.perWeek <= MIN_PER_WEEK"
            @click="store.set({ perWeek: r.perWeek - 1 })"
          >
            <Minus :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <b class="mono-count" data-testid="rhythm-per-week" aria-live="polite">{{ r.perWeek }}</b>
          <button
            type="button"
            class="action icon"
            :aria-label="t('rhythm.page.more')"
            :disabled="r.perWeek >= MAX_PER_WEEK"
            @click="store.set({ perWeek: r.perWeek + 1 })"
          >
            <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div v-else-if="daily" class="row">
        <div>
          <b>{{ t('publish.goals.writingDays') }}</b>
          <small>{{ t('rhythm.writingDaysHint') }}</small>
        </div>
        <div class="days-field">
          <span class="small" data-testid="goal-days">{{ daysInWords(r.writingDays) }}</span>
          <div class="days" role="group" :aria-label="t('publish.goals.writingDays')">
            <button
              v-for="i in WEEK"
              :key="i"
              type="button"
              class="day tap-tall"
              :aria-pressed="on(i)"
              :aria-label="name(i, 'long')"
              :data-testid="`goal-day-${i}`"
              @click="toggleDay(i)"
            >
              {{ name(i, 'narrow') }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <section v-if="!free" class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('rhythm.page.counts') }}</b>
          <small>{{ t('rhythm.page.countsHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('rhythm.page.counts')">
          <button
            type="button"
            role="radio"
            :aria-checked="!minimumOn"
            :class="{ on: !minimumOn }"
            @click="setMinimum(false)"
          >
            {{ t('rhythm.page.anyWord') }}
          </button>
          <button
            type="button"
            role="radio"
            data-testid="rhythm-minimum"
            :aria-checked="minimumOn"
            :class="{ on: minimumOn }"
            @click="setMinimum(true)"
          >
            {{ t('rhythm.page.aMinimum') }}
          </button>
        </div>
      </div>
      <div v-if="minimumOn" class="row">
        <div>
          <b
            ><label for="rhythm-minimum-words">{{ t('rhythm.page.minimum') }}</label></b
          >
          <small>{{ t('rhythm.page.minimumHint') }}</small>
        </div>
        <span class="field">
          <input
            id="rhythm-minimum-words"
            inputmode="numeric"
            autocomplete="off"
            class="shiro-input"
            data-testid="rhythm-minimum-words"
            :value="r.minimum ? group(r.minimum) : ''"
            @beforeinput="skipSeparator"
            @input="regroup($event.target as HTMLInputElement, group)"
            @change="saveMinimum(Number(digitsOf(($event.target as HTMLInputElement).value)))"
          />
          <span class="small">{{ t('publish.goals.unitWords') }}</span>
        </span>
      </div>
      <div class="row">
        <div>
          <b>{{ t('rhythm.page.forgive') }}</b>
          <small>{{
            weekly ? t('rhythm.page.forgiveWeekly') : t('rhythm.page.forgiveDaily')
          }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          data-testid="rhythm-forgive"
          :aria-checked="r.forgive"
          :aria-label="t('rhythm.page.forgive')"
          @click="store.set({ forgive: !r.forgive })"
        />
      </div>
    </section>

    <section v-if="!free" class="shiro-island">
      <div v-if="store.currentBreak" class="row">
        <div>
          <b>{{ t('rhythm.page.onBreak', { date: longDate(store.currentBreak.to) }) }}</b>
          <small>{{ t('rhythm.page.breakHint') }}</small>
        </div>
        <button
          type="button"
          class="action"
          data-testid="rhythm-end-break"
          @click="store.endBreak()"
        >
          {{ t('rhythm.endBreak') }}
        </button>
      </div>
      <div v-else class="row">
        <div>
          <b
            ><label for="rhythm-break-to">{{ t('rhythm.page.takeBreak') }}</label></b
          >
          <small>{{ t('rhythm.page.breakHint') }}</small>
        </div>
        <span class="field">
          <span class="small">{{ t('rhythm.page.until') }}</span>
          <input
            id="rhythm-break-to"
            v-model="breakTo"
            type="date"
            class="shiro-input"
            :min="today"
            :max="lastDay"
            data-testid="rhythm-break-to"
          />
          <button type="button" class="action" data-testid="rhythm-take-break" @click="takeBreak">
            {{ t('rhythm.page.takeBreakAction') }}
          </button>
        </span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.intro {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.stepper,
.field {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.stepper b {
  min-width: 2ch;
  text-align: center;
  font: var(--type-ui-stat);
}
.field input[type='number'] {
  width: 96px;
}
.small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.free-note {
  margin: 0;
  padding: 0 16px 14px;
}
.days-field {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.days {
  display: inline-flex;
  gap: 6px;
}
.day {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid var(--line-strong);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
}
.day[aria-pressed='true'] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--sheet);
}
</style>
