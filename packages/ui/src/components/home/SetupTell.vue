<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AiMark from '../base/AiMark.vue'

/**
 * Under an answer Shiro wrote (docs/start-with-ai, "Suggest a change"; 2026-12-03): a
 * quiet AI pill, like the Board's Suggest buttons. It opens With AI's chat, where Shiro asks what
 * should change; what the writer sends there writes the answer again.
 */
defineProps<{ testid: string; busy?: boolean }>()
const emit = defineEmits<{ go: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    class="tell"
    data-steer
    :disabled="busy"
    :data-testid="testid"
    @click="emit('go')"
  >
    <AiMark :size="13" :busy="busy" />{{
      busy ? t('home.create.setup.telling') : t('home.create.setup.tell')
    }}
  </button>
</template>

<style scoped>
.tell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  height: 30px;
  margin-top: var(--space-2);
  padding: 0 12px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ai) 45%, var(--line));
  color: var(--ai);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.tell:hover {
  background: var(--ai-soft);
}
.tell:disabled {
  cursor: default;
}
.tell:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
