<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useNotebookName } from '../../composables/useNotebookName'
import { COPY_FORMATS, usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'

// Publish header: Preview opens Export, where the live preview is; Export compiles with the
// current preset and saves the file. Both are about shipping the book, so they show only on the
// views that prepare it (Details, Cover, Export, Amazon KDP); Preview hides on Export, which already
// shows the preview beside its settings. Goals, Co-authors and the rest of Project show neither.
// On Export, a copy of the project picked under Copies is what Export saves.
const { t } = useI18n()
const pub = usePublishStore()
const route = useRoute()
const router = useRouter()

const SHIPPING = ['details', 'cover', 'export', 'kdp']

/** Markers left in what the book compiles: said before export, listed in Export. */
/** The open section, as PublishLens reads it: Details when none is named. */
const section = computed(() =>
  typeof route.query.section === 'string' && route.query.section ? route.query.section : 'details',
)
/** A Carnet's settings (docs/specs/2026-12-06-carnet.md): nothing to ship, a way back instead. */
const workspace = useWorkspaceStore()
const carnet = computed(() => {
  void workspace.version
  return !!workspace.vault?.isCarnet
})
const shipping = computed(() => !carnet.value && SHIPPING.includes(section.value))
function back() {
  if (workspace.currentId)
    void router.push({ name: 'lens', params: { projectId: workspace.currentId, lens: 'world' } })
}
const markers = computed(() => pub.markersLeft.reduce((n, s) => n + s.markers.length, 0))
const notebook = useNotebookName()
/** The copy Export saves, on Export only: elsewhere Export is the edition's. */
const copy = computed(() => (section.value === 'export' ? pub.copy : null))

function run() {
  if (copy.value)
    void pub.exportCopy(copy.value, { notebook: notebook.value, board: t('lens.board') })
  else void pub.exportBook(t('publish.snapshot'))
}

function preview() {
  void router.replace({ query: { ...route.query, section: 'export' } })
}
</script>

<template>
  <div v-if="carnet" class="publish-header">
    <button type="button" class="shiro-button" data-testid="carnet-back" @click="back">
      <ArrowLeft :size="14" :stroke-width="1.8" aria-hidden="true" />
      {{ t('carnet.settings.back', { name: workspace.vault?.project.title ?? '' }) }}
    </button>
  </div>
  <div v-else-if="shipping" class="publish-header" data-testid="publish-header">
    <span v-if="pub.error" class="error" role="alert">{{ t('publish.exportFailed') }}</span>
    <span v-else-if="pub.last" class="done" role="status" data-testid="export-done">
      {{
        pub.last.pages
          ? t('publish.savedPages', { name: pub.last.name, n: pub.last.pages })
          : t('publish.saved', { name: pub.last.name })
      }}
    </span>
    <button
      v-else-if="markers && section !== 'export'"
      type="button"
      class="warn"
      data-testid="markers-warning"
      @click="preview"
    >
      {{ t('markers.left', { n: markers }, markers) }}
    </button>
    <button v-if="section !== 'export'" type="button" class="shiro-button" @click="preview">
      {{ t('publish.preview') }}
    </button>
    <button
      type="button"
      class="shiro-button primary"
      data-testid="export"
      :disabled="pub.busy"
      @click="run"
    >
      {{
        pub.busy
          ? t('publish.exporting')
          : t('publish.exportAs', {
              format: copy ? COPY_FORMATS[copy] : t(`publish.formats.${pub.settings.format}`),
            })
      }}
    </button>
  </div>
</template>

<style scoped>
.publish-header {
  display: flex;
  align-items: center;
  gap: 8px;
}
.done,
.error {
  margin-right: 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.error {
  color: var(--danger);
}
.warn {
  margin-right: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-decoration: underline;
  cursor: pointer;
}
</style>
