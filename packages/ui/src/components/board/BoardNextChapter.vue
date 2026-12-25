<script setup lang="ts">
import { suggestNextChapter } from '@shiro/ai'
import { useI18n } from 'vue-i18n'
import { useAiAsk } from '../../composables/useAiAsk'
import { useOutlineDraftStore } from '../../stores/outlineDraft'
import { useShiroStore } from '../../stores/shiro'
import AiMark from '../base/AiMark.vue'
import ModelNote from '../shell/ModelNote.vue'

// Beside + Chapter (docs/board, "Nudges"): Shiro suggests the chapter that comes next, as a dashed
// column after the others, kept or dismissed like the rest of a proposed outline. A quick ask: no
// conversation starts unless the writer chooses Discuss on the outline's bar.
const { t } = useI18n()
const shiro = useShiroStore()
const draft = useOutlineDraftStore()
const ask = useAiAsk('outline')

async function suggest() {
  const b = shiro.book()
  if (!b) return
  const got = await ask.run((m, signal) => suggestNextChapter(m, b, signal))
  if (got) draft.append(got)
}
</script>

<template>
  <button
    type="button"
    class="nudge"
    :disabled="ask.busy.value"
    data-testid="next-chapter-nudge"
    @click="suggest"
  >
    <AiMark :size="13" :busy="ask.busy.value" />{{
      ask.busy.value ? t('board.nudge.thinking') : t('board.nudge.nextChapter')
    }}
  </button>
  <ModelNote v-if="ask.failed.value === 'model'" kind="noModel" />
  <p v-else-if="ask.failed.value" class="failed" role="status">
    {{ t(`ideas.choices.failed.${ask.failed.value}`) }}
  </p>
</template>

<style scoped>
.nudge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ai) 45%, var(--line));
  color: var(--ai);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.nudge:hover {
  background: var(--ai-soft);
}
.nudge:disabled {
  cursor: default;
}
.nudge:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.failed {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
