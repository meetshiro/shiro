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
import { useI18n } from 'vue-i18n'
import HindiKeys from './HindiKeys.vue'

defineProps<{ keys: string }>()
const emit = defineEmits<{ back: [] }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
/** Closed, the caret is back in the text, ready to write. */
function back(e: Event) {
  e.preventDefault()
  emit('back')
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog hindi-dialog"
        data-testid="hindi-keys-dialog"
        @close-auto-focus="back"
      >
        <DialogTitle class="shiro-dialog-title">{{ t('hindi.typing') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('hindi.typingAbout', { keys })
        }}</DialogDescription>
        <HindiKeys />
        <div class="foot">
          <DialogClose class="shiro-button primary">{{ t('hindi.done') }}</DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.hindi-dialog {
  width: min(620px, calc(100 * var(--vw) - 32px));
}
.foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
</style>
