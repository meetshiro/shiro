<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { citationText, sourceKey } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// Cmd+Shift+C: picks a source and a locator, and inserts the citation in Pandoc's form.
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ insert: [text: string] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const sources = computed(() => {
  void workspace.worldVersion
  return (workspace.world?.list('source') ?? []).filter((e) => sourceKey(e))
})
const key = ref('')
const locator = ref('')
const prefix = ref('')
const suffix = ref('')
watch(open, (o) => {
  if (!o) return
  key.value = sources.value[0] ? sourceKey(sources.value[0])! : ''
  locator.value = prefix.value = suffix.value = ''
})
function insert() {
  if (!key.value) return
  const loc = locator.value.trim()
  emit(
    'insert',
    citationText([
      {
        key: key.value,
        locator: /^\d+([–-]\d+)?$/.test(loc) ? `p. ${loc}` : loc,
        prefix: prefix.value.trim(),
        suffix: suffix.value.trim(),
        suppressAuthor: false,
      },
    ]),
  )
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog" :aria-describedby="undefined">
        <DialogTitle class="shiro-dialog-title">{{ t('research.cite.title') }}</DialogTitle>
        <p v-if="!sources.length" class="shiro-dialog-empty">{{ t('research.cite.none') }}</p>
        <form v-else @submit.prevent="insert">
          <label class="shiro-field">
            {{ t('research.cite.source') }}
            <ShiroSelect v-model="key" name="source">
              <option v-for="s in sources" :key="s.id" :value="sourceKey(s)">{{ s.name }}</option>
            </ShiroSelect>
          </label>
          <label class="shiro-field">
            {{ t('research.cite.locator') }}
            <input v-model="locator" class="shiro-input" name="locator" autofocus />
          </label>
          <div class="two">
            <label class="shiro-field">
              {{ t('research.cite.prefix') }}
              <input v-model="prefix" class="shiro-input" name="prefix" />
            </label>
            <label class="shiro-field">
              {{ t('research.cite.suffix') }}
              <input v-model="suffix" class="shiro-input" name="suffix" />
            </label>
          </div>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary">
              {{ t('research.cite.insert') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
}
</style>
