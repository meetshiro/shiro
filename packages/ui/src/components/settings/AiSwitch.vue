<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore, type AiReach } from '../../stores/ai'

// How far AI reaches, app-wide: Off · Chat only · Everywhere, in the first run's order, from
// nothing to everything. Atop Shiro AI › Overview, and again in Privacy.
const { t } = useI18n()
const ai = useAiStore()
const REACHES: AiReach[] = ['off', 'chat', 'all']
const hint = computed(() =>
  t(
    ai.reach === 'off'
      ? 'settings.ai.offHint'
      : ai.reach === 'chat'
        ? 'settings.ai.chatHint'
        : 'settings.ai.useHint',
  ),
)
/** On again after a no to the phone app's consent: it is asked again (AiConsent.vue). */
function pick(r: AiReach) {
  ai.reach = r
  if (r !== 'off') ai.reconsider()
}
</script>

<template>
  <div class="row" data-testid="ai-switch">
    <div>
      <b>{{ t('settings.ai.use') }}</b>
      <small>{{ hint }}</small>
    </div>
    <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.ai.use')">
      <button
        v-for="r in REACHES"
        :key="r"
        type="button"
        role="radio"
        :aria-checked="ai.reach === r"
        :class="{ on: ai.reach === r }"
        :data-testid="`ai-reach-${r}`"
        @click="pick(r)"
      >
        {{ t(`settings.ai.reach.${r}`) }}
      </button>
    </div>
  </div>
</template>
