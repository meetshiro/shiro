<script setup lang="ts">
import { linkQuery, slashQuery, type SpellChecker } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { GapCursor } from '@tiptap/pm/gapcursor'
import { NodeSelection, Selection } from '@tiptap/pm/state'
import { computed, onMounted, ref, shallowRef, unref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useEditorText } from '../../composables/useEditorText'
import { useLive } from '../../composables/useLive'
import { useReferences } from '../../composables/useReferences'
import { useSceneSession } from '../../composables/useSceneSession'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import MentionMenu from '../base/MentionMenu.vue'
import type { MentionTarget } from '../base/mentionTarget'
import SceneEditor from './SceneEditor.vue'

// The text of a note open in its card: Write's own editor, as a note beside the text has it
// (BesideDoc), at the card's size. A note is a whole Markdown page, so what it holds besides bold,
// lists and headings (footnotes, images, tables, [[links]]) is shown and kept as Write keeps it.
// Saved as a scene is: merged with what changed elsewhere meanwhile, a recovery copy between saves,
// live in a shared book. Made only while the card is open, so the drawer's other cards keep no
// session of their own.
const props = defineProps<{
  id: string
  /** The note's name, for the text's label. */
  title: string
  /** Put the caret at the end of the text once it is there. */
  focus: boolean
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const ui = useUiStore()

const live = useLive()
const scene = ref<InstanceType<typeof SceneEditor>>()
/** The editor itself, to ask whether one of its menus is open, and to tag people with @. */
const editor = shallowRef<Editor | null>(null)
const mention = ref<InstanceType<typeof MentionMenu>>()
/** The text as the @ menu reads and writes it: the caret's paragraph, as a field's text. */
const tagging = computed<MentionTarget | null>(() => {
  const ed = editor.value
  if (!ed) return null
  return {
    el: ed.view.dom,
    before: () => {
      if (ed.isDestroyed) return ''
      const { $from, empty } = ed.state.selection
      if (!empty || !$from.parent.isTextblock) return ''
      return $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
    },
    insert: (n, text) => {
      if (ed.isDestroyed) return
      // As typed: the editor's own change saves it, the caret after the name.
      const at = ed.state.selection.from
      ed.view.dispatch(ed.state.tr.insertText(text, Math.max(0, at - n), at))
      ed.commands.focus()
    },
  }
})
const session = useSceneSession(() => workspace.vault, {
  idleMs: 800,
  onSaved: () => workspace.touch(),
  live: {
    has: (id) => !!live.textFor(id),
    body: (id) => (id === props.id ? (scene.value?.liveBody() ?? null) : null),
    text: (id) => (id === props.id ? (scene.value?.liveText() ?? null) : null),
  },
})
const body = useEditorText()
/** [[Links]], World names and citations, drawn and opened as in Write. */
const references = useReferences(() => props.id)
const lang = computed(() => workspace.vault?.project.language ?? 'en')
const spell = shallowRef<SpellChecker | null>(null)

onMounted(async () => {
  // The checker Write started already: the editor reads it when it is made, so it waits for it.
  spell.value = ui.editor.spellcheck ? await workspace.spellChecker().catch(() => null) : null
  const { body: text } = await session.load(props.id)
  body.value = text
})

function onReady(ed: Editor) {
  editor.value = ed
  ed.view.dom.setAttribute('data-testid', 'note-card-body')
  if (props.focus) caretAtEnd(ed)
}
/**
 * The caret after the last word. A note that ends on a picture or a table would otherwise have that
 * block selected whole, and the first key typed would replace it: the caret goes after it instead,
 * where typing starts a new paragraph.
 */
function caretAtEnd(ed: Editor) {
  scene.value?.focus('end')
  const { state } = ed
  if (!(state.selection instanceof NodeSelection)) return
  const $end = state.doc.resolve(state.doc.content.size)
  const last = state.doc.lastChild
  const next = last && !last.isTextblock ? new GapCursor($end) : Selection.findFrom($end, -1, true)
  if (next) ed.view.dispatch(state.tr.setSelection(next))
}
function onChange(md: string) {
  body.value = md
  session.change(md)
}

/**
 * The note changed elsewhere while its card is open (Shiro, another app, an agent): the editor
 * takes the file's text in place, the caret where it was. Made again, it would lose the focus,
 * and the card would close. Not while text typed here waits, which the next save merges, nor in
 * a live book, where the editor follows the shared text itself.
 */
async function reload() {
  const v = workspace.vault
  if (!v?.node(props.id) || body.value === null) return
  if (session.state.value !== 'saved' || session.pending() !== null) return
  if (scene.value?.liveBody() != null) return
  const doc = await v.readScene(props.id).catch(() => null)
  if (!doc || doc.body === body.value || session.own(doc.body)) return
  if (session.state.value !== 'saved' || session.pending() !== null) return
  show(doc.body)
  session.rebase(doc.body)
}
watch(() => workspace.externalChange, reload)
watch(() => workspace.textChange, reload)

/** Puts this text in the editor, changing only what differs. */
function show(text: string) {
  body.value = text
  scene.value?.setText(text)
}

/** The editor could not hold all of the file: read only, the file untouched. */
const failed = ref<{ expected: number; got: number } | null>(null)
function onLoadFailed(c: { expected: number; got: number }) {
  failed.value = c
  session.block(`Editor holds ${c.got} of ${c.expected} words`)
}

/** A menu in the text is open (commands, links, people): its Escape closes it, not the card. */
function menuOpen(): boolean {
  const ed = editor.value
  if (!ed || ed.isDestroyed) return false
  // The @ menu's `open`, read through its ref, is the value itself.
  return !!slashQuery(ed.state) || !!linkQuery(ed.state) || !!unref(mention.value?.open)
}

defineExpose({
  menuOpen,
  /** The file is still being read: the editor, and the keys it takes, are still to come. */
  loading: () => body.value === null,
  /** Saves what is typed now. */
  flush: () => session.flush(),
  /** The text as it is in the editor, or null before it is there. */
  markdown: () => body.value,
  /** Puts other text in place of the note's, saved as if typed (its first line taken as title). */
  replace: (text: string) => {
    if (body.value === null || text === body.value) return
    show(text)
    session.change(text)
  },
})
</script>

<template>
  <div class="note-text">
    <SceneEditor
      v-if="body !== null"
      ref="scene"
      :markdown="body"
      :scene="id"
      :live="live.on.value ? live.textFor : null"
      :lang="lang"
      :placeholder="t('notes.placeholder')"
      :label="t('notes.bodyLabel', { title })"
      :spell="spell"
      :references="references"
      :typography="ui.editor.typography"
      :dashes="ui.editor.dashes"
      no-shiro
      simple
      @ready="onReady"
      @live="(_s: string | null, md: string) => (body = md)"
      @change="onChange"
      @load-failed="onLoadFailed"
      @add-word="(w: string) => workspace.addToDictionary(w)"
    />
    <MentionMenu ref="mention" model-value="" :field="tagging" />
    <p v-if="failed" class="status" role="alert">{{ t('notes.loadFailed', failed) }}</p>
    <p v-else-if="session.state.value === 'error'" class="status" role="status">
      {{ t('write.save.error') }}
    </p>
  </div>
</template>

<style scoped>
/* The note's text in the card's serif, a size under the drawer's own: Write's page rules (its
   tall empty sheet, its wide heading margins) give way to the card's. */
.note-text {
  min-width: 0;
}
.note-text :deep(.scene-editor.simple .manuscript) {
  min-height: 48px;
  padding-bottom: 0;
  font: var(--type-synopsis);
  font-style: normal;
  letter-spacing: normal;
  word-spacing: normal;
  hyphens: manual;
}
.note-text :deep(.scene-editor .manuscript > :first-child) {
  margin-top: 0;
}
.note-text :deep(.scene-editor .manuscript > :last-child) {
  margin-bottom: 0;
}
.note-text :deep(.scene-editor .manuscript p) {
  margin: 0 0 0.6em;
}
.note-text :deep(.scene-editor .manuscript h1),
.note-text :deep(.scene-editor .manuscript h2),
.note-text :deep(.scene-editor .manuscript h3) {
  margin: 0.9em 0 0.35em;
  font-weight: 600;
  line-height: 1.3;
}
.note-text :deep(.scene-editor .manuscript h1) {
  font-size: 1.3em;
}
.note-text :deep(.scene-editor .manuscript h2) {
  font-size: 1.15em;
}
.note-text :deep(.scene-editor .manuscript h3) {
  font-size: 1em;
}
.note-text :deep(.scene-editor .manuscript ul),
.note-text :deep(.scene-editor .manuscript ol) {
  margin: 0 0 0.6em;
  padding-left: 1.4em;
}
.note-text :deep(.scene-editor .manuscript ul) {
  list-style: disc;
}
.note-text :deep(.scene-editor .manuscript ol) {
  list-style: decimal;
}
.note-text :deep(.scene-editor .manuscript li::marker) {
  color: var(--ink-muted);
}
.note-text :deep(.scene-editor .manuscript li p) {
  margin: 0;
}
.note-text :deep(.scene-editor .manuscript blockquote) {
  margin: 0 0 0.6em;
  padding-left: 0.9em;
}
.note-text :deep(.scene-editor .manuscript blockquote > :last-child),
.note-text :deep(.scene-editor .manuscript li > :last-child) {
  margin-bottom: 0;
}
.status {
  margin: 6px 0 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
</style>
