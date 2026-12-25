<script setup lang="ts">
import { parseItemTemplate } from '@shiro/core'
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
import { useWorkspaceStore } from '../../stores/workspace'

// Settings › Book › Templates, Edit (docs/templates/README.md, “Templates in Settings”): the
// template's Markdown as the book keeps it, checked as the writer types, as Edit this book's copy
// is for a structure. A template with a problem can be saved, to be fixed in steps; it is not
// offered until it has none. Given a `source`, it edits that text instead of a file of the book
// (Edit template, on a template of the writer's in My library), and hands the text back to be
// saved.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  path: string
  id: string
  name: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  source?: string
  hint?: string
}>()
const emit = defineEmits<{ saved: [text: string] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const text = ref('')
const failed = ref(false)
// At once too: the pages mount it already open, on the template they edit.
watch(
  open,
  async (o) => {
    if (!o) return
    failed.value = false
    text.value = props.source ?? (await workspace.vault?.fs.read(props.path).catch(() => '')) ?? ''
  },
  { immediate: true },
)
const parsed = computed(() => parseItemTemplate(text.value, props.id, props.language))
const blocking = computed(() => !parsed.value.template)

async function save() {
  const v = workspace.vault
  if (blocking.value) return
  if (props.source !== undefined) {
    emit('saved', text.value)
    open.value = false
    return
  }
  if (!v) return
  try {
    await v.fs.write(props.path, text.value)
    workspace.touch()
    emit('saved', text.value)
    open.value = false
  } catch {
    failed.value = true
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog copy" data-testid="template-file">
        <DialogTitle class="shiro-dialog-title">{{
          t('templates.settings.fileTitle', { name })
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">
          {{ hint ?? t('templates.settings.fileHint') }}
          <code>{{ path }}</code>
        </DialogDescription>
        <textarea
          v-model="text"
          class="source"
          spellcheck="false"
          :aria-label="t('templates.settings.fileTitle', { name })"
        />
        <div v-if="parsed.problems.length" class="problems" role="status">
          <p>
            {{
              t(blocking ? 'templates.settings.fileBlocking' : 'templates.settings.fileProblems')
            }}
          </p>
          <ul>
            <li v-for="p in parsed.problems" :key="p">{{ p }}</li>
          </ul>
        </div>
        <p v-if="failed" class="err" role="alert">{{ t('states.error') }}</p>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{
            t('templates.settings.cancel')
          }}</DialogClose>
          <button
            class="shiro-button primary"
            type="button"
            data-testid="template-file-save"
            :disabled="blocking"
            @click="save"
          >
            {{ t('templates.settings.save') }}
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
code {
  font: var(--type-mono-count);
  color: var(--ink-muted);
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
.err {
  color: var(--danger);
  font: var(--type-ui-body);
}
</style>
