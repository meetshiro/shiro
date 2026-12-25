<script setup lang="ts">
import { suggestTarget } from '@shiro/core'
import { useIntervalFn } from '@vueuse/core'
import { Bell, BellOff, Timer } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePresenceStore } from '../../stores/presence'
import { clock, useSprintStore } from '../../stores/sprint'
import DigitsInput from '../base/DigitsInput.vue'
import SprintDial from './SprintDial.vue'

// The sprint timer in the sheet header. At rest, a timer button whose popover sets a sprint up on a
// dial: the length, a word target (suggested from the writer's usual pace), one sprint or a cycle
// with breaks. While a sprint runs the button is a ring: the outer arc is the time left, the inner
// one the words toward the target. Its popover has the time, the words against the pace, the
// rounds, and pauses, ends or skips the break.
const { t, n } = useI18n()
const sprint = useSprintStore()
const open = defineModel<boolean>('open', { default: false })

const run = computed(() => (sprint.here ? sprint.run : null))
const time = computed(() => clock(sprint.left))
const target = computed(() => sprint.target)
const writing = computed(() => run.value?.phase === 'sprint')
/** How far through the phase, 0 to 1. */
const through = computed(() => {
  const r = run.value
  return r && r.length ? Math.min(1, 1 - sprint.left / r.length) : 0
})
const wordShare = computed(() => (target.value ? Math.min(1, sprint.words / target.value) : 0))
/** Words ahead of a steady pace to the target (behind when below zero). */
const ahead = computed(() =>
  target.value ? Math.round(sprint.words - target.value * through.value) : 0,
)
const lastMinute = computed(
  () => writing.value && !sprint.paused && (sprint.grace || sprint.left <= 60_000),
)
const wordsLine = computed(() =>
  target.value
    ? t('sprint.of', { words: n(sprint.words, 'count'), target: n(target.value, 'count') })
    : t('sprint.words', { words: n(sprint.words, 'count') }, sprint.words),
)
const paceLine = computed(() => {
  const a = ahead.value
  if (Math.abs(a) < 1) return t('sprint.onPace')
  return a > 0
    ? t('sprint.ahead', { n: n(a, 'count') }, a)
    : t('sprint.behind', { n: n(-a, 'count') }, -a)
})
const pillLabel = computed(() => {
  if (run.value?.phase === 'break') return t('sprint.pillBreak', { time: time.value })
  if (sprint.grace) return t('sprint.pillGrace', { words: wordsLine.value })
  return t('sprint.pill', { time: time.value, words: wordsLine.value })
})
const heading = computed(() => {
  const r = run.value
  if (!r) return t('sprint.label')
  if (r.phase === 'break') return t('sprint.onBreak')
  return showRounds.value
    ? t('sprint.round', { n: r.round, total: sprint.plan.rounds })
    : t('sprint.label')
})
const showRounds = computed(() => !!run.value && !run.value.joined && sprint.plan.breaks)

// The ring: two arcs on a 28px button.
const R1 = 11
const R2 = 6.5
const C1 = 2 * Math.PI * R1
const C2 = 2 * Math.PI * R2
const timeDash = computed(() => `${(C1 * (1 - through.value)).toFixed(2)} ${C1.toFixed(2)}`)
const wordDash = computed(() => `${(C2 * wordShare.value).toFixed(2)} ${C2.toFixed(2)}`)
/** The ring pulses once as the last minute starts. */
const pulse = ref(false)
watch(lastMinute, (on) => {
  if (!on) return
  pulse.value = true
  setTimeout(() => (pulse.value = false), 1300)
})

// In a cloud book: the others sprinting right now, to join before starting, or to write beside.
const presence = usePresenceStore()
const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 1000)
const sprinters = computed(() => presence.sprinters(now.value))
async function join(endsAt: number) {
  open.value = false
  await sprint.join(endsAt)
}

// Setting up: the plan last used comes back on the dial.
const form = ref({ minutes: 25, target: '', breaks: false, breakMinutes: '5', rounds: '4' })
watch(
  open,
  (o) => {
    if (!o || run.value) return
    const p = sprint.plan
    form.value = {
      minutes: Math.max(5, Math.min(60, p.minutes)),
      target: p.target ? String(p.target) : '',
      breaks: p.breaks,
      breakMinutes: String(p.breakMinutes),
      rounds: String(p.rounds),
    }
  },
  { immediate: true },
)
const suggested = computed(() =>
  sprint.usual ? suggestTarget(sprint.usual, form.value.minutes) : undefined,
)
const startLabel = computed(() =>
  form.value.breaks
    ? t('sprint.startCycle', { rounds: num(form.value.rounds, 12) ?? 4, n: form.value.minutes })
    : t('sprint.startLength', { n: form.value.minutes }),
)
function num(s: string, max: number) {
  const v = Number.parseInt(s, 10)
  return Number.isFinite(v) && v > 0 ? Math.min(v, max) : undefined
}
async function start() {
  const f = form.value
  open.value = false
  await sprint.start({
    minutes: f.minutes,
    target: num(f.target, 99_999),
    breaks: f.breaks,
    breakMinutes: num(f.breakMinutes, 60) ?? 5,
    rounds: num(f.rounds, 12) ?? 4,
  })
}
function toggleChime() {
  sprint.plan.chime = !sprint.plan.chime
}
async function end() {
  open.value = false
  await sprint.stop()
}
async function skip() {
  open.value = false
  await sprint.skipBreak()
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <!-- One button for both states: the popover stays anchored to it when a sprint starts. -->
    <PopoverTrigger
      class="sprint-trigger"
      :class="{
        running: run,
        paused: sprint.paused,
        rest: run?.phase === 'break',
        last: lastMinute,
        pulse,
      }"
      :aria-label="run ? pillLabel : t('sprint.label')"
      :title="run ? pillLabel : t('sprint.label')"
      data-testid="sprint-trigger"
    >
      <svg
        v-if="run"
        class="sring"
        width="28"
        height="28"
        viewBox="0 0 28 28"
        aria-hidden="true"
        data-testid="sprint-ring"
      >
        <circle cx="14" cy="14" :r="R1" class="track" />
        <circle
          cx="14"
          cy="14"
          :r="R1"
          class="time"
          :stroke-dasharray="timeDash"
          transform="rotate(-90 14 14)"
        />
        <template v-if="writing && target">
          <circle cx="14" cy="14" :r="R2" class="track" />
          <circle
            cx="14"
            cy="14"
            :r="R2"
            class="words"
            :class="{ empty: !sprint.words }"
            :stroke-dasharray="wordDash"
            transform="rotate(-90 14 14)"
          />
        </template>
        <circle v-else-if="writing" cx="14" cy="14" r="3" class="dot" />
      </svg>
      <Timer v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
      <!-- Running, the ring becomes a chip with the time left, readable at a glance (pick 3B). -->
      <span v-if="run" class="chip-time" aria-hidden="true" data-testid="sprint-time">{{
        time
      }}</span>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="goal-pop sprint-pop"
        align="end"
        :side-offset="6"
        :aria-label="t('sprint.label')"
      >
        <div class="head">
          <p class="kicker">{{ heading }}</p>
          <button
            type="button"
            class="bell"
            :aria-pressed="sprint.plan.chime"
            :aria-label="t('sprint.chime')"
            :title="sprint.plan.chime ? t('sprint.chimeOn') : t('sprint.chimeOff')"
            data-testid="sprint-chime"
            @click="toggleChime"
          >
            <Bell v-if="sprint.plan.chime" :size="15" :stroke-width="1.8" aria-hidden="true" />
            <BellOff v-else :size="15" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>

        <template v-if="run">
          <p class="clock-line">
            <span class="clock" role="timer" :aria-label="pillLabel">{{ time }}</span>
            <span class="left">{{
              sprint.paused
                ? t('sprint.paused')
                : sprint.grace
                  ? t('sprint.grace')
                  : t('sprint.left')
            }}</span>
          </p>
          <template v-if="writing">
            <div v-if="target" class="pace" aria-hidden="true">
              <span class="fill" :style="{ width: `${wordShare * 100}%` }" />
              <span class="notch" :style="{ left: `${through * 100}%` }" />
            </div>
            <p class="meta">
              <span>{{ wordsLine }}</span>
              <span v-if="target" class="pace-word" :class="{ ahead: ahead >= 1 }">{{
                paceLine
              }}</span>
            </p>
          </template>
          <p v-else class="muted">
            {{ t('sprint.next', { n: run.round + 1, total: sprint.plan.rounds }) }}
          </p>
          <p v-if="showRounds" class="rounds" aria-hidden="true">
            <i
              v-for="i in sprint.plan.rounds"
              :key="i"
              :class="{ on: i < run.round || (i === run.round && writing) }"
            />
          </p>
          <ul v-if="writing && sprinters.length" class="beside" data-testid="sprint-beside">
            <li v-for="p in sprinters" :key="p.user">
              <i :style="{ background: p.colour }" aria-hidden="true" />{{ p.name }}
              <span class="mono-count">{{
                t('sprint.words', { words: n(p.sprint!.words, 'count') }, p.sprint!.words)
              }}</span>
            </li>
          </ul>
          <div class="actions">
            <button
              type="button"
              class="shiro-button"
              @click="sprint.paused ? sprint.resume() : sprint.pause()"
            >
              {{ sprint.paused ? t('sprint.resume') : t('sprint.pause') }}
            </button>
            <button
              v-if="run.phase === 'break'"
              type="button"
              class="shiro-button primary"
              @click="skip"
            >
              {{ t('sprint.skipBreak') }}
            </button>
            <button type="button" class="shiro-button" @click="end">
              {{ writing ? t('sprint.end') : t('sprint.stop') }}
            </button>
          </div>
        </template>

        <form v-else class="sprint-form" @submit.prevent="start">
          <div v-if="sprinters.length" class="joins" data-testid="sprint-joins">
            <button
              v-for="p in sprinters"
              :key="p.user"
              type="button"
              class="shiro-button"
              @click="join(p.sprint!.endsAt)"
            >
              {{ t('sprint.join', { name: p.name, time: clock(p.sprint!.endsAt - now) }) }}
            </button>
          </div>
          <SprintDial v-model="form.minutes" @keydown.enter.prevent="start" />
          <label class="shiro-field">
            {{ t('sprint.target') }}
            <DigitsInput
              v-model="form.target"
              name="target"
              :suffix="t('sprint.wordsUnit')"
              :placeholder="t('sprint.none')"
            />
          </label>
          <p class="suggest">
            <template v-if="suggested">
              <button
                type="button"
                class="chip"
                data-testid="sprint-suggest"
                @click="form.target = String(suggested)"
              >
                {{ t('sprint.use', { n: n(suggested, 'count') }) }}
              </button>
              <small>{{ t('sprint.fromPace') }}</small>
            </template>
            <small v-else>{{ t('sprint.targetHint') }}</small>
          </p>
          <div class="shiro-segmented kind" role="radiogroup" :aria-label="t('sprint.kind')">
            <button
              type="button"
              role="radio"
              :aria-checked="!form.breaks"
              @click="form.breaks = false"
            >
              {{ t('sprint.one') }}
            </button>
            <button
              type="button"
              role="radio"
              :aria-checked="form.breaks"
              data-testid="sprint-cycle"
              @click="form.breaks = true"
            >
              {{ t('sprint.cycleKind') }}
            </button>
          </div>
          <div v-if="form.breaks" class="row">
            <label class="shiro-field">
              {{ t('sprint.rounds') }}
              <DigitsInput
                v-model="form.rounds"
                name="rounds"
                :max="12"
                :step="1"
                :small-step="1"
              />
            </label>
            <label class="shiro-field">
              {{ t('sprint.breakMinutes') }}
              <DigitsInput
                v-model="form.breakMinutes"
                name="break"
                :max="60"
                :step="5"
                :small-step="1"
              />
            </label>
          </div>
          <button type="submit" class="shiro-button primary start">
            {{ startLabel }} <kbd aria-hidden="true">⏎</kbd>
          </button>
        </form>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.sprint-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.sprint-trigger:hover {
  background: var(--hover);
  color: var(--ink);
}
.sprint-trigger.running {
  width: auto;
  gap: 4px;
  padding: 0 10px 0 2px;
  background: var(--sheet-sunken);
  color: var(--ink);
}
.sprint-trigger.running:hover {
  background: var(--hover);
}
.chip-time {
  font: var(--type-ui-body);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.sring circle {
  fill: none;
  stroke-width: 2.5;
  transition: stroke-dasharray 0.25s linear;
}
.sring .track {
  stroke: var(--line-strong);
}
.sring .time {
  stroke: var(--ink-muted);
  stroke-linecap: round;
}
.sring .words {
  stroke: var(--ink);
  stroke-width: 3;
  stroke-linecap: round;
}
.sring .words.empty {
  stroke: transparent;
}
.sring .dot {
  fill: var(--ink);
  stroke: none;
}
.sprint-trigger.last .time {
  stroke: var(--vermilion);
}
.sprint-trigger.pulse {
  animation: ring-pulse 1.2s var(--ease) 1;
}
.sprint-trigger.paused .sring,
.sprint-trigger.rest .sring {
  opacity: 0.55;
}
@keyframes ring-pulse {
  0% {
    box-shadow: 0 0 0 0 var(--vermilion-soft);
  }
  100% {
    box-shadow: 0 0 0 10px transparent;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sring circle {
    transition: none;
  }
  .sprint-trigger.pulse {
    animation: none;
  }
}
</style>

<style>
.sprint-pop .head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sprint-pop .kicker {
  margin: 0;
  font: var(--type-overline);
  color: var(--ink-faint);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.sprint-pop .bell {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: -4px -6px -4px 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.sprint-pop .bell:hover {
  background: var(--hover);
  color: var(--ink);
}
.sprint-pop .clock-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 6px 0 10px;
}
.sprint-pop .clock {
  font: var(--type-display);
  font-variant-numeric: tabular-nums;
}
.sprint-pop .left {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.sprint-pop .pace {
  position: relative;
  height: 3px;
  border-radius: 2px;
  background: var(--line-strong);
}
.sprint-pop .pace .fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 2px;
  background: var(--ink);
}
.sprint-pop .pace .notch {
  position: absolute;
  top: -3px;
  width: 2px;
  height: 9px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--vermilion);
}
.sprint-pop .meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin: 8px 0 0;
  font: var(--type-ui-body);
  font-variant-numeric: tabular-nums;
}
.sprint-pop .pace-word {
  color: var(--ink-muted);
}
.sprint-pop .pace-word.ahead {
  color: var(--ink);
}
.sprint-pop .rounds {
  display: flex;
  gap: 5px;
  margin: 10px 0 0;
}
.sprint-pop .rounds i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--line-strong);
}
.sprint-pop .rounds i.on {
  background: var(--ink);
}
.sprint-pop .actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-4);
}
.sprint-pop .sprint-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-2);
}
.sprint-pop .sprint-form .shiro-field {
  margin: 0;
}
.sprint-pop .suggest {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: -4px 0 0;
}
.sprint-pop .suggest small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sprint-pop .chip {
  padding: 3px 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
}
.sprint-pop .chip:hover {
  background: var(--hover);
}
.sprint-pop .kind {
  align-self: stretch;
}
.sprint-pop .kind button {
  flex: 1;
  justify-content: center;
}
.sprint-pop .row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
}
.sprint-pop .start {
  justify-content: center;
  gap: 8px;
}
.sprint-pop .start kbd {
  font: var(--type-ui-meta);
  opacity: 0.6;
}
.sprint-pop .joins {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.sprint-pop .beside {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 8px 0 0;
  padding: 8px 0 0;
  list-style: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.sprint-pop .beside li {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sprint-pop .beside i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.sprint-pop .beside span {
  margin-left: auto;
}
</style>
