import type { AgentPlay } from '../cloud/presence'
import {
  answerTask as answerOf,
  applyAll,
  applyOp,
  braveSearch,
  compact,
  deleteConversation,
  editSummary as editSummaryCard,
  KEEP_EXCHANGES,
  fetchPageText,
  downloadFile,
  type FileKinds,
  isLocked as lockedIn,
  limitTask,
  listConversations,
  maxAvailable,
  needsCompaction,
  newConversation,
  profileOf,
  parseSlash,
  readLocks,
  redo as redoTurns,
  revertTaskChange,
  rollbackTask,
  rewindTo,
  runTask,
  runTurn,
  saveConversation,
  searchConversations,
  nameConversation,
  describeConversation,
  needsDescription,
  writerMessages,
  setLock,
  threadText,
  settle,
  settleTasks,
  steerTask,
  undoChangeSet,
  undoLast,
  withQuotes,
  type Book,
  type ChangeSet,
  type Attachment,
  type Conversation,
  type Incoming,
  type ExtraTool,
  type Focus,
  type Quote,
  type Locks,
  type CloudTask,
  type ModelRef,
  type Task,
  type Turn,
  type VoiceNote,
  type LiveEdit,
  type Op,
  OUTLINE_COMMENT_TOOLS,
  suggestOutline,
  isCloudStop,
  type OutlineIdea,
  type OutlineOptions,
  type OutlineReply,
  type StartRecord,
} from '@shiro/ai'
import {
  entryKindsOn,
  newId,
  sceneBeatList,
  type Comment,
  type EntryKind,
  type Passage,
  type StoryIndex,
  type Vault,
  type VaultFs,
  plainMarkdown,
} from '@shiro/core'
import { markdownPlainText } from '@shiro/editor'
import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import { pdfText, shrinkImage } from '../chatUploads'
import { useAiStore } from './ai'
import { useOfflineStore } from './offline'
import { useMediaStore } from './media'
import { useActionsStore } from './actions'
import { useAgentsStore } from './agents'
import { useChatVoiceStore } from './chatVoice'
import { dropRecordings } from '../voice/notes'
import { taskNews, taskPresence } from '../taskPresence'
import { detectLocale } from '../i18n/locale'
import { loadMessages } from '../i18n/messages'
import { useBookmarksStore } from './bookmarks'
import { useAlternativesStore } from './alternatives'
import { useCommentsStore } from './comments'
import { useInboxStore } from './inbox'
import { useNextScenesStore } from './nextScenes'
import { useReportStore } from './report'
import { usePassesStore } from './passes'
import { useConnectorsStore } from './connectors'
import { useInspectorStore } from './inspector'
import { usePluginsStore } from './plugins'
import { useSkillsStore } from './skills'
import { useStoryStore } from './story'
import { useStructuresStore } from './structures'
import { useUiStore } from './ui'
import { useMeaningStore } from './meaning'
import { useMakeSkillStore } from './makeSkill'
import { usePublishStore } from './publish'
import { useWorkspaceStore } from './workspace'
import { agreedLength } from './liveText'
import {
  AGENT_LANDED_MS,
  keepLanded,
  keptLanded,
  landedParts,
  playSteps,
  type Landed,
} from './landedMarks'
import { useOutlineDraftStore, type OutlineSeeds } from './outlineDraft'
import { useSettingUpStore } from './settingUp'
import { checkInBook } from '../onboarding/checklist'

export type Assistant = Extract<Turn, { type: 'assistant' }>

export type { Landed } from './landedMarks'
export { AGENT_LANDED_MS } from './landedMarks'
/** A message sent while Shiro was writing a reply: it waits to be read, and can be taken back. */
export interface Waiting extends Incoming {
  id: string
}
/** A reply that took this long is worth telling a writer who went elsewhere about. */
const TELL_AFTER_MS = 8000

/** How long a landed edit waits for its scene to open, to be marked there. */
const LANDED_MS = 10_000
/**
 * How long an outside agent's edit plays: a quarter second a sentence, from a second and a bit to
 * eighteen seconds for a long scene (as on Shiro Cloud, server agent-presence.ts `playMs`). Six
 * seconds at most left a long scene no time to be seen written.
 */
export function agentPlayMs(text: string) {
  const sentences = text.split(/(?<=[.!?…»”"])\s+|\n\s*\n/).filter((s) => s.trim()).length
  return Math.round(Math.min(18_000, Math.max(1200, sentences * 250)))
}
/** The pace the chat's edits are shown written at (see `setLive`). */
const LIVE_TICK_MS = 40
/** Words a tick at least: about 15 a second. */
const LIVE_MIN_WORDS = 0.6
/** Ticks to catch up on the words still to show, so a long passage does not drag. */
const LIVE_CATCH_UP = 22
/** The finished words stay a moment, caret and all, before they land. */
const LIVE_HOLD_MS = 350

/** What the Write lens lends Shiro: its open scene, unsaved typing, and a reload. */
export interface Writer {
  scene(): string | null
  flush(): Promise<void>
  /** Shiro changed the open scene (or `scene`, one the view holds): reload it, underline `added`. */
  reload(added: string[], scene?: string): Promise<void>
  /** Whether the view holds this scene too (the continuous view holds several). */
  holds?(scene: string): boolean
}

/** With AI's outline could not be asked: no model, or the keychain locked (`setupFailed`). */
export const SETUP_NO_MODEL = 'shiro:no-model'
export const SETUP_LOCKED = 'shiro:locked'
/**
 * AI off, or on in the chat only: With AI's outline is not asked, and the sheet says "Set up with
 * Shiro needs AI" with Turn AI on, as the steps before it do.
 */
export const SETUP_OFF = 'shiro:off'
/** With AI's outline was stopped by the writer before it came. */
export const SETUP_STOPPED = 'shiro:stopped'
/** The outline's call, cancelled by opening another book: the writer did not press Stop. */
export const SETUP_LEFT = 'shiro:left'

/** What an outline is asked with: the brief, its options, and what the chat says back. */
export interface OutlineAsk {
  premise: string
  options: OutlineOptions
  title: string
  reply: (o: OutlineIdea | null) => string
  /** What its cards and section templates write into a kept scene. */
  seeds?: OutlineSeeds
}

/**
 * The Shiro panel's state (AI System sections 2 to 6): the open conversation, what Shiro sees,
 * turns, change sets with Apply, Reject and Undo, rewind, and background scene analysis.
 * Conversations are mutated in place by the engine; `tick` makes each change visible.
 */
export const useShiroStore = defineStore('shiro', () => {
  const workspace = useWorkspaceStore()
  const ai = useAiStore()
  const backend = useBackend()
  const inspector = useInspectorStore()
  const voice = useChatVoiceStore()

  /**
   * A new conversation in the writer's default mode, on the model the conversation it follows
   * (`from`) showed: picking a model in the composer is not undone by starting over. A model Max
   * only lent goes back first; with none picked, the Chat default answers. Max needs a model that
   * can run it: on one that can't, the conversation starts in Auto (Settings locks Max there too).
   */
  function fresh(from?: Conversation): Conversation {
    const model = from ? (from.beforeMax ? from.beforeMax.model : from.model) : null
    const def = ai.refFor('chat', model)
    const mode =
      ai.defaultMode === 'max' && !(def && maxAvailable(profileOf(def.provider, def.modelId)))
        ? 'auto'
        : ai.defaultMode
    const c = newConversation(mode)
    c.model = model
    return c
  }
  const list = shallowRef<Conversation[]>([])
  const conv = shallowRef<Conversation>(fresh())
  /** The folder the chat list was read from: where a chat being left is saved. */
  let listFs: VaultFs | null = null
  const tick = ref(0)
  /**
   * The conversations an ordinary turn is running in. A reply goes on when the writer opens
   * another conversation or starts a new one, and each conversation has its own Stop.
   */
  const active = shallowRef<ReadonlySet<Conversation>>(new Set())
  const stops = new Map<Conversation, AbortController>()
  function setActive(c: Conversation, on: boolean) {
    if (active.value.has(c) === on) return
    const next = new Set(active.value)
    if (on) next.add(c)
    else next.delete(c)
    active.value = next
  }
  /** An ordinary turn is running in the open conversation. */
  const working = computed(() => active.value.has(conv.value))
  /** The conversations Shiro is answering in now, by id, for the list. */
  const replying = computed(() => new Set([...active.value].map((c) => c.id)))
  /** Conversations with a reply the writer has not seen: it ended while another was open. */
  const unread = shallowRef<ReadonlySet<string>>(new Set())
  function setUnread(id: string, on: boolean) {
    if (unread.value.has(id) === on) return
    const next = new Set(unread.value)
    if (on) next.add(id)
    else next.delete(id)
    unread.value = next
  }
  /**
   * Messages sent while a reply was being written, by conversation, in the order sent. Shiro reads
   * them at the reply's next step; with no step left they are the next turn. Until then each can
   * be taken back.
   */
  const queues = shallowRef<ReadonlyMap<string, Waiting[]>>(new Map())
  const queued = computed(() => queues.value.get(conv.value.id) ?? [])
  /** What waits in the open conversation waits for a connection, not for a reply. */
  const heldOffline = computed(
    () =>
      queued.value.length > 0 &&
      !active.value.has(conv.value) &&
      ai.needsConnection('chat', conv.value.model),
  )
  // Back online: questions kept while offline go, conversation by conversation.
  watch(
    () => useOfflineStore().online,
    (on) => {
      if (!on) return
      for (const id of queues.value.keys()) {
        const c = conv.value.id === id ? conv.value : list.value.find((x) => x.id === id)
        if (c && !active.value.has(c) && taskConv.value !== c) void runWaiting(c)
      }
    },
  )
  function setQueue(c: Conversation, q: Waiting[]) {
    const next = new Map(queues.value)
    if (q.length) next.set(c.id, q)
    else next.delete(c.id)
    queues.value = next
  }
  /** Takes what waits in a conversation: read now, each once. */
  function take(c: Conversation): Waiting[] {
    const q = queues.value.get(c.id) ?? []
    if (q.length) setQueue(c, [])
    return q
  }
  /** Messages handed back to the message box (Stop, or the pencil on one): the box takes them. */
  const returned = shallowRef<Waiting[]>([])
  function giveBack(q: Waiting[]) {
    if (q.length) returned.value = [...returned.value, ...q]
  }
  /** The conversation running a Max task in this book: one task per book (AI System section 7). */
  const taskConv = shallowRef<Conversation | null>(null)
  /** Keeps the computer awake while a task runs, and tells a writer who is elsewhere. */
  const presence = taskPresence(backend)
  let taskAbort: AbortController | null = null
  let taskControl: 'pause' | 'stop' | 'finish' | null = null
  const busy = computed(() => working.value || (!!taskConv.value && taskConv.value === conv.value))
  /**
   * Another conversation of this book runs a Max task. This one still answers and makes small
   * changes; a new task waits until that one is done or paused.
   */
  const waiting = computed(() => !!taskConv.value && taskConv.value !== conv.value)
  /** The reply being written, as it streams. */
  const streaming = shallowRef<Assistant | null>(null)
  /** An edit of the manuscript the chat's model is writing now, for the editor to show. */
  const writing = shallowRef<LiveEdit | null>(null)
  /**
   * Edits that landed in scenes in the last moments, newest last: the editor marks them, also when
   * it opens the scene just after.
   */
  const landed = shallowRef<Landed[]>([])
  // An outside agent's changes are kept for the session: a reload marks them again.
  watch(landed, (list) => {
    const id = workspace.currentId
    if (id) keepLanded(id, list)
  })
  watch(
    () => workspace.currentId,
    (id) => {
      if (!id) return
      const had = new Set(landed.value.map((l) => `${l.scene}|${l.at}|${l.new}`))
      const kept = keptLanded(id).filter((l) => !had.has(`${l.scene}|${l.at}|${l.new}`))
      if (kept.length) landed.value = [...kept, ...landed.value]
    },
    { immediate: true },
  )
  /** The outside agent's edit that just played, until it lands. */
  let replayed: { scene: string; by: string; at: number } | null = null

  /**
   * An outside agent's edit, which comes whole: played into the open editor word by word, quickly,
   * as if it were being written, before it lands. Nothing to play without Write open.
   */
  async function replayEdit(e: LiveEdit) {
    if (!writer || active.value.size) return
    // An outside agent's edit: a sentence at a time, as on Shiro Cloud (`playFrom`). A take is
    // not in the book: it is shown being made, never in the text (ShiroWrites).
    if (e.by) {
      await playSentences(e, agentPlayMs(e.text))
      if (!e.take) replayed = { scene: e.scene, by: e.by, at: Date.now() }
      return
    }
    const words = e.text.match(/\s*\S+/g) ?? []
    // A second or so, whatever its length: the agent's call waits for it.
    const total = Math.min(1600, Math.max(400, words.length * 45))
    const steps = Math.max(1, Math.min(words.length, 24))
    const per = Math.ceil(words.length / steps)
    for (let s = 1; s <= steps; s++) {
      writing.value = { ...e, text: words.slice(0, s * per).join('') }
      await new Promise((r) => setTimeout(r, total / steps))
    }
    replayed = { scene: e.scene, by: e.by ?? '', at: Date.now() }
    writing.value = null
  }
  /**
   * Writes an edit in behind its caret a sentence at a time (several at a time in a long scene),
   * over `ms` and no longer: its words land once that time is up.
   */
  async function playSentences(e: LiveEdit, ms: number) {
    const steps = playSteps(e.text, ms)
    const per = ms / steps.length
    for (const text of steps) {
      writing.value = { ...e, text }
      await new Promise((r) => setTimeout(r, per))
    }
    writing.value = null
  }
  /** Adds changes that landed, dropping the ones too old to be marked any more. */
  function addLanded(now: Landed[]) {
    const t = Date.now()
    landed.value = [
      ...landed.value.filter((l) => (l.by ? t - l.at < AGENT_LANDED_MS : t - l.at < LANDED_MS)),
      ...now,
    ]
  }
  /**
   * An outside agent's edit on Shiro Cloud, as the server shares it before it lands
   * (cloud/presence.ts `AgentPlay`): written in behind the agent's caret a sentence at a time, over
   * the time the server gives it; then marked under the agent's name once its words arrive.
   */
  const played = new Set<string>()
  async function playFrom(p: AgentPlay) {
    if (played.has(p.id)) return
    played.add(p.id)
    const e: LiveEdit = {
      scene: p.scene,
      kind: p.kind,
      text: p.text,
      by: p.name,
      ...(p.old !== undefined ? { old: p.old } : {}),
      ...(p.anchor !== undefined ? { anchor: p.anchor } : {}),
      ...(p.position ? { position: p.position } : {}),
      ...(p.full ? { full: true } : {}),
      ...(p.take ? { take: p.take } : {}),
    }
    // A little under the server's time, so the words are all in before they land, whatever the
    // way the play took to get here.
    if (writer && !active.value.size) await playSentences(e, p.ms * 0.85)
    // A take is not in the book: nothing lands in the text.
    if (p.take) return
    // Marked once its words are in the open scene, a paragraph a mark; kept until a scene with
    // them opens.
    addLanded(landedParts(p.scene, p.full ? '' : (p.old ?? ''), p.text, Date.now(), p.name))
  }
  /**
   * The chat's edit as far as the model wrote it. `writing` shows it word by word at a pace the
   * eye can follow, however fast the model is, and an edit waits to land until it has been seen
   * written (`playLive`).
   */
  let liveTarget: LiveEdit | null = null
  let shownLen = 0
  let credit = 0
  let pacer: ReturnType<typeof setInterval> | null = null
  let caughtUp: (() => void)[] = []

  function sameEdit(a: LiveEdit, b: LiveEdit) {
    if (a.scene !== b.scene || a.kind !== b.kind) return false
    // The edit as it lands may quote a little more around the passage, to name one place.
    if (a.kind === 'replace') return (b.old ?? '').includes(a.old ?? '')
    return (a.anchor ?? '') === (b.anchor ?? '') && !!a.full === !!b.full
  }

  function paceTick() {
    const t = liveTarget
    if (!t) return stopPacer()
    if (hidden()) return showAll()
    const text = t.text
    if (shownLen >= text.length) {
      const done = caughtUp
      caughtUp = []
      done.forEach((f) => f())
      return
    }
    const rest = text.slice(shownLen).match(/\s*\S+\s*/g) ?? [text.slice(shownLen)]
    // Words a tick: a steady pace for a short passage, catching up on a long one.
    credit += Math.max(LIVE_MIN_WORDS, rest.length / LIVE_CATCH_UP)
    const n = Math.floor(credit)
    if (n < 1) return
    credit -= n
    shownLen += rest.slice(0, n).join('').length
    writing.value = { ...t, text: text.slice(0, shownLen) }
  }
  function stopPacer() {
    if (pacer) clearInterval(pacer)
    pacer = null
  }
  /**
   * A hidden window (another tab, the app behind others or asleep) slows its timers to one a
   * second or a minute: the words would take that long to play out, and the edit waiting to land
   * after them passed the draft's stall limit. What has come is shown at once instead.
   */
  const hidden = () => typeof document !== 'undefined' && document.hidden
  function showAll() {
    const t = liveTarget
    if (!t) return
    if (shownLen < t.text.length || writing.value?.text !== t.text) {
      shownLen = t.text.length
      writing.value = { ...t }
    }
    const done = caughtUp
    caughtUp = []
    done.forEach((f) => f())
  }
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) showAll()
    })

  /** The edit the model is writing now, or null once it is over (or stopped). */
  function setLive(e: LiveEdit | null) {
    if (!e) {
      liveTarget = null
      shownLen = 0
      credit = 0
      stopPacer()
      writing.value = null
      const done = caughtUp
      caughtUp = []
      done.forEach((f) => f())
      return
    }
    if (liveTarget && sameEdit(liveTarget, e)) {
      // The same edit, its words revised (the model's text tidied, a beat's guards, the final
      // text as it lands): it goes on from where the words still agree, never again from its
      // first word, which read as the draft starting over (2026-12-04).
      // Typography alone is no difference: a quote turned curly goes on from the last word.
      shownLen = agreedLength(liveTarget.text.slice(0, shownLen), e.text)
      // What Shiro does while its caret waits goes with the first word (`waiting`).
      liveTarget = { ...liveTarget, text: e.text, waiting: e.waiting }
      // What is on the page takes the revised words at once, also when there is no more to show.
      const now = e.text.slice(0, shownLen)
      if (
        writing.value &&
        (writing.value.text !== now || (!now && writing.value.waiting !== e.waiting))
      )
        writing.value = { ...liveTarget, text: now }
    } else {
      liveTarget = { ...e }
      shownLen = 0
      credit = 0
      // No word yet: Shiro's caret stands where they will come (the pacer only shows words).
      if (!e.text) writing.value = { ...e }
    }
    if (!pacer) pacer = setInterval(paceTick, LIVE_TICK_MS)
    if (!writing.value) paceTick()
  }

  /**
   * Before the chat's edit lands: shows it written to its last word, if the model was too quick
   * for the eye (or its words came whole), then holds a moment on the finished words.
   */
  function playLive(e: LiveEdit): Promise<void> {
    if (!writer || !e.text.trim()) return Promise.resolve()
    setLive(e)
    return new Promise<void>((res) => {
      // Hidden, nobody watches: no hold either.
      caughtUp.push(() => (hidden() ? res() : setTimeout(res, LIVE_HOLD_MS)))
      if (hidden()) showAll()
    })
  }

  /** The message just sent, with its quotes, until the engine adds it to its conversation. */
  const sending = shallowRef<{ conv: Conversation; text: string; quotes: Quote[] } | null>(null)
  const outgoing = computed(() => (sending.value?.conv === conv.value ? sending.value.text : null))
  const outgoingQuotes = computed(() =>
    sending.value?.conv === conv.value ? sending.value.quotes : [],
  )
  function sent(c: Conversation) {
    if (sending.value?.conv === c) sending.value = null
  }
  const notice = ref<string | null>(null)
  const focus = ref<Focus>({ view: 'none' })
  /** Passages quoted with Ask Shiro, above the message box until the message goes. */
  const quotes = ref<Quote[]>([])
  /** A quote the writer took off: the selection it was is not sent with the view either. */
  let unquoted: string | null = null
  /** Locked scenes, chapters and the book, from `.shiro/locks.json`. */
  const locks = shallowRef<Locks>({ ids: [] })
  const skillStore = useSkillsStore()
  /** Built-in, account library and project skills, the project's first when names clash. */
  const skills = computed(() => skillStore.all)
  let writer: Writer | null = null

  const turns = computed(() => {
    void tick.value
    return [...conv.value.turns]
  })
  function bump() {
    tick.value++
  }

  // ---------------------------------------------------------------- project

  /** The setting up's chat, while the app is open; after, found by its name. */
  let setupConv: string | null = null
  /**
   * With AI's last outline request, to ask it again as it was (Try again on the sheet), and the
   * book it was for: another book never gets this one's premise and cast.
   */
  let lastOutline: {
    book: string | null
    message: string
    outline: OutlineAsk
    title?: string
    stage?: string
  } | null = null
  /** The outline call under way, for its Stop, and cancelled when another book opens. */
  let outlineStop: AbortController | null = null
  /** The outline call the writer pressed Stop on, told from one another book cancelled. */
  let pressed: AbortController | null = null

  watch(
    () => workspace.currentId,
    async (id) => {
      // Another project: what was being answered in this one stops, and nothing waits for it.
      for (const a of stops.values()) a.abort()
      // The outline being written too: its parts are not paid for a book no longer open. What
      // came is kept in that book's own file (`outlineIn`).
      outlineStop?.abort()
      // The setting up's chat and its outline request were the other book's.
      setupConv = null
      lastOutline = null
      queues.value = new Map()
      returned.value = []
      unread.value = new Set()
      sending.value = null
      pauseTask()
      const v = workspace.vault
      // The chat being left gets its description brought up to date, in its own project.
      if (listFs) void describeLeft(conv.value, listFs)
      listFs = null
      list.value = []
      // Each open of a project starts a new chat (docs/new-chat): Resume brings the last one back.
      conv.value = fresh(conv.value)
      locks.value = { ids: [] }
      bump()
      if (!v || !id) return
      const found = await listConversations(v.fs).catch(() => [])
      if (workspace.currentId !== id) return
      list.value = found
      listFs = v.fs
      for (const c of list.value) settleTasks(c.turns)
      bump()
      locks.value = { ...(await readLocks(v)) }
    },
    { immediate: true },
  )

  function book(): Book | null {
    const v = workspace.vault
    if (!v) return null
    const s = workspace.series
    let storyIndex: StoryIndex | undefined
    return {
      vault: v,
      world: workspace.world,
      book: workspace.bookIndex,
      ...(s
        ? {
            series: {
              name: s.file.name,
              total: s.members.filter((m) => m.kind === 'book').length,
            },
          }
        : {}),
      cast: workspace.cast,
      earlier: workspace.earlier,
      structures: { book: useStructuresStore().book, scenes: useStructuresStore().scenes },
      ...(workspace.canvasPrefix ? { canvasPrefix: workspace.canvasPrefix } : {}),
      // Facts as of the open scene (docs/analysis 7.2), over the series' books.
      story: {
        // Every scene of the series, indexed: worked out when something reads it, once.
        get index() {
          return (storyIndex ??= workspace.storyIndexNow())
        },
        types: useStoryStore().types,
        here: () => writer?.scene() ?? workspace.lastScene,
      },
      hooks: {
        flush: async (id) => {
          if (writer?.scene() === id) await writer.flush()
        },
        changed: (id, added, edits) => {
          workspace.touch()
          // With AI's draft landing in its own page: the whole page is Shiro's, nothing to mark.
          const own = !!liveTarget?.quiet && liveTarget.scene === id
          if (edits?.length && !own) {
            const t = Date.now()
            // Just played under an outside agent's name: the mark keeps it.
            const by =
              replayed && replayed.scene === id && t - replayed.at < 3000 ? replayed.by : undefined
            // A paragraph a mark: a whole scene written is hovered and undone a paragraph at a time.
            addLanded(edits.flatMap((e) => landedParts(id, e.old, e.new, t, by || undefined)))
          }
          // Shiro's own marks show what it changed; the underline is for other writes.
          if (writer && (writer.scene() === id || writer.holds?.(id)))
            void writer.reload(edits?.length ? [] : added, id)
          else workspace.textChange++
        },
        typingIn: () => writer?.scene() ?? null,
        // A chapter or scene Shiro added, renamed, moved or took out: the outline's views redraw.
        outlineChanged: () => workspace.touch(),
        worldChanged: () => workspace.touchWorld(),
        commentsChanged: () => void useCommentsStore().load(),
        inboxChanged: () => void useInboxStore().load(),
        passesChanged: () => usePassesStore().changed(),
        openReport: (scope) => {
          useReportStore().starting = { scope }
          return true
        },
        bookmarksChanged: () => void useBookmarksStore().load(),
        canvasChanged: () => workspace.canvasVersion++,
        // The whiteboard on screen, which the whiteboard tool changes when no other is named.
        whiteboard: () => {
          const f = focus.value
          return f.view === 'world' &&
            f.entry &&
            workspace.world?.get(f.entry)?.kind === 'whiteboard'
            ? f.entry
            : null
        },
        alternativesChanged: (id) => void useAlternativesStore().changed(id),
        // The note tool's pin: the note beside the text in Write, as the writer pins one.
        pinNote: (id) => {
          if (workspace.currentId)
            useUiStore().pin(workspace.currentId, id ? { kind: 'doc', id } : null)
        },
        writer: () => backend.cloud?.state.account?.name || 'me',
      },
    }
  }

  function attach(w: Writer | null) {
    writer = w
  }
  /**
   * Another view takes Shiro's changes for a while (With AI's first draft on its sheet): the
   * returned call gives them back to the view before it, if nothing else took them since.
   */
  function lend(w: Writer): () => void {
    const prev = writer
    writer = w
    return () => {
      if (writer === w) writer = prev
    }
  }
  /** Saves what the writer is typing in Write, if anything is waiting. */
  async function flushWriting() {
    await writer?.flush()
  }

  async function persist(c = conv.value, fs = workspace.vault?.fs) {
    if (!fs || !c.turns.length) return
    await saveConversation(fs, c)
    if (fs !== workspace.vault?.fs) return
    const others = list.value.filter((x) => x.id !== c.id)
    list.value = [c, ...others]
  }

  // ---------------------------------------------------------------- conversations

  /**
   * The writer leaves a conversation Shiro is still answering in: the reply goes on, and the
   * conversation is in the list from now, so they can come back to it.
   */
  function leave() {
    const c = conv.value
    if ((active.value.has(c) || taskConv.value === c) && !list.value.includes(c))
      list.value = [c, ...list.value]
  }
  function startNew() {
    leave()
    voice.stop()
    if (listFs) void describeLeft(conv.value, listFs)
    conv.value = fresh(conv.value)
    notice.value = null
    bump()
  }
  function open(id: string) {
    const c = list.value.find((x) => x.id === id)
    if (!c) return
    leave()
    voice.stop()
    if (listFs && c !== conv.value) void describeLeft(conv.value, listFs)
    conv.value = c
    setUnread(id, false)
    notice.value = null
    bump()
  }
  /**
   * The chat Resume opens in a new chat (docs/new-chat, section 4): the one whose Max task is
   * waiting to go on, else the most recent one.
   */
  const resumeTarget = computed<Conversation | null>(() => {
    void tick.value
    const others = chats.value.filter((c) => c.id !== conv.value.id && c.turns.length)
    const waits = (c: Conversation) => {
      const task = c.turns.findLast((t) => t.type === 'assistant' && t.task)
      const s = task?.type === 'assistant' ? task.task?.state : undefined
      return s === 'paused' || s === 'waiting'
    }
    return others.find(waits) ?? others[0] ?? null
  })
  /**
   * The chat the writer leaves gets a new description when it moved on since the last one. Its
   * date stays: describing it is not new activity, so it keeps its place in the list.
   */
  async function describeLeft(c: Conversation, fs: VaultFs) {
    // A chat Shiro is still answering in is described the next time it is left, once settled.
    if (ai.disabled || active.value.has(c) || !needsDescription(c)) return
    const m = await ai.handle('titles')
    if (!m) return
    const d = await describeConversation(m, c).catch(() => null)
    if (!d) return
    c.description = d
    c.describedAt = writerMessages(c)
    bump()
    await saveConversation(fs, c, { touch: false }).catch(() => {})
  }
  /** The writer names a conversation: Shiro never retitles it after. Empty puts back none. */
  async function rename(id: string, title: string) {
    const c = conv.value.id === id ? conv.value : list.value.find((x) => x.id === id)
    if (!c) return
    const t = title.replace(/\s+/g, ' ').trim()
    if (t === c.title) return
    c.title = t
    c.named = !!t
    c.updatedAt = new Date().toISOString()
    bump()
    await persist(c).catch(() => {})
  }
  /**
   * After the writer's first message, the titles model names the conversation, unless the writer
   * already did; with no model the first message, cut short, stays its title.
   */
  async function autoTitle(c: Conversation) {
    if (c.kind === 'comment' || c.kind === 'setup' || ai.disabled) return
    if (writerMessages(c) !== 1) return
    const provisional = c.title
    const m = await ai.handle('titles')
    if (!m) return
    // One call names and describes it; a name the writer gave stays, the description is written.
    const named = await nameConversation(m, c).catch(() => null)
    if (!named) return
    let changed = false
    // The writer renamed it, or it moved on, while the model was answering.
    if (named.title && !c.named && c.title === provisional) {
      c.title = named.title
      changed = true
    }
    if (named.description && !c.description) {
      c.description = named.description
      c.describedAt = writerMessages(c)
      changed = true
    }
    if (!changed) return
    bump()
    await persist(c).catch(() => {})
  }
  /** A conversation the writer removes takes its reply and what waited for it along. */
  function end(id: string) {
    const c = conv.value.id === id ? conv.value : list.value.find((x) => x.id === id)
    if (!c) return
    setQueue(c, [])
    setUnread(id, false)
    stops.get(c)?.abort()
  }
  /** The recordings of a conversation's voice messages, kept on this device. */
  const recordingsIn = (c: Conversation) =>
    c.turns.flatMap((t) => (t.type === 'user' && t.voice ? [t.voice.id] : []))
  async function remove(id: string) {
    const v = workspace.vault
    end(id)
    const gone = conv.value.id === id ? conv.value : list.value.find((c) => c.id === id)
    if (gone) void dropRecordings(recordingsIn(gone))
    if (v) await deleteConversation(v.fs, id)
    list.value = list.value.filter((c) => c.id !== id)
    if (conv.value.id === id) startNew()
  }
  /**
   * Takes a conversation off the list at once and deletes it for good a little later, so the
   * notice's Undo can put it back (docs/design/README.md, "Removing, deleting"). Returns the undo.
   */
  function removeSoon(id: string, ms = 10_000): () => void {
    const at = list.value.findIndex((c) => c.id === id)
    if (at < 0) return () => {}
    const entry = list.value[at]!
    end(id)
    list.value = list.value.filter((c) => c.id !== id)
    if (conv.value.id === id) startNew()
    const timer = setTimeout(() => {
      void dropRecordings(recordingsIn(entry))
      void remove(id)
    }, ms)
    return () => {
      clearTimeout(timer)
      if (list.value.some((c) => c.id === id)) return
      const next = [...list.value]
      next.splice(Math.min(at, next.length), 0, entry)
      list.value = next
    }
  }
  function search(q: string) {
    return searchConversations(
      list.value.filter((c) => c.kind !== 'comment' && c.kind !== 'setup'),
      q,
    )
  }

  function setMode(m: 'manual' | 'auto' | 'max') {
    // Switching out of Max finishes the current item, then the task stops.
    if (m !== 'max' && taskConv.value === conv.value) taskControl = 'finish'
    // Max lent the conversation a stronger model: leaving Max gives the old one back.
    const back = conv.value.beforeMax
    if (m !== 'max' && back) {
      conv.value.model = back.model
      delete conv.value.beforeMax
    }
    conv.value.mode = m
    if (m !== 'max') ai.defaultMode = m
    bump()
  }
  function setModel(r: ModelRef | null) {
    conv.value.model = r
    // A model the writer picks stays, whatever the mode.
    delete conv.value.beforeMax
    bump()
  }
  /** Max on `r`, a model that can run it, until the writer leaves Max. */
  function maxWith(r: ModelRef) {
    const before = conv.value.beforeMax ?? { model: conv.value.model }
    setModel(r)
    conv.value.beforeMax = before
    setMode('max')
  }
  function setViewOff(off: boolean) {
    conv.value.viewOff = off
    bump()
  }
  function toggleSkill(name: string) {
    const s = conv.value.skills
    conv.value.skills = s.includes(name) ? s.filter((x) => x !== name) : [...s, name]
    bump()
  }
  function pin(item: Conversation['pinned'][number]) {
    if (!conv.value.pinned.some((p) => p.id === item.id)) conv.value.pinned.push(item)
    bump()
  }
  function unpin(id: string) {
    conv.value.pinned = conv.value.pinned.filter((p) => p.id !== id)
    bump()
  }

  /** Ask Shiro on a selection: the selected words go above the message box as a quote. */
  function quoteSelection() {
    const f = focus.value
    const text = f.view === 'write' ? f.selection?.trim() : ''
    if (f.view !== 'write' || !text) return
    unquoted = null
    if (quotes.value.some((q) => q.text === text && q.scene === f.scene)) return
    const label = workspace.vault?.node(f.scene)?.title
    quotes.value = [...quotes.value, { text, scene: f.scene, ...(label ? { label } : {}) }]
  }
  /** Words picked in one of Shiro's replies go above the message box too, to ask about them. */
  function quoteReply(text: string) {
    const words = text.trim()
    if (!words || quotes.value.some((q) => q.reply && q.text === words)) return
    quotes.value = [...quotes.value, { text: words, reply: true }]
  }
  function unquote(i: number) {
    const q = quotes.value[i]
    if (!q) return
    quotes.value = quotes.value.filter((_, j) => j !== i)
    unquoted = q.text
  }
  /**
   * What Shiro sees with this message: the view, less a selection already quoted (sent once, as
   * the quote) or one the writer took off the message.
   */
  function sentFocus(quoted: Quote[] | undefined): Focus {
    const f = focus.value
    if (f.view !== 'write' || !f.selection) return f
    const sel = f.selection.trim()
    if (sel !== unquoted && !quoted?.some((q) => q.text === sel)) return f
    return {
      view: 'write',
      scene: f.scene,
      ...(f.cursorBefore !== undefined ? { cursorBefore: f.cursorBefore } : {}),
    }
  }
  /** Leaves a World entry out of this conversation's context, or puts it back. */
  function exclude(id: string, out = true) {
    const ex = (conv.value.excluded ?? []).filter((x) => x !== id)
    conv.value.excluded = out ? [...ex, id] : ex
    if (out) conv.value.pinned = conv.value.pinned.filter((p) => p.id !== id)
    bump()
  }

  /**
   * A chat run for the context inspector: the reply it writes, Send again on it, and the World
   * entries its writer's message took along.
   */
  function inspect(rid: string, c: Conversation) {
    inspector.start('chat', '', { id: rid, conversation: c.id, about: c.title })
    const fill = () => {
      const user = c.turns.findLast((t) => t.type === 'user')
      if (user?.type !== 'user') return
      inspector.update(rid, {
        title: user.text.slice(0, 60),
        about: c.title,
        world: user.sees
          .filter((s) => s.kind === 'entry')
          .map((s) => ({
            id: s.id,
            name: s.label,
            why: s.why ?? 'named',
            mentions: s.mentions ?? 0,
          })),
        docs: user.sees
          .filter((s) => (s.kind === 'scene' || s.kind === 'note') && s.why === 'always')
          .map((s) => ({ id: s.id, name: s.label, why: 'always' as const, mentions: 0 })),
      })
    }
    return {
      onUpdate: (t: Assistant) => {
        if (inspector.get(rid)?.turn) return
        inspector.update(rid, { turn: t.id, again: () => void tryAgain(t.id) })
        fill()
      },
      done: fill,
    }
  }

  /** The model for the Chat task, this conversation's choice first. */
  const chatRef = computed(() => {
    void tick.value
    return ai.refFor('chat', conv.value.model)
  })
  /**
   * The model for the writing task. A chat on this computer does not open the keychain for it: the
   * writer picked a model that needs no key, and the chat's own model writes instead.
   */
  function writerFor(chat?: ModelRef | null, run?: string, cloudTask?: CloudTask) {
    const quiet = ai.refFor('chat', chat)?.route === 'local'
    return ai.handle('chat-edits', null, cloudTask, run, { quiet })
  }
  // A notice about one model says nothing about the next one.
  watch(
    () => (chatRef.value ? `${chatRef.value.provider}/${chatRef.value.modelId}` : ''),
    () => {
      if (notice.value === 'noModel' || notice.value === 'locked') notice.value = null
    },
  )
  /** Whether the chat model can run Max: an Agent model whose profile allows long tasks. */
  const maxOk = computed(() => {
    const r = chatRef.value
    return !!r && maxAvailable(profileOf(r.provider, r.modelId))
  })
  /** The newest task in a conversation. */
  function taskOf(c: Conversation): { turn: string; task: Task } | null {
    for (let i = c.turns.length - 1; i >= 0; i--) {
      const t = c.turns[i]!
      if (t.type === 'assistant' && t.task) return { turn: t.id, task: t.task }
    }
    return null
  }
  /** The newest task in the open conversation. */
  const task = computed<{ turn: string; task: Task } | null>(() => {
    void tick.value
    return taskOf(conv.value)
  })

  // ---------------------------------------------------------------- turns

  type Opts = Partial<Parameters<typeof runTurn>[0]>

  /** A message as its turn in a conversation, when the engine is not the one adding it. */
  function said(m: Incoming): Extract<Turn, { type: 'user' }> {
    return {
      type: 'user',
      id: newId(),
      text: m.text,
      at: new Date().toISOString(),
      sees: [],
      ...(m.files?.length ? { files: m.files } : {}),
      ...(m.quotes?.length ? { quotes: m.quotes } : {}),
      ...(m.spoken ? { spoken: true as const } : {}),
      ...(m.voice ? { voice: m.voice } : {}),
    }
  }

  /**
   * A reply to a message the writer spoke is read aloud as it is written (Settings › Editor ›
   * Read aloud), in the conversation they are looking at. A typed message is answered in silence.
   */
  const heard = new Set<string>()
  function speakIfSpokenTo(c: Conversation, t: Assistant) {
    if (heard.has(t.id)) return
    heard.add(t.id)
    if (!useUiStore().speech.replies || c !== conv.value) return
    const at = c.turns.findIndex((x) => x.id === t.id)
    const before = c.turns.slice(0, at).findLast((x) => x.type === 'user')
    if (before?.type !== 'user' || !before.spoken) return
    voice.follow({
      id: t.id,
      text: () => {
        const now = c.turns.find((x) => x.id === t.id)
        return now?.type === 'assistant' ? now.text : ''
      },
      // Still being written while it is the last turn of a conversation Shiro answers in.
      done: () => !(active.value.has(c) && c.turns[c.turns.length - 1]?.id === t.id),
    })
  }

  async function run(text: string, opts: Opts = {}, c = conv.value) {
    const b = book()
    if (!b || ai.disabled) return
    // A task runs here: what the writer says is read at its next step, without stopping it.
    const tk = taskOf(c)
    if (taskConv.value === c && tk?.task.state === 'running')
      return steer(c, tk.task, { ...opts, text })
    // Shiro is writing a reply here: the message waits to be read at its next step.
    if (active.value.has(c) || taskConv.value === c) return wait(c, { ...opts, text })
    // Offline, on a model that needs Shiro Cloud or a provider: the question is kept and goes by
    // itself once the app is back online (the one rule for what needs a connection).
    if (ai.needsConnection('chat', c.model)) return wait(c, { ...opts, text })
    // The writer speaks again: Shiro stops reading the reply before.
    voice.stop()
    // The message shows at once, before the model is ready; the engine's own turn replaces it.
    sending.value = { conv: c, text, quotes: opts.quotes ?? [] }
    try {
      return await runNow(b, c, text, { focus: sentFocus(opts.quotes), ...opts })
    } finally {
      sent(c)
    }
  }

  /** A message sent while a reply is being written: it waits in its conversation. */
  function wait(c: Conversation, m: Incoming) {
    if (!m.text.trim()) return
    setQueue(c, [
      ...(queues.value.get(c.id) ?? []),
      {
        id: newId(),
        text: m.text,
        ...(m.files?.length ? { files: m.files } : {}),
        ...(m.quotes?.length ? { quotes: m.quotes } : {}),
        ...(m.spoken ? { spoken: true } : {}),
        ...(m.voice ? { voice: m.voice } : {}),
      },
    ])
  }
  /** Takes one waiting message back out, to change it or drop it. */
  function unqueue(id: string, c = conv.value): Waiting | null {
    const q = queues.value.get(c.id) ?? []
    const m = q.find((x) => x.id === id) ?? null
    if (m)
      setQueue(
        c,
        q.filter((x) => x.id !== id),
      )
    return m
  }
  /** The pencil on a waiting message: it goes back to the message box. */
  function editQueued(id: string) {
    const m = unqueue(id)
    if (m) giveBack([m])
  }
  /**
   * A reply ended with messages still waiting: they are the next turn. The earlier ones join the
   * conversation as they are and the last one is sent, so the model answers them all at once.
   */
  async function runWaiting(c: Conversation, fs = workspace.vault?.fs) {
    if (!queues.value.has(c.id)) return
    // The project closed meanwhile, or Shiro was turned off: nothing is sent behind the writer.
    if (fs !== workspace.vault?.fs || ai.disabled) return void setQueue(c, [])
    const q = take(c)
    const last = q.pop()
    if (!last) return
    for (const m of q) c.turns.push(said(m))
    bump()
    await run(
      last.text,
      {
        ...(last.files?.length ? { files: last.files } : {}),
        ...(last.quotes?.length ? { quotes: last.quotes } : {}),
        ...(last.spoken ? { spoken: true } : {}),
        ...(last.voice ? { voice: last.voice } : {}),
      },
      c,
    )
    // With no model to answer, it goes back to the message box rather than vanish.
    if (c === conv.value && (notice.value === 'noModel' || notice.value === 'locked'))
      giveBack([last])
  }

  /** A message to a running task: kept in the conversation and read at the task's next step. */
  async function steer(c: Conversation, tk: Task, m: Incoming) {
    if (!m.text.trim()) return
    c.turns.push(said(m))
    steerTask(tk, withQuotes(m.text, m.quotes))
    bump()
    await persist(c).catch(() => {})
  }

  async function runNow(b: Book, c: Conversation, text: string, opts: Opts) {
    // One task per book: while one runs in another conversation, this one still answers and
    // makes small changes, and a new task waits its turn.
    const elsewhere = !!taskConv.value && taskConv.value !== c
    if (c.mode === 'max' && maxOk.value && !elsewhere) {
      // A message to a paused task changes what it does next, then the task resumes: the
      // answer to its question when it asked one, a change to the work shown at a gate, or a
      // word for its next step.
      const tk = taskOf(c)
      if (tk && tk.task.state === 'paused') {
        c.turns.push(said({ ...opts, text }))
        if (tk.task.question) return answerTask(tk.turn, withQuotes(text, opts.quotes))
        steerTask(tk.task, withQuotes(text, opts.quotes))
        return startTask(tk.turn)
      }
      return runMax(text, opts, c)
    }
    const rid = newId()
    const fs = workspace.vault?.fs
    const started = Date.now()
    // Busy from the moment the message goes: loading a local model can take a while.
    setActive(c, true)
    let model: Awaited<ReturnType<typeof ai.handle>> = null
    let writerModel: Awaited<ReturnType<typeof ai.handle>> = null
    try {
      model = await ai.handle('chat', c.model, undefined, rid)
      if (model) writerModel = (await writerFor(c.model, rid)) ?? model
    } finally {
      if (!model) setActive(c, false)
    }
    if (!model || !writerModel) {
      if (c === conv.value) notice.value = ai.locked ? 'locked' : 'noModel'
      return
    }
    if (c === conv.value) notice.value = null
    const abort = new AbortController()
    stops.set(c, abort)
    const seen = inspect(rid, c)
    let last: Assistant | undefined
    try {
      last = await runTurn({
        model,
        writer: writerModel,
        book: b,
        conversation: c,
        text,
        focus: focus.value,
        locale:
          (workspace.vault?.project.language as
            'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' | undefined) ?? 'en',
        skills: skills.value,
        active: skills.value.filter((s) => c.skills.includes(s.name)),
        guards: ai.guards,
        // The outline it proposes waits on the Board, said to come from this conversation.
        services: { ...(await services()), outline: useOutlineDraftStore().host(c.id) },
        ...(backend.cloud?.state.account?.name ? { author: backend.cloud.state.account.name } : {}),
        signal: abort.signal,
        // What the writer sends meanwhile is read at the reply's next step.
        incoming: () => take(c),
        onUpdate: (t) => {
          sent(c)
          if (c === conv.value) streaming.value = markRaw(t)
          speakIfSpokenTo(c, t)
          seen.onUpdate(t)
          bump()
        },
        onLive: (e) => setLive(e),
        replay: playLive,
        ...(elsewhere ? { taskElsewhere: true } : {}),
        ...opts,
      })
      seen.done()
      await analyzeFromChat(c)
    } finally {
      setActive(c, false)
      if (stops.get(c) === abort) stops.delete(c)
      if (c === conv.value) streaming.value = null
      setLive(null)
      bump()
      await persist(c, fs).catch(() => {})
    }
    // The reply ended with the writer elsewhere: the conversation says so in the list, and the
    // system tells a writer who left the app during a long one.
    if (fs === workspace.vault?.fs && !abort.signal.aborted) {
      if (c !== conv.value) setUnread(c.id, true)
      if (Date.now() - started > TELL_AFTER_MS) {
        const lang = useUiStore().locale ?? detectLocale()
        const body = (last?.text || last?.changes?.title || c.title).slice(0, 140)
        void loadMessages(lang).then((m) => presence.tell(m.shiro.replied, body))
      }
    }
    // Shiro Cloud stopped it (pick 1A): the question waits and runs by itself once the writer
    // goes on from the credit card.
    if (
      last?.stopped &&
      fs === workspace.vault?.fs &&
      !abort.signal.aborted &&
      last.stopped !== 'paused'
    ) {
      const id = last.id
      ai.waitFor({ what: 'question', turn: id, resume: () => resumeStopped(c, id) })
    }
    void autoTitle(c)
    if (needsCompaction(c, model.profile, model.route === 'local')) void compactQuietly(model, c)
    // What the writer sent meanwhile and no step read is the next turn.
    void runWaiting(c, fs)
  }

  /**
   * Condenses a long conversation once a reply is done, without holding the message box: the
   * writer can go on, and the last exchange stays word for word. A failure only means it is tried
   * again after the next reply.
   */
  const compacting = new Set<string>()
  async function compactQuietly(
    m: NonNullable<Awaited<ReturnType<typeof ai.handle>>>,
    c: Conversation,
  ) {
    // Saved where it was made, even if the writer opened another project meanwhile.
    const fs = workspace.vault?.fs
    if (!fs || compacting.has(c.id)) return
    compacting.add(c.id)
    try {
      if (!(await compact(m, c, '', locale(), undefined, { keepRecent: KEEP_EXCHANGES }))) return
      bump()
      await persist(c, fs).catch(() => {})
    } catch {
      // Left as it is: the next reply tries again.
    } finally {
      compacting.delete(c.id)
    }
  }

  /** The writer corrects what Shiro remembers of the earlier turns. */
  async function editSummary(turnId: string, text: string) {
    const c = ownerOf(turnId)
    if (!editSummaryCard(c, turnId, text)) return
    bump()
    await persist(c)
  }

  // ---------------------------------------------------------------- Max tasks

  /** Runs a Max request or resumes a task, holding the book until it ends. */
  async function withTask(
    fn: (input: {
      model: NonNullable<Awaited<ReturnType<typeof ai.handle>>>
      writer: NonNullable<Awaited<ReturnType<typeof ai.handle>>>
      book: Book
      signal: AbortSignal
      control: () => 'pause' | 'stop' | 'finish' | null
      onUpdate: (t: Assistant) => void
      replay: (e: LiveEdit) => Promise<void>
      onLive: (e: LiveEdit | null) => void
      helper?: NonNullable<Awaited<ReturnType<typeof ai.handle>>>
    }) => Promise<unknown>,
    c = conv.value,
  ) {
    const b = book()
    const fs = workspace.vault?.fs
    if (!b || !fs || taskConv.value || active.value.has(c) || ai.disabled) return
    // Max on Shiro Cloud meters as `max`, so past the allowance it asks before using credits.
    const rid = newId()
    const model = await ai.handle('chat', c.model, 'max', rid)
    if (!model) {
      if (c === conv.value) notice.value = ai.locked ? 'locked' : 'noModel'
      return
    }
    const writerModel = (await writerFor(c.model, rid, 'max')) ?? model
    // A small model for a task's mechanical helpers, when the writer has one that uses tools.
    const small = await ai.handle('helpers', null, 'max', rid, { quiet: true }).catch(() => null)
    const helper = small && small.profile.harness === 'agent' ? small : null
    const seen = inspect(rid, c)
    notice.value = null
    taskConv.value = c
    taskControl = null
    taskAbort = new AbortController()
    void presence.awake(true)
    let saved = 0
    try {
      await fn({
        model,
        writer: writerModel,
        book: b,
        signal: taskAbort.signal,
        control: () => taskControl,
        replay: playLive,
        // A small change made at once shows in the page as it is written, as in Auto.
        onLive: (e) => setLive(e),
        ...(helper ? { helper } : {}),
        onUpdate: (t) => {
          // Another conversation may be open, with its own message on the way.
          sent(c)
          if (c === conv.value) streaming.value = markRaw(t)
          // The task started with messages waiting: they are words for its next step.
          if (t.task?.state === 'running' && queues.value.has(c.id))
            for (const m of take(c)) void steer(c, t.task, m)
          seen.onUpdate(t)
          bump()
          // Keep the task on disk as it goes, so a closed app finds it paused.
          if (Date.now() - saved > 3000) {
            saved = Date.now()
            void persist(c, fs).catch(() => {})
          }
        },
      })
      seen.done()
    } finally {
      taskConv.value = null
      taskAbort = null
      taskControl = null
      void presence.awake(false)
      // The task needs the writer, or is done, and they are elsewhere: the system tells them.
      const last = c.turns.findLast((t) => t.type === 'assistant' && t.task)
      const news = last?.type === 'assistant' && last.task ? taskNews(last.task) : null
      if (news) {
        const lang = useUiStore().locale ?? detectLocale()
        void loadMessages(lang).then((m) => presence.tell(m.shiro.task.notify[news.key], news.body))
      }
      if (c === conv.value) streaming.value = null
      setLive(null)
      bump()
      await persist(c, fs).catch(() => {})
    }
    void autoTitle(c)
    // What waited and was not read (a question, a stop, the task's end) is the next message.
    void runWaiting(c, fs)
  }

  async function runMax(text: string, opts: Opts, c = conv.value) {
    const svc = await services()
    await withTask(
      (x) =>
        runTurn({
          ...x,
          conversation: c,
          text,
          focus: focus.value,
          locale: locale(),
          skills: skills.value,
          active: skills.value.filter((s) => c.skills.includes(s.name)),
          guards: ai.guards,
          services: svc,
          // The opening reads what the writer adds before there is a task.
          incoming: () => take(c),
          ...opts,
        }),
      c,
    )
  }

  function locale(): 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' {
    return (
      (workspace.vault?.project.language as 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' | undefined) ??
      'en'
    )
  }

  /** Start a plan that waited for the writer's OK, or resume a paused task. */
  async function startTask(turnId: string) {
    const t = turnOf(turnId)
    if (!t?.task || t.task.state === 'running' || t.task.state === 'done') return
    const c = ownerOf(turnId)
    // A browser asks once whether it may tell the writer when the task needs them.
    void presence.allow()
    const svc = await services()
    t.stopped = undefined
    await withTask(
      (x) =>
        runTask({
          ...x,
          conversation: c,
          turn: t,
          focus: focus.value,
          locale: locale(),
          skills: skills.value,
          active: skills.value.filter((s) => c.skills.includes(s.name)),
          guards: ai.guards,
          services: svc,
        }),
      c,
    )
  }
  /** Pause: the current step ends and the task waits for Resume. */
  function pauseTask() {
    if (!taskConv.value) return
    taskControl = 'pause'
    taskAbort?.abort()
  }
  async function stopTask(turnId?: string) {
    if (taskConv.value && (!turnId || taskConv.value === conv.value)) {
      taskControl = 'stop'
      taskAbort?.abort()
      return
    }
    const t = turnId ? turnOf(turnId)?.task : undefined
    if (!t || t.state === 'done') return
    t.state = 'stopped'
    t.endedAt = new Date().toISOString()
    bump()
    await persist()
  }
  async function answerTask(turnId: string, option: string) {
    const t = turnOf(turnId)?.task
    if (!t?.question) return
    answerOf(t, option)
    bump()
    // "Stop the task" on an item that would not finish ends it here.
    if (t.state === 'stopped') return persist()
    await startTask(turnId)
  }
  /** The writer's own spending limit for a task, in its unit; null lifts it. */
  async function setTaskLimit(turnId: string, limit: number | null) {
    const t = turnOf(turnId)?.task
    if (!t || t.state === 'done') return
    limitTask(t, limit !== null && limit > 0 ? limit : null)
    bump()
    await persist()
  }
  /** Edits to a plan before it starts: change, remove or add a checklist item. */
  async function editPlan(
    turnId: string,
    change: { item?: string; text?: string; remove?: boolean; add?: string },
  ) {
    const t = turnOf(turnId)?.task
    if (!t || (t.state !== 'waiting' && t.state !== 'paused')) return
    if (change.add?.trim())
      t.items.push({
        id: newId(),
        text: change.add.trim(),
        state: 'todo',
        changes: [],
        receipts: [],
      })
    const it = t.items.find((x) => x.id === change.item)
    if (it && it.state === 'todo') {
      if (change.remove) t.items = t.items.filter((x) => x !== it)
      else if (change.text?.trim()) it.text = change.text.trim()
    }
    bump()
    await persist()
  }
  async function keepTask(turnId: string) {
    const t = turnOf(turnId)?.task
    if (!t) return
    t.kept = true
    bump()
    await persist()
  }
  async function revertTask(turnId: string, csId: string) {
    const b = book()
    const t = turnOf(turnId)?.task
    if (!b || !t) return
    const r = await revertTaskChange(b, t, csId)
    notice.value = r.kept ? `kept:${r.kept}` : null
    bump()
    await persist()
  }
  async function rollback(turnId: string, itemId: string) {
    const b = book()
    const t = turnOf(turnId)?.task
    if (!b || !t || taskConv.value === conv.value) return
    const r = await rollbackTask(b, t, itemId)
    notice.value = r.kept ? `kept:${r.kept}` : null
    bump()
    await persist()
  }
  // The writer agreed to use credits: a task that paused for them goes on.
  watch(
    () => ai.creditsOk,
    (yes) => {
      const t = task.value
      if (yes && t?.task.state === 'paused' && t.task.waitingFor === 'credits')
        void startTask(t.turn)
    },
  )

  /** Words put in the composer for the writer to finish ("Draw a diagram here of "). */
  const prefill = ref<string | null>(null)

  async function services() {
    // Never asks: with the keychain locked, this turn has no web search.
    const brave = await backend.secrets?.get('brave', { ask: false }).catch(() => null)
    const f = backend.fetch ?? globalThis.fetch.bind(globalThis)
    // The book's beta reads, through the writer's Shiro Cloud account (the beta_reads tool).
    const beta = useCommentsStore().betaReads()
    return {
      ...(brave ? { webSearch: (q: string) => braveSearch(q, brave, f) } : {}),
      fetchPage: (url: string) => fetchPageText(url, f),
      // A file from a link the writer gives, for the media tool's import.
      fetchFile: (url: string, name?: string, kinds?: FileKinds) =>
        downloadFile(url, f, name, kinds),
      searchConversations: async (q: string) =>
        searchConversations(
          list.value.filter((c) => c.id !== conv.value.id),
          q,
        ),
      // Search by meaning with the book's index (docs/search, section 6.2).
      searchMeaning: async (q: string, keep: (p: Passage) => boolean) => {
        const r = await useMeaningStore().search(q, keep)
        if (!r.byMeaning) throw new Error('No search model')
        return r.hits
      },
      // Plugins' tools and variables, and connectors' tools (plugins spec sections 6.3 and 8).
      // The app's own tools (the book's file, snapshots, goals, publishing details), as an
      // outside agent has them over MCP.
      appTools: useAgentsStore().chatTools(),
      renamed: (title: string) => useAgentsStore().renamed(title),
      // The skill tool writes the writer's skills to their library, as Settings › Skills does.
      ...skillStore.agentWrites,
      // The book tool reads and changes the book's AI Setup (docs/ai/setups.md).
      setups: {
        list: () =>
          ai.setups.map((s) => ({
            id: s.id,
            kind: s.kind,
            name: s.name || s.kind.charAt(0).toUpperCase() + s.kind.slice(1),
          })),
        current: () => ai.activeSetup?.id ?? null,
        use: (id: string) => ai.useSetup(id),
      },
      extraTools: [
        ...useActionsStore().chatTools(),
        ...usePublishStore().chatTools(),
        ...useMakeSkillStore().chatTools(),
        ...usePluginsStore().chatTools(),
        ...(await useConnectorsStore().chatTools()),
      ],
      approveTool: (t: ExtraTool, input: unknown) => useConnectorsStore().approve(t, input),
      pluginVariables: () => usePluginsStore().allVariables(),
      pdfText,
      shrinkImage,
      images: useMediaStore().imageService(() => workspace.world?.fs ?? null),
      ...(beta ? { betaReads: beta } : {}),
      // The writer's own inbox on Shiro Cloud, as the inbox tool's Unsorted.
      personalInbox: async () => useInboxStore().personalFs ?? null,
      // The book's script project, for the adapt tool (docs/script, "Adapt").
      scripts: workspace.scriptProjects(),
    }
  }

  /**
   * The words in the message box were dictated: the message that takes them is a spoken one. The
   * box sets it as words are heard, and sending (or emptying the box) clears it.
   */
  const dictated = ref(false)

  /**
   * The composer: plain text with any files the writer added, or a slash command. A message the
   * writer spoke says so (`said`): dictated into the box, or a voice message with its recording.
   */
  async function send(
    text: string,
    files: Attachment[] = [],
    said: { spoken?: boolean; voice?: VoiceNote } = {},
  ) {
    const spoken = said.spoken || !!said.voice || dictated.value
    dictated.value = false
    // While a task runs here every message is a word for it: /undo or /new would pull the
    // conversation from under the task.
    const slash = steering.value ? null : parseSlash(text)
    if (!slash) {
      checkInBook('ask')
      const q = quotes.value
      quotes.value = []
      unquoted = null
      await run(text, {
        ...(files.length ? { files } : {}),
        ...(q.length ? { quotes: q } : {}),
        ...(spoken ? { spoken: true } : {}),
        ...(said.voice ? { voice: said.voice } : {}),
      })
      // With no model to answer, the quotes stay with the words the panel puts back.
      if ((notice.value === 'noModel' || notice.value === 'locked') && !quotes.value.length)
        quotes.value = q
      return
    }
    switch (slash.action) {
      case 'new':
        return startNew()
      case 'undo':
        return undo()
      case 'redo':
        return redo()
      case 'compact': {
        const m = await ai.handle('chat', conv.value.model)
        if (!m) {
          notice.value = ai.locked ? 'locked' : 'noModel'
          return
        }
        const c = conv.value
        setActive(c, true)
        try {
          const done = await compact(m, c, slash.rest, locale())
          if (!done && c === conv.value) notice.value = 'compactFailed'
        } finally {
          setActive(c, false)
          bump()
          await persist(c)
          void runWaiting(c)
        }
        return
      }
    }
  }

  // ---------------------------------------------------------------- guided starts

  /**
   * A job begun from a button (docs/ai, "Guided starts"): a new conversation whose first message
   * is the start's card, and the panel opened on it. An empty conversation is used as it is, so
   * starts do not pile up empty chats.
   */
  function begin(start: StartRecord) {
    const c = conv.value
    if (c.turns.length || active.value.has(c) || taskConv.value === c) startNew()
    conv.value.start = start
    notice.value = null
    useUiStore().shiroOpen = true
    bump()
  }
  /** The writer closes a start card without sending it. */
  function dropStart() {
    delete conv.value.start
    bump()
  }

  /**
   * Sends a start card. A skill's goes to Shiro as the writer's message, with the skill on in the
   * conversation, and is answered in the chat. The outline's is the outline call itself, with what
   * the card says: it lands on the Board as dashed cards, and the conversation keeps the request
   * and a reply, so the writer changes the outline by answering here.
   */
  async function sendStart(
    start: StartRecord,
    message: string,
    outline?: OutlineAsk,
    files: Attachment[] = [],
  ) {
    const c = conv.value
    delete c.start
    // Passages quoted above the composer go with the start: as the message's quotes in the chat,
    // as more of what the book is about for the outline.
    const q = quotes.value
    quotes.value = []
    if (!outline) {
      const skill = start.id.startsWith('skill:') ? start.id.slice('skill:'.length) : null
      if (skill && !c.skills.includes(skill)) c.skills = [...c.skills, skill]
      return run(
        message,
        { start, ...(files.length ? { files } : {}), ...(q.length ? { quotes: q } : {}) },
        c,
      )
    }
    if (q.length)
      outline = { ...outline, premise: [outline.premise, ...q.map((x) => x.text)].join('\n\n') }
    await outlineIn(c, message, outline, start)
  }

  /**
   * The outline call in a conversation (docs/ai, "Guided starts"): the request and a reply are kept
   * there, and the outline waits on the Board, so the writer changes it by answering. The start
   * card sends it; With AI asks for it once the book is made (docs/start-with-ai, "The outline").
   */
  async function outlineIn(
    c: Conversation,
    message: string,
    outline: OutlineAsk,
    start?: StartRecord,
    /** With AI's: Shiro speaks first, no request of the writer's shown (pick 3A). */
    quiet = false,
    /** The chapters already there, of an outline that came short: the rest is asked after them. */
    rest?: OutlineIdea,
  ): Promise<OutlineIdea | null> {
    const b = book()
    const bookId = workspace.currentId
    const draft = useOutlineDraftStore()
    /** With AI's sheet says why no outline came, where the outline would be (its chat never opens). */
    const noModel = (error: string) =>
      c.turns.push({
        type: 'assistant',
        id: newId(),
        text: '',
        at: new Date().toISOString(),
        receipts: [],
        cards: [],
        model: '',
        error,
      })
    // With AI's (`quiet`) asks nothing with AI in the chat only either: the chat is not the
    // setting up's (docs/start-with-ai, "AI off, no model, Local").
    if (!b || ai.disabled || (quiet && ai.toolsOff)) {
      if (start) c.start = start
      // AI turned off is a stop of its own: said, with Turn AI on, never "Writing the outline".
      if (quiet && b) noModel(SETUP_OFF)
      bump()
      return null
    }
    setActive(c, true)
    // With AI's: no request of the writer's shown, waiting or kept.
    if (!quiet) sending.value = { conv: c, text: message, quotes: [] }
    const fs = workspace.vault?.fs
    let o: OutlineReply | null = null
    // Asked again: what stopped or failed before is not what the sheet shows now.
    if (quiet) draft.failed = null
    // Stop (`stopOutline`) ends the call where it is.
    const abort = new AbortController()
    outlineStop = abort
    outlineWriting.value = true
    try {
      // A keychain that refuses throws: said as locked, never left as nothing at all (the sheet
      // would ask again every moment).
      let refused = false
      let m = await ai.handle('outline').catch(() => ((refused = true), null))
      // A model on this computer may have started since Shiro last looked: look again once.
      if (!m && !refused) {
        await ai.discover()
        m = await ai.handle('outline').catch(() => ((refused = true), null))
      }
      if (!m) {
        const locked = refused || ai.locked
        if (start) c.start = start
        if (c === conv.value) notice.value = locked ? 'locked' : 'noModel'
        if (quiet) noModel(locked ? SETUP_LOCKED : SETUP_NO_MODEL)
        return null
      }
      const at = new Date().toISOString()
      if (!quiet) c.turns.push({ ...said({ text: message }), ...(start ? { start } : {}) })
      if (!c.title) c.title = outline.title
      let error: string | undefined
      /** What the call or its last part threw, for a credit stop to wait on. */
      let thrown: unknown
      // The book's own skills shape it: how the writer plans, what the genre wants. Voices are the
      // draft's (docs/start-with-ai, "The outline").
      const read = skillStore.forBook.filter((x) => x.kind !== 'voice')
      try {
        o = await suggestOutline(
          m,
          b,
          outline.premise,
          abort.signal,
          { ...outline.options, ...(read.length ? { skills: read } : {}) },
          // A long outline, asked part by part: how far it is, for With AI's sheet.
          (done, total) => {
            if (outlineStop === abort) outlineProgress.value = { done, total }
          },
          rest,
        )
      } catch (e) {
        thrown = e
        error = e instanceof Error ? e.message : String(e)
      }
      // "You stopped" only for the writer's Stop: opening another book cancels the call too.
      const stopped = !quiet ? 'Stopped' : pressed === abort ? SETUP_STOPPED : SETUP_LEFT
      // Stopped before anything came: said as such, with the way to ask again.
      if (abort.signal.aborted && !o) error = stopped
      // Two answers with no outline in them are a failure, said as one: never "an outline in 0
      // chapters".
      if (!o && !error) error = 'The answer held no outline Shiro could read.'
      // A long outline that came short (a part failed, or it was stopped): its whole chapters are
      // kept, and why the rest did not come is said beside them, with "Write the rest".
      if (o?.error !== undefined) thrown = o.error
      const why = o?.stopped
        ? stopped
        : o?.error !== undefined
          ? o.error instanceof Error
            ? o.error.message
            : String(o.error)
          : undefined
      const short = o?.asked ? { asked: o.asked, ...(why ? { why } : {}) } : null
      // With the rest asked, what came goes after the chapters there, as the writer left them.
      const whole: OutlineIdea | null =
        o && rest ? { chapters: o.chapters.slice(rest.chapters.length) } : o
      const here = fs === workspace.vault?.fs
      // Shown in the book it was asked for, and With AI's only while its outline stage lasts: one
      // that lands after the outline is kept would wait on the Board as a second outline.
      if (whole && here && (!quiet || useSettingUpStore().outlining)) {
        if (rest) draft.append(whole)
        else draft.show(whole, c.id, outline.seeds)
        if (quiet) draft.short = short
      }
      if (quiet && here && !o && error) draft.failed = error
      // Another book opened meanwhile, which cancelled the call: what came, or that it stopped, is
      // kept in this book's own file, so opening it again asks and pays nothing by itself.
      if (quiet && !here && fs && !rest)
        void draft.keepIn(fs, {
          ...(o ? { outline: o } : {}),
          from: c.id,
          ...(error ? { failed: error } : {}),
          ...(short ? { short } : {}),
        })
      // Shiro Cloud's stop is a question to the writer, as at the other stages: once they go on
      // from the credit card, the outline is asked again, or its rest (round 4, "Credit stops").
      if (quiet && here && isCloudStop(thrown) && thrown.kind !== 'paused')
        ai.waitFor({
          what: 'action',
          resume: () => {
            const d = useOutlineDraftStore()
            if (workspace.currentId !== bookId || !useSettingUpStore().outlining) return
            if (d.short && d.chapters.length) void outlineRest()
            else if (!d.chapters.length && !d.emptied) void againAsAsked()
          },
        })
      c.turns.push({
        type: 'assistant',
        id: newId(),
        text: error ? '' : outline.reply(o),
        at,
        receipts: [],
        cards: [],
        model: m.name,
        // The skills it read, said under the reply.
        ...(o && read.length ? { loaded: read.map((x) => x.name) } : {}),
        ...(error ? { error } : {}),
      })
      c.updatedAt = new Date().toISOString()
    } finally {
      if (pressed === abort) pressed = null
      if (outlineStop === abort) {
        outlineStop = null
        outlineProgress.value = null
        outlineWriting.value = false
      }
      setActive(c, false)
      sent(c)
      bump()
      await persist(c, fs).catch(() => {})
    }
    return o
  }
  /** The chapters written of those asked, while a long outline is asked part by part. */
  const outlineProgress = ref<{ done: number; total: number } | null>(null)
  /** An outline is being written: the whole of it, or the rest of one that came short. */
  const outlineWriting = ref(false)
  /** Stops the outline being written (With AI's sheet, "Writing the outline"). */
  function stopOutline() {
    pressed = outlineStop
    outlineStop?.abort()
  }

  /**
   * An outline asked for in a new conversation of its own (With AI's, once the book is made): the
   * setting up's chat, named for it ("Setting up The Heron"), Shiro speaking first (pick 3A).
   */
  function proposeOutline(
    message: string,
    outline: OutlineAsk,
    title?: string,
    stage?: string,
    rest?: OutlineIdea,
  ): Promise<OutlineIdea | null> {
    const c = setupChat(title ?? '')
    markStage(c, stage)
    lastOutline = {
      book: workspace.currentId,
      message,
      outline,
      ...(title ? { title } : {}),
      ...(stage ? { stage } : {}),
    }
    // Kept in the book too, for the app closed while it waits (`outlineAgain`).
    void useOutlineDraftStore().keepRequest({
      message,
      ...(title ? { title } : {}),
      ...(stage ? { stage } : {}),
      outline: {
        premise: outline.premise,
        options: outline.options,
        title: outline.title,
        ...(outline.seeds ? { seeds: outline.seeds } : {}),
      },
    })
    return outlineIn(c, message, outline, undefined, true, rest)
  }
  /**
   * With AI's outline asked again: the same request when this session made one, else `fallback`
   * (the app was closed since, and the outline that waited with it).
   */
  function outlineAgain(
    fallback: {
      message: string
      outline: OutlineAsk
      title: string
      stage?: string
    },
    /** The chapters there, of an outline that came short: its rest is asked ("Write the rest"). */
    rest?: OutlineIdea,
  ) {
    if (lastOutline?.book === workspace.currentId) {
      const o = lastOutline
      return proposeOutline(o.message, o.outline, o.title, o.stage, rest)
    }
    // The app was closed since: the request the book kept, in the words of the interface now. It
    // was asked from the title and the description alone: no length, no plan, no template cards.
    const saved = useOutlineDraftStore().request
    if (!saved)
      return proposeOutline(
        fallback.message,
        fallback.outline,
        fallback.title,
        fallback.stage,
        rest,
      )
    return proposeOutline(
      saved.message,
      {
        premise: saved.outline.premise,
        options: saved.outline.options as OutlineOptions,
        title: saved.outline.title,
        reply: fallback.outline.reply,
        ...(saved.outline.seeds ? { seeds: saved.outline.seeds } : {}),
      },
      saved.title ?? fallback.title,
      saved.stage ?? fallback.stage,
      rest,
    )
  }
  /** The outline asked again as this session asked it, once a credit stop clears. */
  function againAsAsked() {
    const o = lastOutline
    if (o?.book !== workspace.currentId) return null
    return proposeOutline(o.message, o.outline, o.title, o.stage)
  }
  /**
   * The rest of an outline that came short ("Write the rest"): asked from the chapter after those
   * waiting, as the writer left them, with the request it was asked with.
   */
  function outlineRest(fallback?: Parameters<typeof outlineAgain>[0]) {
    const now = useOutlineDraftStore().current()
    if (!now) return null
    if (fallback) return outlineAgain(fallback, now)
    const o = lastOutline
    if (o?.book !== workspace.currentId) return null
    return proposeOutline(o.message, o.outline, o.title, o.stage, now)
  }
  /** Shiro's last line in the setting up's chat, to show on the sheet first (1A). */
  const setupSaid = computed(() => {
    void tick.value
    const c = [conv.value, ...list.value].find((x) => x.id === setupConv)
    const last = c?.turns.findLast((x) => x.type === 'assistant')
    return last?.type === 'assistant' && last.text.trim() && !last.error
      ? { id: last.id, text: last.text.trim() }
      : null
  })
  /**
   * Shiro is answering in the setting up's chat (writing the outline): that chat is never the open
   * one, so `busy` does not say it.
   */
  const setupBusy = computed(() => [...active.value].some((c) => c.id === setupConv))
  /**
   * Why Shiro's last answer in the setting up's chat failed, when it did: the outline did not come.
   * SETUP_NO_MODEL or SETUP_LOCKED when no model could answer.
   */
  const setupFailed = computed(() => {
    void tick.value
    const c = [conv.value, ...list.value].find((x) => x.id === setupConv)
    const last = c?.turns.findLast((x) => x.type === 'assistant')
    return last?.type === 'assistant' && last.error ? last.error : null
  })
  /** A new stage cuts the setting up's chat with its name, as the rail does (pick 2A). */
  function markStage(c: Conversation, stage?: string) {
    const last = c.turns.findLast((x) => x.type === 'divider' && x.stage)
    if (stage && (last?.type !== 'divider' || last.label !== stage))
      c.turns.push({ type: 'divider', id: newId(), label: stage, stage: true })
  }
  /**
   * The setting up's one conversation, from Shiro's first line to the draft (docs/start-with-ai,
   * "One conversation"): found by its id or its name, else a new one named for it. It holds what
   * Shiro says at each stage, shown on the sheet, and never opens in the chat: With AI talks
   * through comments (2026-12-04, pick 1A), so it stays out of the chat list.
   */
  function setupChat(title: string): Conversation {
    const find = (x: Conversation) => x.id === setupConv || (!!title && x.title === title)
    let c = find(conv.value) ? conv.value : list.value.find(find)
    // The book named since: the conversation follows its name.
    if (c && title && c.title !== title) c.title = title
    if (!c) {
      c = fresh()
      if (title) c.title = title
      list.value = [c, ...list.value]
    }
    c.kind = 'setup'
    setupConv = c.id
    return c
  }
  /**
   * A comment on With AI's outline (2026-12-04, picks 3A and 4A): Shiro reads the outline
   * waiting beside it and the writer's note, changes it at once with its outline tool, and answers
   * in a line or two under the comment. Nothing of it is kept: the thread ends with With AI (7A).
   * `thread` is what was said before in the same comment thread, oldest first.
   */
  async function runSetupComment(o: {
    text: string
    /** What the comment is on, said to Shiro: "the whole outline", "chapter 2, “Low tide”". */
    about: string
    thread?: { shiro: boolean; text: string }[]
    signal?: AbortSignal
    onText?: (text: string) => void
  }): Promise<{ text: string; model: string; error?: string } | null> {
    const b = book()
    if (!b || ai.disabled) return null
    const model = await ai.handle('threads')
    if (!model) {
      notice.value = ai.locked ? 'locked' : 'noModel'
      return null
    }
    const writerModel = (await writerFor()) ?? model
    const draft = useOutlineDraftStore()
    const before = (o.thread ?? [])
      .map((x) => `${x.shiro ? 'You' : 'The writer'}: ${x.text}`)
      .join('\n')
    const reply = await runTurn({
      model,
      writer: writerModel,
      book: b,
      // Never kept, never in the list: one comment's answer.
      conversation: newConversation(ai.defaultMode === 'max' ? 'auto' : ai.defaultMode),
      text: [
        'The writer is setting this book up with you in With AI. They are shaping the outline you proposed, which waits beside this comment and is not in the book yet.',
        before ? `Earlier in this comment thread:\n${before}` : '',
        `They comment on ${o.about}:\n\n${o.text}`,
        'When they ask for a change, make it at once: with outline_change for a change to some chapters or scenes, with the outline tool (the whole outline, changed only where they asked) for a large one. Then answer in one or two short sentences, in their language, saying what you changed. When they only ask a question, answer it briefly and leave the outline as it is.',
      ]
        .filter(Boolean)
        .join('\n\n'),
      focus: focus.value,
      locale:
        (workspace.vault?.project.language as
          'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' | undefined) ?? 'en',
      skills: skills.value,
      active: [],
      guards: ai.guards,
      services: { ...(await services()), outline: draft.host(draft.from ?? setupConv ?? '') },
      // The outline and reading tools only: nothing that changes the book behind the sheet.
      tools: OUTLINE_COMMENT_TOOLS,
      ...(backend.cloud?.state.account?.name ? { author: backend.cloud.state.account.name } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
      onUpdate: (t) => o.onText?.(t.text),
    })
    const error = reply.error && !o.signal?.aborted ? reply.error : undefined
    return { text: reply.text.trim(), model: reply.model, ...(error ? { error } : {}) }
  }
  /**
   * Shiro says where the setting up stands, in its chat (docs/start-with-ai, "Shiro guides"; pick
   * 3A): a reply of its own at each stage, with no request before it and no model behind it.
   */
  async function guide(text: string, title: string, stage?: string, asked?: string) {
    const c = setupChat(title)
    markStage(c, stage)
    // What the writer told Shiro on the sheet, said before Shiro's answer to it.
    if (asked)
      c.turns.push({
        type: 'user',
        id: newId(),
        text: asked,
        at: new Date().toISOString(),
        sees: [],
      })
    c.turns.push({
      type: 'assistant',
      id: newId(),
      text,
      at: new Date().toISOString(),
      receipts: [],
      cards: [],
      model: '',
    })
    c.updatedAt = new Date().toISOString()
    bump()
    await persist(c).catch(() => {})
  }

  /**
   * "Discuss in chat" under what a button proposed (docs/ai, "Guided starts"): only now does a
   * conversation start, already holding the request and what came back, as if they had been said
   * here. The writer goes on from there.
   */
  async function discussIdeas(d: { title: string; ask: string; answer: string }) {
    const c = fresh(conv.value)
    const at = new Date().toISOString()
    c.title = d.title
    c.turns.push(
      { type: 'user', id: newId(), text: d.ask, at, sees: [] },
      {
        type: 'assistant',
        id: newId(),
        text: d.answer,
        at,
        receipts: [],
        cards: [],
        model: '',
      },
    )
    leave()
    voice.stop()
    if (listFs) void describeLeft(conv.value, listFs)
    conv.value = c
    notice.value = null
    useUiStore().shiroOpen = true
    bump()
    await persist(c).catch(() => {})
  }

  /** Ends the reply being written here, keeping what it wrote and changed so far. */
  function cut(c: Conversation) {
    stops.get(c)?.abort()
    // The opening of a Max request, before any task: it ends like any reply.
    if (taskConv.value === c && taskOf(c)?.task.state !== 'running') {
      taskControl = 'stop'
      taskAbort?.abort()
    }
  }
  /**
   * Stop: the reply ends where it is and nothing else starts. Messages that were waiting go back
   * to the message box, for the writer to send again or not.
   */
  function stop() {
    const c = conv.value
    voice.stop()
    giveBack(take(c))
    cut(c)
  }
  /** Send now: the reply is cut short and what was waiting is answered at once. */
  function sendNow() {
    const c = conv.value
    if (queues.value.has(c.id)) cut(c)
  }
  const running = () => task.value?.task.state === 'running'
  /** A task runs in the open conversation: what the writer sends is read at its next step. */
  const steering = computed(() => {
    void tick.value
    return taskConv.value === conv.value && running()
  })

  /** The conversation a turn is in: the open one, or a comment's thread. */
  function ownerOf(id: string): Conversation {
    if (conv.value.turns.some((x) => x.id === id)) return conv.value
    return list.value.find((c) => c.turns.some((x) => x.id === id)) ?? conv.value
  }
  function turnOf(id: string): Assistant | undefined {
    const t = ownerOf(id).turns.find((x) => x.id === id)
    return t?.type === 'assistant' ? t : undefined
  }

  /** Proposals being written into the text as the writer applies them: not drawn as proposals meanwhile. */
  const playing = shallowRef<ReadonlySet<string>>(new Set())
  /** Whether this op (or, without one, any op of the reply) is being written into the text now. */
  function applying(turnId: string, op?: number) {
    for (const id of playing.value)
      if (op === undefined ? id.startsWith(`${turnId}:`) : id === `${turnId}:${op}`) return true
    return false
  }
  /** How an op of the book's text is written live, as the model's own edits are; null for any other op. */
  function liveOf(o: Op): LiveEdit | null {
    if (o.kind === 'text' && !o.alternative)
      return o.full
        ? { scene: o.scene, kind: 'insert', full: true, text: o.new }
        : { scene: o.scene, kind: 'replace', old: o.old, text: o.new }
    if (o.kind === 'insert' && !o.alternative) {
      const anchor = o.before
        .trim()
        .split(/\n\s*\n/)
        .at(-1)
        ?.slice(-60)
      return {
        scene: o.scene,
        kind: 'insert',
        ...(anchor ? { anchor, position: 'after' as const } : {}),
        text: o.text.trim(),
      }
    }
    return null
  }
  /**
   * Apply one waiting op, or every waiting op. Each change of the text is first written in the
   * open editor behind Shiro's caret (the old words struck, the new ones arriving), as in Auto,
   * then lands and stays lit; the rest land together after.
   */
  async function apply(turnId: string, op?: number) {
    const b = book()
    const cs = turnOf(turnId)?.changes
    // Already being written in: a second click waits for nothing.
    if (!b || !cs || applying(turnId)) return
    for (const [i, o] of cs.ops.entries()) {
      if ((op !== undefined && op !== i) || cs.opState[i] !== 'waiting') continue
      const live = liveOf(o)
      if (!live) continue
      const id = `${turnId}:${i}`
      playing.value = new Set([...playing.value, id])
      bump()
      try {
        await playLive(live)
        const r = await applyOp(b, cs, i)
        cs.opState[i] = r === 'refused' ? 'rejected' : r
      } finally {
        setLive(null)
        playing.value = new Set([...playing.value].filter((x) => x !== id))
        bump()
      }
    }
    if (op === undefined) await applyAll(b, cs)
    else settle(cs)
    bump()
    await persist(ownerOf(turnId))
  }
  async function reject(turnId: string, op?: number) {
    const cs = turnOf(turnId)?.changes
    if (!cs) return
    cs.opState = cs.opState.map((s, i) =>
      s === 'waiting' && (op === undefined || op === i) ? 'rejected' : s,
    )
    settle(cs)
    bump()
    await persist(ownerOf(turnId))
  }
  async function undoChanges(turnId: string) {
    const b = book()
    const cs = turnOf(turnId)?.changes
    if (!b || !cs) return
    const r = await undoChangeSet(b, cs)
    cs.state = 'undone'
    notice.value = r.kept ? `kept:${r.kept}` : null
    bump()
    await persist(ownerOf(turnId))
  }
  /**
   * A question Shiro Cloud stopped, sent again once the writer went on (a plan, credits). A
   * stopped reply with nothing in it gives way to the new one, so the
   * conversation reads as if it had run the first time.
   */
  async function resumeStopped(c: Conversation, turnId: string) {
    const i = c.turns.findIndex((t) => t.id === turnId)
    const t = c.turns[i]
    if (i < 0 || t?.type !== 'assistant') return
    const u = c.turns.slice(0, i).findLastIndex((x) => x.type === 'user')
    const user = c.turns[u]
    if (u < 0 || user?.type !== 'user') return
    if (!t.text.trim() && !t.changes && !t.cards.length) c.turns.splice(u, i - u + 1)
    else t.stopped = undefined
    bump()
    await run(
      user.text,
      {
        ...(user.files?.length ? { files: user.files } : {}),
        ...(user.quotes?.length ? { quotes: user.quotes } : {}),
      },
      c,
    )
  }

  /** Runs the writer's message before this reply again, as a fresh turn. */
  async function tryAgain(turnId: string) {
    const i = conv.value.turns.findIndex((t) => t.id === turnId)
    const user = conv.value.turns
      .slice(0, i)
      .findLast((t): t is Extract<Turn, { type: 'user' }> => t.type === 'user')
    if (!user) return
    const cs = turnOf(turnId)?.changes
    if (cs?.state === 'proposed') await reject(turnId)
    await run(user.text, {
      ...(user.files?.length ? { files: user.files } : {}),
      ...(user.quotes?.length ? { quotes: user.quotes } : {}),
    })
  }

  async function answer(turnId: string, card: number, option: string) {
    const c = turnOf(turnId)?.cards[card]
    if (!c || c.kind !== 'ask') return
    c.answer = option
    bump()
    const yes = /^(yes|oui)$/i.test(option)
    await run(option, c.confirm && yes ? { approved: [c.confirm] } : {})
  }

  /**
   * "Review this scene" in the chat runs the Review action itself (AI spec section 5.5): the reply
   * becomes one line, "Left 6 comments on Scene 1", which opens them. Write and Rewrite actions
   * still open in the editor.
   */
  async function analyzeFromChat(c: Conversation) {
    const t = c.turns.at(-1)
    if (t?.type !== 'assistant') return
    const actions = useActionsStore()
    for (const card of t.cards) {
      if (card.kind !== 'action' || card.done) continue
      const a = actions.find(card.action)
      if (a?.kind !== 'analyze') continue
      const f = focus.value
      const scene = f.view === 'write' ? f.scene : (workspace.lastScene ?? undefined)
      card.done = true
      actions.delivered = null
      // The writer stays in the chat; the one line opens what was left.
      const comments = useCommentsStore()
      const wasOpen = comments.open
      const ok = await actions.runScoped(a, {
        place: scene ? { scene } : {},
        guide: card.instruction,
      })
      comments.open = wasOpen
      if (ok && actions.delivered) card.result = actions.delivered
      bump()
    }
  }

  /** Opens what an Analyze action from the chat left: its comments, fields or World proposals. */
  function openResult(turnId: string, card: number) {
    const c = turnOf(turnId)?.cards[card]
    if (c?.kind !== 'action' || !c.result) return
    if (c.result.to === 'comments') {
      const comments = useCommentsStore()
      comments.filter = 'shiro'
      comments.open = true
    } else if (workspace.currentId && typeof location !== 'undefined') {
      // The app routes on the hash: World for proposals, the scene for its fields.
      const p = encodeURIComponent(workspace.currentId)
      location.hash =
        c.result.to === 'world' || !c.result.scene
          ? `#/p/${p}/world`
          : `#/p/${p}/write?scene=${encodeURIComponent(c.result.scene)}`
    }
  }

  /**
   * An action a Guided reply pointed to: it opens in the editor (AI spec section 2), where the
   * Write lens picks it up. From Board, World or another scene, Shiro first opens the scene the
   * question was about, and the request waits there until that scene's editor is ready. The card
   * stays usable, so the writer can open it again after closing the bar.
   */
  const requested = ref<{
    action: string
    instruction: string
    at: number
    scene?: string
    /** Shiro opened the scene for it, so the caret is not where the writer left it. */
    moved?: boolean
  } | null>(null)
  /** The scene a reply's action is about: the one its question saw, else the open or last one. */
  function sceneFor(turnId: string): string | undefined {
    const turns = ownerOf(turnId).turns
    const i = turns.findIndex((t) => t.id === turnId)
    const asked = turns.slice(0, i).findLast((t) => t.type === 'user')
    // On the Board Shiro sees a column of scenes: none of them is the one the writer is in.
    const seen =
      asked?.type === 'user' && asked.view !== 'board'
        ? asked.sees.find((s) => s.kind === 'scene')?.id
        : undefined
    const f = focus.value
    return seen ?? (f.view === 'write' ? f.scene : undefined) ?? workspace.lastScene ?? undefined
  }

  /**
   * Where an action card will write, for the card to show: the scene's title and the last words
   * before the caret (the end of the scene, where Continue and the like write when opened).
   */
  function actionPlace(turnId: string): { scene: string; title: string; tail: string } | null {
    void tick.value
    void workspace.version
    const scene = sceneFor(turnId)
    const v = workspace.vault
    const node = scene ? v?.node(scene) : undefined
    if (!scene || !v || node?.kind !== 'scene') return null
    const text = markdownPlainText(v.bodyOf(scene) ?? '')
      .replace(/\s+/g, ' ')
      .trim()
    let tail = text.slice(-72)
    if (tail.length < text.length) tail = `…${tail.slice(tail.indexOf(' ') + 1)}`
    return { scene, title: node.title, tail }
  }

  /** Opens an action in the editor, in the scene the reply was about. */
  function openAction(turnId: string, action: string, instruction: string) {
    const scene = sceneFor(turnId)
    const f = focus.value
    const here = f.view === 'write' && (!scene || f.scene === scene)
    requested.value = { action, instruction, at: Date.now(), scene, moved: !here }
    if (!here && workspace.currentId && typeof location !== 'undefined') {
      const p = encodeURIComponent(workspace.currentId)
      location.hash = scene ? `#/p/${p}/write?scene=${encodeURIComponent(scene)}` : `#/p/${p}/write`
    }
  }
  function runAction(turnId: string, card: number) {
    const c = turnOf(turnId)?.cards[card]
    if (!c || c.kind !== 'action') return
    openAction(turnId, c.action, c.instruction)
  }

  /** The view the writer asked a reply's question from, when Shiro could see it. */
  function askedView(turnId: string): Focus['view'] | undefined {
    const turns = ownerOf(turnId).turns
    const i = turns.findIndex((t) => t.id === turnId)
    const asked = turns.slice(0, i).findLast((t) => t.type === 'user')
    return asked?.type === 'user' ? asked.view : undefined
  }

  /**
   * Where ideas added to the outline go: after the scenes picked on the Board, at the end of the
   * chapter the Board shows, else at the end of the book's last chapter.
   */
  function outlinePlace(): { parent: string; index?: number; title: string } | null {
    void tick.value
    void workspace.version
    const v = workspace.vault
    if (!v) return null
    const f = focus.value
    const named = (id: string) => (id === v.manuscript.id ? '' : (v.node(id)?.title ?? ''))
    if (f.view === 'board') {
      const last = f.scenes.map((id) => v.node(id)).findLast((n) => n?.kind === 'scene')
      const parent = last ? v.parentOf(last.id) : undefined
      if (last && parent)
        return {
          parent: parent.id,
          index: parent.children.indexOf(last) + 1,
          title: named(parent.id),
        }
      const at = f.chapter ? v.node(f.chapter) : undefined
      // A part: its last chapter, or the part itself while it has none.
      const chapter =
        at && v.isPart(at)
          ? (v
              .outline()
              .parts.find((p) => p.node === at)
              ?.chapters.at(-1) ?? at)
          : at
      if (chapter && chapter.kind !== 'scene') return { parent: chapter.id, title: chapter.title }
    }
    const lastScene = v.scenes().at(-1)
    const parent = (lastScene ? v.parentOf(lastScene.id) : undefined) ?? v.manuscript
    return { parent: parent.id, title: named(parent.id) }
  }

  /**
   * Ideas from a brainstorm, added to the outline as scene cards (title + synopsis), in order and
   * as one change the writer undoes at once. Returns the chapter's title ('' for the book).
   */
  async function ideasToOutline(ideas: { title: string; text: string }[]) {
    const v = workspace.vault
    const at = outlinePlace()
    if (!v || !at || !ideas.length) return null
    let index = at.index
    await v.history.batch(
      {
        what: 'shiro',
        label: ideas.length === 1 ? ideas[0]!.title : `${ideas.length} scenes`,
        source: 'shiro',
      },
      async () => {
        for (const idea of ideas) {
          await v.createScene(at.parent, idea.title.trim() || 'Untitled', index, '', {
            synopsis: idea.text.trim(),
          })
          if (index !== undefined) index++
        }
      },
    )
    workspace.touch()
    return at.title
  }

  /** The kinds this book's extensions bring, its series' included. */
  function worldKinds(_w: unknown, v: Vault) {
    return entryKindsOn(v.project, v.series)
  }

  /**
   * A character, place or thing from a brainstorm, as a new World entry with the idea as its
   * notes. A research project without characters gets a person instead. Returns the entry's id.
   */
  async function ideaToWorld(
    kind: 'character' | 'place' | 'thing',
    idea: { title: string; text: string },
  ) {
    const w = workspace.world
    const v = workspace.vault
    if (!w || !v) return null
    const kinds = worldKinds(w, v)
    const want: EntryKind[] =
      kind === 'character' ? ['character'] : kind === 'place' ? ['place'] : ['item']
    const k = want.find((x) => kinds.includes(x))
    if (!k) return null
    const e = await w.create(k, idea.title.trim() || 'Untitled')
    if (idea.text.trim()) await w.update(e.id, {}, idea.text.trim())
    workspace.touchWorld()
    return e.id
  }
  /** Whether World takes an idea of this kind in this project. */
  function worldTakes(kind: 'character' | 'place' | 'thing') {
    void workspace.version
    const w = workspace.world
    const v = workspace.vault
    if (!w || !v) return false
    const kinds = worldKinds(w, v)
    return kind === 'character'
      ? kinds.includes('character')
      : kinds.includes(kind === 'place' ? 'place' : 'item')
  }

  /** An idea from a brainstorm, as a new note beside the draft. Returns the note's id. */
  async function ideaToNote(idea: { title: string; text: string }) {
    const v = workspace.vault
    if (!v) return null
    const node = await v.createScene(
      v.notes.id,
      idea.title.trim() || 'Untitled',
      undefined,
      idea.text.trim(),
    )
    workspace.touch()
    return node.id
  }

  /** An idea from a brainstorm, added to the end of the scene's beats. */
  async function ideaToBeats(turnId: string, idea: { title: string; text: string }) {
    const scene = sceneFor(turnId)
    const v = workspace.vault
    const node = scene ? v?.node(scene) : undefined
    if (!scene || !v || node?.kind !== 'scene') return null
    const beats = [...sceneBeatList(node), `${idea.title}: ${idea.text}`]
    await v.updateMeta(scene, { beats })
    workspace.touch()
    return node.title
  }

  /** "Rewind to here": the project and the conversation go back to before this message. */
  async function rewind(userTurnId: string): Promise<string> {
    const b = book()
    if (!b) return ''
    const r = await rewindTo(b, conv.value, userTurnId)
    notice.value = r.kept ? `kept:${r.kept}` : null
    bump()
    await persist()
    return r.text
  }
  async function undo() {
    const b = book()
    if (!b) return
    await undoLast(b, conv.value)
    bump()
    await persist()
  }
  async function redo() {
    const b = book()
    if (!b) return
    await redoTurns(b, conv.value)
    bump()
    await persist()
  }

  /** Waiting text proposals in one scene, shown as tracked changes in the editor. */
  function proposalsIn(sceneId: string) {
    void tick.value
    const out: { id: string; old: string; new: string; insert?: boolean }[] = []
    const threads = list.value.filter((c) => c.kind === 'comment' && c !== conv.value)
    for (const t of [...conv.value.turns, ...threads.flatMap((c) => c.turns)]) {
      if (t.type !== 'assistant' || t.changes?.state !== 'proposed') continue
      t.changes.ops.forEach((op, i) => {
        if (!('scene' in op) || op.scene !== sceneId || t.changes!.opState[i] !== 'waiting') return
        if (playing.value.has(`${t.id}:${i}`)) return
        if (op.kind === 'text') out.push({ id: `${t.id}:${i}`, old: op.old, new: op.new })
        else if (op.kind === 'insert')
          out.push({ id: `${t.id}:${i}`, old: op.before, new: op.text, insert: true })
      })
    }
    return out
  }
  function changeOf(proposalId: string): { turn: string; op: number; cs: ChangeSet } | null {
    const [turn, op] = proposalId.split(':')
    const cs = turn ? turnOf(turn)?.changes : undefined
    return cs && turn ? { turn, op: Number(op), cs } : null
  }

  // ---------------------------------------------------------------- comment threads

  /**
   * Conversations in the chat list: threads on comments stay out of it (AI spec 5.4), and so does
   * With AI's own, which talks through comments (pick 1A).
   */
  const chats = computed(() => list.value.filter((c) => c.kind !== 'comment' && c.kind !== 'setup'))
  const threadOf = (commentId: string) =>
    list.value.find((c) => c.kind === 'comment' && c.comment?.id === commentId) ?? null
  /** Comment threads Shiro is answering now. */
  const answering = ref<string[]>([])
  /** What Shiro has written so far in each thread it is answering, by comment id (pick 5A). */
  const threadLive = ref<Record<string, string>>({})
  /** Each answer under way, by comment id: how to stop it, and what it changed so far. */
  const threadRuns = new Map<string, { abort: AbortController; changed: () => string[] }>()
  /** The writer stops Shiro's answer under a comment: what it wrote so far stays as its reply. */
  function stopThread(commentId: string) {
    threadRuns.get(commentId)?.abort.abort()
  }
  /**
   * Threads Shiro was asked in and has not answered yet, from the ask on (a model loading, the
   * line, the answer): a thread here is never said to be left unanswered.
   */
  const asked = ref<string[]>([])
  /**
   * Comments waiting for Shiro to finish what it is answering in this book (pick 3A): one answer
   * at a time, so two answers never change the book together. First in, first answered.
   */
  const lineup = ref<string[]>([])
  const lineupGo = new Map<string, (go: boolean) => void>()
  /** Resolves when it is this comment's turn (true), or once it left the line (false). */
  function turnFor(id: string): Promise<boolean> {
    if (!answering.value.length && !lineup.value.length) return Promise.resolve(true)
    lineup.value = [...lineup.value, id]
    return new Promise((go) => lineupGo.set(id, go))
  }
  function leaveLineup(id: string, go: boolean) {
    if (!lineup.value.includes(id)) return
    lineup.value = lineup.value.filter((x) => x !== id)
    const done = lineupGo.get(id)
    lineupGo.delete(id)
    done?.(go)
  }
  /** An answer ended: the first comment in line goes, once nothing else is being answered. */
  function nextInLineup() {
    const id = lineup.value[0]
    if (id && !answering.value.length) leaveLineup(id, true)
  }
  /** Answer now: this comment leaves the line and Shiro answers it beside the other. */
  const answerNow = (id: string) => leaveLineup(id, true)
  /** Cancel: this comment leaves the line, unanswered. */
  const leaveQueue = (id: string) => leaveLineup(id, false)
  /** The thread Shiro is answering while this one waits its turn, or null. */
  const queuedBehind = (id: string) =>
    lineup.value.includes(id) ? (answering.value[0] ?? null) : null
  /** Shiro was asked in this thread and is on it: loading, waiting its turn, or answering. */
  const isAsked = (id: string) => asked.value.includes(id)

  /**
   * Shiro answers in a comment thread: a turn of the thread's own conversation, with every tool
   * and the writer's mode, starting from the commented passage and the thread. The answer goes
   * back to the thread as Shiro's reply. One thread at a time in a book: asked while it answers
   * another, the comment waits in line (pick 3A). What the writer sends in the thread meanwhile
   * waits under the answer, and Shiro reads it at its next step or answers it next (picks 1A, 2A).
   */
  async function runThread(c: Comment, text: string): Promise<boolean> {
    const comments = useCommentsStore()
    if (ai.disabled || asked.value.includes(c.id)) return false
    asked.value = [...asked.value, c.id]
    try {
      // While With AI's whole draft is written, Shiro takes the comment up at the chapter's end.
      if (await useNextScenesStore().hold(c.id)) return false
      // Asked while Shiro answers another comment, it waits its turn (3A).
      let waited = !!answering.value.length || !!lineup.value.length
      if (!(await turnFor(c.id))) return false
      try {
        let said = text
        for (;;) {
          const now = comments.list.find((x) => x.id === c.id)
          if (!now || now.resolved) return false
          // After waiting its turn, Shiro answers the thread's last word from the writer.
          if (waited) said = [...(now.replies ?? [])].reverse().find((r) => !r.shiro)?.text ?? said
          const r = await answerThread(now, said)
          if (!r.answered) return false
          // Replies sent too late to be read in that answer are the next one.
          const after = comments.list.find((x) => x.id === c.id)
          if (r.stopped || !after || after.resolved) return true
          const left = comments.takeWaiting(c.id)
          if (!left.length) return true
          said = left.map((x) => x.text).join('\n\n')
          waited = false
        }
      } finally {
        nextInLineup()
      }
    } finally {
      asked.value = asked.value.filter((x) => x !== c.id)
    }
  }

  async function answerThread(
    c: Comment,
    text: string,
  ): Promise<{ answered: boolean; stopped?: boolean }> {
    const b = book()
    const fs = workspace.vault?.fs
    if (!b || !fs || ai.disabled || answering.value.includes(c.id)) return { answered: false }
    const comments = useCommentsStore()
    answering.value = [...answering.value, c.id]
    threadLive.value = { ...threadLive.value, [c.id]: '' }
    const abort = new AbortController()
    let thread: Conversation | null = null
    let from = 0
    threadRuns.set(c.id, {
      abort,
      // What this answer changed in the book and kept, newest last: Undo takes it back.
      changed: () =>
        (thread?.turns.slice(from) ?? []).flatMap((x) =>
          x.type === 'assistant' && x.changes?.state === 'applied' ? [x.id] : [],
        ),
    })
    try {
      const model = await ai.handle('threads')
      if (!model) {
        notice.value = ai.locked ? 'locked' : 'noModel'
        return { answered: false }
      }
      thread = threadOf(c.id)
      if (!thread) {
        // A comment thread answers one note: it never starts a Max task.
        thread = newConversation(ai.defaultMode === 'max' ? 'auto' : ai.defaultMode)
        thread.kind = 'comment'
        thread.comment = { id: c.id, doc: c.doc, quote: c.quote }
        thread.title = c.quote ? `“${c.quote.slice(0, 40)}”` : plainMarkdown(c.text).slice(0, 40)
      }
      from = thread.turns.length
      const writerModel = (await writerFor()) ?? model
      // The reply as it stands, for when the writer's next words are read in the middle of it.
      let current: Assistant | null = null
      const reply = await runTurn({
        model,
        writer: writerModel,
        book: b,
        conversation: thread,
        text: `${threadText(b, c)}\n\nYou are answering in this comment thread: your message is posted as your one reply under it. Answer the last message directly and briefly. Do not reply with the comments tool. ${text}`,
        focus: { view: 'write', scene: c.doc, ...(c.quote ? { selection: c.quote } : {}) },
        locale:
          (workspace.vault?.project.language as
            'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' | undefined) ?? 'en',
        skills: skills.value,
        active: [],
        guards: ai.guards,
        services: await services(),
        ...(backend.cloud?.state.account?.name ? { author: backend.cloud.state.account.name } : {}),
        signal: abort.signal,
        // What the writer sent in the thread meanwhile is read at the answer's next step (1A):
        // what Shiro said so far goes up as its reply first, so the thread reads in the order
        // Shiro saw it, and the rest of the answer comes under the writer's words.
        incoming: () => {
          if (!comments.waitingIn(c.id).length) return []
          const so = current?.text.trim()
          // Lands above the waiting replies at once (the file follows), before they stop waiting.
          if (so && current)
            void comments.replyAsShiro(c.id, so, {
              receipts: [...current.receipts],
              model: current.model,
            })
          return comments.takeWaiting(c.id).map((r) => ({ text: r.text }))
        },
        // The answer streams in under the comment as it is written.
        onUpdate: (t) => {
          current = t
          threadLive.value = { ...threadLive.value, [c.id]: t.text }
        },
      })
      const answer =
        reply.error && !abort.signal.aborted
          ? reply.error
          : reply.text.trim() ||
            (reply.changes ? reply.changes.title : '') ||
            reply.cards.map((x) => ('text' in x ? x.text : '')).join('\n')
      await comments.replyAsShiro(c.id, answer, {
        receipts: [
          ...reply.receipts,
          ...(reply.changes?.state === 'proposed' ? [reply.changes.title] : []),
        ],
        model: reply.model,
      })
      thread.updatedAt = new Date().toISOString()
      await persist(thread)
      bump()
      return { answered: true, stopped: abort.signal.aborted }
    } finally {
      answering.value = answering.value.filter((x) => x !== c.id)
      const rest = { ...threadLive.value }
      delete rest[c.id]
      threadLive.value = rest
      if (threadRuns.get(c.id)?.abort === abort) threadRuns.delete(c.id)
    }
  }

  /**
   * The writer deletes a comment Shiro is answering (pick 5A): the answer stops, and resolves with
   * what it had changed in the book and kept, for the notice's Undo. A comment waiting its turn
   * just leaves the line.
   */
  async function dropThread(commentId: string): Promise<string[]> {
    leaveQueue(commentId)
    const run = threadRuns.get(commentId)
    if (!run) return []
    run.abort.abort()
    while (threadRuns.get(commentId) === run) await new Promise((r) => setTimeout(r, 50))
    return run.changed()
  }
  // Deleted elsewhere (a co-author, or another window): Shiro stops answering it, or waiting to.
  watch(
    () => useCommentsStore().list,
    (list) => {
      const gone = (id: string) => !list.some((x) => x.id === id)
      for (const id of [...threadRuns.keys()]) if (gone(id)) stopThread(id)
      for (const id of [...lineup.value]) if (gone(id)) leaveQueue(id)
    },
  )

  /**
   * The newest change set in a comment's thread, to read and apply from the thread: while it waits,
   * and once applied (for its Undo). Undone, rejected or stale, it leaves the thread.
   */
  function threadChanges(commentId: string): { turn: string; cs: ChangeSet } | null {
    void tick.value
    const t = threadOf(commentId)
    if (!t) return null
    for (let i = t.turns.length - 1; i >= 0; i--) {
      const x = t.turns[i]!
      if (x.type !== 'assistant' || !x.changes) continue
      return x.changes.state === 'proposed' || x.changes.state === 'applied'
        ? { turn: x.id, cs: x.changes }
        : null
    }
    return null
  }

  /** "Open as chat": the thread joins the chat list and opens in the panel. */
  async function openThread(commentId: string) {
    const t = threadOf(commentId)
    if (!t) return
    t.kind = 'chat'
    await persist(t)
    open(t.id)
  }

  /** "Discuss in chat": the comment and its thread go into the open chat as context. */
  function discuss(c: Comment) {
    const b = book()
    if (!b) return
    pin({
      kind: 'comment',
      id: c.id,
      label: c.quote ? `“${c.quote.slice(0, 30)}”` : plainMarkdown(c.text).slice(0, 30),
      text: threadText(b, c),
    })
  }

  // ---------------------------------------------------------------- locks

  async function lock(id: string | 'book', on: boolean) {
    const v = workspace.vault
    if (!v) return
    locks.value = { ...(await setLock(v, id, on)) }
  }
  /** Locked when the scene, a chapter above it or the book is locked. */
  function isLocked(id: string | null) {
    void locks.value
    // Asked for every scene on every key in the whole book: the vault alone answers, without
    // gathering the rest of what Shiro knows of the book.
    const vault = workspace.vault
    return !!id && !!vault && lockedIn({ vault }, id)
  }

  /**
   * Opens a scene in Write, from anywhere; with `find`, the editor lights those words there.
   */
  function goToScene(scene: string, find?: string) {
    if (!workspace.currentId || typeof location === 'undefined') return
    const p = encodeURIComponent(workspace.currentId)
    const q = `scene=${encodeURIComponent(scene)}${find ? `&find=${encodeURIComponent(find)}` : ''}`
    location.hash = `#/p/${p}/write?${q}`
  }

  return {
    writing,
    setLive,
    playLive,
    replayEdit,
    playFrom,
    applying,
    landed,
    goToScene,
    list,
    editSummary,
    chats,
    threadOf,
    runThread,
    dropThread,
    answerNow,
    leaveQueue,
    queuedBehind,
    isAsked,
    lineup,
    threadChanges,
    openThread,
    discuss,
    answering,
    threadLive,
    stopThread,
    conv,
    turns,
    tick,
    busy,
    waiting,
    replying,
    unread,
    queued,
    heldOffline,
    unqueue,
    editQueued,
    returned,
    takeReturned: () => {
      const q = returned.value
      if (q.length) returned.value = []
      return q
    },
    sendNow,
    maxOk,
    task,
    startTask,
    pauseTask,
    stopTask,
    answerTask,
    setTaskLimit,
    steering,
    editPlan,
    keepTask,
    revertTask,
    rollback,
    streaming,
    outgoing,
    outgoingQuotes,
    quotes,
    quoteSelection,
    quoteReply,
    unquote,
    notice,
    focus,
    locks,
    skills,
    chatRef,
    attach,
    lend,
    flushWriting,
    startNew,
    begin,
    dropStart,
    sendStart,
    guide,
    setupChat,
    outlineAgain,
    outlineRest,
    setupBusy,
    setupFailed,
    stopOutline,
    outlineProgress,
    outlineWriting,
    runSetupComment,
    proposeOutline,
    setupSaid,
    discussIdeas,
    resumeTarget,
    open,
    rename,
    remove,
    removeSoon,
    search,
    setMode,
    maxWith,
    setModel,
    setViewOff,
    toggleSkill,
    pin,
    unpin,
    exclude,
    send,
    dictated,
    ask: (text: string) => run(text),
    prefill,
    setPrefill: (text: string | null) => (prefill.value = text),
    requested,
    openResult,
    stop,
    apply,
    reject,
    undoChanges,
    tryAgain,
    answer,
    runAction,
    openAction,
    actionPlace,
    ideaToBeats,
    askedView,
    outlinePlace,
    ideasToOutline,
    ideaToWorld,
    worldTakes,
    ideaToNote,
    rewind,
    undo,
    redo,
    proposalsIn,
    changeOf,
    lock,
    isLocked,
    book,
  }
})
