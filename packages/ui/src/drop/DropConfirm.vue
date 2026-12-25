<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ConfirmDialog from '../components/base/ConfirmDialog.vue'
import { dropQuestion } from './useFileDrops'

// The question a large drop of files asks before anything is added (useFileDrops).
const { t } = useI18n()
const q = computed(() => dropQuestion.value)
const open = computed({
  get: () => !!q.value,
  set: (v: boolean) => {
    if (!v) q.value?.answer(false)
  },
})
</script>

<template>
  <ConfirmDialog
    v-model:open="open"
    :title="q?.title ?? ''"
    :message="q?.message"
    :action="q?.action ?? ''"
    :cancel="t('world.drop.cancel')"
    data-testid="drop-confirm"
    @confirm="q?.answer(true)"
  />
</template>
