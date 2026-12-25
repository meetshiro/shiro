<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { drawDiagram } from '../../diagrams/mermaid'
import { useUiStore } from '../../stores/ui'

// A ```mermaid block in World and Research notes (option D2 B): the drawing at rest; a click opens
// its code under it, the drawing kept live above. Leaving the code keeps it.
const props = defineProps<{ code: string; autofocus?: boolean; readonly?: boolean }>()
const emit = defineEmits<{ commit: [code: string] }>()
const { t } = useI18n()
const ui = useUiStore()

const editing = ref(false)
const draft = ref(props.code)
const svg = ref('')
const error = ref('')
const area = ref<HTMLTextAreaElement>()
const root = ref<HTMLElement>()
let ticket = 0
let timer: ReturnType<typeof setTimeout> | null = null

async function draw(code: string) {
  const mine = ++ticket
  const r = await drawDiagram(code)
  if (mine !== ticket) return
  if (r.svg) {
    svg.value = r.svg
    error.value = ''
  } else {
    error.value = r.error ?? ''
    if (!code.trim()) svg.value = ''
  }
}
watch(
  () => props.code,
  (c) => {
    if (!editing.value) draft.value = c
    void draw(draft.value)
  },
  { immediate: true },
)
watch(draft, (c) => {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void draw(c), 300)
})
// The drawing takes the theme's colours: draw again when it changes.
watch(
  () => ui.theme,
  () => void nextTick(() => draw(draft.value)),
)
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
  ticket++
})

function fit() {
  const el = area.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
async function open() {
  if (props.readonly) return
  editing.value = true
  await nextTick()
  fit()
  area.value?.focus()
}
function close() {
  editing.value = false
  if (draft.value !== props.code) emit('commit', draft.value)
}
function onFocusOut(e: FocusEvent) {
  if (!root.value?.contains(e.relatedTarget as Node | null)) close()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
  } else if (e.key === 'Tab' && !e.shiftKey) {
    // Tab indents the code, as in any editor of it.
    e.preventDefault()
    const el = e.target as HTMLTextAreaElement
    const at = el.selectionStart
    draft.value = `${draft.value.slice(0, at)}  ${draft.value.slice(el.selectionEnd)}`
    void nextTick(() => el.setSelectionRange(at + 2, at + 2))
  }
}
if (props.autofocus) void open()
</script>

<template>
  <div
    ref="root"
    class="diagram-block"
    :class="{ editing, broken: !!error }"
    data-testid="diagram-block"
    @focusout="onFocusOut"
  >
    <!-- eslint-disable vue/no-v-html -- Mermaid's own SVG, sanitized by it (securityLevel strict) -->
    <div
      class="diagram-drawing"
      :role="readonly ? 'img' : 'button'"
      :tabindex="readonly ? undefined : 0"
      :aria-label="readonly ? t('diagrams.code') : t('diagrams.edit')"
      :data-empty="svg ? undefined : 'true'"
      @click="open"
      @keydown.enter.prevent="open"
      @keydown.space.prevent="open"
      v-html="svg || (error ? t('diagrams.broken') : t('diagrams.empty'))"
    />
    <!-- eslint-enable vue/no-v-html -->
    <textarea
      v-if="editing"
      ref="area"
      v-model="draft"
      class="code-block diagram-code"
      spellcheck="false"
      :aria-label="t('diagrams.code')"
      @input="fit"
      @keydown="onKey"
    />
    <p v-if="editing" class="diagram-status" role="status">
      {{ error || t('diagrams.editHint') }}
    </p>
  </div>
</template>

<style scoped>
.diagram-code {
  display: block;
  width: 100%;
  resize: none;
  border: 0;
  padding: 12px 16px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: 12px/1.6 var(--font-mono);
  font-variant-ligatures: none;
  font-feature-settings:
    'calt' 0,
    'liga' 0;
  white-space: pre;
  overflow-x: auto;
}
.diagram-code:focus {
  outline: none;
  box-shadow: inset 0 0 0 1px var(--field-edge, var(--line-strong));
}
</style>
