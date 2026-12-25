<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import KeyField from './KeyField.vue'

// Replaces a saved secret that is not an AI key (a mailing service key, a token): the field starts
// empty, the old secret stays until the caller has saved the new one, and only its last four
// characters are named (docs/design/README.md, "Removing, deleting, replacing a secret"). The caller
// does the saving in `save`, closes the dialog when it worked, and passes `error` when it did not.
const open = defineModel<boolean>('open', { required: true })
defineProps<{
  title: string
  message?: string
  label: string
  placeholder?: string
  busy?: boolean
  error?: string | null
}>()
const emit = defineEmits<{ save: [secret: string] }>()
const { t } = useI18n()
const secret = ref('')
const field = ref<InstanceType<typeof KeyField> | null>(null)
watch(open, (o) => {
  if (!o) return
  secret.value = ''
  void nextTick(() => field.value?.focus())
})
function submit() {
  if (secret.value.trim()) emit('save', secret.value.trim())
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog secret-dialog" data-testid="secret-dialog">
        <DialogTitle class="shiro-dialog-title">{{ title }}</DialogTitle>
        <DialogDescription v-if="message" class="shiro-dialog-text lead">{{
          message
        }}</DialogDescription>
        <form novalidate @submit.prevent="submit">
          <label class="shiro-field">
            {{ label }}
            <KeyField
              ref="field"
              v-model="secret"
              :placeholder="placeholder ?? ''"
              :label="label"
              :bad="!!error"
            />
          </label>
          <p v-if="error" class="err" role="alert">{{ error }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary" :disabled="busy || !secret.trim()">
              {{ t('settings.ai.keys.replaceGo') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.secret-dialog {
  width: min(440px, calc(100 * var(--vw) - 32px));
}
.lead {
  margin: calc(var(--space-4) * -0.5) 0 var(--space-4);
}
.shiro-field {
  margin-bottom: 0;
}
.err {
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
</style>
