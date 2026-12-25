<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useBoardReviewStore } from '../../stores/boardReview'
import AiMark from '../base/AiMark.vue'
import KeepMarks from '../base/KeepMarks.vue'

// A scene Shiro suggests inside one of the book's chapters (docs/board, "Gaps"; docs/review): a
// dashed card where it would go, kept or discarded from the ✓ ✕ at its bottom right, like a
// suggested chapter's scenes. Shiro's mark over it starts a conversation about it.
const props = defineProps<{
  suggestion: { key: string; title: string; synopsis: string; why: string }
  canKeep: boolean
}>()
const emit = defineEmits<{ discuss: [] }>()
const { t } = useI18n()
const review = useBoardReviewStore()
</script>

<template>
  <div
    class="suggested"
    :class="{ lit: review.lit === props.suggestion.key }"
    role="group"
    tabindex="-1"
    :aria-label="t('board.suggest.card', { title: props.suggestion.title })"
    :data-waiting="props.suggestion.key"
    data-testid="suggested-scene"
  >
    <button
      type="button"
      class="suggested-tag"
      :title="t('board.outline.discuss')"
      data-testid="suggested-discuss"
      @click.stop="emit('discuss')"
    >
      <AiMark :size="13" aria-hidden="true" />{{ t('board.suggest.tag') }}
    </button>
    <b class="suggested-title">{{ props.suggestion.title }}</b>
    <span v-if="props.suggestion.synopsis" class="suggested-synopsis">{{
      props.suggestion.synopsis
    }}</span>
    <span v-if="props.suggestion.why" class="suggested-why">{{ props.suggestion.why }}</span>
    <KeepMarks
      class="marks"
      :no-keep="!props.canKeep"
      :busy="review.busy"
      :keep-label="t('board.outline.keepScene', { title: props.suggestion.title })"
      :discard-label="t('board.outline.discardScene', { title: props.suggestion.title })"
      @keep="review.keepGap(props.suggestion.key)"
      @discard="review.discard(props.suggestion.key)"
    />
  </div>
</template>

<style scoped>
.suggested {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1.5px dashed color-mix(in srgb, var(--ai) 55%, var(--line));
  background: color-mix(in srgb, var(--ai-soft) 60%, transparent);
  outline: none;
}
.suggested.lit,
.suggested:focus-visible {
  outline: 2px solid var(--ai);
  outline-offset: 2px;
}
.suggested-tag {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-caption);
  color: var(--ai);
  cursor: pointer;
}
.suggested-tag:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.suggested-title {
  font: 500 15px/20px var(--font-serif);
  color: var(--ink);
}
.suggested-synopsis {
  font: italic 400 14px/20px var(--font-serif);
  color: var(--ink-muted);
}
.suggested-why {
  font: var(--type-ui-body);
  font-size: 12px;
  color: var(--ink-faint);
}
.marks {
  position: absolute;
  right: 6px;
  bottom: 6px;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-press) var(--ease);
}
.suggested:hover .marks,
.suggested:focus-within .marks,
.suggested.lit .marks {
  opacity: 1;
  pointer-events: auto;
}
@media (hover: none) {
  .marks {
    position: static;
    align-self: flex-end;
    opacity: 1;
    pointer-events: auto;
  }
}
</style>
