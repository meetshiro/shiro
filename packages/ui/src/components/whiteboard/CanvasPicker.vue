<script setup lang="ts">
import { fold } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// Picks scenes and notes from the binder, or World entries, to place on the canvas. What is
// already there is shown, checked and disabled.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ kind: 'docs' | 'entries'; onCanvas: Set<string> }>()
const emit = defineEmits<{ add: [ids: string[]] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const query = ref('')
const picked = ref<string[]>([])
watch(open, (o) => {
  if (!o) return
  query.value = ''
  picked.value = []
})

interface Row {
  id: string
  name: string
}
const groups = computed<{ title: string; rows: Row[] }[]>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  if (props.kind === 'entries') {
    const all = workspace.world?.list() ?? []
    return [{ title: '', rows: all.map((e) => ({ id: e.id, name: e.name })) }]
  }
  if (!v) return []
  const out: { title: string; rows: Row[] }[] = []
  for (const g of v.sceneGroups())
    out.push({ title: g.title, rows: g.scenes.map((n) => ({ id: n.id, name: n.title })) })
  const notes = v.documents().filter((d) => d.kind === 'note')
  if (notes.length)
    out.push({
      title: t('whiteboard.picker.notes'),
      rows: notes.map((n) => ({ id: n.id, name: n.title })),
    })
  return out
})
const shown = computed(() => {
  const q = fold(query.value.trim())
  return groups.value
    .map((g) => ({
      ...g,
      rows: g.rows.filter((r) => !q || fold(r.name).includes(q) || fold(g.title).includes(q)),
    }))
    .filter((g) => g.rows.length)
})
function toggle(id: string) {
  picked.value = picked.value.includes(id)
    ? picked.value.filter((x) => x !== id)
    : [...picked.value, id]
}
function submit() {
  if (!picked.value.length) return
  open.value = false
  emit('add', [...picked.value])
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          t(kind === 'docs' ? 'whiteboard.picker.docs' : 'whiteboard.picker.entries')
        }}</DialogTitle>
        <form @submit.prevent="submit">
          <label class="shiro-field">
            {{ t('whiteboard.picker.search') }}
            <input v-model="query" class="shiro-input" type="search" autofocus />
          </label>
          <div class="rows">
            <fieldset v-for="g in shown" :key="g.title" class="group">
              <legend v-if="g.title" class="shiro-group-label">{{ g.title }}</legend>
              <label v-for="r in g.rows" :key="r.id" class="row">
                <input
                  type="checkbox"
                  :checked="onCanvas.has(r.id) || picked.includes(r.id)"
                  :disabled="onCanvas.has(r.id)"
                  @change="toggle(r.id)"
                />
                <span class="name">{{ r.name || t('write.untitled') }}</span>
                <span v-if="onCanvas.has(r.id)" class="on">{{
                  t('whiteboard.picker.onWhiteboard')
                }}</span>
              </label>
            </fieldset>
            <p v-if="!shown.length" class="shiro-dialog-empty">
              {{ t('whiteboard.picker.none') }}
            </p>
          </div>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary" :disabled="!picked.length">
              {{ t('whiteboard.picker.add', { n: picked.length }, picked.length) }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.rows {
  max-height: calc(50 * var(--vh));
  overflow-y: auto;
}
.group {
  margin: 0 0 var(--space-3);
  padding: 0;
  border: 0;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  font: var(--type-ui-body);
}
.name {
  flex: 1;
  min-width: 0;
}
.on {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
</style>
