<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import type { Editor } from '@tiptap/core'
import {
  Bold,
  ChevronDown,
  Italic,
  MessageSquarePlus,
  Minus,
  Quote,
  Redo2,
  SeparatorHorizontal,
  Undo2,
} from 'lucide-vue-next'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDock } from '../../composables/useDock'

// The row above a phone's or tablet's keyboard: the slash menu (the / key is a layer away on a
// phone), undo and redo, italics and bold, dialogue and
// dashes, a scene break, a comment, the Write bar, and a key to put the keyboard away. It scrolls
// sideways when the screen is narrow, and only shows while an on-screen keyboard is up.
const props = defineProps<{
  editor: Editor
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** The keyboard's height: the row sits on it. */
  inset: number
  /** Shiro is off here: no Write key. */
  noShiro?: boolean
  /** Comments may be left here. */
  canComment?: boolean
}>()
const emit = defineEmits<{ write: []; comment: []; slash: [] }>()
const { t } = useI18n()
const root = ref<HTMLElement>()
useDock(root)

const run = (f: (e: Editor) => void) => () => f(props.editor)
const insert = (text: string, back = 0) =>
  run((e) => {
    e.chain().focus().insertContent(text).run()
    if (back) e.commands.setTextSelection(e.state.selection.from - back)
  })
/** Dialogue: quotes with the caret between them; in French, a dialogue dash at a line's start. */
function dialogue() {
  const e = props.editor
  const { $from } = e.state.selection
  if (props.lang === 'fr') {
    if ($from.parentOffset === 0) return insert('— ')()
    return insert('«  »', 2)()
  }
  // Spanish opens dialogue with a raya too, and quotes inside a line.
  if (props.lang === 'es' && $from.parentOffset === 0) return insert('—')()
  insert(props.lang === 'de' ? '„“' : props.lang === 'ja' ? '「」' : '“”', 1)()
}
const keep = (ev: MouseEvent) => ev.preventDefault()
</script>

<template>
  <div
    ref="root"
    class="keyboard-bar"
    role="toolbar"
    :aria-label="t('keyboardBar.label')"
    data-testid="keyboard-bar"
    :style="{ bottom: `${inset}px` }"
    @mousedown="keep"
  >
    <button
      type="button"
      class="slash"
      :aria-label="t('keyboardBar.slash')"
      data-testid="keyboard-bar-slash"
      @click="emit('slash')"
    >
      <span aria-hidden="true">/</span>
    </button>
    <button
      type="button"
      :aria-label="t('settings.shortcuts.undo')"
      @click="run((e) => e.chain().focus().undo().run())()"
    >
      <Undo2 :size="20" aria-hidden="true" />
    </button>
    <button
      type="button"
      :aria-label="t('settings.shortcuts.redo')"
      @click="run((e) => e.chain().focus().redo().run())()"
    >
      <Redo2 :size="20" aria-hidden="true" />
    </button>
    <button
      type="button"
      :aria-label="t('format.italic')"
      :aria-pressed="editor.isActive('italic')"
      @click="run((e) => e.chain().focus().toggleItalic().run())()"
    >
      <Italic :size="20" aria-hidden="true" />
    </button>
    <button
      type="button"
      :aria-label="t('format.bold')"
      :aria-pressed="editor.isActive('bold')"
      @click="run((e) => e.chain().focus().toggleBold().run())()"
    >
      <Bold :size="20" aria-hidden="true" />
    </button>
    <button type="button" :aria-label="t('keyboardBar.dialogue')" @click="dialogue">
      <Quote :size="20" aria-hidden="true" />
    </button>
    <button type="button" :aria-label="t('keyboardBar.dash')" @click="insert('—')()">
      <Minus :size="20" aria-hidden="true" />
    </button>
    <button
      type="button"
      :aria-label="t('slash.commands.section-break.title')"
      @click="run((e) => e.chain().focus().setHorizontalRule().run())()"
    >
      <SeparatorHorizontal :size="20" aria-hidden="true" />
    </button>
    <button
      v-if="canComment"
      type="button"
      :aria-label="t('comments.comment')"
      @click="emit('comment')"
    >
      <MessageSquarePlus :size="20" aria-hidden="true" />
    </button>
    <button
      v-if="!noShiro"
      type="button"
      :aria-label="t('keyboardBar.write')"
      @click="emit('write')"
    >
      <AiMark :size="20" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="hide"
      :aria-label="t('keyboardBar.hide')"
      @click="(editor.view.dom as HTMLElement).blur()"
    >
      <ChevronDown :size="20" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.keyboard-bar {
  position: fixed;
  z-index: 50;
  left: 0;
  right: 0;
  display: flex;
  gap: 2px;
  padding: 4px env(safe-area-inset-right, 0) 4px env(safe-area-inset-left, 0);
  overflow-x: auto;
  scrollbar-width: none;
  background: var(--sheet);
}
.keyboard-bar button {
  flex: none;
  display: grid;
  place-items: center;
  min-width: var(--touch-target);
  height: var(--touch-target);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
}
.keyboard-bar button[aria-pressed='true'] {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.keyboard-bar .slash {
  font: 500 19px/1 var(--font-mono);
  color: var(--ink);
}
/* The key that puts the keyboard away stays at the right end while the others scroll under it. */
.keyboard-bar .hide {
  position: sticky;
  right: 0;
  margin-left: auto;
  background: var(--sheet);
  box-shadow: -12px 0 12px -4px var(--sheet);
}
</style>
