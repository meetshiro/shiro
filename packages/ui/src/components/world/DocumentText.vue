<script setup lang="ts">
import { documentText, type DocumentText } from '@shiro/core'
import { previewHtml } from '@shiro/editor'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// A document of the World or Research read as text: Word, OpenDocument and RTF as formatted text,
// Markdown rendered, and a table of values, code or a plain text file as it is. Read only.
const props = defineProps<{ path: string }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

/** The most shown at once: a longer file (a large table of values) shows its start. */
const MAX_SHOWN = 300_000
const doc = ref<DocumentText | null>(null)
const cut = ref(false)
const state = ref<'loading' | 'ready' | 'missing' | 'unreadable'>('loading')
watch(
  () => props.path,
  async (path) => {
    doc.value = null
    cut.value = false
    state.value = 'loading'
    let data: Uint8Array
    try {
      data = await workspace.world!.fs.readBytes(path)
    } catch {
      if (path === props.path) state.value = 'missing'
      return
    }
    const read = await documentText(path, data).catch(() => null)
    if (path !== props.path) return
    cut.value = !!read && read.text.length > MAX_SHOWN
    doc.value = read && cut.value ? { ...read, text: read.text.slice(0, MAX_SHOWN) } : read
    state.value = read ? 'ready' : 'unreadable'
  },
  { immediate: true },
)

// Word and RTF keep underline and strikethrough as HTML, which the preview shows as text.
const html = computed(() =>
  doc.value?.format === 'markdown'
    ? previewHtml(
        doc.value.text
          .replace(/<\/?u>/g, '')
          .replace(/<s>([\s\S]*?)<\/s>/g, '~~$1~~')
          .replace(/<br>/g, ' '),
      )
    : '',
)
</script>

<template>
  <div class="doc" data-testid="document-text">
    <p v-if="state === 'loading'" class="note" role="status">{{ t('states.loading') }}</p>
    <p v-else-if="state === 'missing'" class="note" role="status">{{ t('beside.missingFile') }}</p>
    <p v-else-if="state === 'unreadable'" class="note" role="status">
      {{ t('world.media.unreadable') }}
    </p>
    <p v-else-if="!doc?.text.trim()" class="note">{{ t('world.media.emptyFile') }}</p>
    <!-- eslint-disable-next-line vue/no-v-html -- previewHtml shows HTML as text -->
    <div v-else-if="doc.format === 'markdown'" class="md" v-html="html" />
    <pre v-else class="plain">{{ doc.text }}</pre>
    <p v-if="cut" class="note cut" role="status">{{ t('world.media.cut') }}</p>
  </div>
</template>

<style scoped>
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.cut {
  margin-top: 12px;
}
.md {
  font: normal 400 16px/26px var(--font-serif);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.md :deep(p),
.md :deep(ul),
.md :deep(ol),
.md :deep(blockquote),
.md :deep(pre),
.md :deep(table) {
  margin: 0 0 12px;
}
.md :deep(ul),
.md :deep(ol) {
  padding-left: 20px;
  list-style: disc;
}
.md :deep(ol) {
  list-style: decimal;
}
.md :deep(h1),
.md :deep(h2),
.md :deep(h3),
.md :deep(h4),
.md :deep(h5),
.md :deep(h6) {
  margin: 18px 0 8px;
  font: var(--type-ui-heading);
}
.md :deep(blockquote) {
  padding-left: 12px;
  border-left: 2px solid var(--line-strong);
  color: var(--ink-muted);
}
.md :deep(code) {
  font: var(--type-mono-count);
}
.md :deep(a) {
  color: inherit;
}
.md :deep(img) {
  display: none;
}
.md :deep(table) {
  border-collapse: collapse;
  font: var(--type-ui-body);
}
.md :deep(th),
.md :deep(td) {
  padding: 4px 8px;
  border: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
}
.plain {
  margin: 0;
  font: var(--type-mono-count);
  color: var(--ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
