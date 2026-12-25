<script setup lang="ts">
import { entryKindsOn, isPageKind, removeCustomKind, type EntryKind } from '@shiro/core'
import { FileText } from 'lucide-vue-next'
import { computed, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import IndexTabs, { type IndexTab } from '../base/IndexTabs.vue'
import FieldsEditor from './FieldsEditor.vue'
import KindProperties from './KindProperties.vue'
import { customKindIcon, KIND_ICONS } from '../world/kindIcons'

// Fields (docs/properties): one idea for every file the book has. A tab for scenes (the scene
// details editor, with its categories), then one per Notebook kind the book's extensions turn on,
// then one per kind of the writer's own, which can be removed there (its entries stay, as pages).
/** A scene detail to open on. */
defineProps<{ focus?: string }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const kinds = computed<EntryKind[]>(() => {
  void workspace.version
  const v = workspace.vault
  return v ? entryKindsOn(v.project, v.series).filter((k) => !isPageKind(k) && k !== 'custom') : []
})
const tabs = computed<IndexTab[]>(() => [
  { id: 'scene', label: t('properties.tabs.scene'), testid: 'properties-tab-scene' },
  ...kinds.value.map((k) => ({
    id: k,
    label: t(`world.kind.${k}`),
    testid: `properties-tab-${k}`,
  })),
  ...workspace.customKinds.map((k) => ({
    id: `kind:${k.id}`,
    label: k.name,
    testid: `properties-tab-kind-${k.id}`,
  })),
])
/** Each tab's icon: the scene's, each kind's as the Notebook shows it. */
const icons = computed<Record<string, Component>>(() => ({
  scene: FileText,
  ...Object.fromEntries(kinds.value.map((k) => [k, KIND_ICONS[k]])),
  ...Object.fromEntries(workspace.customKinds.map((k) => [`kind:${k.id}`, customKindIcon(k)])),
}))
const tab = ref('scene')
const own = computed(() =>
  tab.value.startsWith('kind:')
    ? (workspace.customKinds.find((k) => `kind:${k.id}` === tab.value) ?? null)
    : null,
)
watch(tabs, (ts) => {
  if (!ts.some((x) => x.id === tab.value)) tab.value = 'scene'
})

const askOpen = ref(false)
async function removeKind() {
  const k = own.value
  const w = workspace.world
  if (!k || !w) return
  await removeCustomKind(w.fs, k.id)
  await workspace.loadCustomKinds()
  workspace.touchWorld()
  askOpen.value = false
}
</script>

<template>
  <IndexTabs
    :tabs="tabs"
    :active="tab"
    :label="t('properties.title')"
    data-testid="properties-editor"
    @select="tab = $event"
  >
    <template #icon="{ tab: x }">
      <component
        :is="icons[x.id]"
        v-if="icons[x.id]"
        class="tab-icon"
        :size="16"
        :stroke-width="1.8"
        aria-hidden="true"
      />
    </template>
    <FieldsEditor v-if="tab === 'scene'" :focus="focus" />
    <template v-else-if="own">
      <KindProperties :key="own.id" :kind="own.id" :label="own.name" />
      <button
        type="button"
        class="shiro-button danger remove-kind"
        data-testid="remove-custom-kind"
        @click="askOpen = true"
      >
        {{ t('properties.removeKind', { name: own.name }) }}
      </button>
      <ConfirmDialog
        v-model:open="askOpen"
        :title="t('properties.removeKind', { name: own.name })"
        :message="t('properties.removeKindText')"
        :action="t('properties.removeKindAction')"
        danger
        @confirm="removeKind"
      />
    </template>
    <KindProperties v-else :kind="tab" />
  </IndexTabs>
</template>

<style scoped>
.tab-icon {
  flex: none;
}
.remove-kind {
  align-self: flex-start;
  margin-top: var(--space-3);
}
</style>
