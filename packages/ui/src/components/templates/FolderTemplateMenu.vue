<script setup lang="ts">
import { ChevronDown, LayoutTemplate } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTemplatesStore } from '../../stores/templates'
import FolderTemplateItems from './FolderTemplateItems.vue'

// New scenes here use… on a chapter's or a part's page, and New chapters here use… on a part's
// (docs/templates/README.md, “Defaults” and “Chapter templates”): a button in the page's tools
// naming the folder's choice, opening the same rows as the folder's menu in the outline. Shown
// while the book has templates of its own of that kind.
const props = withDefaults(defineProps<{ folderId: string; kind?: 'scene' | 'chapter' }>(), {
  kind: 'scene',
})
const { t } = useI18n()
const templates = useTemplatesStore()
const own = computed(() => (props.kind === 'scene' ? templates.ownScenes : templates.ownChapters))
const current = computed(() => {
  const id = templates.folderTemplate(props.folderId, props.kind)
  return (id && own.value.find((x) => x.id === id)?.name) || null
})
/** Its words: a scene's under `templates.folderDefault`, a chapter's under `templates.chapter`. */
const words = computed(() =>
  props.kind === 'scene' ? 'templates.folderDefault' : 'templates.chapter.folderDefault',
)
const label = computed(() =>
  current.value
    ? t(`${words.value}.current`, { name: current.value })
    : t(`${words.value}.currentBook`),
)
</script>

<template>
  <DropdownMenuRoot v-if="own.length">
    <DropdownMenuTrigger
      class="folder-template"
      :title="label"
      :data-testid="kind === 'scene' ? 'folder-template' : 'folder-chapter-template'"
    >
      <LayoutTemplate :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ label }}</span>
      <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
        <FolderTemplateItems :folder-id="folderId" :kind="kind" />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
/* As the page's other tools: a quiet pill in the header. */
.folder-template {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 320px;
  padding: 5px 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
.folder-template:hover,
.folder-template[data-state='open'] {
  background: var(--hover);
}
.folder-template > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.folder-template > svg {
  flex: none;
  color: var(--ink-muted);
}
</style>
