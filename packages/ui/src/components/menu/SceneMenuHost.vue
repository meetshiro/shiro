<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useWorkspaceStore } from '../../stores/workspace'
import NameDialog from '../base/NameDialog.vue'
import SaveChapterTemplateDialog from '../templates/SaveChapterTemplateDialog.vue'
import ShareSceneDialog from '../write/ShareSceneDialog.vue'

// What a scene's menu leaves behind once it closes, wherever it was opened: the name it asks for (a
// new collection, a scene's new title), a chapter's Save as template, a scene's Share this scene, and what it did, read out.
// Mounted once by the project view.
const { t } = useI18n()
const m = useSceneMenu()
const workspace = useWorkspaceStore()

const open = computed({
  get: () => m.asking.value !== null,
  set: (o) => {
    if (!o) m.asking.value = null
  },
})
const ask = computed(() => m.asking.value)
const title = computed(() => {
  const a = ask.value
  if (a?.kind !== 'rename') return t('board.newCollection')
  const folder = workspace.vault?.node(a.id)?.kind === 'folder'
  return folder ? t('itemMenu.renameChapter') : t('itemMenu.renameScene')
})
const label = computed(() =>
  ask.value?.kind === 'rename' ? t('itemMenu.sceneTitle') : t('board.collectionName'),
)
const initial = computed(() => (ask.value?.kind === 'rename' ? m.titleOf(ask.value.id) : ''))
function submit(name: string) {
  const a = ask.value
  if (!a) return
  if (a.kind === 'rename') void m.rename(a.id, name)
  else void m.newCollectionWith(a.ids, name)
}
</script>

<template>
  <NameDialog
    v-model:open="open"
    :title="title"
    :label="label"
    :initial="initial"
    @submit="submit"
  />
  <SaveChapterTemplateDialog />
  <ShareSceneDialog />
  <p class="sr-only" aria-live="polite">{{ m.announce.value }}</p>
</template>
