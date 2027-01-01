<script setup lang="ts">
import type { CaptureInput, InboxItem } from '@shiro/core'
import { haptic } from '../../native/haptics'
import { Camera, CornerDownLeft, Mic, Paperclip, PenLine, ScanText, Square } from 'lucide-vue-next'
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { failureReason, type DictationError } from '../../dictation'
import { canRecord, memoClock, memoName, recordMemo, type Recording } from '../../dictation/memo'
import { droppedFiles } from '../../drop/scan'
import DropSpot from '../base/DropSpot.vue'
import RichField from '../base/RichField.vue'

// Where a thought is caught: a field, a file to attach, a memo to record. The Inbox's sheet and
// the desktop's capture window (docs/desk) are both built on it; each says where a capture goes
// (`add`) and what to tell the writer once it is kept. The field is a RichField: a thought keeps
// its bold and its lists, as Markdown in its file. Enter keeps it, Shift+Enter starts a new line.
const props = withDefaults(
  defineProps<{
    /** Keeps a capture; null when there is nowhere to keep it (the text then stays in the field). */
    add: (input: Omit<CaptureInput, 'source'>) => Promise<InboxItem | null>
    rows?: number
    /** The camera button, where there is a camera to open (phones and tablets). */
    camera?: boolean
    /**
     * A photo was asked for (a widget, a `shiro://capture?photo=1` link): the camera button is
     * large, named and focused. A webview opens the camera only from the writer's own tap, so
     * this is one tap away rather than a camera that does not come.
     */
    photo?: boolean
    /**
     * The phone's Inbox (picked 2026-12-29, Inbox B): Keep first, then Voice and Photo as named
     * buttons a thumb can find; the file to attach stays a small icon at the end.
     */
    labelled?: boolean
  }>(),
  { rows: 3, camera: false, photo: false, labelled: false },
)
const text = defineModel<string>({ default: '' })
const emit = defineEmits<{
  /** Something was kept; a memo comes with its length in seconds. */
  kept: [item: InboxItem, how: { memo?: number }]
  /** A memo is about to record: what was said before no longer holds. */
  memoStart: []
  /** The microphone could not be used. */
  memoFailed: [reason: DictationError]
  recording: [on: boolean]
}>()
const { t } = useI18n()

/** Kept: felt in the hand on a phone, and said. */
function kept(item: InboxItem, how: { memo?: number }) {
  haptic('light')
  emit('kept', item, how)
}

const field = ref<InstanceType<typeof RichField>>()

async function save() {
  const v = text.value.trim()
  if (!v) return
  const item = await props.add({ text: v })
  if (item) {
    text.value = ''
    kept(item, {})
  }
}

async function addFiles(list: FileList | File[] | null | undefined) {
  const files = [...(list ?? [])]
  if (!files.length) return
  for (const f of files) {
    const item = await props.add({
      text: text.value.trim(),
      files: [{ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }],
    })
    if (!item) continue
    text.value = ''
    kept(item, {})
  }
}
async function onDrop(e: DragEvent) {
  if (!e.dataTransfer) return
  if (e.dataTransfer.files.length) return void addFiles(droppedFiles(e.dataTransfer))
  const s = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
  if (!s.trim()) return
  const item = await props.add({ text: s.trim() })
  if (item) kept(item, {})
}
// Files pasted or dropped are captures of their own, taken before the field can paste them in.
function onPaste(e: ClipboardEvent) {
  const files = e.clipboardData?.files
  if (files?.length) {
    e.preventDefault()
    e.stopPropagation()
    void addFiles(files)
  }
}
const picker = ref<HTMLInputElement>()
const cameraInput = ref<HTMLInputElement>()

// -------------------------------------------------------------------- the iPhone's own

// Pages photographed with the document camera, their text read on the phone (handwriting too):
// the text is the capture, the pages stay beside it. A note written with Apple Pencil (iPad) the
// same way, its picture beside what could be read of it.
const native = useBackend().native
const scanning = ref(false)
async function scan() {
  if (!native || scanning.value) return
  scanning.value = true
  try {
    const r = await native.scan()
    if (!r || (!r.text.trim() && !r.pages.length)) return
    const typed = text.value.trim()
    const item = await props.add({
      text: [typed, r.text.trim()].filter(Boolean).join('\n\n'),
      files: r.pages,
    })
    if (!item) return
    text.value = ''
    kept(item, {})
  } finally {
    scanning.value = false
  }
}
async function handwrite() {
  if (!native || scanning.value) return
  scanning.value = true
  try {
    const r = await native.handwrite()
    if (!r) return
    const typed = text.value.trim()
    const item = await props.add({
      text: [typed, r.text.trim()].filter(Boolean).join('\n\n'),
      files: [r.image],
    })
    if (!item) return
    text.value = ''
    kept(item, {})
  } finally {
    scanning.value = false
  }
}

// -------------------------------------------------------------------- voice memos

const recordable = canRecord()
const recording = ref<Recording | null>(null)
const clock = ref('0:00')
const level = ref(0)
let tick: ReturnType<typeof setInterval> | null = null

async function startMemo() {
  if (recording.value) return
  emit('memoStart')
  try {
    recording.value = await recordMemo(() => void stopMemo())
  } catch (e) {
    emit('memoFailed', failureReason(e))
    return
  }
  emit('recording', true)
  tick = setInterval(() => {
    clock.value = memoClock(recording.value?.elapsed() ?? 0)
    level.value = recording.value?.level() ?? 0
  }, 200)
}
function endTicks() {
  if (tick) clearInterval(tick)
  tick = null
  clock.value = '0:00'
  level.value = 0
}
async function stopMemo() {
  const r = recording.value
  if (!r) return
  recording.value = null
  endTicks()
  emit('recording', false)
  const memo = await r.stop()
  if (memo.seconds < 0.5 || !memo.data.length) return
  const item = await props.add({
    text: text.value.trim(),
    kind: 'voice',
    files: [{ name: memoName(new Date(), memo.ext), data: memo.data }],
  })
  if (!item) return
  text.value = ''
  kept(item, { memo: memo.seconds })
}
function cancelMemo() {
  if (!recording.value) return
  recording.value.cancel()
  recording.value = null
  endTicks()
  emit('recording', false)
}
onBeforeUnmount(cancelMemo)

const photoButton = ref<HTMLButtonElement>()

defineExpose({
  focus: () => field.value?.focus(),
  focusPhoto: () => photoButton.value?.focus(),
  select: () => field.value?.select(),
  save,
  startMemo,
  stopMemo,
  cancelMemo,
  isRecording: () => !!recording.value,
})
</script>

<template>
  <div class="catch" :class="{ labelled }" @dragover.prevent @drop.capture.prevent.stop="onDrop">
    <DropSpot :label="t('dropSpot.inbox')" />
    <button
      v-if="camera && photo && !recording"
      ref="photoButton"
      type="button"
      class="shiro-button primary photo-asked"
      data-testid="inbox-photo-asked"
      @click="cameraInput?.click()"
    >
      <Camera :size="20" :stroke-width="1.8" aria-hidden="true" />
      {{ t('inbox.photo') }}
    </button>
    <RichField
      ref="field"
      v-model="text"
      class="field"
      :style="{ '--rows': rows }"
      :placeholder="t('inbox.placeholder')"
      :label="t('inbox.placeholder')"
      testid="inbox-field"
      enter-sends
      @send="save"
      @paste.capture="onPaste"
    />
    <div class="catch-foot">
      <button
        v-if="!recording"
        type="button"
        class="tool attach"
        :title="t('inbox.addFile')"
        :aria-label="t('inbox.addFile')"
        @click="picker?.click()"
      >
        <Paperclip :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <input
        ref="picker"
        type="file"
        multiple
        hidden
        data-testid="inbox-file"
        @change="addFiles(($event.target as HTMLInputElement).files)"
      />
      <button
        v-if="camera && !recording"
        type="button"
        class="tool"
        :title="t('inbox.photo')"
        :aria-label="t('inbox.photo')"
        data-testid="inbox-photo"
        @click="cameraInput?.click()"
      >
        <Camera :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span v-if="labelled">{{ t('inbox.photoShort') }}</span>
      </button>
      <input
        ref="cameraInput"
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="inbox-camera"
        @change="addFiles(($event.target as HTMLInputElement).files)"
      />
      <button
        v-if="native && !recording"
        type="button"
        class="tool"
        :title="t('inbox.scan')"
        :aria-label="t('inbox.scan')"
        :disabled="scanning"
        data-testid="inbox-scan"
        @click="scan"
      >
        <ScanText :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span v-if="labelled">{{ t('inbox.scanShort') }}</span>
      </button>
      <button
        v-if="native?.device === 'tablet' && !recording"
        type="button"
        class="tool"
        :title="t('inbox.handwrite')"
        :aria-label="t('inbox.handwrite')"
        :disabled="scanning"
        data-testid="inbox-handwrite"
        @click="handwrite"
      >
        <PenLine :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span v-if="labelled">{{ t('inbox.handwriteShort') }}</span>
      </button>
      <button
        v-if="recordable && !recording"
        type="button"
        class="tool"
        :title="t('inbox.memo.record')"
        :aria-label="t('inbox.memo.record')"
        data-testid="inbox-record"
        @click="startMemo"
      >
        <Mic :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span v-if="labelled">{{ t('inbox.memo.voice') }}</span>
      </button>
      <template v-if="recording">
        <span class="recording" role="status" data-testid="inbox-recording">
          <span class="light" :style="{ opacity: 0.35 + level * 0.65 }" aria-hidden="true" />
          {{ t('inbox.memo.recording', { time: clock }) }}
        </span>
        <span class="grow" />
        <button type="button" class="shiro-button quiet small" @click="cancelMemo">
          {{ t('inbox.memo.cancel') }}
        </button>
        <button
          type="button"
          class="shiro-button primary small"
          data-testid="inbox-stop"
          @click="stopMemo"
        >
          <Square :size="12" :stroke-width="2" aria-hidden="true" />
          {{ t('inbox.memo.stop') }}
        </button>
      </template>
      <template v-else>
        <!-- What the place built on this adds beside its tools: where the capture goes. -->
        <slot name="tools" />
        <span class="grow" />
        <kbd v-if="!labelled" class="enter" :title="t('inbox.hint')">
          <CornerDownLeft :size="12" :stroke-width="1.8" aria-hidden="true" />
          <span class="sr-only">{{ t('inbox.hint') }}</span>
        </kbd>
        <button
          type="button"
          class="shiro-button primary small keep"
          :disabled="!text.trim()"
          data-testid="inbox-keep"
          @click="save"
        >
          {{ t('inbox.keep') }}
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.catch {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.field {
  width: 100%;
  min-height: calc(var(--rows) * 1lh);
  max-height: calc(40 * var(--vh));
  overflow-y: auto;
  color: var(--ink);
  font: var(--type-ui-body);
}
.catch-foot {
  display: flex;
  align-items: center;
  gap: 2px;
}
.catch-foot .grow {
  flex: 1;
}
.photo-asked {
  width: 100%;
  min-height: 56px;
  margin-bottom: var(--space-3);
  gap: var(--space-2);
}
.tool {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.tool:hover {
  background: var(--hover);
  color: var(--ink);
}
.tool:focus-visible {
  outline: 2px solid var(--focus);
}
.enter {
  display: grid;
  place-items: center;
  height: 20px;
  margin-right: var(--space-2);
  padding: 0 5px;
  border-radius: var(--radius-sm);
  box-shadow: inset 0 0 0 1px var(--edge);
  color: var(--ink-faint);
  font: inherit;
}
.recording {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-body);
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.recording .light {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--danger);
  transition: opacity 0.15s;
}
/* Phone (Inbox B): a white card on the sheet, the field in the book's italic serif, Keep as the ink
   pill first, then Voice and Photo named. */
.catch.labelled {
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--paper-raised);
}
.catch.labelled .field {
  font: 400 17px/1.5 var(--font-editor, var(--font-serif));
}
.catch.labelled .field :deep(p.is-editor-empty:first-child)::before,
.catch.labelled .field::placeholder {
  font-style: italic;
}
.catch.labelled .catch-foot {
  gap: var(--space-2);
  /* Keep, Voice, Photo and Scan: a narrow phone takes them on two lines. */
  flex-wrap: wrap;
}
.catch.labelled .keep {
  order: -2;
  min-height: 36px;
  padding-inline: 16px;
  border-radius: var(--radius-pill);
}
.catch.labelled .tool:not(.attach) {
  width: auto;
  height: 36px;
  gap: 6px;
  padding: 0 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  display: inline-flex;
  align-items: center;
  color: var(--ink);
  font: var(--type-ui-body);
}
.catch.labelled .tool[data-testid='inbox-record'] {
  order: -1;
}
.catch.labelled .grow {
  order: 1;
}
.catch.labelled .attach {
  order: 2;
  width: 36px;
  height: 36px;
}
</style>
