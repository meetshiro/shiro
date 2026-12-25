<script setup lang="ts">
import { parseStructure } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStructuresStore } from '../../stores/structures'

// Edit this book's copy (docs/structures): the structure's Markdown as the book keeps it, checked
// as the writer types. Saving changes only this book.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ id: string; name: string }>()
const { t } = useI18n()
const structures = useStructuresStore()

const text = ref('')
watch(open, async (o) => {
  if (o) text.value = await structures.copyText(props.id)
})
const parsed = computed(() => parseStructure(text.value, props.id))
const blocking = computed(() => !parsed.value.structure)

async function save() {
  if (blocking.value) return
  await structures.saveCopy(props.id, text.value)
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog copy" data-testid="structure-copy">
        <DialogTitle class="shiro-dialog-title">{{
          t('structures.copy.title', { name })
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('structures.copy.hint')
        }}</DialogDescription>
        <textarea
          v-model="text"
          class="source"
          spellcheck="false"
          :aria-label="t('structures.copy.title', { name })"
        />
        <div v-if="parsed.problems.length" class="problems" role="status">
          <p>{{ t(blocking ? 'structures.copy.blocking' : 'structures.copy.problems') }}</p>
          <ul>
            <li v-for="p in parsed.problems" :key="p">{{ p }}</li>
          </ul>
        </div>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{ t('structures.cancel') }}</DialogClose>
          <button class="shiro-button primary" type="button" :disabled="blocking" @click="save">
            {{ t('structures.copy.save') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.copy {
  width: min(720px, calc(100 * var(--vw) - 32px));
}
.source {
  display: block;
  width: 100%;
  min-height: 360px;
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--paper);
  color: var(--ink);
  font: var(--type-mono-count);
  line-height: 1.6;
  resize: vertical;
}
.problems {
  margin-top: var(--space-3);
  font: var(--type-ui-body);
  color: var(--warning);
}
.problems p {
  margin: 0;
}
.problems ul {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-4);
}
</style>
