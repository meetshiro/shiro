<script setup lang="ts">
import { linkNote, noteLinks, type BinderNode } from '@shiro/core'
import { FileText, Plus, X } from 'lucide-vue-next'
import { computed, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLinks } from '../../composables/useLinks'
import { useWorkspaceStore } from '../../stores/workspace'
import { KIND_ICONS } from '../world/kindIcons'
import NoteLinksDialog from './NoteLinksDialog.vue'

// What a note is linked to, as chips: under its title in Write and on its first tab in the drawer.
// A chip opens the scene or entry; its cross takes the link off; "Link" adds one.
const props = defineProps<{ note: BinderNode }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const links = useLinks()
const picking = ref(false)

interface Chip {
  id: string
  label: string
  icon: Component
}
const chips = computed<Chip[]>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  return noteLinks(props.note).flatMap((id): Chip[] => {
    const n = v?.node(id)
    if (n) return [{ id, label: n.title || t('write.untitled'), icon: FileText }]
    const e = workspace.world?.get(id)
    return e ? [{ id, label: e.name, icon: KIND_ICONS[e.kind] }] : []
  })
})
async function unlink(id: string) {
  const v = workspace.vault
  if (!v) return
  await linkNote(v, props.note.id, id, false)
  workspace.touch()
}
</script>

<template>
  <div class="note-links" :aria-label="t('notes.linkedTo')" role="group" data-testid="note-links">
    <span v-for="c in chips" :key="c.id" class="chip" :data-link="c.id">
      <button type="button" class="chip-open" :title="c.label" @click="links.open(c.id)">
        <component :is="c.icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span class="chip-label">{{ c.label }}</span>
      </button>
      <button
        type="button"
        class="chip-x"
        :aria-label="t('notes.unlink', { title: c.label })"
        :title="t('notes.unlink', { title: c.label })"
        @click="unlink(c.id)"
      >
        <X :size="12" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </span>
    <button type="button" class="chip add" data-testid="note-link-add" @click="picking = true">
      <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('notes.addLink') }}
    </button>
    <NoteLinksDialog v-if="picking" v-model:open="picking" :note-id="note.id" />
  </div>
</template>

<style scoped>
.note-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-height: 26px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-caption);
}
.chip-open,
.chip-x,
.chip.add {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.chip-open {
  min-width: 0;
  padding: 0 4px 0 10px;
}
.chip-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip-x {
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-right: 2px;
  border-radius: var(--radius-pill);
  color: var(--ink-faint);
}
.chip-x:hover {
  color: var(--ink);
  background: var(--hover);
}
.chip.add {
  padding: 0 10px;
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--edge);
  color: var(--ink-muted);
}
.chip.add:hover {
  color: var(--ink);
  background: var(--hover);
}
.chip-open:focus-visible,
.chip-x:focus-visible,
.chip.add:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
