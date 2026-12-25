<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CompareBody from './CompareBody.vue'

/** A version of the scene to compare: a snapshot or a cloud version. */
export interface CompareVersion {
  key: string
  label: string
  /** ISO time, so two versions compare oldest first. */
  at: string
  read: () => Promise<string>
}

/** Compare in the pane, or in a window on a phone: what it compares, and what its ticks do. */
export interface ComparePane {
  /** Which comparison: the History's of a scene, a conflict's, or a take's against the book. */
  id: 'history' | 'conflict' | 'alternative'
  scene: string
  versions: CompareVersion[]
  base: string
  current: () => Promise<string>
  currentLabel?: string
  forward?: boolean
  hint?: string
  restoreKey?: string
  restore: (text: string) => unknown
}

// Compare in a window, on a phone, where there is no pane beside the text (CompareBody).
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  versions: CompareVersion[]
  /** The version picked first. */
  initial: string | null
  current: () => Promise<string>
  currentLabel?: string
  forward?: boolean
  canRestore?: boolean
  hint?: string
  restoreKey?: string
}>()
const emit = defineEmits<{ restore: [text: string] }>()
const { t } = useI18n()
const base = ref('')
watch(
  open,
  (o) => {
    if (o) base.value = props.initial ?? props.versions[0]?.key ?? ''
  },
  { immediate: true },
)
function restored(text: string) {
  emit('restore', text)
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog compare" :aria-describedby="undefined">
        <DialogTitle class="shiro-dialog-title">{{ t('write.compare.title') }}</DialogTitle>
        <CompareBody
          v-if="open && base"
          v-model:base="base"
          :versions="versions"
          :current="current"
          :current-label="currentLabel"
          :forward="forward"
          :can-restore="canRestore ?? true"
          :hint="hint"
          :restore-key="restoreKey"
          @restore="restored"
        >
          <template #dialog-actions="{ restore, restorable, taken }">
            <div class="shiro-dialog-actions">
              <DialogClose class="shiro-button">{{ t('write.close') }}</DialogClose>
              <button
                v-if="restorable"
                type="button"
                class="shiro-button primary"
                :disabled="!taken"
                @click="restore"
              >
                {{ t(restoreKey ?? 'write.compare.restore', { n: taken }, taken) }}
              </button>
            </div>
          </template>
        </CompareBody>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.compare {
  width: min(1040px, calc(100 * var(--vw) - 32px));
}
</style>
