<script setup lang="ts">
import { mediaCredits, type Attachment, type ModelHandle, type Profile } from '@shiro/ai'
import { TextSelection } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/core'
import { Paperclip } from 'lucide-vue-next'
import { computed, onMounted, ref, shallowRef, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAttachments } from '../../composables/useAttachments'
import { useSparkDraft, type SparkKeeper } from '../../composables/useSparkDraft'
import { droppedFiles } from '../../drop/scan'
import { fieldOf, land } from '../../composables/useStrayTyping'
import { manuscriptVars } from '../../manuscript'
import { looksLikeDraft } from '../../draftHint'
import { startCredits } from '../../startEstimate'
import { useAiStore } from '../../stores/ai'
import { useMediaStore } from '../../stores/media'
import { useUiStore } from '../../stores/ui'
import AttachChips from '../base/AttachChips.vue'
import { agoText } from '../settings/agentTools'
import RichField from '../base/RichField.vue'

// Spark (docs/start-with-ai, "Spark"): what the book is, in the writer's words, a sentence or
// everything they have, and their files. Nothing is made before Read it. On New project the files wait until the book exists (`later`); in a book, they are saved on
// its Uploads board as they are added.
// What the writer gives is a draft its page keeps (`keeper`, useSparkDraft): back to the doors and
// again, or New project closed and opened, it is all still there.
const props = defineProps<{
  later?: boolean
  fiction?: boolean
  initial?: string
  /** Files already saved, given back: dropped on the chat, or from an earlier Spark. */
  initialFiles?: Attachment[]
  /** While the book is being made from it: the words and files are kept as they are. */
  locked?: boolean
  /** The draft, kept by the page: without one, the box keeps its own while it is open. */
  keeper?: SparkKeeper
}>()
const emit = defineEmits<{
  read: [text: string, files: File[], saved: Attachment[]]
  /** A file that looks like a manuscript, to import as a book instead. */
  import: [file: File]
}>()
const { t, d, n, locale } = useI18n()
const ai = useAiStore()
const ui = useUiStore()

const keeper =
  props.keeper ??
  useSparkDraft({
    key: null,
    initial: () => ({
      text: props.initial ?? '',
      files: (props.initialFiles ?? []).map((att, id) => ({
        id,
        name: att.name,
        kind: att.kind,
        att,
      })),
    }),
  })
const draft = keeper.draft
const text = toRef(draft, 'text')
const dropping = ref(false)
const pick = ref<HTMLInputElement>()
const field = ref<InstanceType<typeof RichField>>()

const profile = ref<Profile | null>(null)
const modelName = ref('')
/** The model Start reads with: what it costs, for the estimate. */
const model = shallowRef<Pick<ModelHandle, 'id' | 'route' | 'profile'> | null>(null)
onMounted(async () => {
  const m = await ai
    .handle('start', undefined, undefined, undefined, { quiet: true })
    .catch(() => null)
  if (!m) return
  profile.value = m.profile
  modelName.value = m.name
  model.value = { id: m.id, route: m.route, profile: m.profile }
})

const files = useAttachments({
  profile: () => profile.value,
  modelName: () => modelName.value,
  later: props.later,
  pending: toRef(draft, 'files'),
  settle: props.later ? undefined : keeper.settler,
})

/** "Your notes from 4 minutes ago", for a draft given back from an earlier visit. */
const keptLine = computed(() => {
  const at = keeper.restored.value
  if (at === null) return ''
  const now = Date.now()
  if (now - at > 7 * 86_400_000)
    return t('start.spark.keptOn', { date: d(new Date(at), 'dayMonth') })
  return t('start.spark.keptAgo', {
    when: agoText(new Date(at).toISOString(), now, {
      locale: locale.value,
      justNow: t('start.spark.justNow'),
      date: (x) => d(x, 'dayMonth'),
    }),
  })
})

/**
 * "About 40 credits", under Start on a metered model (docs/start-with-ai, "Spark"): Reading and the
 * steps read the notes and files, and the three covers are made with an image model on Shiro
 * Cloud. Nothing on a writer's own key or a model on this computer.
 */
const media = useMediaStore()
const estimate = computed(() => {
  const m = model.value
  if (!m || !ready.value) return ''
  const c = media.coverChoice()
  const credits = startCredits({
    model: m,
    text: text.value,
    files: files.pending.value.map((p) => ({
      kind: p.kind,
      size: p.att?.size ?? p.file?.size ?? 0,
    })),
    picture: c?.route === 'shiro' ? mediaCredits(c.model, { model: c.model.id, prompt: '' }) : 0,
  })
  return credits === null ? '' : t('start.spark.estimate', { n: n(credits) })
})

const kind = computed(() => (props.fiction === false ? 'nonFiction' : 'fiction'))
const braindump = computed(() => text.value.trim())
const ready = computed(() => !!braindump.value || files.pending.value.length > 0)

/**
 * A file that reads like chapters of prose (docs/start-with-ai, "Spark"): Reading would cut it to
 * the model's window and use it as an idea, so the import is offered, which makes a book of it.
 * Said while the file is still among those given.
 */
const draftFile = shallowRef<File | null>(null)
const draftShown = computed(() => {
  const f = draftFile.value
  return f && files.pending.value.some((p) => p.name === f.name) ? f : null
})
/** Files given, however they come: added, and looked at for a manuscript. */
function take(list: File[]) {
  void files.addFiles(list)
  for (const f of list)
    void looksLikeDraft(f).then((yes) => {
      if (yes) draftFile.value = f
    })
}
function onPick(e: Event) {
  const el = e.target as HTMLInputElement
  take([...(el.files ?? [])])
  el.value = ''
}

// Files dropped or pasted are taken before the text box sees them, so they come in as files and
// not as their names.
function onDrop(e: DragEvent) {
  dropping.value = false
  const list = droppedFiles(e.dataTransfer)
  if (!list.length) return
  e.preventDefault()
  e.stopPropagation()
  take(list)
}
function onPaste(e: ClipboardEvent) {
  const list = [...(e.clipboardData?.files ?? [])]
  if (props.locked || !list.length || e.clipboardData?.getData('text/plain')) return
  e.preventDefault()
  e.stopPropagation()
  take(list)
}
/** A press on the card's own space, outside the text and its tools, puts the caret in the text. */
function pressCard(e: MouseEvent) {
  if (e.target !== e.currentTarget) return
  e.preventDefault()
  field.value?.focus()
}

/** Start pressed while a file is still being saved: said, and read once the files are in. */
const held = ref(false)
watch(files.saving, (s) => !s && held.value && ((held.value = false), read()))
function read() {
  if (props.locked || !ready.value) return
  if (files.saving.value) return void (held.value = true)
  emit(
    'read',
    braindump.value,
    files.pending.value.flatMap((p) => (p.file ? [p.file] : [])),
    files.pending.value.flatMap((p) => (p.att ? [p.att] : [])),
  )
}
/**
 * Cmd+Enter (Ctrl+Enter off a Mac) reads, as in the other long texts: Enter stays a new paragraph,
 * since this is where the writer pastes their notes. Taken before the text box, which would
 * otherwise break the line.
 */
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.isComposing) return
  e.preventDefault()
  e.stopPropagation()
  read()
}
/** Files are taken only while the words can still change. */
function onDropLocked(e: DragEvent) {
  if (props.locked) {
    dropping.value = false
    e.preventDefault()
    e.stopPropagation()
    return
  }
  onDrop(e)
}
/** Menus, lists and canvases keep the letters typed in them. */
const OWNS_KEYS =
  'input, textarea, select, [contenteditable], [role=menu], [role=menubar], [role=listbox], [role=combobox], [role=application], [role=slider], [role=tree], [data-own-keys]'
/** Controls Space presses. */
const PRESSES =
  'button, a[href], summary, label, [role=button], [role=link], [role=tab], [role=checkbox], [role=switch], [role=radio], [role=option], [tabindex]:not([tabindex="-1"])'
const sparkEl = ref<HTMLElement>()
/** Whether the writer has been in the text yet: until then a stray letter goes after its words. */
let visited = false
function onFocusIn(e: FocusEvent) {
  if (fieldOf(e.target)) visited = true
}
/**
 * A letter typed on the page while nothing that takes text has the focus (the writer clicked the
 * page, a door, the paper) lands in the text, so the first words are never lost. Called from the
 * page's keydown, before the key's default: the text takes the focus now, and the key itself goes
 * in. Only printable keys with no Cmd, Ctrl or Alt; Space on a button still presses it; the title
 * and other fields keep their own keys. True when the letter was taken.
 */
function catchKey(e: KeyboardEvent): boolean {
  if (props.locked || e.defaultPrevented || e.isComposing) return false
  if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return false
  const at = e.target instanceof Element ? e.target : null
  if (fieldOf(at) || at?.closest(OWNS_KEYS)) return false
  const active = document.activeElement
  if (active instanceof HTMLElement && active !== document.body && fieldOf(active)) return false
  if (e.key === ' ' && at?.closest(PRESSES)) return false
  const box = fieldOf(
    sparkEl.value?.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"], textarea') ??
      null,
  )
  if (!box || !box.getClientRects().length) return false
  const editor = (box as HTMLElement & { editor?: Editor }).editor
  if (!visited && editor && !editor.isDestroyed) {
    const { view } = editor
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
  } else if (!visited && box instanceof HTMLTextAreaElement) {
    box.setSelectionRange(box.value.length, box.value.length)
  }
  land(box)
  return true
}
defineExpose({
  read,
  ready,
  catchKey,
  focus: () => field.value?.focus(),
  /** "About 40 credits" on a metered model, for the foot under Start; '' elsewhere. */
  estimate,
  /** Files handed to the box (dropped on the chat's): taken as Add files takes them. */
  add: take,
})
</script>

<template>
  <div
    ref="sparkEl"
    class="spark"
    :class="{ dropping: dropping && !locked, locked }"
    :aria-busy="locked || undefined"
    :style="manuscriptVars(ui.editor)"
    data-testid="start-spark"
    @dragover.prevent="dropping = true"
    @dragleave="dropping = false"
    @drop.capture="onDropLocked"
    @paste.capture="onPaste"
    @keydown.capture="onKey"
    @mousedown="pressCard"
    @focusin="onFocusIn"
  >
    <span id="start-spark-label" class="label" @click="field?.focus()">{{
      t(`start.spark.ask.${kind}`)
    }}</span>
    <RichField
      ref="field"
      v-model="text"
      class="text"
      labelledby="start-spark-label"
      :placeholder="t(`start.spark.placeholder.${kind}`)"
      testid="start-spark-text"
      :readonly="locked"
    />
    <AttachChips
      :files="
        files.pending.value.map((p) => ({
          key: p.id,
          name: p.name,
          kind: p.kind,
          path: p.att?.path,
          saving: !later && !p.att,
        }))
      "
      :route="files.fileRoute"
      :hint="files.fileHint"
      @remove="(k) => !locked && files.removeFile(k as number)"
    />
    <p v-for="h in files.fileHints.value" :key="h.text" class="note" :class="{ warn: h.warn }">
      {{ h.text }}
    </p>
    <p v-if="files.fileNote.value" class="note">{{ files.fileNote.value }}</p>
    <p v-if="draftShown" class="note" role="status" data-testid="start-spark-draft">
      {{ t('start.spark.draft', { name: draftShown.name }) }}
      <button
        type="button"
        class="link"
        data-testid="start-spark-import"
        :disabled="locked"
        @click="emit('import', draftShown)"
      >
        {{ t('start.spark.importIt') }}
      </button>
    </p>
    <p v-if="held" class="note" role="status" data-testid="start-spark-saving">
      {{ t('start.spark.saving') }}
    </p>
    <p v-if="keeper.left.value.length" class="note warn" data-testid="start-spark-left">
      {{ t('start.spark.filesAgain', { names: keeper.left.value.join(', ') }) }}
    </p>
    <div class="row">
      <button
        type="button"
        class="tool"
        data-testid="start-spark-add"
        :disabled="locked"
        @click="pick?.click()"
      >
        <Paperclip :size="15" :stroke-width="1.8" aria-hidden="true" />{{
          t('start.spark.addFiles')
        }}
      </button>
      <input
        ref="pick"
        type="file"
        multiple
        hidden
        accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.docx,.md,.markdown,.txt,.text,.csv,.tsv,.json,.html,.htm,.xml,.yaml,.yml"
        @change="onPick"
      />
      <!-- A draft given back says so, with the way to let it go; once let go, the way back. -->
      <span
        v-if="keeper.cleared.value"
        class="kept"
        role="status"
        data-testid="start-spark-cleared"
      >
        {{ t('start.spark.cleared') }}
        <span aria-hidden="true">·</span>
        <button
          type="button"
          class="link"
          data-testid="start-spark-bring-back"
          :disabled="locked"
          @click="keeper.bringBack()"
        >
          {{ t('start.spark.bringBack') }}
        </button>
      </span>
      <span v-else-if="keptLine" class="kept" data-testid="start-spark-kept">
        {{ keptLine }}
        <span aria-hidden="true">·</span>
        <button
          type="button"
          class="link"
          data-testid="start-spark-start-over"
          :disabled="locked"
          @click="keeper.startOver()"
        >
          {{ t('start.spark.startOver') }}
        </button>
      </span>
    </div>
  </div>
</template>

<style scoped>
/* While the book is made from it, the sheet stays where it is, its words a shade quieter: they are
   being read, and can no longer change. */
.spark.locked .text {
  opacity: 0.6;
  transition: opacity 0.2s;
}
/* The chat's composer as a start's form (ShiroPanel, picked 2026-11-23): one sheet with a hairline,
   Shiro's indigo round it while the writer is in it, the label at its head and its tools at its
   foot. */
.spark {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 14px 12px 10px 16px;
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  box-shadow:
    inset 0 0 0 1px var(--field-edge),
    0 12px 28px -16px var(--scrim);
  transition: box-shadow var(--dur-fast) ease;
}
.spark:hover {
  box-shadow:
    inset 0 0 0 1px var(--field-edge-hover),
    0 12px 28px -16px var(--scrim);
}
.spark:focus-within,
.spark.dropping {
  box-shadow:
    inset 0 0 0 1.5px var(--ai),
    0 12px 28px -16px var(--scrim);
}
.spark.dropping {
  background: var(--ai-soft);
}
.label {
  /* The card's question, and the only one on the page: it reads first. */
  font: var(--type-ui-heading);
  color: var(--ink);
}
.text {
  min-height: 150px;
  max-height: min(calc(52 * var(--vh)), 520px);
  padding-right: 4px;
  overflow-y: auto;
  /* What the writer tells Shiro reads in the book's own text: Write's font and size (Aa card). */
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: var(--manuscript-size, 20px);
  line-height: var(--manuscript-leading, 1.65);
  letter-spacing: var(--manuscript-tracking, normal);
  word-spacing: var(--manuscript-word-spacing, normal);
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-left: -6px;
}
.tool {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
.tool:disabled {
  opacity: 0.5;
  cursor: default;
}
.tool:hover:not(:disabled) {
  background: var(--hover);
  color: var(--ink);
}
.kept {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  margin-left: auto;
  padding-right: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.note .link {
  border: 0;
  padding: 0;
  background: none;
  color: var(--ai);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.kept .link {
  border: 0;
  padding: 0;
  background: none;
  color: var(--ink-muted);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.kept .link:hover {
  color: var(--ink);
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.note.warn {
  color: var(--warning);
}
</style>
