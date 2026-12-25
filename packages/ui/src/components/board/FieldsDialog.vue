<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import PropertiesEditor from './PropertiesEditor.vue'

// The scene fields editor, opened from the Board's Fields filter and from scene details.
const open = defineModel<boolean>('open', { required: true })
/** A scene detail to open on (Status, Label, Keywords from the Board's filter menus). */
defineProps<{ focus?: string }>()
const { t } = useI18n()
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog wide" data-testid="edit-fields">
        <header class="head">
          <DialogTitle class="shiro-dialog-title">{{ t('properties.title') }}</DialogTitle>
          <DialogClose class="close" :aria-label="t('properties.close')" data-testid="fields-close">
            <X :size="20" :stroke-width="1.8" aria-hidden="true" />
          </DialogClose>
        </header>
        <PropertiesEditor :focus="focus" />
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button primary" type="button">{{
            t('values.done')
          }}</DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* The close cross sits top right, level with the title, as in Settings. */
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin: -8px -10px var(--space-3) 0;
}
.head .shiro-dialog-title {
  margin: 0;
}
.close {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
}
.close:hover {
  background: var(--hover);
}
.wide {
  width: min(820px, calc(100 * var(--vw) - 32px));
}
</style>
