<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { langOf } from '@shiro/core'
import AppCard from '../plugins/AppCard.vue'
import { actionTitle, type GuardFinding, type IdeaKind, type Op } from '@shiro/ai'
import {
  ArrowRight,
  ArrowUpRight,
  BookUser,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Lightbulb,
  ListPlus,
  NotebookPen,
  SquarePlus,
  PenLine,
  RotateCw,
  ScanEye,
  Square,
  Undo2,
  Volume2,
} from 'lucide-vue-next'
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import IconButton from '../base/IconButton.vue'
import Tooltip from '../base/Tooltip.vue'
import { useTooltip } from '../../composables/useTooltip'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useI18n } from 'vue-i18n'
import { useSkillLabels } from '../../composables/useSkillLabels'
import { useActionsStore } from '../../stores/actions'
import { useChatVoiceStore } from '../../stores/chatVoice'
import { useInspectorStore } from '../../stores/inspector'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import { useUiStore } from '../../stores/ui'
import { manuscriptVars } from '../../manuscript'
import type { Assistant } from '../../stores/shiro'
import ChatText from './ChatText.vue'
import { plain, tracked, trackedShown, unpad, useOpText } from '../../composables/changeOps'
import ShiroError from './ShiroError.vue'
import ShiroTask from './ShiroTask.vue'

// One reply from Shiro (board ChatA): receipts, its text as Markdown, then its change set and cards.
// `v` changes whenever the engine mutates the turn in place, so the view follows.
const props = defineProps<{
  turn: Assistant
  v: number
  busy: boolean
  last: boolean
  /** An outside agent's proposal: no Try again, since Shiro did not write it. */
  agent?: boolean
  /** Shown to someone whose role does not let them apply it: an editor's own suggestion. */
  review?: boolean
  /**
   * The chat's composer shows the answers of this turn's open question (picked 2026-11-23): the
   * question stays here, its answers go below. The compact chat keeps them on the card.
   */
  answersBelow?: boolean
}>()
/** The card whose answers the composer holds, if any. */
const askBelow = computed(() => {
  void props.v
  if (!props.answersBelow || !props.last || props.busy) return -1
  return props.turn.cards.findLastIndex(
    (c) => c.kind === 'ask' && !c.answer && !c.confirm && c.options.length > 0,
  )
})
const emit = defineEmits<{
  apply: [op?: number]
  reject: [op?: number]
  undo: []
  again: []
  answer: [card: number, option: string]
  run: [card: number]
  'open-result': [card: number]
}>()
const skillLabel = useSkillLabels()
const { t, locale } = useI18n()
const actions = useActionsStore()
const inspector = useInspectorStore()
const workspace = useWorkspaceStore()
/** The context inspector's run for this reply, kept for the session. */
const inspected = computed(() => {
  void inspector.tick
  return inspector.forTurn(props.turn.id)
})
const aiStore = useAiStore()
const shop = useAppStoreStore()
/** This reply waits for credits: the credit card stands in its slot while it is on screen. */
let creditSlotEl: HTMLElement | null = null
function setCreditSlot(el: unknown) {
  if (el instanceof HTMLElement) {
    creditSlotEl = el
    aiStore.creditSlot = el
  } else {
    if (creditSlotEl && aiStore.creditSlot === creditSlotEl) aiStore.creditSlot = null
    creditSlotEl = null
  }
}
/** The title of the action a Guided reply points to. */
function actionLabel(id: string) {
  const a = actions.find(id)
  return a ? actionTitle(a, langOf(locale.value)) : id
}

const shiro = useShiroStore()
const { opLabel, opDetail } = useOpText()
/** The reason a check underlined some words, on hover (the shared tooltip). */
const tip = useTooltip()
/** Where this reply's action would write: the scene and its last words. */
const place = computed(() => {
  void props.v
  return props.agent ? null : shiro.actionPlace(props.turn.id)
})
/** Actions that write at the caret show the words before it; rewrites work on a selection. */
function writes(id: string) {
  return actions.find(id)?.kind === 'write'
}
type Idea = { title: string; text: string; kind?: IdeaKind }
/**
 * What an idea offers, from its kind and where the writer asked from: a scene goes on the outline,
 * a beat into the open scene, a character, place or thing into World, a note into Notes, a passage
 * into the editor. Without a scene to write in, beats and passages fall back to the outline and
 * Notes. Ideas from before kinds (no kind) offer the outline from the Board, else the old three.
 */
type IdeaDoes = 'outline' | 'beats' | 'world' | 'note' | 'write' | 'scene'
function ideaDoes(it: Idea): IdeaDoes {
  switch (it.kind) {
    case 'scene':
      return 'outline'
    case 'beat':
      return place.value ? 'beats' : 'outline'
    case 'character':
    case 'place':
    case 'thing':
      return shiro.worldTakes(it.kind) ? 'world' : 'note'
    case 'note':
      return 'note'
    case 'passage':
      return place.value ? 'write' : 'note'
  }
  return askedView.value === 'board' || !place.value ? 'outline' : 'scene'
}
const askedView = computed(() => {
  void props.v
  return shiro.askedView(props.turn.id)
})
/** Where ideas added to the outline go now: the chapter's title, '' for the book. */
const outlineAt = computed(() => shiro.outlinePlace())
/** World or Research, for the buttons that add there. */
const worldIs = computed(() => (workspace.world?.root === 'Research' ? 'research' : 'world'))
/** What each idea became, by card and idea: the line that says so. */
const done = reactive<Record<string, string>>({})
const addedTo = (chapter: string) =>
  chapter ? t('shiro.cards.addedTo', { place: chapter }) : t('shiro.cards.addedToOutline')
async function act(ci: number, i: number, it: Idea) {
  const key = `${ci}:${i}`
  switch (ideaDoes(it)) {
    case 'outline': {
      const chapter = await shiro.ideasToOutline([it])
      if (chapter !== null) done[key] = addedTo(chapter)
      return
    }
    case 'beats':
    case 'scene': {
      const title = await shiro.ideaToBeats(props.turn.id, it)
      if (title) done[key] = t('shiro.cards.addedToBeats', { scene: title })
      return
    }
    case 'world': {
      const id = await shiro.ideaToWorld(it.kind as 'character' | 'place' | 'thing', it)
      if (id) done[key] = t(`shiro.cards.addedToWorld.${worldIs.value}`)
      return
    }
    case 'note': {
      const id = await shiro.ideaToNote(it)
      if (id) done[key] = t('shiro.cards.savedToNotes')
      return
    }
    case 'write':
      shiro.openAction(props.turn.id, 'continue', `${it.title}: ${it.text}`)
  }
}
/** The ideas of a card still to add to the outline, for Add all. */
function outlineLeft(ci: number, items: Idea[]) {
  return items
    .map((it, i) => ({ it, i }))
    .filter(({ it, i }) => ideaDoes(it) === 'outline' && !done[`${ci}:${i}`])
}
async function addAll(ci: number, items: Idea[]) {
  const left = outlineLeft(ci, items)
  const chapter = await shiro.ideasToOutline(left.map((l) => l.it))
  if (chapter === null) return
  for (const l of left) done[`${ci}:${l.i}`] = addedTo(chapter)
}
const copied = ref(false)
function copy() {
  void navigator.clipboard?.writeText(props.turn.text).then(() => {
    copied.value = true
    setTimeout(() => (copied.value = false), 1500)
  })
}

/** One line for an Analyze action the chat ran: "Left 6 comments on The Harbour". */
function resultLine(r: { to: string; n: number; scene?: string }) {
  const where = r.scene ? (shiro.book()?.vault.node(r.scene)?.title ?? '') : ''
  return t(`shiro.result.${r.to}`, { n: r.n, scene: where }, r.n)
}

const cs = computed(() => {
  void props.v
  return props.turn.changes
})
// The change set is changed in place: `v` says when, as `cs` stays the same object.
const waiting = computed(() => {
  void props.v
  return cs.value?.opState.filter((s) => s === 'waiting').length ?? 0
})
/**
 * Apply all and Discard all, under several cards while more than one waits; with one left, its
 * own card's buttons are the only ones.
 */
const forAll = computed(
  () =>
    cs.value?.state === 'proposed' && !props.review && cs.value.ops.length > 1 && waiting.value > 1,
)
/** One of its changes is being written into the text: its buttons wait until it has landed. */
const applying = computed(() => shiro.applying(props.turn.id))
// What the guards found in the words Shiro added. Each edit keeps its own findings and the change
// set holds a copy of them all, so read them once; typography is already fixed, nothing to check.
const findings = computed(() => {
  const c = cs.value
  if (!c) return []
  const fromOps = c.ops.flatMap((o) =>
    o.kind === 'text' || o.kind === 'insert' ? (o.findings ?? []) : [],
  )
  const seen = new Set<string>()
  return (fromOps.length ? fromOps : c.findings).filter((f) => {
    const key = `${f.guard}\u0000${f.message}`
    return !f.fixed && !seen.has(key) && !!seen.add(key)
  })
})
const checksOpen = ref(false)
/** One finding in words a writer reads: what the check saw, then the words or numbers it is about. */
function findingText(f: GuardFinding): { what: string; detail: string } {
  const [a, b] = f.message.split(' → ')
  switch (f.guard) {
    case 'tells':
      return /^\d+ —$/.test(f.message)
        ? {
            what: t('shiro.changes.check.dashes'),
            detail: t(
              'shiro.changes.check.dashCount',
              { n: parseInt(f.message) },
              parseInt(f.message),
            ),
          }
        : { what: t('shiro.changes.check.tells'), detail: `“${f.message}”` }
    case 'banned':
      return { what: t('shiro.changes.check.banned'), detail: `“${f.message}”` }
    case 'names':
      return b
        ? {
            what: t('shiro.changes.check.spelling'),
            detail: t('shiro.changes.check.spelled', { found: a, name: b }),
          }
        : { what: t('shiro.changes.check.later'), detail: f.message }
    case 'tense':
      return {
        what: t('shiro.changes.check.tense'),
        detail: t('shiro.changes.check.tenses', {
          scene: t(`shiro.changes.check.${a}`),
          edit: t(`shiro.changes.check.${b}`),
        }),
      }
    case 'length':
      return {
        what: t('shiro.changes.check.length'),
        detail: t('shiro.changes.check.words', { n: Number(f.message) }, Number(f.message)),
      }
    default:
      return { what: f.guard, detail: f.message }
  }
}
/** The words a finding is about, underlined in the card's text, with what the check saw. */
const marked = computed(() => {
  const out = new Map<string, string>()
  for (const f of findings.value) {
    const w =
      f.guard === 'tells' || f.guard === 'banned'
        ? f.message
        : f.guard === 'names'
          ? f.message.split(' → ')[0]!
          : ''
    if (!w || /^\d+ —$/.test(w)) continue
    const why = findingText(f)
    out.set(w.toLowerCase(), f.guard === 'names' ? `${why.what}: ${why.detail}` : why.what)
  }
  return out
})
type Piece = { s: string; tip?: string }
/** Splits a passage so the words a finding is about can be underlined. */
function pieces(text: string): Piece[] {
  const words = [...marked.value.keys()]
  if (!words.length) return [{ s: text }]
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const re = new RegExp(`(?<![\\p{L}])(${esc.join('|')})(?![\\p{L}])`, 'giu')
  const out: Piece[] = []
  let at = 0
  for (const m of text.matchAll(re)) {
    if (m.index! > at) out.push({ s: text.slice(at, m.index) })
    out.push({ s: m[0], tip: marked.value.get(m[0].toLowerCase()) })
    at = m.index! + m[0].length
  }
  if (at < text.length) out.push({ s: text.slice(at) })
  return out
}
/** The book's words in the card set as Write sets them: its font, size and spacing, live. */
const ui = useUiStore()
const bookType = computed(() => manuscriptVars(ui.editor))
/**
 * Opens the scene with the words the edit is about lit: while it waits (or once undone), the words
 * it would change, which are what the scene reads; once applied, every word it wrote.
 */
function showInScene(op: Extract<Op, { kind: 'text' | 'insert' }>, i: number) {
  const now = cs.value?.opState[i] === 'applied' && cs.value.state !== 'undone'
  shiro.goToScene(op.scene, plain(now ? written(op) : current(op)).trim() || undefined)
}
/**
 * What the scene reads where the edit goes, before it lands: from its first struck word to its
 * last (the whole quote when that is only a word or two); for words only added, the end of the
 * paragraph they follow.
 */
function current(op: Extract<Op, { kind: 'text' | 'insert' }>): string {
  const lastLine = (s: string) => s.trimEnd().split(/\n/).at(-1)?.slice(-80) ?? ''
  if (op.kind === 'insert') return lastLine(op.before)
  if (op.full) return ''
  const parts = tracked(op).filter((p) => p.kind !== 'add')
  const first = parts.findIndex((p) => p.kind === 'del')
  if (first < 0) {
    // Only added: the words just before the first new one.
    const all = tracked(op)
    const at = all.findIndex((p) => p.kind === 'add')
    return (
      lastLine(
        all
          .slice(0, Math.max(0, at))
          .map((p) => p.text)
          .join(''),
      ) || lastLine(plain(op.old))
    )
  }
  const last = parts.findLastIndex((p) => p.kind === 'del')
  const span = parts
    .slice(first, last + 1)
    .map((p) => p.text)
    .join('')
  // A word or two could be anywhere in the scene: the passage the edit quotes names one place.
  return span.trim().length >= 24 ? span : plain(op.old)
}
/** What the edit wrote as it reads now: from its first added word to its last, unchanged words between included. */
function written(op: Extract<Op, { kind: 'text' | 'insert' }>): string {
  if (op.kind === 'insert') return op.text
  const parts = tracked(op).filter((p) => p.kind !== 'del')
  const first = parts.findIndex((p) => p.kind === 'add')
  if (first < 0) return op.new
  const last = parts.findLastIndex((p) => p.kind === 'add')
  return parts
    .slice(first, last + 1)
    .map((p) => p.text)
    .join('')
}
const inScene = (op: Op): op is Extract<Op, { kind: 'text' | 'insert' }> =>
  (op.kind === 'text' && !op.alternative) || op.kind === 'insert'

/** Whether this reply is still being written. */
const writing = computed(() => props.busy && props.last && !props.agent && !cs.value)

// ---------------------------------------------------------------- read aloud

// Listen reads the reply with the device's own voice; a reply to a spoken message is read as it
// is written (stores/chatVoice). The sentence and the word being read are marked on the text
// itself, with the browser's highlights, so nothing is drawn again while Shiro reads.
const voice = useChatVoiceStore()
const root = ref<HTMLElement>()
const beingRead = computed(() => voice.speaking === props.turn.id)
function listen() {
  if (beingRead.value) return voice.stop()
  voice.play({
    id: props.turn.id,
    text: () => props.turn.text,
    done: () => !(props.busy && props.last),
  })
}
type Highlights = { set(name: string, h: unknown): void; delete(name: string): void }
const marks = (): Highlights | null =>
  (globalThis.CSS as unknown as { highlights?: Highlights } | undefined)?.highlights ?? null
const HighlightClass = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight
/** The stretch of the reply's text between two of its offsets, as it is drawn. */
function rangeOf(from: number, to: number): Range | null {
  const spans = [...(root.value?.querySelectorAll<HTMLElement>('.chat-text [data-at]') ?? [])]
  const range = document.createRange()
  let started = false
  for (const el of spans) {
    const node = el.firstChild
    const at = Number(el.dataset.at)
    const len = node?.textContent?.length ?? 0
    if (!node || at + len <= from || at >= to) continue
    if (!started) {
      range.setStart(node, Math.max(0, from - at))
      started = true
    }
    range.setEnd(node, Math.min(len, to - at))
  }
  return started ? range : null
}
let reading = false
function unmark() {
  if (!reading) return
  reading = false
  marks()?.delete('shiro-read-sentence')
  marks()?.delete('shiro-read-word')
}
watch(
  () => (voice.reading?.turn === props.turn.id ? voice.reading : null),
  (r) => {
    const m = marks()
    if (!m || !HighlightClass) return
    if (!r) return unmark()
    const sentence = rangeOf(r.from, r.to)
    const word = r.word ? rangeOf(r.word.from, r.word.to) : null
    if (sentence) m.set('shiro-read-sentence', new HighlightClass(sentence))
    else m.delete('shiro-read-sentence')
    if (word) m.set('shiro-read-word', new HighlightClass(word))
    else m.delete('shiro-read-word')
    reading = true
    // Keep the words being read in view, as read aloud does in Write.
    if (useUiStore().speech.follow)
      (word ?? sentence)?.startContainer.parentElement?.scrollIntoView({ block: 'nearest' })
  },
)
onBeforeUnmount(() => {
  unmark()
  if (beingRead.value) voice.stop()
})

// While a reply streams, each new stretch soaks in from a blur, as /continue does on the sheet.
// The text is kept as the stretches it arrived in; a reply rewritten in place starts over.
type Stretch = { id: number; from: number; to: number; fresh: boolean }
let nextStretch = 0
const stretches = shallowRef<Stretch[]>([])
watch(
  () => [props.turn.text, props.v, writing.value] as const,
  ([text], prev) => {
    const list = stretches.value
    const end = list.at(-1)?.to ?? 0
    const before = prev?.[0] ?? ''
    if (!writing.value || !list.length || !text.startsWith(before) || text.length < end)
      stretches.value = text ? [{ id: nextStretch++, from: 0, to: text.length, fresh: false }] : []
    else if (text.length > end)
      stretches.value = [...list, { id: nextStretch++, from: end, to: text.length, fresh: true }]
  },
  { immediate: true },
)
</script>

<template>
  <div ref="root" class="reply" :data-turn="turn.id">
    <details v-if="turn.receipts.length || turn.loaded?.length" class="receipts">
      <summary>
        <span>{{ turn.receipts[0] }}</span>
        <span v-if="turn.loaded?.length">
          · {{ t('shiro.loaded', { names: skillLabel.titles(turn.loaded) }) }}</span
        >
        <ChevronDown
          v-if="turn.receipts.length > 1"
          :size="11"
          :stroke-width="2"
          aria-hidden="true"
        />
      </summary>
      <p v-for="(r, i) in turn.receipts.slice(1)" :key="i">{{ r }}</p>
    </details>

    <ChatText v-if="turn.text.trim()" :text="turn.text" :stretches="stretches">
      <template #end>
        <!-- prettier-ignore -->
        <button v-if="writing" type="button" class="stop" :aria-label="t('shiro.stop')" :title="t('shiro.stop')" @click="shiro.stop()"><span class="dot" /><span class="square" /></button>
      </template>
    </ChatText>
    <!-- The ensō above the message box is the visible signal; this line is for screen readers only. -->
    <p v-if="busy && last && !turn.text && !cs && !turn.task" class="sr-only" role="status">
      {{ t('shiro.thinking') }}
    </p>
    <!-- On the free allowance a `plan` stop is about the credits left, not about having no plan. -->
    <!-- Stopped by Shiro Cloud and waiting for the writer to go on: the credit card stands here,
         under the question (CreditCard teleports into the slot). Folded with Not now, the line
         that says it waits opens it again. -->
    <template v-if="turn.stopped && aiStore.waiting?.turn === turn.id">
      <div :ref="setCreditSlot" class="credit-slot" data-testid="credit-slot" />
      <button
        v-if="!aiStore.stop && aiStore.folded"
        type="button"
        class="stopped waiting open"
        :aria-label="t('credit.waitingOpen')"
        data-testid="turn-waiting"
        @click="aiStore.unfold()"
      >
        <Clock :size="12" :stroke-width="1.8" aria-hidden="true" />{{ t('credit.waiting') }}
      </button>
      <p v-else-if="!aiStore.stop" class="stopped waiting" role="status" data-testid="turn-waiting">
        <Clock :size="12" :stroke-width="1.8" aria-hidden="true" />{{ t('credit.waiting') }}
      </p>
    </template>
    <p v-else-if="turn.stopped" class="stopped" role="status">
      {{
        t(
          turn.stopped === 'plan' && aiStore.freeAi
            ? 'shiro.stopped.free'
            : turn.stopped === 'plan' && !shop.offersPlans
              ? 'shiro.stopped.planStore'
              : turn.stopped === 'credits' && !aiStore.spendsExtra
                ? 'shiro.stopped.light'
                : `shiro.stopped.${turn.stopped}`,
        )
      }}
    </p>
    <!-- Cut short by the writer: said quietly, it is not a failure. -->
    <p v-if="turn.interrupted" class="stopped" data-testid="turn-interrupted">
      {{ t('shiro.interrupted') }}
    </p>
    <ShiroError v-if="turn.error" :error="turn.error" />

    <ShiroTask v-if="turn.task" :turn-id="turn.id" :task="turn.task" :v="v" />

    <section
      v-if="cs"
      class="changes"
      :class="{ several: cs.ops.length > 1 }"
      :data-state="cs.state"
      :aria-label="cs.title"
    >
      <div v-for="(op, i) in cs.ops" :key="i" class="op" :data-op-state="cs.opState[i]">
        <div class="run">
          <span class="run-name">{{ opLabel(op) }}</span>
          <button
            v-if="inScene(op) && cs.opState[i] !== 'rejected' && cs.opState[i] !== 'stale'"
            type="button"
            class="go"
            data-testid="change-show"
            @click="showInScene(op, i)"
          >
            {{ t('shiro.changes.show')
            }}<ArrowUpRight :size="13" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <p v-if="op.kind === 'insert'" class="new" :style="bookType">
          <template v-for="(p, pi) in pieces(unpad(plain(op.text)))" :key="pi"
            ><span v-if="p.tip" class="check-mark" :data-tip="p.tip" tabindex="0" v-on="tip.on">{{
              p.s
            }}</span
            ><template v-else>{{ p.s }}</template></template
          >
        </p>
        <p v-else-if="op.kind === 'text'" class="new" :style="bookType">
          <template v-for="(d, di) in trackedShown(op)" :key="di"
            ><del v-if="d.kind === 'del'">{{ d.text }}</del
            ><component :is="d.kind === 'add' ? 'ins' : 'span'" v-else
              ><template v-for="(p, pi) in pieces(d.text)" :key="pi"
                ><span
                  v-if="p.tip"
                  class="check-mark"
                  :data-tip="p.tip"
                  tabindex="0"
                  v-on="tip.on"
                  >{{ p.s }}</span
                ><template v-else>{{ p.s }}</template></template
              ></component
            ></template
          >
        </p>
        <p v-else-if="opDetail(op)" class="detail">{{ opDetail(op) }}</p>
        <div v-if="cs.state === 'proposed' && cs.ops.length > 1 && !review" class="op-actions">
          <template v-if="cs.opState[i] === 'waiting'">
            <button
              type="button"
              class="shiro-button small"
              :disabled="applying"
              @click="emit('apply', i)"
            >
              {{ t('shiro.changes.apply') }}
            </button>
            <button
              type="button"
              class="shiro-button small quiet"
              :disabled="applying"
              @click="emit('reject', i)"
            >
              {{ t('shiro.changes.reject') }}
            </button>
          </template>
          <small v-else>{{
            t(
              `shiro.changes.${cs.opState[i] === 'applied' ? 'applied' : cs.opState[i] === 'stale' ? 'stale' : 'rejected'}`,
            )
          }}</small>
        </div>
      </div>
      <!-- What acts on the whole reply: on the right, apart from the cards, so it stands out. -->
      <footer :class="{ all: forAll }">
        <span v-if="cs.state === 'proposed' && review" class="state">{{ t('roles.waiting') }}</span>
        <span v-else-if="forAll" class="state count">{{
          t('shiro.changes.waitingCount', { n: waiting }, waiting)
        }}</span>
        <button
          v-else-if="cs.state === 'applied'"
          type="button"
          class="shiro-button small quiet undo"
          @click="emit('undo')"
        >
          <Undo2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.changes.undo') }}
        </button>
        <span v-else-if="cs.state !== 'proposed'" class="state">{{
          t(`shiro.changes.${cs.state === 'stale' ? 'stale' : cs.state}`)
        }}</span>
        <button
          v-if="findings.length"
          type="button"
          class="checks-toggle"
          data-testid="change-checks"
          :aria-expanded="checksOpen"
          @click="checksOpen = !checksOpen"
        >
          <span class="wave">{{
            t('shiro.changes.toCheck', { n: findings.length }, findings.length)
          }}</span
          ><ChevronDown :size="14" :stroke-width="1.8" class="chev" aria-hidden="true" />
        </button>
        <span class="spacer" />
        <template v-if="cs.state === 'proposed' && !review && (forAll || cs.ops.length === 1)">
          <button
            type="button"
            class="shiro-button small edge"
            data-testid="change-reject-all"
            :disabled="applying"
            @click="emit('reject')"
          >
            {{ waiting > 1 ? t('shiro.changes.rejectAll') : t('shiro.changes.reject') }}
          </button>
          <button
            type="button"
            class="shiro-button small primary"
            data-testid="change-apply-all"
            :disabled="applying"
            @click="emit('apply')"
          >
            {{ waiting > 1 ? t('shiro.changes.applyAll') : t('shiro.changes.apply') }}
          </button>
        </template>
      </footer>
      <Tooltip
        :id="tip.id"
        :anchor="tip.anchor.value"
        :label="tip.anchor.value?.dataset.tip ?? ''"
      />
      <div v-if="checksOpen && findings.length" class="checks" data-testid="change-checks-list">
        <p class="checks-why">{{ t('shiro.changes.check.why') }}</p>
        <ul>
          <li v-for="(f, fi) in findings" :key="fi">
            <b>{{ findingText(f).what }}</b>
            <span>{{ findingText(f).detail }}</span>
          </li>
        </ul>
      </div>
    </section>

    <template v-for="(c, ci) in turn.cards" :key="ci">
      <section v-if="c.kind === 'ideas'" class="card ideas" :aria-label="t('shiro.cards.ideas')">
        <header class="card-head">
          <Lightbulb :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('shiro.cards.ideas')
          }}
          <button
            v-if="!agent && !review && outlineLeft(ci, c.items).length > 1"
            type="button"
            class="shiro-button small quiet add-all"
            data-testid="ideas-add-all"
            :disabled="!outlineAt"
            :title="
              outlineAt?.title
                ? t('shiro.cards.addTo', { place: outlineAt.title })
                : t('shiro.cards.addToOutline')
            "
            @click="addAll(ci, c.items)"
          >
            <SquarePlus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              outlineLeft(ci, c.items).length === c.items.length
                ? t('shiro.cards.addAll')
                : t(
                    'shiro.cards.addScenes',
                    { n: outlineLeft(ci, c.items).length },
                    outlineLeft(ci, c.items).length,
                  )
            }}
          </button>
        </header>
        <div
          v-for="(it, i) in c.items"
          :key="i"
          class="idea"
          :class="{ kept: done[`${ci}:${i}`] }"
          data-testid="idea"
        >
          <b>{{ it.title }}</b>
          <ChatText :text="it.text" quiet />
          <div v-if="!agent && !review" class="idea-actions">
            <small v-if="done[`${ci}:${i}`]" class="added" role="status"
              ><Check :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                done[`${ci}:${i}`]
              }}</small
            >
            <template v-if="ideaDoes(it) === 'scene'">
              <!-- An idea from before kinds, asked from a scene: what it always offered. -->
              <button
                v-if="!done[`${ci}:${i}`]"
                type="button"
                class="shiro-button small"
                :disabled="!place"
                @click="act(ci, i, it)"
              >
                <ListPlus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('shiro.cards.useAsBeats')
                }}
              </button>
              <button
                type="button"
                class="shiro-button small"
                :disabled="!place"
                @click="shiro.openAction(turn.id, 'continue', `${it.title}: ${it.text}`)"
              >
                <PenLine :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('shiro.cards.writeThis')
                }}
              </button>
            </template>
            <button
              v-else-if="!done[`${ci}:${i}`] && ideaDoes(it) === 'outline'"
              type="button"
              class="shiro-button small"
              data-testid="idea-add-outline"
              :disabled="!outlineAt"
              @click="act(ci, i, it)"
            >
              <SquarePlus :size="14" :stroke-width="1.8" aria-hidden="true" /><span class="to">{{
                outlineAt?.title
                  ? t('shiro.cards.addTo', { place: outlineAt.title })
                  : t('shiro.cards.addToOutline')
              }}</span>
            </button>
            <button
              v-else-if="!done[`${ci}:${i}`] && ideaDoes(it) === 'beats'"
              type="button"
              class="shiro-button small"
              :title="place ? t('shiro.cards.beatsOf', { scene: place.title }) : undefined"
              @click="act(ci, i, it)"
            >
              <ListPlus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('shiro.cards.useAsBeats')
              }}
            </button>
            <button
              v-else-if="!done[`${ci}:${i}`] && ideaDoes(it) === 'world'"
              type="button"
              class="shiro-button small"
              @click="act(ci, i, it)"
            >
              <BookUser :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t(`shiro.cards.addToWorld.${worldIs}`)
              }}
            </button>
            <button
              v-else-if="!done[`${ci}:${i}`] && ideaDoes(it) === 'note'"
              type="button"
              class="shiro-button small"
              @click="act(ci, i, it)"
            >
              <NotebookPen :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('shiro.cards.saveAsNote')
              }}
            </button>
            <button
              v-else-if="!done[`${ci}:${i}`] && ideaDoes(it) === 'write'"
              type="button"
              class="shiro-button small"
              :title="place ? t('shiro.cards.writeIn', { scene: place.title }) : undefined"
              @click="act(ci, i, it)"
            >
              <PenLine :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('shiro.cards.writeThis')
              }}
            </button>
            <button
              type="button"
              class="shiro-button small quiet"
              :disabled="busy"
              @click="shiro.send(t('shiro.cards.moreLikePrompt', { title: it.title }))"
            >
              {{ t('shiro.cards.moreLike') }}
            </button>
          </div>
        </div>
      </section>
      <section v-else-if="c.kind === 'ask'" class="card ask">
        <ChatText class="question" :text="c.question" />
        <div v-if="ci !== askBelow" class="card-actions">
          <button
            v-for="o in c.options"
            :key="o"
            type="button"
            class="shiro-button small"
            :class="{ chosen: c.answer === o }"
            :disabled="!!c.answer || busy"
            @click="emit('answer', ci, o)"
          >
            <Check v-if="c.answer === o" :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              c.confirm ? t(/^(yes|oui)$/i.test(o) ? 'shiro.cards.yes' : 'shiro.cards.no') : o
            }}
          </button>
        </div>
      </section>
      <section v-else-if="c.kind === 'fallback'" class="card">
        <small>{{ t('shiro.cards.fallback') }}</small>
        <ChatText :text="c.text" />
      </section>
      <button
        v-else-if="c.kind === 'action' && c.result"
        type="button"
        class="card result"
        data-testid="action-result"
        @click="emit('open-result', ci)"
      >
        <Check class="lead" :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ resultLine(c.result) }}</span>
        <ArrowRight class="go" :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <section
        v-else-if="c.kind === 'action'"
        class="card action"
        data-testid="action-card"
        :aria-label="actionLabel(c.action)"
      >
        <header class="card-head">
          <AiMark :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span class="where">{{ place?.title ?? t('shiro.cards.suggests') }}</span>
        </header>
        <div class="slip">
          <p v-if="place?.tail && writes(c.action)" class="tail">
            {{ place.tail }}<span class="caret" aria-hidden="true" />
          </p>
          <p v-if="c.instruction" class="instruction">{{ c.instruction }}</p>
        </div>
        <div class="card-actions">
          <button
            type="button"
            class="shiro-button small primary"
            :title="t('shiro.cards.open')"
            @click="emit('run', ci)"
          >
            {{ actionLabel(c.action)
            }}<ArrowUpRight :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
      </section>
      <AppCard v-else-if="c.kind === 'app'" :card="c" />
    </template>
    <div
      v-if="!(busy && last) && (turn.text || inspected)"
      class="reply-tools"
      :class="{ shown: beingRead }"
    >
      <!-- Listen: Shiro reads this reply aloud, with the voices of read aloud. -->
      <IconButton
        v-if="turn.text && voice.voiced && !agent"
        :label="beingRead ? t('shiro.voice.stopReading') : t('shiro.voice.listen')"
        :size="28"
        :aria-pressed="beingRead"
        data-testid="listen-turn"
        @click="listen"
      >
        <Square v-if="beingRead" :size="14" :stroke-width="1.8" aria-hidden="true" />
        <Volume2 v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <IconButton
        v-if="turn.text"
        :label="copied ? t('shiro.cards.copied') : t('shiro.cards.copy')"
        :size="28"
        data-testid="copy-turn"
        @click="copy"
      >
        <Check v-if="copied" :size="16" :stroke-width="1.8" aria-hidden="true" />
        <Copy v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <IconButton
        v-if="last && !agent && !cs"
        :label="t('shiro.changes.tryAgain')"
        :size="28"
        :disabled="busy"
        data-testid="again-turn"
        @click="emit('again')"
      >
        <RotateCw :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <IconButton
        v-if="inspected"
        :label="t('inspect.open')"
        :size="28"
        data-testid="inspect-turn"
        :data-inspect-for="inspected.id"
        :aria-expanded="inspector.shown === inspected.id"
        @click="inspector.toggle(inspected.id)"
      >
        <ScanEye :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
    </div>
  </div>
</template>

<style scoped>
/* Cards sit on the white chat ground as soft fills, not raised boxes (design README, "Lines and
   dividers": cards are told apart by fill). Their buttons are the shared ones and lift off it. */
.reply {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.receipts {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.receipts summary {
  display: flex;
  align-items: center;
  gap: 4px;
  list-style: none;
  cursor: default;
}
.receipts summary::-webkit-details-marker {
  display: none;
}
.receipts p {
  margin: 2px 0 0;
}
/* A dot after the last word turns into Stop under the pointer. */
.stop {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  margin-left: 2px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  vertical-align: -0.15em;
  cursor: pointer;
}
.stop .dot {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--ai);
  animation: pulse 1.4s ease-in-out infinite;
}
.stop .square {
  display: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: var(--ai);
}
.stop:hover,
.stop:focus-visible {
  background: var(--hover);
}
.stop:hover .dot,
.stop:focus-visible .dot {
  display: none;
}
.stop:hover .square,
.stop:focus-visible .square {
  display: block;
}
@keyframes pulse {
  50% {
    opacity: 0.45;
    transform: scale(0.65);
  }
}
@media (prefers-reduced-motion: reduce) {
  .stop .dot {
    animation: none;
  }
}
.stopped {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.stopped.waiting {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--warning);
}
/* Folded with Not now: the line opens the card again. */
.stopped.waiting.open {
  align-self: flex-start;
  min-height: 28px;
  margin-left: -8px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  cursor: pointer;
}
.stopped.waiting.open:hover {
  background: color-mix(in srgb, var(--warning) 10%, transparent);
}
.stopped.waiting.open:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.credit-slot:empty {
  display: none;
}
/* ------------------------------------------------------------------ cards */
.changes,
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  margin: 0;
  padding: 12px;
  border: 1px solid transparent;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.card p {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.card small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* A card's title: what kind of thing it is, small and quiet, with its icon. */
.card-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  font-weight: 500;
  color: var(--ink-muted);
}
.card-head svg {
  flex: none;
}
.card-actions,
.op-actions,
footer {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.card-actions {
  margin-top: 4px;
}
.card .shiro-button:not(.primary, .quiet),
.changes .shiro-button:not(.primary, .quiet) {
  background: var(--lift);
  box-shadow: 0 0 0 1px var(--edge);
}
.card .shiro-button:not(.primary, .quiet):hover:not(:disabled),
.changes .shiro-button:not(.primary, .quiet):hover:not(:disabled) {
  background: color-mix(in srgb, var(--ink) 5%, var(--lift));
}
.shiro-button.quiet:hover:not(:disabled) {
  background: var(--hover);
}

/* An action Shiro offers sits on the AI wash, so it is seen at once: where it will write (the
   scene's last words and the caret, on a slip of the page) and the instruction. Ideas and results
   stay grey: the wash always means an action is waiting. */
.card.action {
  background: var(--ai-soft);
}
.action .card-head {
  color: var(--ai);
}
.action .where {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.slip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
}
.card .tail {
  font: var(--type-synopsis);
  font-style: normal;
  color: var(--ink-faint);
}
.caret {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 2px;
  vertical-align: -0.15em;
  background: var(--ai);
}
@media (prefers-reduced-motion: no-preference) {
  .caret {
    animation: blink 1.1s steps(1) infinite;
  }
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}
.card .instruction {
  font: var(--type-synopsis);
  color: var(--ai);
}

/* What an Analyze action left: one line that opens it. */
.card.result {
  flex-direction: row;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.card.result span {
  flex: 1;
  min-width: 0;
}
.card.result .lead {
  flex: none;
  color: var(--success);
}
.card.result .go {
  flex: none;
  color: var(--ink-faint);
  transition: transform var(--dur-press) ease;
}
.card.result:hover {
  background: var(--hover);
}
.card.result:hover .go {
  color: var(--ink);
  transform: translateX(2px);
}

/* Ideas from a brainstorm, set in the serif (they are story); each offers its actions on hover. */
.ideas {
  gap: 4px;
}
.idea {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 -6px;
  padding: 6px;
  border-radius: var(--radius-sm);
}
.idea b {
  font: var(--type-card-title);
  color: var(--ink);
}
.idea-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
}
.add-all {
  margin-left: auto;
}
.idea-actions .to {
  max-width: 22ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.added {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
}
@media (hover: hover) {
  .idea-actions {
    display: none;
  }
  .idea:hover,
  .idea:focus-within {
    background: var(--sheet);
  }
  .idea:hover .idea-actions,
  .idea:focus-within .idea-actions,
  .idea.kept .idea-actions {
    display: flex;
  }
}

/* A question with its answers. */
.ask .shiro-button.chosen,
.ask .shiro-button.chosen:disabled {
  background: var(--ai-soft);
  box-shadow: none;
  color: var(--ai);
  opacity: 1;
}

/* ------------------------------------------------------------------ changes */
/* A change Shiro made hangs off a rule in the margin, like a quote from the book (pick 1C); while
   it waits for the writer the rule takes the AI colour and the wash, as an action does. */
.changes {
  gap: 10px;
  padding: 2px 0 2px 14px;
  border: 0;
  border-left: 2px solid var(--line-strong);
  border-radius: 0;
  background: none;
}
.changes[data-state='proposed'] {
  padding: 10px 12px 10px 14px;
  border-left-color: var(--ai);
  border-radius: 0 var(--radius-card) var(--radius-card) 0;
  background: var(--ai-soft);
}
/* The scene's name like a running head, and the way there. */
.run {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.run-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-caption);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.go {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ai);
  white-space: nowrap;
  cursor: pointer;
}
.go:hover {
  text-decoration: underline;
}
.op {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
/* Several changes: each its own card, with its own rule, so one reads apart from the next and is
   applied or discarded on its own; the footer below acts on all of them. A change still waiting
   keeps the AI colour and the wash; one settled goes back to the quiet rule. */
.changes.several,
.changes.several[data-state='proposed'] {
  gap: 8px;
  padding: 0;
  border-left: 0;
  border-radius: 0;
  background: none;
}
.changes.several .op {
  gap: 6px;
  padding: 2px 0 2px 14px;
  border-left: 2px solid var(--line-strong);
}
.changes.several .op[data-op-state='waiting'] {
  padding: 10px 12px 10px 14px;
  border-left-color: var(--ai);
  border-radius: 0 var(--radius-card) var(--radius-card) 0;
  background: var(--ai-soft);
}
.changes.several:not([data-state='proposed']) .op {
  padding: 2px 0 2px 14px;
  border-left-color: var(--line-strong);
  background: none;
}
.changes.several .op + .op {
  margin-top: 2px;
}
.changes.several .op-actions {
  margin-top: 2px;
}
/* Apply all and Discard all, under the cards: set off by a rule and on the right, in the strongest
   buttons of the reply, so they read as acting on every card and not as one more card's. */
.changes.several footer.all {
  margin-top: 2px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.changes .shiro-button.edge {
  background: none;
  box-shadow: inset 0 0 0 1px var(--line-strong);
  color: var(--ink);
}
.changes .shiro-button.edge:hover:not(:disabled) {
  background: var(--hover);
}
.state.count {
  padding: 0;
  font: var(--type-ui-meta);
}
.op[data-op-state='rejected'] .new,
.op[data-op-state='stale'] .new {
  opacity: 0.5;
}
/* Tracked changes (pick 2B): words that went struck, words that came on a soft green. */
.new {
  margin: 0;
  font: var(--type-synopsis);
  font-style: normal;
  /* In the book's own font, as Write shows it, but at the chat's size and spacing (Text in the chat),
     so the words read as the book's without standing larger than the rest of the chat. */
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: var(--chat-size, 14px);
  line-height: var(--chat-leading, 1.45);
  letter-spacing: var(--manuscript-tracking, normal);
  word-spacing: var(--manuscript-word-spacing, normal);
  white-space: pre-wrap;
  color: var(--ink);
}
.new del {
  color: var(--danger);
  text-decoration: line-through;
  text-decoration-thickness: 1px;
  opacity: 0.85;
}
.new ins {
  text-decoration: none;
  border-radius: 2px;
  background: color-mix(in srgb, var(--success) 16%, transparent);
}
.detail {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
footer {
  margin-top: 4px;
}
.state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.spacer {
  flex: 1;
}
/* Words Shiro added that a check would like a second look at (pick 5B): underlined in the text
   like a spelling mistake, with the reason on hover; the count opens them all, in plain words. */
.checks-toggle {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.checks-toggle:hover {
  color: var(--ink);
}
.checks-toggle .wave {
  text-decoration: underline wavy var(--warning);
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}
.checks-toggle .chev {
  transition: transform 0.15s ease;
}
.checks-toggle[aria-expanded='true'] .chev {
  transform: rotate(180deg);
}
.checks {
  padding-top: 8px;
  border-top: 1px solid var(--line);
}
.checks-why {
  margin: 0 0 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.checks ul {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 4px;
}
.checks li {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.checks li b {
  font-weight: 500;
  color: var(--ink);
}
.check-mark {
  position: relative;
  text-decoration: underline wavy var(--warning);
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  cursor: help;
}
.check-mark:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
  border-radius: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .checks-toggle .chev {
    transition: none;
  }
}

/* Copy, Try again and What Shiro sent: icons under the reply being pointed at. */
.reply-tools {
  display: flex;
  align-items: center;
  gap: 2px;
  margin: -4px 0 0 -6px;
  opacity: 0;
}
.reply:hover .reply-tools,
.reply-tools:focus-within,
.reply-tools.shown {
  opacity: 1;
}
.reply-tools :deep(.icon-button) {
  color: var(--ink-faint);
}
.reply-tools :deep(.icon-button:hover) {
  color: var(--ink);
}
@media (hover: none) {
  .reply-tools {
    opacity: 1;
  }
}
</style>
