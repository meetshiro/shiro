<script setup lang="ts">
import { Check, RotateCw, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import type { AskFailure } from '../../composables/useAiAsk'
import { useShiroStore } from '../../stores/shiro'
import ModelNote from '../shell/ModelNote.vue'
import AiMark from './AiMark.vue'

// What Shiro proposes, wherever a proposal button sits (docs/ai, "Proposals"): one list, under a
// line in the AI colour, each choice used with one click, then Again and Close. Nothing changes
// until the writer picks. The one that is in use carries a check. Failures say why, in place.
export interface AiChoice {
  key: string
  title: string
  /** A second line: the subtitle, the reason, a quote. */
  sub?: string
}

const props = defineProps<{
  items: AiChoice[]
  /** The choice in use now, which shows a check. */
  used?: string | null
  busy?: boolean
  failed?: AskFailure | null
  /** Said above the list. */
  label?: string
  /** "Use" by default; "Add" where a choice adds to the book. */
  useWord?: string
  /**
   * Offers "Discuss in chat" (docs/ai, "Guided starts"): a conversation starts only then, holding
   * this request and the choices, so the writer can push back. `title` names the conversation.
   */
  discuss?: { title: string; ask: string }
}>()
const emit = defineEmits<{ use: [key: string]; again: []; close: [] }>()
const { t } = useI18n()
const shiro = useShiroStore()

function discussInChat() {
  const d = props.discuss
  if (!d || !props.items.length) return
  void shiro.discussIdeas({
    title: d.title,
    ask: d.ask,
    answer: [
      t('ideas.discussAnswer'),
      props.items.map((c) => `- ${c.title}${c.sub ? ` (${c.sub})` : ''}`).join('\n'),
    ].join('\n\n'),
  })
}
</script>

<template>
  <div class="ai-choices" data-testid="ai-choices" :aria-busy="props.busy || undefined">
    <div class="head">
      <AiMark :size="14" :busy="props.busy" />
      <span class="label">{{ props.label ?? t('ideas.choices.label') }}</span>
      <span class="spacer" />
      <button
        v-if="props.discuss && props.items.length && !props.busy"
        type="button"
        class="discuss"
        data-testid="ai-choices-discuss"
        @click="discussInChat"
      >
        {{ t('ideas.discuss') }}
      </button>
      <button
        v-if="props.items.length || props.failed"
        type="button"
        class="icon"
        :disabled="props.busy"
        :aria-label="t('ideas.choices.again')"
        :title="t('ideas.choices.again')"
        data-testid="ai-choices-again"
        @click="emit('again')"
      >
        <RotateCw :size="14" :stroke-width="1.8" />
      </button>
      <button
        type="button"
        class="icon"
        :aria-label="t('ideas.choices.close')"
        :title="t('ideas.choices.close')"
        @click="emit('close')"
      >
        <X :size="14" :stroke-width="1.8" />
      </button>
    </div>
    <ModelNote v-if="props.failed === 'model'" kind="noModel" />
    <p v-else-if="props.failed" class="note" role="status">
      {{ t(`ideas.choices.failed.${props.failed}`) }}
    </p>
    <p v-else-if="props.busy && !props.items.length" class="note" role="status">
      {{ t('ideas.choices.busy') }}
    </p>
    <ul v-if="props.items.length" class="list" :class="{ dim: props.busy }">
      <li v-for="c in props.items" :key="c.key">
        <button
          type="button"
          class="choice"
          :aria-pressed="props.used === c.key"
          data-testid="ai-choice"
          @click="emit('use', c.key)"
        >
          <span class="text">
            <span class="title">{{ c.title }}</span>
            <span v-if="c.sub" class="sub">{{ c.sub }}</span>
          </span>
          <span class="use">
            <Check v-if="props.used === c.key" :size="14" :stroke-width="2" />
            <template v-else>{{ props.useWord ?? t('ideas.choices.use') }}</template>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ai-choices {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  padding: 2px 0 2px 12px;
  border-left: 2px solid var(--ai);
  font: var(--type-ui-body);
}
.head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
}
.label {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.spacer {
  flex: 1;
}
.discuss {
  height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.discuss:hover {
  background: var(--hover);
  color: var(--ink);
}
.discuss:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.icon {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.icon:hover:not(:disabled) {
  background: var(--hover);
  color: var(--ink);
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.list.dim {
  opacity: 0.55;
}
.choice {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 6px 8px;
  margin-left: -8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.choice:hover {
  background: var(--ai-soft);
}
.text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.sub {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.use {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ai);
  opacity: 0;
}
.choice:hover .use,
.choice:focus-visible .use,
.choice[aria-pressed='true'] .use {
  opacity: 1;
}
</style>
