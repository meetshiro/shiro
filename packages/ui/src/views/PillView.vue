<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import type { DeskSprint } from '../desk/types'
import { clock } from '../stores/sprint'

// The desk's sprint pill (docs/desk, section 10): a small window on top of other apps while a
// sprint runs in a book and Shiro is not in front. It shows that sprint; it does not run one. The
// window where the sprint runs sends it, and this counts the time down from "ends at".
const { t, n } = useI18n()
const desk = useBackend().desk

const sprint = ref<DeskSprint | null>(null)
const now = ref(Date.now())
const left = computed(() => {
  const s = sprint.value
  if (!s) return 0
  return s.endsAt === null ? s.left : Math.max(0, s.endsAt - now.value)
})
const paused = computed(
  () => !!sprint.value && sprint.value.phase !== 'done' && !sprint.value.endsAt,
)

const words = computed(() => {
  const s = sprint.value
  if (!s) return ''
  return s.target
    ? t('desk.pill.wordsOf', { n: n(s.words, 'count'), target: n(s.target, 'count') })
    : t('desk.pill.words', { n: n(s.words, 'count') }, s.words)
})
/** The closing line: the words, and the run when there is one. A day off never shows as a loss. */
const done = computed(() => {
  const s = sprint.value
  if (!s || s.phase !== 'done') return ''
  const wrote = t('desk.pill.done', { n: n(s.words, 'count') }, s.words)
  if (!s.run) return wrote
  const run = t(s.mode === 'weekly' ? 'desk.pill.week' : 'desk.pill.day', { n: n(s.run, 'count') })
  return `${wrote} · ${run}`
})
/** What a screen reader is told when it lands on the pill; the ticking clock is not read out. */
const label = computed(() => {
  const s = sprint.value
  if (!s) return t('desk.pill.label')
  if (s.phase === 'done') return done.value
  const time = t('desk.pill.left', { time: clock(left.value) })
  if (s.phase === 'break') return `${t('desk.pill.break')}, ${time}`
  return [t('desk.pill.label'), paused.value ? t('desk.pill.paused') : '', time, words.value]
    .filter(Boolean)
    .join(', ')
})

let timer: ReturnType<typeof setInterval> | undefined
let stop: (() => void) | undefined
let gone = false
onMounted(() => {
  timer = setInterval(() => (now.value = Date.now()), 250)
  if (!desk) return
  void desk
    .sprintNow()
    .then((s) => (sprint.value ??= s))
    .catch(() => {})
  void desk
    .onSprint((s) => {
      sprint.value = s
      now.value = Date.now()
    })
    .then((off) => (gone ? off() : (stop = off)))
    .catch(() => {})
})
onBeforeUnmount(() => {
  gone = true
  clearInterval(timer)
  stop?.()
})
</script>

<template>
  <!-- Dragged by its body: the shell moves the window and remembers where it was left. -->
  <main
    class="pill"
    :class="{ idle: !sprint }"
    role="timer"
    aria-live="off"
    :aria-label="label"
    data-tauri-drag-region
    data-testid="pill"
  >
    <template v-if="sprint?.phase === 'done'">
      <span class="line" data-testid="pill-done">{{ done }}</span>
    </template>
    <template v-else-if="sprint">
      <span class="dot" :class="{ rest: sprint.phase === 'break', paused }" aria-hidden="true" />
      <span class="time" data-testid="pill-time">{{ clock(left) }}</span>
      <span v-if="sprint.phase === 'break'" class="line">{{ t('desk.pill.break') }}</span>
      <span v-else class="line" data-testid="pill-words">
        <template v-if="paused">{{ t('desk.pill.paused') }} · </template>{{ words }}
      </span>
    </template>
  </main>
</template>

<style scoped>
.pill {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: calc(100 * var(--vh));
  padding: 0 var(--space-4);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--edge);
  font: var(--type-ui-body);
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  overflow: hidden;
  white-space: nowrap;
}
/* The window is dragged by anything in it. */
.pill > * {
  pointer-events: none;
}
.dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vermilion);
}
.dot.rest,
.dot.paused {
  background: var(--ink-faint);
}
.time {
  font: var(--type-ui-body-strong);
  font-variant-numeric: tabular-nums;
}
.line {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.pill:has([data-testid='pill-done']) .line {
  color: var(--ink);
}
</style>
