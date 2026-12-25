<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// The daily goal, or the week's sessions in a weekly rhythm: a 16px ink arc on a line-strong
// track, no text. Details are in its tooltip.
const props = defineProps<{ done: number; target: number; tip?: string; label?: string }>()
const { t, n } = useI18n()

const R = 9
const ratio = computed(() => (props.target > 0 ? Math.min(1, props.done / props.target) : 0))
const tip = computed(
  () =>
    props.tip ??
    t('shell.goal', { done: n(props.done, 'count'), target: n(props.target, 'count') }),
)
const label = computed(
  () => props.label ?? t('shell.goalLabel', { percent: Math.round(ratio.value * 100) }),
)
</script>

<template>
  <span class="goal" :title="tip">
    <svg width="16" height="16" viewBox="0 0 24 24" role="img" :aria-label="`${label}. ${tip}`">
      <circle cx="12" cy="12" :r="R" fill="none" stroke="var(--line-strong)" stroke-width="3" />
      <circle
        class="goal-arc"
        :class="{ empty: ratio === 0 }"
        pathLength="100"
        cx="12"
        cy="12"
        :r="R"
        fill="none"
        stroke="var(--ink)"
        stroke-width="3"
        :style="{ strokeDasharray: `${ratio * 100} 100` }"
        stroke-linecap="round"
        transform="rotate(-90 12 12)"
      />
    </svg>
  </span>
</template>

<style scoped>
.goal {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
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
