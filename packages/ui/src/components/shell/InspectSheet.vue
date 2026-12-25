<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  actionTitle,
  displayName,
  profileOf,
  PROVIDERS,
  requestText,
  sectionsOf,
  tokens as estimate,
  type Destination,
  type RequestSection,
  type SentRequest,
  type ToolSpec,
} from '@shiro/ai'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  Coins,
  Copy,
  Cpu,
  MessageSquare,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Wrench,
  X,
} from 'lucide-vue-next'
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
import { useEventListener, useMediaQuery } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFallbackText } from '../../composables/useFallbackLine'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useInspectorStore, type InspectedRun, type SentEntry } from '../../stores/inspector'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import IconButton from '../base/IconButton.vue'
import { taskIcon } from '../settings/aiHistoryView'
import { pageRect, pageWindow } from '../../uiZoom'

// The context inspector: for one chat turn, ghost text or action run, every request exactly as
// sent. It is a drawer drawn as Settings › Requests's (AiHistoryDrawer): a header with the run
// and the steps to the runs around it; the exchange itself (the writer's message and the reply,
// readable at once); the run's facts, label left and value right; where the tokens went, as one
// bar inside a gauge of the model's window; then the parts, each with its size and its first
// words, opening on a page of their own. It stays open beside the conversation (not modal), so
// pointing at another reply's "What Shiro sent" moves it to that run. Docked to the sheet's right
// edge, next to the Shiro panel; a bottom sheet on a phone.
const { t, n, d, locale } = useI18n()
const inspector = useInspectorStore()
const shiro = useShiroStore()
const actions = useActionsStore()
const workspace = useWorkspaceStore()

const open = computed({
  get: () => !!inspector.shown,
  set: (v) => {
    if (!v) inspector.close()
  },
})
const runs = computed(() => inspector.runs)
/**
 * The run shown. Runs change in place (a request recorded, its reply streaming) and only `tick`
 * says so; a fresh copy each time lets everything that reads the run update, the first request
 * of a run sent again among it.
 */
const run = computed(() => {
  void inspector.tick
  const r = inspector.get(inspector.shown)
  return r ? { ...r } : undefined
})
const runIndex = computed(() => runs.value.findIndex((r) => r.id === inspector.shown))
/** Runs are newest first: up is the newer one, down the older. */
function stepRun(by: 1 | -1) {
  const next = runs.value[runIndex.value + by]
  if (next) inspector.show(next.id)
}

const KIND_TASK = {
  chat: 'chat',
  write: 'write',
  rewrite: 'rewrite',
  analyze: 'analyze',
  other: 'background',
} as const
const runIcon = (r: InspectedRun) => taskIcon(KIND_TASK[r.kind])
function runName(r: InspectedRun) {
  const a = r.action ? actions.byKey(r.action) : undefined
  if (a) return actionTitle(a, langOf(locale.value))
  return r.title || t(`inspect.kind.${r.kind}`)
}
const runWhen = (r: InspectedRun) =>
  t('inspect.when', { kind: t(`inspect.kind.${r.kind}`), time: d(new Date(r.at), 'time') })

// ------------------------------------------------------------ the steps of a run

/** Which of the run's requests is shown; a tool loop makes several, one per step. */
const index = ref(0)
const req = computed<SentRequest | undefined>(() => {
  void inspector.tick
  const list = run.value?.requests ?? []
  return list[Math.min(index.value, list.length - 1)]
})
const steps = computed(() => run.value?.requests.length ?? 0)
/** The tools the model called at a step: what the next request carries after this one's messages. */
function callsAfter(i: number): string[] {
  const list = run.value?.requests ?? []
  const a = list[i]
  const b = list[i + 1]
  if (!a || !b) return []
  return b.request.messages
    .slice(a.request.messages.length)
    .flatMap((m) =>
      m.role === 'assistant'
        ? m.content.flatMap((p) => (p.type === 'tool_call' ? [p.name] : []))
        : [],
    )
}
const used = computed(() => [...new Set(callsAfter(index.value))])

// ------------------------------------------------------------ the exchange

/** A note Shiro adds for the model ("[The writer moved to: …]"), not the writer's words. */
const isNote = (s: string) => /^\[[^\]]*\]$/.test(s.trim())
/**
 * The writer's message, as they typed it. A Guided model gets it inside one long message with the
 * scene and the World around it, which the conversation part shows whole.
 */
const message = computed(() => (run.value?.kind === 'chat' ? run.value.title : ''))
/** A reply in a structured shape reads by its answer; the part page keeps it as it came. */
function readable(s: string): string {
  const raw = s.trim()
  if (!raw.startsWith('{')) return raw
  try {
    const o = JSON.parse(raw) as Record<string, unknown>
    for (const k of ['answer', 'reply', 'text', 'message'])
      if (typeof o[k] === 'string' && o[k]) return o[k] as string
  } catch {
    // Still streaming, or not JSON: as it came.
  }
  return raw
}
/** What came back for the whole run: the last step's words. */
const reply = computed(() => {
  const list = run.value?.requests ?? []
  for (let i = list.length - 1; i >= 0; i--) if (list[i]!.reply?.trim()) return list[i]!.reply!
  return ''
})
const sending = computed(() => run.value?.requests.some((r) => r.state === 'sending') ?? false)

// ------------------------------------------------------------ facts

function where(to: Destination) {
  if (to.route === 'local') return t('inspect.where.local', { name: to.name })
  if (to.route === 'cloud')
    return to.upstream
      ? t('inspect.where.cloudVia', { upstream: PROVIDERS[to.upstream].name })
      : t('inspect.where.cloud')
  return t('inspect.where.key', { name: to.name })
}
const ai = useAiStore()
const fallbackText = useFallbackText()
/** Why the run went where it did, when it moved down its chain: "Your OpenRouter key isn’t connected." */
const fellBack = computed(() => {
  const f = run.value ? ai.fellBack[run.value.id] : undefined
  return f ? fallbackText(f).why : ''
})
const destinations = computed(() => {
  const seen = new Map<string, { line: string; host: string; route: Destination['route'] }>()
  for (const r of run.value?.requests ?? []) {
    const line = where(r.to)
    if (!seen.has(line)) seen.set(line, { line, host: r.to.host, route: r.to.route })
  }
  return [...seen.values()]
})
const models = computed(() => {
  const seen = new Map<string, { id: string; name: string }>()
  for (const r of run.value?.requests ?? [])
    seen.set(r.model.id, { id: r.model.id, name: displayName(r.to.provider, r.model.id) })
  return [...seen.values()]
})
const count = (v: number) => t('inspect.tokenCount', { n: n(v, 'count') }, v)

/** What the whole run used and cost, from the providers' own counts. */
const totals = computed(() => {
  const list = run.value?.requests ?? []
  const sum = (f: (r: SentRequest) => number | undefined) =>
    list.reduce((s, r) => s + (f(r) ?? 0), 0)
  const local = list.length > 0 && list.every((r) => r.to.route === 'local')
  const priced = list.filter((r) => r.cost)
  const unit = priced[0]?.cost?.unit
  const value = priced.reduce((s, r) => s + (r.cost?.value ?? 0), 0)
  let cost = ''
  if (local) cost = t('inspect.free')
  else if (unit === 'credits') cost = t('shiro.task.credits', { n: value }, value)
  else if (unit === 'usd')
    cost = n(value, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 3,
    })
  else if (list.some((r) => r.state === 'done')) cost = t('inspect.noPrice')
  return {
    counted: list.some((r) => r.usage),
    input: sum((r) => r.usage?.inputTokens),
    output: sum((r) => r.usage?.outputTokens),
    cached: sum((r) => r.usage?.cachedTokens),
    written: sum((r) => r.usage?.cacheWriteTokens),
    ms: sum((r) => r.ms),
    cost,
  }
})

const settings = computed(() => {
  const r = req.value?.request
  if (!r) return []
  return [
    ...(r.temperature !== undefined
      ? [t('inspect.settings.temperature', { v: r.temperature })]
      : []),
    ...(r.maxTokens ? [t('inspect.settings.maxTokens', { n: n(r.maxTokens, 'count') })] : []),
    ...(r.effort ? [t('inspect.settings.effort', { v: r.effort })] : []),
    ...(r.schema ? [t('inspect.settings.schema', { v: r.schema.name })] : []),
  ]
})

// ------------------------------------------------------------ where the tokens went

type Tint = 'slate' | 'ochre' | 'moss' | 'plum' | 'indigo' | 'vermilion' | 'neutral' | 'reply'
const LAYER_TINTS: Record<string, Tint> = {
  instructions: 'slate',
  system: 'slate',
  project: 'ochre',
  skills: 'plum',
  memory: 'moss',
  untrusted: 'vermilion',
  schema: 'plum',
}
interface Piece {
  role: 'user' | 'note' | 'assistant' | 'call' | 'result'
  label?: string
  text: string
}
interface Part {
  id: string
  kind: 'layer' | 'conversation' | 'tools' | 'reply'
  label: string
  icon: Component
  tint: Tint
  tokens: number
  /** The first words, so the list says what is in each part without opening it. */
  preview: string
  /** What Copy puts on the clipboard. */
  text: string
  pieces?: Piece[]
}

function layerName(label?: string) {
  const k = label ?? 'system'
  return k in LAYER_TINTS ? t(`inspect.layer.${k}`) : k
}
const firstWords = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 140)

const parts = computed<Part[]>(() => {
  const r = req.value
  if (!r) return []
  const sections = sectionsOf(r.request)
  const out: Part[] = []
  const layers = new Map<string, Part>()
  let conversation: Part | undefined
  for (const s of sections) {
    if (s.part === 'system') {
      const key = `layer:${s.label ?? 'system'}`
      let p = layers.get(key)
      if (!p) {
        p = {
          id: key,
          kind: 'layer',
          label: layerName(s.label),
          icon: ScrollText,
          tint: LAYER_TINTS[s.label ?? 'system'] ?? 'vermilion',
          tokens: 0,
          preview: firstWords(s.text),
          text: '',
        }
        layers.set(key, p)
        out.push(p)
      }
      p.tokens += s.tokens
      p.text = p.text ? `${p.text}\n\n${s.text}` : s.text
    } else if (s.part === 'tools') {
      const names = (r.request.tools ?? []).map((x) => x.name)
      out.push({
        id: 'tools',
        kind: 'tools',
        label: t('inspect.part.tools', { n: names.length }, names.length),
        icon: Wrench,
        tint: 'neutral',
        tokens: s.tokens,
        preview: names.join(', '),
        text: s.text,
      })
    } else {
      if (!conversation) {
        conversation = {
          id: 'conversation',
          kind: 'conversation',
          label: t('inspect.part.conversation'),
          icon: MessageSquare,
          tint: 'indigo',
          tokens: 0,
          preview: '',
          text: '',
          pieces: [],
        }
        out.push(conversation)
      }
      conversation.tokens += s.tokens
      conversation.pieces!.push(piece(s))
      conversation.text += `${conversation.text ? '\n\n' : ''}## ${sectionLabel(s)}\n\n${s.text}`
    }
  }
  if (conversation) {
    const said = conversation.pieces!.filter((p) => p.role === 'user')
    const last = said.at(-1)?.text ?? conversation.pieces!.at(-1)?.text ?? ''
    const many = conversation.pieces!.length
    conversation.preview = `${t('inspect.pieces', { n: many }, many)} · ${firstWords(last)}`
  }
  // The split is estimated from the text; the total is what the provider counted.
  const est = out.reduce((s, p) => s + p.tokens, 0)
  const input = r.usage?.inputTokens
  if (input && est) for (const p of out) p.tokens = Math.round((p.tokens / est) * input)
  // Tools go to the model first, then the layers, then the conversation: the bar reads that way.
  out.sort((a, b) => ORDER[a.kind] - ORDER[b.kind])
  if (r.reply || r.state === 'done') {
    const text = r.reply ?? ''
    out.push({
      id: 'reply',
      kind: 'reply',
      label: t('inspect.part.reply'),
      icon: Sparkles,
      tint: 'reply',
      tokens: r.usage?.outputTokens ?? estimate(text),
      preview: text.trim()
        ? firstWords(readable(text))
        : used.value.length
          ? t('inspect.used', { names: used.value.join(', ') })
          : t('inspect.noWords'),
      text,
    })
  }
  return out
})
const ORDER = { tools: 0, layer: 1, conversation: 2, reply: 3 } as const

function piece(s: RequestSection): Piece {
  if (s.part === 'user') return { role: isNote(s.text) ? 'note' : 'user', text: s.text }
  if (s.part === 'assistant') return { role: 'assistant', text: s.text }
  if (s.part === 'tool_call') return { role: 'call', label: s.label, text: s.text }
  return { role: 'result', label: s.label, text: s.text }
}
function sectionLabel(s: RequestSection) {
  switch (s.part) {
    case 'user':
      return t('inspect.part.user')
    case 'assistant':
      return t('inspect.part.assistant')
    case 'tool_call':
      return t('inspect.part.toolCall', { name: s.label ?? '' })
    case 'tool_result':
      return s.label
        ? t('inspect.part.toolResult', { name: s.label })
        : t('inspect.part.toolResultBare')
    default:
      return layerName(s.label)
  }
}

const total = computed(() => parts.value.reduce((s, p) => s + p.tokens, 0))
const share = (v: number) => `${Math.max(v / Math.max(total.value, 1), 0.012) * 100}%`
const pct = (v: number) => n(v, { style: 'percent', maximumFractionDigits: v < 0.1 ? 1 : 0 })
/** The part that weighs most, named when it is most of the request. */
const biggest = computed(() => {
  const sent = parts.value.filter((p) => p.kind !== 'reply')
  const all = sent.reduce((s, p) => s + p.tokens, 0)
  const top = [...sent].sort((a, b) => b.tokens - a.tokens)[0]
  if (!top || !all || top.tokens / all < 0.5 || sent.length < 2) return ''
  return t('inspect.biggest', { name: top.label, pct: pct(top.tokens / all) })
})
/** How much of what the model reads at once this request took. */
const windowUse = computed(() => {
  const r = req.value
  if (!r) return null
  const context = profileOf(r.to.provider, r.model.id).context
  if (!context) return null
  const size = parts.value.reduce((s, p) => s + p.tokens, 0)
  const share = Math.min(size / context, 1)
  return {
    share,
    line: t('inspect.window', { pct: pct(share), n: n(context, 'count') }),
  }
})

const anatomyNote = computed(() =>
  [windowUse.value?.line, req.value?.usage ? t('inspect.estimated') : t('inspect.estimatedAll')]
    .filter(Boolean)
    .join(' '),
)

// ------------------------------------------------------------ a part's page

const tab = ref<string | null>(null)
const part = computed(() => parts.value.find((p) => p.id === tab.value))
watch(
  () => inspector.shown,
  () => {
    index.value = 0
    tab.value = null
    changed.value = false
    copied.value = null
  },
)
// Another step keeps the same part open when it has one.
watch(index, () => {
  if (tab.value && !parts.value.some((p) => p.id === tab.value)) tab.value = null
})

/** Tools, the heaviest first, with what each costs to offer. */
const toolList = computed(() =>
  [...(req.value?.request.tools ?? [])]
    .map((x: ToolSpec) => ({ ...x, tokens: estimate(JSON.stringify(x)) }))
    .sort((a, b) => b.tokens - a.tokens),
)
const pretty = (o: unknown) => JSON.stringify(o, null, 2)

const copied = ref<string | null>(null)
let copyTimer: ReturnType<typeof setTimeout> | undefined
async function copy(what: 'part' | 'run') {
  const text =
    what === 'part'
      ? (part.value?.text ?? '')
      : (run.value?.requests ?? []).map(requestText).join('\n\n---\n\n')
  try {
    await navigator.clipboard.writeText(text)
    copied.value = what
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => (copied.value = null), 1600)
  } catch {
    // The clipboard is refused: nothing to show.
  }
}
onBeforeUnmount(() => clearTimeout(copyTimer))

// ------------------------------------------------------------ World: pin and leave out

function whyText(e: SentEntry) {
  if (e.why === 'named') return t('inspect.world.why.named', { n: e.mentions }, e.mentions)
  return t(`inspect.world.why.${e.why}`)
}
/** Chat runs change their conversation, while it is open; action runs change every action. */
const editable = computed(() => {
  const r = run.value
  if (!r) return false
  if (r.kind === 'chat') {
    void shiro.tick
    return r.conversation === shiro.conv.id
  }
  return !!r.action
})
const pinned = computed<string[]>(() => {
  const r = run.value
  if (r?.kind === 'chat') {
    void shiro.tick
    return shiro.conv.pinned.filter((p) => p.kind === 'entry').map((p) => p.id)
  }
  return inspector.actionWorld.pinned
})
const excluded = computed<string[]>(() => {
  const r = run.value
  if (r?.kind === 'chat') {
    void shiro.tick
    return shiro.conv.excluded ?? []
  }
  return inspector.actionWorld.excluded
})
/** Entries left out that this run did not send, so they can be put back. */
const leftOut = computed(() =>
  excluded.value
    .filter((id) => !run.value?.world.some((e) => e.id === id))
    .map((id) => ({ id, name: workspace.world?.get(id)?.name ?? id })),
)
const changed = ref(false)

function pin(e: { id: string; name: string }) {
  if (run.value?.kind === 'chat') {
    shiro.exclude(e.id, false)
    shiro.pin({ kind: 'entry', id: e.id, label: e.name })
  } else inspector.pinForActions(e.id)
  changed.value = true
}
function leaveOut(e: { id: string }) {
  if (run.value?.kind === 'chat') shiro.exclude(e.id)
  else inspector.excludeForActions(e.id)
  changed.value = true
}
function reset(e: { id: string }) {
  if (run.value?.kind === 'chat') {
    shiro.unpin(e.id)
    shiro.exclude(e.id, false)
  } else inspector.resetForActions(e.id)
  changed.value = true
}

const busy = computed(() =>
  run.value?.kind === 'chat'
    ? shiro.busy
    : !!run.value?.action && actions.running.includes(run.value.action),
)
function again() {
  if (run.value) inspector.again(run.value.id)
}

// ------------------------------------------------------------ where it pops from

/**
 * Like the Inbox, the card grows out of the button that opened it, a pointer at it. A reply's
 * button is in the Shiro panel, so the card sits left of the panel, level with it; a button in the
 * text (the ghost bar's) has it above, or below when there is more room there. Each opener carries `data-inspect-for` with its run, so the card finds the button of the
 * run it shows, also after the writer picks another run from the card. It follows the button as
 * the conversation scrolls. Opened with no button (the command palette), it lies along the
 * sheet's right edge; on a phone it is a sheet from the bottom.
 */
const phone = useMediaQuery('(max-width: 699px)')
const place = ref<Record<string, string>>({})
const side = ref<'end' | 'above' | 'below' | null>(null)
const GAP = 12
const WIDTH = 400

function opener(): HTMLElement | null {
  const id = inspector.shown
  if (!id) return null
  for (const el of document.querySelectorAll<HTMLElement>(`[data-inspect-for="${CSS.escape(id)}"]`))
    if (el.getClientRects().length) return el
  return null
}
function measure() {
  if (!open.value) return
  const { width: vw, height: vh } = pageWindow()
  if (phone.value) {
    place.value = {}
    side.value = null
    return
  }
  const panel = document.querySelector<HTMLElement>('[data-testid="shiro-panel"]')
  const el = opener()
  if (!el) {
    // Its button is gone (a ghost bar that closed): the card stays where it was.
    if (side.value) return
    const left = panel && pageRect(panel).left
    const right = left && left > 0 ? Math.round(vw - left + GAP) : GAP
    place.value = {
      top: `${GAP}px`,
      bottom: `${GAP}px`,
      right: `${right}px`,
      width: `${Math.min(WIDTH, vw - right - GAP)}px`,
    }
    return
  }
  const r = pageRect(el)
  const inPanel = panel?.contains(el) ? pageRect(panel) : null
  if (inPanel) {
    // A reply's button: left of the panel, level with the button, a pointer at it.
    const height = Math.min(vh - 2 * GAP, 720)
    const mid = r.top + r.height / 2
    const top = Math.round(Math.min(Math.max(mid - height / 2, GAP), vh - GAP - height))
    const arrow = Math.round(Math.min(Math.max(mid - top, 20), height - 20))
    const right = Math.round(vw - inPanel.left + GAP)
    place.value = {
      top: `${top}px`,
      height: `${height}px`,
      right: `${right}px`,
      width: `${Math.min(WIDTH, vw - right - GAP)}px`,
      '--pop-arrow': `${arrow}px`,
      transformOrigin: `right ${arrow}px`,
    }
    side.value = 'end'
    return
  }
  // A button in the text (the ghost bar's): above it, or below when there is more room there, so
  // the bar and its Accept stay in view.
  const above = r.top - 2 * GAP
  const below = vh - r.bottom - 2 * GAP
  const up = above >= below
  const height = Math.round(Math.min(up ? above : below, 720))
  // It keeps to the sheet: clear of the Shiro panel when that is open.
  const panelLeft = panel && pageRect(panel).left
  const end = panelLeft && panelLeft > 0 ? panelLeft - GAP : vw - GAP
  const width = Math.min(WIDTH, end - GAP)
  const mid = r.left + r.width / 2
  const left = Math.round(Math.min(Math.max(mid - width / 2, GAP), end - width))
  const arrow = Math.round(Math.min(Math.max(mid - left, 20), width - 20))
  const box: Record<string, string> = {
    left: `${left}px`,
    width: `${width}px`,
    height: `${height}px`,
    '--pop-arrow': `${arrow}px`,
    transformOrigin: `${arrow}px ${up ? 'bottom' : 'top'}`,
  }
  if (up) box.bottom = `${Math.round(vh - r.top + GAP)}px`
  else box.top = `${Math.round(r.bottom + GAP)}px`
  side.value = up ? 'above' : 'below'
  place.value = box
}
let frame = 0
const later = () => {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(measure)
}
useEventListener(window, 'resize', later)
// The conversation scrolls under the button; capture catches every scroller's.
useEventListener(window, 'scroll', later, { capture: true, passive: true })
watch(
  () => [open.value, inspector.shown, phone.value] as const,
  ([on], before) => {
    if (on && !before?.[0]) side.value = null
    if (on) void nextTick(measure)
  },
  { immediate: true },
)
// A run sent again gets its button once its reply ends: the card moves to it then.
watch(
  () => inspector.tick,
  () => open.value && later(),
)
onBeforeUnmount(() => cancelAnimationFrame(frame))

/** A click elsewhere closes the card; focus that leaves it does not (Send again hands the caret
 *  back to the text). Nor does a click on a run's button (it switches or toggles), in a
 *  menu opened from the card, or on a tooltip. */
function onOutside(e: Event) {
  const target = e.target as Element | null
  if (target?.closest?.('[data-inspect-for], .shiro-menu, [role="tooltip"]')) e.preventDefault()
}

const FACT_ICONS = {
  where: Cpu,
  model: Box,
  took: Timer,
  sent: ArrowUpRight,
  received: ArrowDownLeft,
  cost: Coins,
  settings: SlidersHorizontal,
  status: CircleAlert,
}
</script>

<template>
  <DialogRoot v-model:open="open" :modal="false">
    <DialogPortal>
      <DialogContent
        class="inspector"
        :class="phone ? 'phone' : side ? `pop pop-${side}` : 'docked'"
        data-testid="inspector"
        :aria-describedby="undefined"
        :style="place"
        @pointer-down-outside="onOutside"
        @focus-outside.prevent
        @open-auto-focus.prevent
      >
        <header class="head">
          <span class="title">
            <component
              :is="run ? runIcon(run) : Sparkles"
              class="task-icon"
              :size="16"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <span class="name">
              <DialogTitle class="kicker">{{ t('inspect.title') }}</DialogTitle>
              <DropdownMenuRoot v-if="run">
                <DropdownMenuTrigger
                  class="switcher run-switcher"
                  name="run"
                  data-testid="inspect-run"
                  :aria-label="t('inspect.pickRun', { name: runName(run) })"
                >
                  <span class="switcher-name">{{ runName(run) }}</span>
                  <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent class="shiro-menu run-menu" align="start" :side-offset="4">
                    <DropdownMenuItem
                      v-for="r in runs"
                      :key="r.id"
                      class="shiro-menu-item part-item"
                      :class="{ on: r.id === run.id }"
                      @select="inspector.show(r.id)"
                    >
                      <component
                        :is="runIcon(r)"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      />
                      <span class="part-name">{{ runName(r) }}</span>
                      <span class="part-line">{{ d(new Date(r.at), 'time') }}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
              <span v-if="run" class="about">{{ runWhen(run) }}</span>
            </span>
          </span>
          <span class="spacer" />
          <IconButton
            :label="t('inspect.newer')"
            :size="28"
            :disabled="runIndex <= 0"
            data-testid="inspect-newer"
            @click="stepRun(-1)"
          >
            <ChevronUp :size="16" :stroke-width="1.8" aria-hidden="true" />
          </IconButton>
          <IconButton
            :label="t('inspect.older')"
            :size="28"
            :disabled="runIndex < 0 || runIndex >= runs.length - 1"
            data-testid="inspect-older"
            @click="stepRun(1)"
          >
            <ChevronDown :size="16" :stroke-width="1.8" aria-hidden="true" />
          </IconButton>
          <IconButton :label="t('inspect.close')" :size="28" @click="open = false">
            <X :size="16" :stroke-width="1.8" aria-hidden="true" />
          </IconButton>
        </header>

        <div v-if="part" class="part-head">
          <IconButton
            :label="t('inspect.backTo', { name: run ? runName(run) : '' })"
            :size="28"
            data-testid="inspect-back"
            @click="tab = null"
          >
            <ChevronLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
          </IconButton>
          <DropdownMenuRoot>
            <DropdownMenuTrigger
              class="switcher"
              data-testid="inspect-part-name"
              :aria-label="t('inspect.switchPart', { name: part.label })"
            >
              <span class="switcher-name">{{ part.label }}</span>
              <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
                <DropdownMenuItem
                  v-for="x in parts"
                  :key="x.id"
                  class="shiro-menu-item part-item"
                  :class="{ on: x.id === tab }"
                  @select="tab = x.id"
                >
                  <component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true" />
                  <span class="part-name">{{ x.label }}</span>
                  <span class="part-line">{{ count(x.tokens) }}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <span class="spacer" />
          <span class="part-size">{{ count(part.tokens) }}</span>
          <IconButton
            :label="t(copied === 'part' ? 'inspect.copied' : 'inspect.copyPart')"
            :size="28"
            data-testid="inspect-copy-part"
            @click="copy('part')"
          >
            <component
              :is="copied === 'part' ? Check : Copy"
              :size="16"
              :stroke-width="1.8"
              aria-hidden="true"
            />
          </IconButton>
        </div>

        <div class="body">
          <p v-if="!run" class="hint">{{ t('inspect.empty') }}</p>
          <p v-else-if="!run.requests.length" class="hint" role="status">
            {{ t('inspect.nothing') }}
          </p>

          <!-- The run's own page. -->
          <template v-else-if="!part">
            <section class="exchange" :aria-label="t('inspect.exchange')">
              <div v-if="message" class="said" data-testid="inspect-message">
                <span class="who">{{ t('inspect.yourMessage') }}</span>
                <p class="bubble mine">
                  <span class="clamp">{{ message }}</span>
                </p>
              </div>
              <div class="said">
                <span class="who">{{
                  run.kind === 'chat' ? t('inspect.shiroReplied') : t('inspect.cameBack')
                }}</span>
                <button
                  v-if="reply"
                  type="button"
                  class="bubble theirs"
                  data-testid="inspect-reply"
                  :aria-label="t('inspect.openReply')"
                  @click="
                    () => {
                      index = steps - 1
                      tab = 'reply'
                    }
                  "
                >
                  <span class="clamp">{{ readable(reply) }}</span>
                </button>
                <p v-else class="bubble theirs quiet">
                  {{ sending ? t('inspect.state.sending') : t('inspect.noWords') }}
                </p>
              </div>
            </section>

            <dl class="facts">
              <div v-for="(x, i) in destinations" :key="x.line" class="fact top">
                <dt class="lbl">
                  <component
                    :is="FACT_ICONS.where"
                    :size="16"
                    :stroke-width="1.7"
                    aria-hidden="true"
                  />
                  <span>{{ t('inspect.facts.where') }}</span>
                </dt>
                <dd data-testid="inspect-where">
                  <i class="swatch" :class="x.route" aria-hidden="true" />{{ x.line }}
                  <small>{{ x.host }}</small>
                  <small
                    v-if="fellBack && i === destinations.length - 1"
                    data-testid="inspect-fell-back"
                    >{{ fellBack }}</small
                  >
                </dd>
              </div>
              <div class="fact top">
                <dt class="lbl">
                  <component
                    :is="FACT_ICONS.model"
                    :size="16"
                    :stroke-width="1.7"
                    aria-hidden="true"
                  />
                  <span>{{ t('inspect.facts.model', models.length) }}</span>
                </dt>
                <dd data-testid="inspect-model">
                  <template v-for="m in models" :key="m.id">
                    {{ m.name }}
                    <small v-if="m.name !== m.id">{{ m.id }}</small>
                  </template>
                </dd>
              </div>
              <div v-if="totals.ms" class="fact">
                <dt class="lbl">
                  <component
                    :is="FACT_ICONS.took"
                    :size="16"
                    :stroke-width="1.7"
                    aria-hidden="true"
                  />
                  <span>{{ t('inspect.facts.took') }}</span>
                </dt>
                <dd class="num">
                  {{
                    t('inspect.seconds', {
                      n: n(Math.max(totals.ms / 1000, 0.1), { maximumFractionDigits: 1 }),
                    })
                  }}
                  <small v-if="steps > 1">{{ t('inspect.stepCount', { n: steps }, steps) }}</small>
                </dd>
              </div>
              <div v-if="totals.counted" class="fact top">
                <dt class="lbl">
                  <component
                    :is="FACT_ICONS.sent"
                    :size="16"
                    :stroke-width="1.7"
                    aria-hidden="true"
                  />
                  <span>{{ t('inspect.facts.sent') }}</span>
                </dt>
                <dd class="num" data-testid="inspect-sent">
                  {{ count(totals.input) }}
                  <small v-if="totals.cached">{{
                    t('inspect.cacheRead', { n: n(totals.cached, 'count') })
                  }}</small>
                  <small v-if="totals.written">{{
                    t('inspect.cacheWrite', { n: n(totals.written, 'count') })
                  }}</small>
                </dd>
              </div>
              <div v-if="totals.counted" class="fact">
                <dt class="lbl">
                  <component
                    :is="FACT_ICONS.received"
                    :size="16"
                    :stroke-width="1.7"
                    aria-hidden="true"
                  />
                  <span>{{ t('inspect.facts.received') }}</span>
                </dt>
                <dd class="num">{{ count(totals.output) }}</dd>
              </div>
              <div v-if="totals.cost" class="fact">
                <dt class="lbl">
                  <component
                    :is="FACT_ICONS.cost"
                    :size="16"
                    :stroke-width="1.7"
                    aria-hidden="true"
                  />
                  <span>{{ t('inspect.facts.cost') }}</span>
                </dt>
                <dd class="num">{{ totals.cost }}</dd>
              </div>
              <div v-if="settings.length" class="fact top">
                <dt class="lbl">
                  <component
                    :is="FACT_ICONS.settings"
                    :size="16"
                    :stroke-width="1.7"
                    aria-hidden="true"
                  />
                  <span>{{ t('inspect.facts.settings') }}</span>
                </dt>
                <dd>{{ settings.join(' · ') }}</dd>
              </div>
              <div v-if="req && req.state !== 'done'" class="fact top">
                <dt class="lbl">
                  <component
                    :is="FACT_ICONS.status"
                    :size="16"
                    :stroke-width="1.7"
                    aria-hidden="true"
                  />
                  <span>{{ t('inspect.facts.status') }}</span>
                </dt>
                <dd :class="{ err: req.state === 'failed' }">
                  {{ t(`inspect.state.${req.state}`, { error: req.error ?? '' }) }}
                </dd>
              </div>
            </dl>

            <!-- Where the tokens went, for one step of the run. -->
            <section class="anatomy" :aria-label="t('inspect.anatomy')">
              <div class="anatomy-head">
                <h3 class="t-section-title">{{ t('inspect.anatomy') }}</h3>
                <span v-if="steps > 1" class="stepper">
                  <IconButton
                    :label="t('inspect.previousStep')"
                    :size="24"
                    :disabled="index === 0"
                    @click="index--"
                  >
                    <ChevronLeft :size="14" :stroke-width="1.8" aria-hidden="true" />
                  </IconButton>
                  <span class="num">{{ t('inspect.step', { i: index + 1, n: steps }) }}</span>
                  <IconButton
                    :label="t('inspect.nextStep')"
                    :size="24"
                    :disabled="index >= steps - 1"
                    @click="index++"
                  >
                    <ChevronRight :size="14" :stroke-width="1.8" aria-hidden="true" />
                  </IconButton>
                </span>
              </div>
              <div
                v-if="windowUse"
                class="window"
                role="meter"
                :aria-valuenow="Math.round(windowUse.share * 100)"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="windowUse.line"
              >
                <i :style="{ width: `${Math.max(windowUse.share * 100, 0.6)}%` }" />
              </div>
              <div class="bar">
                <button
                  v-for="p in parts"
                  :key="p.id"
                  type="button"
                  :class="`tint-${p.tint}`"
                  :aria-label="`${p.label}, ${count(p.tokens)}`"
                  :title="`${p.label} · ${count(p.tokens)}`"
                  :style="{ flexBasis: share(p.tokens) }"
                  @click="tab = p.id"
                >
                  <span>{{ p.label }}</span>
                </button>
              </div>
              <p v-if="biggest" class="takeaway">{{ biggest }}</p>
              <p class="note">{{ anatomyNote }}</p>
            </section>

            <nav class="parts" :aria-label="t('inspect.sent')" data-testid="inspect-parts">
              <button
                v-for="x in parts"
                :key="x.id"
                type="button"
                class="part"
                :data-part="x.id"
                @click="tab = x.id"
              >
                <span class="tile" :class="`tint-${x.tint}`"
                  ><component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true"
                /></span>
                <span class="part-text">
                  <span class="part-top">
                    <span class="part-name">{{ x.label }}</span>
                    <span class="part-size">{{ count(x.tokens) }}</span>
                  </span>
                  <span class="part-line">{{ x.preview }}</span>
                </span>
                <ChevronRight class="go" :size="14" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </nav>
            <p v-if="used.length" class="hint step-used">
              {{ t('inspect.usedThen', { names: used.join(', ') }) }}
            </p>

            <section
              v-if="run.docs?.length"
              class="world"
              :aria-label="t('inspect.docs.title')"
              data-testid="inspect-docs"
            >
              <h3 class="t-section-title">{{ t('inspect.docs.title') }}</h3>
              <ul class="rows">
                <li v-for="doc in run.docs" :key="doc.id">
                  <span class="name">{{ doc.name }}</span>
                  <span class="why">{{ t('inspect.docs.always') }}</span>
                </li>
              </ul>
            </section>

            <section class="world" :aria-label="t('inspect.world.title')">
              <h3 class="t-section-title">{{ t('inspect.world.title') }}</h3>
              <p v-if="!run.world.length && !(editable && leftOut.length)" class="note">
                {{ t('inspect.world.none') }}
              </p>
              <ul v-else class="rows">
                <li v-for="e in run.world" :key="e.id">
                  <span class="name">{{ e.name }}</span>
                  <span class="why">{{ whyText(e) }}</span>
                  <span v-if="editable && e.why !== 'view'" class="buttons">
                    <button
                      v-if="pinned.includes(e.id) || excluded.includes(e.id)"
                      type="button"
                      class="shiro-button small"
                      @click="reset(e)"
                    >
                      {{
                        pinned.includes(e.id) ? t('inspect.world.unpin') : t('inspect.world.back')
                      }}
                    </button>
                    <template v-else>
                      <button
                        type="button"
                        class="shiro-button small"
                        :aria-label="t('inspect.world.pinLabel', { name: e.name })"
                        @click="pin(e)"
                      >
                        {{ t('inspect.world.pin') }}
                      </button>
                      <button
                        type="button"
                        class="shiro-button small"
                        :aria-label="t('inspect.world.leaveOutLabel', { name: e.name })"
                        @click="leaveOut(e)"
                      >
                        {{ t('inspect.world.leaveOut') }}
                      </button>
                    </template>
                  </span>
                </li>
                <li v-for="e in editable ? leftOut : []" :key="e.id" class="out">
                  <span class="name">{{ e.name }}</span>
                  <span class="why">{{ t('inspect.world.why.excluded') }}</span>
                  <span class="buttons">
                    <button type="button" class="shiro-button small" @click="reset(e)">
                      {{ t('inspect.world.back') }}
                    </button>
                  </span>
                </li>
              </ul>
              <p v-if="editable" class="note">
                {{
                  run.kind === 'chat' ? t('inspect.world.forChat') : t('inspect.world.forActions')
                }}
              </p>
              <p v-else-if="run.kind === 'chat'" class="note">
                {{ t('inspect.world.otherChat') }}
              </p>
            </section>
            <p class="note private">{{ t('inspect.private') }}</p>
          </template>

          <!-- A part's own page. -->
          <div v-else class="page" data-testid="inspect-part">
            <template v-if="part.kind === 'conversation'">
              <template v-for="(p, i) in part.pieces" :key="i">
                <p v-if="p.role === 'note'" class="piece-note">{{ p.text.slice(1, -1) }}</p>
                <div v-else-if="p.role === 'user'" class="said">
                  <span class="who">{{ t('inspect.part.user') }}</span>
                  <p class="bubble mine">{{ p.text }}</p>
                </div>
                <div v-else-if="p.role === 'assistant'" class="said">
                  <span class="who">{{ t('inspect.part.assistant') }}</span>
                  <p class="bubble theirs">{{ readable(p.text) }}</p>
                </div>
                <details v-else class="tool-piece">
                  <summary>
                    <Wrench :size="14" :stroke-width="1.8" aria-hidden="true" />
                    <span>{{
                      p.role === 'call'
                        ? t('inspect.part.toolCall', { name: p.label ?? '' })
                        : p.label
                          ? t('inspect.part.toolResult', { name: p.label })
                          : t('inspect.part.toolResultBare')
                    }}</span>
                    <span class="part-size">{{ count(estimate(p.text)) }}</span>
                  </summary>
                  <pre>{{ p.text }}</pre>
                </details>
              </template>
            </template>

            <template v-else-if="part.kind === 'tools'">
              <p class="hint flush">{{ t('inspect.toolsNote') }}</p>
              <details v-for="x in toolList" :key="x.name" class="tool-piece">
                <summary>
                  <code>{{ x.name }}</code>
                  <span class="part-size">{{ count(x.tokens) }}</span>
                </summary>
                <p class="tool-about">{{ x.description }}</p>
                <pre>{{ pretty(x.parameters) }}</pre>
              </details>
            </template>

            <template v-else-if="part.kind === 'reply'">
              <p v-if="part.text.trim()" class="result">{{ readable(part.text) }}</p>
              <p v-if="used.length" class="hint flush">
                {{ t('inspect.usedThen', { names: used.join(', ') }) }}
              </p>
              <template v-if="part.text.trim() && readable(part.text) !== part.text.trim()">
                <span class="who">{{ t('inspect.asItCame') }}</span>
                <pre>{{ part.text }}</pre>
              </template>
            </template>

            <pre v-else>{{ part.text }}</pre>
          </div>
        </div>

        <footer v-if="run?.requests.length" class="foot">
          <button type="button" class="shiro-button" aria-live="polite" @click="copy('run')">
            {{ copied === 'run' ? t('inspect.copied') : t('inspect.copy') }}
          </button>
          <span class="spacer" />
          <button
            v-if="run?.again"
            type="button"
            class="shiro-button"
            :class="{ primary: changed }"
            :disabled="busy"
            @click="again"
          >
            {{ t('inspect.again') }}
          </button>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* The AI history drawer's layout (settings/AiHistoryDrawer.vue): its header row, facts, token bar,
   parts list and part page, drawn the same way, on a sheet that lies along the sheet's edge. */
/* A card like the Inbox's (rail-pop in base.css): on the raised ground, a hairline edge, a
   pointer at the button it came from, and it grows out of that button as it opens. measure() sets
   its top, height, side and the pointer's height. */
.inspector {
  --pop-bg: var(--lift);
  position: fixed;
  z-index: 41;
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-card);
  background: var(--pop-bg);
  color: var(--ink);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
}
.inspector > .head,
.inspector > .part-head,
.inspector > .body,
.inspector > .foot {
  position: relative;
}
.pop::before {
  content: '';
  position: absolute;
  width: 12px;
  height: 12px;
  background: var(--pop-bg);
  transform: rotate(45deg);
  pointer-events: none;
}
/* Its pointer, on the side that faces the button. */
.pop-end::before {
  top: calc(var(--pop-arrow, 32px) - 6px);
  right: -6px;
  border-radius: 0 2px 0 0;
  box-shadow: 1px -1px 0 0 var(--edge);
}
.pop-above::before {
  left: calc(var(--pop-arrow, 32px) - 6px);
  bottom: -6px;
  border-radius: 0 0 2px 0;
  box-shadow: 1px 1px 0 0 var(--edge);
}
.pop-below::before {
  left: calc(var(--pop-arrow, 32px) - 6px);
  top: -6px;
  border-radius: 2px 0 0 0;
  box-shadow: -1px -1px 0 0 var(--edge);
}
.inspector[data-state='open'] {
  animation: shiro-rail-pop-in var(--dur-slide) var(--ease);
}
.inspector[data-state='closed'] {
  animation: shiro-rail-pop-out var(--dur-press) var(--ease);
}
.docked {
  transform-origin: right center;
}
/* A phone: a sheet from the bottom, as the Inbox's. */
.phone {
  left: 8px;
  right: 8px;
  bottom: 8px;
  height: calc(85 * var(--vh));
  padding-bottom: env(safe-area-inset-bottom, 0);
  border-radius: var(--radius-sheet);
}
.phone[data-state='open'] {
  animation-name: inspector-up;
}
@keyframes inspector-up {
  from {
    transform: translateY(24px);
    opacity: 0;
  }
}
.head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: var(--sheet-header-h, 52px);
  padding: 10px var(--space-3) 6px var(--space-4);
}
.title {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
}
.task-icon {
  flex: none;
  margin-top: 2px;
  color: var(--ai);
}
.name {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.kicker {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.run-switcher {
  max-width: calc(100% + 8px);
  margin-left: -8px;
}
.about {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.spacer {
  flex: 1;
}
.head :disabled,
.part-head :disabled,
.stepper :disabled {
  opacity: 0.4;
  pointer-events: none;
}
.body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.hint {
  margin: 0;
  padding: 0 var(--space-4) var(--space-4);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.hint.flush {
  padding: 0;
}
.step-used {
  padding-top: 0;
  margin-top: calc(-1 * var(--space-2));
  font: var(--type-ui-meta);
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.private {
  padding: 0 var(--space-4) var(--space-4);
}

/* The exchange: the writer's words, then what came back, as the panel shows them. */
.exchange {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4) var(--space-3);
}
.said {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.who {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.bubble {
  margin: 0;
  padding: 10px 14px;
  border: 0;
  border-radius: var(--radius-card);
  color: var(--ink);
  text-align: left;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.bubble.mine {
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
}
.bubble.theirs {
  background: var(--ai-soft);
  font: var(--type-card-title);
  font-weight: 400;
  line-height: 25px;
}
button.bubble.theirs:hover {
  filter: brightness(0.98);
}
.bubble.quiet {
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 6;
  line-clamp: 6;
  overflow: hidden;
}

/* Facts: label with its icon left, value right, as a scene's details. */
.facts {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0 var(--space-4) var(--space-4);
}
.fact {
  display: grid;
  grid-template-columns: minmax(0, 40%) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.fact.top {
  align-items: start;
}
.fact.top .lbl,
.fact.top dd {
  padding-top: 6px;
}
.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.lbl svg {
  flex: none;
}
.fact dd {
  min-width: 0;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.fact dd small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.num {
  font-variant-numeric: tabular-nums;
}
.err {
  color: var(--danger);
}
.swatch {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  vertical-align: 1px;
}
.swatch.local {
  background: var(--label-moss);
}
.swatch.key {
  background: var(--label-ochre);
}
.swatch.cloud {
  background: var(--label-indigo);
}

/* Where the tokens went: the model's window as a hairline gauge, then the request as one bar. */
.anatomy {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-4);
}
.anatomy-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 24px;
}
.t-section-title {
  margin: 0;
}
.stepper {
  display: flex;
  align-items: center;
  gap: 2px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.window {
  height: 4px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--sheet-sunken);
}
.window i {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--ai);
}
.bar {
  display: flex;
  gap: 2px;
  height: 28px;
  overflow: hidden;
  border-radius: var(--radius-sm);
}
.bar button {
  flex: 0 1 auto;
  min-width: 6px;
  padding: 0 8px;
  overflow: hidden;
  border: 0;
  background: var(--tint);
  color: var(--ink);
  font: var(--type-ui-caption);
  line-height: 28px;
  text-align: left;
  white-space: nowrap;
}
.bar button span {
  display: block;
  overflow: hidden;
  text-overflow: clip;
}
.bar button:hover {
  filter: brightness(0.97);
}
.takeaway {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.tint-slate {
  --tint: color-mix(in srgb, var(--label-slate) 22%, var(--sheet));
}
.tint-ochre {
  --tint: color-mix(in srgb, var(--label-ochre) 22%, var(--sheet));
}
.tint-moss {
  --tint: color-mix(in srgb, var(--label-moss) 22%, var(--sheet));
}
.tint-plum {
  --tint: color-mix(in srgb, var(--label-plum) 22%, var(--sheet));
}
.tint-indigo {
  --tint: color-mix(in srgb, var(--label-indigo) 22%, var(--sheet));
}
.tint-vermilion {
  --tint: color-mix(in srgb, var(--label-vermilion) 22%, var(--sheet));
}
.tint-neutral {
  --tint: color-mix(in srgb, var(--ink) 9%, var(--sheet));
}
.tint-reply {
  --tint: var(--ai-soft);
  color: var(--ai);
}

/* The parts, as a scene's: one tinted block, ruled between, each row leading to its page. */
.parts {
  display: flex;
  flex-direction: column;
  margin: var(--space-3) var(--space-4) var(--space-4);
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.part + .part {
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.part:hover,
.part:hover + .part {
  border-top-color: transparent;
}
.part {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 52px;
  padding: 6px var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.part:hover {
  border-radius: var(--radius-sm);
  background: var(--pop-bg);
}
.part .tile {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--tint, var(--sheet));
  color: var(--ink);
}
.part .tile.tint-reply {
  color: var(--ai);
}
.part-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.part-top {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}
.part .part-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
}
.part-size {
  flex: none;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.part-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.part .go {
  flex: none;
  color: var(--ink-faint);
  opacity: 0;
}
.part:hover .go,
.part:focus-visible .go {
  opacity: 1;
}

/* World entries and always-sent documents. */
.world {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-4) var(--space-4);
}
.rows {
  margin: 0;
  padding: 4px var(--space-2);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  list-style: none;
}
.rows li {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0 var(--space-2);
  align-items: center;
  padding: 6px 0;
}
.rows li + li {
  border-top: 1px solid var(--line);
}
.rows .name {
  font: 400 15px/20px var(--font-serif);
}
.rows .why {
  grid-column: 1;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.rows .buttons {
  grid-column: 2;
  grid-row: 1 / span 2;
  display: flex;
  gap: 4px;
}
.rows .out .name {
  color: var(--ink-muted);
}
.small {
  height: 26px;
  padding: 0 10px;
  font: var(--type-ui-meta);
  font-weight: 500;
}

/* A part's own page: back to the run, then its name, a menu of the other parts. */
.part-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 var(--space-3) var(--space-2) var(--space-2);
}
.part-head .part-size {
  margin-right: 4px;
}
.switcher {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.switcher:hover,
.switcher[data-state='open'] {
  background: var(--hover);
}
.switcher svg {
  flex: none;
  color: var(--ink-muted);
}
.switcher-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.shiro-menu-item.part-item {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  min-width: 240px;
  max-width: 360px;
}
.part-item .part-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}
.part-item .part-line {
  color: var(--ink-faint);
}
.part-item svg {
  flex: none;
  color: var(--ink-muted);
}
.part-item.on {
  font-weight: 600;
}
.page {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 4px var(--space-4) var(--space-4);
}
.piece-note {
  align-self: center;
  margin: 0;
  padding: 2px 10px;
  border-radius: var(--radius-pill, 999px);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-align: center;
}
.tool-piece {
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.tool-piece summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  font: var(--type-ui-body);
  color: var(--ink);
  list-style: none;
}
.tool-piece summary::-webkit-details-marker {
  display: none;
}
.tool-piece summary > span:first-of-type,
.tool-piece summary code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tool-piece summary svg {
  flex: none;
  color: var(--ink-muted);
}
.tool-piece code {
  font: var(--type-mono-count);
}
.tool-piece[open] summary {
  border-bottom: 1px solid var(--line);
}
.tool-piece pre {
  max-height: 320px;
  overflow: auto;
  background: transparent;
}
.tool-about {
  margin: 0;
  padding: 10px 12px 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-mono-count);
  line-height: 18px;
  color: var(--ink-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* The reply is text the writer reads: in the serif, on Shiro's tint. */
.result {
  margin: 0;
  padding: 12px 16px;
  border-radius: var(--radius-card);
  background: var(--ai-soft);
  color: var(--ink);
  font: var(--type-card-title);
  font-weight: 400;
  line-height: 27px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--line);
}
button:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
</style>
