<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFocusStore } from '../../stores/focus'
import { useSprintStore } from '../../stores/sprint'
import BrandArt from '../base/BrandArt.vue'

// The heron on the page in focus while a sprint runs (docs/focus/README.md): it stands on the top
// edge of the page and wades along it toward the target, or across the sprint's time when there is
// none. It takes off when the target is reached and dozes through a break. A choice in focus's
// sprint menu; with reduced motion it stands still at its place.
const { t, n } = useI18n()
const focus = useFocusStore()
const sprint = useSprintStore()

const run = computed(() => (sprint.here ? sprint.run : null))
const shown = computed(() => focus.prefs.sprintHeron && !!run.value)
const target = computed(() => sprint.target)
const reached = computed(() => !!target.value && sprint.words >= target.value)
const along = computed(() => {
  const r = run.value
  if (!r) return 0
  if (r.phase === 'sprint' && target.value) return Math.min(1, sprint.words / target.value)
  return r.length ? Math.min(1, 1 - sprint.left / r.length) : 0
})
const art = computed(() =>
  run.value?.phase === 'break' ? 'heron-offline' : reached.value ? 'heron-takeoff' : 'heron-still',
)
const label = computed(() =>
  target.value
    ? t('sprint.of', { words: n(sprint.words, 'count'), target: n(target.value, 'count') })
    : t('sprint.words', { words: n(sprint.words, 'count') }, sprint.words),
)
</script>

<template>
  <div v-if="shown" class="focus-heron" data-testid="focus-heron" :title="label">
    <span class="walker" :style="{ '--along': along }">
      <BrandArt :key="art" :name="art" />
    </span>
    <span v-if="target && !reached && run?.phase === 'sprint'" class="mark" aria-hidden="true">{{
      n(target, 'count')
    }}</span>
  </div>
</template>

<style scoped>
.focus-heron {
  position: absolute;
  z-index: 2;
  left: calc(var(--fp-left) + 20px);
  top: calc(var(--fp-top) - 46px);
  width: calc(var(--fp-width) - 40px);
  height: 46px;
  pointer-events: none;
  color: var(--ink);
}
.walker {
  position: absolute;
  bottom: -2px;
  left: calc(var(--along) * (100% - 48px));
  width: 48px;
  height: 46px;
  line-height: 0;
  transition: left 1.2s var(--ease);
}
.walker :deep(.art) {
  width: 100%;
  height: 100%;
}
.mark {
  position: absolute;
  right: 0;
  bottom: 4px;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
}
@media (prefers-reduced-motion: reduce) {
  .walker {
    transition: none;
  }
}
</style>
