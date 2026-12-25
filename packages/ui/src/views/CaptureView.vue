<script setup lang="ts">
import { addCapture, type CaptureInput, type InboxItem, type ProjectSummary } from '@shiro/core'
import { Check, ChevronDown } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../backend/types'
import InboxCatch from '../components/inbox/InboxCatch.vue'
import {
  captureDestinations,
  defaultDestination,
  sameDestination,
  type CaptureDestination,
} from '../desk/destination'
import { keepDraft, readDraft } from '../desk/draft'
import { useTrayText } from '../desk/feed'
import type { DeskCapture } from '../desk/types'
import { failureReason, type DictationError } from '../dictation'
import { transcribeMemo } from '../dictation/transcribe'
import { usePlatform } from '../platform'
import { useAiHistoryStore } from '../stores/aiHistory'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { useWriterStore } from '../stores/writer'

// The desk's capture window (docs/desk, section 3): opened by a system shortcut from any app. A
// field, a memo, a file; Enter keeps it in an Inbox and gives the keys back; Esc hides and keeps
// the draft. Nothing typed here is ever lost.
const { t } = useI18n()
const backend = useBackend()
const desk = backend.desk
const router = useRouter()
const platform = usePlatform()
const ui = useUiStore()

const text = ref(readDraft())
watch(text, keepDraft)
const catcher = ref<InstanceType<typeof InboxCatch>>()
const said = ref('')
/** A memo's words are being written out. */
const writing = ref(false)

// -------------------------------------------------------------------- where it goes

const projects = ref<ProjectSummary[]>([])
/** The book open in the app window last in front, as the shell says. */
const open = ref<string | null>(null)
const personal = computed(() => !!backend.cloud?.state.account)
const list = computed(() => captureDestinations(projects.value, open.value, personal.value))
/** The writer's pick for this capture; the rule's choice until they make one. */
const picked = ref<CaptureDestination | null>(null)
const dest = computed(
  () => list.value.find((d) => sameDestination(d, picked.value)) ?? defaultDestination(list.value),
)
const books = computed(() => list.value.filter((d) => d.kind === 'project'))
const nameOf = (d: CaptureDestination) =>
  d.kind === 'personal' ? t('desk.capture.personal') : d.title
const mod = platform.mac ? '⌘' : 'Ctrl'

async function fsOf(d: CaptureDestination) {
  if (d.kind === 'project') return backend.fs(d.id)
  const fs = await backend.cloud?.inbox()
  if (!fs) throw new Error('signed out')
  return fs
}

/** What could not be kept yet for want of a project: it waits here, in the window. */
const waiting = ref<Omit<CaptureInput, 'source'>[]>([])
const waitingFiles = computed(() => waiting.value.reduce((n, w) => n + (w.files?.length ?? 0), 0))

/** Keeps a capture where the window says. Null leaves the text in the field. */
async function add(input: Omit<CaptureInput, 'source'>): Promise<InboxItem | null> {
  const d = dest.value
  if (!d) {
    // A guest with no project: files and memos wait; the text stays in the field, as a draft.
    if (input.files?.length) waiting.value = [...waiting.value, input]
    said.value = t('desk.capture.guest')
    return null
  }
  try {
    return await addCapture(await fsOf(d), { ...input, source: 'shortcut' })
  } catch {
    if (input.files?.length) waiting.value = [...waiting.value, input]
    said.value = t('desk.capture.failed')
    return null
  }
}

/** A project has appeared since: what waited is kept now. */
async function keepWaiting() {
  const d = dest.value
  if (!d || !waiting.value.length) return
  const all = waiting.value
  waiting.value = []
  for (const input of all) {
    const item = await addCapture(await fsOf(d), { ...input, source: 'shortcut' }).catch(() => null)
    if (!item) waiting.value = [...waiting.value, input]
  }
}

// -------------------------------------------------------------------- keeping and hiding

async function hide() {
  await desk?.hideCapture().catch(() => {})
}

let hideTimer: ReturnType<typeof setTimeout> | undefined
function hideSoon(ms: number) {
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => void hide(), ms)
}

async function onKept(item: InboxItem, how: { memo?: number }) {
  const d = dest.value
  said.value = d ? t('desk.capture.kept', { name: nameOf(d) }) : ''
  if (how.memo === undefined || !d) return void hide()
  await writeOut(item, d)
}

/** Writes a memo's words into its item, on this computer; the window may be hidden meanwhile. */
async function writeOut(item: InboxItem, d: CaptureDestination) {
  const native = backend.dictation
  if (!native?.transcribe) return void hide()
  // Dictation running in a book keeps the recogniser: the memo's turn comes when it stops.
  if (await desk?.dictationLive().catch(() => false)) {
    said.value = t('desk.capture.waiting')
    hideSoon(3500)
    while (await desk?.dictationLive().catch(() => false))
      await new Promise((r) => setTimeout(r, 2000))
  } else said.value = t('desk.capture.writing')
  writing.value = true
  try {
    const language = d.kind === 'project' ? projects.value.find((p) => p.id === d.id)?.language : ''
    await transcribeMemo(await fsOf(d), item, native, {
      ...(language ? { language } : {}),
      model: ui.dictation.model,
      heard: (h) => useAiHistoryStore().speech(h),
    })
    if (said.value === t('desk.capture.writing')) void hide()
  } catch (e) {
    // The memo itself is kept; what is missing (a speech model) is said, and stays to be read.
    clearTimeout(hideTimer)
    said.value = t(`inbox.memo.failed.${failureReason(e)}`)
  } finally {
    writing.value = false
  }
}

function onMemoFailed(reason: DictationError) {
  said.value = t(`inbox.memo.failed.${reason}`)
}

/** Esc, or the shortcut pressed again: a memo being recorded is kept, never dropped. */
async function leave(hidden = false) {
  if (catcher.value?.isRecording()) await catcher.value.stopMemo()
  else if (!hidden) await hide()
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    // A menu open over the window closes first.
    if (document.querySelector('.shiro-menu')) return
    e.preventDefault()
    void leave()
    return
  }
  // Cmd/Ctrl+1 to 9: the books, in the order the list shows them.
  const digit = /^Digit([1-9])$/.exec(e.code)
  if (digit && (platform.mac ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey) {
    const d = books.value[Number(digit[1]) - 1]
    if (!d) return
    e.preventDefault()
    pick(d)
  }
}

function pick(d: CaptureDestination) {
  picked.value = d
  said.value = ''
  void keepWaiting()
  void nextTick(() => catcher.value?.focus())
}

async function createProject() {
  if (desk) {
    await desk.open({ kind: 'new-project' })
    await hide()
  } else await router.push({ name: 'home', query: { do: 'new-project' } })
}

// -------------------------------------------------------------------- each time it is shown

const workspace = useWorkspaceStore()
const writer = useWriterStore()
const trayText = useTrayText()
/** With no app window open, this window keeps the tray's numbers (docs/desk, section 6). */
async function refreshTray() {
  if (!desk) return
  await workspace.refresh()
  await writer.load()
  desk.tray(trayText())
}

async function shown() {
  clearTimeout(hideTimer)
  const c: DeskCapture = (await desk?.takeCapture().catch(() => null)) ?? {
    shown: { voice: false, text: null, hold: false },
    project: null,
    clipboard: null,
    appOpen: true,
  }
  projects.value = await backend.list().catch(() => [])
  open.value = c.project
  if (c.shown) {
    // A new capture: the rule picks again, and what was said about the last one goes.
    picked.value = null
    if (!writing.value) said.value = ''
    const given = c.shown.text?.trim()
    // Each in a paragraph of its own: the field's text is Markdown.
    if (given) text.value = text.value.trim() ? `${text.value.trimEnd()}\n\n${given}` : given
    else if (!text.value && c.clipboard) {
      // The clipboard's text, selected: typing replaces it, Enter keeps it.
      text.value = c.clipboard
      await nextTick()
      catcher.value?.select()
    }
  }
  await keepWaiting()
  await nextTick()
  catcher.value?.focus()
  if (c.shown?.voice && !catcher.value?.isRecording()) void catcher.value?.startMemo()
  if (!c.appOpen) void refreshTray()
}

const stops: (() => void)[] = []
let gone = false
let trayTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  window.addEventListener('keydown', onKey)
  void shown()
  if (!desk) return
  const later = (p: Promise<() => void>) =>
    void p.then((stop) => (gone ? stop() : stops.push(stop))).catch(() => {})
  later(desk.onCapture(() => void shown()))
  later(desk.onCaptureHidden(() => void leave(true)))
  later(
    desk.onVoice((what) => {
      const recording = catcher.value?.isRecording()
      if (what === 'release' || recording) void catcher.value?.stopMemo()
      else void catcher.value?.startMemo()
    }),
  )
  later(
    desk.onCaptureUrl((url) => {
      if (!text.value.includes(url))
        text.value = text.value.trim() ? `${text.value.trimEnd()}\n\n${url}` : url
    }),
  )
  trayTimer = setInterval(
    () =>
      void desk
        .takeCapture()
        .then((c) => (c.appOpen ? undefined : refreshTray()))
        .catch(() => {}),
    5 * 60_000,
  )
})
onBeforeUnmount(() => {
  gone = true
  window.removeEventListener('keydown', onKey)
  clearTimeout(hideTimer)
  clearInterval(trayTimer)
  for (const stop of stops) stop()
})
</script>

<template>
  <main class="capture" data-testid="capture">
    <h1 class="sr-only">{{ t('desk.capture.title') }}</h1>
    <InboxCatch
      ref="catcher"
      v-model="text"
      class="catcher"
      :add="add"
      :rows="4"
      @kept="onKept"
      @memo-start="said = ''"
      @memo-failed="onMemoFailed"
    >
      <template #tools>
        <DropdownMenuRoot v-if="dest" :modal="false">
          <DropdownMenuTrigger
            class="to"
            :aria-label="`${t('desk.capture.to', { name: nameOf(dest) })}. ${t('desk.capture.change')}`"
            :title="t('desk.capture.change')"
            data-testid="capture-to"
          >
            <span class="to-name">{{ t('desk.capture.to', { name: nameOf(dest) }) }}</span>
            <ChevronDown :size="12" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              class="shiro-menu to-menu"
              side="top"
              align="start"
              :side-offset="6"
              :collision-padding="8"
            >
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('desk.capture.choose')
              }}</DropdownMenuLabel>
              <DropdownMenuItem
                v-for="(d, i) in list"
                :key="d.kind === 'personal' ? 'personal' : d.id"
                class="shiro-menu-item to-item"
                data-testid="capture-destination"
                @select="pick(d)"
              >
                <Check
                  class="tick"
                  :class="{ on: sameDestination(d, dest) }"
                  :size="14"
                  :stroke-width="2"
                  aria-hidden="true"
                />
                <span class="to-title">{{ nameOf(d) }}</span>
                <kbd v-if="d.kind === 'project'" class="to-key">{{ mod }} {{ i + 1 }}</kbd>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </template>
    </InboxCatch>

    <div v-if="!dest" class="guest" data-testid="capture-guest">
      <p>{{ t('desk.capture.guest') }}</p>
      <button type="button" class="shiro-button small" @click="createProject">
        {{ t('desk.capture.create') }}
      </button>
    </div>
    <p class="said" role="status" data-testid="capture-said">
      <span v-if="said">{{ said }}</span>
      <span v-else-if="waitingFiles">{{
        t('desk.capture.files', { n: waitingFiles }, waitingFiles)
      }}</span>
      <span v-else class="hint">{{ t('desk.capture.hint') }}</span>
    </p>
  </main>
</template>

<style scoped>
/* The whole of a small window with no frame: the sheet's ground, edge to edge. */
.capture {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  height: calc(100 * var(--vh));
  padding: var(--space-3);
  background: var(--sheet);
  color: var(--ink);
  overflow: hidden;
  /* An edge of its own: the window has no frame to give it one. */
  box-shadow: inset 0 0 0 1px var(--edge);
}
.catcher {
  flex: 1;
  min-height: 0;
}
/* The field fills the window, and a click anywhere in it lands in the text. */
.catcher :deep(.field) {
  flex: 1;
  max-height: none;
  display: flex;
  flex-direction: column;
}
.catcher :deep(.field .field-text) {
  flex: 1;
}
.to {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 190px;
  height: 28px;
  margin-left: var(--space-1);
  padding: 0 var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.to:hover,
.to[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.to:focus-visible {
  outline: 2px solid var(--focus);
}
.to-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.guest {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink);
}
.guest p {
  margin: 0;
}
.guest + .said {
  display: none;
}
.said {
  min-height: 16px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.hint {
  color: var(--ink-faint);
}
</style>

<style>
/* The list of destinations is a menu in the page's body: it fits the small window and scrolls. */
.to-menu {
  max-width: 320px;
  max-height: min(190px, var(--reka-dropdown-menu-content-available-height));
  overflow-y: auto;
}
.to-menu .to-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.to-menu .tick {
  flex: none;
  opacity: 0;
}
.to-menu .tick.on {
  opacity: 1;
}
.to-menu .to-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.to-menu .to-key {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
</style>
