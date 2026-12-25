<script setup lang="ts">
import {
  createFieldEditor,
  fieldDoc,
  fieldHolds,
  fieldMarkdown,
  References,
  type ReferencesOptions,
  type TypographyLang,
} from '@shiro/editor'
import { Extension, type Editor, type Extensions } from '@tiptap/core'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MentionTarget } from './mentionTarget'

// A longer answer in a form, written as in a scene: bold, italics, lists, headings and quotes,
// by their keys (Cmd+B, Cmd+I) or by typing the Markdown (**, -, #), and pasted Word, Docs or
// Markdown keeps its formatting. Its value is Markdown. With `references`, [[links]] read as links
// and open with Cmd-click, as in a scene. Markdown the field would flatten (a table, a footnote,
// an image) is shown as it is in a plain text box instead, so nothing in it is lost. The look (the
// frame round it) is the form's; this is only the text.
const props = defineProps<{
  modelValue: string
  placeholder?: string
  /** Names the text box when no label points at it. */
  label?: string
  /** The id of the label that names the text box. */
  labelledby?: string
  lang?: TypographyLang
  testid?: string
  readonly?: boolean
  /** Draws [[links]] (and mentions, citations) and opens them, as `useReferences` gives them. */
  references?: Partial<ReferencesOptions>
  /**
   * Enter sends (a comment, a thought caught) rather than starting a paragraph: `send` is emitted,
   * and Shift+Enter does what Enter does elsewhere (a new paragraph, the next item of a list).
   */
  enterSends?: boolean
  /** More behaviour over the text (a slash menu); read when the editor is made. */
  extensions?: Extensions
}>()
const emit = defineEmits<{
  'update:modelValue': [markdown: string]
  blur: []
  focus: []
  send: []
  /** The editor is there (and again when it is made anew), for tools over the text. */
  ready: [editor: Editor | null]
}>()
const { locale } = useI18n()

const host = ref<HTMLDivElement>()
const area = ref<HTMLTextAreaElement>()
let editor: Editor | null = null
/** The Markdown last given out, so the value coming back in does not reset the caret. */
let last = props.modelValue
/** Text the field would flatten, shown in a plain text box. */
const plain = ref(!fieldHolds(props.modelValue))
/** Where `@` names are typed, for MentionMenu: the editor, or the plain box when it shows. */
const typed = shallowRef<MentionTarget | null>(null)
const mention = computed(() => (plain.value ? (area.value ?? null) : typed.value))

/** Enter sends, Shift+Enter breaks: ahead of the lists' own Enter, so a list item sends too. */
const EnterSends = Extension.create({
  name: 'fieldEnterSends',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        emit('send')
        return true
      },
      'Shift-Enter': ({ editor }) =>
        editor.commands.first(({ commands }) => [
          () => commands.splitListItem('listItem'),
          () => commands.createParagraphNear(),
          () => commands.liftEmptyBlock(),
          () => commands.splitBlock(),
        ]),
    }
  },
})

/**
 * Esc is the form's: ProseMirror marks every Escape as handled, so a dialog would not close and a
 * window would not give way while the caret is in the field. It is left to them.
 */
const EscapeOut = Extension.create({
  name: 'fieldEscapeOut',
  addProseMirrorPlugins() {
    return [new Plugin({ props: { handleDOMEvents: { keydown: (_, e) => e.key === 'Escape' } } })]
  },
})

/** "@Shiro" at the start of a text or after a space: the tag that asks Shiro in (comments). */
const SHIRO_TAG = /(^|\s)(@shiro)\b/gi
/**
 * The @Shiro tag reads as a chip, and one Backspace right after it (or after the space following
 * it) takes it out whole, so a comment that starts with it becomes a plain note in one key.
 */
const ShiroTag = Extension.create({
  name: 'fieldShiroTag',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(state) {
            const decos: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) return
              for (const m of node.text.matchAll(SHIRO_TAG)) {
                const from = pos + m.index! + m[1]!.length
                decos.push(Decoration.inline(from, from + m[2]!.length, { class: 'tag-shiro' }))
              }
            })
            return DecorationSet.create(state.doc, decos)
          },
          handleKeyDown(view, e) {
            if (e.key !== 'Backspace' || e.altKey || e.metaKey || e.ctrlKey) return false
            const { empty, $from } = view.state.selection
            if (!empty) return false
            const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
            const m = /(^|\s)@shiro\s?$/i.exec(before)
            if (!m) return false
            const n = m[0].length - m[1]!.length
            const tr = view.state.tr.delete($from.pos - n, $from.pos)
            view.dispatch(tr.setSelection(TextSelection.create(tr.doc, $from.pos - n)))
            return true
          },
        },
      }),
    ]
  },
})

/** A touch screen, where a tap on a link opens it (SceneEditor does the same). */
const touch = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches

const langOf = (l: string): TypographyLang =>
  (['en', 'fr', 'de', 'es', 'hi', 'ja'] as const).find((x) => l.startsWith(x)) ?? 'en'

function mount() {
  if (editor || plain.value || !host.value) return
  const refs = props.references
  editor = createFieldEditor({
    element: host.value,
    markdown: props.modelValue,
    lang: props.lang ?? langOf(locale.value),
    placeholder: props.placeholder,
    label: props.labelledby ? undefined : props.label,
    extensions: [
      ...(refs
        ? [
            References.configure({
              mentions: null,
              citations: null,
              link: null,
              describe: () => '',
              onOpen: () => {},
              // On a touch screen there is no Cmd: a tap opens a link, as in Write.
              tapOpens: () => touch,
              ...refs,
            }),
          ]
        : []),
      EscapeOut,
      ShiroTag,
      ...(props.enterSends ? [EnterSends] : []),
      ...(props.extensions ?? []),
    ],
    onChange: (md) => {
      last = md
      emit('update:modelValue', md)
    },
  })
  editor.setEditable(!props.readonly, false)
  editor.on('blur', () => emit('blur'))
  editor.on('focus', () => emit('focus'))
  emit('ready', editor)
  const dom = editor.view.dom
  if (props.labelledby) dom.setAttribute('aria-labelledby', props.labelledby)
  if (props.testid) dom.setAttribute('data-testid', props.testid)
  const ed = editor
  typed.value = {
    el: dom,
    before: () => {
      const { $from } = ed.state.selection
      return $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
    },
    insert: (n, text) => {
      const at = ed.state.selection.from
      ed.view.dispatch(ed.state.tr.insertText(text, Math.max(0, at - n), at))
      ed.commands.focus()
    },
  }
}
function unmount() {
  if (editor) emit('ready', null)
  editor?.destroy()
  editor = null
  typed.value = null
}
onMounted(mount)
onBeforeUnmount(unmount)

watch(
  () => props.modelValue,
  async (md) => {
    if (md === last) return
    last = md
    const flat = !fieldHolds(md)
    if (flat !== plain.value) {
      unmount()
      plain.value = flat
      await nextTick()
      mount()
      return
    }
    editor?.commands.setContent(fieldDoc(md), { emitUpdate: false })
  },
)
watch(
  () => props.readonly,
  (r) => editor?.setEditable(!r, false),
)
watch(
  () => props.placeholder,
  (p) => {
    const ext = editor?.extensionManager.extensions.find((e) => e.name === 'placeholder')
    if (!ext || !editor) return
    ext.options.placeholder = p ?? ''
    editor.view.dispatch(editor.state.tr)
  },
)

function onPlainKey(e: KeyboardEvent) {
  if (!props.enterSends || e.key !== 'Enter' || e.shiftKey || e.isComposing) return
  if (e.altKey || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  emit('send')
}
function onPlainInput(e: Event) {
  const el = e.target as HTMLTextAreaElement
  last = el.value
  emit('update:modelValue', el.value)
  fit()
}
/** The plain box grows with its text, as the field does. */
function fit() {
  const el = area.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
watch(area, () => void nextTick(fit))

/** Puts the caret at the start or the end, or keeps a selection made with `select`. */
function focus(at: 'start' | 'end' = 'end') {
  if (editor) editor.commands.focus(editor.state.selection.empty ? at : null)
  else if (area.value) {
    const el = area.value
    el.focus()
    if (el.selectionStart !== el.selectionEnd) return
    const pos = at === 'start' ? 0 : el.value.length
    el.setSelectionRange(pos, pos)
  }
}
/** Selects the whole text, so typing replaces it (the clipboard's text offered in a capture). */
function select() {
  if (editor) editor.commands.focus('all')
  else area.value?.select()
}
/** Empties the field (a comment sent, a thought caught). */
function clear() {
  last = ''
  if (plain.value) {
    plain.value = false
    void nextTick(mount)
  } else editor?.commands.clearContent(false)
  emit('update:modelValue', '')
}
defineExpose({
  focus,
  select,
  clear,
  /** What MentionMenu listens to and writes into, as its `field`. */
  mention,
  markdown: () => (editor ? fieldMarkdown(editor) : props.modelValue),
  /** Whether the text is shown as plain text, because the field would flatten part of it. */
  isPlain: () => plain.value,
})
</script>

<template>
  <textarea
    v-if="plain"
    ref="area"
    class="rich-field plain"
    :value="modelValue"
    :placeholder="placeholder"
    :aria-label="labelledby ? undefined : label"
    :aria-labelledby="labelledby"
    :readonly="readonly"
    :data-testid="testid"
    rows="3"
    @input="onPlainInput"
    @keydown="onPlainKey"
    @blur="emit('blur')"
    @focus="emit('focus')"
  />
  <div v-else ref="host" class="rich-field" />
</template>

<style scoped>
.rich-field {
  min-width: 0;
  cursor: text;
}
.rich-field :deep(.field-text) {
  min-height: inherit;
  outline: 0;
  color: var(--ink);
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
.rich-field :deep(.field-text > :first-child) {
  margin-top: 0;
}
.rich-field :deep(.field-text > :last-child) {
  margin-bottom: 0;
}
.rich-field :deep(p) {
  margin: 0 0 0.6em;
}
.rich-field :deep(h1),
.rich-field :deep(h2),
.rich-field :deep(h3) {
  margin: 0.9em 0 0.35em;
  font-family: inherit;
  font-weight: 600;
  line-height: 1.3;
}
.rich-field :deep(h1) {
  font-size: 1.3em;
}
.rich-field :deep(h2) {
  font-size: 1.15em;
}
.rich-field :deep(h3) {
  font-size: 1em;
}
.rich-field :deep(ul),
.rich-field :deep(ol) {
  margin: 0 0 0.6em;
  padding-left: 1.4em;
}
.rich-field :deep(ul) {
  list-style: disc;
}
.rich-field :deep(ol) {
  list-style: decimal;
}
.rich-field :deep(li::marker) {
  color: var(--ink-muted);
}
.rich-field :deep(li p) {
  margin: 0;
}
.rich-field :deep(blockquote) {
  margin: 0 0 0.6em;
  padding-left: 0.9em;
  border-left: 2px solid var(--line-strong);
  color: var(--ink-muted);
}
.rich-field :deep(hr) {
  margin: 0.9em 0;
  border: 0;
  border-top: 1px solid var(--line);
}
.rich-field :deep(code) {
  padding: 0 3px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  font-family: var(--font-mono);
  font-size: 0.9em;
}
.rich-field :deep(mark) {
  background: var(--ai-soft);
  color: inherit;
}
.rich-field :deep(a) {
  color: var(--ai);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.rich-field.plain {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  resize: none;
  overflow: hidden;
  background: transparent;
  color: var(--ink);
  font: inherit;
  white-space: pre-wrap;
}
.rich-field.plain::placeholder {
  color: var(--ink-faint);
}
.rich-field :deep(.wikilink) {
  text-decoration: underline solid var(--ink-muted);
  text-underline-offset: 4px;
  text-decoration-thickness: 1px;
}
.rich-field :deep(.wikilink.missing) {
  text-decoration-style: dashed;
  color: var(--ink-muted);
}
.rich-field :deep(.wikilink-syntax) {
  color: var(--ink-faint);
  text-decoration: none;
}
.rich-field :deep(.mention) {
  text-decoration: underline dotted var(--ink-faint);
  text-underline-offset: 4px;
  text-decoration-thickness: 1px;
}
/* @Shiro, asking Shiro in: a chip in the AI colour, as in the comment once sent. */
.rich-field :deep(.tag-shiro) {
  padding: 0 4px;
  border-radius: var(--radius-sm, 4px);
  background: var(--ai-soft);
  color: var(--ai);
  font-weight: 500;
}
.rich-field :deep(p.is-editor-empty:first-child)::before {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  color: var(--ink-faint);
  pointer-events: none;
}
</style>
