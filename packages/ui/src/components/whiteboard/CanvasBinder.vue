<script setup lang="ts">
import { fold } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DOC_DRAG } from '../../composables/useCanvas'
import { useRovingList } from '../../composables/useRovingList'
import { useWorkspaceStore } from '../../stores/workspace'

// The book beside the canvas: chapters with their scenes, notes and World entries. A row drags
// onto the canvas, or Enter adds it in the middle of the screen. What is on the canvas is marked.
defineProps<{ onCanvas: Set<string> }>()
const emit = defineEmits<{ add: [kind: 'doc' | 'entry', id: string] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const query = ref('')
const rowsEl = ref<HTMLElement>()
useRovingList(rowsEl)

interface Row {
  kind: 'doc' | 'entry'
  id: string
  name: string
}
const groups = computed<{ title: string; rows: Row[] }[]>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  if (!v) return []
  const doc = (n: { id: string; title: string }): Row => ({ kind: 'doc', id: n.id, name: n.title })
  const out: { title: string; rows: Row[] }[] = []
  for (const g of v.sceneGroups()) out.push({ title: g.title, rows: g.scenes.map(doc) })
  const notes = v.documents().filter((d) => d.kind === 'note')
  if (notes.length) out.push({ title: t('whiteboard.picker.notes'), rows: notes.map(doc) })
  const entries = workspace.world?.list() ?? []
  if (entries.length)
    out.push({
      title: t('whiteboard.entries'),
      rows: entries.map((e) => ({ kind: 'entry', id: e.id, name: e.name })),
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
function onDragStart(e: DragEvent, r: Row) {
  e.dataTransfer?.setData(DOC_DRAG, JSON.stringify({ kind: r.kind, id: r.id }))
  e.dataTransfer?.setData('text/plain', r.name)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'
}
</script>

<template>
  <aside class="binder nav-dense" :aria-label="t('whiteboard.binder')">
    <h2 class="head t-section-title">{{ t('whiteboard.binderTitle') }}</h2>
    <input
      v-model="query"
      class="shiro-input search"
      type="search"
      :aria-label="t('whiteboard.picker.search')"
      :placeholder="t('whiteboard.picker.search')"
    />
    <p class="help">{{ t('whiteboard.binderHelp') }}</p>
    <div ref="rowsEl" class="rows">
      <section v-for="g in shown" :key="g.title" :aria-label="g.title">
        <h3>{{ g.title }}</h3>
        <ul>
          <li v-for="r in g.rows" :key="r.id">
            <button
              type="button"
              class="nav-row row"
              :class="{ placed: onCanvas.has(r.id) }"
              draggable="true"
              :aria-label="t('whiteboard.addRow', { title: r.name || t('write.untitled') })"
              :data-row="r.id"
              @dragstart="onDragStart($event, r)"
              @click="emit('add', r.kind, r.id)"
            >
              <span class="name">{{ r.name || t('write.untitled') }}</span>
              <span v-if="onCanvas.has(r.id)" class="dot" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.binder {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 220px;
  min-height: 0;
  padding: 12px;
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
.head {
  margin: 0;
}
.help {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.rows {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
h3 {
  margin: 10px 0 4px;
  padding-inline: 10px;
  font: var(--type-ui-label);
  color: var(--ink-faint);
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  gap: 6px;
  width: 100%;
  cursor: grab;
}
.row.placed {
  color: var(--ink-faint);
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ai);
}
@media (max-width: 699px) {
  .binder {
    width: 180px;
  }
}
</style>
