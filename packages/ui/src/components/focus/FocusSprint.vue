<script setup lang="ts">
import { Pause, Play, Square } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFocusStore } from '../../stores/focus'
import { clock, useSprintStore } from '../../stores/sprint'
import { useWorkspaceStore } from '../../stores/workspace'

// A sprint and today's goal, at the top of focus's Writing menu.
const { t, n } = useI18n()
const sprint = useSprintStore()
const workspace = useWorkspaceStore()
const focus = useFocusStore()

const SPRINTS = [15, 25, 45] as const
const run = computed(() => (sprint.here ? sprint.run : null))
const goal = computed(() => workspace.dailyGoal)
const today = computed(() => Math.max(0, workspace.today))
const note = computed(() => {
  const r = run.value
  if (!r) return t('focus.sprintHint')
  if (sprint.paused) return t('sprint.paused')
  const time = clock(sprint.left)
  if (r.phase === 'break') return t('sprint.pillBreak', { time })
  const target = sprint.target
  const words = target
    ? t('sprint.of', { words: n(sprint.words, 'count'), target: n(target, 'count') })
    : t('sprint.words', { words: n(sprint.words, 'count') }, sprint.words)
  if (sprint.grace) return t('sprint.pillGrace', { words })
  return t('sprint.pill', { time, words })
})
const percent = computed(() =>
  goal.value ? Math.min(100, Math.round((100 * today.value) / goal.value)) : 0,
)
function start(minutes: number) {
  void sprint.start({ minutes, breaks: false, target: undefined })
}
</script>

<template>
  <div class="focus-sprint-body">
    <section class="section">
      <small class="kicker">{{ t('sprint.label') }}</small>
      <div class="row sprint" data-testid="focus-sprint">
        <span class="label">
          <small>{{ note }}</small>
        </span>
        <div v-if="!run" class="shiro-segmented small">
          <button
            v-for="m in SPRINTS"
            :key="m"
            type="button"
            :aria-label="t('focus.startSprint', { n: m })"
            :data-testid="`focus-sprint-${m}`"
            @click="start(m)"
          >
            {{ t('sprint.minutes', { n: m }) }}
          </button>
        </div>
        <template v-else>
          <button
            type="button"
            class="toggle"
            :aria-label="sprint.paused ? t('sprint.resume') : t('sprint.pause')"
            :title="sprint.paused ? t('sprint.resume') : t('sprint.pause')"
            @click="sprint.paused ? sprint.resume() : sprint.pause()"
          >
            <Play v-if="sprint.paused" :size="14" :stroke-width="1.8" />
            <Pause v-else :size="14" :stroke-width="1.8" />
          </button>
          <button
            type="button"
            class="toggle"
            :aria-label="t('sprint.end')"
            :title="t('sprint.end')"
            data-testid="focus-sprint-end"
            @click="sprint.stop()"
          >
            <Square :size="12" :stroke-width="1.8" />
          </button>
        </template>
      </div>
      <div class="row">
        <span class="label">{{ t('focus.sprintHeron') }}</span>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="focus.prefs.sprintHeron"
          :aria-label="t('focus.sprintHeron')"
          data-testid="focus-sprint-heron"
          @click="focus.set({ sprintHeron: !focus.prefs.sprintHeron })"
        />
      </div>
    </section>
    <section class="section" data-testid="focus-today">
      <small class="kicker">{{ t('goals.today') }}</small>
      <template v-if="goal">
        <p class="today">
          {{ t('goals.of', { done: n(today, 'count'), target: n(goal, 'count') }) }}
        </p>
        <div class="meter" aria-hidden="true"><span :style="{ width: `${percent}%` }" /></div>
      </template>
      <p v-else class="hint">
        {{ t('goals.wordsToday', { n: n(today, 'count') }, today) }}
      </p>
    </section>
  </div>
</template>

<style>
.focus-sprint-body {
  width: 320px;
}
.focus-sprint-body .today {
  margin: 0;
  font: var(--type-ui-heading);
  font-variant-numeric: tabular-nums;
}
.focus-sprint-body .meter {
  height: 4px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 10%, transparent);
  overflow: hidden;
}
.focus-sprint-body .meter > span {
  display: block;
  height: 100%;
  background: var(--ink-muted);
}
</style>
