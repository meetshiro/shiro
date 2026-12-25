<script setup lang="ts">
/**
 * A failed reply, task or step: one plain sentence, the one place that fixes it, Try again where
 * the caller can run it again, and the provider's own words folded under Details. Every AI failure
 * in Shiro is said this way (the chat, tasks, With AI's steps).
 */
import { explainError, type ErrorKind } from '@shiro/ai'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOpenSettings } from '../../composables/useOpenSettings'

const props = defineProps<{
  error: string
  /** Shows Try again, which emits `retry`. */
  retry?: boolean
  /** The sentence for a kind, said for this place instead of the chat's. */
  say?: Partial<Record<ErrorKind, string>>
}>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
const explained = computed(() => explainError(props.error))
const sentence = computed(
  () => props.say?.[explained.value.kind] ?? t(`shiro.errors.${explained.value.kind}`),
)
/**
 * Where it is fixed: a refused key in Hosted models; a model that is gone, busy or out of credit
 * in Models, to pick another.
 */
const fix = computed(() => {
  const k = explained.value.kind
  if (k === 'key') return 'keys'
  if (k === 'model' || k === 'busy' || k === 'credit') return 'tasks'
  return null
})
const openSettings = useOpenSettings()
</script>

<template>
  <div class="shiro-error" role="alert">
    <p class="say">
      {{ sentence }}
      <button
        v-if="retry"
        type="button"
        class="act"
        data-testid="error-retry"
        @click="emit('retry')"
      >
        {{ t('shiro.errors.tryAgain') }}
      </button>
      <button
        v-if="fix"
        type="button"
        class="act"
        data-testid="error-settings"
        @click="openSettings({ section: fix })"
      >
        {{ t('settings.openPage', { page: t(`settings.sections.${fix}`) }) }}
      </button>
    </p>
    <details v-if="explained.detail" class="details">
      <summary>{{ t('shiro.errors.details') }}</summary>
      <p class="raw">{{ explained.detail }}</p>
      <p v-if="explained.requestId" class="raw">{{ explained.requestId }}</p>
    </details>
  </div>
</template>

<style scoped>
.shiro-error {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.say {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.act {
  margin-left: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
  cursor: pointer;
}
.details {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.details summary {
  cursor: pointer;
  width: fit-content;
}
.raw {
  margin: 4px 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}
</style>
