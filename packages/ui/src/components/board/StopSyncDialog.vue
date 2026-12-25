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

// Stop syncing, from a synced field's card: in this scene only, or in every scene of the book
// (docs/analysis 6.4). Either way the values stay, as the writer's.
const open = defineModel<boolean>('open', { required: true })
defineProps<{ name: string }>()
const emit = defineEmits<{ here: []; everywhere: [] }>()
const { t } = useI18n()

function pick(which: 'here' | 'everywhere') {
  // The choice goes out before the dialog closes: closing forgets which field it was for.
  if (which === 'here') emit('here')
  else emit('everywhere')
  open.value = false
}
</script>

<template>
  <AlertDialogRoot v-model:open="open">
    <AlertDialogPortal>
      <AlertDialogOverlay class="shiro-overlay" />
      <AlertDialogContent class="shiro-dialog stop-sync" data-testid="stop-sync">
        <AlertDialogTitle class="shiro-dialog-title">
          {{ t('scene.sync.stopTitle', { name }) }}
        </AlertDialogTitle>
        <AlertDialogDescription class="msg">{{ t('scene.sync.stopBody') }}</AlertDialogDescription>
        <div class="choices">
          <button type="button" class="choice" data-testid="stop-here" @click="pick('here')">
            <span class="what">{{ t('scene.sync.stopHere') }}</span>
            <span class="how">{{ t('scene.sync.stopHereHint') }}</span>
          </button>
          <button
            type="button"
            class="choice"
            data-testid="stop-everywhere"
            @click="pick('everywhere')"
          >
            <span class="what">{{ t('scene.sync.stopEverywhere') }}</span>
            <span class="how">{{ t('scene.sync.stopEverywhereHint') }}</span>
          </button>
        </div>
        <div class="shiro-dialog-actions">
          <AlertDialogCancel class="shiro-button">{{ t('scene.cancel') }}</AlertDialogCancel>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>

<style scoped>
.msg {
  margin: 0 0 14px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.choices {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}
.choice {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.choice:hover,
.choice:focus-visible {
  border-color: var(--ai);
  background: var(--ai-soft);
  outline: none;
}
.what {
  font: var(--type-ui-body-strong);
}
.how {
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
</style>
