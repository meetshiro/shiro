<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Bot, Check, CirclePlay, Compass, MessagesSquare, Search, Users } from 'lucide-vue-next'
import { FocusScope } from 'reka-ui'
import BrandArt from '../base/BrandArt.vue'
import { CLOTH_BY_WRITER_KIND, pileStyle } from '../base/bookPile'
import AiPicture from './AiPicture.vue'
import LevelBough from './LevelBough.vue'
import MeetShiro from './MeetShiro.vue'
import PageDeck, { type DeckPage } from './PageDeck.vue'
import type { Locale } from '../../i18n/locale'
import { useAccountStore } from '../../stores/account'
import { useAiStore, type AiReach } from '../../stores/ai'
import {
  HEARD_ASKED,
  HEARD_FROM,
  useOnboardingStore,
  WRITER_KINDS,
  type HeardAsked,
  type WriterKind,
  type WriterLevel,
} from '../../stores/onboarding'
import { hasHostedAi, type RhythmMode, langOf } from '@shiro/core'
import { AI_COMPANIES } from '../../ai-consent'
import { useBackend } from '../../backend/types'
import { useRhythmStore } from '../../stores/rhythm'
import { useUiStore } from '../../stores/ui'
import { putSamplesOnShelf } from '../../onboarding/samples'
import { fieldOf } from '../../composables/useStrayTyping'
import { editorFontCss } from '../../fonts/editor'
import { MANUSCRIPT_ADJUST } from '../../manuscript'
import type { EditorFont } from '../../stores/ui'
import { pageRect, pageWindow } from '../../uiZoom'

/**
 * The first run (docs/onboarding): a few questions asked over the app itself. Home goes out of
 * focus behind a veil and each question is a scene set straight on it, with no pane: its lines soak
 * in one after another, the choices follow, and a hairline at the foot says how far along the
 * writer is. The writer's name, how much they have written, what they write and (where nothing
 * else says) how they heard of Shiro, the pace they want (no plan, a few times a week and how many,
 * or every day: docs/goals), AI or not, then Shiro's defaults or their page (the font and size to
 * write in, shown on a page of a book). A last line says the shelf is ready while the two samples go on it, then the veil
 * lifts and Home comes back into focus. Every answer can be changed in Settings, and the answers
 * follow the writer to their account once they sign in or sign up.
 */
const { t, locale } = useI18n()
const ui = useUiStore()
const ai = useAiStore()
const onboarding = useOnboardingStore()
const rhythmStore = useRhythmStore()
const account = useAccountStore()
const router = useRouter()

type Step =
  | 'welcome'
  | 'level'
  | 'writes'
  | 'rhythm'
  | 'perWeek'
  | 'heard'
  | 'customize'
  | 'page'
  | 'ai'
  | 'gift'
// How they heard of Shiro is asked only where nothing else says where they came from: not when
// their first visit carried a campaign's tags (the web, which then knows).
const backend = useBackend()
const askHeard = !backend.sourceKnown
/** How they keep count: before Customize, so taking the defaults never skips it. */
const rhythmChoice = ref<RhythmMode | null>(null)
/** Nothing is picked until the writer picks: these questions go on as they are answered. */
const perWeek = ref<number | null>(null)
const PER_WEEK = [1, 2, 3, 4, 5, 6, 7]
/** Answer the page question, or keep Shiro's defaults for it. */
const customize = ref<boolean | null>(null)
const STEPS = computed<Step[]>(() => [
  'welcome',
  'level',
  'writes',
  'rhythm',
  // Sessions a week only follow "A few times a week".
  ...(rhythmChoice.value === 'weekly' ? (['perWeek'] as const) : []),
  // AI or not is asked of everyone, before the defaults could skip it.
  'ai',
  // What comes free with the account, once AI is on (pick 1B).
  ...(aiOn.value && gift.value ? (['gift'] as const) : []),
  'customize',
  // The page only when they chose to customize.
  ...(customize.value !== false ? (['page'] as const) : []),
  // How they heard of Shiro comes last, whichever way they went.
  ...(askHeard ? (['heard'] as const) : []),
])
const step = ref<Step>('welcome')
const index = computed(() => STEPS.value.indexOf(step.value))
/** The scenes ahead of the writer: the page counts only while it is to be asked. */
const total = computed(() => STEPS.value.length)
const last = computed(() => index.value === total.value - 1)
/** Going back plays the scene the other way: its lines come down, not up. */
const backward = ref(false)
/** The questions are answered: the closing line shows while the samples go on the shelf. */
const ready = ref(false)
/** The veil is lifting off the app; the first run takes nothing more. */
const lifting = ref(false)

const lang = computed<Locale>(() => langOf(locale.value))
/** How far AI reaches, as answered: nowhere, the chat only, or everywhere. */
const useAi = ref<AiReach | null>(null)
/** The answers in the order asked, from 0 to max (2026-12-04). */
const REACHES: AiReach[] = ['off', 'chat', 'all']
/** Each answer's drawing: a "Do not disturb" door, a desk bell, the bell cart. */
const REACH_PICTURE = { off: 'door', chat: 'bell', all: 'cart' } as const
const REACH_TEXT = { off: 'off', chat: 'mid', all: 'on' } as const
/** AI as answered, else as Shiro has it now. */
const reach = computed<AiReach>(() => useAi.value ?? ai.chosenReach)
/** AI on, everywhere or in the chat only: the gift step (the chat) shows for both. */
const aiOn = computed(() => reach.value !== 'off')
/** How far the track under the answers is filled: up to the one picked, else the hovered one. */
const reachFill = computed(() => {
  const r = useAi.value ?? (REACHES.find((x) => hovered.value === REACH_PICTURE[x]) || null)
  return r ? REACHES.indexOf(r) : -1
})
/**
 * The free AI allowance this account comes with, for the step after the AI one: `ready` when it
 * may use it now, `confirm` while the address waits (a password account). Nothing for an account
 * on a plan with AI of its own, one the checks held back, or no account at all.
 */
const gift = computed<'ready' | 'confirm' | null>(() => {
  const a = account.account
  if (!a || hasHostedAi(a.plan)) return null
  if (a.freeAi === true) return 'ready'
  return a.unconfirmed && a.freeAiWhy === 'unconfirmed' ? 'confirm' : null
})
/** What to call the writer: their account's name, filled in if they are already signed in. */
const name = ref(account.account?.name ?? onboarding.answers?.name ?? '')
const level = ref<WriterLevel | null>(null)
/** What the writer writes: one or more. */
const writes = ref<WriterKind[]>([...(onboarding.answers?.writes ?? [])])
function toggleWrite(k: WriterKind) {
  writes.value = writes.value.includes(k)
    ? writes.value.filter((x) => x !== k)
    : WRITER_KINDS.filter((x) => x === k || writes.value.includes(x))
}
/** The picked kinds as words of the sentence under the pile, in the pile's order. */
const writesSaid = computed(() =>
  WRITER_KINDS.filter((k) => writes.value.includes(k)).map((k) => ({
    k,
    text: t(`onboarding.writes.say.${k}`),
  })),
)
/** How they heard of Shiro: one answer, or none. An answer no longer offered starts unpicked. */
const keptHeard = onboarding.answers?.heard
const heard = ref<HeardAsked | null>(
  (HEARD_ASKED as readonly string[]).includes(keptHeard ?? '') ? (keptHeard as HeardAsked) : null,
)
/** Where exactly, for the answers that ask one tap more (HEARD_FROM): optional. */
const heardFrom = ref<string | null>(heard.value ? (onboarding.answers?.heardFrom ?? null) : null)
/** Names said as they are, in every language; the rest are words of the first run. */
const BRANDS: Record<string, string> = {
  reddit: 'Reddit',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  x: 'X',
  facebook: 'Facebook',
  discord: 'Discord',
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
  perplexity: 'Perplexity',
  copilot: 'Copilot',
}
const fromLabel = (f: string) => BRANDS[f] ?? t(`onboarding.heard.from.${f}`)
const followUps = computed(() => (heard.value ? (HEARD_FROM[heard.value] ?? null) : null))
/**
 * Each answer is a postcard: the one picked is stamped with the seal and today's date. Where one
 * more tap can say where exactly, a row of chips follows and the run waits for it (or Done);
 * elsewhere it goes on once the stamp has landed. The closing card thanks them for that answer.
 */
function pickHeard(h: HeardAsked) {
  window.clearTimeout(going)
  if (heard.value === h) return void next()
  if (heard.value !== h) heardFrom.value = null
  heard.value = h
  if (HEARD_FROM[h]) {
    void nextTick(() =>
      stage.value
        ?.querySelector<HTMLElement>('.chips [role=radio]')
        ?.focus({ preventScroll: true }),
    )
  } else if (atOnce.value) {
    going = window.setTimeout(() => void next(), 700)
  }
}
/** The postmark: today, as a post office stamps it: day and month, the year under them. */
const postmark = computed(() => {
  const now = new Date()
  const day = new Intl.DateTimeFormat(lang.value, { day: 'numeric', month: 'short' })
    .format(now)
    .replace('.', '')
    .toUpperCase()
  return [day, String(now.getFullYear())] as const
})
/** Each answer's sign, in a small well at the start of its sheet. */
const HEARD_ICONS: Record<HeardAsked, Component> = {
  search: Search,
  ai: Bot,
  video: CirclePlay,
  social: MessagesSquare,
  friend: Users,
  other: Compass,
}
const busy = ref(false)
/**
 * Each kind as a book on the pile, as the templates of a new book are (styles/book-pile.css): its
 * cloth (CLOTH_BY_WRITER_KIND), and how it lies. "Something else" is a pale linen book.
 */
const bookStyle = (k: WriterKind, i: number) => ({
  ...pileStyle(k, i, WRITER_KINDS.length, CLOTH_BY_WRITER_KIND[k] ?? null),
  '--i': 6 + i,
})

// The page to write on: three fonts and three sizes, no more, shown on a page of a book as Write
// sets it. People read fastest in different fonts (docs/onboarding), so each name is set in itself;
// the rest are in the avatar menu's text card.
const FONTS = ['literata', 'sans', 'hyperlegible'] as const satisfies readonly EditorFont[]
const SIZES = [17, 19, 21] as const
type FirstFont = (typeof FONTS)[number]
type FirstSize = (typeof SIZES)[number]
const font = ref<FirstFont>(
  (FONTS as readonly string[]).includes(ui.editor.font)
    ? (ui.editor.font as FirstFont)
    : 'literata',
)
const size = ref<FirstSize>(
  (SIZES as readonly number[]).includes(ui.editor.size) ? (ui.editor.size as FirstSize) : 19,
)
const fontCss = (f: FirstFont) => editorFontCss(f)
// Each font at the same apparent size, as Write sets them.
const adjust = MANUSCRIPT_ADJUST
const sizeNames: Record<FirstSize, string> = { 17: 'small', 19: 'medium', 21: 'large' }
// The A drawn on each size card: the three steps made plain to see, smallest to largest.
const SIZE_GLYPH: Record<FirstSize, number> = { 17: 18, 19: 25, 21: 33 }
/**
 * Customize or the defaults, each as pages on a desk: Customize deals a deck of the looks the two
 * questions can give, the defaults are one page as it will be, Shiro writing on it if AI is on.
 */
const DECK: DeckPage[] = [
  { font: 'sans', size: 17, ai: true },
  { font: 'hyperlegible', size: 21, ai: false },
  { font: 'literata', size: 19, ai: true },
]
const defaultPage = computed<DeckPage[]>(() => [
  { font: font.value, size: size.value, ai: reach.value === 'all' },
])
/** The deck deals while Customize is picked, or while the pointer is over it. */
const overDeck = ref(false)

/** Continue is always shown, and goes on once the scene has an answer. */
const canGo = computed(() => {
  if (step.value === 'level') return level.value !== null
  if (step.value === 'writes') return writes.value.length > 0
  if (step.value === 'rhythm') return rhythmChoice.value !== null
  if (step.value === 'perWeek') return perWeek.value !== null
  if (step.value === 'ai') return useAi.value !== null
  if (step.value === 'customize') return customize.value !== null
  if (step.value === 'heard') return heard.value !== null
  return true
})
/** The questions that may be left unanswered: Skip goes on without an answer. */
const SKIPPABLE: Step[] = ['writes', 'heard']
const skippable = computed(() => SKIPPABLE.includes(step.value))

const stage = ref<HTMLElement | null>(null)
const nameInput = ref<HTMLInputElement | null>(null)
/**
 * The welcome's one question is typed, so it takes the focus; the other scenes focus their
 * heading. Called as each scene is put in the page, once the one before has left.
 */
function focusStep() {
  if (step.value === 'welcome' && !ready.value) return nameInput.value?.focus()
  const root = stage.value
  // Where a pick goes on at once, nothing looks picked before the writer picks: the heading takes
  // the focus, and the arrows reach the answers from there.
  const answer =
    root?.querySelector<HTMLElement>('[role=radio][aria-checked=true], [role=checkbox]') ??
    (atOnce.value ? null : root?.querySelector<HTMLElement>('[role=radio]'))
  ;(ready.value || !answer ? root?.querySelector<HTMLElement>('.heading') : answer)?.focus()
}

/**
 * A question with one answer goes on as soon as it is answered (a click, or Enter or Space on a
 * card), as a genre on the new book's shelf opens at once. The pick shows for a moment first.
 * Continue is there all the same, on every scene: it waits for an answer. Coming back to a scene
 * already answered, the answer shows picked and nothing goes on by itself: a pick only picks, and
 * Continue goes on with it.
 */
const AT_ONCE: Step[] = ['level', 'rhythm', 'perWeek', 'heard', 'customize', 'ai']
/**
 * Whether the scene came in with an answer already picked (one kept from before, or a scene come
 * back to): then a pick only picks, and Continue or Enter goes on (docs/design, "Steppers: when a
 * pick goes on").
 */
const openedPicked = ref(false)
watch(step, () => (openedPicked.value = canGo.value), { immediate: true, flush: 'sync' })
const atOnce = computed(() => AT_ONCE.includes(step.value) && !openedPicked.value)
let going = 0
/**
 * The answer showing picked, picked again: on at once, as Continue does, on every scene
 * (docs/design, "Steppers: when a pick goes on").
 */
function answerWith(set: () => void, again = false) {
  window.clearTimeout(going)
  if (again) return void next()
  set()
  if (atOnce.value) going = window.setTimeout(() => void next(), 220)
}
onBeforeUnmount(() => window.clearTimeout(going))

/**
 * Arrows move along the answers of a question (wrapping), Home and End go to the first and the
 * last, as in any radio group. Where the answer goes on at once they only move; elsewhere (the
 * page's font and size) moving picks, so the page shows it.
 */
const ARROWS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End']
function onArrows(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return
  const at = e.target instanceof HTMLElement ? e.target : null
  if (at?.classList.contains('heading') && ARROWS.includes(e.key)) {
    const first = stage.value?.querySelector<HTMLElement>('[role=radio], [role=checkbox]')
    if (first) {
      e.preventDefault()
      first.focus()
    }
    return
  }
  const group = at?.closest<HTMLElement>('[role=radiogroup], [role=group]')
  if (!at || !group) return
  const all = [...group.querySelectorAll<HTMLElement>('[role=radio], [role=checkbox]')]
  const i = all.indexOf(at)
  if (i < 0) return
  let to: number
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (i + 1) % all.length
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (i - 1 + all.length) % all.length
  else if (e.key === 'Home') to = 0
  else if (e.key === 'End') to = all.length - 1
  else return
  e.preventDefault()
  const el = all[to]!
  el.focus()
  if (group.getAttribute('role') === 'radiogroup' && !atOnce.value) el.click()
}
/** The first scene opens slowly, behind the veil; once the writer has moved on, none waits. */
const moved = ref(false)
function go(to: Step, back = false) {
  moved.value = true
  backward.value = back
  step.value = to
}

/** How long the closing line stays before the veil lifts, at least: long enough to read. */
const HOLD = 1800
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
const emit = defineEmits<{ finishing: []; close: [] }>()
async function next(skipping = false) {
  if ((!canGo.value && !skipping) || busy.value) return
  window.clearTimeout(going)
  if (!last.value) return go(STEPS.value[index.value + 1]!)
  busy.value = true
  moved.value = true
  backward.value = false
  emit('finishing')
  ui.setEditor({ font: font.value, size: size.value })
  // In a store's phone app the AI scene names the companies: choosing AI there is the consent. A
  // choice left as it stood is not one, and the app asks once the first run is over (AiConsent.vue).
  if (useAi.value && useAi.value !== 'off') ai.setConsent('yes')
  onboarding.answer({
    ...(name.value.trim() ? { name: name.value.trim().slice(0, 100) } : {}),
    locale: lang.value,
    ai: aiOn.value,
    ...(reach.value === 'chat' ? { aiChat: true } : {}),
    // Asked of everyone now, before Customize.
    aiChosen: true,
    level: level.value ?? 'some',
    // Skipped, nothing is kept: not even what an earlier answer said.
    writes: writes.value.length ? writes.value : undefined,
    ...(heard.value ? { heard: heard.value } : {}),
    ...(heard.value && heardFrom.value ? { heardFrom: heardFrom.value } : {}),
    rhythm: rhythmChoice.value ?? 'daily',
    ...(rhythmChoice.value === 'weekly' ? { perWeek: perWeek.value ?? 3 } : {}),
  })
  rhythmStore.set({
    mode: rhythmChoice.value ?? 'daily',
    ...(rhythmChoice.value === 'weekly' ? { perWeek: perWeek.value ?? 3 } : {}),
  })
  ready.value = true
  const held = wait(HOLD)
  // The samples go on the shelf before Home shows; a failure leaves the shelf as it was.
  await putSamplesOnShelf().catch(() => {})
  await held
  lift()
}
function back() {
  window.clearTimeout(going)
  if (index.value > 0 && !busy.value) go(STEPS.value[index.value - 1]!, true)
}
/** Leaves an optional question unanswered and goes on: what was picked on it is dropped. */
function skip() {
  if (!skippable.value || busy.value) return
  if (step.value === 'writes') writes.value = []
  if (step.value === 'heard') {
    heard.value = null
    heardFrom.value = null
  }
  void next(true)
}
const fontName = computed(() => t(`onboarding.font.${font.value}`))
/**
 * The veil lifts and the app comes back into focus; the first run closes once it has. It is
 * inert meanwhile, and a veil whose fade never ends (no animation at all) still closes.
 */
let closing = 0
function lift() {
  if (lifting.value) return
  lifting.value = true
  closing = window.setTimeout(finish, 1600)
}
function finish() {
  window.clearTimeout(closing)
  emit('close')
}
onBeforeUnmount(() => window.clearTimeout(closing))
/** A heading's words, each soaking in after the one before. Non-breaking spaces keep theirs. */
const words = (s: string) => s.split(' ')

function signIn() {
  void router.push({ name: 'sign-in' })
}

function key(e: KeyboardEvent) {
  if (e.isComposing || e.defaultPrevented) return
  if (e.key === 'Escape' && !ready.value && index.value > 0) {
    e.preventDefault()
    return back()
  }
  if (e.key !== 'Enter') return
  const el = e.target instanceof HTMLElement ? e.target : null
  // A book is pulled out with Space; Enter goes on, once one is picked (or ticks the first).
  if (el?.getAttribute('role') === 'checkbox' && writes.value.length === 0) return
  // A card that goes on at once, or a button, takes Enter as a click; the page's font and size,
  // picked as they are moved along, go on.
  const role = el?.getAttribute('role')
  if (el instanceof HTMLButtonElement && role !== 'checkbox' && (role !== 'radio' || atOnce.value))
    return
  e.preventDefault()
  // How they heard, with nothing picked: Enter skips it, as it always could.
  if (step.value === 'heard' && !heard.value) return skip()
  void next()
}

/** How far the seal starts below its place: from the middle of the window. */
const crest = ref<HTMLElement | null>(null)
const sealDy = ref(0)
onMounted(() => {
  const r = crest.value && pageRect(crest.value)
  if (r) sealDy.value = Math.round(pageWindow().height / 2 - (r.top + r.height / 2))
  focusStep()
  // Home mounts under the veil at the same time and may take the focus once it has: take it back.
  void nextTick(focusName)
  window.setTimeout(focusName, 0)
})

// The welcome's name is the one thing to type: it has the focus whenever the window comes back
// (not on a touch screen, where it would throw up the keyboard), and letters typed while no field
// has the focus land in it, as on the sign-in page.
const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
const naming = () => step.value === 'welcome' && !ready.value && !lifting.value
function focusName() {
  if (!naming() || touch) return
  const active = document.activeElement
  if (active instanceof HTMLElement && active !== document.body && fieldOf(active)) return
  nameInput.value?.focus({ preventScroll: true })
}
useEventListener(window, 'focus', focusName)
/** Menus, lists and canvases keep the letters typed in them. */
const OWNS_KEYS =
  '[role=menu], [role=menubar], [role=listbox], [role=combobox], [role=application], [role=slider], [role=tree], [data-own-keys]'
// Captured before anything under the veil, which would send the letter elsewhere.
useEventListener(
  window,
  'keydown',
  (e: KeyboardEvent) => {
    if (!naming() || e.defaultPrevented || e.isComposing) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    // Printable keys only; Space keeps pressing the button that has the focus.
    if (e.key.length !== 1 || e.key === ' ') return
    const field = nameInput.value
    if (!field?.isConnected || field.closest('[inert]')) return
    if (fieldOf(e.target)) return
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && fieldOf(active)) return
    if (e.target instanceof Element && e.target.closest(OWNS_KEYS)) return
    if (name.value.length >= 100) return
    e.preventDefault()
    name.value += e.key
    field.focus({ preventScroll: true })
    // The caret goes after the letter, once the field shows it.
    void nextTick(() => field.setSelectionRange(name.value.length, name.value.length))
  },
  { capture: true },
)

/** The questions that call the writer by the name they gave, when they gave one. */
const NAMED: Step[] = ['level', 'rhythm', 'ai', 'heard']
const title = computed(() =>
  ready.value
    ? name.value.trim()
      ? t('onboarding.readyName', { name: name.value.trim() })
      : t('onboarding.ready')
    : step.value === 'welcome'
      ? t('onboarding.language.title')
      : NAMED.includes(step.value) && name.value.trim()
        ? t(`onboarding.${step.value}.titleName`, { name: name.value.trim() })
        : t(`onboarding.${step.value}.title`),
)
const hint = computed(() =>
  ready.value
    ? // The closing card thanks them for how they heard of Shiro, when they said.
      heard.value
      ? t(`onboarding.heard.thanks.${heard.value}`)
      : ''
    : t(step.value === 'welcome' ? 'onboarding.language.hint' : `onboarding.${step.value}.hint`),
)

const levels: WriterLevel[] = ['first', 'some', 'pro']
/** The card under the pointer, so its drawing comes alive as the picked one's does. */
const hovered = ref<string | null>(null)
watch(step, () => (hovered.value = null))
/** No plan: a few strokes where they fell (x, y). */
const FREE_MARKS: [number, number][] = [
  [8, 16],
  [40, 27],
  [62, 13],
  [94, 24],
]
</script>

<template>
  <div
    class="first-run"
    data-testid="first-run"
    :class="{ lifting, backward, opening: !moved }"
    :inert="lifting || undefined"
    @keydown="key"
    @keydown.capture="onArrows"
  >
    <!-- The app, out of focus. It comes back as the veil lifts, and the first run closes then. -->
    <div class="veil" aria-hidden="true" @animationend.self="lifting && finish()" />
    <FocusScope as-child trapped loop @mount-auto-focus.prevent>
      <section
        ref="stage"
        class="stage"
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-run-title"
        :data-step="ready ? 'ready' : step"
      >
        <!-- The seal: the first run opens on it alone, in the middle of the window; it rises to
             its place at the head and the welcome soaks in under it. -->
        <span ref="crest" class="crest" :style="{ '--seal-dy': `${sealDy}px` }">
          <BrandArt name="seal" class="seal" />
        </span>

        <Transition name="scene" mode="out-in" @enter="focusStep">
          <div
            :key="ready ? 'ready' : step"
            class="scene"
            :class="{
              wide: step === 'page' && !ready,
              mid:
                (step === 'level' ||
                  step === 'rhythm' ||
                  step === 'perWeek' ||
                  step === 'heard' ||
                  step === 'ai' ||
                  step === 'gift' ||
                  step === 'customize') &&
                !ready,
            }"
          >
            <h1 id="first-run-title" tabindex="-1" class="heading">
              <template v-for="(w, i) in words(title)" :key="i"
                ><span class="word" :style="{ '--i': i }">{{ w }}</span
                >{{ ' ' }}</template
              >
            </h1>
            <p v-if="hint" class="sub line" :style="{ '--i': 4 }">{{ hint }}</p>

            <template v-if="ready" />
            <template v-else-if="step === 'welcome'">
              <!-- The question is a sentence the writer finishes, in the book's serif, on a line. -->
              <label class="sentence line" :style="{ '--i': 6 }">
                <span class="name-label">{{ t('onboarding.name.label') }}</span>
                <span class="name-box">
                  <!-- As wide as what is typed, so the line under the name is as long as the name. -->
                  <span class="name-size" :class="{ empty: !name }" aria-hidden="true">{{
                    name || t('onboarding.name.placeholder')
                  }}</span>
                  <input
                    ref="nameInput"
                    v-model="name"
                    class="name-input"
                    type="text"
                    autocomplete="name"
                    maxlength="100"
                    :placeholder="t('onboarding.name.placeholder')"
                    aria-describedby="first-run-name-note"
                    data-testid="first-run-name"
                  />
                </span>
              </label>
            </template>

            <template v-else-if="step === 'level'">
              <!-- Each answer has its drawing: the plum of the empty chat, at three ages. -->
              <div class="choices across" role="radiogroup" aria-labelledby="first-run-title">
                <button
                  v-for="(l, i) in levels"
                  :key="l"
                  type="button"
                  role="radio"
                  class="choice pictured line"
                  :style="{ '--i': 6 + i }"
                  :aria-checked="level === l"
                  :data-testid="`first-run-level-${l}`"
                  @click="answerWith(() => (level = l), level === l)"
                  @pointerenter="hovered = l"
                  @pointerleave="hovered = null"
                >
                  <LevelBough
                    class="picture"
                    :class="{ live: level === l || hovered === l }"
                    :level="l"
                  />
                  <span class="name">{{ t(`onboarding.level.${l}`) }}</span>
                </button>
              </div>
            </template>

            <template v-else-if="step === 'writes'">
              <!-- The kinds are books lying on a pile, as the templates of a new book are. Each spine
                   has a gilt ring to tick (pick B, 2026-11-15), and the answer is read back as a
                   sentence under the pile, so it is clear what is picked and that more can be. -->
              <div class="book-pile writes-pile" role="group" aria-labelledby="first-run-title">
                <button
                  v-for="(k, i) in WRITER_KINDS"
                  :key="k"
                  type="button"
                  role="checkbox"
                  class="cloth-book line"
                  :class="{ pulled: writes.includes(k), linen: !CLOTH_BY_WRITER_KIND[k] }"
                  :style="bookStyle(k, i)"
                  :aria-checked="writes.includes(k)"
                  :data-testid="`first-run-writes-${k}`"
                  @click="toggleWrite(k)"
                >
                  <span class="cloth-tick" aria-hidden="true"
                    ><Check :size="12" :stroke-width="2.6"
                  /></span>
                  <span class="cloth-title">{{ t(`onboarding.writes.${k}`) }}</span>
                  <span class="cloth-hint">{{ t(`onboarding.writes.hints.${k}`) }}</span>
                </button>
              </div>
              <p class="writes-say" aria-live="polite" data-testid="first-run-writes-say">
                {{ t('onboarding.writes.say.lead') }}
                <template v-if="writesSaid.length">
                  <template v-for="(w, i) in writesSaid" :key="w.k">
                    <span v-if="i > 0">{{
                      i === writesSaid.length - 1 ? ` ${t('onboarding.writes.say.and')} ` : ', '
                    }}</span
                    ><em>{{ w.text }}</em>
                  </template>
                </template>
                <span v-else class="blank">{{ t('onboarding.writes.say.blank') }}</span
                >.
              </p>
            </template>

            <template v-else-if="step === 'rhythm'">
              <!-- Three paces, each with its drawing: words here and there, a week's rings, or a run
                   of days. No plan first, so the gentlest answer is the first one seen. -->
              <div class="choices across" role="radiogroup" aria-labelledby="first-run-title">
                <button
                  v-for="(m, i) in ['free', 'weekly', 'daily'] as const"
                  :key="m"
                  type="button"
                  role="radio"
                  class="choice pictured line"
                  :style="{ '--i': 6 + i }"
                  :aria-checked="rhythmChoice === m"
                  :data-testid="`first-run-rhythm-${m}`"
                  @click="answerWith(() => (rhythmChoice = m), rhythmChoice === m)"
                  @pointerenter="hovered = m"
                  @pointerleave="hovered = null"
                >
                  <svg
                    class="picture rhythm-picture"
                    :class="[m, { live: rhythmChoice === m || hovered === m }]"
                    viewBox="0 0 128 48"
                    aria-hidden="true"
                  >
                    <template v-if="m === 'free'">
                      <!-- A few strokes, where they fell. -->
                      <rect
                        v-for="([x, y], k) in FREE_MARKS"
                        :key="k"
                        class="mark"
                        :class="{ faint: k === 2 }"
                        :style="{ '--k': k }"
                        :x="x"
                        :y="y"
                        width="12"
                        height="6"
                        rx="3"
                        :fill="k === 2 ? undefined : 'currentColor'"
                      />
                    </template>
                    <template v-else-if="m === 'daily'">
                      <rect
                        v-for="k in 6"
                        :key="k"
                        class="mark"
                        :style="{ '--k': k - 1 }"
                        :x="4 + (k - 1) * 18"
                        y="21"
                        width="12"
                        height="6"
                        rx="3"
                        fill="currentColor"
                      />
                      <rect
                        x="112"
                        y="23"
                        width="12"
                        height="2"
                        rx="1"
                        class="mark faint"
                        :style="{ '--k': 6 }"
                      />
                    </template>
                    <template v-else>
                      <circle
                        v-for="k in 2"
                        :key="k"
                        class="mark"
                        :style="{ '--k': k - 1 }"
                        :cx="12 + (k - 1) * 26"
                        cy="24"
                        r="9"
                        fill="currentColor"
                      />
                      <circle
                        class="mark now"
                        :style="{ '--k': 2 }"
                        cx="64"
                        cy="24"
                        r="8.25"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.5"
                      />
                      <circle
                        v-for="k in 2"
                        :key="`s${k}`"
                        :style="{ '--k': 2 + k }"
                        :cx="90 + (k - 1) * 26"
                        cy="24"
                        r="8.25"
                        fill="none"
                        class="mark faint-stroke"
                        stroke-width="1.5"
                        stroke-dasharray="3 3"
                      />
                    </template>
                  </svg>
                  <span class="name">{{ t(`onboarding.rhythm.${m}`) }}</span>
                  <span class="hint">{{ t(`onboarding.rhythm.${m}Hint`) }}</span>
                </button>
              </div>
              <p class="name-note line" :style="{ '--i': 8 }">{{ t('onboarding.rhythm.note') }}</p>
            </template>

            <template v-else-if="step === 'perWeek'">
              <div class="per-week line" :style="{ '--i': 6 }">
                <div class="counts" role="radiogroup" aria-labelledby="first-run-title">
                  <button
                    v-for="k in PER_WEEK"
                    :key="k"
                    type="button"
                    role="radio"
                    class="count"
                    :aria-checked="perWeek === k"
                    :data-testid="`first-run-per-week-${k}`"
                    @click="answerWith(() => (perWeek = k), perWeek === k)"
                  >
                    {{ k }}
                  </button>
                </div>
              </div>
            </template>

            <template v-else-if="step === 'heard'">
              <!-- One answer, or none (Skip). Each answer is a postcard; the one picked gets the
                   seal and today's postmark, then, where it can say more, one row of chips. -->
              <div class="choices postcards" role="radiogroup" aria-labelledby="first-run-title">
                <button
                  v-for="(h, i) in HEARD_ASKED"
                  :key="h"
                  type="button"
                  role="radio"
                  class="choice postcard line"
                  :style="{ '--i': 6 + Math.floor(i / 2) }"
                  :aria-checked="heard === h"
                  :data-testid="`first-run-heard-${h}`"
                  @click="pickHeard(h)"
                >
                  <span class="card-sign" aria-hidden="true">
                    <component :is="HEARD_ICONS[h]" :size="18" :stroke-width="1.6" />
                  </span>
                  <span class="card-words">
                    <span class="name">{{ t(`onboarding.heard.${h}`) }}</span>
                    <span class="hint">{{ t(`onboarding.heard.hints.${h}`) }}</span>
                  </span>
                  <span class="stamp-box" aria-hidden="true">
                    <BrandArt v-if="heard === h" name="seal" class="stamp" />
                  </span>
                  <svg v-if="heard === h" class="postmark" viewBox="0 0 100 40" aria-hidden="true">
                    <circle cx="20" cy="20" r="16.5" />
                    <circle cx="20" cy="20" r="13" />
                    <text x="20" y="19" text-anchor="middle" class="pm-day">{{ postmark[0] }}</text>
                    <text x="20" y="27" text-anchor="middle" class="pm-year">
                      {{ postmark[1] }}
                    </text>
                    <path d="M38 12 q7 -4 14 0 t14 0 t14 0 t14 0" />
                    <path d="M38 20 q7 -4 14 0 t14 0 t14 0 t14 0" />
                    <path d="M38 28 q7 -4 14 0 t14 0 t14 0 t14 0" />
                  </svg>
                </button>
              </div>
              <Transition name="follow">
                <div v-if="heard && followUps" :key="heard" class="follow">
                  <p id="first-run-follow" class="follow-q">
                    {{ t(`onboarding.heard.ask.${heard}`) }}
                  </p>
                  <div class="chips" role="radiogroup" aria-labelledby="first-run-follow">
                    <button
                      v-for="(f, i) in followUps"
                      :key="f"
                      type="button"
                      role="radio"
                      class="chip"
                      :style="{ '--k': i }"
                      :aria-checked="heardFrom === f"
                      :data-testid="`first-run-heard-from-${f}`"
                      @click="answerWith(() => (heardFrom = f), heardFrom === f)"
                    >
                      {{ fromLabel(f) }}
                    </button>
                  </div>
                </div>
              </Transition>
            </template>

            <template v-else-if="step === 'customize'">
              <!-- Each choice is pages on a desk: a deck that deals the looks to pick from, or the
                   one page the defaults give. The picked one is a sheet of paper, as everywhere. -->
              <div class="choices across two" role="radiogroup" aria-labelledby="first-run-title">
                <button
                  v-for="(on, i) in [true, false]"
                  :key="String(on)"
                  type="button"
                  role="radio"
                  class="choice dealt line"
                  :style="{ '--i': 6 + i }"
                  :aria-checked="customize === on"
                  :data-testid="`first-run-${on ? 'customize' : 'defaults'}`"
                  @click="answerWith(() => (customize = on), customize === on)"
                  @pointerenter="on && (overDeck = true)"
                  @pointerleave="on && (overDeck = false)"
                >
                  <PageDeck
                    :pages="on ? DECK : defaultPage"
                    :single="!on"
                    :deal="on && (customize === true || overDeck)"
                    :lit="customize === on"
                    :tag="
                      t(on ? 'onboarding.customize.customTag' : 'onboarding.customize.defaultsTag')
                    "
                  />
                  <span class="dealt-meta">
                    <span class="dealt-words">
                      <span class="dealt-name">{{
                        t(on ? 'onboarding.customize.custom' : 'onboarding.customize.defaults')
                      }}</span>
                      <span class="hint">{{
                        on
                          ? t('onboarding.customize.customHint')
                          : t(
                              aiOn
                                ? 'onboarding.customize.defaultsHint'
                                : 'onboarding.customize.defaultsNoAi',
                              { font: fontName, size },
                            )
                      }}</span>
                    </span>
                    <span class="dealt-check" aria-hidden="true">
                      <Check :size="14" :stroke-width="1.8" />
                    </span>
                  </span>
                </button>
              </div>
            </template>

            <template v-else-if="step === 'page'">
              <div class="page-pick">
                <div class="page-options">
                  <p id="first-run-font-label" class="group line" :style="{ '--i': 6 }">
                    {{ t('onboarding.page.font') }}
                  </p>
                  <div class="choices" role="radiogroup" aria-labelledby="first-run-font-label">
                    <button
                      v-for="(f, i) in FONTS"
                      :key="f"
                      type="button"
                      role="radio"
                      class="choice line"
                      :style="{ '--i': 6 + i }"
                      :aria-checked="font === f"
                      :data-testid="`first-run-font-${f}`"
                      @click="font = f"
                    >
                      <span
                        class="font-name"
                        :style="{ fontFamily: fontCss(f), fontSizeAdjust: adjust }"
                        >{{ t(`onboarding.font.${f}`) }}</span
                      >
                      <span class="hint">{{ t(`onboarding.font.${f}Hint`) }}</span>
                    </button>
                  </div>
                  <p id="first-run-size-label" class="group line" :style="{ '--i': 9 }">
                    {{ t('onboarding.page.size') }}
                  </p>
                  <!-- Three sizes as little cards like the fonts above: each shows a letter A
                       in the picked font at its size, sitting on a ruled line of the page. -->
                  <div
                    class="sizes line"
                    :style="{ '--i': 9 }"
                    role="radiogroup"
                    aria-labelledby="first-run-size-label"
                  >
                    <button
                      v-for="s in SIZES"
                      :key="s"
                      type="button"
                      role="radio"
                      class="choice size"
                      :aria-checked="size === s"
                      :data-testid="`first-run-size-${s}`"
                      @click="size = s"
                    >
                      <span class="size-glyph" aria-hidden="true">
                        <span
                          class="size-a"
                          :style="{
                            fontFamily: fontCss(font),
                            fontSizeAdjust: adjust,
                            fontSize: `${SIZE_GLYPH[s]}px`,
                          }"
                          >A</span
                        >
                      </span>
                      <span class="size-name">{{ t(`onboarding.size.${sizeNames[s]}`) }}</span>
                      <span class="size-count">{{ t('onboarding.size.px', { n: s }) }}</span>
                    </button>
                  </div>
                </div>
                <!-- The page as Write shows it, in the font and size picked: a sheet of the book,
                     lying on the app. A new font soaks into it. -->
                <div
                  class="preview line"
                  :style="{ '--i': 7 }"
                  aria-hidden="true"
                  data-testid="first-run-preview"
                >
                  <article
                    class="page-sheet"
                    :style="{ fontFamily: fontCss(font), fontSizeAdjust: adjust }"
                  >
                    <Transition name="ink" mode="out-in">
                      <div :key="font" class="page-text">
                        <p class="chapter">{{ t('onboarding.page.chapter') }}</p>
                        <p class="title">{{ t('onboarding.page.heading') }}</p>
                        <p class="text" :style="{ fontSize: `${size}px` }">
                          {{ t('onboarding.page.first') }}
                        </p>
                        <p class="text" :style="{ fontSize: `${size}px` }">
                          {{ t('onboarding.page.second') }}
                        </p>
                      </div>
                    </Transition>
                  </article>
                </div>
              </div>
            </template>

            <template v-else-if="step === 'ai'">
              <!-- Three answers from 0 to max, each with its hotel drawing: a "Do not disturb"
                   hanger on a closed door, a desk bell rung only when wanted (the chat), and the
                   bell cart that brings everything. Under them, a track fills up to the pick. -->
              <div class="ai-scale">
                <div class="choices across" role="radiogroup" aria-labelledby="first-run-title">
                  <button
                    v-for="(r, i) in REACHES"
                    :key="r"
                    type="button"
                    role="radio"
                    class="choice pictured line"
                    :style="{ '--i': 6 + i }"
                    :aria-checked="useAi === r"
                    :data-testid="`first-run-ai-${r === 'all' ? 'on' : r}`"
                    @click="answerWith(() => (useAi = r), useAi === r)"
                    @pointerenter="hovered = REACH_PICTURE[r]"
                    @pointerleave="hovered = null"
                  >
                    <AiPicture
                      class="picture"
                      :kind="REACH_PICTURE[r]"
                      :live="useAi === r || hovered === REACH_PICTURE[r]"
                    />
                    <span class="name">{{ t(`onboarding.ai.${REACH_TEXT[r]}`) }}</span>
                    <span class="hint">{{ t(`onboarding.ai.${REACH_TEXT[r]}Hint`) }}</span>
                  </button>
                </div>
                <div
                  class="reach-track line"
                  :class="{ picked: useAi !== null }"
                  :style="{ '--i': 9, '--fill': `${Math.max(0, reachFill) * 50}%` }"
                  aria-hidden="true"
                >
                  <i />
                  <b v-for="(r, i) in REACHES" :key="r" :class="{ lit: i <= reachFill }" />
                </div>
                <p
                  v-if="backend.store"
                  class="ai-sent line"
                  :style="{ '--i': 9 }"
                  data-testid="first-run-ai-sent"
                >
                  {{ t('onboarding.ai.sent', { companies: AI_COMPANIES }) }}
                </p>
              </div>
            </template>

            <template v-else-if="step === 'gift'">
              <!-- Shiro at work in a small chat (its three uses in turn) and what comes free, as a
                   coupon beside it. -->
              <MeetShiro
                class="line"
                :style="{ '--i': 6 }"
                :sealed="gift === 'confirm'"
                :email="account.account?.email"
              />
            </template>

            <!-- Back (or, on the welcome, sign-in) on the left; on the right Skip where the
                 question may be left out, the Enter hint and Continue, shown on every scene and
                 waiting for an answer. -->
            <div v-if="!ready" class="actions line" :style="{ '--i': 11 }">
              <button
                v-if="step === 'welcome' && account.available && !account.account"
                type="button"
                class="shiro-button quiet aside"
                @click="signIn"
              >
                {{ t('onboarding.signIn') }}
              </button>
              <button
                v-if="index > 0"
                type="button"
                class="shiro-button aside"
                data-testid="first-run-back"
                @click="back"
              >
                {{ t('onboarding.back') }}
              </button>
              <button
                v-if="skippable"
                type="button"
                class="shiro-button quiet"
                :disabled="busy"
                data-testid="first-run-skip"
                @click="skip"
              >
                {{ t('onboarding.skip') }}
              </button>
              <span
                v-if="canGo"
                :id="step === 'welcome' ? 'first-run-name-note' : undefined"
                class="or"
                data-testid="first-run-or-enter"
                >{{
                  step === 'welcome' ? t('onboarding.name.note') : t('onboarding.orEnter')
                }}</span
              >
              <button
                type="button"
                class="shiro-button primary"
                :disabled="!canGo || busy"
                data-testid="first-run-next"
                @click="next()"
              >
                {{ last ? t('onboarding.finish') : t('onboarding.next') }}
              </button>
            </div>
          </div>
        </Transition>

        <!-- How far along: a hairline that fills, and is full on the last scene. -->
        <div
          class="progress"
          role="progressbar"
          aria-valuemin="0"
          :aria-valuemax="total"
          :aria-valuenow="ready ? total : index + 1"
          :aria-label="t('onboarding.step', { n: index + 1, of: total })"
        >
          <span :style="{ scale: `${ready ? 1 : (index + 1) / total} 1` }" />
        </div>
      </section>
    </FocusScope>
  </div>
</template>

<style scoped>
.ai-sent {
  max-width: 60ch;
  margin: var(--space-4) auto 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: center;
  text-wrap: pretty;
}
.first-run {
  --gutter: clamp(16px, 4 * var(--vw), 56px);
  /* How far a line travels as it soaks in; going back, it comes down instead. */
  --soak-from: calc(var(--rise) * 3);
  --lead: 0ms;
  position: fixed;
  inset: 0;
  z-index: 60;
}
.first-run.backward {
  --soak-from: calc(var(--rise) * -3);
}
/* The first scene waits for the seal: it is stamped alone in the middle, then rises to its place,
   and the welcome soaks in under it. */
.first-run.opening {
  --lead: calc(var(--stagger) * 8 + 1300ms);
}
.first-run.lifting {
  pointer-events: none;
}

/*
 * The veil: the app behind is frosted and washed with the desk's colour, most under the lines and
 * less toward the edges, so the shelf and its covers still glow through. It fades in, so the app
 * is seen for a moment and then goes out of focus.
 */
.veil {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    ellipse 75% 70% at 50% 46%,
    color-mix(in srgb, var(--desk) 82%, transparent),
    color-mix(in srgb, var(--desk) 40%, transparent)
  );
  -webkit-backdrop-filter: var(--stage-blur);
  backdrop-filter: var(--stage-blur);
  animation: first-run-veil-in var(--dur-moment) var(--ease) backwards;
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .veil {
    background: color-mix(in srgb, var(--desk) 96%, transparent);
  }
}
:root[data-contrast='high'] .veil {
  background: color-mix(in srgb, var(--desk) 96%, transparent);
}
.lifting .veil {
  animation: first-run-veil-out var(--dur-moment) var(--ease) forwards;
}
@keyframes first-run-veil-in {
  from {
    opacity: 0;
  }
}
@keyframes first-run-veil-out {
  to {
    opacity: 0;
  }
}

.stage {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-6);
  padding: max(40px, env(safe-area-inset-top)) var(--gutter) max(32px, env(safe-area-inset-bottom));
  overflow: auto;
  overscroll-behavior: contain;
  outline: none;
  transition:
    opacity var(--dur-drawer) var(--ease-in),
    filter var(--dur-drawer) var(--ease-in);
}
.lifting .stage {
  opacity: 0;
  filter: blur(var(--soak-blur));
}
.crest {
  flex: none;
  display: block;
  width: 44px;
  height: 44px;
  color: var(--vermilion);
}
.seal {
  width: 100%;
  height: 100%;
}
.opening .crest {
  animation: first-run-seal 1900ms var(--ease-out) backwards;
}
@keyframes first-run-seal {
  0% {
    opacity: 0;
    translate: 0 var(--seal-dy);
    scale: 2.6;
    filter: blur(6px);
  }
  14% {
    opacity: 1;
    translate: 0 var(--seal-dy);
    scale: 2.1;
    filter: blur(0);
  }
  20% {
    translate: 0 var(--seal-dy);
    scale: 2.2;
  }
  52% {
    translate: 0 var(--seal-dy);
    scale: 2.2;
  }
  100% {
    translate: 0 0;
    scale: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .opening .crest {
    animation: none;
  }
  .first-run.opening {
    --lead: 0ms;
  }
}

/* A scene: a heading, a line under it, what is asked, and the way on, down the middle. */
.scene {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: min(440px, 100%);
  margin: auto 0;
  text-align: center;
}
.scene.wide {
  width: min(880px, 100%);
}
.scene.mid {
  width: min(680px, 100%);
}
/* Each line soaks in after the one before it, as Shiro's own words do in the text. */
.line,
.word {
  animation: first-run-soak var(--dur-soak) var(--ease-out) backwards;
  animation-delay: calc(var(--lead) + var(--i, 0) * var(--stagger));
}
@keyframes first-run-soak {
  from {
    opacity: 0;
    filter: blur(var(--soak-blur));
    translate: 0 var(--soak-from);
  }
}
/* The scene before leaves at once, the way it was going. */
.scene-leave-active {
  transition:
    opacity var(--dur-slide) var(--ease-in),
    translate var(--dur-slide) var(--ease-in),
    filter var(--dur-slide) var(--ease-in);
}
.scene-leave-to {
  opacity: 0;
  translate: 0 calc(var(--soak-from) * -1);
  filter: blur(var(--soak-blur));
}

.heading {
  margin: 0 0 var(--space-2);
  /* Wider than the choices under it: a heading sits on one line where the window has room. */
  width: max-content;
  max-width: min(720px, 100 * var(--vw) - 2 * var(--gutter));
  font: var(--type-display);
  color: var(--ink);
  text-wrap: balance;
  outline: none;
}
/* The first and the last scenes are title cards: the welcome, and the shelf being ready. */
[data-step='welcome'] .heading,
[data-step='ready'] .heading {
  margin-bottom: var(--space-3);
  font: var(--type-display-xl);
}
.word {
  display: inline-block;
}
.sub {
  margin: 0 0 var(--space-6);
  width: max-content;
  max-width: min(520px, 100 * var(--vw) - 2 * var(--gutter));
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-wrap: pretty;
}

/* The name: a sentence on one line, and a rule under the part the writer writes. */
.sentence {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: 0 0.3em;
  width: max-content;
  max-width: calc(100 * var(--vw) - 2 * var(--gutter));
  margin-top: var(--space-4);
  font: var(--type-page-title);
}
.name-label {
  font-weight: 400;
  color: var(--ink-muted);
}
.name-box {
  display: inline-grid;
  max-width: 100%;
  border-bottom: 1.5px solid var(--ink);
}
.name-size,
.name-input {
  grid-area: 1 / 1;
  min-width: 0;
  padding: 2px 2px 6px;
  font: inherit;
  text-align: left;
}
.name-size {
  visibility: hidden;
  overflow: hidden;
  white-space: pre;
}
.name-size.empty,
.name-input::placeholder {
  font-style: italic;
  font-weight: 400;
}
/* The field takes the width of what is typed (the line above), never its own. */
.name-input {
  width: 0;
  min-width: 100%;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--ink);
  outline: none;
}
.name-input::placeholder {
  color: var(--ink-faint);
}
.name-note {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}

/* The choices lie on the veil like sheets of glass; the one picked is a sheet of paper. */
.choices {
  display: grid;
  gap: var(--space-2);
  width: 100%;
}
.choice {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  min-height: 48px;
  padding: 12px 16px;
  border: 0;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--sheet) 62%, transparent);
  box-shadow: inset 0 0 0 1px var(--edge);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--dur-press) var(--ease),
    box-shadow var(--dur-press) var(--ease),
    scale var(--dur-press) var(--ease);
}
.choice:hover {
  background: color-mix(in srgb, var(--sheet) 84%, transparent);
}
.choice:active {
  scale: 0.99;
}
.choice[aria-checked='true'] {
  background: var(--sheet);
  box-shadow:
    inset 0 0 0 2px var(--ink),
    var(--shadow-card);
}
.choice:focus-visible {
  outline: 2px solid var(--focus, var(--ink));
  outline-offset: 2px;
}
.name {
  font: var(--type-ui-body-strong);
}
/*
 * How they heard: each answer a postcard, two by two. Its sign sits at the start like a picture,
 * a dashed stamp box waits in the corner. Picked, the seal lands in the box and today's postmark
 * is struck across it, a little askew, as at a post office.
 */
.choices.postcards {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.postcard {
  position: relative;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  gap: 14px;
  min-height: 64px;
  padding: 10px 56px 10px 12px;
  overflow: hidden;
  background:
    linear-gradient(
      90deg,
      transparent calc(100% - 64px),
      color-mix(in srgb, var(--ink) 9%, transparent) calc(100% - 64px),
      transparent calc(100% - 63px)
    ),
    color-mix(in srgb, var(--sheet) 62%, transparent);
}
.postcard[aria-checked='true'] {
  background:
    linear-gradient(
      90deg,
      transparent calc(100% - 64px),
      color-mix(in srgb, var(--ink) 9%, transparent) calc(100% - 64px),
      transparent calc(100% - 63px)
    ),
    var(--sheet);
}
.postcard .card-words {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  /* Clear of the postmark struck beside the stamp, picked or not, so nothing moves on a pick. */
  padding-right: 44px;
  text-align: left;
}
.postcard .hint {
  font: var(--type-ui-meta);
}
.card-sign {
  display: grid;
  flex: none;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink-muted);
  transition: color var(--dur-press) var(--ease);
}
.postcard:hover .card-sign,
.postcard[aria-checked='true'] .card-sign {
  color: var(--ink);
}
.stamp-box {
  position: absolute;
  top: 10px;
  right: 14px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 38px;
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 18%, transparent);
  outline: 1px dashed color-mix(in srgb, var(--ink) 16%, transparent);
  outline-offset: 2px;
}
.stamp {
  width: 24px;
  height: 24px;
  color: var(--vermilion);
  animation: first-run-stamp 420ms var(--ease-out) backwards;
}
.postmark {
  position: absolute;
  top: 9px;
  right: 2px;
  width: 100px;
  height: 40px;
  color: color-mix(in srgb, var(--ink) 55%, transparent);
  rotate: -9deg;
  pointer-events: none;
  animation: first-run-postmark 520ms var(--ease-out) 160ms backwards;
}
.postmark circle,
.postmark path {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
}
.postmark text {
  fill: currentColor;
  stroke: none;
  font-family: var(--font-ui);
  font-weight: 700;
  letter-spacing: 0.02em;
}
.postmark .pm-day {
  font-size: 6.6px;
}
.postmark .pm-year {
  font-size: 5.6px;
  font-weight: 600;
}
@keyframes first-run-stamp {
  from {
    opacity: 0;
    scale: 1.9;
    rotate: -14deg;
    filter: blur(2px);
  }
  60% {
    opacity: 1;
    scale: 0.92;
    filter: none;
  }
}
@keyframes first-run-postmark {
  from {
    opacity: 0;
    scale: 1.25;
  }
}
/* One tap more, under the postcards: where exactly. */
.follow {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
.follow-q {
  margin: 0;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.chip {
  height: 32px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--sheet) 70%, transparent);
  box-shadow: inset 0 0 0 1px var(--edge);
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
  animation: first-run-soak var(--dur-soak) var(--ease-out) backwards;
  animation-delay: calc(var(--k) * 40ms);
  transition:
    background-color var(--dur-press) var(--ease),
    box-shadow var(--dur-press) var(--ease);
}
.chip:hover {
  background: var(--sheet);
}
.chip[aria-checked='true'] {
  background: var(--ink);
  color: var(--sheet);
  box-shadow: none;
}
.chip:focus-visible {
  outline: 2px solid var(--focus, var(--ink));
  outline-offset: 2px;
}
.follow-enter-active {
  transition:
    opacity var(--dur-soak) var(--ease-out),
    translate var(--dur-soak) var(--ease-out);
}
.follow-enter-from {
  opacity: 0;
  translate: 0 6px;
}
@media (prefers-reduced-motion: reduce) {
  .stamp,
  .postmark,
  .chip {
    animation: none;
  }
  .follow-enter-active {
    transition: opacity var(--dur-soak) linear;
  }
  .follow-enter-from {
    translate: none;
  }
}
/* Answers with a drawing stand side by side, the drawing over its words. */
.choices.across {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
}
.pictured {
  align-items: center;
  justify-content: flex-start;
  gap: var(--space-3);
  padding: var(--space-5) var(--space-4) var(--space-4);
  text-align: center;
}
/* The AI question, from 0 to max: under the three answers, a track with a stop under each that
   fills in vermilion up to the one picked (or hovered, faintly), like a dimmer. */
.ai-scale {
  display: grid;
  gap: var(--space-3);
}
.reach-track {
  position: relative;
  height: 14px;
  --fill: 0%;
}
.reach-track i {
  position: absolute;
  top: 6px;
  left: calc(100% / 6);
  right: calc(100% / 6);
  height: 2px;
  border-radius: 2px;
  background: var(--rule);
}
.reach-track i::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: var(--fill);
  border-radius: 2px;
  background: color-mix(in srgb, var(--vermilion) 40%, transparent);
  transition:
    width 520ms var(--ease-out),
    background-color 200ms var(--ease);
}
.reach-track.picked i::after {
  background: var(--vermilion);
}
.reach-track b {
  position: absolute;
  top: 2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  translate: -50% 0;
  background: var(--sheet);
  border: 1.5px solid var(--rule);
  transition:
    background-color 200ms var(--ease),
    border-color 200ms var(--ease);
}
.reach-track b:nth-of-type(1) {
  left: calc(100% / 6);
}
.reach-track b:nth-of-type(2) {
  left: 50%;
}
.reach-track b:nth-of-type(3) {
  left: calc(500% / 6);
}
.reach-track b.lit {
  border-color: var(--vermilion);
}
.reach-track.picked b.lit {
  background: var(--vermilion);
}
@media (prefers-reduced-motion: reduce) {
  .reach-track i::after,
  .reach-track b {
    transition: none;
  }
}
/* Customize or the defaults: two choices side by side, each pages on a desk over its words. */
.choices.across.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.dealt {
  justify-content: flex-start;
  gap: 0;
  padding: var(--space-2) var(--space-2) var(--space-3);
  border-radius: var(--radius-lg);
}
.dealt-meta {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-2) 0;
}
.dealt-words {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dealt-name {
  font: var(--type-card-title);
}
.dealt-check {
  flex: none;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  border-radius: var(--radius-pill);
  box-shadow: inset 0 0 0 1.5px var(--line-strong);
  color: var(--on-ink);
  transition:
    background-color var(--dur-press) var(--ease),
    box-shadow var(--dur-press) var(--ease);
}
.dealt-check svg {
  opacity: 0;
  scale: 0.5;
  transition:
    opacity var(--dur-press) var(--ease),
    scale var(--dur-slide) var(--ease-out);
}
.dealt[aria-checked='true'] .dealt-check {
  background: var(--ink);
  box-shadow: none;
}
.dealt[aria-checked='true'] .dealt-check svg {
  opacity: 1;
  scale: 1;
}
/* What the writer writes: a pile of books (styles/book-pile.css), centred under the question,
   with room on its right for the books pulled out. */
.writes-pile {
  width: min(600px, 100%);
  margin: var(--space-2) auto 0;
}
/* The answer, read back: picked kinds underlined, a faint blank until one is picked. */
.writes-say {
  margin: var(--space-2) auto 0;
  max-width: 540px;
  min-height: 34px;
  font: 400 22px/1.4 var(--font-serif);
  color: var(--ink);
  text-align: center;
  text-wrap: balance;
}
.writes-say em {
  font-style: normal;
  background-image: linear-gradient(currentColor, currentColor);
  background-size: 100% 1px;
  background-position: 0 92%;
  background-repeat: no-repeat;
}
.writes-say .blank {
  font-style: italic;
  color: var(--ink-faint);
}
.font-name {
  font-size: 18px;
  line-height: 24px;
  color: var(--ink);
}
.hint {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}

.page-pick {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: var(--space-6);
  width: 100%;
  text-align: left;
}
.page-options {
  display: flex;
  flex-direction: column;
}
.group {
  margin: 0 0 6px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.choices + .group {
  margin-top: var(--space-4);
}
.sizes {
  display: grid;
  flex: none;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}
.choice.size {
  align-items: center;
  justify-content: flex-start;
  gap: 0;
  min-width: 0;
  padding: 10px 6px 10px;
  text-align: center;
}
/* The letters share one baseline, a ruled line of the page, so the three steps read at a glance. */
.size-glyph {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  width: 100%;
  height: 40px;
  margin-bottom: 6px;
  background: linear-gradient(var(--edge), var(--edge)) center bottom / 44px 1px no-repeat;
  transition: background-size var(--dur-press) var(--ease);
}
.size-a {
  display: block;
  line-height: 1;
  margin-bottom: 3px;
  color: var(--ink-muted);
  transition: color var(--dur-press) var(--ease);
}
.choice.size:hover .size-a,
.choice.size[aria-checked='true'] .size-a {
  color: var(--ink);
}
.choice.size[aria-checked='true'] .size-glyph {
  background-image: linear-gradient(var(--ink), var(--ink));
  background-size: 56px 1px;
}
.size-name {
  max-width: 100%;
  overflow: hidden;
  font: var(--type-ui-body-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.size-count {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
/* A fixed height, so the scene keeps its size as the text grows; the page fades out at the foot,
   and the room around it is for its shadow. */
.preview {
  height: 400px;
  margin: -24px -24px 0;
  padding: 24px 24px 0;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(to bottom, black 78%, transparent);
  mask-image: linear-gradient(to bottom, black 78%, transparent);
}
.page-sheet {
  min-height: 100%;
  box-sizing: border-box;
  padding: 40px 48px;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
}
.page-sheet .chapter {
  margin: 0 0 4px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.page-sheet .title {
  margin: 0 0 18px;
  font-size: 26px;
  font-weight: 500;
  line-height: 1.25;
}
.page-sheet .text {
  margin: 0 0 0.75em;
  line-height: 1.6;
}
.ink-leave-active {
  transition:
    opacity var(--dur-exit) var(--ease-in),
    filter var(--dur-exit) var(--ease-in);
}
.ink-enter-active {
  transition:
    opacity var(--dur-slow) var(--ease-out),
    filter var(--dur-slow) var(--ease-out);
}
.ink-enter-from,
.ink-leave-to {
  opacity: 0;
  filter: blur(calc(var(--soak-blur) / 2));
}

.actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  width: 100%;
  margin-top: var(--space-6);
}
/* Back stays at the left edge; whatever goes on is together at the right. */
.actions .aside {
  margin-right: auto;
}
.or {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}

.progress {
  flex: none;
  width: 120px;
  height: 2px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 14%, transparent);
  overflow: hidden;
  animation: first-run-soak var(--dur-soak) var(--ease-out) backwards;
  animation-delay: calc(var(--lead) / 2);
}
.progress span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--ink);
  transform-origin: left;
  transition: scale var(--dur-slow) var(--ease);
}

@media (max-width: 720px) {
  /* No Enter key to speak of on a phone, as on the new book's page. */
  .or {
    display: none;
  }
  .heading,
  [data-step] .heading {
    font: var(--type-page-title);
  }
  .sentence {
    font: var(--type-book-title);
  }
  .page-pick {
    grid-template-columns: minmax(0, 1fr);
  }
  .choices.postcards {
    grid-template-columns: minmax(0, 1fr);
  }
  /* On a phone the drawings are small, at the start of their rows. */
  .choices.across {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .choices.across.two {
    grid-template-columns: minmax(0, 1fr);
  }
  /* Stacked, the answers read top to bottom from 0 to max: the track has no line to follow. */
  .reach-track {
    display: none;
  }
  .pictured {
    flex-direction: row;
    padding: var(--space-2) var(--space-4);
    text-align: left;
  }
  .pictured .picture {
    flex: none;
    width: 72px;
  }
  .preview {
    height: 260px;
  }
  .page-sheet {
    padding: 24px;
  }
}
/* How they keep count: a run of days, or a week's rings, drawn in ink. */
.rhythm-picture {
  width: 128px;
  height: 48px;
  color: var(--ink);
}
.rhythm-picture .faint {
  fill: var(--line-control);
}
/* Each mark is put down in turn as the card soaks in: a run of days left to right, a week's
   rings one by one, the free strokes here and there. */
.rhythm-picture {
  --mark-at: calc(var(--lead) + var(--i, 0) * var(--stagger) + 300ms);
}
.rhythm-picture .mark {
  transform-box: fill-box;
  transform-origin: center;
  animation: mark-in 420ms var(--ease-out) backwards;
  animation-delay: calc(var(--mark-at) + var(--k) * 110ms);
}
.rhythm-picture.free .mark {
  animation-delay: calc(var(--mark-at) + var(--k) * 230ms);
}
@keyframes mark-in {
  from {
    scale: 0;
    opacity: 0;
  }
}
/* Alive (hovered or picked): the days run as a wave, the week's open ring fills and empties as a
   session would, and the free strokes drift each at their own pace. */
.rhythm-picture.daily.live .mark {
  animation: mark-wave 1.6s var(--ease) infinite;
  animation-delay: calc(var(--k) * 120ms);
}
@keyframes mark-wave {
  0%,
  60%,
  100% {
    translate: 0 0;
  }
  30% {
    translate: 0 -4px;
  }
}
.rhythm-picture.weekly.live .now {
  animation: mark-fill 2.4s var(--ease) infinite;
}
@keyframes mark-fill {
  0%,
  100% {
    fill: transparent;
  }
  50%,
  70% {
    fill: currentColor;
  }
}
.rhythm-picture.weekly.live .mark:not(.now) {
  animation: mark-beat 2.4s var(--ease) infinite;
  animation-delay: calc(var(--k) * 160ms);
}
@keyframes mark-beat {
  0%,
  40%,
  100% {
    scale: 1;
  }
  20% {
    scale: 1.12;
  }
}
.rhythm-picture.free.live .mark {
  animation: mark-drift calc(2.2s + var(--k) * 0.45s) var(--ease) infinite alternate;
  animation-delay: calc(var(--k) * -0.7s);
}
@keyframes mark-drift {
  from {
    translate: -2px 2px;
    rotate: -6deg;
  }
  to {
    translate: 3px -3px;
    rotate: 8deg;
  }
}
@media (prefers-reduced-motion: reduce) {
  .rhythm-picture .mark,
  .rhythm-picture.live .mark {
    animation: none;
  }
}
.faint-stroke {
  stroke: var(--line-control);
}
.per-week {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 28px;
}
.counts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}
.count {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  border: 1px solid var(--line-strong);
  background: var(--sheet);
  color: var(--ink);
  font: 500 20px/1 var(--font-sans);
  cursor: pointer;
}
.count[aria-checked='true'] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--sheet);
}
.rings-words {
  display: flex;
  flex-direction: column;
  font: var(--type-ui-body);
}
.rings-words .hint {
  color: var(--ink-muted);
}
</style>
