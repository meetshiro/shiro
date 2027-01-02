<script setup lang="ts">
import { stillMotion } from '../../motion'
import {
  ATTACH_ACCEPT,
  CHAT_STATUSES,
  chatStatus,
  isSummaryTurn,
  profileOf,
  provisionalTitle,
  type Quote as Quoted,
  type StartRecord,
} from '@shiro/ai'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Eye,
  Pause,
  EyeOff,
  FileText,
  Hash,
  Info,
  ListPlus,
  LoaderCircle,
  Mic,
  NotebookPen,
  Pencil,
  Plus,
  Quote,
  RotateCcw,
  Search,
  Square,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import { TOUCH } from '../../i18n/touch'
import { useRouter } from 'vue-router'
import { usePlatform } from '../../platform'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { mentionRuns } from './mentionTags'
import { skillColour, skillInitials } from './skillDots'
import { useAiStore } from '../../stores/ai'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useShiroStore } from '../../stores/shiro'
import { SHIRO_WIDTH, useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import BrandArt from '../base/BrandArt.vue'
import DropSpot from '../base/DropSpot.vue'
import { chatDrop } from '../../drop/fileDrag'
import { chatItems } from '../../drop/itemDrag'
import { pageRect } from '../../uiZoom'
import ResizeGrip from '../base/ResizeGrip.vue'
import IconButton from '../base/IconButton.vue'
import ModelNote from './ModelNote.vue'
import ConfirmNote from './ConfirmNote.vue'
import { useAccountStore } from '../../stores/account'
import SettingsNote from './SettingsNote.vue'
import { DICTATION_FIX } from '../../dictation/fix'
import ShiroTurn from './ShiroTurn.vue'
import ShiroSeason from './ShiroSeason.vue'
import ShiroWelcome from './ShiroWelcome.vue'
import StartFields from './StartFields.vue'
import { useStartForm } from './useStartForm'
import AiMark from '../base/AiMark.vue'
import AttachChips from '../base/AttachChips.vue'
import { useStarts } from '../../composables/useStarts'
import { chatDate } from './chatDate'
import { useOpeningStore } from '../../stores/opening'
import ShiroSummary from './ShiroSummary.vue'
import ModelModePill from './ModelModePill.vue'
import ComposerMenuList from './ComposerMenuList.vue'
import { useComposer } from './useComposer'
import { useChatVoice } from './useChatVoice'
import VoiceNote from './VoiceNote.vue'
import { useChatVoiceStore } from '../../stores/chatVoice'
import { useNoticesStore } from '../../stores/notices'
import { useNotebookName } from '../../composables/useNotebookName'

// The Shiro panel (board ChatA): the writer's messages as bubbles, Shiro as plain text, every change
// as a card, a divider each time the view changes. The header floats over the conversation, which
// fades under it, and says what Shiro sees. Mode, model and skills live in the message box: `/` for
// commands, `@` for what Shiro reads, `#` for skills, shown as dots in its toolbar. It follows the
// writer through the project: nothing else ever takes its place.
export interface Suggestion {
  label: string
  /** The message it sends: a conversation starter, never an editor action. */
  text: string
  /** Put in the message box to say more with, instead of sent (With AI's taste check). */
  fill?: boolean
}
defineProps<{ suggestions: Suggestion[] }>()
const emit = defineEmits<{ close: [] }>()
const { t, n, d: date } = useI18n()
// A message sent from a start card says which job it began (docs/ai, "Guided starts").
const starts = useStarts()
const startTitle = (id: string) => starts.spec(id)?.title ?? ''
/**
 * A start's message read back as a summary (picked 2026-11-23): the writer's words, then each
 * choice as a chip. Shiro still reads the message as it was sent. "Ask me instead" stays text.
 */
function startSummary(turn: { text: string; start?: StartRecord }) {
  const st = turn.start
  const sp = st ? starts.spec(st.id) : null
  if (!st || !sp || !turn.text.startsWith(sp.ask.trim())) return null
  const words = sp.inputs
    .filter((i) => i.type === 'text')
    .map((i) => String(st.values[i.id] ?? '').trim())
    .filter(Boolean)
  const chips = sp.inputs
    .filter((i) => i.type !== 'text')
    .flatMap((i) => {
      const v = st.values[i.id]
      const list = Array.isArray(v) ? v : v ? [v] : []
      return list.map((x) => i.options?.find((o) => o.value === x)?.label ?? x)
    })
  return { title: sp.title, words, chips }
}
const summaries = computed(() => {
  void shiro.tick
  return new Map(
    shiro.turns.flatMap((x) => (x.type === 'user' ? [[x.id, startSummary(x)] as const] : [])),
  )
})
const notebookName = useNotebookName()
const notices = useNoticesStore()
/** A conversation goes at once, with Undo for a few seconds (it is deleted for good after). */
function removeConversation(id: string) {
  const undo = shiro.removeSoon(id)
  notices.say({
    text: t('confirm.chatDeleted'),
    ms: 8000,
    action: { label: t('confirm.undo'), run: undo },
  })
}
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const router = useRouter()
const shiro = useShiroStore()
const ai = useAiStore()
const account = useAccountStore()
const opening = useOpeningStore()
const ui = useUiStore()

// ---------------------------------------------------------------- width
// The panel's left edge is a grip (ResizeGrip); the width is remembered on this device.
const workspace = useWorkspaceStore()
/** The open conversation's settings; the engine mutates it in place, so follow `tick`. */
const conv = computed(() => {
  void shiro.tick
  return { ...shiro.conv }
})
const draft = ref('')
const input = ref<HTMLTextAreaElement>()
// Another part of the app puts words in the composer for the writer to finish.
watch(
  () => shiro.prefill,
  (text) => {
    if (text === null) return
    draft.value = text
    shiro.setPrefill(null)
    void nextTick(() => {
      const el = input.value
      el?.focus()
      el?.setSelectionRange(text.length, text.length)
    })
  },
  { immediate: true },
)
const mirror = ref<HTMLElement>()
const popup = ref<HTMLElement>()
const scroller = ref<HTMLElement>()
const picker = ref<HTMLInputElement>()
// A start (the outline, a skill with inputs) turns the composer into its form (picked 2026-11-23):
// the box is its text, its other inputs sit under it, and Send sends the start.
const form = useStartForm(draft)
/** With AI's lines said at a stage behind the last one named in the chat: greyed (2A). */
const past = computed(() => {
  const turns = shiro.turns
  let lastStage = -1
  turns.forEach((x, k) => {
    if (x.type === 'divider' && x.stage) lastStage = k
  })
  return new Set(
    turns.slice(0, Math.max(0, lastStage)).flatMap((x) => (x.type === 'assistant' ? [x.id] : [])),
  )
})
const starting = computed(
  () => !!form.spec.value && !ai.disabled && !shiro.turns.length && !shiro.outgoing,
)
// A question Shiro asks with answers to pick: the answers take the composer's place, above the
// box, which stays for an answer in the writer's own words. Confirmations stay in the thread.
const asking = computed(() => {
  void shiro.tick
  if (shiro.busy || starting.value) return null
  const turn = shiro.turns.at(-1)
  if (turn?.type !== 'assistant') return null
  const card = turn.cards.findLastIndex(
    (c) => c.kind === 'ask' && !c.answer && !c.confirm && c.options.length > 0,
  )
  const c = turn.cards[card]
  return c?.kind === 'ask' ? { turn: turn.id, card, options: c.options } : null
})
// Speaking to Shiro: a press on the microphone dictates into the box, holding it records a
// voice message. Sending stops dictation first, so its last words go with the message.
const voice = useChatVoice({ draft, input, send: () => void sendFromBox() })
/** Nothing said, on its way or waiting in the conversation: the season's picture shows behind it. */
const blank = computed(
  () => !shiro.turns.length && !shiro.outgoing && !shiro.queued.length && !voice.pending.value,
)
const speech = useChatVoiceStore()
/** Where the microphone's problem is fixed, when it is something to set up. */
const voiceFix = computed(() => DICTATION_FIX[voice.problem.value ?? ''] ?? null)
const composer = useComposer({ draft, input, picker, popup, beforeSend: () => voice.done() })
const touch = useMediaQuery(TOUCH)
const SIGNS = [
  { sign: '/', name: 'commands' },
  { sign: '@', name: 'context' },
  { sign: '#', name: 'skills' },
] as const
const sendFromBox = () => (starting.value ? sendStart() : composer.send())
/**
 * Sends the start the composer holds, or turns it into a conversation (Ask me instead). Files
 * added with + go with whatever is asked in the chat; the outline reads only text, so they stay
 * in the box for the next message.
 */
async function sendStart(ask = false) {
  if (shiro.busy || (!ask && form.missing.value.length)) return
  await voice.done()
  const chat = ask || form.spec.value?.id !== 'outline'
  const files = chat ? composer.pending.value.flatMap((p) => (p.att ? [p.att] : [])) : []
  if (chat) composer.pending.value = []
  await (ask ? form.askMe(files) : form.send(files))
}
// An emptied box holds no dictated words any more.
watch(draft, (d) => {
  if (!d.trim()) shiro.dictated = false
})
// A long voice message is a thought spoken out loud: under the latest one, the writer can keep
// its words as a note, or have Shiro sort them into the outline, World and notes.
const RAMBLE_WORDS = 60
const ramble = computed(() => {
  void shiro.tick
  const last = shiro.turns.findLast((x) => x.type === 'user')
  if (last?.type !== 'user' || !last.voice) return null
  return last.text.trim().split(/\s+/).length >= RAMBLE_WORDS ? last : null
})
/** Sorting takes Shiro's tools: offered with a model that has them. */
const canSort = computed(() => {
  const r = shiro.chatRef
  return !!r && profileOf(r.provider, r.modelId).harness === 'agent'
})
const keptNotes = ref<string[]>([])
async function keepAsNote(turn: { id: string; text: string }) {
  const id = await shiro.ideaToNote({ title: provisionalTitle(turn.text), text: turn.text })
  if (id) keptNotes.value = [...keptNotes.value, turn.id]
}

/** Escape ends what the microphone is doing, then what Shiro is reading, then a quote, before anything else. */
function onBoxKey(e: KeyboardEvent) {
  // Enter sends the start the form holds, unless a menu of the box takes it.
  if (starting.value && e.key === 'Enter' && !e.shiftKey && !e.isComposing && !openMenu.value) {
    e.preventDefault()
    return void sendFromBox()
  }
  if (e.key === 'Escape' && !openMenu.value) {
    if (voice.state.value !== 'idle') {
      e.preventDefault()
      e.stopPropagation()
      return voice.state.value === 'listening' ? void voice.done() : voice.cancel()
    }
    if (speech.speaking && !shiro.busy) {
      e.preventDefault()
      e.stopPropagation()
      return speech.stop()
    }
    // Then the newest quote above the box goes, one per press, before the panel hears Escape.
    // A reply being written still stops first.
    if (shiro.quotes.length && !(shiro.busy && !shiro.steering)) {
      e.preventDefault()
      e.stopPropagation()
      return shiro.unquote(shiro.quotes.length - 1)
    }
  }
  onKey(e)
}
const {
  activeSkills,
  skillLabel,
  openMenu,
  draftRuns,
  shownPins,
  addContext,
  addSign,
  pending,
  fileNote,
  dropRefused,
  addFiles,
  fileHints,
  fileWarn,
  fileRoute,
  fileHint,
  removeFile,
  onPick,
  onPaste,
  onDragOver,
  onDragLeave,
  onDrop,
  addItems,
  onKey,
  send,
} = composer

if (!Object.keys(ai.found).length) void ai.discover()

// Scenes, chapters and passages dropped on the seal join the message too.
watch(
  chatItems,
  (items) => {
    if (!items.length) return
    chatItems.value = []
    addItems(items)
  },
  { immediate: true },
)
// Files dropped on the closed chat's seal, which opened the panel, join the message.
watch(
  chatDrop,
  (files) => {
    if (!files.length) return
    chatDrop.value = []
    void addFiles(files)
  },
  { immediate: true },
)

// ---------------------------------------------------------------- header

// The conversations, newest first. Finding one by what was said in it is the project's search
// (Cmd+K), which lists them beside the scenes and entries.
// Each shows its date, its description and its status (docs/new-chat, sections 9 and 10): those
// with a status first, in the statuses' order, then the others, the most recent first.
const chatQuery = ref('')
const rows = computed(() => {
  void shiro.tick
  return shiro.chats.map((c, i) => ({
    id: c.id,
    title: c.title,
    description: c.description ?? '',
    // Shiro still answering there, as the open chat or behind it, is In progress too.
    status: shiro.replying.has(c.id) ? ('running' as const) : chatStatus(c),
    replying: shiro.replying.has(c.id) && c.id !== shiro.conv.id,
    // Answered while another conversation was open.
    unread: shiro.unread.has(c.id),
    when: chatDate(c.updatedAt, t, date),
    i,
  }))
})
const rank = (s: ReturnType<typeof chatStatus>) =>
  s ? CHAT_STATUSES.indexOf(s) : CHAT_STATUSES.length
/** Search shows once the list is long enough to need it. */
const SEARCH_FROM = 10
const listed = computed(() => {
  const q = chatQuery.value.trim().toLowerCase()
  return rows.value
    .filter(
      (r) => !q || r.title.toLowerCase().includes(q) || r.description.toLowerCase().includes(q),
    )
    .sort((a, b) => rank(a.status) - rank(b.status) || a.i - b.i)
})
const withStatus = computed(() => listed.value.filter((r) => r.status))
const earlier = computed(() => listed.value.filter((r) => !r.status))
/** A reply is waiting, or being written, in a conversation other than the open one. */
const elsewhere = computed(() =>
  rows.value.some((c) => c.unread)
    ? 'unread'
    : rows.value.some((c) => c.replying)
      ? 'replying'
      : null,
)

// ---------------------------------------------------------------- rename
// Double-click the title, or the pencil in the list, to name the conversation. Enter or leaving
// the field keeps the name, Escape puts the old one back; an empty name goes back to Shiro's.
const renaming = ref(false)
const convMenuOpen = ref(false)
const renameDraft = ref('')
const renameInput = ref<HTMLInputElement>()
watch(convMenuOpen, (open) => {
  if (!open) chatQuery.value = ''
})
async function startRename(id = conv.value.id) {
  convMenuOpen.value = false
  if (id !== conv.value.id) shiro.open(id)
  renameDraft.value = conv.value.title
  renaming.value = true
  await nextTick()
  // The list's menu gives focus back to its trigger as it closes: take it after.
  requestAnimationFrame(() => {
    renameInput.value?.focus()
    renameInput.value?.select()
  })
}
// The title opens the list on its first press: a second press on it soon after (a double-click)
// lands outside the open list, which closes, and the title turns into a field.
const titleEl = ref<{ $el: HTMLElement }>()
let titleDownAt = 0
function onTitleDown(e: PointerEvent) {
  if (e.button === 0) titleDownAt = e.timeStamp
}
function onSecondDown(p: PointerEvent) {
  const r = titleEl.value?.$el.getBoundingClientRect()
  if (!convMenuOpen.value || !r || p.button !== 0 || p.timeStamp - titleDownAt > 450) return
  if (p.clientX < r.left || p.clientX > r.right || p.clientY < r.top || p.clientY > r.bottom) return
  p.preventDefault()
  p.stopPropagation()
  convMenuOpen.value = false
  void startRename()
}
// While the list is open the page under it takes no pointer events: listen on the document.
watch(convMenuOpen, (open) => {
  if (open) document.addEventListener('pointerdown', onSecondDown, true)
  else document.removeEventListener('pointerdown', onSecondDown, true)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onSecondDown, true))

function endRename(keep: boolean) {
  if (!renaming.value) return
  renaming.value = false
  if (keep) void shiro.rename(conv.value.id, renameDraft.value)
}

// ---------------------------------------------------------------- what Shiro sees

/** What is on screen, whether or not the writer shows it to Shiro. */
const viewLabel = computed(() => {
  void workspace.version
  void workspace.worldVersion
  const f = shiro.focus
  const v = workspace.vault
  let label = ''
  if (f.view === 'write') {
    label = v?.node(f.scene)?.title ?? ''
    if (f.selection) label = `“${f.selection.slice(0, 32)}${f.selection.length > 32 ? '…' : ''}”`
  } else if (f.view === 'board') label = (f.chapter && v?.node(f.chapter)?.title) || t('lens.board')
  else if (f.view === 'world')
    label = (f.entry && workspace.world?.get(f.entry)?.name) || notebookName.value
  else if (f.view === 'publish') label = t('lens.publish')
  return label || t('shiro.nothing')
})
/** What Shiro sees: the view, or nothing when it is hidden, and what the writer pinned. */
const sees = computed(() => {
  const label = conv.value.viewOff ? t('shiro.seesNone') : viewLabel.value
  const n = conv.value.pinned.length
  return n ? t('shiro.andMore', { label, n }) : label
})

// ---------------------------------------------------------------- proposals out of sight

/** A sent message, with the scenes and entries it took along drawn as tags. */
function bubbleRuns(turn: { text: string; sees: { label: string }[] }) {
  return mentionRuns(
    turn.text,
    turn.sees.map((s) => s.label),
  )
}
function syncMirror() {
  if (mirror.value && input.value) mirror.value.scrollTop = input.value.scrollTop
}
/** The box grows with the message, from two lines to eight, then scrolls. */
const FIELD_MIN = 42
const FIELD_MAX = 168
function fitField() {
  const el = input.value
  const field = el?.parentElement
  if (!el || !field) return
  field.style.height = `${FIELD_MIN}px`
  field.style.height = `${Math.min(Math.max(el.scrollHeight, FIELD_MIN), FIELD_MAX)}px`
}
// Once the writer types, a late opening no longer replaces what the new chat shows.
watch(draft, (text) => {
  if (text.trim() && !shiro.turns.length) opening.hold()
})
watch(draft, () =>
  nextTick(() => {
    fitField()
    syncMirror()
  }),
)

/** Images on the message box and on sent messages, shown small. */
const imagePaths = computed(() => {
  void shiro.tick
  const sent = shiro.turns.flatMap((t) => (t.type === 'user' && t.files) || [])
  const waiting = pending.value.flatMap((p) => (p.att ? [p.att] : []))
  return [...new Set([...sent, ...waiting].filter((f) => f.kind === 'image').map((f) => f.path))]
})
const thumbs = useMediaUrls(() => workspace.world?.fs, imagePaths)

/** Why the chat model cannot run now, shown above the box for as long as that is true. */
const modelBlock = computed(() => {
  if (shiro.notice === 'locked' || ai.lockedFor(shiro.chatRef)) return 'locked'
  if (shiro.notice !== 'noModel') return null
  // The free credits wait for the address: confirmed here, then the message goes (pick 3A).
  return account.unconfirmed ? 'confirm' : 'noModel'
})
watch(
  () => ai.freeAi || ai.paidAi,
  (on) => {
    if (on && shiro.notice === 'noModel') afterAllowed()
  },
)
/** The keychain opened: what was waiting goes. */
function afterAllowed() {
  shiro.notice = null
  if (draft.value.trim()) void send()
}
/** Where a quote comes from: its scene's title. */
function quoteFrom(q: Quoted) {
  if (q.reply) return t('shiro.quotes.fromShiro')
  return q.label ? t('shiro.quotes.from', { scene: q.label }) : t('shiro.quotes.fromText')
}

// ---------------------------------------------------------------- asking about a reply

/**
 * Words selected in one of Shiro's replies: a small button over them quotes them above the
 * message box, as Ask Shiro does for a selection in the book.
 */
const frame = ref<HTMLElement>()
const picked = ref<{ text: string; left: number; top: number } | null>(null)
function readPick() {
  const sel = document.getSelection()
  const box = frame.value
  const words = sel?.toString().trim() ?? ''
  if (!sel || sel.isCollapsed || !sel.rangeCount || !words || !box) return (picked.value = null)
  const range = sel.getRangeAt(0)
  const inReply = (n: Node | null) =>
    (n instanceof Element ? n : (n?.parentElement ?? null))?.closest('.conversation .chat-text')
  // Both ends in Shiro's words: a selection that runs into the writer's own message is not one.
  if (!inReply(range.startContainer) || !inReply(range.endContainer)) return (picked.value = null)
  const at = pageRect(range)
  const within = pageRect(box)
  picked.value = {
    text: words,
    left: Math.min(Math.max(at.left + at.width / 2 - within.left, 72), within.width - 72),
    top: Math.max(at.top - within.top - 36, 8),
  }
}
function clearPick() {
  if (document.getSelection()?.isCollapsed !== false) picked.value = null
}
function askAbout() {
  const p = picked.value
  if (!p) return
  shiro.quoteReply(p.text)
  picked.value = null
  document.getSelection()?.removeAllRanges()
  input.value?.focus()
}
document.addEventListener('selectionchange', clearPick)
onBeforeUnmount(() => document.removeEventListener('selectionchange', clearPick))
function unquote(i: number) {
  shiro.unquote(i)
  input.value?.focus()
}
function suggest(s: Suggestion) {
  if (!s.fill) return void shiro.send(s.text)
  // Added to what is in the box already, a line each, for the writer to send together.
  const now = draft.value.trim()
  if (!now.includes(s.text)) shiro.setPrefill(now ? `${now}\n${s.text}` : s.text)
  else input.value?.focus()
}
/** Hides the suggestions for good (Settings › Models › Suggestions turns them back on). */
function hideSuggestions() {
  // Hide turns off both: the follow-ups and the new chat's opening (docs/new-chat, section 7). The
  // notice says where they come back; no Undo (2026-11-23).
  ai.suggestions = false
  ai.opening = false
  notices.say({
    text: t('shiro.suggestionsHidden'),
    eyebrow: t('shiro.suggestionsTitle'),
    icon: 'hidden',
    ms: 8000,
  })
  input.value?.focus()
}
async function rewind(id: string) {
  draft.value = await shiro.rewind(id)
  input.value?.focus()
}

// ---------------------------------------------------------------- mode and model

/** The model menu, also opened by "Switch model" under a file the model cannot read. */
const modelOpen = ref(false)
/** The skills on, as dots in the toolbar: two, then how many more. */
const dots = computed(() =>
  activeSkills.value.map((name) => ({
    name,
    initials: skillInitials(skillLabel.title(name)),
    colour: skillColour(name),
  })),
)
const skillsName = computed(() =>
  activeSkills.value.length
    ? t('shiro.skillsOn', { names: skillLabel.titles(activeSkills.value) })
    : t('shiro.skills'),
)
const SKILL_KINDS = ['voice', 'style', 'craft', 'task', 'reference'] as const
/** The skills menu, one group per kind. */
const skillGroups = computed(() =>
  SKILL_KINDS.map((kind) => ({ kind, skills: shiro.skills.filter((s) => s.kind === kind) })).filter(
    (g) => g.skills.length,
  ),
)
/** The open conversation's task while it runs, for Pause and Stop and the cost so far. */
const running = computed(() =>
  shiro.task?.task.state === 'running' && shiro.busy ? shiro.task : null,
)
const cost = computed(() => {
  const tk = shiro.task?.task
  if (!tk || tk.cost === null || !tk.costUnit || tk.state !== 'running') return ''
  if (tk.costUnit === 'credits')
    return t('shiro.task.credits', { n: n(Math.ceil(tk.cost)) }, Math.ceil(tk.cost))
  return n(tk.cost, { style: 'currency', currency: 'USD' })
})

// Keep the newest message in view while the writer is reading at the bottom. Scrolled up to read
// an earlier answer, they stay where they are as Shiro writes; sending a message brings them back.
const FOLLOW_SLACK = 48
let following = true
/** The writer scrolled up from the latest message: a pill over the message box goes back to it. */
const scrolledUp = ref(false)
function onChatScroll() {
  const el = scroller.value
  if (!el) return
  following = el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_SLACK
  scrolledUp.value = !following
}
watch(
  () => [shiro.outgoing, shiro.conv.id, shiro.queued.length] as const,
  ([o, id, n], [, was, had]) => {
    if (o || id !== was || n > had) toLatest()
  },
)
function keepAtBottom() {
  const el = scroller.value
  if (el && following) el.scrollTop = el.scrollHeight
}
function toLatest(smooth = false) {
  following = true
  scrolledUp.value = false
  const el = scroller.value
  if (!el) return
  if (smooth && !stillMotion()) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  else el.scrollTop = el.scrollHeight
}
watch(
  () => [shiro.tick, shiro.outgoing],
  async () => {
    await nextTick()
    keepAtBottom()
  },
)
// Messages keep growing after they are first drawn (Markdown, cards, pictures, fonts), and a
// conversation can be in place before the panel opens. Watch the conversation's size, so that a
// resumed conversation lands on its latest message rather than its first.
let grows: ResizeObserver | undefined
let children: MutationObserver | undefined
watch(
  scroller,
  (el) => {
    grows?.disconnect()
    children?.disconnect()
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(keepAtBottom)
    const observeAll = () => {
      ro.disconnect()
      ro.observe(el)
      for (const c of el.children) ro.observe(c)
    }
    observeAll()
    grows = ro
    children = new MutationObserver(observeAll)
    children.observe(el, { childList: true })
    following = true
    keepAtBottom()
  },
  { flush: 'post' },
)
onBeforeUnmount(() => {
  grows?.disconnect()
  children?.disconnect()
})

/** Settings › Skills: the library, or the gallery. */
/** The skills library, or the one gallery in Settings, Plugins, showing skills. */
function openSkills(view?: 'gallery') {
  void router.push({
    name: 'settings',
    params: { section: view ? 'plugins' : 'skills' },
    query: {
      ...(workspace.currentId ? { from: workspace.currentId } : {}),
      ...(view ? { view, type: 'skill' } : {}),
    },
  })
}

/** The box's own surround: its margins, the row of tools between the buttons. */
const BOX_SURROUND = ['composer', 'field', 'tools', 'spacer']
/** A press on the box's surround, just beside the text, puts the caret in the box. */
function pressBox(e: MouseEvent) {
  const el = input.value
  if (e.button !== 0 || !el || el.disabled || voice.state.value === 'recording') return
  const at = e.target
  if (!(at instanceof HTMLElement) || !BOX_SURROUND.some((c) => at.classList.contains(c))) return
  // Kept from the press, so the focus never leaves for the panel in between.
  e.preventDefault()
  el.focus()
}

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <aside
    class="shiro"
    :style="{ '--assistant-width': `${ui.shiroWidth}px` }"
    :aria-label="t('shiro.panel')"
    data-testid="shiro-panel"
    data-text-place="chat"
    data-stray-home
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <DropSpot
      :label="t('dropSpot.chat')"
      :refuse="dropRefused"
      :items="() => true"
      :item-label="t('drag.spot.chat')"
    />
    <ResizeGrip
      side="start"
      :width="ui.shiroWidth"
      :min="SHIRO_WIDTH.min"
      :max="SHIRO_WIDTH.max"
      :initial="SHIRO_WIDTH.default"
      :inset="20"
      :label="t('shiro.resize')"
      data-testid="shiro-grip"
      @update:width="ui.shiroWidth = $event"
    />
    <div ref="frame" class="frame">
      <button
        v-if="picked"
        type="button"
        class="ask-about"
        :style="{ left: `${picked.left}px`, top: `${picked.top}px` }"
        data-testid="shiro-ask-about"
        @mousedown.prevent
        @click="askAbout"
      >
        <Quote :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.quotes.ask') }}
      </button>
      <div class="head">
        <div class="titles">
          <input
            v-if="renaming"
            ref="renameInput"
            v-model="renameDraft"
            class="title-input"
            data-testid="conversation-title-input"
            :aria-label="t('shiro.renameConversation')"
            :placeholder="t('shiro.newTitle')"
            maxlength="80"
            @keydown.enter.prevent="endRename(true)"
            @keydown.esc.prevent.stop="endRename(false)"
            @blur="endRename(true)"
          />
          <DropdownMenuRoot v-else v-model:open="convMenuOpen">
            <DropdownMenuTrigger
              ref="titleEl"
              class="title"
              data-testid="conversation-title"
              :title="t('shiro.conversationsHint')"
              @pointerdown="onTitleDown"
            >
              <span>{{ conv.title || t('shiro.newTitle') }}</span>
              <span
                v-if="elsewhere"
                class="conv-dot"
                :class="elsewhere"
                role="img"
                :aria-label="t(elsewhere === 'unread' ? 'shiro.unreadIn' : 'shiro.replyingIn')"
                data-testid="conversations-dot"
              />
              <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent
                class="shiro-menu conv-menu"
                align="start"
                :side-offset="6"
                @close-auto-focus="renaming && $event.preventDefault()"
              >
                <label v-if="rows.length > SEARCH_FROM" class="conv-search">
                  <Search :size="14" :stroke-width="1.8" aria-hidden="true" />
                  <input
                    v-model="chatQuery"
                    type="search"
                    data-testid="conversation-search"
                    :aria-label="t('shiro.list.searchLabel')"
                    :placeholder="t('shiro.list.search', { n: n(rows.length) })"
                    @keydown.stop
                  />
                </label>
                <p v-if="!rows.length" class="conv-empty">{{ t('shiro.noConversations') }}</p>
                <p v-else-if="!listed.length" class="conv-empty">{{ t('shiro.list.none') }}</p>
                <template v-for="(group, gi) in [withStatus, earlier]" :key="gi">
                  <DropdownMenuLabel
                    v-if="gi === 1 && group.length && withStatus.length"
                    class="conv-group"
                    >{{ t('shiro.list.earlier') }}</DropdownMenuLabel
                  >
                  <DropdownMenuItem
                    v-for="c in group"
                    :key="c.id"
                    class="shiro-menu-item conv-item"
                    data-testid="conversation-item"
                    @select="shiro.open(c.id)"
                  >
                    <span class="conv-text">
                      <span class="conv-line">
                        <span class="conv-title">{{ c.title || t('shiro.newTitle') }}</span>
                        <span class="conv-when">{{ c.when }}</span>
                      </span>
                      <span v-if="c.description" class="conv-desc">{{ c.description }}</span>
                      <span v-if="c.status" class="conv-status" data-testid="conversation-status">{{
                        t(`shiro.status.${c.status}`)
                      }}</span>
                    </span>
                    <span
                      v-if="c.unread"
                      class="conv-dot unread"
                      role="img"
                      :aria-label="t('shiro.unreadIn')"
                      :title="t('shiro.unreadIn')"
                    />
                    <button
                      type="button"
                      class="conv-rename"
                      data-testid="conversation-rename"
                      :aria-label="
                        t('shiro.renameNamed', { title: c.title || t('shiro.newTitle') })
                      "
                      @click.stop="startRename(c.id)"
                    >
                      <Pencil :size="14" :stroke-width="1.8" />
                    </button>
                    <button
                      type="button"
                      class="conv-delete"
                      :aria-label="t('shiro.deleteConversation', { title: c.title })"
                      @click.stop="removeConversation(c.id)"
                    >
                      <Trash2 :size="14" :stroke-width="1.8" />
                    </button>
                  </DropdownMenuItem>
                </template>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <button
            type="button"
            class="sees"
            :class="{ off: conv.viewOff }"
            :aria-pressed="conv.viewOff"
            :title="
              conv.viewOff
                ? t('shiro.seesToggle.show', { label: viewLabel })
                : t('shiro.seesToggle.hide', { label: viewLabel })
            "
            data-testid="sees-toggle"
            @click="shiro.setViewOff(!conv.viewOff)"
          >
            <EyeOff v-if="conv.viewOff" :size="14" :stroke-width="1.8" aria-hidden="true" />
            <Eye v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
            <span>{{ t('shiro.sees') }}</span
            >{{ ' ' }}<span class="seen" data-testid="sees">{{ sees }}</span>
          </button>
        </div>
        <span class="spacer" />
        <span
          v-if="cost"
          class="cost"
          :title="t('shiro.task.used', { cost })"
          data-testid="task-cost"
          >{{ cost }}</span
        >
        <IconButton :label="t('shiro.newConversation')" :size="28" @click="shiro.startNew()"
          ><Plus :size="16" :stroke-width="1.8"
        /></IconButton>
        <IconButton
          :label="
            shortcuts.keys('shiro')
              ? t('shiro.hide', { keys: shortcuts.show('shiro', platform.mac) })
              : t('shiro.hidePlain')
          "
          :size="28"
          @click="emit('close')"
        >
          <X :size="16" :stroke-width="1.8" />
        </IconButton>
      </div>

      <div
        ref="scroller"
        class="conversation"
        aria-live="polite"
        @scroll.passive="(onChatScroll(), (picked = null))"
        @pointerup="readPick"
        @keyup.shift="readPick"
      >
        <ShiroSeason v-if="blank" />
        <p v-if="ai.disabled" class="empty">{{ t('shiro.off') }}</p>
        <ShiroWelcome v-else-if="!starting && !shiro.turns.length && !shiro.outgoing" />
        <template v-for="(turn, i) in shiro.turns" :key="turn.id">
          <!-- With AI's chat is cut by its stages, as the rail is (2A): a name between hairlines. -->
          <div
            v-if="turn.type === 'divider' && turn.stage"
            class="divider stage-divider"
            data-testid="chat-stage"
          >
            {{ turn.label }}
          </div>
          <div v-else-if="turn.type === 'divider'" class="divider">
            <BookOpen :size="14" :stroke-width="1.8" aria-hidden="true" />{{ turn.label }}
          </div>
          <div v-else-if="turn.type === 'user'" class="user" :data-turn="turn.id">
            <ul
              v-if="turn.quotes?.length"
              class="quotes sent"
              :aria-label="t('shiro.quotes.label')"
              data-testid="sent-quotes"
            >
              <li v-for="(q, k) in turn.quotes" :key="k" class="quote">
                <div class="quote-body">
                  <span class="quote-from">{{ quoteFrom(q) }}</span>
                  <p class="quote-text">{{ q.text }}</p>
                </div>
              </li>
            </ul>
            <AttachChips
              v-if="turn.files?.length"
              sent
              :files="
                turn.files.map((f) => ({ key: f.path, name: f.name, kind: f.kind, path: f.path }))
              "
              :thumbs="thumbs"
            />
            <div
              v-if="summaries.get(turn.id)"
              class="bubble start-summary"
              data-testid="start-summary"
            >
              <span class="start-summary-title"
                ><AiMark :size="14" />{{ summaries.get(turn.id)!.title }}</span
              >
              <p
                v-for="(w, k) in summaries.get(turn.id)!.words"
                :key="k"
                class="start-summary-words"
              >
                {{ w }}
              </p>
              <span v-if="summaries.get(turn.id)!.chips.length" class="start-summary-chips">
                <span
                  v-for="ch in summaries.get(turn.id)!.chips"
                  :key="ch"
                  class="start-summary-chip"
                  >{{ ch }}</span
                >
              </span>
            </div>
            <p v-else-if="turn.start && startTitle(turn.start.id)" class="start-sent">
              <AiMark :size="14" />{{ startTitle(turn.start.id) }}
            </p>
            <!-- A voice message: its sound's shape and length, then the words Shiro read. -->
            <VoiceNote v-if="turn.voice" :note="turn.voice" />
            <!-- prettier-ignore -->
            <p v-if="!summaries.get(turn.id)" class="bubble"><template v-for="(r, j) in bubbleRuns(turn)" :key="j"><span v-if="r.tag" class="tag">{{ r.text }}</span><template v-else>{{ r.text }}</template></template></p>
            <div v-if="ramble?.id === turn.id" class="ramble" data-testid="voice-ramble">
              <span v-if="keptNotes.includes(turn.id)" class="ramble-done" role="status">
                <Check :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('shiro.voice.kept')
                }}
              </span>
              <button v-else type="button" class="ramble-go" @click="keepAsNote(turn)">
                <NotebookPen :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('shiro.voice.keepNote')
                }}
              </button>
              <button
                v-if="canSort"
                type="button"
                class="ramble-go"
                :disabled="ai.disabled"
                @click="shiro.send(t('shiro.voice.sortPrompt'))"
              >
                <ListPlus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('shiro.voice.sort')
                }}
              </button>
            </div>
            <button type="button" class="rewind" :disabled="shiro.busy" @click="rewind(turn.id)">
              <RotateCcw :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.rewind') }}
            </button>
          </div>
          <ShiroSummary
            v-else-if="isSummaryTurn(turn)"
            :turn="turn"
            :v="shiro.tick"
            :busy="shiro.busy"
          />
          <ShiroTurn
            v-else
            :class="{ past: past.has(turn.id) }"
            :data-turn="turn.id"
            :turn="turn"
            :v="shiro.tick"
            :busy="shiro.busy"
            :last="i === shiro.turns.length - 1"
            answers-below
            @apply="(op) => shiro.apply(turn.id, op)"
            @reject="(op) => shiro.reject(turn.id, op)"
            @undo="shiro.undoChanges(turn.id)"
            @again="shiro.tryAgain(turn.id)"
            @answer="(c, o) => shiro.answer(turn.id, c, o)"
            @run="(c) => shiro.runAction(turn.id, c)"
            @open-result="(c) => shiro.openResult(turn.id, c)"
          />
        </template>
        <!-- The message just sent, shown before the model is ready to take it. -->
        <div v-if="shiro.outgoing" class="user" data-testid="shiro-outgoing">
          <ul v-if="shiro.outgoingQuotes.length" class="quotes sent">
            <li v-for="(q, k) in shiro.outgoingQuotes" :key="k" class="quote">
              <div class="quote-body">
                <span class="quote-from">{{ quoteFrom(q) }}</span>
                <p class="quote-text">{{ q.text }}</p>
              </div>
            </li>
          </ul>
          <p class="bubble">{{ shiro.outgoing }}</p>
        </div>
        <!-- A voice message just recorded, while its words are written out on this device. -->
        <div v-if="voice.pending.value" class="user" data-testid="voice-pending">
          <VoiceNote :note="voice.pending.value" pending />
          <p class="voice-writing" role="status">
            <LoaderCircle class="spin" :size="12" :stroke-width="1.8" aria-hidden="true" />{{
              t('shiro.voice.transcribing')
            }}
          </p>
        </div>
        <!-- Sent while Shiro was writing: they wait here until it reads them at its next step. -->
        <ul
          v-if="shiro.queued.length"
          class="queued"
          :aria-label="t('shiro.queue.label')"
          data-testid="shiro-queued"
        >
          <li v-for="(w, k) in shiro.queued" :key="w.id" class="user queued-message">
            <ul v-if="w.quotes?.length" class="quotes sent">
              <li v-for="(q, j) in w.quotes" :key="j" class="quote">
                <div class="quote-body">
                  <span class="quote-from">{{ quoteFrom(q) }}</span>
                  <p class="quote-text">{{ q.text }}</p>
                </div>
              </li>
            </ul>
            <AttachChips
              v-if="w.files?.length"
              sent
              :files="
                w.files.map((f) => ({ key: f.path, name: f.name, kind: f.kind, path: f.path }))
              "
            />
            <VoiceNote v-if="w.voice" :note="w.voice" />
            <p class="bubble">{{ w.text }}</p>
            <div class="queued-tools">
              <span
                class="queued-state"
                :title="t(shiro.heldOffline ? 'offline.ask.hint' : 'shiro.queue.hint')"
              >
                {{ t(shiro.heldOffline ? 'offline.ask.queued' : 'shiro.queue.waiting') }}
              </span>
              <button
                v-if="k === shiro.queued.length - 1 && !shiro.heldOffline"
                type="button"
                class="queued-now"
                :title="t('shiro.queue.sendNowHint')"
                data-testid="shiro-send-now"
                @click="shiro.sendNow()"
              >
                {{ t('shiro.queue.sendNow') }}
              </button>
              <button
                type="button"
                class="queued-icon"
                :aria-label="t('shiro.queue.edit')"
                :title="t('shiro.queue.edit')"
                data-testid="shiro-queued-edit"
                @click="shiro.editQueued(w.id)"
              >
                <Pencil :size="14" :stroke-width="1.8" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="queued-icon"
                :aria-label="t('shiro.queue.remove')"
                :title="t('shiro.queue.remove')"
                data-testid="shiro-queued-remove"
                @click="shiro.unqueue(w.id)"
              >
                <X :size="14" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </div>
          </li>
        </ul>
        <p v-if="shiro.waiting" class="notice" role="status">
          {{ t('shiro.task.busyBook') }}
          <button type="button" class="link" @click="shiro.pauseTask()">
            {{ t('shiro.task.pauseHere') }}
          </button>
        </p>
        <p v-else-if="shiro.notice === 'compactFailed'" class="notice" role="status">
          {{ t('shiro.compactFailed') }}
        </p>
        <p v-else-if="shiro.notice?.startsWith('kept:')" class="notice">
          {{ t('shiro.kept', { n: Number(shiro.notice.slice(5)) }, Number(shiro.notice.slice(5))) }}
        </p>
      </div>

      <div class="waiting-dock">
        <!-- Scrolled up to read an earlier answer: one press goes back to the latest message. -->
        <button
          v-if="scrolledUp"
          type="button"
          class="latest"
          data-testid="shiro-latest"
          @click="toLatest(true)"
        >
          <ArrowDown :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.latest') }}
        </button>
      </div>

      <!-- While Shiro reads or writes, the ensō draws itself just above the message box. -->
      <Transition name="busy">
        <div v-if="shiro.busy" class="busy-dock" data-testid="shiro-busy">
          <!-- The seal alone: Escape in the box stops a reply, and so does the square at the end
               of its words. A task has its own Pause and Stop in the toolbar. -->
          <BrandArt name="thinking" class="busy-enso" />
        </div>
      </Transition>

      <div
        v-if="
          suggestions.length && shiro.turns.length && !shiro.busy && !ai.disabled && ai.suggestions
        "
        class="suggestions"
        data-testid="shiro-suggestions"
      >
        <button
          type="button"
          class="hide-suggestions"
          :aria-label="t('shiro.hideSuggestions')"
          :title="t('shiro.hideSuggestions')"
          @click="hideSuggestions"
        >
          <EyeOff :size="13" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.hideShort') }}
        </button>
        <button
          v-for="s in suggestions"
          :key="s.label"
          type="button"
          class="chip"
          @click="suggest(s)"
        >
          <ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />{{ s.label }}
        </button>
      </div>

      <form
        class="composer"
        :class="{ starting }"
        :aria-label="starting ? form.spec.value?.title : undefined"
        :data-testid="starting ? 'start-card' : undefined"
        @submit.prevent="starting ? sendStart() : send()"
        @mousedown="pressBox"
      >
        <div v-if="openMenu" ref="popup" class="popup">
          <ComposerMenuList :c="composer" />
        </div>
        <!-- A start's form: its name, Ask me instead and Close on one row. -->
        <div v-if="starting" class="start-head">
          <AiMark :size="16" :busy="shiro.busy" />
          <b class="start-title">{{ form.spec.value?.title }}</b>
          <span class="spacer" />
          <button
            type="button"
            class="start-link"
            :disabled="shiro.busy"
            data-testid="start-ask-me"
            @click="sendStart(true)"
          >
            {{ t('starts.askMe') }}
          </button>
          <button
            type="button"
            class="start-close"
            :aria-label="t('starts.close')"
            :title="t('starts.close')"
            data-testid="start-close"
            @click="form.close()"
          >
            <X :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <!-- Shiro's question: its answers to pick, in the composer's place. -->
        <div
          v-if="asking"
          class="answers"
          role="group"
          :aria-label="t('shiro.cards.answers')"
          data-testid="composer-answers"
        >
          <button
            v-for="(o, k) in asking.options"
            :key="o"
            type="button"
            class="answer"
            @click="shiro.answer(asking.turn, asking.card, o)"
          >
            <span class="answer-n" aria-hidden="true">{{ k + 1 }}</span
            >{{ o }}
          </button>
        </div>
        <ul
          v-if="shiro.quotes.length"
          class="quotes"
          :aria-label="t('shiro.quotes.label')"
          data-testid="composer-quotes"
        >
          <li v-for="(q, k) in shiro.quotes" :key="`${q.scene}:${q.text}`" class="quote">
            <div class="quote-body">
              <span class="quote-from">{{ quoteFrom(q) }}</span>
              <p class="quote-text">{{ q.text }}</p>
            </div>
            <button
              type="button"
              class="quote-x"
              :aria-label="t('shiro.quotes.remove')"
              :title="t('shiro.quotes.remove')"
              :disabled="!!running"
              @click="unquote(k)"
            >
              <X :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <div v-if="shownPins.length" class="pins">
          <button
            v-for="p in shownPins"
            :key="p.id"
            type="button"
            class="pin"
            :aria-label="t('shiro.unpin', { label: p.label })"
            @click="shiro.unpin(p.id)"
          >
            {{ p.label }}<X :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <AttachChips
          :files="
            pending.map((p) => ({
              key: p.id,
              name: p.name,
              kind: p.kind,
              path: p.att?.path,
              saving: !p.att,
            }))
          "
          :route="fileRoute"
          :hint="fileHint"
          :thumbs="thumbs"
          @remove="(k) => removeFile(k as number)"
        />
        <ConfirmNote v-if="modelBlock === 'confirm'" :send="!!draft.trim()" />
        <ModelNote
          v-else-if="modelBlock"
          :kind="modelBlock === 'locked' ? 'locked' : 'noModel'"
          :send="!!draft.trim()"
          boxed
          @allowed="afterAllowed"
        />
        <div
          v-if="fileNote || fileHints.length"
          class="file-note"
          :class="{ warn: fileWarn }"
          role="status"
        >
          <p v-for="h in fileHints" :key="h.text" class="note-row" :class="{ warn: h.warn }">
            <TriangleAlert v-if="h.warn" :size="14" :stroke-width="1.8" aria-hidden="true" />
            <Info v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
            <span>{{ h.text }}</span>
            <button
              v-if="h.warn && ai.choices.length > 1 && !running"
              type="button"
              class="note-link"
              @click="modelOpen = true"
            >
              {{ t('shiro.files.switchModel') }}
            </button>
          </p>
          <p v-if="fileNote" class="note-row">{{ fileNote }}</p>
        </div>
        <!-- What dictation needs set up first opens the card that sets it up (docs/ai/chat-voice.md). -->
        <SettingsNote
          v-if="voiceFix"
          :text="t(`dictate.error.${voice.problem.value}`)"
          :place="voiceFix"
          :icon="Mic"
          boxed
          role="alert"
          data-testid="voice-problem"
        />
        <p
          v-else-if="voice.problem.value"
          class="voice-problem"
          role="alert"
          data-testid="voice-problem"
        >
          {{
            voice.problem.value === 'no-words'
              ? t('shiro.voice.noWords')
              : t(`dictate.error.${voice.problem.value}`)
          }}
        </p>
        <!-- While it listens: what the microphone is doing, and Hands-free, which makes it a
             conversation (a pause sends, Shiro reads its reply, the microphone opens again). -->
        <div
          v-if="voice.state.value === 'listening' || voice.handsFree.value"
          class="listening"
          data-testid="voice-listening"
        >
          <span class="listening-state" role="status">{{
            voice.state.value === 'listening'
              ? t('shiro.voice.listening')
              : t('shiro.voice.shiroTurn')
          }}</span>
          <button
            type="button"
            role="switch"
            class="hands-free"
            :aria-checked="voice.handsFree.value"
            :title="t('shiro.voice.handsFreeHint')"
            data-testid="voice-hands-free"
            @click="voice.setHandsFree(!voice.handsFree.value)"
          >
            <span class="hands-free-dot" aria-hidden="true" />{{ t('shiro.voice.handsFree') }}
          </button>
        </div>
        <!-- A voice message being recorded takes the box's place until the button is let go. -->
        <div
          v-if="voice.state.value === 'recording'"
          class="recording"
          :class="{ away: voice.away.value }"
          role="status"
          data-testid="voice-recording"
        >
          <span class="rec-dot" :style="{ '--level': voice.level.value }" aria-hidden="true" />
          <span class="rec-clock">{{
            t('shiro.voice.recording', { time: voice.clock.value })
          }}</span>
          <span class="rec-hint">{{
            t(voice.away.value ? 'shiro.voice.releaseCancel' : 'shiro.voice.release')
          }}</span>
        </div>
        <span v-if="starting && form.box.value" id="start-box-label" class="start-label"
          >{{ form.box.value.label
          }}<span v-if="form.source(form.box.value)" class="from">{{
            form.source(form.box.value)
          }}</span></span
        >
        <div v-show="voice.state.value !== 'recording'" class="field">
          <!-- Draws the tags behind the text, which stays the text box's own. -->
          <!-- prettier-ignore -->
          <div ref="mirror" class="mirror" aria-hidden="true"><template v-for="(r, i) in draftRuns" :key="i"><mark v-if="r.tag" class="tag" data-testid="mention-tag">{{ r.text }}</mark><template v-else>{{ r.text }}</template></template>{{ '\u200b' }}</div>
          <textarea
            ref="input"
            v-model="draft"
            data-stray-field
            :placeholder="
              starting && form.box.value
                ? form.box.value.placeholder
                : running
                  ? t('shiro.task.steerField')
                  : asking
                    ? t('shiro.cards.orAnswer')
                    : t('shiro.placeholder')
            "
            :aria-label="starting && form.box.value ? undefined : t('shiro.placeholder')"
            :aria-labelledby="starting && form.box.value ? 'start-box-label' : undefined"
            :data-testid="
              starting && form.box.value ? `start-input-${form.box.value.id}` : undefined
            "
            :disabled="ai.disabled"
            rows="2"
            @keydown="onBoxKey"
            @input="speech.speaking && speech.stop()"
            @scroll="syncMirror"
            @paste="onPaste"
          />
        </div>
        <StartFields v-if="starting" :form="form" />
        <!-- Over a touch keyboard, the signs the box understands: they are two boards away there. -->
        <div v-if="touch && !starting && !running" class="signs" data-testid="composer-signs">
          <button
            v-for="s in SIGNS"
            :key="s.sign"
            type="button"
            :disabled="ai.disabled || (s.sign !== '@' && !!draft.trim() && !openMenu)"
            @mousedown.prevent
            @click="addSign(s.sign)"
          >
            <b aria-hidden="true">{{ s.sign }}</b
            >{{ t(`shiro.signs.${s.name}`) }}
          </button>
        </div>
        <div class="tools">
          <DropdownMenuRoot>
            <DropdownMenuTrigger
              class="menu add"
              :aria-label="t('shiro.add')"
              :title="t('shiro.add')"
              :disabled="ai.disabled || !!running"
            >
              <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="start" side="top" :side-offset="6">
                <DropdownMenuItem class="shiro-menu-item" @select="picker?.click()">
                  <span class="add-row"
                    ><FileText :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                      t('shiro.addFiles')
                    }}</span
                  >
                </DropdownMenuItem>
                <DropdownMenuItem class="shiro-menu-item" @select="addContext">
                  <span class="add-row"
                    ><span class="at" aria-hidden="true">@</span>{{ t('shiro.mention') }}</span
                  >
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <input
            ref="picker"
            type="file"
            multiple
            hidden
            :accept="ATTACH_ACCEPT"
            data-testid="attach-input"
            @change="onPick"
          />
          <DropdownMenuRoot v-if="!running">
            <DropdownMenuTrigger
              class="menu dots"
              :class="{ none: !dots.length }"
              :aria-label="skillsName"
              :title="skillsName"
              data-testid="skill-dots"
            >
              <span v-if="dots.length" class="dot-stack" aria-hidden="true"
                ><span
                  v-for="d in dots.slice(0, 2)"
                  :key="d.name"
                  class="dot"
                  :data-colour="d.colour"
                  >{{ d.initials }}</span
                ><span v-if="dots.length > 2" class="dot more">+{{ dots.length - 2 }}</span></span
              >
              <Hash v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent
                class="shiro-menu skill-menu"
                align="start"
                side="top"
                :side-offset="6"
              >
                <template v-for="(g, i) in skillGroups" :key="g.kind">
                  <DropdownMenuSeparator v-if="i" class="shiro-menu-sep" />
                  <DropdownMenuLabel class="skill-kind">{{
                    t(`shiro.skill.kind.${g.kind}`)
                  }}</DropdownMenuLabel>
                  <DropdownMenuCheckboxItem
                    v-for="s in g.skills"
                    :key="s.name"
                    class="shiro-menu-item skill-item"
                    :model-value="activeSkills.includes(s.name)"
                    @select.prevent="shiro.toggleSkill(s.name)"
                  >
                    <span class="skill-row"
                      ><span class="skill-title"
                        >{{ skillLabel.title(s)
                        }}<span v-if="s.plugin" class="skill-where">{{ s.plugin.name }}</span
                        ><span v-else-if="s.where === 'project'" class="skill-where">{{
                          t('shiro.skill.project')
                        }}</span
                        ><span v-else-if="s.gallery" class="skill-where">{{
                          t('shiro.skill.gallery')
                        }}</span></span
                      ><small>{{ skillLabel.description(s) }}</small></span
                    >
                  </DropdownMenuCheckboxItem>
                </template>
                <DropdownMenuSeparator class="shiro-menu-sep" />
                <div class="skill-footer">
                  <DropdownMenuItem
                    class="shiro-menu-item skill-link"
                    data-testid="skills-manage"
                    @select="openSkills()"
                  >
                    {{ t('shiro.skill.manage') }}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    class="shiro-menu-item skill-link"
                    data-testid="skills-gallery"
                    @select="openSkills('gallery')"
                  >
                    {{ t('shiro.skill.browse') }}
                  </DropdownMenuItem>
                </div>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <span class="spacer" />
          <!-- One pill for the model and the mode (ModelModePill). -->
          <ModelModePill v-model:open="modelOpen" />
          <template v-if="running">
            <button type="button" class="task-button" @click="shiro.pauseTask()">
              <Pause :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.task.pause') }}
            </button>
            <button type="button" class="task-button" @click="shiro.stopTask()">
              <Square :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.task.stop') }}
            </button>
          </template>
          <!-- The microphone, where this device can listen without sending the voice anywhere. -->
          <button
            v-if="voice.offered.value && !ai.disabled"
            type="button"
            class="mic"
            :class="{
              on: voice.state.value === 'listening',
              sound: voice.sound.value,
              held: voice.state.value === 'recording',
              armed: voice.handsFree.value && voice.state.value === 'idle',
            }"
            :aria-pressed="voice.state.value === 'listening'"
            :aria-label="
              voice.state.value === 'listening' ? t('shiro.voice.stop') : t('shiro.voice.mic')
            "
            :title="
              voice.state.value === 'listening' ? t('shiro.voice.stop') : t('shiro.voice.micHint')
            "
            :disabled="voice.state.value === 'transcribing'"
            data-testid="shiro-mic"
            @pointerdown="voice.press"
            @pointermove="voice.move"
            @pointerup="voice.release"
            @pointercancel="voice.abandon"
            @keydown.enter.prevent="voice.toggle"
            @keydown.space.prevent="voice.toggle"
            @keydown.esc.prevent.stop="voice.cancel"
            @contextmenu.prevent
          >
            <LoaderCircle
              v-if="voice.state.value === 'starting' || voice.state.value === 'transcribing'"
              class="spin"
              :size="14"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <Mic v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <!-- Always Send: while Shiro writes, a message waits to be read at its next step. -->
          <button
            v-if="!starting"
            type="submit"
            class="send"
            :aria-label="t('shiro.send')"
            :title="t('shiro.send')"
            :disabled="ai.disabled"
          >
            <ArrowUp :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <!-- A start sends with its own verb, across the composer's foot. -->
        <button
          v-if="starting"
          type="submit"
          class="start-go"
          :disabled="shiro.busy || !!form.missing.value.length"
          data-testid="start-send"
        >
          {{ form.spec.value?.go }}
        </button>
      </form>
    </div>
  </aside>
</template>

<style scoped>
.shiro {
  position: relative;
  display: flex;
  flex-direction: column;
  /* The panel is a second page beside the writer's, as white as the sheet. */
  --assistant-ground: var(--sheet);
  width: var(--assistant-width);
  border-radius: var(--radius-sheet);
  background: var(--assistant-ground);
}
/* The panel's contents, clipped to its rounded corners. The grip (ResizeGrip) sits outside this
   frame so its pill can straddle the edge. */
.frame {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: inherit;
  overflow: hidden;
}
/* The header floats over the conversation, frosted, and fades out at its foot: no line under it. */
.head {
  position: absolute;
  inset: 0 0 auto;
  z-index: 3;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  /* The title lines up with the messages below it, now the ensō has left the header. */
  padding: 12px 10px 24px 10px;
  background: color-mix(in srgb, var(--assistant-ground) 72%, transparent);
  -webkit-backdrop-filter: blur(14px) saturate(1.4);
  backdrop-filter: blur(14px) saturate(1.4);
  -webkit-mask-image: linear-gradient(to bottom, black calc(100% - 24px), transparent);
  mask-image: linear-gradient(to bottom, black calc(100% - 24px), transparent);
}
.titles {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.cost {
  white-space: nowrap;
  font: var(--type-ui-meta);
  font-weight: 500;
  color: var(--ai);
  font-variant-numeric: tabular-nums;
}
.task-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  font-weight: 500;
}
.comments-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.comments-toggle:hover {
  background: var(--hover);
}
.comments-toggle.on {
  background: var(--hover);
  color: var(--ink);
}
.comments-toggle .count {
  font-variant-numeric: tabular-nums;
}
.title {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  font-weight: 600;
  line-height: 28px;
}
.title span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.title:hover {
  background: var(--hover);
}
.title-input {
  min-width: 0;
  width: 100%;
  height: 28px;
  padding: 0 6px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body-strong);
  font-weight: 600;
  outline: none;
}
.title-input:focus-visible {
  border-color: var(--focus);
}
.spacer {
  flex: 1;
}
.conversation {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 84px 16px 16px;
}
.conversation > :first-child {
  margin-top: auto;
}
/* The season's picture takes the room an empty chat leaves above its words, out to the panel's
   edges. Its snow falls while the writer is in the panel, and rests while they write. */
.conversation > .season {
  flex: 1 1 0;
  min-height: 0;
  margin: 0 -16px;
}
.shiro:hover :deep(.season-fall),
.shiro:focus-within :deep(.season-fall) {
  animation-play-state: running;
}
.empty,
.notice {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.welcome {
  font: var(--type-book-title);
  color: var(--ink);
}
.notice {
  font: var(--type-ui-body);
}
/* With AI's stages: the name between hairlines, small capitals, like the rail's "Stage 2 of 5". */
.stage-divider {
  margin-top: var(--space-2);
  font: var(--type-ui-caption);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.stage-divider::before,
.stage-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--line);
}
/* Said at a stage behind: greyed, the last stage's lines in ink. */
.past {
  opacity: 0.6;
}
.divider {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.user {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}
.start-sent {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 4px;
  font: var(--type-ui-meta);
  color: var(--ai);
}
/* A start's message: its name, the writer's words, the choices as chips. */
.start-summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--line);
  white-space: normal;
}
.start-summary-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body-strong);
}
.start-summary-words {
  margin: 0;
  color: var(--ink-muted);
  white-space: pre-wrap;
}
.start-summary-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.start-summary-chip {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--ai-soft);
  color: var(--ai);
  font: var(--type-ui-meta);
}
.bubble {
  max-width: 85%;
  margin: 0;
  padding: 8px 12px;
  border-radius: 14px 14px 4px 14px;
  background: var(--sheet-sunken);
  font: var(--type-chat);
  color: var(--ink);
  white-space: pre-wrap;
}
.rewind {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
  font-weight: 400;
  line-height: 20px;
  opacity: 0;
}
.user:hover .rewind,
.rewind:focus-visible {
  opacity: 1;
}
.rewind:hover {
  color: var(--ink);
}
.suggestions {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  /* Room on the right for Hide, so a long suggestion wraps instead of running under it. */
  padding: 0 72px 10px 8px;
  background: var(--assistant-ground);
}
/* The conversation fades out above the shortcuts and the ensō instead of being cut off. */
.suggestions::before,
.busy-dock::before {
  content: '';
  position: absolute;
  inset: auto 0 100%;
  height: 32px;
  background: linear-gradient(to bottom, transparent, var(--assistant-ground));
  pointer-events: none;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ai);
  font: var(--type-ui-body);
  text-align: left;
}
.chip:hover {
  background: var(--ai-soft);
}
/* Hiding them is always offered, in words, and stays quiet until the pointer comes near. */
.hide-suggestions {
  position: absolute;
  top: 4px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
  transition: color 0.15s;
}
.suggestions:hover .hide-suggestions,
.suggestions:focus-within .hide-suggestions {
  color: var(--ink-muted);
}
.hide-suggestions:hover {
  background: var(--ai-soft);
  color: var(--ink);
}
/* The message box runs the full width of the panel, lifted by a soft shadow rather than a line. */
.composer {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 12px 12px 16px;
  border-radius: calc(var(--radius-sheet) + 8px) calc(var(--radius-sheet) + 8px) 0 0;
  background: var(--sheet);
  box-shadow:
    0 -1px 0 var(--line),
    0 -12px 28px -16px var(--scrim);
}
.popup {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: calc(100% + 8px);
  padding: 6px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  z-index: 5;
}
.sees {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 4px;
  max-width: 100%;
  min-width: 0;
  margin-left: 2px;
  padding: 1px 6px 1px 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  white-space: nowrap;
}
.sees:hover {
  background: var(--hover);
  color: var(--ink-muted);
}
.seen {
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--ink-muted);
}
/* With the view hidden, the line says so in the warning colour, so it is not missed. */
.sees.off,
.sees.off .seen {
  color: var(--warning);
}
/* A proposal out of sight: a pill over the message box that scrolls back to it. */
/* The ensō is the seal: the one red mark in the panel, shown only while Shiro works. */
.busy-dock {
  position: relative;
  display: flex;
  justify-content: center;
  padding: 4px 0 14px;
}
.busy-enso {
  width: 36px;
  height: 36px;
  color: var(--vermilion);
}
.busy-enter-active,
.busy-leave-active {
  transition:
    opacity var(--dur-slide) ease,
    transform var(--dur-slide) ease;
}
.busy-enter-from,
.busy-leave-to {
  opacity: 0;
  transform: translateY(4px);
}
.waiting-dock {
  position: relative;
  height: 0;
}
/* Over words picked in a reply: quotes them above the message box. */
.ask-about {
  position: absolute;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  color: var(--ai);
  font: var(--type-ui-label);
  white-space: nowrap;
  transform: translateX(-50%);
}
.ask-about:hover {
  background: var(--ai-soft);
}
/* The microphone: quiet at rest, the seal's red while it listens or records. */
.mic {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.mic:hover {
  background: var(--hover);
  color: var(--ink);
}
.mic.on,
.mic.held {
  background: var(--vermilion);
  color: var(--on-ink);
}
/* Sound reaches the microphone: a ring breathes around it. */
.mic.on.sound::after {
  content: '';
  position: absolute;
  inset: -3px;
  border: 1.5px solid var(--vermilion);
  border-radius: inherit;
  opacity: 0.5;
  animation: mic-heard 1.2s ease-in-out infinite;
}
@keyframes mic-heard {
  50% {
    inset: -5px;
    opacity: 0.15;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mic.on.sound::after {
    animation: none;
  }
}
/* Hands-free, while Shiro writes and reads: the microphone waits its turn, ringed in red. */
.mic.armed {
  box-shadow: inset 0 0 0 1.5px var(--vermilion);
  color: var(--vermilion);
}
.listening {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
  margin-bottom: 4px;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
}
.hands-free {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  margin-left: auto;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-label);
}
.hands-free:hover {
  background: var(--hover);
  color: var(--ink);
}
.hands-free-dot {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  box-shadow: inset 0 0 0 1.5px var(--ink-faint);
}
.hands-free[aria-checked='true'] {
  background: var(--ai-soft);
  color: var(--ai);
}
.hands-free[aria-checked='true'] .hands-free-dot {
  background: var(--ai);
  box-shadow: none;
}
.recording {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.recording.away {
  color: var(--ink-faint);
}
.rec-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-pill);
  background: var(--vermilion);
  /* Grows with the voice. */
  box-shadow: 0 0 0 calc(var(--level, 0) * 7px)
    color-mix(in srgb, var(--vermilion) 22%, transparent);
  transition: box-shadow 80ms linear;
}
.recording.away .rec-dot {
  background: var(--ink-faint);
  box-shadow: none;
}
.rec-clock {
  font-variant-numeric: tabular-nums;
}
.rec-hint {
  margin-left: auto;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
}
/* Under a long voice message: keep its words, or have Shiro sort them into the book. */
.ramble {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 2px;
}
.ramble-go,
.ramble-done {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ai);
  font: var(--type-ui-label);
}
.ramble-go:hover {
  background: var(--ai-soft);
}
.ramble-done {
  color: var(--ink-muted);
}
.voice-writing {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
}
.voice-problem {
  margin: 0 0 6px;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.latest {
  position: absolute;
  left: 50%;
  bottom: 12px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  color: var(--ink-muted);
  font: var(--type-ui-label);
  white-space: nowrap;
  transform: translateX(-50%);
}
.latest:hover {
  color: var(--ink);
}
/* Messages sent while Shiro writes: the bubble in outline until they are read. */
.queued {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.queued-message .bubble {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--ink-muted);
}
.queued-tools {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 24px;
}
.queued-state {
  margin-right: 4px;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
}
.queued-now,
.queued-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.queued-now {
  padding: 0 8px;
  color: var(--ai);
  font: var(--type-ui-label);
}
.queued-icon {
  width: 24px;
}
.queued-now:hover,
.queued-icon:hover {
  background: var(--hover);
  color: var(--ink);
}
.queued-now:hover {
  color: var(--ai);
}
/* Another conversation: Shiro still answers there (the seal's red), or a reply waits (indigo). */
.conv-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--ai);
}
.conv-dot.replying {
  background: var(--vermilion);
  animation: conv-replying 1.4s ease-in-out infinite;
}
@keyframes conv-replying {
  50% {
    opacity: 0.4;
  }
}
@media (prefers-reduced-motion: reduce) {
  .conv-dot.replying {
    animation: none;
  }
}
/* A passage quoted from the text: the book's own serif on a sunken fill, a thin indigo rule. */
.quotes {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.quotes.sent {
  align-self: flex-end;
  max-width: 85%;
}
.quote {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  padding: 6px 4px 8px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  box-shadow: inset 2px 0 0 var(--ai);
}
.quotes.sent .quote {
  padding-right: 12px;
}
.quote-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.quote-from {
  overflow: hidden;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.quote-text {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--ink-muted);
  font-family: var(--font-serif);
  font-size: 15px;
  line-height: 21px;
  white-space: pre-wrap;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}
.quote-x {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
}
.quote-x:hover {
  background: var(--sheet);
  color: var(--ink);
}
.pins {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.pin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  line-height: 22px;
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
.file-note {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.file-note.warn {
  padding: 8px 10px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--warning) 8%, var(--sheet));
}
.note-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
}
.note-row svg {
  flex: none;
  margin-top: 2px;
}
.note-row.warn {
  color: var(--warning);
}
.note-link {
  margin-left: auto;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
}
.menu.add {
  width: 34px;
  height: 34px;
  justify-content: center;
  padding: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.add-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.at {
  display: inline-block;
  width: 14px;
  text-align: center;
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 1;
}
/* Skills on in this conversation, as dots with their initials, in the label colours. */
.menu.dots {
  gap: 5px;
  height: 32px;
  padding: 0 6px 0 3px;
  border-radius: var(--radius-pill);
  background: var(--ai-soft);
  color: var(--ai);
}
.menu.dots.none {
  width: 32px;
  justify-content: center;
  padding: 0;
  background: transparent;
  color: var(--ink-muted);
}
.menu.dots:hover {
  color: var(--ai);
}
.dot-stack {
  display: inline-flex;
  align-items: center;
}
.dot {
  display: inline-grid;
  flex: none;
  place-items: center;
  box-sizing: border-box;
  min-width: 24px;
  height: 24px;
  padding: 0 4px;
  border-radius: var(--radius-pill);
  color: var(--on-ink);
  font: 600 9px/1 var(--font-sans);
  letter-spacing: 0.02em;
}
.dot-stack .dot {
  border: 2px solid var(--ai-soft);
}
.dot-stack .dot + .dot {
  margin-left: -7px;
}
.dot.more {
  background: var(--sheet);
  color: var(--ai);
  font-size: 10px;
}
.dot[data-colour='indigo'] {
  background: var(--label-indigo);
}
.dot[data-colour='moss'] {
  background: var(--label-moss);
}
.dot[data-colour='plum'] {
  background: var(--label-plum);
}
.dot[data-colour='slate'] {
  background: var(--label-slate);
}
.dot[data-colour='vermilion'] {
  background: var(--label-vermilion);
}
/* The mirror lays its text out exactly as the text box does, so its tags sit under the words. */
.field {
  position: relative;
  height: 42px;
}
.field textarea,
.mirror {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  font: var(--type-ui-body);
  letter-spacing: normal;
  white-space: pre-wrap;
  overflow-wrap: break-word;
  scrollbar-gutter: stable;
}
.mirror {
  position: absolute;
  inset: 0;
  overflow: hidden;
  color: transparent;
  pointer-events: none;
}
.mirror .tag {
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  /* Widens the tag without moving a letter. */
  box-shadow: 0 0 0 2px var(--sheet-sunken);
  color: transparent;
}
.field textarea {
  position: relative;
  display: block;
  overflow-y: auto;
  outline: 0;
  resize: none;
  background: transparent;
  color: var(--ink);
}
.bubble .tag {
  --tag-fill: var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--tag-fill);
  box-shadow: 0 0 0 2px var(--tag-fill);
}
textarea::placeholder {
  color: var(--ink-faint);
}
/* Shown while the box has the keyboard: at rest the composer keeps its two lines. */
.signs {
  display: none;
  gap: 6px;
}
.composer:has(textarea:focus) .signs {
  display: flex;
}
.signs button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.signs button:disabled {
  opacity: 0.45;
}
.signs b {
  color: var(--ink);
  font-weight: 600;
}
.tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.menu {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 28px;
  white-space: nowrap;
}
.menu:hover {
  background: var(--hover);
  color: var(--ink);
}
.send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--ink);
  color: var(--on-ink);
  flex: none;
}
.send:disabled {
  opacity: 0.4;
}
/* A start's form (picked 2026-11-23): the composer outlined in Shiro's indigo, its name and ways
   out on one row, the box labelled, the other inputs under it, and its verb across the foot. */
.composer.starting {
  box-shadow:
    inset 0 0 0 1.5px var(--ai),
    0 -12px 28px -16px var(--scrim);
}
.start-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.start-title {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.start-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.start-link:disabled {
  opacity: 0.5;
  cursor: default;
}
.start-close {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.start-close:hover {
  background: var(--hover);
  color: var(--ink);
}
.start-label {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: -4px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.start-label .from {
  font: var(--type-ui-meta);
  color: var(--ai);
}
.start-go {
  height: 38px;
  border: 0;
  border-radius: 999px;
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-body-strong);
  cursor: pointer;
}
.start-go:disabled {
  opacity: 0.4;
  cursor: default;
}
.start-link:focus-visible,
.start-close:focus-visible,
.start-go:focus-visible,
.answer:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* Shiro's question: its answers, numbered, above the box. */
.answers {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.answer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.answer:hover {
  border-color: var(--ai);
  background: var(--ai-soft);
  color: var(--ai);
}
.answer-n {
  width: 14px;
  flex: none;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
}
</style>

<style>
.conv-menu {
  width: 340px;
  max-height: 520px;
  overflow: auto;
}
.conv-search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  margin: 2px 2px 4px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-faint);
}
.conv-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
.conv-group {
  padding: 8px 10px 2px;
  font: var(--type-ui-meta);
  font-weight: 600;
  color: var(--ink-faint);
}
.conv-item .conv-text {
  flex: 1;
  gap: 2px;
}
.conv-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.conv-item .conv-line .conv-title {
  flex: 1;
  min-width: 0;
}
.conv-item .conv-text .conv-when {
  flex: none;
  overflow: visible;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.conv-item .conv-text .conv-desc {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* A status reads as the Sees line does: small, quiet, no fill. */
.conv-item .conv-text .conv-status {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.conv-empty {
  margin: 0;
  padding: 8px 10px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.conv-item .conv-text,
.skill-row {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 6px 0;
}
.conv-item .conv-text span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.skill-row small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.conv-rename,
.conv-delete {
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
}
.conv-rename:hover {
  color: var(--ink);
}
.conv-delete:hover {
  color: var(--danger);
}
/* The model menu (picked 2026-11-22, its frame reworked 2026-11-29 as option A): a tinted frame
   holding two sheets in the menu's colour, side by side. On the left the setups as tabs over the
   models by family in two columns; on the right the mode, a card of its own with the same radius
   and inset. Each sheet is rounded all round, so the models never run into the mode. Wider than
   the panel, it runs over the sheet to its left; a narrow window stacks the mode under the
   models. This block is not scoped, so its classes start with model-: a bare .setup-tabs here
   once squeezed Settings › Models' own setup tabs into this strip's shape, cut to a sliver. */
.model-menu {
  --model-strip: color-mix(in srgb, var(--ink) 5%, var(--lift));
  display: grid;
  grid-template-columns: minmax(0, 1fr) 236px;
  grid-template-rows: auto 1fr;
  grid-template-areas:
    'head mode'
    'models mode';
  column-gap: 6px;
  width: min(760px, calc(100 * var(--vw) - 16px));
  padding: 6px;
  border-radius: var(--radius-lg);
  background: var(--model-strip);
}
.model-head {
  grid-area: head;
  display: flex;
  align-items: flex-end;
  gap: 4px;
  min-height: 42px;
  padding: 0 2px 0 0;
}
/* Folder tabs (picked 2026-11-23, T1): the setups sit on the tinted frame; the book's own rises
   from it in the menu's colour, its curved feet running into the models below, one sheet with them.
   The first tab stands flush with the sheet's left edge: chosen, it squares that corner instead of
   curving a foot into the frame. */
.model-setup-tabs {
  display: flex;
  flex: 1;
  align-self: stretch;
  align-items: flex-end;
  gap: 2px;
  min-width: 0;
  padding: 0 var(--radius-md) 0 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.model-setup-tab {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  padding: 7px 14px 9px;
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  font: var(--type-ui-body-strong);
  color: var(--ink-muted);
  white-space: nowrap;
  outline: none;
  cursor: pointer;
}
.model-setup-tab svg {
  color: var(--ink-faint);
}
.model-setup-tab[data-highlighted],
.model-setup-tab:hover {
  color: var(--ink);
  background: color-mix(in srgb, var(--ink) 4%, transparent);
}
.model-setup-tab:focus-visible {
  box-shadow: inset 0 0 0 2px var(--focus);
}
.model-setup-tab[data-state='checked'] {
  color: var(--ink);
  background: var(--lift);
}
.model-setup-tab[data-state='checked']::before,
.model-setup-tab[data-state='checked']::after {
  content: '';
  position: absolute;
  bottom: 0;
  width: var(--radius-md);
  height: var(--radius-md);
  pointer-events: none;
}
.model-setup-tab[data-state='checked']::before {
  left: calc(-1 * var(--radius-md));
  background: radial-gradient(
    circle at 0 0,
    transparent calc(var(--radius-md) - 0.5px),
    var(--lift) var(--radius-md)
  );
}
.model-setup-tab[data-state='checked']::after {
  right: calc(-1 * var(--radius-md));
  background: radial-gradient(
    circle at 100% 0,
    transparent calc(var(--radius-md) - 0.5px),
    var(--lift) var(--radius-md)
  );
}
.model-setup-tab:first-child[data-state='checked']::before {
  display: none;
}
.model-setup-tab[data-disabled] {
  opacity: 0.5;
  cursor: default;
}
/* Search and Add models: quiet marks at the end of the tabs, still menu items for the arrows. */
.model-tool {
  display: inline-flex;
  flex: none;
  align-self: center;
  margin-bottom: 2px;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  color: var(--ink-faint);
  outline: none;
  cursor: pointer;
}
.model-tool[data-highlighted],
.model-tool:hover {
  background: var(--hover);
  color: var(--ink);
}
.model-search {
  display: flex;
  flex: 0 1 220px;
  align-self: center;
  align-items: center;
  gap: 6px;
  min-width: 120px;
  height: 28px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  background: var(--lift);
  color: var(--ink-faint);
}
.model-search input {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  outline: none;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink);
}
.model-col {
  grid-area: models;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 4px 6px 6px;
  border-radius: var(--radius-lg);
  background: var(--lift);
}
.model-menu:has(.model-setup-tab:first-child[data-state='checked']) .model-col {
  border-top-left-radius: 0;
}
/* The mode: a sheet of its own beside the models, from the top of the frame to its foot. */
.mode-col {
  grid-area: mode;
  padding: 12px 8px 8px;
  border-radius: var(--radius-lg);
  background: var(--lift);
}
@media (max-width: 640px) {
  .model-menu {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    grid-template-areas:
      'head'
      'models'
      'mode';
  }
  /* The tabs stay joined to the models; only the mode stands apart. */
  .mode-col {
    margin-top: 6px;
  }
}
.skill-menu {
  width: 320px;
  max-height: 420px;
  overflow: auto;
}
.skill-kind {
  padding: 8px 10px 2px;
  font: var(--type-overline);
  color: var(--ink-faint);
}
.skill-item {
  min-height: 0;
}
.skill-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font: var(--type-ui-body-strong);
}
.skill-where {
  font: var(--type-overline);
  color: var(--ink-faint);
}
.skill-item .skill-row small {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.skill-footer {
  display: flex;
  gap: 2px;
}
.skill-link {
  flex: 1;
  justify-content: center;
  min-height: 0;
  padding: 6px 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.skill-item[data-state='checked']::after {
  flex: none;
  background: var(--ai);
}
</style>
