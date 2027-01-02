<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { isCarnet, lensesFor, thirdLens, type Lens, type ProjectSummary } from '@shiro/core'
import { onKeyStroke, useElementSize, useMediaQuery } from '@vueuse/core'
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  Focus,
  House,
  MessageSquare,
  PanelRight,
  Puzzle,
  SlidersHorizontal,
  Timer,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { tabKey, useDeskTabs } from '../../composables/useDeskTabs'
import { LEAVE_KEYS, useShortcuts } from '../../composables/useShortcuts'
import { usePlatform } from '../../platform'
import { useAgentNewsStore } from '../../stores/agentNews'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useOpenExtras } from '../../extras/open'
import { useCommentsStore } from '../../stores/comments'
import { useShiroStore } from '../../stores/shiro'
import { useSprintStore } from '../../stores/sprint'
import { useUiStore } from '../../stores/ui'
import IconButton from '../base/IconButton.vue'
import ShiroMark from '../base/ShiroMark.vue'
import AccountMenu from './AccountMenu.vue'
import BookBar from './BookBar.vue'
import GoalFlight from './GoalFlight.vue'
import PresenceStack from './PresenceStack.vue'
import StarredButton from './StarredButton.vue'
import SyncDot from './SyncDot.vue'
import { useOfflineStore } from '../../stores/offline'
import SearchButton from './SearchButton.vue'
import ExtrasButton from './ExtrasButton.vue'
import InboxButton from '../inbox/InboxButton.vue'
import SprintControl from './SprintControl.vue'
import NoticeStack from './NoticeStack.vue'
import DropConfirm from '../../drop/DropConfirm.vue'
import SprintSummary from './SprintSummary.vue'
import LensPill from './LensPill.vue'
import NotebookFolderMenu from './NotebookFolderMenu.vue'
import PluginPanel from '../plugins/PluginPanel.vue'
import { usePluginsStore } from '../../stores/plugins'
import SeriesRail from './SeriesRail.vue'
import { useSettingUpStore } from '../../stores/settingUp'
import { useWorkspaceStore } from '../../stores/workspace'
import { useTemplateEditStore } from '../../stores/templateEdit'
import { useBoardStore } from '../../stores/board'
import SheetHeader from './SheetHeader.vue'
import { HEADER_ROOM, PAGE_FACES } from './headerRoom'
import PhoneBook from './PhoneBook.vue'
import PhoneTabs from './PhoneTabs.vue'
import { loadLens, preloadLenses } from '../../views/lenses/load'
import { usePhoneNav } from '../../composables/phoneNav'
import ShiroPanel, { type Suggestion } from './ShiroPanel.vue'
import ShiroAsk from './ShiroAsk.vue'
import SceneDrawer from '../write/SceneDrawer.vue'
import DrawerNews from '../write/DrawerNews.vue'
import ScenePage from '../write/ScenePage.vue'
import EntryPanel from '../world/EntryPanel.vue'
import { useWorld } from '../../composables/useWorld'
import ActionResults from '../actions/ActionResults.vue'
import { useShortcutsStore } from '../../stores/shortcuts'
import StartPassDialog from '../revise/StartPassDialog.vue'
import ReportDialog from '../report/ReportDialog.vue'
import ReportSheet from '../report/ReportSheet.vue'
import AdaptDialog from '../write/AdaptDialog.vue'
import MakeSkillDialog from '../skills/MakeSkillDialog.vue'
import FocusAmbience from '../focus/FocusAmbience.vue'
import FocusCorner from '../focus/FocusCorner.vue'
import FocusEnso from '../focus/FocusEnso.vue'
import FocusExitLine from '../focus/FocusExitLine.vue'
import { useFocusSession } from '../../focus/session'
import { useFocusStore } from '../../stores/focus'
import { useNotebookName } from '../../composables/useNotebookName'
import { inChat } from '../../composables/textPlace'
import { canOf, useProjectRole } from '../../composables/useProjectRole'

// The desktop shell (section 6 of the handoff): rail, the sheet with the book's name opening its
// breadcrumb, the open tabs (scenes, notes, World's entries) as folder tabs on the desk above it in
// every lens of a project. Inside the sheet, a drawer of what the sheet shows runs its full height, so
// its head shares the header's row: Write's own, the scene of the card picked on the Board, the entry
// open in World or Research, or the whole project's in the other lenses. One button in the sheet's corner opens and closes it; on the Board it
// only closes it, since a card opens it. The Shiro panel on the right follows the writer and
// nothing replaces it.
// Below 1180px (a tablet; an 11-inch iPad on its side is 1194) the panel overlays the sheet, over a
// light shade that closes it on a tablet; below 700px the phone layout takes over.
const props = defineProps<{
  project: ProjectSummary | null
  active: Lens
  crumbs: string[]
  /** Write and the World or Research lenses can be read in Focus. */
  focusable?: boolean
  /** Nothing on the sheet for the drawer to be about: Write with no text open. */
  noPage?: boolean
  /** Write: no project name in the sheet's header, which holds only the text's controls. */
  noLead?: boolean
  /** The header floats over the top of the lens instead of taking a row of its own, so the lens's
   * first line (Write's outline) can sit level with the drawer's title. */
  floatHeader?: boolean
  suggestions?: Suggestion[]
  /**
   * A step that has the window to itself, beside the chat (With AI's outline): no rail, no tabs,
   * no header, no drawer. The page brings its own head and foot.
   */
  bare?: boolean
}>()

const { t, locale } = useI18n()
const notebookName = useNotebookName()
/** A lens's name; the Notebook's is the book's own word for it. */
const lensLabel = (l: string) =>
  l === 'world' || l === 'research' ? notebookName.value : t(`lens.${l}`)
const ui = useUiStore()
const router = useRouter()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const narrow = useMediaQuery('(max-width: 1179px)')
const phone = useMediaQuery('(max-width: 699px)')
const touch = useMediaQuery('(hover: none) and (pointer: coarse)')
const offlineStore = useOfflineStore()

const workspace = useWorkspaceStore()
const account = useAccountStore()
const templateEdit = useTemplateEditStore()
// A template being edited is no book to publish, share or switch from (docs/templates/README.md,
// “Edit template”): Publish leaves the lenses, and the book's name opens no menu.
const settingUp = useSettingUpStore()
// While With AI's Reading has not said whether the book is fiction, World or Research waits.
const notebookWaits = computed(
  () => settingUp.notebookWaits && props.project?.id === workspace.currentId,
)
// A Carnet has one lens and no tabs to choose it with (docs/specs/2026-12-06-carnet.md).
const carnet = computed(() => isCarnet(props.project?.type))
const lenses = computed<Lens[]>(() =>
  props.project
    ? lensesFor(props.project.type).filter(
        (l) =>
          (l !== 'publish' || !templateEdit.active) &&
          (!notebookWaits.value || (l !== 'world' && l !== 'research')),
      )
    : [],
)
/** In a series, World moves to the books' column and the pill holds Board, Write and Publish. */
const inSeries = computed(() => !!props.project && !!workspace.series)
const pillLenses = computed(() =>
  inSeries.value ? lenses.value.filter((l) => l !== 'world' && l !== 'research') : lenses.value,
)
const numbers = computed(() => Object.fromEntries(lenses.value.map((l, i) => [l, i + 1])))
const worldOpen = computed(() => props.active === 'world' || props.active === 'research')
/**
 * World with nothing in its floating header (no "Facts as of" row, not Research): its pages start
 * at the top, so the drawer's button and the drawer's title row line up with the page's first row.
 */
const worldBare = computed(
  () =>
    props.active === 'world' &&
    !!props.floatHeader &&
    !phone.value &&
    (workspace.series?.members.filter((m) => m.kind === 'book').length ?? 0) <= 1,
)
function step(delta: number) {
  const books = workspace.series?.members.filter((m) => m.kind === 'book') ?? []
  const i = books.findIndex((b) => b.id === workspace.currentId)
  const next = books[i + delta]
  if (i >= 0 && next?.id)
    router.push({
      name: 'lens',
      params: { projectId: next.id, lens: props.active },
    })
}
const plugins = usePluginsStore()
// Plugins' full views, under the lenses (plugins spec section 7.3).
const views = computed(() =>
  plugins.panels
    .filter((x) => x.panel.location === 'view')
    .map((x) => ({
      key: x.key,
      title: locale.value === 'fr' && x.panel.titleFr ? x.panel.titleFr : x.panel.title,
    })),
)
const hasPanel = computed(() => !!props.project && props.active !== 'publish')
const ai = useAiStore()
const openExtras = useOpenExtras()
/**
 * Shiro's chat is for those who may change the book: with view or comment access only, there is
 * no panel and no seal (docs/new-chat, section 2).
 */
const role = useProjectRole()
const hasChat = computed(() => {
  // With AI off, in the app or in this project, there is no chat at all: no panel, no seal.
  if (ai.disabled) return false
  // While With AI sets the book up, comments are the one way to talk to Shiro (pick 1A).
  if (settingUp.chatless) return false
  const c = canOf(role.top.value)
  return hasPanel.value && (c === 'edit' || c === 'suggest')
})
const panelOpen = computed(() => hasChat.value && ui.shiroOpen && !ui.focus)
const onBoard = computed(() => props.active === 'board')
/** On the Board, the panel shows the scene of the card picked, or with none, the whole project. */
const boardStore = useBoardStore()
/**
 * Outside Write and World, the panel of what the sheet shows covers the whole project: on the
 * Board, while no card is picked, and only once the writer opened it there (the Board's own choice).
 * World never shows the book's drawer: its drawer is only ever an entry's.
 */
const projectPage = computed(
  () =>
    hasPanel.value &&
    props.active !== 'write' &&
    !worldOpen.value &&
    !ui.focus &&
    !props.bare &&
    (onBoard.value ? ui.boardPage && !boardStore.selected : ui.scenePage),
)
const boardScene = computed(() => {
  void workspace.version
  const id = boardStore.selected
  if (!hasPanel.value || !onBoard.value || ui.focus || props.bare || !id) return null
  return workspace.vault?.node(id)?.kind === 'scene' ? id : null
})
// On the Board, a card picked shows its scene's drawer, where the details an agent changed are
// washed with what they held before: seen once the writer moves on, as under a scene's title in
// Write. Words it changed or a take it made are not seen from here: they stay news.
const SEEN_AFTER_MS = 1500
let pickedAt = 0
watch(boardScene, (_now, before) => {
  const news = before ? agentNews.of(before) : null
  if (news && !news.text && !news.alts.length && Date.now() - pickedAt >= SEEN_AFTER_MS)
    agentNews.markSeen(before!)
  pickedAt = Date.now()
})
/** In World and Research, with an entry open, the panel is about that entry. */
const world = useWorld()
const panelEntry = computed(() => (worldOpen.value ? world.entry.value : null))
/** Whether the drawer of what the sheet shows is open. */
const pageOpen = computed(() =>
  onBoard.value
    ? !!boardScene.value || projectPage.value
    : worldOpen.value
      ? !!panelEntry.value && ui.scenePage
      : ui.scenePage,
)
/** In World, the drawer of the entry open; with none (home, a folder page), no drawer at all. */
const entryPage = computed(
  () => hasPanel.value && worldOpen.value && !!panelEntry.value && ui.scenePage && !ui.focus,
)
const overlaid = computed(() => panelOpen.value || (hasPanel.value && pageOpen.value && !ui.focus))
const pageToggle = computed(
  () =>
    hasPanel.value &&
    !ui.focus &&
    !props.bare &&
    !props.noPage &&
    (onBoard.value || !worldOpen.value || !!panelEntry.value),
)
// On the Board the button closes the drawer whole, a card's scene and the project's alike.
function togglePage() {
  if (!onBoard.value) ui.scenePage = !ui.scenePage
  else if (pageOpen.value) {
    boardStore.selected = null
    ui.boardPage = false
  } else ui.boardPage = true
}
function closePage() {
  if (onBoard.value) {
    boardStore.selected = null
    ui.boardPage = false
  } else ui.scenePage = false
}
// Short of room, the drawer lies over the text instead of squeezing it.
const sheetEl = ref<HTMLElement>()
const { width: sheetWidth } = useElementSize(sheetEl)
const drawerWidth = computed(() => ui.panelWidth('drawer'))
const drawerOver = computed(
  () => sheetWidth.value > 0 && sheetWidth.value - drawerWidth.value < 460,
)
/**
 * Where the header's controls stop: clear of the button in the corner while it shows, and of a
 * drawer lying over them.
 */
const headerEnd = computed(() => {
  if (!pageToggle.value) return '12px'
  if (phone.value || !pageOpen.value) return '50px'
  return drawerOver.value ? `${drawerWidth.value + 12}px` : '12px'
})
/** Whether the drawer is there: on the Board, a card's or the project's; in World, an entry's. */
const drawerShown = computed(() => projectPage.value || entryPage.value || !!boardScene.value)
// The drawer slides when the writer opens or closes it in the lens they are in, whatever did it:
// the button in the corner, or a card picked on the Board. Going to another lens, it is just there.
const drawerCue = ref(0)
watch(
  [drawerShown, () => props.active],
  ([shown, lens], [was, wasLens]) => {
    if (lens === wasLens && shown !== was) drawerCue.value++
  },
  { flush: 'sync' },
)
// The header's row once the drawer has settled: open, it gives up the drawer's width and a margin,
// whether the drawer squeezes the sheet or lies over it.
const headerInset = ref(20)
onMounted(() => {
  if (sheetEl.value)
    headerInset.value =
      parseFloat(getComputedStyle(sheetEl.value).getPropertyValue('--sheet-header-inset')) || 20
})
const headerRoom = computed(() =>
  sheetWidth.value > 0
    ? sheetWidth.value -
      headerInset.value -
      (drawerShown.value && !phone.value ? drawerWidth.value + 12 : parseFloat(headerEnd.value))
    : 0,
)
provide(HEADER_ROOM, headerRoom)
/** A page showing who is here in its own first row: the header leaves its faces out meanwhile. */
const pageFaces = ref(0)
provide(PAGE_FACES, pageFaces)
const comments = useCommentsStore()
const shiro = useShiroStore()
const sprint = useSprintStore()
/** Open comments at the caret, on the button while the drawer is closed. */
const openComments = computed(() => {
  if (props.active !== 'write' || shiro.focus.view !== 'write') return 0
  return comments.forDoc(shiro.focus.scene).filter((c) => !c.resolved).length
})
/** The scene open in Write, whose details an agent may have changed while its drawer is closed. */
const newsScene = computed(() =>
  props.active === 'write' && shiro.focus.view === 'write' ? (shiro.focus.scene ?? null) : null,
)
function toWrite(query: Record<string, string>) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query,
  })
}
function pinNote(id: string | null) {
  if (workspace.currentId) ui.pin(workspace.currentId, id ? { kind: 'doc', id } : null)
}
const panel = ref<InstanceType<typeof ShiroPanel>>()
// The panel slides when the writer opens or closes it. Going into Focus or out of it, it comes and
// goes at once with the rail, so the page does not drift while Focus sets it in place.
const panelSlides = ref(true)
watch(
  () => ui.focus,
  () => {
    panelSlides.value = false
    requestAnimationFrame(() => requestAnimationFrame(() => (panelSlides.value = true)))
  },
  { flush: 'sync' },
)

// A lens replaces a plugin's view, however it was chosen (the pill, its keys, a link).
watch(
  () => props.active,
  () => plugins.closePanel('view'),
)
const desk = useDeskTabs()
/**
 * Shows a lens, on what was last open in it. With tabs open, what it shows gets a tab (useDeskTabs,
 * rule 2); with none, it opens none unless asked (Cmd or Ctrl, or the middle button): then the
 * Board and Publish get their tab, Write and World what was last open.
 */
function go(lens: Lens, newTab = false) {
  if (!props.project) return
  const key =
    lens === 'board' || lens === 'publish'
      ? tabKey({ kind: 'place', place: lens })
      : newTab
        ? desk.tabFor(lens === 'write' ? 'write' : 'world')
        : desk.lastOf(lens === 'write' ? 'write' : 'world')
  if (newTab && key) void desk.open(key, { newTab: true })
  // World named again while it is shown goes to its home, as a drive's name does. Any other lens
  // already shown stays on what it shows (a plain /write would fall back to the first scene, and
  // take the lit tab's place); a blank tab still leaves for the lens.
  else if (lens === props.active && !route.query.blank) {
    if ((lens === 'world' || lens === 'research') && route.query.view !== 'home')
      router.push({
        name: 'lens',
        params: { projectId: props.project.id, lens },
        query: { view: 'home' },
      })
  } else router.push({ name: 'lens', params: { projectId: props.project.id, lens } })
}
// The avatar opens its menu (AccountMenu), whose rows open You; Cmd+, opens it on the settings.
// Either way it opens over this page (the router keeps the book behind it), and the avatar shows as
// active meanwhile.
const route = useRoute()

// What agents made: a notice's Compare or Read beside opens Write on that scene (one scene alone for
// Compare); WriteLens does the rest once the scene is open.
const agentNews = useAgentNewsStore()
watch(
  () => agentNews.ask,
  (a) => {
    const id = workspace.currentId
    if (!a || !id) return
    const inWrite = route.name === 'lens' && route.params.lens === 'write'
    if (a.kind === 'beside' && inWrite) return
    if (inWrite && route.query.scene === a.scene && !route.query.scope) return
    void router.push({
      name: 'lens',
      params: { projectId: id, lens: 'write' },
      query: { scene: a.scene },
    })
  },
)
const youOpen = computed(() => route.name === 'lens-settings')
function openSettings() {
  router.push({ name: 'settings' })
}
const textZoom = computed(() => ui.shiroOpen || worldOpen.value)
function zoomText(dir: 1 | -1 | 0) {
  const place = inChat() ? 'chat' : worldOpen.value ? 'page' : null
  if (!place) return LEAVE_KEYS
  if (dir) ui.stepText(place, dir)
  else ui.resetTextSize(place)
}
// Cmd+Alt+D opens the account menu on the text of where the writer is: the chat, or the page.
function openDisplay() {
  if (ui.focus) return
  if (ui.accountMenuOpen) ui.accountMenuOpen = false
  else ui.openText(inChat() ? 'chat' : 'page')
}
// The phone's way around a book (picked 2026-11-16): one line over the text (‹, where you are,
// Shiro), the book's page behind ‹, and in the installed app a row of tabs at the foot of every
// screen but the one you write in.
const phoneNav = usePhoneNav()
/** The book's page, over the lens it was opened from. It is in the address, so Back leaves it. */
const bookOpen = computed(() => phone.value && !!props.project && route.query.book === '1')
function openBook() {
  moreOpen.value = false
  void router.push({ query: { ...route.query, book: '1' } })
}
/**
 * The lens a tap on the book's page or the tabs is opening. A phone takes a moment to fetch a lens
 * and lay it out, and while it does nothing would move: the row or tab shows it at once, and the
 * page changes only once that has been drawn.
 */
const phoneGoing = ref<Lens | null>(null)
let phoneTap = 0
watch(
  () => route.fullPath,
  () => (phoneGoing.value = null),
)
// The book's page leads to every lens: their code is fetched as soon as it shows.
watch(bookOpen, (open) => open && preloadLenses(), { immediate: true })
const painted = () =>
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
/** A lens from the book's page or the tabs. Write opens on the scene last written in (pick 2A). */
async function phoneTo(l: Lens) {
  ui.accountMenuOpen = false
  const id = props.project?.id
  if (!id) return
  const tap = ++phoneTap
  phoneGoing.value = l
  await Promise.race([loadLens(l), new Promise((done) => setTimeout(done, 10_000))])
  await painted()
  // Another tap came in meanwhile: it goes, this one does not.
  if (tap !== phoneTap || props.project?.id !== id) return
  setTimeout(() => {
    if (tap === phoneTap) phoneGoing.value = null
  }, 400)
  if (l === 'write') {
    const s = workspace.lastScene
    if (s && workspace.vault?.node(s)?.kind === 'scene')
      return void router.push({
        name: 'lens',
        params: { projectId: id, lens: 'write' },
        query: { scene: s },
      })
  }
  if (bookOpen.value && l === props.active) {
    const rest = { ...route.query }
    delete rest.book
    return void router.push({ query: rest })
  }
  go(l)
}
const tabsShown = computed(
  () =>
    phoneNav.tabs.value &&
    !!props.project &&
    !carnet.value &&
    !ui.focus &&
    !props.bare &&
    (bookOpen.value || props.active !== 'write'),
)
/** The phone's tools under the line (Focus, the sprint, how you are working): pick 1A. */
const moreOpen = ref(false)
watch(
  () => route.fullPath,
  () => (moreOpen.value = false),
)
onKeyStroke('Escape', () => {
  if (moreOpen.value) moreOpen.value = false
})
/** A phone row of the account menu: closes it, then goes. */
function phoneGo(run: () => unknown) {
  ui.accountMenuOpen = false
  void run()
}
function focusShiro() {
  if (ui.shiroOpen) requestAnimationFrame(() => panel.value?.focus())
}
/** A phone: a tap on the dimmed screen above the chat's sheet puts the sheet away. */
function onScrim(e: MouseEvent) {
  if (phone.value && panelOpen.value && e.target === e.currentTarget) ui.toggleShiro()
}
function toggleShiro() {
  if (!hasChat.value) return
  ui.toggleShiro()
  focusShiro()
}

useShortcuts(
  () => ({
    ...Object.fromEntries(lenses.value.map((l, i) => [`lens-${i + 1}`, () => go(l)])),
    settings: openSettings,
    'series-previous': () => step(-1),
    'series-next': () => step(1),
    shiro: toggleShiro,
    focus: () => props.focusable && ui.setFocus(!ui.focus),
    // The account menu's text card, from the keyboard: the chat's own when typing there.
    ...(!ui.focus ? { display: openDisplay } : {}),
    // ⌘+ ⌘− ⌘0 set the text of the place the keyboard is in: the chat's here, World's notes (which
    // follow Write) here too; Write's own handles the manuscript.
    ...(textZoom.value
      ? {
          'zoom-in': () => zoomText(1),
          'zoom-out': () => zoomText(-1),
          'zoom-reset': () => zoomText(0),
        }
      : {}),
    authorship: () =>
      ui.authorship.record && props.active === 'write' && ui.toggleSection('authorship'),
    // Escape closes the focus panel first; only the next one leaves focus. The panel closes on
    // the key only when no shortcut has claimed it, so leaving focus stays out of the map meanwhile.
    // A panel on its way out (inside a popover playing its close) no longer counts.
    ...(ui.focus &&
    !document.querySelector('.focus-panel:not([data-state="closed"] *), .focus-chooser, .enso-ring')
      ? { 'leave-focus': () => ui.setFocus(false) }
      : {}),
    ...(pageToggle.value ? { drawer: togglePage } : {}),
  }),
  platform.mac,
)

// Focus's scene and sound (docs/focus/README.md): behind the sheet while focus is on in Write,
// unless the writer chose the plain page. Over a dark scene the text turns light.
const focusMode = useFocusStore()
const ambient = computed(() => ui.focus && !!props.focusable && !!focusMode.collection)
/** The writer's veil behind the text, from the ensō's panel. */
const veilStyle = computed(() =>
  ambient.value
    ? { '--focus-veil-amount': `${Math.round(focusMode.prefs.veil * 100)}%` }
    : undefined,
)
const ambientLight = ref(false)
// Full screen, writing only, and the line on the way out (focus/session.ts).
useFocusSession(() => !!props.focusable)
/** In focus, the sheet's header is gone: the ensō holds what it held. */
const inFocus = computed(() => ui.focus && !!props.focusable)
/** In Write, Focus's menu starts a sprint; a sprint already running has its own chip. */
const sprintInMenu = computed(() => props.active === 'write' && !(sprint.here && sprint.run))

// Focus: the header fades out after 2 seconds of typing and returns when the mouse moves.
const headerHidden = ref(false)
let typingTimer: ReturnType<typeof setTimeout> | undefined
/**
 * Outside focus, Write's tools (save mark, Focus, drawer, a sprint at rest) sink to a whisper while
 * the writer types in the text, and come back when the mouse moves (pick 1C). The faces of who is
 * here stay: someone arriving matters.
 */
const toolsQuiet = ref(false)
function onTyping(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Escape') return
  if (!ui.focus) {
    const inText = (e.target as Element | null)?.closest?.('.ProseMirror')
    if (inText && props.active === 'write' && e.key.length === 1) toolsQuiet.value = true
    return
  }
  clearTimeout(typingTimer)
  typingTimer = setTimeout(() => (headerHidden.value = true), 2000)
}
function onMouseMove() {
  clearTimeout(typingTimer)
  headerHidden.value = false
  toolsQuiet.value = false
}
watch(
  () => ui.focus,
  (on) => {
    if (!on) onMouseMove()
  },
)
onBeforeUnmount(() => clearTimeout(typingTimer))
// "Ask Shiro" from the selection toolbar: open the panel with the cursor in the message box.
watch(
  () => ui.command,
  (c) => {
    if (c?.name !== 'ask-shiro' || !hasChat.value) return
    ui.shiroOpen = true
    ui.setFocus(false)
    requestAnimationFrame(() => panel.value?.focus())
  },
)

const phoneLenses = computed(() =>
  props.project && !carnet.value
    ? (['board', 'write', thirdLens(props.project.type)] as Lens[])
    : [],
)
/** When the series (or universe) World is open, the title above the sheet is its name. */
const sharedWorld = computed(() => {
  const o = workspace.worldOwner
  if (!worldOpen.value || o.level === 'book') return null
  const books = workspace.series?.members.filter((m) => m.kind === 'book').length ?? 0
  return {
    title: o.name,
    context: t(
      o.level === 'universe' ? 'rail.universeWorld' : 'rail.seriesWorld',
      { n: books },
      books,
    ),
  }
})
const bookTitle = computed(() => props.project?.title ?? '')
</script>

<template>
  <div
    class="shell"
    :class="{
      focus: ui.focus,
      bare,
      narrow,
      phone,
      'with-tabs': tabsShown,
      'panel-open': overlaid,
      ambient,
      'ambient-light': ambient && ambientLight,
      typing: ui.focus && headerHidden,
      'tools-quiet': toolsQuiet && !ui.focus,
      leaving: ui.leavingFocus,
      choosing: ui.focus && focusMode.choosing,
      peeking: ui.focus && focusMode.peeking,
    }"
    :style="veilStyle"
    :inert="settingUp.holding || undefined"
    @keydown.capture="onTyping"
    @mousemove="onMouseMove"
    @click="onScrim"
  >
    <div v-if="!phone && !ui.focus && !bare" class="rail">
      <!-- Home: the seal turns into a house on hover and says where it goes (docs/design, "The way
           back to Home"), as the book's name in Write and on the Board starts with a house. -->
      <RouterLink
        to="/"
        class="home home-seal"
        :aria-label="t('app.backHome')"
        data-testid="rail-home"
      >
        <span class="seal-face"><ShiroMark /></span>
        <span class="seal-house" aria-hidden="true"><House :size="20" :stroke-width="1.8" /></span>
        <span class="seal-hint" aria-hidden="true" data-testid="rail-home-hint"
          ><ArrowLeft :size="14" :stroke-width="1.8" />{{ t('app.backHome') }}</span
        >
      </RouterLink>
      <div class="middle">
        <div v-if="inSeries" class="nest">
          <SeriesRail
            :world-lens="
              project!.type === 'non-fiction' || project!.type === 'memoir' ? 'research' : 'world'
            "
            :world-open="worldOpen"
          />
          <LensPill
            class="nested-pill"
            :lenses="pillLenses"
            :active="worldOpen ? null : active"
            :numbers="numbers"
            @select="go"
          />
        </div>
        <!-- One lens (a Carnet's) is no choice: no switcher. -->
        <LensPill v-else-if="lenses.length > 1" :lenses="lenses" :active="active" @select="go" />
        <span v-else />
        <nav v-if="views.length" class="plugin-views" :aria-label="t('plugins.views')">
          <button
            v-for="x in views"
            :key="x.key"
            type="button"
            class="plugin-view"
            :class="{ on: plugins.opened.view === x.key }"
            :aria-pressed="plugins.opened.view === x.key"
            :title="x.title"
            data-testid="plugin-view"
            @click="
              plugins.opened.view === x.key ? plugins.closePanel('view') : plugins.openPanel(x.key)
            "
          >
            <Puzzle :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span class="sr-only">{{ x.title }}</span>
          </button>
        </nav>
      </div>
      <!-- The foot of the rail: the search, then a rule, then Extras and the writer. -->
      <div class="rail-foot">
        <template v-if="project">
          <StarredButton />
          <InboxButton />
          <SearchButton />
        </template>
        <span class="rail-rule" aria-hidden="true" />
        <ExtrasButton />
        <AccountMenu
          :initials="account.initials"
          :active="youOpen"
          :sync="account.syncOf(project).status"
          :waiting="account.syncOf(project).waiting"
        />
      </div>
    </div>

    <div class="column">
      <!-- On a phone's Home, the account in the top corner. With a book open there is no row here:
           the sheet's header is the one line (‹, where you are, Shiro), the book's page is behind ‹,
           and in the installed app tabs sit at the foot of the screen (PhoneTabs). -->
      <div v-if="!ui.focus && phone && !project" class="top home">
        <span />
        <div class="phone-end">
          <AccountMenu
            phone
            :initials="account.initials"
            :active="youOpen"
            sync="local"
            :waiting="account.sync?.waiting"
          >
            <button type="button" class="row" @click="phoneGo(() => openExtras())">
              <Puzzle :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="label">{{ t('extras.open') }}</span>
            </button>
          </AccountMenu>
        </div>
      </div>
      <!-- The row of desk for the tabs shows only while a tab is open (the project view passes the
           slot then): with none, the sheet rises into its room. -->
      <div v-else-if="!ui.focus && !phone && !bare && project && $slots.tabs" class="desk-tabs">
        <slot name="tabs" />
      </div>

      <section
        ref="sheetEl"
        class="sheet"
        :class="{ 'drawer-over': drawerOver, 'world-bare': worldBare }"
        :data-lens="active"
      >
        <FocusAmbience v-if="ambient" @tone="ambientLight = $event" />
        <div class="sheet-main" :class="{ 'float-header': floatHeader && !phone }">
          <SheetHeader
            v-if="!bare"
            :crumbs="phone ? [] : crumbs"
            :class="{ gone: inFocus }"
            :style="{ opacity: headerHidden || inFocus ? 0 : 1, '--header-end': headerEnd }"
          >
            <template v-if="$slots.crumb" #crumb><slot name="crumb" /></template>
            <!-- World and Research leave the project's name out: their outline says where we are. Write
                 leaves it out too (noLead): its title, tab and outline do. So does Publish, whose side list is
                 headed by the book's title. The Board sets it as the heading of Write's outline. -->
            <template v-if="!phone && !noLead && !worldOpen" #lead>
              <BookBar
                compact
                :heading="onBoard"
                :title="sharedWorld?.title ?? bookTitle"
                :context="sharedWorld?.context"
                :series="project?.series"
                :switchable="!!project && !templateEdit.active"
              />
            </template>
            <!-- On a phone: ‹ to the book's page, then where you are (Write's scene, or the lens). -->
            <template v-else-if="phone && project" #lead>
              <button
                type="button"
                class="phone-back tap"
                :aria-label="t('shell.phoneNav.book')"
                data-testid="phone-back"
                @click="openBook"
              >
                <ChevronLeft :size="22" :stroke-width="1.8" aria-hidden="true" />
              </button>
              <span v-if="active === 'publish'" class="phone-title">{{ lensLabel(active) }}</span>
              <!-- A page can name itself here, so its own big title gives the screen back
                   (the relationship map). -->
              <span id="phone-lead" class="phone-lead" />
            </template>
            <slot name="header" />
            <PresenceStack v-if="project && !pageFaces" />
            <!-- The sprint sits here, left of Focus, in every lens. In Write it is always here (set up
                 or running; WordCount teleports it into Write's header tools). Elsewhere only a sprint
                 already running shows, so it can be paused or ended without going back. -->
            <SprintControl v-if="project && active !== 'write' && sprint.here && sprint.run" />
            <!-- Focus, and in Write a ⌄ beside it whose menu starts a sprint (pick 3B): the sprint is in
                 the header only while it runs. -->
            <div
              v-if="focusable && !phone"
              class="focus-split head-tool"
              :class="{ split: sprintInMenu }"
            >
              <IconButton
                data-tour="focus"
                :label="ui.focus ? t('shell.leaveFocus') : t('shell.focus')"
                :pressed="ui.focus"
                @click="ui.setFocus(!ui.focus)"
              >
                <Focus :size="16" :stroke-width="1.8" />
              </IconButton>
              <DropdownMenuRoot v-if="sprintInMenu">
                <DropdownMenuTrigger
                  class="focus-more"
                  :aria-label="t('shell.focusMore')"
                  :title="t('shell.focusMore')"
                  data-testid="focus-more"
                >
                  <ChevronDown :size="12" :stroke-width="2" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent class="shiro-menu" align="end" :side-offset="6">
                    <DropdownMenuItem
                      class="shiro-menu-item with-icon"
                      data-testid="focus-menu-focus"
                      @select="ui.setFocus(true)"
                      ><Focus :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                        t('shell.focus')
                      }}<span class="keys-hint">{{
                        shortcuts.show('focus', platform.mac)
                      }}</span></DropdownMenuItem
                    >
                    <DropdownMenuItem
                      class="shiro-menu-item with-icon"
                      data-testid="focus-menu-sprint"
                      @select="ui.run('sprint-setup')"
                      ><Timer :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                        t('shell.startSprint')
                      }}</DropdownMenuItem
                    >
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
            </div>
            <template v-if="phone && project">
              <SyncDot
                v-if="project.storage === 'cloud' && offlineStore.signedIn"
                :project-id="project.id"
              />
              <button
                v-if="focusable || active === 'write'"
                type="button"
                class="phone-icon tap"
                :class="{ on: moreOpen }"
                :aria-expanded="moreOpen"
                :aria-label="t('shell.phoneNav.tools')"
                data-testid="phone-tools"
                @click="moreOpen = !moreOpen"
              >
                <SlidersHorizontal :size="18" :stroke-width="1.8" aria-hidden="true" />
              </button>
              <button
                v-if="hasChat && !ai.disabled"
                type="button"
                class="phone-shiro tap"
                :class="{ on: panelOpen }"
                :aria-pressed="panelOpen"
                :aria-label="t('shell.showShiro')"
                data-testid="phone-shiro"
                @click="toggleShiro"
              >
                <AiMark :size="20" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </template>
          </SheetHeader>
          <!-- The phone's tools, under the line: Write's sprint, way of working and count land here
               (WordCount), so the text has the screen. -->
          <template v-if="phone && project">
            <div v-show="moreOpen" class="phone-scrim" @click="moreOpen = false" />
            <div v-show="moreOpen" class="phone-more" data-testid="phone-tools-card">
              <button
                v-if="focusable"
                type="button"
                class="more-row"
                @click="((moreOpen = false), ui.setFocus(true))"
              >
                <Focus :size="18" :stroke-width="1.8" aria-hidden="true" />
                <span>{{ t('shell.focus') }}</span>
              </button>
              <div class="more-row tool">
                <span>{{ t('shell.phoneNav.sprint') }}</span>
                <span id="phone-more-sprint" class="slot" />
              </div>
              <div class="more-row tool">
                <span>{{ t('shell.phoneNav.mode') }}</span>
                <span id="phone-more-mode" class="slot" />
              </div>
              <!-- The scene's count (WordCount): on a phone it is here, not under the text. -->
              <div v-if="active === 'write'" class="more-row tool">
                <span>{{ t('shell.phoneNav.count') }}</span>
                <span id="phone-more-count" class="slot" />
              </div>
            </div>
          </template>
          <slot v-if="phone && !ui.focus && !bare && project" name="tabs" />
          <div class="content">
            <div class="lens-body">
              <PluginPanel
                v-if="project && plugins.opened.view"
                :panel-key="plugins.opened.view"
                fill
                class="plugin-view-panel"
              />
              <slot v-else />
            </div>
          </div>
          <GoalFlight v-if="project" />
          <SprintSummary v-if="project" />
          <NoticeStack />
          <NotebookFolderMenu v-if="project" />
          <DropConfirm v-if="project" />
        </div>
        <!-- The drawer: the project's here, and Write brings its own (it holds the editor). -->
        <div id="sheet-side" class="sheet-side">
          <Teleport to="body" :disabled="!phone">
            <SceneDrawer :open="drawerShown" :cue="drawerCue">
              <ScenePage
                v-if="boardScene"
                level="scene"
                :scene="boardScene"
                :many="null"
                :editor="null"
                :can-replay="false"
                :current="boardScene"
                :pinned="null"
                :flush="async () => {}"
                :can-insert="false"
                @open="(id: string) => toWrite({ scene: id })"
                @note="(id: string) => toWrite({ scene: id })"
                @tab="(id: string) => toWrite({ scene: id })"
                @pin="pinNote"
                @marker="
                  (scene: string, text: string, nth: number) =>
                    toWrite({ scene, q: text, mk: String(nth) })
                "
                @close="closePage"
              />
              <EntryPanel
                v-else-if="panelEntry"
                :key="panelEntry.id"
                :entry="panelEntry"
                @open="(id: string) => toWrite({ scene: id })"
                @close="ui.scenePage = false"
              />
              <ScenePage
                v-else-if="!worldOpen"
                level="project"
                :versions="onBoard"
                :outline="onBoard"
                :scene="workspace.lastScene"
                :many="null"
                :editor="null"
                :can-replay="false"
                :current="workspace.lastScene"
                :pinned="null"
                :flush="async () => {}"
                :can-insert="false"
                @open="(id: string) => toWrite({ scene: id })"
                @note="(id: string) => toWrite({ scene: id })"
                @pin="pinNote"
                @marker="
                  (scene: string, text: string, nth: number) =>
                    toWrite({ scene, q: text, mk: String(nth) })
                "
                @reveal="(id: string) => boardStore.revealCard(id)"
                @close="closePage"
              />
            </SceneDrawer>
          </Teleport>
        </div>
        <!-- One button in one spot: open or closed, it does not move, and only its icon changes. -->
        <PhoneBook
          v-if="bookOpen"
          :project="project!"
          :lenses="lenses"
          :tabs="phoneNav.tabs.value"
          :notebook="notebookName"
          :going="phoneGoing"
          @go="phoneTo"
          @extras="openExtras()"
        />
        <DrawerNews v-if="pageToggle && !bookOpen && !pageOpen && newsScene" :scene="newsScene" />
        <button
          v-if="pageToggle && !bookOpen"
          type="button"
          class="page-toggle tap"
          :class="{ on: pageOpen }"
          :aria-expanded="pageOpen"
          :aria-label="pageOpen ? t('scenePage.close') : t('scenePage.openPanel')"
          :title="
            shortcuts.titled(pageOpen ? t('scenePage.close') : t('scenePage.openPanel'), 'drawer')
          "
          data-testid="scene-page-toggle"
          @click="togglePage"
        >
          <PanelRight class="closed-icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
          <X class="open-icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
          <!-- Open comments, drawn as the comment bubble the margin shows, the count inside it. -->
          <span v-if="openComments && !pageOpen" class="count" data-testid="comments-count">
            <MessageSquare :size="18" :stroke-width="1.8" aria-hidden="true" />
            <b>{{ openComments }}</b>
          </span>
        </button>
        <!-- Ask Shiro sits in the window's bottom right corner, over the drawer when one is open. Only
             Write's own bottom row (stepper, footer) lifts it, so with the drawer open it stays low. -->
        <ShiroAsk
          v-if="hasChat && !panelOpen && !ui.focus && !phone && !ai.disabled"
          :lifted="active === 'write' && !pageOpen"
          @open="toggleShiro"
        />
      </section>
      <template v-if="ui.focus && focusable">
        <FocusCorner :quiet="headerHidden" />
        <FocusEnso :quiet="headerHidden" />
      </template>
      <FocusExitLine v-if="!ui.focus && focusable" />
    </div>
    <PhoneTabs
      v-if="tabsShown"
      :lenses="phoneLenses"
      :active="phoneGoing ?? (bookOpen ? null : active)"
      :label="lensLabel"
      @go="phoneTo"
    />

    <!-- A tablet: the page under the panel steps back, and a tap on it closes the panel. -->
    <div
      v-if="panelOpen && narrow && !phone && !bare && touch"
      class="panel-shade"
      data-testid="panel-shade"
      aria-hidden="true"
      @click="ui.shiroOpen = false"
    />
    <Transition name="shiro-panel" :css="panelSlides">
      <ShiroPanel
        v-if="panelOpen"
        ref="panel"
        class="panel"
        :suggestions="suggestions ?? []"
        @close="ui.shiroOpen = false"
      />
    </Transition>
    <ActionResults v-if="project" :lifted="tabsShown" />
    <StartPassDialog v-if="project" />
    <ReportDialog v-if="project" />
    <ReportSheet v-if="project" />
    <AdaptDialog v-if="project" />
    <MakeSkillDialog />
  </div>
</template>

<style scoped>
/* Focus and its ⌄ (Write): one tool, the ⌄ a narrow part of the same slot. */
.focus-split {
  display: inline-flex;
  align-items: center;
  flex: none;
  border-radius: var(--radius-md);
}
.focus-split.split:hover {
  background: var(--hover);
}
.focus-split.split :deep(.icon-button:hover) {
  background: transparent;
}
.focus-more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 32px;
  margin-left: -6px;
  padding: 0;
  border: 0;
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
.focus-more:hover,
.focus-more[data-state='open'] {
  color: var(--ink);
}
.focus-more:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
/* The row reads in two groups (pick 1): the save mark, then who is here, then the tools (the
   scene's menu, the sprint, Focus). Slots fill the row in source order, so order sets the groups. */
.shell :deep(.sheet-header > .presence-wrap) {
  order: 1;
}
.shell :deep(.sheet-header > .write-title-tools > *),
.shell :deep(.sheet-header > .sprint-trigger),
.shell :deep(.sheet-header > .focus-split) {
  order: 2;
}
/* Typing in Write: the tools sink to a whisper (pick 1C); the faces stay. */
.shell :deep(.head-tool),
.shell :deep(.write-title-tools > *),
.shell :deep(.sprint-trigger),
.shell :deep(.save-status),
.shell .page-toggle {
  transition: opacity 400ms var(--ease);
}
.shell.tools-quiet :deep(.head-tool),
.shell.tools-quiet :deep(.write-title-tools > :not(.running)),
.shell.tools-quiet :deep(.sprint-trigger:not(.running)),
.shell.tools-quiet :deep(.save-status:not(.clickable)),
.shell.tools-quiet .page-toggle:not(.on) {
  opacity: 0.15;
}
@media (prefers-reduced-motion: reduce) {
  .shell :deep(.head-tool),
  .shell :deep(.sprint-trigger),
  .shell :deep(.save-status),
  .shell .page-toggle {
    transition: none;
  }
}

.shell {
  position: relative;
  display: flex;
  height: 100%;
  padding: var(--desk-gap) var(--desk-gap) var(--desk-gap) 6px;
  background: var(--desk);
  color: var(--ink);
  font-family: var(--font-sans);
}
/* No rail: the sheet keeps the desk's margin on its left too. */
.shell.bare:not(.phone) {
  padding-left: var(--desk-gap);
}
/* Bare (With AI's outline, AiSetupDialog): the setup sheet lies over the window, and the chat is a
   column of it, not a second card. The panel sits on the sheet (above its z-index 5), flush with
   its right edge, on its ground, a hairline between them. */
.shell.bare:not(.phone) .panel {
  position: relative;
  z-index: 6;
  margin-left: 0;
  border-left: 1px solid var(--line);
  border-radius: 0 var(--radius-sheet) var(--radius-sheet) 0;
  background: transparent;
  box-shadow: none;
}
.shell.bare.narrow:not(.phone) .panel {
  position: absolute;
}
.rail {
  flex: 0 0 auto;
  min-width: var(--rail-width);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  /* The avatar sits clear of the sheet's rounded corner. */
  padding: 10px 0 calc(var(--radius-sheet) + 14px);
}
.rail-foot {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  /* Over the avatar's face, which keeps to the rail's right edge (34px in) however wide it is. */
  align-items: flex-end;
  gap: 8px;
}
/* The header's height, which the drawer's title row and its button follow. Write's header holds
   only the save state, the scene's menu and Focus: a shorter band, so the title sits higher. The
   Board takes the same band, so its book name sits where Write's outline puts it. */
.sheet {
  --sheet-header-h: 52px;
}
.sheet[data-lens='write'],
.sheet[data-lens='board'] {
  --sheet-header-h: 44px;
}
/* World's pages put their first row (a folder's view switch and New, an entry's star and menu)
   20px down, 30px tall: a band of 70px centres the drawer's button on it. */
.sheet.world-bare {
  --sheet-header-h: 70px;
}
/* Over the lens, the header's own items catch the pointer and the rest of it lets it through. */
.float-header > :deep(.sheet-header) {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 2;
  pointer-events: none;
}
.float-header > :deep(.sheet-header) > :not(.spacer) {
  pointer-events: auto;
}
.rail-foot > :deep(.search-button),
.rail-foot > :deep(.starred-button),
.rail-foot > :deep(.inbox-button),
.rail-foot > :deep(.extras-button) {
  margin-right: 18px;
}
.rail-rule {
  display: block;
  width: 28px;
  height: 1px;
  margin-right: 20px;
  background: var(--line-strong);
}
.middle {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.plugin-views {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.plugin-view {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--rail-fg);
}
.plugin-view:hover,
.plugin-view.on {
  background: var(--hover);
  color: var(--ink);
}
.plugin-view-panel {
  height: 100%;
}
.nest {
  display: flex;
  align-items: flex-start;
  gap: 0;
}
.nested-pill {
  margin-top: 30px;
  align-self: auto;
}
.home {
  display: flex;
  margin-left: 6px;
  border-radius: var(--radius-md);
}
/* The seal on the rail: on hover (or keyboard focus) the mark gives way to a house and a label
   slides out over the sheet's edge, "← Back to Home", so the way out reads as a button. */
.home-seal {
  position: relative;
  z-index: 20;
  width: 40px;
  height: 40px;
  place-items: center;
  display: grid;
  color: var(--ink);
  transition: background var(--dur-outline) var(--ease);
}
.home-seal > * {
  grid-area: 1 / 1;
}
.seal-face,
.seal-house {
  display: grid;
  place-items: center;
  transition:
    opacity var(--dur-outline) var(--ease),
    transform var(--dur-outline) var(--ease);
}
.seal-house {
  opacity: 0;
  transform: scale(0.8);
}
.seal-hint {
  position: absolute;
  left: calc(100% + 8px);
  top: 50%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px 6px 8px;
  border-radius: var(--radius-md);
  background: var(--ink);
  color: var(--on-ink);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transform: translate(-6px, -50%);
  transition:
    opacity var(--dur-outline) var(--ease),
    transform var(--dur-outline) var(--ease);
}
.home-seal:hover,
.home-seal:focus-visible {
  background: var(--hover);
}
.home-seal:hover .seal-face,
.home-seal:focus-visible .seal-face {
  opacity: 0;
  transform: scale(0.8);
}
.home-seal:hover .seal-house,
.home-seal:focus-visible .seal-house,
.home-seal:hover .seal-hint,
.home-seal:focus-visible .seal-hint {
  opacity: 1;
  transform: none;
}
.home-seal:hover .seal-hint,
.home-seal:focus-visible .seal-hint {
  transform: translate(0, -50%);
}
.column {
  flex: 1;
  min-width: 0;
  /* On the phone the shell is a column too: without this the sheet grows with its text. */
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
/* The tabs stand on the sheet: the row's bottom edge is the sheet's top edge. */
.desk-tabs {
  flex: none;
  display: flex;
  align-items: flex-end;
  min-width: 0;
  height: 38px;
  margin-top: -4px;
}
.sheet {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  overflow: hidden;
}
.sheet-main {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.sheet-side {
  flex: none;
  display: flex;
  min-height: 0;
}
.drawer-over .sheet-side {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 8;
}
.content {
  flex: 1;
  min-height: 0;
  display: flex;
}
/* The lens scrolls inside its own part, so however wide it is, the panel beside it stays in view. */
.lens-body {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: auto;
}
.panel {
  flex: 0 0 var(--assistant-width);
  /* However wide the writer drags it, the sheet keeps most of the window. */
  max-width: calc(45 * var(--vw));
  margin-left: var(--desk-gap);
}
/* The panel slides in from the window's edge and the sheet makes room for it as it comes; it
   keeps its own width all the way, so only the sheet re-flows. On a phone it rises from below. */
.shiro-panel-enter-active,
.shiro-panel-leave-active {
  transition:
    margin-right var(--dur-drawer) var(--ease),
    opacity var(--dur-drawer) var(--ease);
}
.shiro-panel-leave-active {
  transition-duration: var(--dur-slide);
  transition-timing-function: var(--ease-in);
}
.shiro-panel-enter-from,
.shiro-panel-leave-to {
  margin-right: calc(-1 * (var(--assistant-width) + var(--desk-gap)));
  opacity: 0;
}
.shell:has(> .shiro-panel-enter-active, > .shiro-panel-leave-active) {
  overflow-x: clip;
}
@media (prefers-reduced-motion: reduce) {
  .shiro-panel-enter-from,
  .shiro-panel-leave-to {
    margin-right: 0;
  }
}
/* Going from one lens to another, the new one fades in where the old one was. Only opacity: a
   transform would hold the lens's fixed bars for the moment it runs. */
.lens-body > :deep(*) {
  animation: lens-in var(--dur-page) var(--ease-out);
}
@keyframes lens-in {
  from {
    opacity: 0;
  }
}
.page-toggle {
  position: absolute;
  top: calc((var(--sheet-header-h, 52px) - 32px) / 2);
  right: 12px;
  z-index: 9;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.page-toggle:hover {
  background: var(--hover);
  color: var(--ink);
}
.page-toggle svg {
  position: absolute;
  inset: 8px;
  transition:
    opacity var(--dur-drawer) var(--ease),
    transform var(--dur-drawer) var(--ease);
}
.page-toggle .open-icon {
  opacity: 0;
  transform: rotate(-45deg) scale(0.8);
}
.page-toggle.on .closed-icon {
  opacity: 0;
  transform: rotate(45deg) scale(0.8);
}
.page-toggle.on .open-icon {
  opacity: 1;
  transform: none;
}
.count {
  position: absolute;
  top: -4px;
  right: -3px;
  display: grid;
  width: 18px;
  height: 18px;
  color: var(--label-ochre);
  pointer-events: none;
}
.page-toggle .count svg {
  position: static;
  grid-area: 1 / 1;
  fill: var(--sheet);
}
.count b {
  grid-area: 1 / 1;
  align-self: start;
  justify-self: center;
  margin-top: 2.5px;
  margin-left: 0.5px;
  font: 600 9px/11px var(--font-sans);
  font-variant-numeric: tabular-nums;
}
.page-toggle:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
/* Below 1180px the Shiro panel overlays the sheet instead of pushing it. */
.panel-shade {
  position: absolute;
  inset: 0;
  z-index: 9;
  background: color-mix(in srgb, var(--scrim) 45%, transparent);
}
.narrow .panel {
  position: absolute;
  top: var(--desk-gap);
  right: var(--desk-gap);
  bottom: var(--desk-gap);
  z-index: 10;
  max-width: calc(100% - 2 * var(--desk-gap));
  margin: 0;
  box-shadow: var(--shadow-float);
}

/* Focus: the sheet fills the window. */
.focus {
  padding: 0;
}
.focus .sheet {
  border-radius: 0;
}
/* With a scene, the sheet is the scene: its surfaces turn to glass over it, and over a dark scene
   the text and lines turn light. Menus and dialogs open outside the sheet and keep the theme. */
.ambient .sheet {
  background: transparent;
  --sheet: color-mix(in srgb, var(--focus-glass) 46%, transparent);
  --sheet-sunken: color-mix(in srgb, var(--focus-glass) 30%, transparent);
  --lift: color-mix(in srgb, var(--focus-glass) 70%, transparent);
  /* Behind the text (Write's column), so the words read on every scene. The writer sets how much. */
  --focus-veil: color-mix(in srgb, var(--focus-glass) var(--focus-veil-amount, 66%), transparent);
}
.ambient .sheet-main {
  z-index: 1;
}
/* In focus the header is gone; the ensō holds what it held. */
.focus :deep(.sheet-header.gone) {
  visibility: hidden;
  pointer-events: none;
}
/* While the writer types, the pointer goes too, and comes back when the mouse moves. */
.typing,
.typing :deep(*) {
  cursor: none !important;
}
/* Into focus and out of it: the scene fades in under the page, and out again before the app is back. */
.ambient :deep(.focus-ambience) {
  animation: focus-in 0.6s var(--ease) both;
}
/* The ensō's column of nooks: the page fades so the nook pointed at reads through it. */
.peeking :deep(.write .sheet),
.peeking :deep(.write .word-count) {
  opacity: 0.22;
  transition: opacity 0.28s var(--ease);
}
/* The chooser of nooks: the page steps aside so the nook pointed at shows whole. */
.choosing :deep(.write .sheet),
.choosing :deep(.write .word-count),
.leaving :deep(.focus-ambience),
.leaving :deep(.write .sheet) {
  opacity: 0;
  transition: opacity 0.28s var(--ease);
}
@keyframes focus-in {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ambient :deep(.focus-ambience) {
    animation: none;
  }
}
.ambient-light .sheet {
  color-scheme: dark;
  --ink: var(--focus-dusk-ink);
  --ink-muted: rgba(238, 240, 243, 0.74);
  --ink-faint: rgba(238, 240, 243, 0.58);
  --line: rgba(255, 255, 255, 0.12);
  --line-strong: rgba(255, 255, 255, 0.2);
  --edge: rgba(255, 255, 255, 0.1);
  --hover: rgba(255, 255, 255, 0.08);
  --sheet: color-mix(in srgb, var(--focus-dusk) 50%, transparent);
  --sheet-sunken: color-mix(in srgb, var(--focus-dusk) 34%, transparent);
  --lift: color-mix(in srgb, var(--focus-dusk-lift) 72%, transparent);
  --focus-veil: color-mix(
    in srgb,
    var(--focus-dusk-veil) var(--focus-veil-amount, 66%),
    transparent
  );
  --on-ink: var(--focus-dusk-on-ink);
}

/* Phone: the sheet fills the screen, the lenses sit in the row above it, Shiro is a bottom sheet. */
.phone {
  flex-direction: column;
  /* Phone apps draw under the status bar and the home indicator: keep clear of both. */
  padding: env(safe-area-inset-top, 0) env(safe-area-inset-right, 0) env(safe-area-inset-bottom, 0)
    env(safe-area-inset-left, 0);
}
.phone .sheet {
  border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
}
.phone .top {
  gap: var(--space-2);
  min-height: 56px;
  padding: 0 var(--space-2);
}
.phone-end {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.phone.panel-open::after {
  content: '';
  position: fixed;
  inset: 0;
  z-index: 9;
  background: var(--scrim);
}
/* Up to the row of lenses, which stays in sight above it; with the keyboard up, from the top of the
   screen to the keyboard, so the conversation and the box being typed in both fit. */
.phone .panel {
  position: fixed;
  top: auto;
  left: 0;
  right: 0;
  bottom: var(--keyboard-inset, 0px);
  z-index: 10;
  width: 100%;
  height: calc(
    var(--viewport-height, calc(100 * var(--dvh))) - env(safe-area-inset-top, 0px) - 60px
  );
  margin: 0;
  padding-bottom: env(safe-area-inset-bottom, 0);
  max-width: none;
  border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
  box-shadow: var(--shadow-float);
}
.keyboard-open .phone .panel {
  height: calc(
    var(--viewport-height, calc(100 * var(--dvh))) - env(safe-area-inset-top, 0px) - 8px
  );
  padding-bottom: 0;
}
/* The empty chat's picture: a modest one over the first words, not half the screen. */
.phone .panel :deep(.conversation) {
  padding-top: 16px;
}
.phone .panel :deep(.conversation > .season) {
  flex: 0 1 260px;
}
.keyboard-open .phone .panel :deep(.conversation > .season) {
  display: none;
}
.phone .panel.shiro-panel-enter-active,
.phone .panel.shiro-panel-leave-active {
  transition:
    translate var(--dur-drawer) var(--ease-out),
    opacity var(--dur-drawer) var(--ease);
}
.phone .panel.shiro-panel-leave-active {
  transition-duration: var(--dur-slide);
}
.phone .panel.shiro-panel-enter-from,
.phone .panel.shiro-panel-leave-to {
  margin: 0;
  translate: 0 calc(var(--rise) * 25);
  opacity: 0;
}
/* On a phone the panel is a sheet from the bottom, as wide as the screen. */
.phone .panel :deep(.grip) {
  display: none;
}
/* With the on-screen keyboard up, the text and its keyboard row need the room: the top row goes,
   and the sheet ends at the top of whatever is docked there (useDock.ts: the row of keys, the slash
   menu's tray, Shiro's), so the line being written is never under it and no desk shows between. */
.keyboard-open .phone > .column > .top {
  display: none;
}
/* In Write, while the keyboard is up, only the text and the row of keys: the header goes too, and
   comes back with the keyboard's going. */
.keyboard-open .sheet[data-lens='write'] :deep(.sheet-header),
.keyboard-open .sheet[data-lens='write'] .page-toggle {
  display: none;
}
.keyboard-open .phone {
  padding-bottom: var(--keyboard-inset, 0px);
}
.docked .shell {
  padding-bottom: calc(var(--keyboard-inset, 0px) + var(--dock-height, 0px));
}
/* Nothing above the text in Write then: the strip under the status bar is the sheet's own paper. */
.keyboard-open .phone:has(.sheet[data-lens='write']) {
  background: var(--sheet);
}
.phone-shiro:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.phone-shiro {
  display: grid;
  place-items: center;
  width: var(--touch-target);
  height: var(--touch-target);
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ai);
}
.phone-shiro.on {
  background: var(--ai-soft);
}
/* Phone, with a book open (picked 2026-11-16): no row above the sheet. The sheet runs to the top
   of the screen and its header is the one line: ‹, where you are, then the tools and Shiro. */
.phone .sheet {
  border-radius: 0;
}
.phone .sheet-main :deep(.sheet-header) {
  --sheet-header-inset: var(--space-1);
  gap: 2px;
}
.phone-back {
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: var(--touch-target);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.phone-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.phone-lead {
  display: flex;
  align-items: center;
  flex: none;
  max-width: 60%;
  overflow: hidden;
}
.phone-lead:empty {
  display: none;
}
.phone-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: var(--touch-target);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.phone-icon.on {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.phone-back:focus-visible,
.phone-icon:focus-visible,
.more-row:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.phone-scrim {
  position: fixed;
  inset: 0;
  z-index: 11;
}
.phone-more {
  position: absolute;
  top: calc(var(--sheet-header-h, 52px) - 4px);
  right: var(--space-2);
  z-index: 12;
  display: flex;
  flex-direction: column;
  min-width: 220px;
  padding: 6px;
  border-radius: var(--radius-lg, 14px);
  background: var(--lift, var(--sheet));
  box-shadow: var(--shadow-float);
}
.more-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: var(--touch-target);
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
button.more-row {
  justify-content: flex-start;
}
/* A tool only Write has (the sprint, the way of working) leaves its row out elsewhere. */
.more-row.tool:has(.slot:empty) {
  display: none;
}
.slot {
  display: flex;
  align-items: center;
  gap: 6px;
}
/* Room at the foot for the tabs (in the installed app); the keyboard puts them away. */
.with-tabs > .column {
  padding-bottom: calc(
    68px + max(10px, env(safe-area-inset-bottom, 0px)) - env(safe-area-inset-bottom, 0px)
  );
}
.keyboard-open .phone-tabs {
  display: none;
}
/* The smallest phones (320 to 379px): every button gives up a little room so the row still fits. */
@media (max-width: 379px) {
  .phone .top,
  .phone-end {
    gap: 0;
  }
  .phone .top {
    padding: 0 var(--space-1);
  }
}

/* The rail on the right (Settings › Appearance; Auto inside Claude): the window's outer edge holds
   it, past Ask Shiro's panel, and its foot keeps to its left edge, mirrored. */
:root[data-rail='right'] .shell {
  padding: var(--desk-gap) 6px var(--desk-gap) var(--desk-gap);
}
:root[data-rail='right'] .shell.bare:not(.phone) {
  padding-right: var(--desk-gap);
}
:root[data-rail='right'] .rail {
  order: 10;
}
:root[data-rail='right'] .nest {
  flex-direction: row-reverse;
}
:root[data-rail='right'] .home {
  margin-left: 0;
  margin-right: 6px;
}
:root[data-rail='right'] .seal-hint {
  left: auto;
  right: calc(100% + 8px);
  transform: translate(6px, -50%);
}
:root[data-rail='right'] .home-seal:hover .seal-hint,
:root[data-rail='right'] .home-seal:focus-visible .seal-hint {
  transform: translate(0, -50%);
}
:root[data-rail='right'] .rail-foot {
  align-items: flex-start;
}
:root[data-rail='right'] .rail-foot > :deep(.search-button),
:root[data-rail='right'] .rail-foot > :deep(.starred-button),
:root[data-rail='right'] .rail-foot > :deep(.inbox-button),
:root[data-rail='right'] .rail-foot > :deep(.extras-button) {
  margin-right: 0;
  margin-left: 18px;
}
:root[data-rail='right'] .rail-rule {
  margin-right: 0;
  margin-left: 20px;
}
:root[data-rail='right'] .shell.narrow:not(.phone):not(.bare) .panel {
  right: calc(6px + var(--rail-width));
  margin: 0;
}
</style>
