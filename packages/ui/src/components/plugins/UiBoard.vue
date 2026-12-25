<script setup lang="ts">
import type { BoardItem, UiNode } from '@shiro/sdk'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '../../stores/workspace'
import UiNodeView from './UiNodeView.vue'

// The `board` component (plugins spec section 7.1, proposed): columns of cards and dividers, as a
// Board mode. A card that names a scene opens it in Write. A draggable divider moves onto a card by
// drag and drop, or with Alt and the arrow keys, and the plugin is told which card it landed on.
const props = defineProps<{
  node: Extract<UiNode, { type: 'board' }>
  run: (action: string, value?: unknown) => void
}>()
const { t } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()

/** Every card in reading order, for moving a divider with the keyboard. */
const cards = computed(() =>
  props.node.columns.flatMap((c) =>
    c.items.flatMap((x, i) => (x.kind === 'card' ? [{ id: x.id, column: c.id, index: i }] : [])),
  ),
)
const dragging = ref<string | null>(null)
const over = ref<string | null>(null)

function open(item: Extract<BoardItem, { kind: 'card' }>) {
  if (!item.scene) return
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: item.scene },
  })
}
function drop(onto: string) {
  const item = dragging.value
  dragging.value = null
  over.value = null
  if (item && props.node.drop) props.run(props.node.drop, { item, onto })
}
/** Alt and an arrow key: the divider moves onto the card after (or before) where it is. */
function onKey(e: KeyboardEvent, column: string, index: number, id: string) {
  if (!e.altKey || !props.node.drop) return
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  const at = cards.value.findIndex(
    (c) =>
      props.node.columns.findIndex((x) => x.id === c.column) >
        props.node.columns.findIndex((x) => x.id === column) ||
      (c.column === column && c.index > index),
  )
  const next =
    e.key === 'ArrowDown'
      ? cards.value[at < 0 ? cards.value.length : at + 1]
      : cards.value[(at < 0 ? cards.value.length : at) - 1]
  if (next) props.run(props.node.drop, { item: id, onto: next.id })
}
</script>

<template>
  <div class="ui-board" data-testid="plugin-board">
    <div v-if="node.header?.length" class="head">
      <UiNodeView v-for="(h, i) in node.header" :key="i" :node="h" :run="run" />
    </div>
    <div class="columns" role="list">
      <section
        v-for="col in node.columns"
        :key="col.id"
        class="column"
        role="listitem"
        :aria-label="col.title"
      >
        <h2 class="colh">
          <span>{{ col.title }}</span>
          <small v-if="col.detail" class="mono-count">{{ col.detail }}</small>
        </h2>
        <ol class="items">
          <li v-for="(item, i) in col.items" :key="`${item.kind}:${item.id}`">
            <button
              v-if="item.kind === 'card'"
              type="button"
              class="card"
              :class="{ over: over === item.id }"
              :data-card="item.id"
              @click="open(item)"
              @dragover.prevent="dragging && (over = item.id)"
              @dragleave="over === item.id && (over = null)"
              @drop.prevent="drop(item.id)"
            >
              <span class="title">{{ item.title || t('write.untitled') }}</span>
              <small v-if="item.detail">{{ item.detail }}</small>
            </button>
            <div
              v-else
              class="divider"
              :class="{ empty: item.empty, draggable: item.draggable }"
              :draggable="item.draggable ? 'true' : undefined"
              :tabindex="item.draggable ? 0 : undefined"
              :data-divider="item.id"
              :aria-label="
                item.draggable
                  ? t('plugins.board.divider', { title: item.title, detail: item.detail ?? '' })
                  : `${item.title}. ${item.detail ?? ''}`
              "
              @dragstart="dragging = item.id"
              @dragend="((dragging = null), (over = null))"
              @keydown="onKey($event, col.id, i, item.id)"
            >
              <span class="name">{{ item.title }}</span>
              <small v-if="item.detail">{{ item.detail }}</small>
              <span v-if="item.actions?.length" class="actions">
                <button
                  v-for="a in item.actions"
                  :key="a.action"
                  type="button"
                  class="act"
                  @click="run(a.action)"
                >
                  {{ a.title }}
                </button>
              </span>
            </div>
          </li>
        </ol>
      </section>
    </div>
  </div>
</template>

<style scoped>
.ui-board {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  height: 100%;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.head :deep(.text) {
  flex: 1;
  margin: 0;
}
.columns {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(220px, 1fr);
  gap: var(--desk-gap);
  overflow: auto;
  min-height: 0;
  padding-bottom: var(--space-3);
}
.column {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.colh {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
  margin: 0;
  padding: 0 4px;
  font: var(--type-ui-heading);
}
.colh small {
  color: var(--ink-faint);
  white-space: nowrap;
}
.items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow:
    var(--shadow-card),
    0 0 0 1px var(--line);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.card.over {
  box-shadow: 0 0 0 2px var(--vermilion);
}
.card .title {
  font: var(--type-card-title);
  font-size: 15px;
  line-height: 20px;
}
.card small {
  font: var(--type-mono-count);
  color: var(--ink-faint);
}
.divider {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px var(--space-2);
  margin-top: 4px;
  padding: 4px 4px 2px;
  border-top: 2px solid var(--ink);
  font: var(--type-ui-label);
  font-size: 13px;
  color: var(--ink);
}
.divider.draggable {
  cursor: grab;
}
.divider.empty {
  border-top-style: dashed;
  border-top-color: var(--vermilion);
  color: var(--vermilion-text);
}
.divider small {
  font: var(--type-ui-meta);
  font-size: 12px;
  color: var(--ink-muted);
}
.divider:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.actions {
  display: flex;
  gap: 4px;
  margin-left: auto;
}
.act {
  padding: 1px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-caption);
  cursor: pointer;
}
</style>
