<script setup lang="ts">
import { fold, linkNote, noteLinks } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// What a note is linked to: scenes of the manuscript and entries of the World or Research.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ noteId: string }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const query = ref('')

const note = computed(() => {
  void workspace.version
  return workspace.vault?.node(props.noteId) ?? null
})
const links = computed(() => {
  void workspace.version
  return note.value ? noteLinks(note.value) : []
})

interface Option {
  id: string
  title: string
  detail: string
}
const options = computed<Option[]>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  if (!v) return []
  const scenes = v.scenes().map((s) => ({
    id: s.id,
    title: s.title || t('write.untitled'),
    detail: v.parentOf(s.id)?.title ?? '',
  }))
  const entries = (workspace.world?.list() ?? []).map((e) => ({
    id: e.id,
    title: e.name,
    detail: t(`world.kinds.${e.kind}`),
  }))
  const all = [...scenes, ...entries]
  const q = fold(query.value.trim())
  // Linked first, then the rest; a search looks through everything.
  const linked = all.filter((o) => links.value.includes(o.id))
  if (!q) return [...linked, ...all.filter((o) => !links.value.includes(o.id)).slice(0, 40)]
  return all.filter((o) => fold(`${o.title} ${o.detail}`).includes(q)).slice(0, 60)
})

async function toggle(o: Option) {
  const v = workspace.vault
  if (!v) return
  await linkNote(v, props.noteId, o.id, !links.value.includes(o.id))
  workspace.touch()
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog" :aria-describedby="undefined">
        <DialogTitle class="shiro-dialog-title">{{
          t('notes.linksTitle', { title: note?.title || t('notes.untitled') })
        }}</DialogTitle>
        <label class="shiro-field">
          {{ t('notes.linkSearch') }}
          <input v-model="query" class="shiro-input" type="search" autofocus />
        </label>
        <ul class="options" :aria-label="t('notes.links')">
          <li v-for="o in options" :key="o.id">
            <label>
              <input type="checkbox" :checked="links.includes(o.id)" @change="toggle(o)" />
              <span class="title">{{ o.title }}</span>
              <span class="detail">{{ o.detail }}</span>
            </label>
          </li>
          <li v-if="!options.length" class="none">{{ t('notes.noMatch') }}</li>
        </ul>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button">{{ t('write.close') }}</DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.options {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  max-height: calc(50 * var(--vh));
  overflow-y: auto;
}
.options label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 34px;
  padding: 0 6px;
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
}
.options label:hover {
  background: var(--hover);
}
.options input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none {
  padding: 8px 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
