<script setup lang="ts">
import type { Spelling } from '@shiro/core'
import { createNoteEditor, footnoteAt, removeFootnote, setFootnoteText } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useHindiTyping } from '../../composables/useHindiTyping'
import { pageRect, pageWindow } from '../../uiZoom'

// A footnote's text, edited beside its number. The text is kept in the scene as a Markdown
// footnote; every change is an edit of the scene, so undo in the text takes it back.
const props = defineProps<{
  editor: Editor
  /** Where the note's number sits in the text. */
  pos: number
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  spelling?: Spelling
  typography?: boolean
  dashes?: boolean
  locked?: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const hindiTyping = useHindiTyping()

const note = footnoteAt(props.editor.state, props.pos)
const n = note?.n ?? 1
const host = ref<HTMLElement>()
const inner = shallowRef<Editor>()

const WIDTH = 360
const place = computed(() => {
  const c = pageRect(props.editor.view.coordsAtPos(props.pos))
  const win = pageWindow()
  const below = c.bottom + 220 < win.height
  return {
    left: `${Math.max(8, Math.min(c.left - 24, win.width - WIDTH - 8))}px`,
    ...(below ? { top: `${c.bottom + 8}px` } : { bottom: `${win.height - c.top + 8}px` }),
  }
})

/** Back to the text at `pos`, focused at once so the next key typed lands there. */
function back(pos: number) {
  const view = props.editor.view
  const at = Math.min(pos, view.state.doc.content.size)
  emit('close')
  view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at))))
  view.focus()
}
/** Back to the text, the caret just after the note. */
function close() {
  const node = props.editor.state.doc.nodeAt(props.pos)
  back(node?.type.name === 'footnote' ? props.pos + node.nodeSize : props.pos)
}
function remove() {
  removeFootnote(props.editor.view, props.pos)
  back(props.pos)
}

function onKey(e: KeyboardEvent) {
  if (e.isComposing) return
  // Shift-Enter starts another paragraph of the note; Enter goes back to the text.
  if (e.key === 'Enter' && e.shiftKey) {
    e.preventDefault()
    e.stopPropagation()
    inner.value?.commands.splitBlock()
    return
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    e.stopPropagation()
    close()
  }
}

onMounted(() => {
  if (!note) {
    emit('close')
    return
  }
  inner.value = createNoteEditor({
    ...(props.lang === 'hi' ? { hindi: hindiTyping.options } : {}),
    element: host.value,
    markdown: note.text,
    lang: props.lang,
    spelling: props.spelling,
    typography: props.typography,
    dashes: props.dashes,
    placeholder: t('footnotes.placeholder'),
    label: t('footnotes.textLabel', { n }),
    onChange: (md) => setFootnoteText(props.editor.view, props.pos, md),
  })
  inner.value.setEditable(!props.locked, false)
  // A frame later: a click on the note's number in the text ends after the popover opens.
  requestAnimationFrame(() => inner.value?.commands.focus('end'))
  window.addEventListener('keydown', onEscape, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onEscape, true)
  inner.value?.destroy()
})
/** Escape closes the note wherever the focus is. */
function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  close()
}
</script>

<template>
  <Teleport to="body">
    <div class="note-backdrop" @mousedown.prevent="close" />
    <div
      class="note-popover"
      role="dialog"
      :aria-label="t('footnotes.title', { n })"
      :style="place"
      data-testid="footnote-popover"
      @keydown="onKey"
    >
      <div class="note-head">
        <span class="note-n">{{ t('footnotes.title', { n }) }}</span>
        <span class="note-hint">{{ t('footnotes.hint') }}</span>
      </div>
      <div ref="host" class="note-host" />
      <div class="note-actions">
        <button v-if="!locked" type="button" class="note-remove" @click="remove">
          {{ t('footnotes.remove') }}
        </button>
        <button type="button" class="shiro-button" @click="close">
          {{ t('footnotes.done') }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.note-backdrop {
  position: fixed;
  inset: 0;
  z-index: 44;
}
.note-popover {
  position: fixed;
  z-index: 45;
  width: 360px;
  max-width: calc(100 * var(--vw) - 16px);
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
}
.note-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 8px;
}
.note-n {
  font: var(--type-ui-body-strong);
}
.note-hint {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.note-host :deep(.note-text) {
  min-height: 48px;
  padding: 8px 10px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: 15px;
  line-height: 1.5;
  letter-spacing: var(--manuscript-tracking, normal);
  word-spacing: var(--manuscript-word-spacing, normal);
  outline: none;
}
.note-host :deep(.note-text:focus) {
  border-color: var(--focus);
}
.note-host :deep(.note-text p) {
  margin: 0;
}
.note-host :deep(.note-text p.is-editor-empty:first-child)::before {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  pointer-events: none;
  color: var(--ink-faint);
  font-style: italic;
}
.note-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.note-remove {
  margin-right: auto;
  border: 0;
  background: transparent;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-decoration: underline;
}
.note-remove:hover {
  color: var(--danger);
}
.note-remove:focus-visible,
.note-actions .shiro-button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
