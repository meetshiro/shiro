<script setup lang="ts">
import { Check, ChevronLeft, ChevronRight, FilePen } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import AiMark from './AiMark.vue'
import IconButton from './IconButton.vue'

// What waits for the writer, counted in one pill at the bottom of the Board and of Write
// (docs/review): the arrows light each suggestion in turn, Keep all and Discard all settle them
// all. The same pill in both places, so keeping Shiro's scenes and its rewrites is one gesture.
const props = withDefaults(
  defineProps<{
    count: number
    /** The suggestion lit now, from 0; none lit yet: null. */
    index?: number | null
    busy?: boolean
    /** The writer's role cannot keep them: no Keep all. */
    noKeep?: boolean
    /** Shiro wrote some of them: the ensō. Only tracked changes a person made: Suggest's mark. */
    ai?: boolean
  }>(),
  { index: null, busy: false, noKeep: false, ai: true },
)
const emit = defineEmits<{ step: [dir: 1 | -1]; keepAll: []; discardAll: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="review-pill" role="region" :aria-label="t('review.label')" data-testid="review-pill">
    <span class="count" aria-live="polite"
      ><AiMark v-if="props.ai" :size="14" :busy="props.busy" aria-hidden="true" /><FilePen
        v-else
        :size="14"
        :stroke-width="1.8"
        aria-hidden="true"
        data-testid="review-human"
      />{{ t('review.waiting', { n: props.count }, props.count) }}</span
    >
    <span v-if="props.count > 1" class="nav">
      <IconButton :label="t('review.previous')" :size="24" @click="emit('step', -1)">
        <ChevronLeft :size="14" aria-hidden="true" />
      </IconButton>
      <span v-if="props.index !== null" class="at" data-testid="review-position">{{
        t('review.position', { i: props.index + 1, n: props.count })
      }}</span>
      <IconButton
        :label="t('review.next')"
        :size="24"
        data-testid="review-next"
        @click="emit('step', 1)"
      >
        <ChevronRight :size="14" aria-hidden="true" />
      </IconButton>
    </span>
    <button
      type="button"
      class="shiro-button quiet small"
      data-testid="review-discard-all"
      @click="emit('discardAll')"
    >
      {{ t('review.discardAll') }}
    </button>
    <button
      v-if="!props.noKeep"
      type="button"
      class="shiro-button primary small"
      :disabled="props.busy"
      data-testid="review-keep-all"
      @click="emit('keepAll')"
    >
      <Check :size="14" :stroke-width="2.2" aria-hidden="true" />{{ t('review.keepAll') }}
    </button>
  </div>
</template>

<style scoped>
.review-pill {
  position: fixed;
  left: 50%;
  /* Over the keyboard and whatever is docked on it (useDock.ts). */
  bottom: calc(24px + var(--keyboard-inset, 0px) + var(--dock-height, 0px));
  z-index: 40;
  translate: -50% 0;
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 5px 6px 5px 14px;
  border-radius: 999px;
  background: var(--sheet);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  animation: pill-in var(--dur-slow, 240ms) var(--ease-out, ease-out);
}
.count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-right: 4px;
  color: var(--ink-muted);
  white-space: nowrap;
}
.nav {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-right: 4px;
  color: var(--ink-muted);
}
.at {
  min-width: 2.6em;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.shiro-button,
.review-pill :deep(.icon-button) {
  border-radius: 999px;
}
@keyframes pill-in {
  from {
    opacity: 0;
    translate: -50% 8px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .review-pill {
    animation: none;
  }
}
@media (max-width: 520px) {
  .review-pill {
    flex-wrap: wrap;
    justify-content: center;
    border-radius: 18px;
  }
}
</style>
