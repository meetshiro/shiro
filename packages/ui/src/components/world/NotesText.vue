<script setup lang="ts">
import { computed } from 'vue'
import NotesMarkdown from './NotesMarkdown.vue'
import DiagramBlock from './DiagramBlock.vue'

// An entry's notes with their diagrams drawn: the text is edited formatted, as it reads
// (NotesMarkdown), and each ```mermaid block in it shows as a drawing whose code opens on a click.
// The file keeps the text and the blocks as written.
const props = defineProps<{
  modelValue: string
  label: string
  placeholder?: string
  /** A diagram page: its first diagram opens for editing when it is new. */
  openFirst?: boolean
  /** Read, not edited: a locked entry's notes. */
  readonly?: boolean
}>()
const emit = defineEmits<{ commit: [value: string] }>()

type Part = { kind: 'text'; text: string } | { kind: 'diagram'; code: string; fence: string }

const FENCE = /^(```+|~~~+)[ \t]*mermaid[^\n]*\n([\s\S]*?)\n?\1[ \t]*$/gim

/** The notes cut into text and diagrams, in order; the text between is kept as written. */
function split(body: string): Part[] {
  const parts: Part[] = []
  let at = 0
  for (const m of body.matchAll(FENCE)) {
    parts.push({ kind: 'text', text: body.slice(at, m.index) })
    parts.push({ kind: 'diagram', code: m[2] ?? '', fence: m[1]! })
    at = m.index! + m[0].length
  }
  parts.push({ kind: 'text', text: body.slice(at) })
  return parts
}

const parts = computed(() => split(props.modelValue))
const hasDiagram = computed(() => parts.value.some((p) => p.kind === 'diagram'))

function join(list: Part[]): string {
  return list
    .map((p) => (p.kind === 'text' ? p.text : `${p.fence}mermaid\n${p.code}\n${p.fence}`))
    .join('')
}
function commitText(i: number, text: string) {
  const list = [...parts.value]
  const last = list.length - 1
  // A text part is set off from the diagrams around it by one blank line.
  list[i] = { kind: 'text', text: `${i ? '\n\n' : ''}${text.trim()}${i < last ? '\n\n' : '\n'}` }
  emit('commit', join(list).replace(/^\n+/, ''))
}
function commitDiagram(i: number, code: string) {
  const list = [...parts.value]
  list[i] = { ...(list[i] as Extract<Part, { kind: 'diagram' }>), code: code.replace(/\n+$/, '') }
  emit('commit', join(list))
}
</script>

<template>
  <NotesMarkdown
    v-if="!hasDiagram"
    :model-value="modelValue.trimEnd()"
    :label="label"
    :placeholder="placeholder"
    :readonly="readonly"
    class="notes-text"
    @commit="(v) => emit('commit', v)"
  />
  <div v-else class="notes-parts">
    <template v-for="(p, i) in parts" :key="i">
      <DiagramBlock
        v-if="p.kind === 'diagram'"
        :code="p.code"
        :autofocus="openFirst && !p.code.trim() && !readonly"
        :readonly="readonly"
        @commit="(c) => commitDiagram(i, c)"
      />
      <NotesMarkdown
        v-else-if="p.text.trim() || i === parts.length - 1"
        :model-value="p.text.trim()"
        :label="label"
        :placeholder="i === parts.length - 1 && !p.text.trim() ? placeholder : undefined"
        :readonly="readonly"
        class="notes-text"
        @commit="(v) => commitText(i, v)"
      />
    </template>
  </div>
</template>

<style scoped>
.notes-parts {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.notes-parts :deep(.diagram-block) {
  margin: 0;
}
</style>
