<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotebookName } from '../../composables/useNotebookName'
import type { CopyId } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'

// Publish › Export, a copy of the project in place of an edition (docs/export-styles, Copies): what
// it holds and the file it saves as. Export, top right, saves it. Nothing in it is laid out, so
// there are no tabs and no preview.
const props = defineProps<{ copy: CopyId }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const notebook = useNotebookName()

const title = computed(() => {
  void workspace.version
  return (workspace.vault?.project.title ?? 'Book').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Book'
})
/** The file's name, as the store saves it. */
const fileName = computed(() => {
  switch (props.copy) {
    case 'zip':
      return `${title.value}.zip`
    case 'worldJson':
      return `${title.value} ${notebook.value}.json`
    case 'worldCsv':
      return `${title.value} ${notebook.value}.csv`
    default:
      return `${title.value} ${t('lens.board')}.csv`
  }
})
/** A book of a series goes out inside its series' folder, with the World it shares. */
const inSeries = computed(() => props.copy === 'zip' && !!workspace.current?.series)
</script>

<template>
  <div class="options shiro-islands" data-testid="copy">
    <header class="edition">
      <h2 class="edition-name">
        {{ t(`publish.export.copies.items.${copy}`, { notebook }) }}
      </h2>
      <p class="hint">{{ t('publish.export.copies.kind') }}</p>
    </header>
    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('publish.export.copies.inside') }}</h3>
      <p class="body">{{ t(`publish.export.copies.hints.${copy}`, { notebook }) }}</p>
      <p v-if="inSeries" class="body" data-testid="copy-series">
        {{ t('publish.export.copies.hints.zipSeries', { notebook }) }}
      </p>
      <p class="hint" data-testid="copy-file">
        {{ t('publish.export.copies.saves', { name: fileName }) }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.edition {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
}
.edition-name {
  margin: 0;
  font: var(--type-ui-heading);
}
.body {
  margin: 0 0 8px;
  font: var(--type-ui-body);
}
.hint {
  margin: 4px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
