<script setup lang="ts">
import { thirdLens, type CaptureDestination, type InboxItem, plainMarkdown } from '@shiro/core'
import {
  Ellipsis,
  File as FileIcon,
  FileText,
  Globe,
  Maximize2,
  Image,
  Link2,
  Mic,
  Newspaper,
  Paperclip,
  Trash2,
} from 'lucide-vue-next'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import {
  DialogContent,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useExactTime, useRelativeTime } from '../../composables/useRelativeTime'
import AiMark from '../base/AiMark.vue'
import RichField from '../base/RichField.vue'
import { useAiStore } from '../../stores/ai'
import { useMakeSkillStore } from '../../stores/makeSkill'
import { clipPage, pageGetter } from '../../clip'
import { failureReason, type DictationError } from '../../dictation'
import { DICTATION_FIX } from '../../dictation/fix'
import { useOpenSettings } from '../../composables/useOpenSettings'
import { memoClock } from '../../dictation/memo'
import { useForYouStore } from '../../stores/forYou'
import ForYouList from './ForYouList.vue'
import InboxMoveMenu from './InboxMoveMenu.vue'
import InboxPreview from './InboxPreview.vue'
import { stopPlaying } from './files'
import { captureDrag, startCaptureDrag, stopCaptureDrag } from '../../drop/captureDrag'
import InboxCatch from './InboxCatch.vue'
import { useInboxStore } from '../../stores/inbox'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { pageRect, pageWindow } from '../../uiZoom'

// The Inbox (core/src/inbox.ts): a field to catch a thought, a picture or a link, then the items
// waiting, newest first, each with Move to. Opened from the rail, Cmd+K or a passage sent from Write.
// On a desktop it is a card that grows out of the rail's Inbox button, like Starred: beside the
// rail, its bottom level with the button, a pointer at it, taller as more waits. A click elsewhere
// closes it and a half-typed thought waits in the field. On a phone it is a sheet from the bottom.
const { t } = useI18n()
const inbox = useInboxStore()
const ui = useUiStore()
const forYou = useForYouStore()
/**
 * Two tabs (notifications pick 1A): For you, what people and agents ask of the writer in the open
 * book, and Captured, what the writer caught. It opens on For you while something there is unread.
 */
const tab = ref<'you' | 'captured'>('captured')
const workspace = useWorkspaceStore()
const ai = useAiStore()
const makeSkill = useMakeSkillStore()
const router = useRouter()
const route = useRoute()
const relative = useRelativeTime()
const exact = useExactTime()

const text = ref('')
/** The field, the attach button and the memo recorder, shared with the desktop's capture window. */
const catcher = ref<InstanceType<typeof InboxCatch>>()
/** The sheet was opened for a photo: the camera button stays large until something is kept. */
const photoAsked = ref(false)
const said = ref('')
/** What `said` asks the writer to set up first, for the button that opens it: a speech model. */
const saidFix = computed(() =>
  said.value === t('inbox.memo.failed.no-model') ? DICTATION_FIX['no-model']! : null,
)
const openSettings = useOpenSettings()
const editing = ref<string | null>(null)
const editText = ref('')
const editField = ref<InstanceType<typeof RichField>>()

const phone = useMediaQuery('(max-width: 699px)')
const place = ref<Record<string, string>>({})
/** The Inbox button the writer can see: the rail's, or the phone's top bar's. */
function anchor(): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>('.inbox-button'))
    if (el.getClientRects().length) return el
  return null
}
function measure() {
  const el = phone.value ? null : anchor()
  if (!el) {
    place.value = {}
    return
  }
  const r = pageRect(el)
  const vh = pageWindow().height
  const bottom = Math.max(12, vh - r.bottom)
  // Beside the rail, on whichever side of the window it is (Settings › Appearance).
  const side: Record<string, string> = ui.railRight
    ? { right: `${Math.round(pageWindow().width - r.left + 12)}px` }
    : { left: `${Math.round(r.right + 12)}px` }
  place.value = {
    ...side,
    bottom: `${Math.round(bottom)}px`,
    maxHeight: `${Math.round(vh - bottom - 12)}px`,
    '--rail-pop-arrow': `${Math.round(vh - bottom - (r.top + r.height / 2))}px`,
  }
}
useEventListener(window, 'resize', () => inbox.open && measure())
const anchored = computed(() => !!(place.value.left || place.value.right))

/** A click outside closes the card, but not one on the button (it toggles), in a menu opened from
 *  the card, or while a memo is recording. */
function onOutside(e: Event) {
  const target = e.target as Element | null
  if (recording.value || target?.closest?.('.inbox-button, .shiro-menu')) e.preventDefault()
}

watch(
  () => inbox.open,
  async (open) => {
    if (!open) return
    measure()
    tab.value = workspace.vault && forYou.count && !inbox.draft ? 'you' : 'captured'
    said.value = inbox.sharedCount ? t('inbox.shared', inbox.sharedCount) : ''
    inbox.sharedCount = 0
    if (inbox.draft) {
      text.value = inbox.draft
      inbox.draft = ''
    }
    // Asked for by a widget or a link: a memo records at once, or the camera waits at hand.
    const asked = inbox.mode
    inbox.mode = null
    photoAsked.value = asked === 'photo'
    if (asked) tab.value = 'captured'
    void inbox.load()
    await nextTick()
    if (asked === 'voice') void catcher.value?.startMemo()
    else if (asked === 'photo') catcher.value?.focusPhoto()
    else if (tab.value === 'captured') catcher.value?.focus()
  },
  { immediate: true },
)

/** Something was caught: the sheet says so, and a memo's words are written out when they can be. */
function onKept(item: InboxItem, how: { memo?: number }) {
  photoAsked.value = false
  if (how.memo === undefined) {
    said.value = t('inbox.kept', { title: item.title })
    return
  }
  said.value = t('inbox.memo.kept', { time: memoClock(how.memo) })
  if (inbox.canTranscribe) void transcribe(item)
}

// -------------------------------------------------------------------- photos and voice memos

/** A phone or a tablet: the camera opens straight from the Inbox. */
const touch = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false
/** A memo is recording: a click outside does not close the card under it. */
const recording = ref(false)
watch(
  () => inbox.open,
  (open) => {
    if (!open) catcher.value?.cancelMemo()
  },
)

const isMemo = (item: InboxItem) => item.kind === 'voice'
const untranscribed = (item: InboxItem) => isMemo(item) && !item.body.trim()
async function transcribe(item: InboxItem) {
  try {
    const words = await inbox.transcribe(item)
    said.value = words ? t('inbox.memo.transcribed') : t('inbox.memo.noWords')
  } catch (e) {
    memoFailed(failureReason(e))
  }
}
function memoFailed(reason: DictationError) {
  said.value = t(`inbox.memo.failed.${reason}`)
}

onBeforeUnmount(stopPlaying)

// -------------------------------------------------------------------- where an item can go

const lens = computed(() => (workspace.current ? thirdLens(workspace.current.type) : 'world'))

/** Into another Inbox: Unsorted, or a book's, to wait there. */
async function moveTo(item: InboxItem, to: string) {
  const ok = await inbox.moveToInbox(item, to).catch(() => false)
  const where =
    to === 'unsorted'
      ? t('inbox.unsorted')
      : (workspace.projects.find((p) => p.id === to)?.title ?? '')
  said.value = ok ? t('inbox.movedTo', { title: item.title, where }) : t('inbox.notMoved')
  last.value = null
}

/** The Inbox page (inbox pick 1B): all of it, outside any book, back here with Esc. */
function openPage() {
  inbox.open = false
  void router.push({ name: 'inbox', query: { from: route.fullPath } })
}

// A link becomes a clip on a click: Shiro reads the page now and keeps its article and a copy.
const getPage = pageGetter()
const clipping = ref<string | null>(null)
async function clip(item: InboxItem) {
  if (!item.url || clipping.value) return
  clipping.value = item.path
  said.value = t('research.clip.reading')
  last.value = null
  try {
    const c = await clipPage(item.url, getPage)
    await inbox.clip(item, { csl: { ...c.csl }, files: c.files, day: c.day })
    said.value = t('inbox.clipped', { title: c.title })
  } catch {
    said.value = t('research.clip.failed')
  } finally {
    clipping.value = null
  }
}

async function file(item: InboxItem, dest: CaptureDestination) {
  try {
    const done = await inbox.file(item, dest)
    if (!done) return
    said.value = t(`inbox.filed.${done.kind}`, { title: done.title })
    last.value = done
  } catch (e) {
    said.value = (e as Error).message
  }
}
const last = ref<{ id: string; kind: string } | null>(null)
function openLast() {
  const d = last.value
  const p = workspace.current
  if (!d || !p) return
  inbox.open = false
  if (d.kind === 'scene' || d.kind === 'note' || d.kind === 'stash')
    void router.push({
      name: 'lens',
      params: { projectId: p.id, lens: 'write' },
      query: { scene: d.id },
    })
  else if (d.kind === 'board')
    void router.push({
      name: 'lens',
      params: { projectId: p.id, lens: lens.value },
      query: { board: d.id },
    })
  else
    void router.push({
      name: 'lens',
      params: { projectId: p.id, lens: lens.value },
      query: { entry: d.id },
    })
}

async function discard(item: InboxItem) {
  await inbox.discard(item)
  said.value = t('inbox.discarded', { title: item.title })
  last.value = null
}

function startEdit(item: InboxItem) {
  editing.value = item.path
  editText.value = item.body
  void nextTick(() => editField.value?.focus())
}
async function endEdit(item: InboxItem) {
  if (editing.value !== item.path) return
  editing.value = null
  if (editText.value.trim() && editText.value.trim() !== item.body.trim())
    await inbox.edit(item, editText.value)
}

const icon = (item: InboxItem) =>
  ({
    text: FileText,
    link: Link2,
    photo: Image,
    voice: Mic,
    pdf: FileIcon,
    file: Paperclip,
    clip: Newspaper,
  })[item.kind]
/** An item that came by email with a subject and a text: both are shown. */
const mailed = (item: InboxItem) =>
  item.source === 'email' && !!item.body.trim() && item.title !== item.body.trim()
/** Where a text starts, as it reads: its Markdown's marks left out, for a one-line row. */
const firstLine = (text: string) => plainMarkdown(text).split('\n')[0] ?? ''
/** Who an email is from: their name, or their address when they gave none. */
const senderName = (from: string) =>
  from
    .replace(/<[^>]*>\s*$/, '')
    .replace(/^"|"$/g, '')
    .trim() || from.replace(/^.*<|>.*$/g, '')
</script>

<template>
  <DialogRoot v-model:open="inbox.open" :modal="false">
    <DialogPortal>
      <DialogContent
        class="sheet"
        :class="{ 'rail-pop': anchored, phone: !anchored, carrying: !!captureDrag }"
        :style="place"
        data-testid="inbox-sheet"
        :aria-describedby="undefined"
        @interact-outside="onOutside"
      >
        <div class="head">
          <DialogTitle class="title">{{ t('inbox.title') }}</DialogTitle>
          <span v-if="inbox.count && tab === 'captured'" class="total" aria-hidden="true"
            >· {{ inbox.count }}</span
          >
          <span class="grow" />
          <button
            v-if="tab === 'you' && forYou.count"
            type="button"
            class="link"
            data-testid="for-you-all-read"
            @click="forYou.markAllRead()"
          >
            {{ t('forYou.markAll') }}
          </button>
        </div>
        <div
          v-if="workspace.vault"
          class="shiro-segmented tabs"
          role="group"
          :aria-label="t('inbox.title')"
        >
          <button
            type="button"
            :aria-pressed="tab === 'you'"
            data-testid="inbox-tab-you"
            @click="tab = 'you'"
          >
            {{ t('forYou.tab') }}<b v-if="forYou.count" class="n">{{ forYou.count }}</b>
          </button>
          <button
            type="button"
            :aria-pressed="tab === 'captured'"
            data-testid="inbox-tab-captured"
            @click="tab = 'captured'"
          >
            {{ t('forYou.captured') }}
          </button>
        </div>
        <ForYouList v-if="tab === 'you'" />
        <template v-else>
          <InboxCatch
            ref="catcher"
            v-model="text"
            :add="inbox.add"
            :camera="touch"
            :photo="photoAsked"
            :labelled="phone"
            @kept="onKept"
            @memo-start="said = ''"
            @memo-failed="memoFailed"
            @recording="recording = $event"
          />

          <p class="said" role="status">
            {{ said }}
            <button v-if="last && said" type="button" class="link" @click="openLast">
              {{ t('inbox.open') }}
            </button>
            <button
              v-if="saidFix"
              type="button"
              class="link"
              data-testid="inbox-settings"
              @click="openSettings(saidFix)"
            >
              {{ t('settings.openPage', { page: t(`settings.sections.${saidFix.section}`) }) }}
            </button>
          </p>

          <div class="list">
            <h2
              v-if="phone && inbox.count && !inbox.unsorted.length"
              class="kicker t-section-title"
              data-testid="inbox-waiting"
            >
              {{ t('inbox.waiting') }}
            </h2>
            <template
              v-for="group in [inbox.unsorted, inbox.items]"
              :key="group === inbox.items ? 'p' : 'u'"
            >
              <h2 v-if="group.length && inbox.unsorted.length" class="kicker t-section-title">
                {{ group === inbox.items ? t('inbox.thisProject') : t('inbox.unsorted') }}
              </h2>
              <article
                v-for="item in group"
                :key="item.path"
                class="item"
                draggable="true"
                data-testid="inbox-item"
                @dragstart="startCaptureDrag($event, item)"
                @dragend="stopCaptureDrag"
              >
                <component
                  :is="icon(item)"
                  class="kind"
                  :size="16"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <div class="body">
                  <RichField
                    v-if="editing === item.path"
                    :ref="
                      (el) =>
                        (editField = (el as InstanceType<typeof RichField> | null) ?? undefined)
                    "
                    v-model="editText"
                    class="field edit"
                    :label="t('inbox.edit')"
                    enter-sends
                    @send="endEdit(item)"
                    @blur="endEdit(item)"
                    @keydown.esc.stop="editing = null"
                  />
                  <button
                    v-else
                    type="button"
                    class="text"
                    :class="{ clip: item.kind === 'clip' || mailed(item) }"
                    :title="t('inbox.edit')"
                    @click="startEdit(item)"
                  >
                    <template v-if="item.kind === 'clip'">
                      <span class="clip-title">{{ item.title }}</span>
                      <span class="clip-url">{{ item.url }}</span>
                    </template>
                    <!-- An email: its subject, then where its text starts. -->
                    <template v-else-if="mailed(item)">
                      <span class="clip-title">{{ item.title }}</span>
                      <span class="clip-url">{{ firstLine(item.body) }}</span>
                    </template>
                    <template v-else>{{ firstLine(item.body) || item.title }}</template>
                  </button>
                  <InboxPreview :item="item" />
                  <div v-if="untranscribed(item)" class="memo">
                    <button
                      v-if="inbox.canTranscribe"
                      type="button"
                      class="shiro-button small"
                      :disabled="inbox.transcribing.includes(item.path)"
                      data-testid="inbox-transcribe"
                      @click="transcribe(item)"
                    >
                      {{
                        inbox.transcribing.includes(item.path)
                          ? t('inbox.memo.transcribing')
                          : t('inbox.memo.transcribe')
                      }}
                    </button>
                    <span v-else class="hint">{{ t('inbox.memo.elsewhere') }}</span>
                  </div>
                  <p class="meta">
                    <span :title="exact(item.at)">{{ relative(item.at) }}</span>
                    · {{ t(`inbox.source.${item.source}`) }}
                    <template v-if="item.from">
                      · <span data-testid="inbox-from">{{ senderName(item.from) }}</span>
                    </template>
                  </p>
                </div>
                <div class="actions">
                  <InboxMoveMenu
                    :item="item"
                    @file="file(item, $event)"
                    @move="moveTo(item, $event)"
                  />
                  <DropdownMenuRoot :modal="false">
                    <DropdownMenuTrigger
                      class="more"
                      :title="t('inbox.more')"
                      :aria-label="t('inbox.more')"
                      data-testid="inbox-more"
                    >
                      <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
                    </DropdownMenuTrigger>
                    <DropdownMenuPortal>
                      <DropdownMenuContent
                        class="shiro-menu inbox-menu"
                        align="end"
                        :side-offset="6"
                      >
                        <DropdownMenuItem
                          v-if="item.kind === 'link' && item.url"
                          class="shiro-menu-item"
                          :disabled="!!clipping"
                          :title="t('inbox.clipHint')"
                          data-testid="inbox-clip"
                          @select="clip(item)"
                        >
                          <span class="menu-icon"
                            ><Globe :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                              t('inbox.clip')
                            }}</span
                          >
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          v-if="!ai.toolsOff && workspace.vault && item.body.trim()"
                          class="shiro-menu-item"
                          data-testid="inbox-make-skill"
                          @select="
                            makeSkill.open({ kind: 'text', text: item.body, title: item.title })
                          "
                        >
                          <span class="menu-icon"
                            ><AiMark :size="16" />{{ t('makeSkill.menu') }}</span
                          >
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          class="shiro-menu-item"
                          data-testid="inbox-discard"
                          @select="discard(item)"
                        >
                          <span class="menu-icon"
                            ><Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                              t('inbox.discard')
                            }}</span
                          >
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenuPortal>
                  </DropdownMenuRoot>
                </div>
              </article>
            </template>
            <div v-if="!inbox.items.length && !inbox.unsorted.length" class="empty">
              <p>{{ t('inbox.lede') }}</p>
              <p>{{ t('inbox.empty') }}</p>
            </div>
          </div>
          <button
            v-if="!phone || inbox.count"
            type="button"
            class="whole"
            data-testid="inbox-open-page"
            @click="openPage"
          >
            <Maximize2 :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('inbox.page.open') }}
          </button>
        </template>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* Phone (Inbox B, picked 2026-12-29): the name in the book's serif, the card to write in first, and
   each item a serif line on a hairline. */
.sheet.phone .title {
  font: 500 30px/1.1 var(--font-serif);
}
.sheet.phone .head {
  margin-bottom: var(--space-4);
}
.sheet.phone .kicker {
  text-transform: none;
  letter-spacing: 0;
  font: var(--type-ui-meta);
  font-weight: 600;
  color: var(--ink-faint);
}
.sheet.phone .item {
  border-bottom: 1px solid var(--line);
}
.sheet.phone .item .text:not(.clip) {
  font: 400 17px/1.4 var(--font-serif);
}
.sheet.phone .empty {
  font: var(--type-ui-meta);
}

/* While one of its items is dragged out, the card fades away from over the outline it covers. */
.sheet.carrying {
  opacity: 0.15;
  pointer-events: none;
  transition: opacity 0.15s ease 0.1s;
}
.whole {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  margin-top: var(--space-3);
  padding: 4px 8px;
  margin-left: -8px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.whole:hover {
  background: var(--hover);
  color: var(--ink);
}
.clip-title {
  display: block;
  font: var(--type-ui-body-strong);
}
.clip-url {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
/* Beside the rail, placed by measure() (left, bottom, max-height and the pointer's height). */
.sheet {
  --card-ground: var(--rail-pop-bg, var(--sheet));
  position: fixed;
  z-index: 41;
  width: min(380px, calc(100 * var(--vw) - 24px));
  display: flex;
  flex-direction: column;
  padding: var(--space-4);
}
/* On a phone, or when no Inbox button shows: a sheet from the bottom of the window, clear of the
   home indicator and, while the writer types, of the keyboard; never taller than what is left. */
.sheet.phone {
  left: calc(8px + env(safe-area-inset-left, 0px));
  right: calc(8px + env(safe-area-inset-right, 0px));
  bottom: calc(8px + max(var(--keyboard-inset, 0px), env(safe-area-inset-bottom, 0px)));
  width: auto;
  max-height: calc(
    var(--viewport-height, calc(100 * var(--dvh))) - 16px - env(safe-area-inset-top, 0px) -
      env(safe-area-inset-bottom, 0px)
  );
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
}
.head {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0 0 var(--space-3);
}
.title {
  margin: 0;
  font: var(--type-ui-body-strong);
}
.grow {
  flex: 1;
}
.head .link {
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.head .link:hover {
  color: var(--ink);
}
.tabs {
  align-self: flex-start;
  margin: 0 0 var(--space-3);
}
.tabs .n {
  margin-left: 6px;
  font-weight: 600;
  color: var(--vermilion-text);
  font-variant-numeric: tabular-nums;
}
.total {
  font: var(--type-ui-body);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.field {
  width: 100%;
  min-height: 60px;
  max-height: calc(40 * var(--vh));
  overflow-y: auto;
  color: var(--ink);
  font: var(--type-ui-body);
}
.field.edit {
  padding: var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
}
.more {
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
.more:hover,
.more[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.more:focus-visible {
  outline: 2px solid var(--focus);
}
.hint {
  flex: 1;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  text-align: right;
}
.said {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.said:empty {
  display: none;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.list {
  flex: 0 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: var(--space-3) calc(-1 * var(--space-2)) 0;
  padding: 0 var(--space-2);
}
.kicker {
  margin: var(--space-2) 0 0;
  color: var(--ink-muted);
}
/* One line each. Move to and the ⋯ menu show on a pointer or the keyboard (always on touch). */
.item {
  position: relative;
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  gap: var(--space-3);
  align-items: start;
  margin: 0 calc(-1 * var(--space-2));
  padding: 6px var(--space-2);
  border-radius: var(--radius-md);
}
.item:hover,
.item:focus-within,
.item:has([data-state='open']) {
  background: var(--hover);
}
.kind {
  margin-top: 2px;
  color: var(--ink-faint);
}
.body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.text {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  cursor: text;
}
.text.clip {
  display: block;
}
.memo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: 4px;
}
.memo .hint {
  flex: 0 1 auto;
  text-align: left;
}
.files {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.chip {
  padding: 2px 8px;
  border-radius: var(--radius-pill, 999px);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.meta {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
/* Over the end of the line, on the row's own ground, so the text keeps the whole width at rest. */
.actions {
  position: absolute;
  top: 2px;
  right: var(--space-1);
  display: flex;
  align-items: center;
  gap: 2px;
  padding-left: var(--space-4);
  background: linear-gradient(
    to right,
    transparent,
    color-mix(in srgb, var(--ink) 8%, var(--card-ground)) var(--space-4)
  );
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  opacity: 0;
  transition: opacity var(--dur-press) var(--ease);
}
.item:hover .actions,
.item:focus-within .actions,
.item:has([data-state='open']) .actions {
  opacity: 1;
}
@media (hover: none) {
  .item {
    grid-template-columns: 16px minmax(0, 1fr) auto;
  }
  .actions {
    position: static;
    padding: 0;
    background: none;
    opacity: 1;
  }
}
.menu-icon {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
.empty {
  display: grid;
  gap: var(--space-2);
  margin: var(--space-2) 0 var(--space-1);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.empty p {
  margin: 0;
}
</style>
