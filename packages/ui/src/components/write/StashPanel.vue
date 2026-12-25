<script setup lang="ts">
import { readsAs, type StashItem } from '@shiro/core'
import { STASH_MIME } from '@shiro/editor'
import { GripVertical } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStashStore } from '../../stores/stash'

// The stash: passages cut from the text, kept for later, newest first. Drag one back into the
// text, or put it at the caret; drop words from the text here, or select them and use Stash in
// the toolbar, to cut them here. A passage put back stays until it is removed.
const props = defineProps<{
  canInsert: boolean
  /** Whose passages: those cut from these scenes, or all of them when left out. */
  docs?: string[]
}>()
const emit = defineEmits<{
  insert: [markdown: string]
  /** Words dragged here from the text: cut them from it. */
  cutFromText: []
}>()
const { t, d } = useI18n()
const stash = useStashStore()
const over = ref(false)
const shown = computed(() => {
  const docs = props.docs
  return docs ? stash.list.filter((x) => !!x.from && docs.includes(x.from)) : stash.list
})

function dragStart(e: DragEvent, item: StashItem) {
  if (!e.dataTransfer) return
  e.dataTransfer.setData(STASH_MIME, item.text)
  e.dataTransfer.setData('text/plain', readsAs(item.text))
  e.dataTransfer.effectAllowed = 'copy'
}
const accepts = (e: DragEvent) => {
  const types = [...(e.dataTransfer?.types ?? [])]
  return !types.includes(STASH_MIME) && types.includes('text/plain')
}
function dragOver(e: DragEvent) {
  if (!accepts(e)) return
  e.preventDefault()
  over.value = true
}
async function drop(e: DragEvent) {
  over.value = false
  if (!accepts(e) || !e.dataTransfer) return
  e.preventDefault()
  // From the text itself: the editor still holds the dragged words as its selection.
  if (e.dataTransfer.getData('text/html').includes('data-pm-slice')) return emit('cutFromText')
  const text = e.dataTransfer.getData('text/plain')
  if (text.trim()) await stash.add(text)
}
const preview = (s: string) => {
  const r = readsAs(s)
  return r.length > 240 ? `${r.slice(0, 240)}…` : r
}
const when = (at: string) => d(new Date(at), 'short')
</script>

<template>
  <aside
    class="stash-panel"
    :class="{ over }"
    :aria-label="t('stash.title')"
    data-testid="stash-panel"
    @dragover="dragOver"
    @dragleave="over = false"
    @drop="drop"
  >
    <p class="hint">{{ shown.length ? t('stash.hint') : t('stash.empty') }}</p>
    <ul>
      <li
        v-for="item in shown"
        :key="item.id"
        draggable="true"
        data-testid="stash-item"
        @dragstart="dragStart($event, item)"
      >
        <GripVertical class="grip" :size="14" aria-hidden="true" />
        <div class="body">
          <p class="text">{{ preview(item.text) }}</p>
          <small>
            {{
              item.title
                ? t('stash.fromScene', { title: item.title, date: when(item.at) })
                : when(item.at)
            }}
          </small>
          <div class="actions">
            <button
              type="button"
              class="link"
              :disabled="!props.canInsert"
              data-testid="stash-insert"
              @click="emit('insert', item.text)"
            >
              {{ t('stash.insert') }}
            </button>
            <button
              type="button"
              class="link"
              data-testid="stash-remove"
              @click="stash.remove(item.id)"
            >
              {{ t('stash.remove') }}
            </button>
          </div>
        </div>
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.stash-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 14px 24px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.stash-panel.over {
  outline: 2px dashed var(--focus);
  outline-offset: -6px;
}
.hint {
  margin: 0 0 8px;
  color: var(--ink-muted);
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: flex;
  gap: 4px;
  padding: 8px 4px;
  cursor: grab;
}
li:active {
  cursor: grabbing;
}
.grip {
  flex: none;
  margin-top: 2px;
  color: var(--ink-faint);
}
.body {
  flex: 1;
  min-width: 0;
}
.text {
  margin: 0 0 2px;
  font: var(--type-ui-body);
  overflow-wrap: anywhere;
}
small {
  color: var(--ink-muted);
}
.actions {
  display: flex;
  gap: 12px;
  margin-top: 4px;
}
.link:disabled {
  opacity: 0.5;
  cursor: default;
}
.icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
}
</style>
