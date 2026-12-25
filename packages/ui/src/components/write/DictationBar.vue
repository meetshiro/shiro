<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { Mic, MicOff, X } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// The dictation bar, at the foot of the sheet: listen or stop, what is listening, Tidy dictation
// once something was dictated, and close.
const props = defineProps<{
  state: 'idle' | 'starting' | 'listening' | 'stopping'
  sound: boolean
  kind: 'whisper' | 'system' | 'cloud' | null
  /** Something was dictated that Tidy dictation can work on. */
  dictated: boolean
  /** AI is off for the writer or the project: no Tidy. */
  noAi: boolean
  keys: string
}>()
const emit = defineEmits<{ toggle: []; tidy: []; close: [] }>()
const { t } = useI18n()

const on = computed(() => props.state === 'listening' || props.state === 'starting')
const status = computed(() => {
  if (props.state === 'starting') return t('dictate.starting')
  if (props.state === 'stopping') return t('dictate.stopping')
  if (props.state === 'idle') return t('dictate.paused')
  if (props.kind === 'whisper') return t('dictate.listeningWhisper')
  return props.kind === 'cloud' ? t('dictate.listeningCloud') : t('dictate.listeningSystem')
})
</script>

<template>
  <div class="dictate-bar" role="toolbar" :aria-label="t('dictate.bar')" data-testid="dictate-bar">
    <button
      type="button"
      class="mic"
      :class="{ on, sound: on && sound }"
      :aria-label="on ? t('dictate.stop') : t('dictate.listen')"
      :aria-pressed="on"
      :title="`${on ? t('dictate.stop') : t('dictate.listen')} (${keys})`"
      @click="emit('toggle')"
    >
      <Mic v-if="on" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <MicOff v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <span class="where" role="status">{{ status }}</span>
    <button
      v-if="dictated && !noAi"
      type="button"
      class="tidy"
      :title="t('dictate.tidyHint')"
      @click="emit('tidy')"
    >
      <AiMark :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('dictate.tidy') }}
    </button>
    <button
      type="button"
      :aria-label="t('dictate.close')"
      :title="t('dictate.closeHint')"
      @click="emit('close')"
    >
      <X :size="16" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.dictate-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 4px 6px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
}
.dictate-bar button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 30px;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: inherit;
  font: inherit;
  white-space: nowrap;
}
.dictate-bar button:hover {
  background: color-mix(in srgb, var(--on-ink) 14%, transparent);
}
.dictate-bar :focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.dictate-bar .mic.on {
  background: var(--on-ink);
  color: var(--ink);
}
/* A ring while sound reaches the microphone, so the writer knows they are heard. */
.dictate-bar .mic.sound {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--on-ink) 35%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
  .dictate-bar .mic {
    transition: box-shadow var(--dur-press) var(--ease);
  }
}
.where {
  padding: 0 8px;
  opacity: 0.7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (max-width: 699px) {
  .dictate-bar {
    max-width: none;
    justify-content: space-between;
  }
}
</style>
