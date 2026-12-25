import { onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { usePlatform } from '../platform'
import { useAiStore } from '../stores/ai'
import { useAttentionStore } from '../stores/attention'
import { matches } from '../composables/useShortcuts'
import { useNoticesStore, type NoticeTip, type TipPiece, type TipScene } from '../stores/notices'
import { dayOf, useOnboardingStore } from '../stores/onboarding'
import { useShortcutsStore } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import type { TipLightSpec } from './tipLight'

/**
 * Tips (docs/onboarding): a card in the notice stack when Shiro opens, when a book opens, and the
 * first time something becomes useful (a selection, the drawer, focus), each kind at most once a
 * day (the writer's own day, on any of their devices: the account keeps when tips last came), and
 * one tip at most each time Shiro opens, the same for every writer. The card is painted with a scene for the place the tip is about,
 * and says a title and a few lines. One tip a time, with no Next tip, so tips are read rather
 * than clicked through. It never times out: its button, using the keys it names, or its fold put
 * it away, and writing in the text a while folds it into its ribbon. Each
 * tip shows once, ever: when every tip of a kind has shown, that kind has no more to say. The
 * writer can turn them all off from the card's footer or in Settings › Notifications. Never during the first run or a lens tour, and
 * never beside another card (stores/attention): a tip waits while anything else is up, and none
 * comes in an opening that already showed a moment (the free AI is ready, the credits are back).
 */
/** The place a tip is about, said over its title. */
export type TipPlace = 'home' | 'book' | 'write' | 'board' | 'notebook' | 'publish' | 'ask'

export interface Tip {
  id: string
  scene: TipScene
  place: TipPlace
  /** A shortcut whose keys the lines name, as `{keys}`; using it puts the tip away. */
  keys?: string
  /** Only when AI is on. */
  ai?: boolean
  /** A button that does what the tip says. */
  action?: 'settings-start' | 'settings-history' | 'snapshot'
  /** The part of the app the lines name, lit while the pointer rests on the card. */
  light?: TipLightSpec
  /** Where that part lives, for Show me when it is not on screen. */
  go?: TipGo
}

/** Where Show me goes: Home, a lens of the open book, or the book's trash in Publish. */
export type TipGo = 'home' | 'board' | 'write' | 'publish' | 'trash'

/** The parts tips name, as the lens tours find them (onboarding/tours.ts). */
const PARTS = {
  shelf: {
    targets: ['.item[data-sample]', '.grid .item:has(.cover-btn:not(.new))'],
    group: true,
  },
  card: { targets: ['section.column .card'] },
  drawer: { targets: ['[data-testid="scene-page"]', '[data-testid="scene-page-toggle"]'] },
} satisfies Record<string, TipLightSpec>

/** Other keys a tip's lines may name, by placeholder. */
const NAMED_KEYS: Record<string, string> = { replaceKeys: 'find-replace' }

export const LAUNCH_TIPS: Tip[] = [
  {
    id: 'palette',
    scene: 'day',
    place: 'home',
    keys: 'palette',
    light: { targets: ['[data-testid="project-search"]'] },
  },
  { id: 'files', scene: 'day', place: 'home', light: PARTS.shelf, go: 'home' },
  {
    id: 'start',
    scene: 'day',
    place: 'home',
    action: 'settings-start',
    light: { targets: ['button.account'] },
  },
  {
    id: 'today',
    scene: 'day',
    place: 'home',
    light: { targets: ['aside.card.stats'] },
    go: 'home',
  },
  {
    id: 'templates',
    scene: 'day',
    place: 'home',
    light: { targets: ['[data-testid="new-project-card"]', '[data-testid="new"]'] },
    go: 'home',
  },
]
export const BOOK_TIPS: Tip[] = [
  {
    id: 'lenses',
    scene: 'night',
    place: 'book',
    light: { targets: ['nav.pill button.lens, [data-testid="rail-notebook"]'], group: true },
  },
  { id: 'cards', scene: 'moss', place: 'board', light: PARTS.card, go: 'board' },
  // A snapshot is of a scene, so the button asks for one in Write, wherever the drawer is.
  { id: 'snapshot', scene: 'night', place: 'write', keys: 'snapshot', action: 'snapshot' },
  { id: 'find', scene: 'night', place: 'write', keys: 'find' },
  {
    id: 'focus',
    scene: 'night',
    place: 'write',
    keys: 'focus',
    light: { targets: ['[data-tour="focus"]'] },
    go: 'write',
  },
  {
    id: 'mentions',
    scene: 'plum',
    place: 'notebook',
    light: { targets: ['.ProseMirror .mention'] },
    go: 'write',
  },
  {
    id: 'sprint',
    scene: 'night',
    place: 'write',
    light: { targets: ['button.sprint-trigger'] },
    go: 'write',
  },
  {
    id: 'inbox',
    scene: 'night',
    place: 'book',
    light: { targets: ['[data-testid="inbox-button"]'] },
  },
  {
    id: 'trash',
    scene: 'ochre',
    place: 'publish',
    light: { targets: ['nav.sections [data-section="trash"]'] },
    go: 'trash',
  },
  {
    id: 'askSelection',
    scene: 'indigo',
    place: 'ask',
    ai: true,
    light: { targets: ['[data-testid="shiro-panel"]', '[data-testid="shiro-toggle"]'] },
  },
  { id: 'aiHistory', scene: 'indigo', place: 'ask', ai: true, action: 'settings-history' },
]
/** Tips in context, by the moment that brings them. */
export const CONTEXT_TIPS = ['selection', 'drawer', 'focusMode', 'board'] as const
export type ContextTip = (typeof CONTEXT_TIPS)[number]
const CONTEXT: Record<ContextTip, Tip> = {
  selection: { id: 'selection', scene: 'night', place: 'write' },
  drawer: { id: 'drawer', scene: 'night', place: 'write', light: PARTS.drawer },
  focusMode: {
    id: 'focusMode',
    scene: 'night',
    place: 'write',
    light: {
      targets: [
        '[data-testid="focus-tab-sound"]',
        '[data-testid="focus-enso-sound"]',
        '[data-testid="focus-enso"]',
      ],
    },
  },
  board: { id: 'board', scene: 'moss', place: 'board', light: PARTS.card },
}

/** Text written in the text this long with a tip open folds it into its ribbon. */
const FOLD_AFTER = 40

/**
 * A tip's lines as paragraphs of words and keys: `text` holds `⟦name⟧` where a
 * placeholder named keys, and `keys` gives each one's keys as shown.
 */
export function tipPieces(text: string, keys: Record<string, string>): TipPiece[][] {
  return text.split('\n').map((para) =>
    para
      .split(/⟦(\w+)⟧/)
      .map((part, i): TipPiece | null =>
        i % 2 ? (keys[part] ? { keys: keys[part]! } : null) : part ? { text: part } : null,
      )
      .filter((x): x is TipPiece => !!x),
  )
}

const today = () => dayOf()
/** Launch tips this session: one per launch at most. */
let launched = false
const bookTipped = new Set<string>()

/**
 * The next tip of a pool the writer has not seen, in the pool's order; none once all have shown:
 * tips do not start over (2026-12-03).
 */
export function nextTip(pool: Tip[], seen: readonly string[], aiOff: boolean): Tip | null {
  return pool.find((p) => (!p.ai || !aiOff) && !seen.includes(p.id)) ?? null
}

/** Runs the tips for the whole app (App.vue). `blocked` while the first run is open. */
export function useTips(blocked: () => boolean) {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const ui = useUiStore()
  const ai = useAiStore()
  const notices = useNoticesStore()
  const onboarding = useOnboardingStore()
  const attention = useAttentionStore()
  const shortcuts = useShortcutsStore()
  const platform = usePlatform()

  const quiet = () =>
    blocked() ||
    // One unasked card per opening, a tip or a moment, and never beside another card.
    attention.spoke ||
    attention.quiet('tip') ||
    !onboarding.guided ||
    onboarding.tipsOff ||
    !!document.querySelector('[data-testid="lens-tour"]')

  const pick = (pool: Tip[]) => nextTip(pool, onboarding.tipsSeen, ai.toolsOff)

  /** Show me: goes where a tip's part lives (the book open when the tip came). */
  function goTo(go: TipGo) {
    const projectId = route.params.projectId
    return () =>
      void (go === 'home'
        ? router.push({ name: 'home' })
        : router.push({
            name: 'lens',
            params: { projectId, lens: go === 'trash' ? 'publish' : go },
            ...(go === 'trash' ? { query: { section: 'trash' } } : {}),
          }))
  }
  /** Already where Show me would go: there is nowhere to go. */
  function at(go: TipGo) {
    return () =>
      go === 'home'
        ? route.name === 'home'
        : route.params.lens === (go === 'trash' ? 'publish' : go) &&
          (go !== 'trash' || route.query.section === 'trash')
  }

  /** What a tip's button does. A snapshot is of a scene: Write asks its name once one is there,
   * the same naming dialog as ⌘K's (the book the tip came in, if the writer went Home since). */
  function act(action: NonNullable<Tip['action']>) {
    const projectId = route.params.projectId
    if (action === 'snapshot')
      return () => {
        const id = route.params.projectId ?? projectId
        if (!id) return
        ui.versionAsk = true
        if (route.params.projectId !== id || route.params.lens !== 'write')
          void router.push({ name: 'lens', params: { projectId: id, lens: 'write' } })
      }
    return () =>
      void router.push({
        name: route.params.projectId ? 'lens-settings' : 'settings',
        params: { ...route.params, section: action === 'settings-start' ? 'start' : 'history' },
      })
  }

  /** The tip card on show, and how much has been written since it came. */
  let current: { id: number; tip: Tip } | null = null
  let typed = 0

  function show(tip: Tip) {
    const { id } = tip
    onboarding.setTipsSeen([...onboarding.tipsSeen.filter((x) => x !== id), id])
    const k = (cmd: string) => shortcuts.show(cmd, platform.mac)
    const named: Record<string, string> = {
      ...(tip.keys ? { keys: k(tip.keys) } : {}),
      ...Object.fromEntries(Object.entries(NAMED_KEYS).map(([name, cmd]) => [name, k(cmd)])),
    }
    const marks = Object.fromEntries(Object.keys(named).map((n) => [n, `⟦${n}⟧`]))
    const card: NoticeTip = {
      scene: tip.scene,
      place: t(`tips.places.${tip.place}`),
      body: tipPieces(t(`tips.list.${id}.body`, marks), named),
      off: { label: t('tips.off'), run: () => onboarding.setTipsOff(true) },
      ...(tip.light ? { light: tip.light } : {}),
      ...(tip.go && (tip.go === 'home' || route.params.projectId)
        ? { go: { label: t('tips.showMe'), run: goTo(tip.go), here: at(tip.go) } }
        : {}),
    }
    typed = 0
    const noticeId = notices.say({
      key: 'tip',
      look: 'tip',
      level: 'tip',
      sticky: true,
      text: t(`tips.list.${id}.title`),
      tip: card,
      ...(tip.action
        ? { action: { label: t(`tips.actions.${tip.action}`), run: act(tip.action) } }
        : {}),
    })
    current = { id: noticeId, tip }
  }

  /** The tip's card is still in the stack. */
  const onShow = () => !!current && notices.list.some((n) => n.id === current!.id)

  // Using the keys a tip names puts the tip away: that is the tip learned.
  function onKey(e: KeyboardEvent) {
    const keys = current?.tip.keys
    if (!keys || !shortcuts.all(keys).some((k) => matches(e, k, platform.mac))) return
    if (onShow()) notices.dismiss(current!.id)
    else if (notices.folded?.key === 'tip') notices.dropFolded()
    current = null
  }
  // Writing in the text a while with a tip open folds it into its ribbon, out of the way.
  function onInput(e: Event) {
    if (!onShow() || !(e.target as Element | null)?.closest?.('.ProseMirror')) return
    if (++typed >= FOLD_AFTER) notices.fold(current!.id)
  }
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('input', onInput, true)

  // A tip on show when something blocks tips (With AI's sheet coming up) goes, not to sit over it.
  watch(blocked, (b) => {
    if (b && onShow()) notices.dismiss(current!.id)
  })

  // When Shiro opens: once a day at most.
  let launchTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    () => [onboarding.guided, route.name, blocked()] as const,
    () => {
      if (launched || !onboarding.guided || blocked()) return
      launched = true
      // The first launch has the Home tour; tips start with the next one.
      if (!onboarding.toured.includes('home')) return
      launchTimer = setTimeout(() => {
        // Asked here, not on opening, so a tip that came on another device today (the account
        // arriving meanwhile) counts.
        const last = onboarding.tipAt.launch
        if (quiet() || (last && dayOf(last) === today())) return
        const tip = pick(LAUNCH_TIPS)
        if (!tip) return
        onboarding.stampTip('launch')
        show(tip)
      }, 1500)
    },
    { immediate: true },
  )

  // When a book opens: once a day at most. Not while the lens's own tour is still to come.
  let bookTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    () => String(route.params.projectId ?? ''),
    (id) => {
      clearTimeout(bookTimer)
      if (!id || bookTipped.has(id)) return
      bookTimer = setTimeout(() => {
        const lens = String(route.params.lens ?? '')
        if (quiet() || !onboarding.toured.includes(lens)) return
        if (onboarding.tipAt.book === today()) return
        const tip = pick(BOOK_TIPS)
        if (!tip) return
        bookTipped.add(id)
        onboarding.stampTip('book')
        show(tip)
      }, 2500)
    },
    { immediate: true },
  )

  /** A moment that may bring its tip: once ever, and at most one such tip a day. */
  function moment(id: ContextTip) {
    if (quiet() || onboarding.tipsSeen.includes(id)) return
    if (onboarding.tipAt.context === today()) return
    onboarding.stampTip('context')
    show(CONTEXT[id])
  }

  watch(
    () => ui.scenePage,
    (open) => open && route.params.lens === 'write' && moment('drawer'),
  )
  watch(
    () => ui.focus,
    (on) => on && setTimeout(() => moment('focusMode'), 1200),
  )
  watch(
    () => route.params.lens,
    (lens) => {
      if (lens === 'board' && onboarding.toured.includes('board'))
        setTimeout(() => moment('board'), 3000)
    },
  )
  // The first real selection in the text.
  let selTimer: ReturnType<typeof setTimeout> | undefined
  function onSelection() {
    clearTimeout(selTimer)
    selTimer = setTimeout(() => {
      const s = document.getSelection()
      if (!s || s.isCollapsed || s.toString().trim().length < 12) return
      const at = s.anchorNode?.parentElement
      if (at?.closest('.ProseMirror')) moment('selection')
    }, 700)
  }
  document.addEventListener('selectionchange', onSelection)
  onBeforeUnmount(() => {
    document.removeEventListener('selectionchange', onSelection)
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('input', onInput, true)
    clearTimeout(launchTimer)
    clearTimeout(bookTimer)
    clearTimeout(selTimer)
  })

  return { moment }
}
