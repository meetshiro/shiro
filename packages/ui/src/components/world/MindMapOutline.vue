<script setup lang="ts">
import {
  addChild,
  addSibling,
  indent,
  nodeAt,
  outdent,
  pathKey,
  removeNode,
  setIdea,
  type MindNode,
  type MindPath,
} from '@shiro/core'
import { ChevronRight } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { branchColour } from './useMindMap'

// The same mind map as an outline (option M5 B): one row per idea, indented by its depth, with the
// outliner's keys. The first row is the centre.
const props = defineProps<{
  root: MindNode
  folded: Set<string>
  label: string
  /** A locked map: the rows are read and folded, never changed. */
  readonly?: boolean
}>()
const emit = defineEmits<{
  change: [root: MindNode, now?: boolean]
  fold: [path: MindPath]
  busy: [on: boolean]
}>()
const { t } = useI18n()

interface Row {
  path: MindPath
  key: string
  text: string
  depth: number
  branch: number
  children: number
  folded: boolean
}
const rows = computed<Row[]>(() => {
  const out: Row[] = []
  const walk = (n: MindNode, path: MindPath, branch: number) => {
    const key = pathKey(path)
    const folded = props.folded.has(key) && n.children.length > 0
    out.push({
      path,
      key,
      text: n.text,
      depth: path.length,
      branch,
      children: n.children.length,
      folded,
    })
    if (folded) return
    n.children.forEach((c, i) => walk(c, [...path, i], path.length ? branch : i))
  }
  walk(props.root, [], -1)
  return out
})

const list = ref<HTMLElement>()
async function focusRow(path: MindPath, end = true) {
  await nextTick()
  const el = list.value?.querySelector<HTMLInputElement>(`[data-path="${pathKey(path)}"]`)
  if (!el) return
  el.focus()
  const at = end ? el.value.length : 0
  el.setSelectionRange(at, at)
}

function onInput(r: Row, e: Event) {
  if (props.readonly) return
  emit('change', setIdea(props.root, r.path, (e.target as HTMLInputElement).value))
}
function onKey(r: Row, i: number, e: KeyboardEvent) {
  const el = e.target as HTMLInputElement
  if (props.readonly) {
    if (e.key === 'ArrowUp' && i > 0) void focusRow(rows.value[i - 1]!.path)
    else if (e.key === 'ArrowDown' && i < rows.value.length - 1)
      void focusRow(rows.value[i + 1]!.path)
    else if (e.key === ' ' && e.altKey && r.children) emit('fold', r.path)
    else return
    e.preventDefault()
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    // The centre takes its ideas under it; any other idea gets a sibling after it.
    const [next, p] = r.depth === 0 ? addChild(props.root, []) : addSibling(props.root, r.path)
    if (r.depth === 0 && props.folded.has(r.key)) emit('fold', r.path)
    emit('change', next, true)
    void focusRow(p)
  } else if (e.key === 'Tab' && r.depth > 0) {
    e.preventDefault()
    const [next, p] = e.shiftKey ? outdent(props.root, r.path) : indent(props.root, r.path)
    if (p === r.path) return
    emit('change', next, true)
    void focusRow(p)
  } else if (e.key === 'Backspace' && r.depth > 0 && !el.value && !r.children) {
    e.preventDefault()
    const before = rows.value[i - 1]
    emit('change', removeNode(props.root, r.path), true)
    if (before) void focusRow(before.path)
  } else if (e.key === 'ArrowUp' && i > 0) {
    e.preventDefault()
    void focusRow(rows.value[i - 1]!.path)
  } else if (e.key === 'ArrowDown' && i < rows.value.length - 1) {
    e.preventDefault()
    void focusRow(rows.value[i + 1]!.path)
  } else if (e.key === ' ' && e.altKey && r.children) {
    e.preventDefault()
    emit('fold', r.path)
  }
}
async function addFirst() {
  if (props.readonly) return
  const [next, p] = addChild(props.root, [])
  emit('change', next, true)
  await focusRow(p)
}
defineExpose({ addUnder: addFirst })
// The centre is never empty: its text falls back to what it was.
function onBlur(r: Row, e: FocusEvent) {
  emit('busy', false)
  if (props.readonly) return
  if (r.depth === 0 && !(e.target as HTMLInputElement).value.trim())
    emit('change', setIdea(props.root, [], nodeAt(props.root, [])?.text.trim() || props.label))
}
</script>

<template>
  <ul ref="list" class="mm-outline" :aria-label="label" data-testid="mindmap-outline">
    <li
      v-for="(r, i) in rows"
      :key="r.key"
      class="mm-row"
      :class="{ centre: r.depth === 0 }"
      :style="{ '--depth': r.depth, '--branch': branchColour(r.branch) }"
    >
      <button
        v-if="r.children && r.depth > 0"
        type="button"
        class="mm-twist"
        :class="{ open: !r.folded }"
        :aria-label="r.folded ? t('mindmap.unfold') : t('mindmap.fold')"
        :aria-expanded="!r.folded"
        @click="emit('fold', r.path)"
      >
        <ChevronRight :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <span v-else-if="r.depth > 0" class="mm-bullet" aria-hidden="true" />
      <input
        :value="r.text"
        :data-path="r.key"
        class="mm-input"
        :aria-label="r.depth === 0 ? label : t('mindmap.idea')"
        :placeholder="readonly ? undefined : t('mindmap.idea')"
        :readonly="readonly"
        @input="onInput(r, $event)"
        @keydown="onKey(r, i, $event)"
        @focus="!readonly && emit('busy', true)"
        @blur="onBlur(r, $event)"
      />
      <span v-if="r.folded" class="mm-count">{{ r.children }}</span>
    </li>
  </ul>
  <p v-if="!readonly" class="mm-hint">{{ t('mindmap.outlineHint') }}</p>
</template>

<style scoped>
.mm-outline {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mm-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: calc((var(--depth) - 1) * 22px);
  min-height: 30px;
}
.mm-row.centre {
  padding-left: 0;
  margin-bottom: 6px;
}
.mm-bullet {
  flex: none;
  width: 18px;
  display: flex;
  justify-content: center;
}
.mm-bullet::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--branch);
}
.mm-twist {
  flex: none;
  width: 18px;
  height: 18px;
  display: grid;
  place-items: center;
  border: 0;
  padding: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--branch);
  cursor: pointer;
}
.mm-twist:hover {
  background: var(--sheet-sunken);
}
.mm-twist svg {
  transition: transform 0.12s;
}
.mm-twist.open svg {
  transform: rotate(90deg);
}
.mm-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  padding: 4px 6px;
  border-radius: var(--radius-sm);
}
.centre .mm-input {
  font-size: 16px;
  font-weight: 600;
}
.mm-input:hover {
  background: var(--sheet-sunken);
}
.mm-input:focus {
  outline: none;
  background: var(--sheet-sunken);
}
.mm-count {
  flex: none;
  font-size: 12px;
  color: var(--ink-faint);
}
.mm-hint {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--ink-faint);
}
</style>
