<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Assistant } from '../../stores/shiro'
import { useShiroStore } from '../../stores/shiro'
import ChatText from './ChatText.vue'

// Where a compaction cut the conversation: one faint line, set like the view dividers, that opens
// on what Shiro now remembers of the turns above it. The writer can correct it; the turns above
// stay readable but are no longer sent.
const props = defineProps<{ turn: Assistant; v: number; busy: boolean }>()
const { t } = useI18n()
const shiro = useShiroStore()

const text = computed(() => {
  void props.v
  const c = props.turn.cards.find((x) => x.kind === 'summary')
  return c && c.kind === 'summary' ? c.text : ''
})
const open = ref(false)
const editing = ref(false)
const draft = ref('')
const box = ref<HTMLTextAreaElement | null>(null)
async function edit() {
  draft.value = text.value
  editing.value = true
  await nextTick()
  box.value?.focus()
}
async function save() {
  await shiro.editSummary(props.turn.id, draft.value)
  editing.value = false
}
</script>

<template>
  <div class="compacted" :data-turn="turn.id" data-testid="shiro-summary">
    <button type="button" class="line" :aria-expanded="open" @click="open = !open">
      {{ t('shiro.cards.summary')
      }}<ChevronDown class="chev" :size="12" :stroke-width="2" aria-hidden="true" />
    </button>
    <div v-if="open" class="body">
      <p class="hint">{{ t('shiro.cards.summaryHint') }}</p>
      <form v-if="editing" @submit.prevent="save">
        <textarea
          ref="box"
          v-model="draft"
          class="shiro-input"
          rows="6"
          name="summary"
          :aria-label="t('shiro.cards.summary')"
          @keydown.esc.prevent="editing = false"
        />
        <div class="actions">
          <button type="button" class="shiro-button quiet small" @click="editing = false">
            {{ t('shiro.cards.summaryCancel') }}
          </button>
          <button type="submit" class="shiro-button primary small" :disabled="!draft.trim()">
            {{ t('shiro.cards.summarySave') }}
          </button>
        </div>
      </form>
      <template v-else>
        <ChatText class="text" :text="text" quiet />
        <div class="actions">
          <button type="button" class="shiro-button quiet small" :disabled="busy" @click="edit">
            {{ t('shiro.cards.summaryEdit') }}
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.compacted {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.line {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  cursor: pointer;
}
.line:hover {
  color: var(--ink-muted);
}
.chev {
  transform: rotate(-90deg);
  transition: transform var(--dur-press) ease;
}
.line[aria-expanded='true'] .chev {
  transform: none;
}
.body {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.text {
  align-self: stretch;
}
textarea {
  width: 100%;
  resize: vertical;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
