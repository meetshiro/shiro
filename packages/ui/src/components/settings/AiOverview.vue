<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import AiSwitch from './AiSwitch.vue'

/**
 * Shiro AI › Overview (2026-11-25): the Use AI switch, first in the group whether AI is on or off,
 * so it never moves. Off, what turning it on gives. On, the switch alone: the pages below it say
 * the rest.
 */
const { t } = useI18n()
const ai = useAiStore()
</script>

<template>
  <section class="shiro-island">
    <AiSwitch />
  </section>
  <p v-if="ai.off" class="intro" data-testid="ai-off-gives">{{ t('settings.ai.offGives') }}</p>
</template>

<style scoped>
.intro {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
