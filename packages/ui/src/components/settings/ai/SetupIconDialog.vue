<script setup lang="ts">
import type { Setup } from '@shiro/ai'
import { SETUP_ICONS, type SetupIcon } from '@shiro/core'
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
import { useSetupName } from '../../../composables/useSetups'
import { useAiStore } from '../../../stores/ai'
import IconGrid from '../../base/IconGrid.vue'
import { SETUP_ICON_COMPONENTS, setupIconOf } from './setupIcons'

// An AI Setup's icon (picks 2026-11-25): one of SETUP_ICONS, in ink. Saved on Save, so the tabs
// and the new book page do not flicker through every icon tried on the way.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ setup: Setup | null }>()
const emit = defineEmits<{ saved: [id: string] }>()
const { t } = useI18n()
const ai = useAiStore()
const name = useSetupName()
const icon = ref<SetupIcon | null>(null)
watch(open, (o) => o && (icon.value = setupIconOf(props.setup)))

function save() {
  if (props.setup && icon.value && icon.value !== setupIconOf(props.setup)) {
    ai.setSetupIcon(props.setup.id, icon.value)
    emit('saved', props.setup.id)
  }
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog" data-testid="setup-icon-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          t('setups.iconFor', { name: name(setup) })
        }}</DialogTitle>
        <form @submit.prevent="save">
          <IconGrid
            v-model="icon"
            class="setup-icons"
            :icons="SETUP_ICONS"
            :components="SETUP_ICON_COMPONENTS"
            :label="t('setups.icon')"
            :name-of="(i) => t(`setups.icons.${i}`)"
          />
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary" data-testid="setup-icon-save">
              {{ t('scene.save') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* Sixteen icons, as two even rows of eight. */
.setup-icons {
  display: grid;
  grid-template-columns: repeat(8, 36px);
  margin-bottom: var(--space-4);
}
</style>
