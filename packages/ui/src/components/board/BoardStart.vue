<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useStarts } from '../../composables/useStarts'
import { useStartStore } from '../../stores/start'
import AiMark from '../base/AiMark.vue'

// A new book's Board asks once how to begin (docs/board, "Start"): blank, with the chapter and
// scene every book starts with, or with Shiro, which opens the outline's start card in the chat.
// Either answer is remembered for the book, so the question never comes back.
const emit = defineEmits<{ chosen: [] }>()
const { t } = useI18n()
const starts = useStarts()

function withShiro() {
  emit('chosen')
  starts.begin('outline')
}
/** From an idea (docs/start-with-ai): With AI's steps on this book, from Spark. */
const start = useStartStore()
function fromIdea() {
  emit('chosen')
  void start.begin()
}
</script>

<template>
  <section class="board-start" data-testid="board-start" :aria-label="t('board.start.title')">
    <h2 class="title">{{ t('board.start.title') }}</h2>
    <p class="hint">{{ t('board.start.hint') }}</p>
    <div class="choices">
      <button type="button" class="choice" data-testid="board-start-blank" @click="emit('chosen')">
        <b>{{ t('board.start.blank') }}</b>
        <span>{{ t('board.start.blankText') }}</span>
      </button>
      <button type="button" class="choice ai" data-testid="board-start-shiro" @click="withShiro">
        <b><AiMark :size="16" />{{ t('board.start.shiro') }}</b>
        <span>{{ t('board.start.shiroText') }}</span>
      </button>
      <button type="button" class="choice ai" data-testid="board-start-idea" @click="fromIdea">
        <b><AiMark :size="16" />{{ t('board.start.idea') }}</b>
        <span>{{ t('board.start.ideaText') }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.board-start {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 32px 20px 64px;
  text-align: center;
}
.title {
  margin: 0;
  font: var(--type-ui-heading);
  color: var(--ink);
  text-wrap: balance;
}
.hint {
  margin: 0 0 12px;
  max-width: 44ch;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.choices {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 220px));
  gap: 12px;
}
@media (max-width: 499px) {
  .choices {
    grid-template-columns: minmax(0, 1fr);
    width: 100%;
    max-width: 320px;
  }
}
.choice {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 16px;
  border: 0;
  border-radius: 12px;
  background: var(--card);
  box-shadow: inset 0 0 0 1px var(--line-strong);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.choice:hover {
  background: var(--hover);
}
.choice b {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body-strong);
}
.choice span {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.choice.ai {
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.choice.ai b {
  color: var(--ai);
}
.choice:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
