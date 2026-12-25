<script setup lang="ts">
import { fieldHolds } from '@shiro/editor'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useReferences } from '../../composables/useReferences'
import MarkdownText from '../base/MarkdownText.vue'
import RichField from '../base/RichField.vue'

// Notes written in Markdown, as an agent writes them or a writer types them, edited as they read:
// headings, bold, lists and quotes formatted in place (Cmd+B, Cmd+I, or the Markdown typed), and
// each [[link]] drawn as in Write and opened with Cmd-click (a tap on a touch screen). Leaving the
// text saves it; the file keeps Markdown. Notes the field would flatten (a table, a footnote, an
// image) read formatted and open as Markdown in a plain box on a click, so nothing in them is
// lost; a locked entry's notes only read.
const props = defineProps<{
  modelValue: string
  label: string
  placeholder?: string
  readonly?: boolean
}>()
const emit = defineEmits<{ commit: [value: string] }>()
const base = useReferences(() => null)
// Opening a link leaves the notes: what was typed is saved first.
const references = { ...base, onOpen: (id: string) => (commit(), base.onOpen?.(id)) }

const draft = ref(props.modelValue)
const field = ref<InstanceType<typeof RichField>>()
watch(
  () => props.modelValue,
  (v) => {
    if (v !== draft.value) draft.value = v
  },
)
/** Notes the field holds as they are: edited in place. Others read until clicked. */
const holds = computed(() => fieldHolds(props.modelValue))
const opened = ref(false)
const editing = computed(() => !props.readonly && (holds.value || opened.value))

async function open() {
  if (props.readonly || window.getSelection()?.toString()) return
  opened.value = true
  await nextTick()
  field.value?.focus()
}
function commit() {
  if (draft.value.trim() !== props.modelValue.trim()) emit('commit', draft.value)
}
function left() {
  commit()
  opened.value = false
}
onBeforeUnmount(commit)
function onKey(e: KeyboardEvent) {
  // Escape leaves the notes, as it closed the Markdown before.
  if (e.key !== 'Escape') return
  e.preventDefault()
  ;(document.activeElement as HTMLElement | null)?.blur()
}
function onShownKey(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.target !== e.currentTarget) return
  e.preventDefault()
  void open()
}
defineExpose({ focus: (at?: 'start' | 'end') => field.value?.focus(at) })
</script>

<template>
  <RichField
    v-if="editing"
    ref="field"
    v-model="draft"
    class="notes-md"
    :label="label"
    :placeholder="placeholder"
    :references="references"
    testid="notes-source"
    @blur="left"
    @keydown="onKey"
  />
  <MarkdownText
    v-else
    :text="modelValue"
    class="notes-md"
    :class="{ readonly }"
    role="textbox"
    aria-multiline="true"
    :aria-label="label"
    :aria-readonly="readonly || undefined"
    :tabindex="readonly ? undefined : 0"
    data-testid="notes-shown"
    @click="open"
    @keydown="onShownKey"
  />
</template>

<style scoped>
.notes-md.notes-md {
  padding: 2px 6px;
  margin-left: -6px;
  border-radius: var(--radius-sm);
  overflow-wrap: anywhere;
  cursor: text;
}
/* Only with a pointer: on a phone a tap left the notes in a grey block. */
@media (hover: hover) {
  .notes-md.notes-md:not(.readonly):hover {
    background: var(--hover);
  }
}
.notes-md.notes-md:not(.readonly):focus-within {
  background: transparent;
}
/* Empty, the notes read like the rest of the page (the fields, Add a field), not like prose:
   only what the writer writes takes Write's font. */
.notes-md.notes-md :deep(p.is-editor-empty:first-child)::before {
  font: var(--type-ui-body);
  letter-spacing: normal;
  word-spacing: normal;
}
.notes-md.notes-md :deep(.field-text > :first-child) {
  margin-top: 0;
}
.notes-md.notes-md :deep(.field-text > :last-child) {
  margin-bottom: 0;
}
.notes-md.notes-md :deep(p),
.notes-md.notes-md :deep(ul),
.notes-md.notes-md :deep(ol),
.notes-md.notes-md :deep(blockquote),
.notes-md.notes-md :deep(pre),
.notes-md.notes-md :deep(table) {
  margin: 0 0 14px;
}
.notes-md.notes-md :deep(ul),
.notes-md.notes-md :deep(ol) {
  padding-left: 22px;
  list-style: disc;
}
.notes-md.notes-md :deep(ol) {
  list-style: decimal;
}
.notes-md.notes-md :deep(li > p),
.notes-md.notes-md :deep(li > ul),
.notes-md.notes-md :deep(li > ol) {
  margin: 0;
}
.notes-md.notes-md :deep(li + li) {
  margin-top: 4px;
}
.notes-md.notes-md :deep(h1),
.notes-md.notes-md :deep(h2),
.notes-md.notes-md :deep(h3),
.notes-md.notes-md :deep(h4),
.notes-md.notes-md :deep(h5),
.notes-md.notes-md :deep(h6) {
  margin: 1.45em 0 0.45em;
  font-family: inherit;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
}
/* Sized from the text, which follows Write's size (Aa: Write and World). */
.notes-md.notes-md :deep(h1) {
  font-size: 1.45em;
}
.notes-md.notes-md :deep(h2) {
  font-size: 1.22em;
}
.notes-md.notes-md :deep(h3),
.notes-md.notes-md :deep(h4),
.notes-md.notes-md :deep(h5),
.notes-md.notes-md :deep(h6) {
  font-size: 1em;
}
.notes-md.notes-md :deep(strong) {
  font-weight: 600;
}
.notes-md.notes-md :deep(blockquote) {
  padding-left: 14px;
  border-left: 2px solid var(--line-strong);
  color: var(--ink-muted);
}
.notes-md.notes-md :deep(hr) {
  margin: 20px 0;
  border: 0;
  border-top: 1px solid var(--line);
}
.notes-md.notes-md :deep(code) {
  font: var(--type-mono-count);
}
.notes-md.notes-md :deep(pre) {
  white-space: pre-wrap;
}
.notes-md.notes-md :deep(a) {
  color: inherit;
  text-decoration: underline solid var(--ink-muted);
  text-underline-offset: 4px;
  text-decoration-thickness: 1px;
}
.notes-md.notes-md :deep(a:hover) {
  text-decoration-color: var(--ink);
}
/* As a [[link]] reads in Write: one that names nothing is dashed and muted. */
.notes-md.notes-md :deep(.wikilink.missing) {
  text-decoration: underline dashed var(--ink-muted);
  text-underline-offset: 4px;
  text-decoration-thickness: 1px;
  color: var(--ink-muted);
}
.notes-md.notes-md :deep(img) {
  display: none;
}
.notes-md.notes-md :deep(table) {
  border-collapse: collapse;
  font: var(--type-ui-body);
  /* As wide as the page at most: a wider table scrolls in itself, not the page. */
  display: block;
  max-width: 100%;
  overflow-x: auto;
}
.notes-md.notes-md :deep(th),
.notes-md.notes-md :deep(td) {
  padding: 4px 8px;
  border: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
  /* Words stay whole in a cell: a table too wide for a phone scrolls in itself (above). */
  overflow-wrap: break-word;
}
</style>
