<script setup lang="ts">
import {
  castBySlot,
  chapterKeeps,
  chapterTemplateSource,
  fieldsOf,
  type ChapterKeep,
  type ChapterKeepSource,
} from '@shiro/core'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoticesStore } from '../../stores/notices'
import { useStructuresStore } from '../../stores/structures'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import SaveTemplateDialog from './SaveTemplateDialog.vue'

// Save as template on a chapter (docs/templates/README.md, “Chapter templates”), from its menu in
// the outline or its page: the chapter asked for in the templates store (`savingChapter`), as a
// chapter template of its scenes' titles and what the checklist ticks of their points of view and
// details, never their text, its brief or summary as prompts. Mounted once (SceneMenuHost), so it
// outlives the menu.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const templates = useTemplatesStore()
const structures = useStructuresStore()
const notices = useNoticesStore()

const open = computed({
  get: () => templates.savingChapter !== null,
  set: (o) => {
    if (!o) templates.savingChapter = null
  },
})
const folder = computed(() => {
  void workspace.version
  const id = templates.savingChapter
  const n = id ? workspace.vault?.node(id) : undefined
  return n?.kind === 'folder' ? n : null
})
/** The cast by slot, read once the dialog opens: a point of view is kept as its lead's slot. */
const cast = shallowRef(new Map<string, string>())
watch(
  folder,
  async (f) => {
    const v = workspace.vault
    if (f && v) cast.value = await castBySlot(v, workspace.world ?? undefined)
  },
  { immediate: true },
)
const source = computed<ChapterKeepSource | null>(() => {
  const v = workspace.vault
  const f = folder.value
  if (!v || !f) return null
  return {
    meta: f.meta,
    scenes: v.scenes(f).map((s) => ({ title: s.title, meta: s.meta })),
    fields: fieldsOf(v),
    cast: cast.value,
  }
})
const keeps = computed(() => {
  const s = source.value
  if (!s) return []
  // A scene structure shows by its name, as a scene's checklist shows it.
  return chapterKeeps(s).map((k) =>
    k.key === 'scene_structure'
      ? {
          ...k,
          value: k.value
            .split(', ')
            .map((id) => structures.scenes.find((x) => x.id === id)?.name ?? id)
            .join(', '),
        }
      : k,
  )
})
function text(name: string, description: string, keep: readonly string[]) {
  const s = source.value
  return s
    ? chapterTemplateSource({
        name,
        description,
        chapter: { ...s, keep: keep as ChapterKeep[] },
      })
    : ''
}
function saved(where: 'project' | 'library', name: string) {
  notices.say(t(`templates.save.saved.${where}`, { name }))
}
</script>

<template>
  <!-- Mounted while closed too, so opening it starts the form afresh. -->
  <SaveTemplateDialog
    v-model:open="open"
    kind="chapter"
    :name="folder?.title ?? ''"
    :source="text"
    :keeps="keeps"
    @saved="saved"
  />
</template>
