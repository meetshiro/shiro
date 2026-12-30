<script setup lang="ts">
import { useOnboardingStore } from '../../stores/onboarding'
import { useEncryptionStore } from '../../stores/encryption'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Laptop,
  Minus,
  Pin,
  Plus,
  Users,
} from 'lucide-vue-next'
import {
  createReusableTemplate,
  useEventListener,
  useLocalStorage,
  usePreferredReducedMotion,
  useResizeObserver,
} from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { shelfOrder, type ProjectSummary } from '@shiro/core'
import { settingUpWords } from './settingUpWords'
import CloudLock from '../base/CloudLock.vue'
import BrandArt, { type BrandArtName } from '../base/BrandArt.vue'
import ProjectCover from '../base/ProjectCover.vue'
import TextFilters from '../base/TextFilters.vue'
import HomeSelection from './HomeSelection.vue'
import JoinSeriesDialog from './JoinSeriesDialog.vue'
import ProjectMenu from './ProjectMenu.vue'
import SeriesMenu from './SeriesMenu.vue'
import { places, play, seriesOutline, type Piece } from './seriesSpread'
import {
  flyIn,
  flyOff,
  heronPose,
  settleHeron,
  spotOf,
  type HeronHome,
  type Landing,
} from './heronTakeoff'
import { useBackend } from '../../backend/types'
import { useShelfStore } from '../../stores/shelf'
import { useOfflineStore } from '../../stores/offline'
import { useWorkspaceStore } from '../../stores/workspace'
import { useBookOpen } from '../../composables/useBookOpen'
import { usePlatform } from '../../platform'
import type { HomeProject } from '../../composables/useHome'
import { fromPointer } from '../../uiZoom'

// Home, Projects: plain covers with the title, storage and words under them. A series is a stack of
// covers that unfolds into its books (below, Series). The first card is a blank book that starts a
// new project. Several projects can be
// selected and removed at once (below, Selecting).
const onboarding = useOnboardingStore()
const props = defineProps<{
  items: HomeProject[]
  /** The title page is open: the heron has flown to it. */
  away?: boolean
}>()
const emit = defineEmits<{ new: [from: DOMRect | undefined] }>()

// The New project card: the heron is brushed in when Home opens, dips its beak (with ripples) while
// the card is hovered or focused, and on click crouches, opens its wings and flies off from the pose
// it holds (heronTakeoff.ts) as the cover grows into the title page. When the page closes without a
// new book, the page's own heron comes home: it steps off the title's rule and comes down to the
// water as the page closes under it (flyIn), and the card's heron goes on from the pose it lands
// in. Back without the page's heron, it flies in over the cover's top left corner. Coming near and
// going away are never a cut: the heron first eases from the pose it holds back to standing
// (settleHeron), and the water and the plus fade.
const motion = usePreferredReducedMotion()
const near = ref(false)
const flying = ref(false)
/** Landing on the card: drawn over everything, in a window that follows the paper (flyIn). */
const homing = ref(false)
/** The feet have met the water: it rings once. */
const touched = ref(false)
/** Just landed: the heron keeps the page's ink for a frame, then cools to the card's. */
const landed = ref(false)
/** Stopped in the air by a click: it fades as the page grows from the cover. */
const fading = ref(false)
let landing: Landing | undefined
/** The pointer or focus is on the card; `near` follows it once the heron stands again. */
const wanted = ref(false)
/** The heron eases back to standing before it changes drawing. */
const settling = ref(false)
/** A fresh drawing after a settle, its loop starting again from standing. */
const artKey = ref(0)
let settleTimer: number | undefined
let stopSettle: (() => void) | undefined
const SETTLE = { leave: 0.7, enter: 0.25 }
function approach(on: boolean) {
  wanted.value = on
  if (flying.value || props.away || homing.value) return
  // Already settling: the colours follow at once, the drawing once the heron stands.
  if (settling.value || on === near.value) {
    near.value = on
    return
  }
  const svg = standing.value?.querySelector('svg')
  if (!svg || motion.value === 'reduce') {
    near.value = on
    return
  }
  // Leaving: the ripples and the plus fade while the heron lifts its beak back up. Coming near: a
  // quick settle, in case the idle heron was turning its head.
  const dur = on ? SETTLE.enter : SETTLE.leave
  settling.value = true
  near.value = on
  stopSettle = settleHeron(svg, dur)
  settleTimer = window.setTimeout(() => {
    settling.value = false
    artKey.value++
    near.value = wanted.value
  }, dur * 1000)
}
const blank = ref<HTMLElement>()
const standing = ref<HTMLElement>()
const flyer = ref<HTMLElement>()
const homer = ref<HTMLElement>()
const homeWin = ref<HTMLElement>()
let timers: number[] = []
const cover = () => blank.value?.getBoundingClientRect()
async function startNew() {
  if (flying.value || props.away) return
  // Still landing. Down already: it takes off again from where it stands. Still in the air: it
  // is already up, so the page opens at once and the heron goes into it.
  let held: string[] | undefined
  if (homing.value) {
    const run = landing
    const down = run?.down()
    landing = undefined
    held = run?.stop()
    homing.value = false
    touched.value = false
    if (!down) {
      fading.value = true
      timers.push(window.setTimeout(() => (fading.value = false), 200))
      return emit('new', cover())
    }
  }
  clearTimeout(settleTimer)
  stopSettle?.()
  settling.value = false
  const from = standing.value?.querySelector('svg')
  if (motion.value === 'reduce' || !from) return emit('new', cover())
  const pose = held ?? heronPose(from)
  flying.value = true
  await nextTick()
  const fly = flyer.value
  const svg = fly?.querySelector('svg')
  const card = blank.value?.getBoundingClientRect()
  if (fly && svg && card) {
    // Up out of the water and away over the cover's top right corner. The cover clips it.
    fly.style.transform = 'none'
    const l = fly.getBoundingClientRect()
    void flyOff(svg, fly, pose, {
      to: { x: (card.right - l.left) * 1.6, y: -(l.bottom - card.top) * 1.3 },
      far: 0.6,
    })
  }
  // The take-off (heronTakeoff.ts, flyOff) crouches, leaves the water at about 460 ms and
  // crosses the cover's top edge at about 1 s: the title page grows out of the cover then, so it
  // opens on the bird already in the air, and the heron that lands on the page reads as the same
  // one coming round.
  timers = [
    window.setTimeout(() => emit('new', cover()), OPEN_AT),
    window.setTimeout(() => (flying.value = false), FLIGHT),
  ]
}
const FLIGHT = 1900
const OPEN_AT = 1100
/**
 * The heron lands on the card: the page's own, handed over as the page closes (`from`), or, with
 * none, flying in. False when it cannot (reduced motion, the card off screen): it just stands.
 */
function land(from?: HeronHome): boolean {
  if (motion.value === 'reduce') return false
  const el = homer.value
  const win = homeWin.value
  const svg = el?.querySelector('svg')
  const stand = standing.value
  const standSvg = stand?.querySelector('svg')
  const card = blank.value?.getBoundingClientRect()
  if (!el || !win || !svg || !stand || !standSvg || !card) return false
  if (!from) {
    // Not under a dialog (the import one), and not where no one sees it.
    if (document.querySelector('[role="dialog"][data-state="open"]')) return false
    if (card.bottom < 0 || card.top > window.innerHeight) return false
  }
  landing?.stop()
  // The page opened while the take-off was still flying under it: that flight is over.
  flying.value = false
  homing.value = true
  touched.value = false
  const run = flyIn(svg, el, win, {
    from,
    to: { at: spotOf(stand, standSvg), on: card },
    paper: from?.paper ?? (() => card),
    onTouch: () => (touched.value = true),
  })
  landing = run
  void run.done.then((ok) => ok && landing === run && arrive())
  return true
}
/** Down and standing: the card's own heron takes over, from the drawing the landing ended on. */
function arrive() {
  landing = undefined
  landed.value = true
  homing.value = false
  artKey.value++
  near.value = wanted.value
  // A frame in the page's ink, then it cools to the card's (the heron's own transition).
  requestAnimationFrame(() => requestAnimationFrame(() => (landed.value = false)))
  timers.push(window.setTimeout(() => (touched.value = false), 1200))
}
defineExpose({ land })
watch(
  () => props.away,
  (away, was) => {
    // The page opens while the heron is still flying: it finishes its flight under the page.
    if (away || !was || motion.value === 'reduce') return
    flying.value = false
    // The page's heron is already on its way down.
    if (homing.value) return
    // Back without it (from a later step, or the template dialog): it comes flying in.
    void nextTick(() => land())
  },
)
// While settling, the drawing being settled stays until the heron stands.
let drawn: BrandArtName = 'heron-empty'
const heronName = computed(() => {
  if (!settling.value) drawn = near.value ? 'heron-waiting' : 'heron-empty'
  return drawn
})
onBeforeUnmount(() => {
  landing?.stop()
  timers.forEach((t) => clearTimeout(t))
  clearTimeout(settleTimer)
  stopSettle?.()
})
const { t, n } = useI18n()
const router = useRouter()
const filter = ref<'all' | 'fiction' | 'nonFiction' | 'carnets'>('all')

const fiction = (p: HomeProject) => p.summary.type === 'novel' || p.summary.type === 'short-stories'
/** Which of Home's filters a project is under: a Carnet is neither fiction nor non-fiction. */
const shelfOf = (p: HomeProject) =>
  p.summary.type === 'carnet' ? 'carnets' : fiction(p) ? 'fiction' : 'nonFiction'
/** Carnets get their filter only once there is one on the shelf. */
const filters = computed(() =>
  props.items.some((p) => p.summary.type === 'carnet')
    ? (['all', 'fiction', 'nonFiction', 'carnets'] as const)
    : (['all', 'fiction', 'nonFiction'] as const),
)
// The books pinned to the top come first (the one pinned last at the top), then the others as they
// came, last changed first. A series with a pinned book comes up with it.
const shelf = useShelfStore()
const shown = computed(() =>
  shelfOrder(
    props.items.filter((p) => filter.value === 'all' || shelfOf(p) === filter.value),
    (p) => p.summary.id,
    shelf.shelf,
  ),
)

// Rename in place: from the book's menu, a double-click on its title, or F2 on its cover. The title
// becomes a field; Enter or leaving it keeps the new title, Esc keeps the old.
const workspace = useWorkspaceStore()
const renaming = ref<string | null>(null)
const draft = ref('')
const renameFailed = ref<string | null>(null)
/** New titles on their way to their books, shown on the cards meanwhile. */
const retitled = ref<Record<string, string>>({})
const mayRename = (p: HomeProject) =>
  !p.summary.locked && (p.summary.sharedBy === undefined || p.summary.role === 'coauthor')
function startRename(p: HomeProject) {
  if (!mayRename(p) || selecting.value) return
  renameFailed.value = null
  draft.value = p.summary.title
  renaming.value = p.summary.id
  void nextTick(() => {
    const el = gridEl.value?.querySelector<HTMLInputElement>('input.rename')
    el?.focus()
    el?.select()
  })
}
async function endRename(p: HomeProject, keep: boolean) {
  if (renaming.value !== p.summary.id) return
  renaming.value = null
  const title = draft.value.trim()
  const id = p.summary.id
  // Back to the cover, as a dialog gives the focus back to what opened it.
  void nextTick(() =>
    gridEl.value
      ?.querySelector<HTMLElement>(`.cover-btn[data-project="${CSS.escape(id)}"]`)
      ?.focus(),
  )
  if (!keep || !title || title === p.summary.title) return
  // The card says the new title at once: a Shiro Cloud book not open here is fetched whole before
  // its project file takes it, which can take a while for a long book.
  retitled.value = { ...retitled.value, [id]: title }
  try {
    // Nothing to change after all (the book already has it): the card goes back to its title.
    if (!(await workspace.retitle(id, title))) forget(id)
  } catch {
    forget(id)
    renameFailed.value = id
  }
}
function forget(id: string) {
  const rest = { ...retitled.value }
  delete rest[id]
  retitled.value = rest
}
// Once Home lists the book by its new title, the card no longer needs it from here.
watch(
  () => props.items,
  (items) => {
    for (const p of items)
      if (retitled.value[p.summary.id] === p.summary.title) forget(p.summary.id)
  },
)

type Shelf =
  { kind: 'series'; name: string; books: HomeProject[] } | { kind: 'book'; book: HomeProject }
const shelves = computed<Shelf[]>(() => {
  const out: Shelf[] = []
  for (const p of shown.value) {
    const s = p.summary.series
    if (!s) {
      out.push({ kind: 'book', book: p })
      continue
    }
    const shelf = out.find(
      (x): x is Extract<Shelf, { kind: 'series' }> => x.kind === 'series' && x.name === s.name,
    )
    if (shelf) shelf.books.push(p)
    else out.push({ kind: 'series', name: s.name, books: [p] })
  }
  for (const s of out)
    if (s.kind === 'series')
      s.books.sort((a, b) => (a.summary.series?.index ?? 0) - (b.summary.series?.index ?? 0))
  return out
})
const storage = (p: HomeProject) =>
  p.summary.sharedBy !== undefined
    ? 'shared'
    : p.summary.e2e
      ? 'sealed'
      : (p.summary.storage as 'local' | 'cloud')
const STORAGE_ICON = { local: Laptop, cloud: Cloud, shared: Users, sealed: CloudLock }
// An end-to-end encrypted book on a locked device (docs/sync/e2e.md): its own title comes with
// the key, so the card says what it is and that it opens once unlocked.
const encryption = useEncryptionStore()
const titleOf = (p: HomeProject) =>
  p.summary.locked
    ? t('encryption.locked.title')
    : (retitled.value[p.summary.id] ?? p.summary.title)
// A book opens from its cover (useBookOpen): it swings open and its page grows into Write.
const { opening, open: openBook, back } = useBookOpen()
// Offline, a cloud book with no copy on this device stays on the desk, faded with a cloud mark:
// a tap says it needs a connection, in place, and goes nowhere.
const offline = useOfflineStore()
const farNote = ref<string | null>(null)
let farTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => offline.online,
  (on) => on && (farNote.value = null),
)
const onDeviceCount = computed(
  () =>
    props.items.filter((p) => p.summary.storage === 'cloud' && offline.onDevice(p.summary.id))
      .length,
)
const anyCloud = computed(() => props.items.some((p) => p.summary.storage === 'cloud'))
const open = async (p: HomeProject, cover?: EventTarget | null) => {
  if (offline.far(p.summary)) {
    farNote.value = p.summary.id
    clearTimeout(farTimer)
    farTimer = setTimeout(() => (farNote.value = null), 4000)
    return
  }
  const el = cover instanceof HTMLElement ? cover : undefined
  // A locked book asks for the passphrase here, before its cover moves.
  if (p.summary.locked && !(await encryption.ready())) return
  return openBook(p.summary.id, el, () =>
    router.push({ name: 'lens', params: { projectId: p.summary.id, lens: lensOf(p) } }),
  )
}
/** A book being set up opens on its Board, its steps over it (docs/start-with-ai, "Coming back"). */
const lensOf = (p: HomeProject) => (p.summary.settingUp ? 'board' : 'write')
// In the browser a cover is a link to the book as well (still a button to assistive technology):
// Cmd or Ctrl click and a middle click open the book in another tab, as any link does (a
// right-click still opens the book's own menu). The desktop app has no tabs to open it in, so
// there Cmd and Ctrl select.
const web = usePlatform().kind === 'web'
const hrefOf = (p: HomeProject) =>
  web
    ? router.resolve({ name: 'lens', params: { projectId: p.summary.id, lens: lensOf(p) } }).href
    : undefined
/** A click the browser takes for itself: a link opened in a new tab or window. */
const newTab = (e: MouseEvent) => web && (e.metaKey || e.ctrlKey)
const coverState = (p: HomeProject) => ({
  opening: opening.value === p.summary.id,
  closing: back.value === p.summary.id,
})
/** A book's card, alone on the desk or in an unfolded series. */
const [DefineBook, ReuseBook] = createReusableTemplate<{ book: HomeProject; k?: number }>()

// Series: folded, a series takes one card's room however many books it has. It shows its first
// STACK covers in a stack, the rest as a count on it, and near, it fans out a little from the foot,
// within its own room. A click on it, or on the chevron by its name, unfolds it: its books spread
// out on the desk from where the stack lay, as ordinary cards in reading order, each opening,
// selecting and taking its menu like any book. The first book takes the stack's own place and the
// others follow it in the desk's cells, wrapping to the next row like words, so nothing before the
// series moves; the covers fly from the stack to their places, and the cards after it slide along
// (seriesSpread.ts). An outline drawn behind the books keeps them together, with the series' name,
// its count and Fold on its top edge. Folded, it has its own menu (SeriesMenu) on its "…" and on a
// right-click on the stack: show its books, carry on with the one last written in, select them
// all. While selecting, the stack selects the series instead, and only the chevron unfolds it
// (otherwise it repeats the stack's click, for the pointer alone). Fold gathers the covers back
// into the stack. Which series are unfolded is kept, so a book opened from one comes back to it.
const STACK = 3
const unfolded = useLocalStorage<string[]>('shiro.home.unfolded', [])
const isUnfolded = (name: string) => unfolded.value.includes(name)
/** The stack's covers: each one's place from front (0) to back (1). */
const leaves = (books: HomeProject[]) => {
  const shown = books.slice(0, STACK)
  const last = Math.max(shown.length - 1, 1)
  return shown.map((b, i) => ({ book: b, t: i / last, z: shown.length - i }))
}
const seriesWords = (books: HomeProject[]) =>
  t('home.seriesLine', {
    n: books.length,
    words: n(
      books.reduce((w, b) => w + b.summary.words, 0),
      'count',
    ),
  })
/** The series' book last written in, for its menu's Continue. */
const latest = (books: HomeProject[]) =>
  books.reduce((a, b) => (b.summary.updatedAt > a.summary.updatedAt ? b : a))
/** The desk: the grid of covers. */
const gridEl = ref<HTMLElement>()
const byName = (name: string) => `[data-series-name="${CSS.escape(name)}"]`
const flipKey = (p: HomeProject) => `b:${p.summary.id}`
/** Where the cards are now, to play them from, unless motion is reduced. */
const before = () => (motion.value === 'reduce' || !gridEl.value ? undefined : places(gridEl.value))
async function unfold(name: string) {
  const was = before()
  const books = shelves.value.find((s) => s.kind === 'series' && s.name === name)
  const order = books?.kind === 'series' ? books.books.map(flipKey) : []
  // A book the stack did not show comes out from behind its back cover.
  const back = was?.get(order[Math.min(STACK, order.length) - 1] ?? '')
  if (!isUnfolded(name)) unfolded.value = [...unfolded.value, name]
  await nextTick()
  measure()
  if (was && gridEl.value)
    play(gridEl.value, was, {
      from: (key) => (back && order.includes(key) ? { at: back, fade: true } : undefined),
      lift: (el) => (order.includes(el.dataset.flip!) ? el : undefined),
      delay: (key) => Math.max(order.indexOf(key), 0) * 30,
    })
  gridEl.value?.querySelector<HTMLElement>(`.band${byName(name)} .cover-btn`)?.focus()
}
async function fold(name: string) {
  const was = before()
  unfolded.value = unfolded.value.filter((x) => x !== name)
  await nextTick()
  measure()
  // The covers fly back into the stack over the cards around it.
  if (was && gridEl.value)
    play(gridEl.value, was, {
      lift: (el) => (el.classList.contains('leaf') ? el.closest<HTMLElement>('.item') : undefined),
    })
  gridEl.value?.querySelector<HTMLElement>(`.stack${byName(name)}`)?.focus()
}

// The outline of each unfolded series, from where its cards are in the grid. It stands off them by
// a little less than half the gap, so two series side by side keep apart. The name sits on its top
// edge, after the first book's ribbon and short of the next book's, so a ribbon never peeks
// through it.
const LEGEND_AT = 40
const outlines = ref<Record<string, { paths: Piece[]; x: number; y: number; max: number }>>({})
function measure() {
  const grid = gridEl.value
  if (!grid) return
  const css = getComputedStyle(grid)
  const colGap = parseFloat(css.columnGap) || 0
  const rowGap = parseFloat(css.rowGap) || 0
  const track = parseFloat(css.gridTemplateColumns) || 0
  const out: typeof outlines.value = {}
  for (const band of grid.querySelectorAll<HTMLElement>('.band[data-series-name]')) {
    const cards = [...band.querySelectorAll<HTMLElement>(':scope > .item')].map((el) => ({
      left: el.offsetLeft,
      top: el.offsetTop,
      width: el.offsetWidth,
      height: el.offsetHeight,
    }))
    const first = cards[0]
    if (!first) continue
    const { paths, top } = seriesOutline(cards, {
      padX: colGap / 2 - 2,
      padY: rowGap / 2 - 2,
      radius: 14,
    })
    const x = first.left + LEGEND_AT
    // Alone on its row, the first book leaves the name the rest of it.
    const next = cards[1] && cards[1].top === first.top
    // On a phone's shelf (no grid tracks) the band runs on in one row: the name has all of it.
    const last = cards[cards.length - 1]!
    const room = !track
      ? last.left + last.width - x
      : next
        ? track + colGap + 8 - LEGEND_AT
        : grid.clientWidth - x
    out[band.dataset.seriesName!] = { paths, x, y: top, max: Math.max(room, 64) }
  }
  outlines.value = out
}
useResizeObserver(gridEl, () => measure())
watch([shelves, unfolded], () => measure(), { flush: 'post' })
onMounted(measure)

// Selecting: every cover keeps a ribbon marker tucked in its pages. Under the pointer its tail peeks
// over the top edge, and a click on it starts selecting with that book; a selected book's ribbon
// stands up in ink. Select in a project's menu (a long press on a touch screen) starts it too, and
// so does a click on a cover with Cmd (Ctrl off a Mac) or Shift held, Cmd A on Home, or a box dragged
// across the desk (below). There is no Select button: the ribbon is where the book is marked. While
// selecting, a click on a cover selects it or not instead of opening it, Shift selects every cover
// between it and the last one clicked, and the bar at the foot (HomeSelection) acts on all of them.
// A folded series selects as one: its stack, by its front cover's ribbon, and its name select all
// its books at once (the ribbon stands for all, halfway for some); unfolded, each of its books has
// its own ribbon too. Done or Esc ends it; a click on the desk between the covers
// keeps it, so a long selection is not lost to a stray click. A filter that hides selected projects
// keeps them selected, and the bar says how many are hidden, but what it does reaches only those on
// screen; a project that leaves the list unselects it.
const selecting = ref(false)
const selected = ref(new Set<string>())
let anchor: string | undefined
/** The projects in the order they show, a series' books in theirs. */
const order = computed(() =>
  shelves.value.flatMap((s) => (s.kind === 'series' ? s.books : [s.book])),
)
const selectedProjects = computed(() =>
  order.value.filter((p) => selected.value.has(p.summary.id)).map((p) => p.summary),
)
/** Selected, but hidden by the filter: they come back when it shows them again. */
const hiddenCount = computed(() => selected.value.size - selectedProjects.value.length)
/**
 * The selection in the order the writer clicked it (a Set keeps its insertion order; ranges and
 * Select all add in display order): Make a series and Add to a series number the books by it.
 */
const pickedOrder = computed(() => {
  const byId = new Map(order.value.map((p) => [p.summary.id, p.summary]))
  return [...selected.value].map((id) => byId.get(id)).filter((p) => !!p)
})
/** The series on Home, for Add to a series. */
const homeSeries = computed(() =>
  shelves.value
    .filter((s): s is Extract<Shelf, { kind: 'series' }> => s.kind === 'series')
    // A series is all on this device or all on Shiro Cloud, and the writer's own to add to.
    .filter((s) => s.books.every((b) => b.summary.storage === s.books[0]!.summary.storage))
    .filter((s) => s.books.every((b) => b.summary.sharedBy === undefined))
    .map((s) => ({
      name: s.name,
      member: s.books[0]!.summary.id,
      books: s.books[0]!.summary.series?.total ?? s.books.length,
      storage: s.books[0]!.summary.storage,
    })),
)
const isSelected = (p: HomeProject) => selected.value.has(p.summary.id)
function startSelect(id?: string) {
  selecting.value = true
  if (id && !selected.value.has(id)) toggle(id)
}
function stopSelect() {
  selecting.value = false
  selected.value = new Set()
  anchor = undefined
}
function toggle(id: string) {
  const next = new Set(selected.value)
  if (!next.delete(id)) next.add(id)
  selected.value = next
  anchor = id
}
function selectRange(id: string) {
  const ids = order.value.map((p) => p.summary.id)
  const from = anchor ? ids.indexOf(anchor) : -1
  if (from < 0) return toggle(id)
  const to = ids.indexOf(id)
  const next = new Set(selected.value)
  for (const x of ids.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(x)
  selected.value = next
}
/** Every project on screen joins the selection; those the filter hides stay as they were. */
const selectAll = () =>
  (selected.value = new Set([...selected.value, ...order.value.map((p) => p.summary.id)]))
const seriesState = (books: HomeProject[]) => {
  const on = books.filter(isSelected).length
  return on === books.length ? 'all' : on ? 'some' : 'none'
}
/** A click on a series' name: its books all join the selection, or all leave it if they were in. */
function pickSeries(books: HomeProject[], e: MouseEvent) {
  const last = books[books.length - 1]!.summary.id
  if (e.shiftKey) selectRange(last)
  const next = new Set(selected.value)
  const leave = !e.shiftKey && seriesState(books) === 'all'
  for (const x of books) {
    if (leave) next.delete(x.summary.id)
    else next.add(x.summary.id)
  }
  selected.value = next
  anchor = last
}
/** Select in a series' menu: selecting starts with all its books in, those already in staying. */
function selectSeries(books: HomeProject[]) {
  selecting.value = true
  selected.value = new Set([...selected.value, ...books.map((b) => b.summary.id)])
  anchor = books[books.length - 1]!.summary.id
}
/** A click on a folded series: select all its books as a cover would one, else unfold it. */
function pickStack(name: string, books: HomeProject[], e: MouseEvent) {
  const onRibbon = e.target instanceof Element && e.target.closest('.ribbon')
  if (onRibbon || selecting.value || e.shiftKey || (!web && (e.metaKey || e.ctrlKey))) {
    selecting.value = true
    return pickSeries(books, e)
  }
  void unfold(name)
}
/** A click on a cover: select while selecting, on its ribbon or with a modifier, else open. */
function pick(p: HomeProject, e: MouseEvent, el = e.currentTarget) {
  const id = p.summary.id
  const onRibbon = e.target instanceof Element && e.target.closest('.ribbon')
  // On the web, Cmd or Ctrl opens the book in a new tab: the browser follows the cover's link.
  if (newTab(e) && !onRibbon) return
  e.preventDefault()
  if (onRibbon) {
    selecting.value = true
    return toggle(id)
  }
  if (e.shiftKey) {
    selecting.value = true
    return selectRange(id)
  }
  if (selecting.value || e.metaKey || e.ctrlKey) {
    selecting.value = true
    return toggle(id)
  }
  open(p, el)
}
/** Space presses a cover as it does a button: on the web, where the cover is a link, by hand. */
function space(p: HomeProject, e: KeyboardEvent) {
  if (!web || e.repeat) return
  e.preventDefault()
  pick(p, new MouseEvent('click', { shiftKey: e.shiftKey }), e.currentTarget)
}
watch(
  () => props.items.map((p) => p.summary.id),
  (listed) => {
    const ids = new Set(listed)
    if ([...selected.value].some((id) => !ids.has(id)))
      selected.value = new Set([...selected.value].filter((id) => ids.has(id)))
  },
)
const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (e.defaultPrevented || editable(e.target) || props.away) return
  // A dialog or a menu takes its own keys.
  if (document.querySelector(':is([role="dialog"], [role="menu"]):not([data-state="closed"])'))
    return
  const all = (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'a'
  if (!selecting.value) {
    // Cmd A on Home, with nothing else focused that selects text, selects every project shown.
    if (!all || !order.value.length || window.getSelection()?.toString()) return
    e.preventDefault()
    selecting.value = true
    return selectAll()
  }
  if (e.key === 'Escape') stopSelect()
  else if (all) {
    e.preventDefault()
    selectAll()
  }
})

// Drag a box: pressed on the desk between the covers and dragged, the mouse draws a box, and every
// cover it touches is selected (with Shift, Cmd or Ctrl, added to what was). Selecting starts with
// it; a press without a drag does nothing. Covers, buttons and menus keep their own press, and so
// do titles, which a double-click renames.
const box = ref<{ left: number; top: number; width: number; height: number } | null>(null)
let boxFrom: { x: number; y: number; base: Set<string> } | null = null
function boxDown(e: PointerEvent) {
  if (e.button !== 0 || e.pointerType !== 'mouse' || !(e.target instanceof Element)) return
  if (e.target.closest('button, a, input, [draggable="true"], .title .name')) return
  const keep = e.shiftKey || e.metaKey || e.ctrlKey
  boxFrom = { x: e.clientX, y: e.clientY, base: keep ? new Set(selected.value) : new Set() }
  gridEl.value?.setPointerCapture(e.pointerId)
}
function boxMove(e: PointerEvent) {
  if (!boxFrom || !gridEl.value) return
  const dx = e.clientX - boxFrom.x
  const dy = e.clientY - boxFrom.y
  if (!box.value && Math.hypot(dx, dy) < 5) return
  const r = {
    left: Math.min(e.clientX, boxFrom.x),
    top: Math.min(e.clientY, boxFrom.y),
    width: Math.abs(dx),
    height: Math.abs(dy),
  }
  // Drawn in the page's own pixels; `r` stays as the pointer gave it, to meet the covers' boxes.
  box.value = {
    left: fromPointer(r.left),
    top: fromPointer(r.top),
    width: fromPointer(r.width),
    height: fromPointer(r.height),
  }
  selecting.value = true
  const next = new Set(boxFrom.base)
  const hit = (el: HTMLElement) => {
    const c = el.getBoundingClientRect()
    return (
      c.right > r.left && c.left < r.left + r.width && c.bottom > r.top && c.top < r.top + r.height
    )
  }
  for (const el of gridEl.value.querySelectorAll<HTMLElement>('[data-project]'))
    if (hit(el)) next.add(el.dataset.project!)
  // A folded series is selected whole.
  for (const el of gridEl.value.querySelectorAll<HTMLElement>('.stack[data-series-name]')) {
    if (!hit(el)) continue
    const shelf = shelves.value.find((s) => s.kind === 'series' && s.name === el.dataset.seriesName)
    if (shelf?.kind === 'series') for (const b of shelf.books) next.add(b.summary.id)
  }
  selected.value = next
}
function boxUp(e: PointerEvent) {
  if (gridEl.value?.hasPointerCapture(e.pointerId)) gridEl.value.releasePointerCapture(e.pointerId)
  boxFrom = null
  box.value = null
}

// Dragging a book onto another makes a series of the two, the book dropped on first; onto a series'
// stack, it joins the end of that series. Both open the same review as the bar's Make a series and
// Add to a series (JoinSeriesDialog). Only the writer's own standalone books can be dragged and
// taken, onto books and series where they are (this computer or Shiro Cloud), as there; while selecting, a selected book carries the rest of the selection with it, in
// the order it was clicked. The bar does the same by keyboard.
const backend = useBackend()
const MIME = 'application/x-shiro-books'
const canJoin = computed(() => !!backend.joinSeries && !!backend.startSeries)
const joinable = (p: ProjectSummary) =>
  canJoin.value && !p.series && !p.e2e && p.sharedBy === undefined
/** The same place for the dragged books and where they land (docs/series/cloud.md 3). */
const sameStorage = (where: string) => !!dragging.value?.every((b) => b.storage === where)
/** The books being dragged, while a drag from a cover is on. */
const dragging = ref<ProjectSummary[] | null>(null)
/** Where they would land: a book's id, or a series' name. */
const dropOn = ref<{ book: string } | { series: string } | null>(null)
const draggingId = (id: string) => !!dragging.value?.some((p) => p.id === id)
function dragStart(p: HomeProject, e: DragEvent) {
  const group =
    selecting.value && isSelected(p)
      ? pickedOrder.value.filter(joinable)
      : [p.summary].filter(joinable)
  if (!group.length || !e.dataTransfer) return e.preventDefault()
  dragging.value = group
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData(MIME, group.map((b) => b.id).join('\n'))
}
function dragEnd() {
  dragging.value = null
  dropOn.value = null
}
/** Whether the dragged books can land here: never on one of themselves. */
function takes(target: { book: HomeProject } | { series: string }) {
  if (!dragging.value) return false
  if ('series' in target)
    return homeSeries.value.some(
      (s) => s.name === target.series && sameStorage(s.storage ?? 'local'),
    )
  return (
    joinable(target.book.summary) &&
    sameStorage(target.book.summary.storage) &&
    !draggingId(target.book.summary.id)
  )
}
function dragOver(target: { book: HomeProject } | { series: string }, e: DragEvent) {
  if (!takes(target)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  dropOn.value = 'series' in target ? { series: target.series } : { book: target.book.summary.id }
}
function dragLeave(e: DragEvent) {
  const to = e.relatedTarget
  if (to instanceof Node && (e.currentTarget as Node).contains(to)) return
  dropOn.value = null
}
const dropTarget = (key: { book: string } | { series: string }) =>
  !!dropOn.value &&
  ('book' in key
    ? 'book' in dropOn.value && dropOn.value.book === key.book
    : 'series' in dropOn.value && dropOn.value.series === key.series)
/** What a drop opens: the join dialog, with its books and where they go. */
const dropJoin = ref<{ mode: 'make' | 'add'; books: ProjectSummary[]; series?: string } | null>(
  null,
)
const dropOpen = computed({
  get: () => !!dropJoin.value,
  set: (on: boolean) => {
    if (!on) dropJoin.value = null
  },
})
function drop(target: { book: HomeProject } | { series: string }, e: DragEvent) {
  const books = dragging.value
  if (!books || !takes(target)) return dragEnd()
  e.preventDefault()
  if ('series' in target) {
    const member = homeSeries.value.find((s) => s.name === target.series)!.member
    dropJoin.value = { mode: 'add', books, series: member }
  } else dropJoin.value = { mode: 'make', books: [target.book.summary, ...books] }
  dragEnd()
}
</script>

<template>
  <section class="projects">
    <DefineBook v-slot="{ book: b, k }">
      <div
        class="item"
        :class="{ far: offline.far(b.summary) }"
        :data-flip="flipKey(b)"
        :data-sample="onboarding.isSample(b.summary.id) || undefined"
        :style="k === undefined ? undefined : { '--k': k }"
        @dragover="dragOver({ book: b }, $event)"
        @dragleave="dragLeave"
        @drop="drop({ book: b }, $event)"
      >
        <ProjectMenu
          context
          :project="b.summary"
          @open="open(b)"
          @select="startSelect(b.summary.id)"
          @rename="startRename(b)"
        >
          <component
            :is="web ? 'a' : 'button'"
            :type="web ? undefined : 'button'"
            :href="hrefOf(b)"
            :role="web ? 'button' : undefined"
            class="cover-btn"
            :class="{
              picked: isSelected(b),
              drop: dropTarget({ book: b.summary.id }),
              lifted: draggingId(b.summary.id),
            }"
            :draggable="joinable(b.summary) ? 'true' : undefined"
            :data-project="b.summary.id"
            :aria-label="t(selecting ? 'home.select.label' : 'home.open', { title: titleOf(b) })"
            :aria-pressed="selecting ? isSelected(b) : undefined"
            @click="pick(b, $event)"
            @keydown.space="space(b, $event)"
            @keydown.f2.prevent="startRename(b)"
            @dragstart="dragStart(b, $event)"
            @dragend="dragEnd"
          >
            <ProjectCover :project="b.summary" :width="132" v-bind="coverState(b)" />
            <span class="ribbon" :title="t('home.select.start')" aria-hidden="true" />
            <span v-if="dropTarget({ book: b.summary.id })" class="drop-hint" aria-hidden="true">{{
              t('home.drop.make')
            }}</span>
          </component>
        </ProjectMenu>
        <div class="title">
          <input
            v-if="renaming === b.summary.id"
            v-model="draft"
            class="rename"
            :aria-label="t('home.menu.renameLabel', { title: b.summary.title })"
            maxlength="200"
            data-testid="project-rename-field"
            @keydown.enter.prevent="endRename(b, true)"
            @keydown.esc.prevent.stop="endRename(b, false)"
            @blur="endRename(b, true)"
          />
          <template v-else>
            <Pin
              v-if="shelf.isPinned(b.summary.id)"
              class="pinned"
              :size="13"
              :stroke-width="1.8"
              :aria-label="t('home.pinned')"
              role="img"
              data-testid="project-pinned"
            />
            <b
              class="name"
              :title="mayRename(b) ? t('home.renameHint', { title: titleOf(b) }) : titleOf(b)"
              @dblclick="startRename(b)"
              >{{ titleOf(b) }}</b
            >
          </template>
          <ProjectMenu
            :project="b.summary"
            @open="open(b)"
            @select="startSelect(b.summary.id)"
            @rename="startRename(b)"
          />
          <p v-if="renameFailed === b.summary.id" class="failed" role="alert">
            {{ t('home.menu.failed') }}
          </p>
        </div>
        <p
          v-if="farNote === b.summary.id && offline.far(b.summary)"
          class="far-note"
          role="status"
          data-testid="far-note"
        >
          {{ t('offline.home.farNote') }}
        </p>
        <span v-if="offline.far(b.summary)" class="meta far-meta" data-testid="far-meta">
          <CloudOff :size="13" :stroke-width="1.8" aria-hidden="true" />{{ t('offline.needs') }}
        </span>
        <span v-else class="meta">
          <span class="tip" role="img" :aria-label="t(`home.storage.${storage(b)}`)">
            <component
              :is="STORAGE_ICON[storage(b)]"
              :size="13"
              :stroke-width="1.8"
              aria-hidden="true"
            />
          </span>
          <template v-if="b.summary.locked">{{
            t(encryption.leftOut ? 'encryption.elsewhere.hint' : 'encryption.locked.hint')
          }}</template>
          <span v-else-if="b.summary.settingUp" class="setting-up" data-testid="setting-up">{{
            settingUpWords(b.summary.settingUp, t)
          }}</span>
          <!-- A Carnet counts pages, not words (docs/specs/2026-12-06-carnet.md). -->
          <template v-else-if="b.summary.type === 'carnet'">{{
            b.summary.pages === undefined
              ? t('home.types.carnet')
              : t('home.pagesN', { n: n(b.summary.pages, 'count') }, b.summary.pages)
          }}</template>
          <template v-else>{{
            t('home.wordsN', { n: n(b.summary.words, 'count') }, b.summary.words)
          }}</template>
          <span v-if="onboarding.isSample(b.summary.id)" class="sample" data-testid="sample-tag">{{
            t('home.sample')
          }}</span>
        </span>
      </div>
    </DefineBook>
    <div class="head">
      <h2 class="t-section-title">
        {{ t('home.projects') }}
        <span v-if="items.length" class="count">{{ n(items.length, 'count') }}</span>
      </h2>
      <!-- No book yet: nothing to count or filter, only the blank book. -->
      <div v-if="items.length || $slots.actions" class="tools">
        <TextFilters
          v-if="items.length"
          v-model="filter"
          :label="t('home.projects')"
          apart="all"
          :options="
            filters.map((f) => ({
              id: f,
              label: t(`home.filter.${f}`),
            }))
          "
        />
        <!-- The filters only show; New makes: a hairline keeps them apart (2026-12-03). -->
        <span v-if="items.length && $slots.actions" class="tools-rule" aria-hidden="true" />
        <slot name="actions" />
      </div>
    </div>
    <p
      v-if="!offline.online && anyCloud"
      class="offline-line"
      role="status"
      data-testid="home-offline-line"
    >
      <CloudOff :size="14" :stroke-width="1.8" aria-hidden="true" />{{
        t(
          offline.reach === 'away' ? 'offline.home.away' : 'offline.home.line',
          { n: n(onDeviceCount, 'count') },
          onDeviceCount,
        )
      }}
    </p>
    <div
      ref="gridEl"
      class="grid"
      :class="{ selecting }"
      @pointerdown="boxDown"
      @pointermove="boxMove"
      @pointerup="boxUp"
      @pointercancel="boxUp"
    >
      <div class="item">
        <button
          type="button"
          class="cover-btn new"
          :class="{ near, settling, flying, away, homing, touched, landed }"
          :aria-label="t('home.newProject')"
          data-testid="new-project-card"
          @click="startNew"
          @mouseenter="approach(true)"
          @mouseleave="approach(false)"
          @focus="approach(true)"
          @blur="approach(false)"
        >
          <span ref="blank" class="blank" aria-hidden="true">
            <span class="plus"><Plus :size="16" :stroke-width="1.8" /></span>
            <span class="ripples"><i /><i /><i /></span>
            <span ref="standing" class="heron">
              <BrandArt :key="artKey" :name="heronName" />
            </span>
            <!-- Always there, hidden, so its drawing is loaded before the first click. -->
            <span ref="flyer" class="heron flyer">
              <BrandArt name="heron-takeoff" />
            </span>
          </span>
        </button>
        <!-- The heron coming home, over the closing page: a window on the paper that clips it. -->
        <Teleport to="body">
          <span
            ref="homeWin"
            class="home-window"
            :class="{ on: homing || fading, fading }"
            aria-hidden="true"
          >
            <span ref="homer" class="homer"><BrandArt name="heron-takeoff" /></span>
          </span>
        </Teleport>
        <b class="name">{{ t('home.newProject') }}</b>
        <span class="meta hint">{{ t('home.newProjectHint') }}</span>
      </div>
      <template v-for="s in shelves" :key="s.kind === 'series' ? `s-${s.name}` : s.book.summary.id">
        <div
          v-if="s.kind === 'series' && isUnfolded(s.name)"
          class="band"
          :data-series-name="s.name"
          :data-testid="`series-${s.name}`"
          role="group"
          :aria-label="s.name"
          @dragover="dragOver({ series: s.name }, $event)"
          @dragleave="dragLeave"
          @drop="drop({ series: s.name }, $event)"
        >
          <svg class="spread" :class="{ drop: dropTarget({ series: s.name }) }" aria-hidden="true">
            <template v-for="(p, i) in outlines[s.name]?.paths ?? []" :key="i">
              <path class="fill" :d="p.fill" />
              <path class="edge" :d="p.edge" />
            </template>
          </svg>
          <div
            v-if="outlines[s.name]"
            class="band-head"
            :class="{ drop: dropTarget({ series: s.name }) }"
            :title="seriesWords(s.books)"
            :style="{
              left: `${outlines[s.name]!.x}px`,
              top: `${outlines[s.name]!.y}px`,
              maxWidth: `${outlines[s.name]!.max}px`,
            }"
          >
            <!-- The count drops out, onto a line that does not show, when the name needs its room. -->
            <span class="band-label">
              <button
                v-if="selecting"
                type="button"
                class="name series-pick"
                :aria-label="t('home.select.label', { title: s.name })"
                :aria-pressed="
                  { all: true, some: 'mixed' as const, none: false }[seriesState(s.books)]
                "
                @click="pickSeries(s.books, $event)"
              >
                <span class="mini" :class="seriesState(s.books)" aria-hidden="true">
                  <Minus v-if="seriesState(s.books) === 'some'" :size="10" :stroke-width="3" />
                  <Check v-else :size="10" :stroke-width="3" />
                </span>
                <span class="series-name">{{ s.name }}</span>
              </button>
              <b v-else class="name">{{ s.name }}</b>
              <span class="meta">{{ seriesWords(s.books) }}</span>
            </span>
            <span v-if="dropTarget({ series: s.name })" class="band-hint" aria-hidden="true">{{
              t('home.drop.add', { name: s.name })
            }}</span>
            <button
              type="button"
              class="fold"
              :aria-label="t('home.series.foldLabel', { name: s.name })"
              :title="t('home.series.fold')"
              aria-expanded="true"
              @click="fold(s.name)"
            >
              <ChevronUp :size="15" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </div>
          <ReuseBook v-for="(b, i) in s.books" :key="b.summary.id" :book="b" :k="i" />
        </div>
        <div
          v-else-if="s.kind === 'series'"
          class="item series"
          :data-flip="`s:${s.name}`"
          :data-testid="`series-${s.name}`"
          @dragover="dragOver({ series: s.name }, $event)"
          @dragleave="dragLeave"
          @drop="drop({ series: s.name }, $event)"
        >
          <SeriesMenu
            context
            :name="s.name"
            :latest="latest(s.books).summary.title"
            @unfold="unfold(s.name)"
            @open="open(latest(s.books))"
            @select="selectSeries(s.books)"
          >
            <button
              type="button"
              class="stack"
              :class="{
                multi: s.books.length > 1,
                picked: seriesState(s.books) === 'all',
                drop: dropTarget({ series: s.name }),
              }"
              :data-series-name="s.name"
              :aria-label="
                t(selecting ? 'home.select.label' : 'home.series.open', {
                  title: s.name,
                  name: s.name,
                })
              "
              :aria-pressed="
                selecting
                  ? { all: true, some: 'mixed' as const, none: false }[seriesState(s.books)]
                  : undefined
              "
              :aria-expanded="selecting ? undefined : false"
              @click="pickStack(s.name, s.books, $event)"
            >
              <span
                v-for="l in leaves(s.books)"
                :key="l.book.summary.id"
                class="leaf"
                :data-flip="flipKey(l.book)"
                :style="{ zIndex: l.z, '--t': l.t }"
              >
                <ProjectCover :project="l.book.summary" :width="132" />
                <span
                  v-if="l.t === 0"
                  class="ribbon"
                  :class="seriesState(s.books)"
                  :title="t('home.select.start')"
                  aria-hidden="true"
                />
              </span>
              <span v-if="s.books.length > STACK" class="more-n" aria-hidden="true"
                >+{{ n(s.books.length - STACK, 'count') }}</span
              >
              <span v-if="dropTarget({ series: s.name })" class="drop-hint" aria-hidden="true">{{
                t('home.drop.add', { name: s.name })
              }}</span>
            </button>
          </SeriesMenu>
          <div class="title">
            <b class="name" :title="s.name">{{ s.name }}</b>
            <button
              type="button"
              class="unfold"
              :aria-label="t('home.series.open', { name: s.name })"
              :title="t('home.series.open', { name: s.name })"
              aria-expanded="false"
              :aria-hidden="selecting ? undefined : 'true'"
              :tabindex="selecting ? undefined : -1"
              @click="unfold(s.name)"
            >
              <ChevronDown :size="15" :stroke-width="1.8" aria-hidden="true" />
            </button>
            <SeriesMenu
              :name="s.name"
              :latest="latest(s.books).summary.title"
              @unfold="unfold(s.name)"
              @open="open(latest(s.books))"
              @select="selectSeries(s.books)"
            />
          </div>
          <span class="meta">{{ seriesWords(s.books) }}</span>
        </div>
        <ReuseBook v-else :book="s.book" />
      </template>
    </div>
    <Teleport to="body">
      <div
        v-if="box"
        class="select-box"
        :style="{
          left: `${box.left}px`,
          top: `${box.top}px`,
          width: `${box.width}px`,
          height: `${box.height}px`,
        }"
        aria-hidden="true"
      />
    </Teleport>
    <HomeSelection
      v-if="selecting"
      :selected="selectedProjects"
      :picked-order="pickedOrder"
      :series="homeSeries"
      :all="selectedProjects.length === order.length"
      :hidden="hiddenCount"
      @all="selectAll"
      @done="stopSelect"
    />
    <JoinSeriesDialog
      v-if="dropJoin"
      v-model:open="dropOpen"
      :mode="dropJoin.mode"
      :books="dropJoin.books"
      :series="homeSeries"
      :start="dropJoin.series"
    />
  </section>
</template>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  /* Narrow, the filters go under the heading whole, never a word under its count. */
  gap: 8px 20px;
  /* Room above the first row for a selected book's ribbon. */
  margin-bottom: 28px;
}
h2 {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
}
.count {
  font: var(--type-ui-body);
  letter-spacing: 0;
  color: var(--ink-faint);
}
.tools {
  display: flex;
  white-space: nowrap;
  align-items: center;
  gap: 20px;
}
.tools-rule {
  width: 1px;
  height: 20px;
  background: var(--line-strong);
}
.grid {
  /* The outlines of unfolded series are drawn on it, behind the cards. */
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
  gap: 32px 24px;
  /* A box dragged on the desk selects covers, not their titles. */
  user-select: none;
}
/* A phone (2026-12-03, "A"): one shelf of books to swipe along, under the heading and
   New, the filters on their own line. Room above the covers for a selected book's ribbon. */
@media (max-width: 699px) {
  .head {
    align-items: center;
    margin-bottom: 0;
  }
  .tools {
    display: contents;
  }
  .tools > :deep(:not(:last-child)) {
    order: 1;
    flex-basis: 100%;
  }
  /* The filters sit on their own line under New: nothing between them to keep apart. */
  .tools-rule {
    display: none;
  }
  .grid {
    display: flex;
    gap: 16px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scroll-padding-inline: var(--space-4);
    margin: 0 calc(-1 * var(--space-4));
    padding: 28px var(--space-4) 8px;
    scrollbar-width: none;
  }
  .grid::-webkit-scrollbar {
    display: none;
  }
  .grid .item {
    flex: none;
    scroll-snap-align: start;
  }
}
.select-box {
  position: fixed;
  z-index: 30;
  border: 1px solid var(--focus);
  border-radius: 4px;
  background: color-mix(in srgb, var(--focus) 10%, transparent);
  pointer-events: none;
}
.item {
  display: flex;
  flex-direction: column;
  width: 132px;
}
/* As wide as its stack of covers. Its line wraps, so it never runs into the next book. */
.item.series {
  width: 148px;
}
.item.series .meta {
  white-space: normal;
}
.name {
  margin-top: 12px;
  overflow: hidden;
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 4px;
  margin-top: 12px;
}
.title .name {
  flex: 1 1 0;
  min-width: 0;
  margin-top: 0;
}
.title :deep(.failed),
.title .failed {
  flex-basis: 100%;
}
.title .failed {
  margin: var(--space-1) 0 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
/* The title being renamed: a field the size of the title it replaces. */
.rename {
  flex: 1 1 0;
  min-width: 0;
  margin: -3px 0 -3px -5px;
  padding: 2px 4px;
  border: 1px solid var(--focus);
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body-strong);
  outline: none;
}
.pinned {
  flex: none;
  color: var(--ink-muted);
}
.title :deep(.more) {
  margin: -4px -6px -4px 0;
  opacity: 0;
}
.meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  white-space: nowrap;
}
/* Offline: a cloud book not on this device. Faded, its cover a little grey, marked by a cloud. */
.item.far :is(.cover-btn, .title) {
  opacity: 0.45;
  filter: grayscale(0.6);
  transition:
    opacity 0.2s ease,
    filter 0.2s ease;
}
.far-note {
  margin: 4px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: normal;
}
.offline-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 0 14px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* A sample book from the first run: a quiet chip after the words, so it reads as one to explore. */
.sample {
  padding: 0 6px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
.item:hover .title :deep(.more),
.title :deep(.more:focus-visible),
.title :deep(.more[data-state='open']) {
  opacity: 1;
}
@media (hover: none) {
  .title :deep(.more) {
    opacity: 1;
  }
}
.tip {
  position: relative;
  display: inline-flex;
}
.tip:hover {
  color: var(--ink);
}
.tip::after {
  content: attr(aria-label);
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  z-index: 1;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, 2px);
  transition:
    opacity 0.12s,
    transform 0.12s;
}
.tip:hover::after {
  opacity: 1;
  transform: translate(-50%, 0);
}
.item.series .title .name {
  flex: 1 1 0;
}
/* A folded series: at most STACK covers, spread over a fixed room (16px across, 12px up) however
   many there are, so it never reaches the next card. `--t` is a cover's place, front 0 to back 1. */
.stack {
  position: relative;
  display: block;
  width: 148px;
  height: 199px;
  border: 0;
  padding: 0;
  background: transparent;
  border-radius: 6px;
}
.leaf {
  position: absolute;
  left: 0;
  bottom: 0;
  /* The stack takes the pointer as one: no cover opens a crack of its own. */
  pointer-events: none;
  border-radius: 6px;
  transform-origin: 50% 100%;
  transform: translate(calc(var(--t) * 16px), calc(var(--t) * -12px));
  transition:
    transform 0.38s cubic-bezier(0.3, 0.7, 0.2, 1.15),
    box-shadow 0.12s;
}
/* Near, it fans from its foot like a hand of cards, both ways, by a few degrees in all: the corners
   stay in the gap around the card. */
.stack.multi:is(:hover, :focus-visible, .drop) .leaf {
  transform: translate(calc(var(--t) * 16px), calc(var(--t) * -4px))
    rotate(calc((var(--t) * 2 - 1) * 4deg));
}
@media (prefers-reduced-motion: reduce) {
  .stack.multi:is(:hover, :focus-visible, .drop) .leaf {
    transform: translate(calc(var(--t) * 16px), calc(var(--t) * -12px));
  }
}
/* The books the stack does not show, as a count on its back cover. */
.more-n {
  position: absolute;
  right: 4px;
  bottom: 10px;
  z-index: 5;
  padding: 1px 7px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  box-shadow: var(--shadow-card);
  pointer-events: none;
}
.unfold {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  margin: -4px -6px -4px 0;
  border: 0;
  border-radius: 6px;
  padding: 0;
  background: transparent;
  color: var(--ink-faint);
}
.unfold:hover,
.unfold:focus-visible {
  background: var(--sheet-sunken);
  color: var(--ink);
}
/* Unfolded: the books are cells of the desk's own grid, the band around them takes no room. Its
   outline is drawn behind them, on the whole desk (measure), and comes in as the covers land. */
.band {
  display: contents;
}
.spread {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  animation: band-in 0.3s ease-out 0.15s both;
}
/* The outline takes a drop between the books, for the series. */
.spread .fill {
  fill: color-mix(in srgb, var(--ink) 3%, transparent);
  pointer-events: visiblePainted;
}
.spread .edge {
  fill: none;
  stroke: var(--line);
  stroke-width: 1px;
}
.spread.drop .edge {
  stroke: var(--focus);
}
/* On the outline's top edge, over the first book: its name, the line under the stack while it
   fits, and Fold. */
.band-head {
  position: absolute;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 24px;
  padding: 0 0 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--desk);
  transform: translateY(-50%);
  animation: band-in 0.3s ease-out 0.15s both;
}
.band-head.drop {
  border-color: var(--focus);
}
.band-label {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  column-gap: 8px;
  min-width: 0;
  height: 22px;
  overflow: hidden;
  line-height: 22px;
}
.band-head .name {
  flex: 0 1 auto;
  max-width: 100%;
  min-width: 0;
  height: 22px;
  margin-top: 0;
}
.band-head .meta {
  height: 22px;
}
.band-head .fold {
  display: grid;
  flex: none;
  place-items: center;
  width: 22px;
  height: 22px;
  margin-left: 2px;
  border: 0;
  border-radius: var(--radius-pill);
  padding: 0;
  background: transparent;
  color: var(--ink-faint);
}
.band-head .fold:hover,
.band-head .fold:focus-visible {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.band-hint {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 0;
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
  pointer-events: none;
}
/* A book's title and words come in as its cover lands. */
.band > .item > :is(.title, .meta) {
  animation: band-in 0.24s ease-out 0.24s both;
}
@keyframes band-in {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .spread,
  .band-head,
  .band > .item > :is(.title, .meta) {
    animation: none;
  }
}
.cover-btn {
  position: relative;
  /* On the web it is a link: it reads as the button it acts as. */
  color: inherit;
  text-decoration: none;
  /* Its ribbon tucks in behind the cover, inside the button. */
  isolation: isolate;
  align-self: flex-start;
  border: 0;
  padding: 0;
  background: transparent;
  /* The cover's own corners, so a ring around it keeps the book's shape. */
  border-radius: 4px 7px 7px 4px;
  transition: box-shadow 0.16s;
}
/* Selecting: each cover keeps a ribbon marker in its pages, tucked behind it by the spine, where a
   ribbon is bound in (and where the lid, opening under the pointer, hardly moves). Its
   tail peeks over the top edge under the pointer and while selecting, rises a little more under the
   pointer itself, and stands up in ink once the book is selected. It sits on the desk, not on the
   cover, so it reads the same on every cover colour. A selected book is also ringed in ink, a
   little off its edges, the way a selected file is: the ribbon lies over the ring. (A book a drag
   would land on is ringed in the focus colour instead, below.) */
.ribbon {
  --rise: 0px;
  --ribbon: var(--line-strong);
  position: absolute;
  top: 0;
  left: 12px;
  z-index: -1;
  /* The reach: wider than the ribbon, and all of it that shows is above the cover. */
  width: 24px;
  height: 44px;
  transform: translateY(var(--rise));
  transition: transform 0.34s cubic-bezier(0.3, 0.7, 0.2, 1.2);
}
.ribbon::before {
  content: '';
  position: absolute;
  inset: 0 6px;
  background: linear-gradient(
    90deg,
    var(--ribbon) 0 30%,
    color-mix(in srgb, var(--ribbon) 82%, var(--sheet)) 50%,
    var(--ribbon) 70%
  );
  /* A ribbon's end is cut in a V. */
  clip-path: polygon(0 0, 50% 5px, 100% 0, 100% 100%, 0 100%);
}
.grid.selecting .ribbon {
  --rise: -12px;
}
/* The cover rises 4px under the pointer: the ribbon rises with it. */
.cover-btn:hover .ribbon {
  --rise: -16px;
}
.cover-btn .ribbon:hover {
  --rise: -20px;
  --ribbon: var(--ink-faint);
}
.cover-btn.picked {
  box-shadow:
    0 0 0 3px var(--desk),
    0 0 0 5px var(--ink);
}
.cover-btn.picked .ribbon {
  --rise: -22px;
  --ribbon: var(--ink);
}
.cover-btn.picked:hover .ribbon {
  --rise: -26px;
}
/* A folded series keeps one ribbon, in its front cover, and fans with it: it stands for all its
   books in ink, and halfway, in a lighter ink, for some. The stack takes the pointer as one, but
   the ribbon takes its own click. Selected whole, its front cover is ringed. */
.stack .ribbon {
  pointer-events: auto;
}
.stack:hover .ribbon {
  --rise: -12px;
}
.stack .ribbon:hover {
  --rise: -16px;
  --ribbon: var(--ink-faint);
}
.stack .ribbon.some {
  --rise: -16px;
  --ribbon: var(--ink-muted);
}
.stack .ribbon.all {
  --rise: -22px;
  --ribbon: var(--ink);
}
.stack .ribbon.all:hover {
  --rise: -26px;
}
.stack.picked .leaf:first-child {
  box-shadow:
    0 0 0 3px var(--desk),
    0 0 0 5px var(--ink);
}
@media (hover: none) {
  .grid:not(.selecting) .ribbon {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ribbon {
    transition: none;
  }
}
/* The series' name selects all its books: a small check before it, filled for all, a dash for some. */
.series-pick {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.series-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.mini {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 14px;
  height: 14px;
  border: 1.5px solid var(--line-strong);
  border-radius: 4px;
  color: transparent;
}
.mini.all,
.mini.some {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
/* Dragging a book: it stays faint where it was; what it would land on is ringed and says what a
   drop does. A series fans out to take it. */
.cover-btn.lifted {
  opacity: 0.4;
}
.cover-btn.drop,
.stack.drop .leaf {
  box-shadow:
    0 0 0 3px var(--desk),
    0 0 0 5px var(--focus);
}
.drop-hint {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  z-index: 11;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
  pointer-events: none;
  transform: translateX(-50%);
}
.stack .drop-hint {
  left: 74px;
}
.meta.hint {
  white-space: normal;
}
/* A blank book: the cover's size and shape, in paper instead of cloth, with the heron standing in
   shallow water. Opened, it is brushed in from the feet up; near, it dips its beak and the water
   rings; clicked, it takes off. */
.blank {
  position: relative;
  display: block;
  width: 132px;
  height: 193px;
  overflow: hidden;
  border-radius: 4px 7px 7px 4px;
  background:
    radial-gradient(120% 70% at 50% 100%, var(--sheet-sunken), transparent 70%), var(--sheet);
  box-shadow:
    inset 4px 0 0 var(--line),
    var(--shadow-card);
}
/* The printed rule of a cloth cover, here as a pencil line drawn across. */
.blank::before {
  content: '';
  position: absolute;
  top: 22px;
  left: 18px;
  right: 14px;
  height: 4px;
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
  transform-origin: left;
  animation: new-rule 0.9s cubic-bezier(0.45, 0, 0.2, 1) both;
}
.plus {
  position: absolute;
  top: 40px;
  left: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  transform: translateX(-50%);
  /* Going back is slower than coming: it eases out with the heron. */
  transition:
    background 0.5s ease-out,
    color 0.5s ease-out;
}
.heron {
  position: absolute;
  left: 6px;
  right: 6px;
  bottom: -2px;
  height: 116px;
  color: var(--ink-faint);
  opacity: 0.55;
  animation: new-brush 1.4s cubic-bezier(0.45, 0, 0.2, 1) both;
  transition:
    color 0.7s ease-out,
    opacity 0.7s ease-out;
}
.ripples {
  position: absolute;
  left: 48%;
  bottom: 5px;
  transition: opacity 0.6s ease-out;
}
/* The water calms as the heron straightens: the rings go on a moment and fade. */
.settling:not(.near) .ripples {
  opacity: 0;
}
.ripples i {
  position: absolute;
  left: -28px;
  top: -4px;
  width: 56px;
  height: 8px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  opacity: 0;
}
.near .ripples i,
.settling .ripples i {
  animation: new-ripple 2.2s ease-out infinite;
}
.near .ripples i:nth-child(2),
.settling .ripples i:nth-child(2) {
  animation-delay: 0.73s;
}
.near .ripples i:nth-child(3),
.settling .ripples i:nth-child(3) {
  animation-delay: 1.46s;
}
.near .heron,
.flying .heron,
.new:focus-visible .heron {
  color: var(--ink);
  opacity: 0.9;
  transition-duration: 0.2s;
}
.near .plus,
.flying .plus,
.new:focus-visible .plus {
  background: var(--vermilion);
  color: var(--on-vermilion);
  transition-duration: 0.15s;
}
/* Taking off: the flying heron starts on the standing one's pose and is drawn frame by frame
   (heronTakeoff.ts, flyOff), crouching, then leaving past the top right corner; the water rings
   once as it pushes off. */
.heron > :deep(.art) {
  width: 100%;
  height: 100%;
}
.flyer {
  display: none;
  transform-origin: 50% 100%;
}
.flyer :deep(svg) {
  overflow: visible;
}
/* flyOff moves it and fades it each frame: no brush-in, and no transition to lag behind. */
.flying .flyer {
  display: block;
  animation: none;
  transition: none;
}
.flying .heron:not(.flyer),
.away .heron:not(.flyer),
.homing .heron:not(.flyer) {
  visibility: hidden;
}
/* Just landed: the page's ink, at once; then the usual transition cools it to the card's. */
.landed .heron {
  color: var(--ink);
  opacity: 0.9;
  transition: none;
}
/* The feet meet the water: it rings once, from them (hovered, `.near` rings it on). */
.touched:not(.near) .ripples i {
  animation: new-ripple 1.1s ease-out 1 both;
}
.touched:not(.near) .ripples i:nth-child(2) {
  animation-delay: 0.16s;
}
.touched:not(.near) .ripples i:nth-child(3) {
  animation: none;
}
/* Above the closing page (z-index 41). flyIn places the window on the paper every frame. */
.home-window {
  position: fixed;
  z-index: 42;
  left: 0;
  top: 0;
  overflow: hidden;
  border-radius: 4px 7px 7px 4px;
  pointer-events: none;
  visibility: hidden;
}
.home-window.on {
  visibility: visible;
}
.home-window.fading {
  opacity: 0;
  transition: opacity 0.15s ease-out;
}
/* The card heron's size: flyIn scales it from the page heron's. */
.homer {
  position: absolute;
  left: 0;
  top: 0;
  width: 120px;
  height: 116px;
  color: var(--ink);
  opacity: 0.9;
  transform-origin: 50% 50%;
}
.homer > :deep(.art) {
  width: 100%;
  height: 100%;
}
.homer :deep(svg) {
  overflow: visible;
}
.flying .ripples i {
  animation: new-ripple 1s ease-out 0.5s 1 both;
}
.flying .ripples i:nth-child(2) {
  animation-delay: 0.62s;
}
.flying .ripples i:nth-child(3) {
  animation: none;
}
@keyframes new-rule {
  from {
    transform: scaleX(0);
  }
}
@keyframes new-brush {
  from {
    clip-path: inset(100% 0 0 0);
  }
  to {
    clip-path: inset(0 0 0 0);
  }
}
@keyframes new-ripple {
  from {
    opacity: 0.9;
    transform: scale(0.25);
  }
  to {
    opacity: 0;
    transform: scale(1.5);
  }
}
@media (prefers-reduced-motion: reduce) {
  .blank::before,
  .heron,
  .near .ripples i {
    animation: none;
  }
}
.setting-up {
  color: var(--ai);
}
</style>
