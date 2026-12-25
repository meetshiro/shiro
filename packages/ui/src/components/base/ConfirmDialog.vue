<script setup lang="ts">
import {
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui'
import { ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'

// Asks before something that cannot be undone (docs/design/README.md, "Removing, deleting"): an
// edition, a style, an API key, a skill, a field. `danger` paints the action red when it deletes;
// `cancel` names what the writer keeps ("Keep key"). Anything more the question needs (a choice, a
// list of what goes with it) goes in the default slot, under the message. With `stay`, the action
// does not close the dialog: the caller closes it once the work is done, and shows `error` if it
// fails, while `busy` holds the action. Without `action`, the slot holds the way on itself, and
// the dialog only offers to cancel.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  title: string
  message?: string
  action?: string
  cancel?: string
  danger?: boolean
  stay?: boolean
  busy?: boolean
  error?: string | null
}>()
const emit = defineEmits<{ confirm: [] }>()
const { t } = useI18n()
// The words stay as they were while the dialog fades out, once the caller has let go of the thing
// it asked about.
const shown = ref({ ...props })
watchEffect(() => {
  if (open.value) shown.value = { ...props }
})
// The caller hears the answer before the dialog closes, so what it asked about is still there.
function answer() {
  emit('confirm')
  if (!props.stay) open.value = false
}
</script>

<template>
  <AlertDialogRoot v-model:open="open">
    <AlertDialogPortal>
      <AlertDialogOverlay class="shiro-overlay" />
      <AlertDialogContent class="shiro-dialog">
        <AlertDialogTitle class="shiro-dialog-title">{{ shown.title }}</AlertDialogTitle>
        <AlertDialogDescription v-if="shown.message" class="msg">{{
          shown.message
        }}</AlertDialogDescription>
        <slot />
        <p v-if="error" class="err" role="alert">{{ error }}</p>
        <div class="shiro-dialog-actions">
          <AlertDialogCancel class="shiro-button">{{
            shown.cancel ?? t('scene.cancel')
          }}</AlertDialogCancel>
          <button
            v-if="shown.action"
            type="button"
            class="shiro-button"
            :class="shown.danger ? 'danger' : 'primary'"
            :disabled="busy"
            data-testid="confirm"
            @click="answer"
          >
            {{ shown.action }}
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>

<style scoped>
.msg {
  margin: 0 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.err {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
</style>
