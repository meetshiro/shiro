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
import { useI18n } from 'vue-i18n'

// Deleting a folder that holds entries (pick 4A): keep them, moved to the folder above (the
// default, last), or send them all to the trash with it. An empty folder goes without asking.
const open = defineModel<boolean>('open', { required: true })
defineProps<{ name: string; entries: number; folders: number; up: string }>()
const emit = defineEmits<{ choose: [mode: 'up' | 'trash'] }>()
const { t } = useI18n()
function choose(mode: 'up' | 'trash') {
  emit('choose', mode)
  open.value = false
}
</script>

<template>
  <AlertDialogRoot v-model:open="open">
    <AlertDialogPortal>
      <AlertDialogOverlay class="shiro-overlay" />
      <AlertDialogContent class="shiro-dialog" data-testid="delete-folder">
        <AlertDialogTitle class="shiro-dialog-title">{{
          t('world.deleteFolder.title', { name })
        }}</AlertDialogTitle>
        <AlertDialogDescription class="msg">
          {{
            folders
              ? t('world.deleteFolder.holdsBoth', {
                  entries: t('world.deleteFolder.entries', { n: entries }, entries),
                  folders: t('world.deleteFolder.folders', { n: folders }, folders),
                })
              : t('world.deleteFolder.holds', {
                  entries: t('world.deleteFolder.entries', { n: entries }, entries),
                })
          }}
        </AlertDialogDescription>
        <div class="shiro-dialog-actions">
          <AlertDialogCancel class="shiro-button">{{ t('scene.cancel') }}</AlertDialogCancel>
          <button
            type="button"
            class="shiro-button danger"
            data-testid="delete-folder-trash"
            @click="choose('trash')"
          >
            {{ t('world.deleteFolder.trash') }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="delete-folder-keep"
            @click="choose('up')"
          >
            {{ t('world.deleteFolder.keep', { name: up }) }}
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
</style>
