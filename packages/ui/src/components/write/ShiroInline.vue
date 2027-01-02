<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { langOf, layUnder, templateFrame } from '@shiro/core'
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  actionDescription,
  actionTitle,
  refKey,
  type Action,
  type GuardFinding,
  type ModelRef,
  type WriteLength,
} from '@shiro/ai'
import {
  acceptGhost,
  editorMarkdown,
  getGhost,
  proposalRange,
  proposalsInOrder,
  replaceInDoc,
  sceneRange,
  selectedText,
  setAiMarks,
  setAiProposals,
  setGhost,
  type AiProposal,
  type GhostKey,
} from '@shiro/editor'
import { hiddenFromShiro } from '@shiro/core'
import type { Editor } from '@tiptap/core'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  Eye,
  FileSearch,
  MoreHorizontal,
  RotateCw,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { insertionPoint, logAccepted } from '@shiro/ai'
import { matches } from '../../composables/useShortcuts'
import { formatKeys, usePlatform } from '../../platform'
import { useTooltip } from '../../composables/useTooltip'
import Tooltip from '../base/Tooltip.vue'
import IconButton from '../base/IconButton.vue'
import KeepMarks from '../base/KeepMarks.vue'
import { useWaitingStore } from '../../stores/waiting'
import { saveEverything } from '../../composables/saving'
import { useActionsStore } from '../../stores/actions'
import { useAlternativesStore } from '../../stores/alternatives'
import { useAiStore } from '../../stores/ai'
import { useInspectorStore } from '../../stores/inspector'
import { MAX_SCENES, useNextScenesStore } from '../../stores/nextScenes'
import { useShiroStore } from '../../stores/shiro'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { useNoticesStore } from '../../stores/notices'
import { checkInBook } from '../../onboarding/checklist'
import { pageRect, pageWindow } from '../../uiZoom'
import ActionForm from './ActionForm.vue'
import BarStepper from './BarStepper.vue'
import ShiroTray from './ShiroTray.vue'
import { useKeyboardInset } from '../../composables/useKeyboardInset'
import { PHONE } from '../../composables/phoneNav'
import { haptic } from '../../native/haptics'
import { filterCommands } from './slashCommands'
import ModelNote from '../shell/ModelNote.vue'

// Write and Rewrite in the manuscript (AI spec sections 3 and 4): the Write bar at the caret,
// ghost text with its variants, and rewrites shown as tracked changes on the selection. Nothing
// here goes through the chat.
const props = defineProps<{
  editor: Editor | undefined
  scene: string | null
  locked?: boolean
  off?: boolean
}>()
const emit = defineEmits<{ proposal: [id: string]; say: [text: string] }>()
const { t, locale } = useI18n()
const actions = useActionsStore()
const inspector = useInspectorStore()
const ai = useAiStore()
const shiro = useShiroStore()
const nextScenes = useNextScenesStore()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const alternatives = useAlternativesStore()
const loc = computed(() => langOf(locale.value))

// ---------------------------------------------------------------- the Write bar

type Length = WriteLength | 'scenes'
const LENGTHS: Length[] = ['sentence', 'paragraph', 'beat', 'scene', 'scenes']
const CREATIVITY = { low: 0.5, medium: 0.8, high: 1 } as const
const lengthLabel = (l: Length) => t(`inline.length.${l}`)
const title = (a: Action) => actionTitle(a, loc.value)

/** Where the bar is; a rewrite's box gives its width, and `side` when it sits in the margin. */
const bar = ref<{ x: number; y: number; w?: number; side?: boolean } | null>(null)
const mode = ref<'write' | 'rewrite'>('write')
const actionKey = ref('com.meetshiro.core/continue')
const length = ref<Length>('paragraph')
const variants = ref(1)
const guide = ref('')
const creativity = ref<keyof typeof CREATIVITY>('medium')
const modelKey = ref('')
const more = ref(false)
/** Follow the scene's beats (More); on when the scene has them. */
const followBeats = ref(true)
/** The bar's first step: the actions, filtered by what is typed. */
const menu = ref(false)
const filter = ref('')
const menuIndex = ref(0)
/** The list was opened from the options (Backspace): Escape goes back to them. */
let menuFromOptions = false
const form = ref<Record<string, unknown>>({})
const guideBox = ref<HTMLInputElement | HTMLTextAreaElement>()
/** The selection the bar rewrites, kept when focus moves to the bar. */
let selection = ''

/** Opened from the editor's slash menu: its actions, Write first (AI spec 3.1). */
const fromSlash = ref(false)
const writeActions = computed(() =>
  fromSlash.value
    ? actions.on('slash').filter((a) => a.kind !== 'rewrite')
    : [...actions.on('write-bar', 'write'), ...actions.on('write-bar', 'analyze')],
)
const rewriteActions = computed(() => actions.on('selection', 'rewrite'))
const listed = computed(() => (mode.value === 'write' ? writeActions.value : rewriteActions.value))
const current = computed<Action | undefined>(
  () => listed.value.find((a) => a.key === actionKey.value) ?? listed.value[0],
)
const shownActions = computed(() =>
  filterCommands(
    listed.value.map((a) => ({
      a,
      group: 'shiro' as const,
      title: title(a),
      keywords: [a.id, actionDescription(a, loc.value)],
    })),
    filter.value,
  ).map((x) => x.a),
)
watch(filter, () => (menuIndex.value = 0))
const lengthOptions = computed(() => LENGTHS.map((l) => ({ value: l, label: lengthLabel(l) })))
const variantOptions = computed(() =>
  [1, 2, 3].map((n) => ({ value: n, label: t('inline.variants', n) })),
)
const hasBeats = computed(() => {
  const n = props.scene ? shiro.book()?.vault.node(props.scene) : null
  const b = n?.meta.beats
  return Array.isArray(b) ? b.length > 0 : typeof b === 'string' && !!b.trim()
})
const models = computed(() => ai.choices)
const modelRef = computed<ModelRef | null>(
  () => models.value.find((c) => refKey(c.ref) === modelKey.value)?.ref ?? null,
)

function caretBox() {
  const ed = props.editor
  if (!ed) return null
  const c = pageRect(ed.view.coordsAtPos(ed.state.selection.head))
  const box = pageRect(ed.view.dom)
  return { x: Math.max(box.left, Math.min(c.left, box.right - 640)), y: c.bottom + 6 }
}

// The rewrite box (AI spec section 4) sits in the margin beside the passage, so it covers none of
// the text read around it; with no room there (a narrow window, the drawer open) it goes under
// the passage instead. Its review card takes the same place once Shiro has written.
const MARGIN_W = 260
const MARGIN_GAP = 16

/** The right edge of the pane the text scrolls in: the margin ends there. */
function paneRight(el: HTMLElement): number {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if (o === 'auto' || o === 'scroll') return pageRect(p).right
  }
  return pageWindow().width
}
/** Where the text's lines end: the editor's box less its right padding. */
function textRight(dom: HTMLElement): number {
  return pageRect(dom).right - (parseFloat(getComputedStyle(dom).paddingRight) || 0)
}
const MARGIN_NEED = MARGIN_W + MARGIN_GAP * 2
/** Text narrower than this keeps its width: the box goes under the passage instead. */
const NARROWEST = 340
/**
 * The room made in the text for the box when the pane has no margin wide enough (the chat open
 * beside it): the lines end earlier while a rewrite is being asked for or reviewed.
 */
let reserved: { dom: HTMLElement; was: string } | null = null
function reserve(dom: HTMLElement) {
  if (reserved) return
  const right = paneRight(dom)
  const end = textRight(dom)
  if (right - end >= MARGIN_NEED) return
  const width = end - pageRect(dom).left
  if (width - MARGIN_NEED < NARROWEST) return
  const pad = parseFloat(getComputedStyle(dom).paddingRight) || 0
  reserved = { dom, was: dom.style.paddingRight }
  dom.style.paddingRight = `${pad + MARGIN_NEED - (right - end)}px`
}
function release() {
  if (!reserved) return
  reserved.dom.style.paddingRight = reserved.was
  reserved = null
}
/** Where a box beside the passage `top`–`bottom` goes: the margin, else under it. */
function besideText(top: number, bottom: number, w = MARGIN_W) {
  const dom = editorDom()
  if (!dom) return null
  const text = pageRect(dom)
  const end = textRight(dom)
  const right = paneRight(dom)
  if (right - end >= w + MARGIN_GAP + 12)
    return { x: end + MARGIN_GAP, y: Math.max(8, top - 6), w, side: true }
  const width = Math.min(440, end - text.left, pageWindow().width - 32)
  return {
    x: Math.max(8, Math.min(text.left, right - width - 8)),
    y: bottom + 6,
    w: width,
    side: false,
  }
}
/** Makes room in the margin when it can, then places the box beside the selection. */
async function selectionBox() {
  const ed = props.editor
  const dom = editorDom()
  if (!ed || !dom) return null
  reserve(dom)
  await nextTick()
  const { from, to } = ed.state.selection
  return besideText(
    pageRect(ed.view.coordsAtPos(from)).top,
    pageRect(ed.view.coordsAtPos(to)).bottom,
  )
}

// The quick rewrites under the box: four, always the same, and More with the rest in groups.
const QUICK = ['tighter', 'vivid', 'shorten', 'darker']
const GROUPS: { id: 'length' | 'tone' | 'craft' | 'clean'; ids: string[] }[] = [
  { id: 'length', ids: ['tighter', 'shorten', 'expand'] },
  { id: 'tone', ids: ['darker', 'lighter'] },
  { id: 'craft', ids: ['vivid', 'show', 'sensory', 'describe', 'dialogue'] },
  { id: 'clean', ids: ['tidy', 'easier', 'proofread'] },
]
const CORE = 'com.meetshiro.core/'
const isCore = (a: Action) => a.key.startsWith(CORE)
const coreRewrite = computed(() => rewriteActions.value.find((a) => a.key === `${CORE}rewrite`))
/** The rewrite actions but the free one ("Rewrite", which the box itself is). */
const quickPool = computed(() => rewriteActions.value.filter((a) => a.key !== `${CORE}rewrite`))
const coreById = (id: string) => quickPool.value.find((a) => isCore(a) && a.id === id)
/** What is typed names actions: the chips are those, and the words are a search, not a guide. */
const typedFinds = computed(() => {
  const q = guide.value.trim().toLowerCase()
  if (q.length < 2) return []
  return quickPool.value.filter((a) => title(a).toLowerCase().includes(q)).slice(0, 4)
})
const quick = computed(() =>
  typedFinds.value.length ? typedFinds.value : QUICK.map(coreById).filter((a): a is Action => !!a),
)
const groups = computed(() => {
  const out = GROUPS.map((g) => ({
    id: g.id as string,
    list: g.ids.map(coreById).filter((a): a is Action => !!a),
  }))
  const yours = quickPool.value.filter((a) => !isCore(a))
  if (yours.length) out.push({ id: 'yours', list: yours })
  return out.filter((g) => g.list.length)
})
/** More's groups, open under the chips. */
const allQuick = ref(false)
/** The box was opened for one action (a chat reply, a command): its name stands before the words. */
const presetAction = computed(() =>
  mode.value === 'rewrite' && current.value && current.value.key !== `${CORE}rewrite`
    ? current.value
    : null,
)
function runQuick(a: Action) {
  // Typed words that found the action were a search; otherwise they guide it.
  const words = typedFinds.value.includes(a) ? '' : guide.value
  closeBar()
  void rewrite(a, words)
}
function ownWords() {
  if (coreRewrite.value) actionKey.value = coreRewrite.value.key
  void nextTick(() => guideBox.value?.focus())
}

// On a touch screen the bar is a tray at the foot of the screen (ShiroTray.vue), and so is what
// Shiro wrote. A tablet with a keyboard of its own, used to open the bar, keeps the bar at the
// caret: its writer has the keys the bar is made for.
const keyboard = useKeyboardInset()
const touchScreen =
  typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches
const byKeys = ref(false)
const tray = computed(
  () => touchScreen && (!byKeys.value || keyboard.value > 0 || matchMedia(PHONE).matches),
)
const trayEl = ref<InstanceType<typeof ShiroTray>>()
watch(
  () => trayEl.value?.field,
  (el) => {
    if (tray.value) guideBox.value = el
  },
)

/** Opens the Write bar at the caret, in rewrite form when text is selected. */
async function openBar(
  opts: {
    action?: string
    guide?: string
    menu?: boolean
    slash?: boolean
    length?: Length
    /** Opened with a key of a keyboard, not a tap. */
    keys?: boolean
  } = {},
) {
  const ed = props.editor
  if (!ed || props.locked || props.off || !props.scene) return
  byKeys.value = !!opts.keys
  selection = selectedText(ed.state).trim()
  mode.value = selection ? 'rewrite' : 'write'
  const p = actions.writePrefs()
  length.value = opts.length ?? p.length
  variants.value = p.variants
  if (opts.action) {
    const a = actions.find(opts.action)
    if (a?.kind === 'rewrite' && !selection) {
      // Proofread with nothing selected reads the whole scene (AI spec section 4); other
      // rewrites need a passage.
      if (a.output.mode === 'fixes') void rewrite(a, opts.guide ?? '', '')
      else actions.notice = { text: 'select:1' }
      return
    }
    if (a) {
      actionKey.value = a.key
      if (a.kind === 'rewrite') mode.value = 'rewrite'
    }
  } else
    actionKey.value =
      mode.value === 'write' ? 'com.meetshiro.core/continue' : 'com.meetshiro.core/rewrite'
  if (opts.guide !== undefined) guide.value = opts.guide
  form.value = {}
  fromSlash.value = !!opts.slash
  // The tray has its actions as chips, not a first step.
  menu.value = !!opts.menu && !tray.value
  filter.value = ''
  menuIndex.value = 0
  menuFromOptions = false
  more.value = false
  allQuick.value = false
  followBeats.value = hasBeats.value
  mention.value = null
  if (tray.value) {
    openPending.value = null
    bar.value = { x: 0, y: 0 }
    // With no keyboard up, the tray does not call it: a chip and Write need none.
    if (!keyboard.value) return
  } else bar.value = mode.value === 'rewrite' && !menu.value ? await selectionBox() : caretBox()
  await nextTick()
  guideBox.value?.focus()
}
function closeBar(refocus = true) {
  bar.value = null
  menu.value = false
  if (refocus) props.editor?.commands.focus()
}
function pick(a: Action) {
  actionKey.value = a.key
  menu.value = false
  form.value = Object.fromEntries(
    a.form.filter((f) => f.default !== undefined).map((f) => [f.id, f.default]),
  )
  if (!tray.value) void nextTick(() => guideBox.value?.focus())
}
/** Back from the options to the list of actions, the current one highlighted. */
function backToMenu() {
  menu.value = true
  menuFromOptions = true
  filter.value = ''
  void nextTick(() => {
    menuIndex.value = Math.max(0, shownActions.value.indexOf(current.value!))
    guideBox.value?.focus()
  })
}
function onMenuKey(e: KeyboardEvent) {
  const n = shownActions.value.length
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
    e.preventDefault()
    menuIndex.value = (menuIndex.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
  } else if (e.key === 'Tab' && !e.shiftKey && n) {
    e.preventDefault()
    pick(shownActions.value[menuIndex.value]!)
  } else if (e.key === 'Escape' && menuFromOptions) {
    e.preventDefault()
    e.stopPropagation()
    menu.value = false
    void nextTick(() => guideBox.value?.focus())
  }
}

// ---------------------------------------------------------------- @ mentions in the guide

/** World entries matching the `@word` before the guide's caret. */
const mention = ref<{ query: string; at: number } | null>(null)
const mentionIndex = ref(0)
const mentions = computed(() => {
  const m = mention.value
  const w = shiro.book()?.world
  if (!m || !w) return []
  const q = m.query.toLowerCase()
  return w
    .list()
    .filter((e) => [e.name, ...e.aliases].some((n) => n.toLowerCase().includes(q)))
    .slice(0, 6)
})
function onGuideInput() {
  const el = guideBox.value
  if (!el) return
  const upto = guide.value.slice(0, el.selectionStart ?? guide.value.length)
  const hit = /(^|\s)@([\p{L}\p{M}\p{N}’'-]*)$/u.exec(upto)
  mention.value = hit ? { query: hit[2]!, at: upto.length - hit[2]!.length - 1 } : null
  mentionIndex.value = 0
}
function pickMention(name: string) {
  const m = mention.value
  const el = guideBox.value
  if (!m || !el) return
  const end = m.at + 1 + m.query.length
  // The name goes in plain: the guide reaches World through the names it holds.
  guide.value = `${guide.value.slice(0, m.at)}${name} ${guide.value.slice(end)}`
  mention.value = null
  void nextTick(() => {
    el.focus()
    const caret = m.at + name.length + 1
    el.setSelectionRange(caret, caret)
  })
}
function onGuideKey(e: KeyboardEvent) {
  // Backspace in an empty guide steps back to the actions, as in a command palette. The rewrite
  // box has no list: there it drops the action named before the words. The tray shows its actions.
  const el = e.target as HTMLInputElement
  if (e.key === 'Backspace' && tray.value) return
  if (e.key === 'Backspace' && !guide.value && !el.selectionEnd && mode.value === 'rewrite') {
    if (presetAction.value) {
      e.preventDefault()
      ownWords()
    }
    return
  }
  if (e.key === 'Backspace' && !guide.value && !el.selectionEnd) {
    e.preventDefault()
    backToMenu()
    return
  }
  if (!mention.value || !mentions.value.length) return
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const n = mentions.value.length
    mentionIndex.value = (mentionIndex.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault()
    pickMention(mentions.value[mentionIndex.value]!.name)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    mention.value = null
  }
}

async function submit() {
  if (menu.value) {
    const a = shownActions.value[menuIndex.value]
    if (a) pick(a)
    return
  }
  const a = current.value
  if (!a) return
  // The free rewrite needs the writer's words: an empty box asks for them, it does not guess.
  if (mode.value === 'rewrite' && a.key === `${CORE}rewrite` && !guide.value.trim()) {
    guideBox.value?.focus()
    return
  }
  actions.setWritePrefs({
    length: length.value === 'scenes' ? 'paragraph' : length.value,
    variants: variants.value,
  })
  // The caret goes back to the text, where the ghost and its keys live.
  closeBar(a.kind !== 'analyze' && a.kind !== 'chat')
  if (a.kind === 'chat') {
    // Brainstorm and the like: a conversation in the panel, the guide as its first message.
    await actions.runAndDeliver(a, { place: { scene: props.scene! }, guide: guide.value })
    return
  }
  if (a.kind === 'analyze') {
    await actions.runAndDeliver(a, {
      place: { scene: props.scene! },
      guide: guide.value,
      form: form.value,
    })
    props.editor?.commands.focus()
    return
  }
  if (a.kind === 'rewrite') return rewrite(a, guide.value)
  if (length.value === 'scenes') {
    // The list is in the bar; Write starts the background job with the scenes ticked.
    if (!nextTicked.value) return
    void nextScenes.start({ guide: guide.value, model: modelRef.value })
    return
  }
  await write(a)
}

// Next scenes: choosing it turns the bar into the list of scenes to draft (AI spec section 3.4).
watch(length, (l) => {
  if (l === 'scenes' && bar.value && props.scene)
    nextScenes.choose(props.scene, { guide: guide.value, model: modelRef.value })
  else if (l !== 'scenes') nextScenes.choosing = null
})
const nextTicked = computed(() => nextScenes.choosing?.scenes.filter((x) => x.ticked).length ?? 0)
const goLabel = computed(() =>
  length.value === 'scenes' && current.value?.kind === 'write'
    ? t('inline.next.start', { n: nextTicked.value }, nextTicked.value)
    : current.value?.kind === 'write' || current.value?.kind === 'rewrite'
      ? t('inline.write')
      : t('inline.run'),
)

/** Plan beats first, then write the rest of the scene from them. */
async function planBeats() {
  const beats = actions.find('beats')
  if (!beats || !props.scene) return
  closeBar(false)
  const ok = await actions.runAndDeliver(beats, {
    place: { scene: props.scene },
    guide: guide.value,
  })
  if (ok) await openBar({ guide: guide.value })
}

// ---------------------------------------------------------------- ghost text

const ghost = shallowRef<{
  action: Action
  texts: string[]
  findings: GuardFinding[][]
  index: number
  busy: boolean
  model: string
  sep: string
  run: {
    guide: string
    length: WriteLength
    variants: number
    temperature: number
    model: ModelRef | null
  }
  /** A Next scenes draft, cleared once accepted or dismissed. */
  draft?: boolean
  /** Rest of scene by beats: each variant's beat starts, the beats' titles, the first beat. */
  beats?: { titles: string[]; breaks: number[][]; from: number }
  /** Text kept from before "Write again from here", which the new beats follow. */
  kept?: string
  /** The context inspector's run for this write. */
  inspect?: string
} | null>(null)
/** The beat under the pointer, for "Accept up to here" and "Write again from here". */
const hoverBeat = ref(0)
let abort: AbortController | null = null
/**
 * The writing mark (the busy dot) waits a beat before it shows: a call Shiro Cloud turns down at
 * once, for want of credits, never starts it, and the tooltip in the corner says why instead.
 */
const MARK_DELAY = 300
let markTimer: ReturnType<typeof setTimeout> | undefined
/** Where the mark goes once it shows, and where the first words land before it does. */
let markAt: number | null = null

/** What goes between the text before the caret and new prose. */
function separator(len: WriteLength): string {
  const ed = props.editor!
  const { $head } = ed.state.selection
  const before = $head.parent.textBetween(0, $head.parentOffset, ' ', ' ')
  const after = $head.parent.textBetween($head.parentOffset, $head.parent.content.size, ' ', ' ')
  if (!before.trim()) return ''
  if (after.trim() || len === 'sentence') return /\s$/.test(before) ? '' : ' '
  return '\n\n'
}

/**
 * The text around the caret for Shiro. In the continuous view the other scenes stand around it,
 * but never one the writer hid from Shiro.
 */
function place() {
  const ed = props.editor!
  const pos = ed.state.selection.head
  const doc = ed.state.doc
  const hidden: { from: number; to: number }[] = []
  doc.forEach((n, at) => {
    if (
      n.type.name === 'sceneSection' &&
      hiddenFromShiro(workspace.vault?.node(String(n.attrs.id)))
    )
      hidden.push({ from: at, to: at + n.nodeSize })
  })
  const text = (from: number, to: number) => {
    const parts: string[] = []
    let at = from
    for (const r of hidden) {
      if (r.to <= at || r.from >= to) continue
      if (r.from > at) parts.push(doc.textBetween(at, r.from, '\n\n', ' '))
      at = Math.max(at, r.to)
    }
    if (at < to) parts.push(doc.textBetween(at, to, '\n\n', ' '))
    return parts.filter((p) => p.trim()).join('\n\n')
  }
  return { scene: props.scene!, before: text(0, pos), after: text(pos, doc.content.size) }
}

async function write(a: Action, again = false, fromHere?: number, model?: ModelRef) {
  const ed = props.editor
  if (!ed || !props.scene) return
  // An AI command run in a scene of their own: the welcome checklist's /continue line.
  checkInBook('command')
  // Write again from a beat: keep the beats before it, write the rest after them.
  const prev = ghost.value
  const keepBeats = fromHere !== undefined && prev?.beats ? fromHere : 0
  const keptText =
    keepBeats && prev?.beats
      ? (prev.kept ?? '') +
        (prev.texts[prev.index] ?? '').slice(
          0,
          prev.beats.breaks[prev.index]?.[keepBeats] ?? undefined,
        )
      : ''
  const run =
    again && ghost.value
      ? ghost.value.run
      : {
          guide: guide.value,
          length: (length.value === 'scenes' ? 'paragraph' : length.value) as WriteLength,
          variants: variants.value,
          temperature: CREATIVITY[creativity.value],
          model: model ?? modelRef.value,
        }
  abort?.abort()
  abort = new AbortController()
  const mine = abort
  const pos = getGhost(ed.state)?.pos ?? ed.state.selection.head
  const sep = again && ghost.value ? ghost.value.sep : separator(run.length)
  ghost.value = {
    action: a,
    texts: Array.from({ length: run.variants }, () => ''),
    findings: [],
    index: 0,
    busy: true,
    model: modelName(actions.modelRef(a, run.length, run.model)),
    sep,
    run,
    ...(keptText ? { kept: keptText.replace(/\s+$/, '') } : {}),
  }
  clearTimeout(markTimer)
  markAt = pos
  // Text kept from before shows at once; a fresh write marks its place after a beat.
  if (keptText) setGhost(ed.view, { pos, text: sep + keptText, busy: true })
  else
    markTimer = setTimeout(() => {
      if (abort === mine && ghost.value?.busy && !getGhost(ed.state))
        setGhost(ed.view, { pos, text: sep, busy: true })
    }, MARK_DELAY)
  const at = place()
  const r = await actions.run(a, {
    place: keptText ? { ...at, before: `${at.before}${sep}${keptText}` } : at,
    followBeats: followBeats.value,
    ...(keepBeats && prev?.beats ? { fromBeat: prev.beats.from + keepBeats } : {}),
    guide: run.guide,
    length: run.length,
    variants: run.variants,
    temperature: run.temperature,
    model: run.model,
    signal: abort.signal,
    again: () => void write(a, true),
    lighter: (m) => void write(a, false, undefined, m),
    onRun: (id) => {
      if (ghost.value) ghost.value = { ...ghost.value, inspect: id }
    },
    onText: (i, text) => {
      const g = ghost.value
      if (!g) return
      const texts = [...g.texts]
      texts[i] = text
      ghost.value = { ...g, texts }
      if (i === g.index) showGhost(true)
    },
  })
  const g = ghost.value
  if (!g) return
  if (!r || r.kind !== 'write' || !r.variants.some((v) => v.trim())) {
    // Stopped: what Shiro wrote so far stays, to keep or dismiss like any other.
    if (stopped === mine && g.texts.some((x) => x.trim())) {
      const texts = g.texts.filter((x) => x.trim())
      ghost.value = { ...g, texts, index: Math.min(g.index, texts.length - 1), busy: false }
      showGhost(false)
      return
    }
    dismiss()
    // Back with nothing, and no stop or error to say why: said, rather than nothing happening.
    if (r?.kind === 'write' && stopped !== mine) actions.notice = { text: 'empty:1' }
    return
  }
  // Written again: the earlier versions stay as variants after the new ones, to go back to.
  const earlier =
    again && prev && !prev.beats && !r.beats && !keptText
      ? prev.texts.filter((x) => x.trim() && !r.variants.includes(x))
      : []
  ghost.value = {
    ...g,
    texts: [...r.variants, ...earlier].slice(0, 12),
    findings: r.findings,
    busy: false,
    model: r.model,
    ...(r.beats ? { beats: r.beats } : {}),
  }
  showGhost(false)
}

/** The ghost last dismissed, to bring back with the Write again keys while the caret is there. */
let dismissed: { scene: string; pos: number; ghost: NonNullable<typeof ghost.value> } | null = null
function bringBack(): boolean {
  const ed = props.editor
  const d = dismissed
  if (!ed || !d || d.scene !== props.scene || ghost.value) return false
  if (Math.abs(ed.state.selection.head - d.pos) > 2) return false
  dismissed = null
  ghost.value = d.ghost
  setGhost(ed.view, { pos: ed.state.selection.head, text: shownText(d.ghost).text })
  return true
}

/** The ghost's text and beat starts for the variant shown, after the kept text. */
function shownText(g: NonNullable<typeof ghost.value>) {
  const kept = g.kept ? `${g.kept}\n\n` : ''
  const text = g.sep + kept + (g.texts[g.index] ?? '')
  const offset = g.sep.length + kept.length
  const own = (g.beats?.breaks[g.index] ?? []).map((b) => b + offset).filter((b) => b > 0)
  const breaks = kept ? [offset, ...own.filter((b) => b > offset)] : own
  return { text, breaks }
}

function showGhost(busy: boolean) {
  const ed = props.editor
  const g = ghost.value
  if (!ed || !g) return
  const shown = getGhost(ed.state)
  const pos = shown?.pos ?? markAt ?? ed.state.selection.head
  const { text, breaks } = shownText(g)
  // A draft in place of a template's empty headings stays in their place.
  const replace = g.draft ? shown?.replace : undefined
  setGhost(ed.view, {
    pos,
    text,
    busy,
    ...(breaks.length ? { breaks } : {}),
    ...(replace ? { replace } : {}),
  })
  // The pointer rests on the dot as it is drawn again: the new one is the one under it.
  if (onDot) {
    const under = busy ? document.elementFromPoint(pointer.x, pointer.y) : null
    const dot = under?.closest<HTMLElement>('.ai-ghost-stop') ?? null
    dot?.classList.add('is-hover')
    onDot = !!dot
    stopTip.anchor.value = dot
  }
}

async function accept(part: 'all' | 'word' | 'sentence' | 'paragraph' | { beats: number } = 'all') {
  const ed = props.editor
  const g = ghost.value
  if (!ed || !g || g.busy) return
  await beforeLarge((g.texts[g.index] ?? '').length)
  const taken = acceptGhost(ed.view, part, { o: 'generated', src: g.model, via: 'ghost' })
  if (!taken.trim()) return
  // Shiro's draft of the scene, taken into the book: the scene is drafted now.
  if (g.draft && props.scene) void nextScenes.markDrafted(props.scene)
  const rest = getGhost(ed.state)
  if (rest) {
    // What stays is the ghost as it now reads; beats taken leave the list.
    const gone = (shownText(g).breaks ?? []).filter((b) => b <= taken.length).length
    const left = rest.breaks ?? []
    ghost.value = {
      ...g,
      sep: '',
      kept: undefined,
      texts: g.texts.map((x, i) => (i === g.index ? rest.text : x)),
      ...(g.beats
        ? {
            beats: {
              titles: g.beats.titles.slice(gone),
              from: g.beats.from + gone,
              breaks: g.beats.breaks.map((b, i) => (i === g.index ? left : b)),
            },
          }
        : {}),
    }
    hoverBeat.value = 0
  } else {
    ghost.value = null
    if (g.draft && props.scene) void nextScenes.clearDraft(props.scene)
  }
  setAiMarks(ed.view, [taken.trim()])
  const b = shiro.book()
  if (b && props.scene)
    await logAccepted(b, { scene: props.scene, text: taken, origin: 'generated', model: g.model })
}

/**
 * Keeps the variant shown as an alternative of the scene, not in the book: the scene's text with
 * the variant where the ghost stands, tagged as Shiro's. The text in the book stays as it is.
 */
async function keepAsAlternative() {
  const ed = props.editor
  const g = ghost.value
  const v = workspace.vault
  const scene = props.scene
  if (!ed || !g || g.busy || !v || !scene) return
  const pos = getGhost(ed.state)?.pos ?? ed.state.selection.head
  const variant = g.texts[g.index] ?? ''
  if (!variant.trim()) return
  await saveEverything()
  const body = (await v.readScene(scene)).body
  // Where the ghost stands, found in the Markdown by the plain text on each side of it.
  const before = ed.state.doc.textBetween(Math.max(0, pos - 80), pos, '\n\n')
  const after = ed.state.doc.textBetween(pos, Math.min(ed.state.doc.content.size, pos + 80), '\n\n')
  const at = insertionPoint(body, before, after) ?? body.trimEnd().length
  const text = body.slice(0, at) + g.sep + variant + body.slice(at)
  const taken = new Set(alternatives.listFor(scene).map((a) => a.name.toLowerCase()))
  let n = 1
  let name = t('alternatives.variantName', { n })
  while (taken.has(name.toLowerCase())) name = t('alternatives.variantName', { n: ++n })
  let made: { id: string }
  try {
    made = await alternatives.create(
      scene,
      { name, text, origin: 'shiro', by: 'Shiro', currentName: t('alternatives.original') },
      false,
    )
  } catch {
    emit('say', t('alternatives.failed'))
    return
  }
  const b = shiro.book()
  if (b)
    await logAccepted(b, {
      scene,
      text: variant,
      origin: 'generated',
      model: g.model,
      alternative: made.id,
    })
  dismiss()
  emit('say', t('alternatives.kept', { name }))
}

/** The run whose writing the writer stopped, to keep what it wrote so far. */
let stopped: AbortController | null = null

/** Stops Shiro writing; what it wrote so far stays as the ghost, to keep or dismiss. */
function stop() {
  if (!ghost.value?.busy) return
  stopped = abort
  stopTip.anchor.value = null
  abort?.abort()
}

/** The model's name as the writer knows it, not its file. */
function modelName(ref: ModelRef | null | undefined): string {
  if (!ref) return ''
  return ai.choices.find((c) => refKey(c.ref) === refKey(ref))?.name ?? ref.modelId
}

function dismiss() {
  const g = ghost.value
  const ed = props.editor
  if (g && !g.busy && ed && props.scene && g.texts.some((x) => x.trim()))
    dismissed = {
      scene: props.scene,
      pos: getGhost(ed.state)?.pos ?? ed.state.selection.head,
      ghost: g,
    }
  abort?.abort()
  clearTimeout(markTimer)
  markAt = null
  if (ghost.value?.draft && props.scene) void nextScenes.clearDraft(props.scene, { dropped: true })
  ghost.value = null
  if (props.editor) setGhost(props.editor.view, null)
}

function cycle(step: number) {
  const g = ghost.value
  if (!g || g.texts.length < 2) return
  ghost.value = { ...g, index: (g.index + step + g.texts.length) % g.texts.length }
  showGhost(g.busy)
}

/** Keys while a ghost shows (from the editor's ShiroGhost extension). */
function onGhostKey(k: GhostKey) {
  const g = ghost.value
  if (!g) return false
  if (k === 'keep') {
    if (!g.busy) void keepAsAlternative()
    return true
  }
  if (k === 'dismiss') {
    if (g.busy) stop()
    else dismiss()
  } else if (k === 'next') cycle(1)
  else if (k === 'previous') cycle(-1)
  else if (k === 'again') void write(g.action, true)
  else if (g.busy) return true
  else void accept(k === 'accept' ? 'all' : k)
  return true
}

/**
 * Where the suggestion strip floats: centred over the sheet, near the bottom of what shows of it,
 * so it stays put however long Shiro's text is and wherever the caret is.
 */
const viewport = ref(0)
const onResize = () => viewport.value++
window.addEventListener('resize', onResize)
onBeforeUnmount(() => window.removeEventListener('resize', onResize))
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement)
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p
  return null
}
const ghostBox = computed(() => {
  void viewport.value
  const g = ghost.value
  const ed = props.editor
  if (!ed || !g || g.busy || tray.value) return null
  const dom = ed.view.dom as HTMLElement
  const sheet = pageRect(scroller(dom) ?? dom)
  const text = pageRect(dom)
  const win = pageWindow()
  const bottom = Math.min(win.height, sheet.bottom)
  return {
    x: Math.min(Math.max(text.left + text.width / 2, 16), win.width - 16),
    bottom: Math.max(16, win.height - bottom + 24),
  }
})
/** The ghost's keys, as shown in the strip. */
const keyText = computed(() => ({
  keep: '↵',
  alternative: formatKeys('mod+enter', platform.mac).replace('Enter', '↵'),
  again: formatKeys('tab', platform.mac),
  dismiss: t('settings.shortcuts.esc'),
}))

// The dot after Shiro's streaming text names itself in the shared tooltip. The editor draws the dot
// again with each new word, so the tooltip follows it to the new one.
const stopTip = useTooltip()
/** Where the pointer last came onto the dot, and whether it is still on it. */
const pointer = { x: 0, y: 0 }
let onDot = false
function onStopPointer(e: PointerEvent) {
  pointer.x = e.clientX
  pointer.y = e.clientY
  const dot = (e.target as HTMLElement | null)?.closest?.('.ai-ghost-stop')
  if (e.type === 'pointerover' && dot instanceof HTMLElement && e.pointerType !== 'touch') {
    onDot = true
    stopTip.anchor.value = dot
  } else if (e.type === 'pointerout' && dot && !dot.contains(e.relatedTarget as Node | null)) {
    onDot = false
    stopTip.anchor.value = null
  }
}
watch(
  () => props.editor,
  (ed, _old, onCleanup) => {
    const dom = ed?.view.dom
    if (!dom) return
    dom.addEventListener('pointerover', onStopPointer)
    dom.addEventListener('pointerout', onStopPointer)
    onCleanup(() => {
      dom.removeEventListener('pointerover', onStopPointer)
      dom.removeEventListener('pointerout', onStopPointer)
    })
  },
  { immediate: true },
)
const ghostFindings = computed(() => ghost.value?.findings[ghost.value.index] ?? [])

// A Next scenes draft waits as ghost text at the end of its scene.
watch(
  () => [props.editor, props.scene, nextScenes.drafts] as const,
  ([ed, scene, drafts]) => {
    const d = scene ? drafts[scene] : undefined
    // With AI's first draft wrote it into the scene already: nothing waits as ghost text.
    if (!ed || !d || d.inBook || ghost.value) return
    const write = actions.find('continue')
    if (!write) return
    // In the continuous view, the end of that scene's section.
    const range = sceneRange(ed.state, scene!)
    const end = range ? range.to - 1 : ed.state.doc.content.size - 1
    const text = range ? ed.state.doc.textBetween(range.from, range.to) : ed.state.doc.textContent
    // A scene that holds only a template's empty headings: the draft, laid under them as the
    // template writes them (`layUnder`), shows in their place and takes it when kept.
    const frame = templateFrame(workspace.vault?.bodyOf(scene!) ?? '')
    const said = frame ? layUnder(frame, d.text) : d.text
    const replace = frame ? (range ?? { from: 0, to: ed.state.doc.content.size }) : undefined
    const sep = text.trim() && !replace ? '\n\n' : ''
    ghost.value = {
      action: write,
      texts: [said],
      findings: [],
      index: 0,
      busy: false,
      model: d.model,
      sep,
      run: { guide: '', length: 'scene', variants: 1, temperature: 0.8, model: null },
      draft: true,
    }
    setGhost(ed.view, { pos: end, text: sep + said, ...(replace ? { replace } : {}) })
  },
  { immediate: true },
)

// ---------------------------------------------------------------- rewrites as tracked changes

interface Pending {
  id: string
  /** What the writer asked, for Write again. */
  instruction?: string
  old: string
  /** Where the passage was when the rewrite was asked for: the change follows it from there. */
  from?: number
  to?: number
  /** Accept could not apply: why, said in the popover. */
  error?: string
  texts: string[]
  index: number
  busy: boolean
  why?: string
  model: string
  action: Action
  /** The context inspector's run that wrote it. */
  inspect?: string
}
const pending = ref<Pending[]>([])
const external = shallowRef<AiProposal[]>([])
const openPending = ref<{
  id: string
  x: number
  y: number
  hover?: boolean
  /** A rewrite's review card: in the margin (`side`) or under the passage, `w` wide. */
  card?: boolean
  side?: boolean
  w?: number
} | null>(null)
let seq = 0
/** Changes from Shiro this long or longer get a snapshot of the scene first. */
const LARGE = 600

/** A rewrite read in place, with its review card (not one of Proofread's fixes). */
const inPlace = (p: Pending) => p.action.output.mode !== 'fixes' && !p.why
function drawProposals() {
  const ed = props.editor
  if (!ed) return
  setAiProposals(ed.view, [
    ...external.value,
    ...pending.value
      .filter((p) => p.texts[p.index]?.trim())
      .map((p) => ({
        id: p.id,
        old: p.old,
        new: p.texts[p.index]!,
        ...(p.from !== undefined && p.to !== undefined ? { from: p.from, to: p.to } : {}),
        label: t('inline.proposalLabel', { old: p.old, new: p.texts[p.index]! }),
        // A rewrite reads in place; Proofread's fixes stay as marked changes.
        ...(inPlace(p) ? { inPlace: true } : {}),
      })),
  ])
}
watch([pending, external], drawProposals, { deep: true })

// Rewrites waiting in a scene are kept on this device, so they come back when the scene opens
// again (after another scene, or a reload) instead of being lost with the credits they cost.
const pendingPath = (id: string) => `.shiro/cache/pending/${encodeURIComponent(id)}.json`
/** One scene's editor: the continuous view's positions belong to the view, not to a scene. */
const oneScene = () => props.editor?.state.doc.firstChild?.type.name !== 'sceneSection'
let restoring = false
let saveTimer: ReturnType<typeof setTimeout> | undefined
watch(
  pending,
  (list) => {
    const v = workspace.vault
    const id = props.scene
    if (!v || !id || restoring || !oneScene()) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      const keep = list
        .filter((p) => !p.busy && p.texts.some((x) => x.trim()))
        .map(({ action, busy: _busy, error: _error, ...rest }) => ({ ...rest, action: action.key }))
      void (async () => {
        await v.fs.mkdir('.shiro/cache/pending').catch(() => {})
        if (keep.length) await v.fs.write(pendingPath(id), JSON.stringify(keep)).catch(() => {})
        else if (await v.fs.exists(pendingPath(id)).catch(() => false))
          await v.fs.remove(pendingPath(id)).catch(() => {})
      })()
    }, 400)
  },
  { deep: true },
)
watch(
  () => [props.scene, props.editor] as const,
  async ([id, ed]) => {
    const v = workspace.vault
    if (!v || !id || !ed || !oneScene()) return
    try {
      if (!(await v.fs.exists(pendingPath(id)))) return
      const raw = JSON.parse(await v.fs.read(pendingPath(id))) as (Omit<
        Pending,
        'action' | 'busy'
      > & {
        action: string
      })[]
      const back: Pending[] = []
      for (const r of raw) {
        const action = actions.find(r.action)
        if (action) back.push({ ...r, action, busy: false })
      }
      if (!back.length || props.scene !== id) return
      restoring = true
      pending.value = [...pending.value.filter((p) => !back.some((b) => b.id === p.id)), ...back]
      seq = Math.max(seq, ...back.map((b) => Number(b.id.split(':')[1]) || 0))
      await nextTick()
      restoring = false
    } catch {
      restoring = false
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(saveTimer))

/** Rewrites asked for and not yet answered: the room in the margin waits for them. */
const asking = ref(0)
/** Stops the rewrites being written, from the tray. */
let rewriteStop = new AbortController()
function stopRewrites() {
  rewriteStop.abort()
  rewriteStop = new AbortController()
}
async function rewrite(a: Action, instruction: string, text = selection, model?: ModelRef) {
  asking.value++
  try {
    await rewriteNow(a, instruction, text, model)
  } finally {
    asking.value--
  }
}
async function rewriteNow(a: Action, instruction: string, text = selection, model?: ModelRef) {
  const ed = props.editor
  if (!ed || !props.scene) return
  checkInBook('command')
  const sel = text || selectedText(ed.state).trim()
  if (!sel && a.output.mode !== 'fixes') return
  const id = `local:${++seq}`
  // The selection's place, when it is the passage rewritten: the change is drawn and applied
  // there, across paragraphs too, and a repeated phrase is not mistaken for another.
  const { from: selFrom, to: selTo, empty } = ed.state.selection
  const here =
    !empty && selectedText(ed.state).trim() === sel ? { from: selFrom, to: selTo } : undefined
  // The paragraphs the passage sits in, for actions that read them (`{{paragraph}}`).
  const $from = here ? ed.state.doc.resolve(here.from) : null
  const $to = here ? ed.state.doc.resolve(here.to) : null
  const paragraph =
    $from?.parent.isTextblock && $to?.parent.isTextblock
      ? ed.state.doc.textBetween($from.start(), $to.end(), '\n\n', ' ')
      : undefined
  let inspect = ''
  const run = await actions.run(a, {
    place: { ...place(), selection: sel, ...(paragraph?.trim() ? { paragraph } : {}) },
    guide: instruction,
    signal: rewriteStop.signal,
    // One rewrite at first; Change it… and Again add versions to it (AI spec section 4).
    variants: 1,
    model: model ?? modelRef.value,
    again: () => {
      pending.value = pending.value.filter((p) => p.id !== id)
      void rewrite(a, instruction, sel)
    },
    lighter: (m) => {
      pending.value = pending.value.filter((p) => p.id !== id)
      void rewrite(a, instruction, sel, m)
    },
    onRun: (r) => (inspect = r),
    onText: (i, t) => {
      if (a.output.mode === 'fixes') return
      const cur = pending.value.find((p) => p.id === id)
      const texts = cur ? [...cur.texts] : []
      texts[i] = t
      if (!cur) void nextTick(() => showPending(id))
      const next: Pending = cur
        ? { ...cur, texts }
        : {
            id,
            old: sel,
            ...here,
            texts,
            index: 0,
            busy: true,
            model: '',
            action: a,
            instruction,
          }
      pending.value = [...pending.value.filter((p) => p.id !== id), next]
    },
  })
  if (!run || run.kind !== 'rewrite') {
    pending.value = pending.value.filter((p) => p.id !== id)
    return
  }
  if (run.mode === 'fixes') {
    pending.value = [
      ...pending.value,
      ...run.fixes.map((f) => ({
        id: `local:${++seq}`,
        old: f.old,
        texts: [f.new],
        index: 0,
        busy: false,
        why: f.why,
        model: run.model,
        action: a,
        inspect,
      })),
    ]
    if (!run.fixes.length) actions.notice = { text: 'fixes:0' }
    return
  }
  pending.value = [
    ...pending.value.filter((p) => p.id !== id),
    {
      id,
      old: run.original,
      ...(run.original === sel ? here : {}),
      texts: run.variants,
      index: 0,
      busy: false,
      model: run.model,
      action: a,
      instruction,
      inspect,
    },
  ]
  await nextTick()
  void showPending(id, true)
}

const pendingEl = ref<HTMLElement>()
/**
 * Opens a change's ✓ ✕ at its bottom right (docs/review); `focus` moves the keyboard into it (Esc
 * gives it back). `hover` opens it for a pointer resting on the change: no veil, and it goes when
 * the pointer leaves both.
 */
async function showPending(id: string, focus = false, hover = false) {
  const p = pending.value.find((x) => x.id === id)
  // A rewrite's card makes room for itself in the margin, as its box did; not on a hover, where
  // the lines moving would move the text under the pointer.
  const dom = editorDom()
  if (p && inPlace(p) && !hover && dom && !tray.value) {
    reserve(dom)
    await nextTick()
  }
  const el = editorDom()?.querySelector(`.ai-new[data-proposal="${id}"]`)
  if (tray.value) {
    openPending.value = { id, x: 0, y: 0 }
    el?.scrollIntoView({ block: 'nearest' })
    return
  }
  const r = el ? pageRect(el) : null
  // A rewrite's card goes in the margin beside it, like the box that asked for it.
  const at = r && p && inPlace(p) ? besideText(r.top, r.bottom) : null
  openPending.value = !r
    ? null
    : at
      ? { id, x: at.x, y: at.y, w: at.w, side: at.side, card: true, ...(hover ? { hover } : {}) }
      : { id, x: r.right, y: r.bottom + 4, ...(hover ? { hover } : {}) }
  if (!r) return
  if (!hover) el?.scrollIntoView({ block: 'nearest' })
  if (!focus) return
  await nextTick()
  pendingEl.value?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
}
let leaving: ReturnType<typeof setTimeout> | undefined
function onTextOver(e: MouseEvent) {
  const el = (e.target as HTMLElement | null)?.closest?.('[data-proposal]')
  const id = el?.getAttribute('data-proposal')
  if (!id?.startsWith('local:')) return
  clearTimeout(leaving)
  if (openPending.value && (!openPending.value.hover || openPending.value.id === id)) return
  void showPending(id, false, true)
}
function onTextOut(e: MouseEvent) {
  if (!openPending.value?.hover) return
  const to = e.relatedTarget as HTMLElement | null
  if (to?.closest?.('[data-proposal]') || pendingEl.value?.contains(to)) return
  leaveSoon()
}
function stayOpen() {
  clearTimeout(leaving)
}
function leaveSoon() {
  clearTimeout(leaving)
  leaving = setTimeout(() => {
    if (openPending.value?.hover) openPending.value = null
  }, 260)
}
/** The editor's own element, once it is mounted. */
function editorDom(): HTMLElement | null {
  try {
    return props.editor?.view.dom ?? null
  } catch {
    return null
  }
}
// Listened for on the document: the editor's element may not exist yet when this mounts.
function onDocOver(e: MouseEvent) {
  if (editorDom()?.contains(e.target as Node)) onTextOver(e)
}
function onDocOut(e: MouseEvent) {
  if (editorDom()?.contains(e.target as Node)) onTextOut(e)
}
document.addEventListener('mouseover', onDocOver)
document.addEventListener('mouseout', onDocOut)
onBeforeUnmount(() => {
  clearTimeout(leaving)
  document.removeEventListener('mouseover', onDocOver)
  document.removeEventListener('mouseout', onDocOut)
})
const shown = computed(() => pending.value.find((p) => p.id === openPending.value?.id) ?? null)
function closePending() {
  openPending.value = null
  props.editor?.commands.focus()
}
function pendingKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  closePending()
}
/** The next or previous change in the text from the caret, opened for review. */
function stepPending(step: 1 | -1): boolean {
  const ed = props.editor
  if (!ed) return false
  const ours = new Set(pending.value.map((p) => p.id))
  const list = proposalsInOrder(ed.state).filter((x) => ours.has(x.id) && x.range)
  if (!list.length) return false
  const head = ed.state.selection.head
  const cur = openPending.value?.id
  const i = cur ? list.findIndex((x) => x.id === cur) : -1
  const next =
    i >= 0
      ? list[(i + step + list.length) % list.length]!
      : step > 0
        ? (list.find((x) => x.range!.from > head) ?? list[0]!)
        : (list.findLast((x) => x.range!.to < head) ?? list[list.length - 1]!)
  ed.commands.setTextSelection(next.range!.from)
  void showPending(next.id, true)
  return true
}

/** Before a large change from Shiro goes in, a snapshot of the scene as the writer has it. */
async function beforeLarge(size: number) {
  const ed = props.editor
  const v = workspace.vault
  const id = props.scene
  if (!ed || !v || !id || !v.node(id) || size < LARGE) return
  const name = t('write.snapshotName.beforeShiro')
  // One scene's editor holds its text; the continuous view's holds several, so the file is taken.
  if (ed.state.doc.firstChild?.type.name === 'sceneSection')
    await v.takeSnapshot(id, name, new Date(), { auto: true }).catch(() => {})
  else await v.snapshotText(id, editorMarkdown(ed), name).catch(() => {})
}

async function acceptPending(p: Pending) {
  const ed = props.editor
  if (!ed) return
  const text = p.texts[p.index] ?? ''
  await beforeLarge(Math.max(text.length, p.old.length))
  const at = proposalRange(ed.state, p.id)
  if (!replaceInDoc(ed.view, p.old, text, { o: 'assisted', src: p.model, via: 'rewrite' }, at)) {
    // The passage is gone or changed past recognition: say so, and keep the proposal.
    pending.value = pending.value.map((x) =>
      x.id === p.id ? { ...x, error: t('inline.notFound') } : x,
    )
    return
  }
  pending.value = pending.value.filter((x) => x.id !== p.id)
  openPending.value = null
  peek.value = false
  if (inPlace(p)) {
    // Kept: Shiro's wash drains into the ink, first word to last, and a notice offers Undo.
    setAiMarks(ed.view, [text], 'ai-kept')
    const after = ed.state.doc
    notices.say({
      text: t('inline.kept'),
      icon: 'enso',
      colour: 'indigo',
      key: 'rewrite-kept',
      ms: 4000,
      action: { label: t('review.undo'), run: () => undoKeep(after, text, p.old) },
    })
  } else setAiMarks(ed.view, [text])
  const b = shiro.book()
  if (b && props.scene)
    await logAccepted(b, { scene: props.scene, text, origin: 'assisted', model: p.model })
}
function rejectPending(p: Pending) {
  pending.value = pending.value.filter((x) => x.id !== p.id)
  openPending.value = null
  peek.value = false
}
const notices = useNoticesStore()
/** Undo a kept rewrite: the editor's own undo while nothing changed since, else the old words back. */
function undoKeep(after: unknown, text: string, old: string) {
  const ed = props.editor
  if (!ed) return
  if (ed.state.doc === after) ed.commands.undo()
  else if (!replaceInDoc(ed.view, text, old)) notices.say({ text: t('inline.cannotUndoKeep') })
}

// Versions of a rewrite (AI spec section 4): Change it… rewrites the version shown with the
// writer's note, Again asks for the same rewrite again; each is a new dot, the earlier ones kept.
const changeNote = ref('')
async function addVersion(p: Pending, a: Action, instruction: string, base: string) {
  const ed = props.editor
  if (!ed || !props.scene || p.busy) return
  const slot = p.texts.length
  const set = (f: (x: Pending) => Pending) =>
    (pending.value = pending.value.map((x) => (x.id === p.id ? f(x) : x)))
  set((x) => ({ ...x, busy: true, error: undefined }))
  let inspect = ''
  const run = await actions.run(a, {
    place: { ...place(), selection: base },
    guide: instruction,
    variants: 1,
    model: modelRef.value,
    signal: rewriteStop.signal,
    onRun: (r) => (inspect = r),
    onText: (i, t) => {
      if (i) return
      set((x) => {
        const texts = [...x.texts]
        texts[slot] = t
        return { ...x, texts, index: slot }
      })
    },
  })
  const made = run?.kind === 'rewrite' && run.mode !== 'fixes' ? run.variants[0] : undefined
  set((x) => {
    const texts = x.texts.slice(0, slot)
    if (made?.trim()) texts.push(made)
    return {
      ...x,
      texts,
      index: made?.trim() ? slot : Math.min(x.index, texts.length - 1),
      busy: false,
      ...(made && run ? { model: run.model, inspect } : {}),
    }
  })
}
function changePending(p: Pending) {
  const note = changeNote.value.trim()
  const a = coreRewrite.value
  if (!note || !a) return
  changeNote.value = ''
  void addVersion(p, a, note, p.texts[p.index] ?? p.old)
}
function showVersion(p: Pending, i: number) {
  pending.value = pending.value.map((x) => (x.id === p.id ? { ...x, index: i } : x))
}

// Hold ⌥ (Alt) while a rewrite reads in place: the original shows instead, until it is let go.
const peek = ref(false)
watch(peek, (on) => editorDom()?.classList.toggle('peek-original', on))
function onPeekDown(e: KeyboardEvent) {
  if (e.key === 'Alt' && !e.repeat && pending.value.some((p) => inPlace(p) && !p.busy))
    peek.value = true
}
function onPeekUp(e: KeyboardEvent) {
  if (e.key === 'Alt') peek.value = false
}
const peekOff = () => (peek.value = false)
window.addEventListener('keydown', onPeekDown, true)
window.addEventListener('keyup', onPeekUp, true)
window.addEventListener('blur', peekOff)
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onPeekDown, true)
  window.removeEventListener('keyup', onPeekUp, true)
  window.removeEventListener('blur', peekOff)
  editorDom()?.classList.remove('peek-original')
})
const peekKey = computed(() => (platform.mac ? '⌥' : 'Alt'))

// The room made in the margin stays while a rewrite is asked for, written or reviewed.
watch(
  [bar, openPending, pending, asking],
  () => {
    const open = !!bar.value && mode.value === 'rewrite' && !menu.value
    const writing = asking.value > 0 || pending.value.some((p) => inPlace(p) && p.busy)
    if (!open && !writing && !openPending.value?.card) release()
  },
  { deep: true, flush: 'post' },
)
onBeforeUnmount(release)
async function acceptAll() {
  for (const p of [...pending.value]) if (!p.busy) await acceptPending(p)
}
/** Write again: the same action and instruction on the same passage, as a new version. */
function againPending(p: Pending) {
  if (inPlace(p)) return void addVersion(p, p.action, p.instruction ?? '', p.old)
  pending.value = pending.value.filter((x) => x.id !== p.id)
  openPending.value = null
  void rewrite(p.action, p.instruction ?? '', p.old)
}
function cyclePending(p: Pending, step: number) {
  pending.value = pending.value.map((x) =>
    x.id === p.id ? { ...x, index: (x.index + step + x.texts.length) % x.texts.length } : x,
  )
}

// The review pill counts the rewrites waiting here, steps through them, keeps or discards them all.
const waiting = useWaitingStore()
const me = Symbol('rewrites')
watch(
  [pending, openPending],
  () => {
    const ed = props.editor
    const ready = pending.value.filter((p) => !p.busy && p.texts[p.index]?.trim())
    const order = ed
      ? proposalsInOrder(ed.state)
          .map((x) => x.id)
          .filter((id) => ready.some((p) => p.id === id))
      : []
    const open = openPending.value?.id
    const at = open ? order.indexOf(open) : -1
    waiting.set(me, {
      ai: true,
      tray: tray.value && !!openPending.value,
      count: ready.length,
      index: at < 0 ? null : at,
      step: (d) => void stepPending(d),
      keepAll: acceptAll,
      discardAll: () => {
        pending.value = []
        openPending.value = null
      },
    })
  },
  { deep: true, immediate: true },
)
onBeforeUnmount(() => waiting.set(me, null))

/** A click on a change in the text: one of ours opens here, others go to the panel. */
function onProposal(id: string) {
  if (id.startsWith('local:')) void showPending(id)
  else emit('proposal', id)
}

// ---------------------------------------------------------------- Continue at the end

const hint = ref<{ x: number; y: number } | null>(null)
/**
 * A touch screen has no hint: its row of writing keys over the keyboard has the Write key, and
 * there the keyboard coming and going moves the text under a hint fixed where the caret was.
 */
const noHover = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches
// The hint is fixed at the caret, so a panel opening beside the text, a scroll, or the text losing
// the focus (a menu opening) would leave it stranded, over whatever is there now. It goes then.
let hintWatch: ResizeObserver | null = null
// The text the blur listener is on. Kept, since the editor may be gone (destroyed, or made again)
// by the time the listener comes off, and a gone editor throws on `view.dom`.
let hintDom: HTMLElement | null = null
const dropHint = () => (hint.value = null)
function unwatchHint() {
  hintWatch?.disconnect()
  hintWatch = null
  window.removeEventListener('scroll', dropHint, true)
  window.visualViewport?.removeEventListener('resize', dropHint)
  hintDom?.removeEventListener('blur', dropHint)
  hintDom = null
}
watch(hint, (shown) => {
  unwatchHint()
  const dom = editorDom()
  if (!shown || !dom) return
  window.addEventListener('scroll', dropHint, true)
  window.visualViewport?.addEventListener('resize', dropHint)
  dom.addEventListener('blur', dropHint)
  hintDom = dom
  if (typeof ResizeObserver === 'undefined') return
  let first = true
  hintWatch = new ResizeObserver(() => {
    if (first) first = false
    else hint.value = null
  })
  hintWatch.observe(dom)
})
onBeforeUnmount(unwatchHint)
let idle: ReturnType<typeof setTimeout> | undefined
function onActivity() {
  hint.value = null
  clearTimeout(idle)
  const ed = props.editor
  // The writer typed at the ghost's start: the editor dropped it, so it goes here too. Letters
  // the ghost would have written next were taken from it: what stays is the ghost now.
  const left = ed ? getGhost(ed.state) : null
  if (ed && ghost.value && !left) {
    abort?.abort()
    if (ghost.value.draft && props.scene) void nextScenes.clearDraft(props.scene, { dropped: true })
    ghost.value = null
  } else if (left && ghost.value && !ghost.value.busy) {
    const g = ghost.value
    const full = shownText(g).text
    if (left.text !== full && full.endsWith(left.text))
      ghost.value = {
        ...g,
        sep: '',
        kept: undefined,
        texts: g.texts.map((x, i) => (i === g.index ? left.text : x)),
      }
  }
  if (
    !ed ||
    noHover ||
    props.locked ||
    props.off ||
    ghost.value ||
    bar.value ||
    !ui.editor.continueHint
  )
    return
  idle = setTimeout(() => {
    const e = props.editor
    if (!e || !e.view.hasFocus() || !e.state.selection.empty) return
    const end = e.state.doc.content.size - 1
    const last = e.state.doc.lastChild
    if (e.state.selection.head < end || !last?.textContent.trim()) return
    // Offered only when there is a model to continue with. Without one, the bar it opens could
    // only say so; asked for from the Write bar or the slash menu, it still does.
    const write = actions.find('continue')
    if (!write || !actions.modelRef(write)) return
    const c = pageRect(e.view.coordsAtPos(e.state.selection.head))
    hint.value = { x: c.left + 8, y: c.top }
    // At the end of a line that reaches the window's edge, it steps back inside.
    void nextTick(() => {
      const width = hintEl.value?.offsetWidth
      const most = pageWindow().width - 8 - (width ?? 0)
      if (width && hint.value && hint.value.x > most) hint.value = { ...hint.value, x: most }
    })
  }, 1000)
}
const hintEl = ref<HTMLElement>()
function fromHint() {
  hint.value = null
  void openBar()
}
onBeforeUnmount(() => {
  clearTimeout(idle)
  abort?.abort()
})

/** Keys in the manuscript: Cmd+J, or the writer's keys for it, opens the bar (the slash menu is the editor's own). */
function onKey(e: KeyboardEvent): boolean {
  const ed = props.editor
  if (!ed || props.off) return false
  // Keys that confirm an accent or a conversion belong to the input method.
  if (e.isComposing || e.keyCode === 229 || ed.view.composing) return false
  // Proposed changes, from the keyboard: step through them, accept or reject the one open.
  if (pending.value.length) {
    const mac = platform.mac
    if (matches(e, shortcuts.keys('next-change'), mac)) return stepPending(1)
    if (matches(e, shortcuts.keys('previous-change'), mac)) return stepPending(-1)
    const p = shown.value
    if (p && matches(e, shortcuts.keys('accept-change'), mac)) {
      void acceptPending(p).then(() => stepPending(1))
      return true
    }
    if (p && matches(e, shortcuts.keys('reject-change'), mac)) {
      rejectPending(p)
      stepPending(1)
      return true
    }
  }
  // Variants of a rewrite waiting in the text: the open one, else the latest.
  const bracket = e.code === 'BracketLeft' ? -1 : e.code === 'BracketRight' ? 1 : 0
  if (e.altKey && bracket && !ghost.value) {
    const p = shown.value ?? pending.value.findLast((x) => x.texts.length > 1)
    if (p && p.texts.length > 1) {
      cyclePending(p, bracket)
      return true
    }
  }
  if (!ghost.value && matches(e, shortcuts.keys('write-again'), platform.mac) && bringBack())
    return true
  if (matches(e, shortcuts.keys('write-bar'), platform.mac)) {
    void openBar({ keys: true })
    return true
  }
  return false
}

// A Guided chat reply pointed to an action: open it here.
// It may come from another view: it waits until this scene's editor is up.
watch(
  [() => shiro.requested, () => props.editor, () => props.scene],
  ([r]) => {
    if (!r || !props.editor || !props.scene) return
    if (r.scene && r.scene !== props.scene) return
    shiro.requested = null
    // A request nobody picked up soon after (the scene never opened) is dropped.
    if (Date.now() - r.at > 10_000) return
    const a = actions.find(r.action)
    if (a?.kind === 'analyze' && props.scene)
      void actions.runAndDeliver(a, { place: { scene: props.scene }, guide: r.instruction })
    else {
      // Freshly opened, the caret sits at the top: Continue and the like write at the end.
      if (!r.moved) return void openBar({ action: r.action, guide: r.instruction })
      if (a?.kind !== 'rewrite') props.editor.commands.focus('end')
      // Let the page settle first, so the bar sits under the caret.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => void openBar({ action: r.action, guide: r.instruction })),
      )
    }
  },
  { immediate: true },
)

// ---------------------------------------------------------------- the tray (touch screens)

const trayStage = computed(() => {
  if (!tray.value) return null
  if (bar.value) return 'ask' as const
  if (ghost.value) return ghost.value.busy ? ('writing' as const) : ('done' as const)
  if (shown.value) return shown.value.busy ? ('writing' as const) : ('review' as const)
  return asking.value ? ('writing' as const) : null
})
const trayActions = computed(() => {
  const list = listed.value.map((a) => ({
    key: a.key,
    title: title(a),
    description: actionDescription(a, loc.value),
  }))
  // The free rewrite, or Continue, first: what the tray opens on.
  const lead = mode.value === 'rewrite' ? `${CORE}rewrite` : `${CORE}continue`
  return [...list.filter((a) => a.key === lead), ...list.filter((a) => a.key !== lead)]
})
const noModel = computed(() => !!current.value && !actions.modelRef(current.value))
const trayReady = computed(() => {
  const a = current.value
  if (!a || noModel.value) return false
  if (a.kind === 'rewrite') return a.key !== `${CORE}rewrite` || !!guide.value.trim()
  return a.kind !== 'write' || length.value !== 'scenes' || !!nextTicked.value
})
/** What a proposal says beside its words: why, for Proofread's fixes; flags, for new text. */
const trayNote = computed(() =>
  ghost.value
    ? (ghostFindings.value.length && t('inline.flags', ghostFindings.value.length)) || undefined
    : shown.value?.why,
)
function trayStop() {
  if (ghost.value) stop()
  else stopRewrites()
}
async function trayKeep() {
  haptic('light')
  if (ghost.value) await accept()
  else if (shown.value) {
    await acceptPending(shown.value)
    nextFix()
  }
}
function trayDiscard() {
  if (ghost.value) dismiss()
  else if (shown.value) {
    rejectPending(shown.value)
    nextFix()
  }
}
/** Proofread's fixes are read one after the other: the next one comes up by itself. */
function nextFix() {
  if (pending.value.some((p) => !p.busy && !inPlace(p))) stepPending(1)
}
function trayAgain() {
  if (ghost.value) void write(ghost.value.action, true)
  else if (shown.value) againPending(shown.value)
}
function trayStep(by: 1 | -1) {
  haptic('tick')
  if (ghost.value) cycle(by)
  else if (shown.value) cyclePending(shown.value, by)
}
function trayInspect() {
  const id = ghost.value?.inspect ?? shown.value?.inspect
  if (id) inspector.toggle(id)
}
function trayChange(words: string) {
  if (!shown.value) return
  changeNote.value = words
  changePending(shown.value)
}

defineExpose({
  /** The tray is up: the row of writing keys gives it its place. */
  docked: computed(() => !!trayStage.value),
  openBar,
  onBeat: (n: number) => (hoverBeat.value = n),
  onKey,
  onGhostKey,
  stop,
  onProposal,
  onActivity,
  rewrite: (key: string, instruction = '') => {
    // Shiro is off here (a scene hidden from Shiro): nothing to rewrite with it.
    if (props.off) return
    const a = actions.find(key)
    if (a) void rewrite(a, instruction, props.editor ? selectedText(props.editor.state).trim() : '')
  },
  setExternal: (list: AiProposal[]) => (external.value = list),
  hasGhost: () => !!ghost.value,
})
</script>

<template>
  <Teleport v-if="hint && !bar && !ghost" to="body">
    <button
      ref="hintEl"
      type="button"
      class="continue-hint"
      data-testid="continue-hint"
      :style="{ left: `${hint.x}px`, top: `${hint.y}px` }"
      @mousedown.prevent
      @click="fromHint"
    >
      <AiMark :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('inline.continue') }}
    </button>
  </Teleport>

  <ShiroTray
    v-if="trayStage"
    ref="trayEl"
    v-model:guide="guide"
    v-model:length="length"
    v-model:variants="variants"
    v-model:creativity="creativity"
    v-model:model-key="modelKey"
    v-model:follow-beats="followBeats"
    :stage="trayStage"
    :mode="mode"
    :inset="keyboard"
    :actions="trayActions"
    :action-key="current?.key ?? ''"
    :lengths="lengthOptions"
    :sized="mode === 'write' && current?.kind === 'write'"
    :takes="current?.kind === 'write'"
    :has-beats="hasBeats"
    :models="models"
    :go="mode === 'rewrite' ? t('inline.rewriteGo') : goLabel"
    :ready="trayReady"
    :far="ai.needsConnection('chat', modelRef)"
    :index="ghost?.index ?? shown?.index"
    :count="ghost?.texts.length ?? shown?.texts.length"
    :beat="hoverBeat"
    :beats="ghost?.beats?.titles"
    :note="trayNote"
    :error="shown?.error"
    :alternative="!!ghost && !!scene"
    :inspect="ghost?.inspect ?? shown?.inspect"
    :again="!!ghost || shown?.action.output.mode !== 'fixes'"
    @close="closeBar()"
    @pick="
      (key) => {
        const a = listed.find((x) => x.key === key)
        if (a) pick(a)
      }
    "
    @submit="submit"
    @typed="onGuideInput"
    @field-key="onGuideKey"
    @stop="trayStop"
    @keep="trayKeep"
    @retry="trayAgain"
    @discard="trayDiscard"
    @step="trayStep"
    @beat="(n) => (hoverBeat = n)"
    @keep-to="(n) => accept({ beats: n })"
    @retry-from="(n) => ghost && write(ghost.action, true, n)"
    @as-alternative="keepAsAlternative"
    @inspect="trayInspect"
    @change="trayChange"
    @peek="(on) => (peek = on)"
  >
    <template v-if="mention && mentions.length" #above>
      <div class="tray-mentions" role="listbox" :aria-label="t('inline.mentions')">
        <button
          v-for="e in mentions"
          :key="e.name"
          type="button"
          role="option"
          :aria-selected="false"
          @click="pickMention(e.name)"
        >
          {{ e.name }}
        </button>
      </div>
    </template>
    <template #below>
      <div v-if="length === 'scenes' && nextScenes.choosing" class="next-list tray-next">
        <p v-if="!nextScenes.choosing.scenes.length" class="note">{{ t('inline.next.none') }}</p>
        <ul v-else :aria-label="t('inline.next.title')">
          <li v-for="x in nextScenes.choosing.scenes" :key="x.id">
            <label>
              <input v-model="x.ticked" type="checkbox" />
              <b>{{ x.title }}</b>
              <span>{{ x.chapter }}</span>
            </label>
          </li>
        </ul>
      </div>
      <ActionForm v-if="current?.form.length" v-model="form" :action="current" />
      <p
        v-if="mode === 'write' && length === 'scene' && !hasBeats && current?.kind === 'write'"
        class="note tray-beats"
      >
        {{ t('inline.noBeats') }}
        <button type="button" class="link" @click="planBeats">{{ t('inline.planBeats') }}</button>
      </p>
      <ModelNote v-if="ai.locked" kind="locked" />
      <ModelNote v-else-if="noModel" kind="noModel" :text="t('inline.noModel')" />
    </template>
  </ShiroTray>

  <Teleport v-if="bar && !tray" to="body">
    <div class="inline-backdrop" @mousedown="closeBar()" />
    <form
      class="write-bar"
      :class="{ 'rewrite-box': mode === 'rewrite' && !menu, side: bar.side }"
      role="dialog"
      :aria-label="mode === 'write' ? t('inline.writeBar') : t('inline.rewriteBar')"
      :style="{ left: `${bar.x}px`, top: `${bar.y}px`, ...(bar.w ? { width: `${bar.w}px` } : {}) }"
      @submit.prevent="submit"
      @keydown.escape.prevent="closeBar()"
    >
      <div class="row">
        <AiMark :size="14" :stroke-width="1.8" class="mark" aria-hidden="true" />
        <!-- First step: the actions, filtered by what is typed. -->
        <input
          v-if="menu"
          ref="guideBox"
          v-model="filter"
          class="guide"
          role="combobox"
          aria-expanded="true"
          aria-controls="write-bar-actions"
          aria-autocomplete="list"
          :aria-activedescendant="
            shownActions[menuIndex] ? `write-bar-action-${menuIndex}` : undefined
          "
          :placeholder="t('inline.searchActions')"
          :aria-label="t('inline.searchActions')"
          @keydown="onMenuKey"
        />
        <!-- Rewrite (AI spec section 4): the writer's words first, the quick rewrites under them. -->
        <template v-else-if="mode === 'rewrite'">
          <button
            v-if="presetAction"
            type="button"
            class="pick"
            :title="t('inline.ownWords')"
            @click="ownWords"
          >
            {{ title(presetAction) }} ×
          </button>
          <input
            ref="guideBox"
            v-model="guide"
            class="guide"
            data-testid="rewrite-words"
            :placeholder="presetAction ? t('inline.instruction') : t('inline.rewriteAsk')"
            :aria-label="presetAction ? t('inline.instruction') : t('inline.rewriteAsk')"
            :aria-expanded="!!mention && mentions.length > 0"
            aria-autocomplete="list"
            @input="onGuideInput"
            @keydown="onGuideKey"
          />
          <button
            type="button"
            class="icon"
            :aria-label="t('inline.more')"
            :aria-expanded="more"
            @click="more = !more"
          >
            <MoreHorizontal :size="16" aria-hidden="true" />
          </button>
          <button
            type="submit"
            class="go icon"
            :aria-label="t('inline.rewriteGo')"
            :title="t('inline.rewriteGo')"
            :disabled="!presetAction && !guide.trim()"
          >
            <CornerDownLeft :size="14" aria-hidden="true" />
          </button>
        </template>
        <!-- Second step: the action's options; Tab moves through them, the arrows change one. -->
        <template v-else>
          <button
            type="button"
            class="pick"
            aria-haspopup="listbox"
            :title="t('inline.changeAction')"
            @click="backToMenu"
          >
            {{ current ? title(current) : '' }}
          </button>
          <BarStepper
            v-if="mode === 'write' && current?.kind === 'write'"
            v-model="length"
            :options="lengthOptions"
            :label="t('inline.lengthLabel')"
            @submit="submit"
          />
          <input
            ref="guideBox"
            v-model="guide"
            class="guide"
            :placeholder="mode === 'write' ? t('inline.guide') : t('inline.instruction')"
            :aria-label="mode === 'write' ? t('inline.guide') : t('inline.instruction')"
            :aria-expanded="!!mention && mentions.length > 0"
            aria-autocomplete="list"
            @input="onGuideInput"
            @keydown="onGuideKey"
          />
          <BarStepper
            v-if="
              current &&
              (current.kind === 'write' || current.kind === 'rewrite') &&
              length !== 'scenes'
            "
            v-model="variants"
            :options="variantOptions"
            :label="t('inline.variantsLabel')"
            @submit="submit"
          />
          <button
            type="button"
            class="icon"
            :aria-label="t('inline.more')"
            :aria-expanded="more"
            @click="more = !more"
          >
            <MoreHorizontal :size="16" aria-hidden="true" />
          </button>
          <button
            type="submit"
            class="go"
            :disabled="!current || (length === 'scenes' && !nextTicked)"
          >
            {{ goLabel }} ↵
          </button>
        </template>
      </div>
      <div
        v-if="mode === 'rewrite' && !menu"
        class="quick"
        role="group"
        :aria-label="t('inline.quick')"
      >
        <button
          v-for="a in quick"
          :key="a.key"
          type="button"
          class="chip"
          :title="actionDescription(a, loc)"
          data-testid="rewrite-chip"
          @click="runQuick(a)"
        >
          {{ title(a) }}
        </button>
        <button
          v-if="!typedFinds.length && groups.length"
          type="button"
          class="chip more-chip"
          :aria-expanded="allQuick"
          data-testid="rewrite-more"
          @click="allQuick = !allQuick"
        >
          {{ t('inline.moreQuick') }}
          <ChevronDown :size="12" aria-hidden="true" :class="{ flipped: allQuick }" />
        </button>
      </div>
      <div v-if="mode === 'rewrite' && !menu && allQuick" class="quick-groups">
        <div
          v-for="g in groups"
          :key="g.id"
          class="quick-group"
          role="group"
          :aria-label="t(`inline.groups.${g.id}`)"
        >
          <span class="group-label">{{ t(`inline.groups.${g.id}`) }}</span>
          <button
            v-for="a in g.list"
            :key="a.key"
            type="button"
            class="chip"
            :title="actionDescription(a, loc)"
            @click="runQuick(a)"
          >
            {{ title(a) }}
          </button>
        </div>
      </div>
      <ul
        v-if="menu"
        id="write-bar-actions"
        class="menu"
        role="listbox"
        :aria-label="t('inline.actions')"
      >
        <li
          v-for="(a, i) in shownActions"
          :id="`write-bar-action-${i}`"
          :key="a.key"
          role="option"
          :aria-selected="i === menuIndex"
          @mousemove="menuIndex = i"
          @mousedown.prevent
          @click="pick(a)"
        >
          <b>{{ title(a) }}</b>
          <small>{{ actionDescription(a, loc) }}</small>
        </li>
        <li v-if="!shownActions.length" class="empty" role="presentation">
          {{ t('slash.none') }}
        </li>
      </ul>
      <ul
        v-if="mention && mentions.length"
        class="menu mentions"
        role="listbox"
        :aria-label="t('inline.mentions')"
      >
        <li v-for="(e, i) in mentions" :key="e.name">
          <button
            type="button"
            role="option"
            :aria-selected="i === mentionIndex"
            @mousedown.prevent
            @click="pickMention(e.name)"
          >
            <b>{{ e.name }}</b>
            <small>{{ e.kind }}</small>
          </button>
        </li>
      </ul>
      <div v-if="length === 'scenes' && nextScenes.choosing" class="next-list">
        <p class="note">{{ t('inline.next.hint', { n: MAX_SCENES }) }}</p>
        <p v-if="!nextScenes.choosing.scenes.length" class="note">{{ t('inline.next.none') }}</p>
        <ul v-else :aria-label="t('inline.next.title')">
          <li v-for="x in nextScenes.choosing.scenes" :key="x.id">
            <label>
              <input v-model="x.ticked" type="checkbox" />
              <b>{{ x.title }}</b>
              <span>{{ x.chapter }}</span>
            </label>
          </li>
        </ul>
      </div>
      <ActionForm v-if="current?.form.length" v-model="form" :action="current" />
      <p
        v-if="mode === 'write' && length === 'scene' && !hasBeats && current?.kind === 'write'"
        class="note"
      >
        {{ t('inline.noBeats') }}
        <button type="button" class="link" @click="planBeats">{{ t('inline.planBeats') }}</button>
      </p>
      <div v-if="more" class="more">
        <label v-if="mode === 'write' && hasBeats" class="toggle">
          <input v-model="followBeats" type="checkbox" />
          {{ t('inline.followBeats') }}
        </label>
        <label>
          {{ t('inline.creativity') }}
          <ShiroSelect v-model="creativity">
            <option v-for="c in ['low', 'medium', 'high'] as const" :key="c" :value="c">
              {{ t(`inline.creativityValues.${c}`) }}
            </option>
          </ShiroSelect>
        </label>
        <label>
          {{ t('inline.model') }}
          <ShiroSelect v-model="modelKey">
            <option value="">{{ t('inline.defaultModel') }}</option>
            <option v-for="c in models" :key="refKey(c.ref)" :value="refKey(c.ref)">
              {{ c.name }}
            </option>
          </ShiroSelect>
        </label>
      </div>
      <ModelNote
        v-if="actions.error?.message === 'noModel'"
        kind="noModel"
        :text="t('inline.noModel')"
      />
      <ModelNote v-else-if="actions.error?.message === 'locked'" />
      <p v-if="!(mode === 'rewrite' && !menu)" class="keys key-legend" aria-hidden="true">
        <template v-if="menu">
          <span><kbd>↑</kbd><kbd>↓</kbd>{{ t('slash.keys.move') }}</span>
          <span><kbd>↵</kbd>{{ t('slash.keys.choose') }}</span>
        </template>
        <template v-else>
          <span><kbd>↵</kbd>{{ goLabel }}</span>
          <span><kbd>Tab</kbd>{{ t('inline.keys.options') }}</span>
          <span><kbd>↑</kbd><kbd>↓</kbd>{{ t('inline.keys.change') }}</span>
          <span><kbd>⌫</kbd>{{ t('inline.keys.actions') }}</span>
        </template>
      </p>
    </form>
  </Teleport>

  <Tooltip
    :id="stopTip.id"
    :anchor="ghost?.busy ? stopTip.anchor.value : null"
    :label="t('inline.stop')"
    :status="ghost?.model || undefined"
  />

  <!-- Once Shiro has written: a strip floating over the foot of the sheet. While it writes, the dot
       after its text is the only control (Stop), with Esc. -->
  <Teleport v-if="ghost && ghostBox" to="body">
    <div
      class="ghost-bar"
      role="toolbar"
      :aria-label="t('inline.ghost')"
      :style="{ left: `${ghostBox.x}px`, bottom: `${ghostBox.bottom}px` }"
      @mousedown.prevent
    >
      <span class="label" :title="ghost.model || undefined">{{ t('inline.suggestion') }}</span>
      <span v-if="ghost.texts.length > 1" class="variants-nav">
        <button
          type="button"
          class="icon"
          :aria-label="t('inline.previousVariant')"
          @click="cycle(-1)"
        >
          <ChevronLeft :size="14" aria-hidden="true" />
        </button>
        {{ ghost.index + 1 }} / {{ ghost.texts.length }}
        <button type="button" class="icon" :aria-label="t('inline.nextVariant')" @click="cycle(1)">
          <ChevronRight :size="14" aria-hidden="true" />
        </button>
      </span>
      <template v-if="ghost.beats && ghost.beats.titles.length > 1">
        <!-- The beat the next two act on: by keyboard or tap, not only by hovering it. -->
        <span class="variants-nav" role="group" :aria-label="t('inline.beatChoice')">
          <button
            type="button"
            class="icon"
            :aria-label="t('inline.previousBeat')"
            :disabled="hoverBeat <= 0"
            @click="hoverBeat = Math.max(0, hoverBeat - 1)"
          >
            <ChevronLeft :size="14" aria-hidden="true" />
          </button>
          <span aria-live="polite">{{
            t('inline.beatOf', { n: hoverBeat + 1, total: ghost.beats.titles.length })
          }}</span>
          <button
            type="button"
            class="icon"
            :aria-label="t('inline.nextBeat')"
            :disabled="hoverBeat >= ghost.beats.titles.length - 1"
            @click="hoverBeat = Math.min(ghost.beats.titles.length - 1, hoverBeat + 1)"
          >
            <ChevronRight :size="14" aria-hidden="true" />
          </button>
        </span>
        <button
          type="button"
          :title="ghost.beats.titles[hoverBeat]"
          @click="accept({ beats: hoverBeat + 1 })"
        >
          {{ t('inline.acceptUpTo', { n: hoverBeat + 1 }) }}
        </button>
        <button
          type="button"
          :title="ghost.beats.titles[hoverBeat]"
          @click="write(ghost.action, true, hoverBeat)"
        >
          {{ t('inline.againFrom', { n: hoverBeat + 1 }) }}
        </button>
      </template>
      <span
        v-if="ghostFindings.length"
        class="flag"
        :title="ghostFindings.map((f) => f.message).join(', ')"
        >{{ t('inline.flags', ghostFindings.length) }}</span
      >
      <span class="choices">
        <button type="button" class="primary" @click="accept()">
          {{ t('inline.keep') }} <kbd>{{ keyText.keep }}</kbd>
        </button>
        <button type="button" @click="write(ghost.action, true)">
          {{ t('inline.again') }} <kbd>{{ keyText.again }}</kbd>
        </button>
        <button
          v-if="scene"
          type="button"
          data-testid="ghost-keep"
          :title="t('inline.alternativeHint')"
          @click="keepAsAlternative"
        >
          {{ t('inline.alternative') }} <kbd>{{ keyText.alternative }}</kbd>
        </button>
        <button type="button" @click="dismiss">
          {{ t('inline.dismiss') }} <kbd>{{ keyText.dismiss }}</kbd>
        </button>
        <button
          v-if="ghost.inspect"
          type="button"
          class="icon"
          :aria-label="t('inspect.open')"
          :title="t('inspect.open')"
          :data-inspect-for="ghost.inspect"
          :aria-expanded="inspector.shown === ghost.inspect"
          @click="inspector.toggle(ghost.inspect)"
        >
          <FileSearch :size="14" aria-hidden="true" />
        </button>
      </span>
    </div>
  </Teleport>

  <Teleport v-if="shown && openPending && !tray" to="body">
    <div v-if="!openPending.hover" class="inline-backdrop" @mousedown="openPending = null" />
    <!-- A rewrite read in place: its card beside it, in the margin (AI spec section 4). -->
    <div
      v-if="openPending.card"
      ref="pendingEl"
      class="rewrite-card"
      :class="{ side: openPending.side }"
      role="dialog"
      :aria-label="t('inline.rewriteLabel')"
      :aria-describedby="`change-${shown.id.replace(':', '-')}`"
      :style="{
        left: `${openPending.x}px`,
        top: `${openPending.y}px`,
        width: `${openPending.w}px`,
      }"
      data-testid="rewrite-card"
      @keydown="pendingKey"
      @mouseenter="stayOpen"
      @mouseleave="openPending.hover && leaveSoon()"
    >
      <span :id="`change-${shown.id.replace(':', '-')}`" class="sr-only">{{
        t('inline.proposalLabel', { old: shown.old, new: shown.texts[shown.index] ?? '' })
      }}</span>
      <div class="card-head">
        <AiMark :size="14" :busy="shown.busy" class="card-mark" aria-hidden="true" />
        <span class="card-label" :title="t('inline.originalHint', { key: peekKey })">{{
          t('inline.rewriteLabel')
        }}</span>
        <span
          v-if="shown.texts.length > 1"
          class="dots"
          role="group"
          :aria-label="t('inline.versions')"
        >
          <button
            v-for="(_, i) in shown.texts"
            :key="i"
            type="button"
            class="dot"
            :class="{ on: i === shown.index }"
            :aria-label="t('inline.version', { n: i + 1 })"
            :aria-pressed="i === shown.index"
            data-testid="rewrite-version"
            @click="showVersion(shown, i)"
          />
        </span>
        <IconButton
          :label="t('inline.originalHint', { key: peekKey })"
          :size="26"
          :pressed="peek"
          data-testid="rewrite-original"
          @pointerdown="peek = true"
          @pointerup="peek = false"
          @pointerleave="peek = false"
        >
          <Eye :size="14" aria-hidden="true" />
        </IconButton>
      </div>
      <span v-if="shown.error" class="why error" role="alert">{{ shown.error }}</span>
      <form class="change-it" @submit.prevent="changePending(shown)">
        <input
          v-model="changeNote"
          class="guide"
          data-testid="rewrite-change"
          :placeholder="t('inline.changeIt')"
          :aria-label="t('inline.changeIt')"
          :disabled="shown.busy"
        />
      </form>
      <div class="card-foot">
        <IconButton
          :label="t('inline.another')"
          :size="26"
          :disabled="shown.busy"
          data-testid="rewrite-again"
          @click="againPending(shown)"
        >
          <RotateCw :size="14" aria-hidden="true" />
        </IconButton>
        <IconButton
          v-if="!shown.busy && shown.inspect"
          :label="t('inspect.open')"
          :size="26"
          :data-inspect-for="shown.inspect"
          :aria-expanded="inspector.shown === shown.inspect"
          @click="inspector.toggle(shown.inspect)"
        >
          <FileSearch :size="14" aria-hidden="true" />
        </IconButton>
        <KeepMarks
          class="change-marks"
          :busy="shown.busy"
          @keep="acceptPending(shown)"
          @discard="rejectPending(shown)"
        />
      </div>
    </div>
    <div
      v-else
      ref="pendingEl"
      class="ghost-bar change"
      role="dialog"
      :aria-label="t('inline.change')"
      :aria-describedby="`change-${shown.id.replace(':', '-')}`"
      :style="{ left: `${openPending.x}px`, top: `${openPending.y}px` }"
      data-testid="change-marks"
      @keydown="pendingKey"
      @mouseenter="stayOpen"
      @mouseleave="openPending.hover && leaveSoon()"
    >
      <span :id="`change-${shown.id.replace(':', '-')}`" class="sr-only">{{
        t('inline.proposalLabel', { old: shown.old, new: shown.texts[shown.index] ?? '' })
      }}</span>
      <span v-if="shown.error" class="why error" role="alert">{{ shown.error }}</span>
      <span v-if="shown.why" class="why">{{ shown.why }}</span>
      <KeepMarks
        class="change-marks"
        :busy="shown.busy"
        @keep="acceptPending(shown)"
        @discard="rejectPending(shown)"
      >
        <span v-if="shown.texts.length > 1" class="variants-nav">
          <IconButton
            :label="t('inline.previousVariant')"
            :size="26"
            @click="cyclePending(shown, -1)"
          >
            <ChevronLeft :size="14" aria-hidden="true" />
          </IconButton>
          {{ shown.index + 1 }}/{{ shown.texts.length }}
          <IconButton :label="t('inline.nextVariant')" :size="26" @click="cyclePending(shown, 1)">
            <ChevronRight :size="14" aria-hidden="true" />
          </IconButton>
        </span>
        <IconButton
          v-if="shown.action.output.mode !== 'fixes'"
          :label="t('review.again')"
          :size="26"
          :disabled="shown.busy"
          @click="againPending(shown)"
        >
          <RotateCw :size="14" aria-hidden="true" />
        </IconButton>
        <IconButton
          v-if="!shown.busy && shown.inspect"
          :label="t('inspect.open')"
          :size="26"
          :data-inspect-for="shown.inspect"
          :aria-expanded="inspector.shown === shown.inspect"
          @click="inspector.toggle(shown.inspect)"
        >
          <FileSearch :size="14" aria-hidden="true" />
        </IconButton>
      </KeepMarks>
    </div>
  </Teleport>
</template>

<style scoped>
.tray-mentions {
  display: flex;
  gap: 6px;
  margin: 0 -16px;
  padding: 0 16px;
  overflow-x: auto;
  scrollbar-width: none;
}
.tray-mentions button {
  flex: none;
  height: var(--touch-target);
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
}
.tray-next label {
  align-items: center;
  min-height: var(--touch-target);
}
.tray-beats {
  margin: 0;
}
.tray-beats .link {
  min-height: var(--touch-target);
}
.next-list ul {
  max-height: 200px;
  margin: 4px 0 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}
.next-list label {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 3px 4px;
}
.next-list span {
  color: var(--ink-muted);
}
.more .toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.mentions small {
  text-transform: capitalize;
}
.inline-backdrop {
  position: fixed;
  inset: 0;
  z-index: 44;
}
.write-bar {
  position: fixed;
  z-index: 45;
  width: min(640px, calc(100 * var(--vw) - 32px));
  padding: 6px;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
}
.row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.mark {
  flex: none;
  margin: 0 4px;
  color: var(--ai);
}
.pick,
.write-bar button {
  flex: none;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 28px;
  color: var(--ink);
  white-space: nowrap;
}
.write-bar .shiro-select {
  flex: none;
  height: 28px;
  border-radius: var(--radius-pill);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 28px;
  white-space: nowrap;
}
.pick {
  background: var(--ai-soft);
  color: var(--ai);
}
.write-bar button:hover {
  background: var(--hover);
}
.write-bar .shiro-select:hover {
  background: var(--hover);
}
.guide {
  flex: 1;
  min-width: 80px;
  height: 28px;
  border: 0;
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
  outline: none;
}
.go {
  background: var(--ink) !important;
  color: var(--sheet) !important;
}
.menu {
  margin: 6px 0 0;
  padding: 4px 0 0;
  list-style: none;
  max-height: 260px;
  overflow: auto;
}
.menu button,
.menu li[role='option'] {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  height: auto !important;
  padding: 6px 8px !important;
  border-radius: var(--radius-md) !important;
  text-align: left;
  line-height: 1.4 !important;
  white-space: normal !important;
  cursor: default;
}
.menu button[aria-selected='true'],
.menu li[aria-selected='true'] {
  background: var(--hover);
}
.menu .empty {
  padding: 6px 8px;
  color: var(--ink-muted);
}
.keys {
  margin: 6px 0 0;
  padding: 6px 8px 0;
}
.menu small {
  font-weight: 400;
  color: var(--ink-muted);
}
.more {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 6px;
  padding: 6px 8px 0;
}
.more label {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-muted);
}
.note,
.error {
  margin: 6px 8px 0;
  color: var(--ink-muted);
}
.error {
  color: var(--danger);
}
.ghost-bar {
  position: fixed;
  z-index: 40;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  max-width: min(640px, calc(100 * var(--vw) - 32px));
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 26px;
  color: var(--ink);
}
/* Shiro's suggestion, once written: a strip in the wash of its text, floating over the foot of
   the sheet, rectangles not pills (docs/design/README.md, Radii). */
.ghost-bar:not(.change) {
  justify-content: space-between;
  gap: 4px 8px;
  width: max-content;
  padding: 4px 4px 4px 12px;
  border-radius: var(--radius-md);
  background: var(--ai-soft);
  box-shadow:
    var(--shadow-float),
    0 0 0 1px var(--edge);
  transform: translateX(-50%);
}
.ghost-bar .label {
  color: var(--ai);
}
.ghost-bar .choices {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}
/* A change's ✓ ✕ (docs/review): just the raised pair, at the change's bottom right. */
.ghost-bar.change {
  z-index: 45;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  padding: 0;
  background: none;
  box-shadow: none;
  transform: translateX(-100%);
}
.ghost-bar.change .why {
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
.ghost-bar.change .change-marks button {
  height: 26px;
  padding: 0;
  border-radius: calc(var(--radius-md) - 2px);
}
.ghost-bar button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  font: inherit;
  color: inherit;
}
.ghost-bar:not(.change) button {
  border-radius: var(--radius-sm);
}
.ghost-bar button:hover {
  background: var(--hover);
}
.ghost-bar:not(.change) button:hover {
  background: var(--sheet);
}
.ghost-bar .primary {
  background: var(--ai-soft);
  color: var(--ai);
}
.ghost-bar:not(.change) .primary {
  background: var(--sheet);
}
.ghost-bar .icon,
.write-bar .icon {
  padding: 0 4px;
}
.ghost-bar kbd {
  font: var(--type-ui-caption);
  line-height: 1;
  opacity: 0.7;
}
.variants-nav {
  display: inline-flex;
  align-items: center;
  color: var(--ink-muted);
}
.status,
.model,
.why {
  padding: 0 8px;
  color: var(--ink-muted);
}
.why {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.flag {
  padding: 0 8px;
  color: var(--danger);
}
/* The rewrite box: one line for the writer's words, the quick rewrites under it. */
.write-bar.rewrite-box {
  padding: 6px 6px 8px;
}
.write-bar.rewrite-box.side {
  animation: box-in 180ms cubic-bezier(0.2, 0.8, 0.3, 1) both;
}
.quick,
.quick-group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px 4px 0;
}
.write-bar .chip {
  height: 26px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 26px;
}
.write-bar .chip:hover,
.write-bar .chip:focus-visible {
  background: var(--ai-soft);
  color: var(--ai);
}
.write-bar .more-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--ink-muted);
}
.more-chip .flipped {
  transform: rotate(180deg);
}
.quick-groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr));
  gap: 6px 8px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--line);
}
.quick-group {
  align-content: flex-start;
  padding: 0 4px;
}
.group-label {
  width: 100%;
  font: var(--type-ui-caption);
  font-weight: 600;
  color: var(--ink-faint);
}
.go.icon {
  width: 28px;
  padding: 0 !important;
  justify-content: center;
  display: inline-grid !important;
  place-items: center;
}
.go:disabled {
  opacity: 0.35;
}
/* A rewrite's review card, beside it in the margin. */
.rewrite-card {
  position: fixed;
  z-index: 45;
  display: grid;
  gap: 6px;
  padding: 6px;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-meta);
  color: var(--ink);
  animation: box-in 180ms cubic-bezier(0.2, 0.8, 0.3, 1) both;
}
.card-head,
.card-foot {
  display: flex;
  align-items: center;
  gap: 4px;
}
.card-head {
  padding-left: 6px;
}
.card-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--ai);
}
.card-foot {
  justify-content: flex-end;
}
.card-foot .change-marks {
  margin-left: auto;
}
.dots {
  display: inline-flex;
  align-items: center;
}
.dot {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 22px;
  padding: 0;
  border: 0;
  background: none;
}
.dot::before {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px var(--ink-faint);
  transition:
    background 160ms,
    box-shadow 160ms;
}
.dot.on::before {
  background: var(--ai);
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.change-it .guide {
  width: 100%;
  height: 30px;
  padding: 0 8px;
  border-radius: var(--radius-md);
  box-shadow: inset 0 0 0 1px var(--line);
}
.change-it .guide:focus {
  box-shadow: inset 0 0 0 1px var(--ai);
}
@keyframes box-in {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.98);
  }
}
@media (prefers-reduced-motion: reduce) {
  .write-bar.rewrite-box.side,
  .rewrite-card {
    animation: none;
  }
}
.continue-hint {
  position: fixed;
  z-index: 30;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 24px;
  color: var(--ink-faint);
  transform: translateY(2px);
}
.continue-hint:hover,
.continue-hint:focus-visible {
  background: var(--ai-soft);
  color: var(--ai);
}
</style>
