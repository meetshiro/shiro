<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

// Text that reads like the page and edits in place: a textarea that grows with its content and
// commits on blur (or Enter for a single line).
const props = defineProps<{
  modelValue: string
  label: string
  multiline?: boolean
  placeholder?: string
  /** Read, not edited: a locked entry's text. */
  readonly?: boolean
}>()
const emit = defineEmits<{ commit: [value: string] }>()

const el = ref<HTMLTextAreaElement>()
const draft = ref(props.modelValue)
watch(
  () => props.modelValue,
  (v) => {
    if (document.activeElement !== el.value) draft.value = v
    void nextTick(fit)
  },
)
function fit() {
  const t = el.value
  if (!t) return
  t.style.height = 'auto'
  t.style.height = `${t.scrollHeight}px`
}
// Its height follows its width too: measured while the page was still laying out (a phone, a pane
// opening) it stayed as tall as a word a line, a grey block under a short name.
let seen = 0
let resized: ResizeObserver | undefined
onMounted(() => {
  fit()
  if (!el.value || typeof ResizeObserver === 'undefined') return
  resized = new ResizeObserver((all) => {
    const w = all[0]?.contentRect.width ?? 0
    if (w === seen) return
    seen = w
    // Next frame: a height set inside the callback would be a resize of its own, a loop.
    requestAnimationFrame(fit)
  })
  resized.observe(el.value)
})
onBeforeUnmount(() => resized?.disconnect())
function commit() {
  if (props.readonly) return
  if (draft.value !== props.modelValue) emit('commit', draft.value)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !props.multiline && !e.shiftKey) {
    e.preventDefault()
    el.value?.blur()
  } else if (e.key === 'Escape') {
    draft.value = props.modelValue
    void nextTick(() => el.value?.blur())
  }
}
</script>

<template>
  <textarea
    ref="el"
    v-model="draft"
    class="auto-text"
    rows="1"
    :class="{ readonly }"
    :aria-label="label"
    :aria-readonly="readonly || undefined"
    :placeholder="readonly ? undefined : placeholder"
    :readonly="readonly"
    :spellcheck="!readonly"
    @input="fit"
    @blur="commit"
    @keydown="onKey"
  />
</template>

<style scoped>
.auto-text {
  display: block;
  width: 100%;
  resize: none;
  overflow: hidden;
  border: 0;
  margin: 0;
  padding: 2px 6px;
  margin-left: -6px;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
}
/* Only with a pointer: a tap would leave the tint on after the finger is gone. */
@media (hover: hover) {
  .auto-text:hover {
    background: var(--hover);
  }
}
.auto-text:focus {
  outline: none;
  background: var(--sheet-sunken);
}
.auto-text.readonly,
.auto-text.readonly:hover,
.auto-text.readonly:focus {
  background: transparent;
  cursor: text;
}
.auto-text::placeholder {
  color: var(--ink-faint);
}
</style>
