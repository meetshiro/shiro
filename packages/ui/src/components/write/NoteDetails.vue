<script setup lang="ts">
import { SHIRO_SEES, shiroSees, type BinderNode, type ShiroSees } from '@shiro/core'
import { Eye, Folder, Link2 } from 'lucide-vue-next'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'
import NoteLinks from './NoteLinks.vue'

// A note's first tab in the drawer: what it is linked to, the folder it is in, and what Shiro sees
// of it, as rows in the style of a scene's properties.
const props = defineProps<{ note: BinderNode }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const ai = useAiStore()
const uid = useId()

const folder = computed(() => {
  void workspace.version
  const v = workspace.vault
  const p = v?.parentOf(props.note.id)
  return !p || p === v?.notes ? t('notes.top') : p.title
})
const sees = computed(() => shiroSees(props.note))
</script>

<template>
  <div class="note-details" data-testid="note-details">
    <div class="row top">
      <span class="lbl"
        ><Link2 class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" />{{
          t('notes.linkedTo')
        }}</span
      >
      <NoteLinks :note="note" />
    </div>
    <div class="row">
      <span class="lbl"
        ><Folder class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" />{{
          t('notes.folderRow')
        }}</span
      >
      <span class="val">{{ folder }}</span>
    </div>
    <div v-if="!ai.toolsOff" class="row">
      <label class="lbl" :for="`${uid}-sees`"
        ><Eye class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" />{{
          t('sees.label')
        }}</label
      >
      <ShiroSelect
        :id="`${uid}-sees`"
        class="val"
        :value="sees"
        @change="(v: string) => workspace.setShiroSees(note.id, v as ShiroSees)"
      >
        <option v-for="s in SHIRO_SEES" :key="s" :value="s">{{ t(`sees.${s}`) }}</option>
      </ShiroSelect>
    </div>
  </div>
</template>

<style scoped>
.note-details {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4) var(--space-4);
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 44%) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.row.top {
  align-items: start;
}
.row.top .lbl {
  padding-top: 4px;
}
.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.ico {
  flex: none;
}
.val {
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.val.shiro-select {
  height: 30px;
  background: transparent;
  box-shadow: none;
  font-weight: 400;
}
</style>
