<script setup lang="ts">
import { X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DocumentText from './DocumentText.vue'

// A document of an entry or a media board, read in a sheet over the page: Word, OpenDocument,
// RTF, Markdown and text files. Opened from the file's tile.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ path: string | null }>()
const { t } = useI18n()
const name = computed(() => props.path?.slice(props.path.lastIndexOf('/') + 1) ?? '')
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog sheet" :aria-describedby="undefined">
        <header>
          <DialogTitle class="shiro-dialog-title">{{ name }}</DialogTitle>
          <DialogClose class="close" :aria-label="t('world.viewer.close')">
            <X :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DialogClose>
        </header>
        <DocumentText v-if="path" :path="path" />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.sheet {
  width: min(720px, calc(100 * var(--vw) - 32px));
}
header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
header .shiro-dialog-title {
  flex: 1;
  overflow-wrap: anywhere;
}
.close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: -4px -4px 0 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.close:hover {
  background: var(--hover);
  color: var(--ink);
}
</style>
