<script setup lang="ts">
import AiMark from '../../components/base/AiMark.vue'
import { langOf, plainLines } from '@shiro/core'
import {
  dayLength,
  detailOn,
  extensionsOn,
  hiddenFromShiro,
  sceneInfo,
  storyTimes,
  structureBeatsOf,
  timeSteps,
  type AvailableTemplate,
  type ChapterTemplate,
  type ItemTemplate,
} from '@shiro/core'
import {
  Check,
  FolderPlus,
  LayoutTemplate,
  MoreHorizontal,
  PenLine,
  Plus,
  Star,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, provide, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import BoardNow from '../../components/board/BoardNow.vue'
import EmptyState from '../../components/base/EmptyState.vue'
import BoardBrief from '../../components/board/BoardBrief.vue'
import BoardCard from '../../components/board/BoardCard.vue'
import CardPeek from '../../components/board/CardPeek.vue'
import BoardAgentNews from '../../components/board/BoardAgentNews.vue'
import BoardGaps from '../../components/board/BoardGaps.vue'
import BoardChosenBar from '../../components/board/BoardChosenBar.vue'
import BoardDraftColumns from '../../components/board/BoardDraftColumns.vue'
import SuggestedCard from '../../components/board/SuggestedCard.vue'
import ReviewPill from '../../components/base/ReviewPill.vue'
import BoardNextChapter from '../../components/board/BoardNextChapter.vue'
import BoardStart from '../../components/board/BoardStart.vue'
import { useSettingUpStore } from '../../stores/settingUp'
import { useOutlineDraftStore } from '../../stores/outlineDraft'
import { useShiroStore } from '../../stores/shiro'
import BoardTile from '../../components/board/BoardTile.vue'
import BoardCarry from '../../components/board/BoardCarry.vue'
import { FACE_PARTS } from '../../components/board/cardFaces'
import { useCardColor } from '../../composables/useCardColor'
import { useSuggestedScenesStore } from '../../stores/suggestedScenes'
import { useBoardReviewStore } from '../../stores/boardReview'
import ItemMenu from '../../components/menu/ItemMenu.vue'
import SceneMenuItems from '../../components/menu/SceneMenuItems.vue'
import ScenesMenuItems from '../../components/menu/ScenesMenuItems.vue'
import NewItems from '../../components/menu/NewItems.vue'
import ChapterMenuItems from '../../components/menu/ChapterMenuItems.vue'
import type { NewItem } from '../../components/base/NewMenu.vue'
import BoardCharts from '../../components/board/BoardCharts.vue'
import BoardGrid from '../../components/board/BoardGrid.vue'
import BoardList from '../../components/board/BoardList.vue'
import BoardTimeline from '../../components/board/BoardTimeline.vue'
import PluginPanel from '../../components/plugins/PluginPanel.vue'
import { useBoard, type BoardColumn, type BoardScene } from '../../composables/useBoard'
import { DOC_DRAG } from '../../composables/useCanvas'
import { useBoardRights } from '../../composables/useBoardRights'
import { useNewChapter } from '../../composables/useNewChapter'
import { useNewScene } from '../../composables/useNewScene'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useScenePatch } from '../../composables/useScenePatch'
import { useBoardUndo } from '../../composables/useBoardUndo'
import { useCardCarry } from '../../composables/useCardCarry'
import { BOARD_MOVE } from '../../composables/boardMove'
import { SPRING_MS } from '../../drop/itemSpring'
import { stillMotion } from '../../motion'
import { useNoticesStore } from '../../stores/notices'
import { LEAVE_KEYS, useShortcuts } from '../../composables/useShortcuts'
import { usePlatform } from '../../platform'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useBoardStore } from '../../stores/board'
import { useProseStore } from '../../stores/prose'
import { useBookmarksStore } from '../../stores/bookmarks'
import { usePluginsStore } from '../../stores/plugins'
import { useShortcutsStore } from '../../stores/shortcuts'
import { PANEL_WIDTHS, useUiStore } from '../../stores/ui'
import ResizeGrip from '../../components/base/ResizeGrip.vue'
import StatusRing from '../../components/board/StatusRing.vue'
import { useWorkspaceStore } from '../../stores/workspace'
import { useStructuresStore } from '../../stores/structures'
import { useTemplatesStore } from '../../stores/templates'
import { restingRect, useFlip } from '../../composables/useFlip'

// Board, Cards mode (board AppBoard): one column per chapter. Cards move by drag and drop or by
// keyboard (Space picks a card up, arrows move it, Space drops, Escape cancels). Moving rewrites
// the order on disk, so the file name prefixes follow the Board.
const { t, n, locale } = useI18n()
const router = useRouter()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const actions = useActionsStore()
const ai = useAiStore()
/** Analyze actions for a card's menu (AI spec section 5.2). */
const workspace = useWorkspaceStore()
const { newScene: makeScene } = useNewScene()
const templates = useTemplatesStore()
const boardStore = useBoardStore()
const notices = useNoticesStore()
const ui = useUiStore()
const structures = useStructuresStore()
/**
 * The chapter's words, at the right of its heading as a card says its own: what is written, else
 * what its scenes aim for ("~4,000 words"), else nothing.
 */
function chapterWords(col: BoardColumn, ci = -1): string {
  // While cards are on their way, what the chapter would hold once they land.
  const words = col.words + (wordShift.value.get(ci) ?? 0)
  if (words) return t('board.wordsLong', { n: n(words, 'count') })
  const aims = structures.progress?.aims
  const aim = aims ? col.scenes.reduce((sum, s) => sum + (aims[s.node.id] ?? 0), 0) : 0
  return aim ? t('board.aimShareAhead', { aim: n(aim, 'count') }) : ''
}
/** Every column's width on the cards, set by dragging a column's edge. */
const colWidth = computed(() => ui.panelWidth('boardColumn'))
const bookmarks = useBookmarksStore()
const board = useBoard()
const plugins = usePluginsStore()

// ---------------------------------------------------------------- the look

// The card face, Colour by and the zoom (docs/board): chosen in the Display menu, kept per project
// on this device.
const color = useCardColor()
const tiles = computed(() => boardStore.zoom === 'tiles')
const compact = computed(() => boardStore.zoom === 'compact')
/** Each scene's number in the book, shown before its title. */
const numbers = computed(() => {
  void workspace.version
  return new Map((workspace.vault?.scenes() ?? []).map((x, i) => [x.id, i + 1]))
})
/** The whole book is told from one point of view: cards show who else is in the scene. */
const lonePov = computed(() => board.values.value.pov.length === 1)
/** The line under a column's heading, in words: how many of its scenes have each status. */
/**
 * Where the chapter's scenes are on the book's statuses, for its ring: their average step, the
 * last one only once every scene has reached it. Scenes with no status count as the first.
 */
function chapterStep(col: BoardColumn): number {
  const list = board.statuses.value
  const last = list.length - 1
  const n = col.steps.reduce((sum, x) => sum + x.count, 0)
  if (!n || last < 1) return 0
  const total = col.steps.reduce((sum, x) => sum + Math.max(0, list.indexOf(x.key)) * x.count, 0)
  if (total === last * n) return last
  return Math.min(last - 1, Math.round(total / n))
}
function stepsLabel(col: BoardColumn): string {
  return t('board.statusLine', {
    chapter: col.title,
    list: col.steps
      .map((x) => t('board.statusCount', { status: x.key || t('board.noStatus'), n: x.count }))
      .join(', '),
  })
}
/** The book's longest scene, which sets how tall tiles grow. */
const longest = computed(() => {
  void workspace.version
  return Math.max(0, ...(workspace.vault?.scenes().map((s) => s.words) ?? []))
})
/** Story time passed before each scene (Continuity face), from the whole book, not the filter. */
const steps = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v || boardStore.face !== 'continuity') return new Map<string, number | null>()
  const scenes = v.scenes()
  const st = timeSteps(
    storyTimes(
      scenes.map((x) => sceneInfo(x).storyTime),
      workspace.calendar,
    ),
  )
  return new Map(scenes.map((x, i) => [x.id, st[i] ?? null]))
})
const day = computed(() => dayLength(workspace.calendar))
const canSummarize = (id: string) =>
  !ai.toolsOff && !!actions.find('summarize') && !hiddenFromShiro(workspace.vault?.node(id))
function summarize(id: string) {
  const a = actions.find('summarize')
  if (a) void actions.start(a, { scene: id }, 'scene', [id])
}
async function splitCard(id: string) {
  await sceneMenu.splitAtBreak(id)
  announce.value = sceneMenu.announce.value
  void nextTick(() => focusCard(id))
}

// Suggested scenes (docs/board, "Gaps"): dashed cards after the scene each one follows.
const suggested = useSuggestedScenesStore()
const review = useBoardReviewStore()
const suggestionsAfter = (id: string) =>
  tiles.value || board.filtered.value ? [] : suggested.list.filter((x) => x.after === id)
/** "Discuss in chat" on a suggested scene: a conversation starts only now, holding it. */
function discussSuggestion(g: { title: string; synopsis: string; why: string; after: string }) {
  const after = workspace.vault?.node(g.after)?.title || t('write.untitled')
  void shiro.discussIdeas({
    title: g.title,
    ask: t('board.suggest.discussAsk', { title: after }),
    answer: [g.title, g.synopsis, g.why].filter(Boolean).join('\n\n'),
  })
}

// Nudges (docs/board, "Nudges"): what happens next at the end of a chapter, and the next chapter
// beside + Chapter. Quick asks: their results are dashed cards, and no conversation starts.
const shiro = useShiroStore()
const nudges = computed(
  () =>
    !ai.toolsOff &&
    cardsMode.value &&
    !tiles.value &&
    !compact.value &&
    !overview.value &&
    !board.filtered.value,
)
function nextIn(col: BoardColumn) {
  void suggested.ask(langOf(locale.value), { chapter: col.folder.id })
}

// A new book asks once how to begin (docs/board, "Start"): blank, or with Shiro. Its answer is
// kept on this device for the book, so the question never comes back.
const outlineDraft = useOutlineDraftStore()
const settingUp = useSettingUpStore()
const STARTED_KEY = 'shiro.boardStarted'
function readStarted(): string[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(STARTED_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
const started = ref<string[]>(readStarted())
/** One chapter holding one empty scene, nothing else written: the book has not started. */
const untouched = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return false
  const scenes = v.scenes()
  const folders = v.manuscript.children.filter((c) => c.kind === 'folder')
  return (
    scenes.length <= 1 &&
    folders.length <= 1 &&
    scenes.every((x) => !x.words && !sceneInfo(x).synopsis.trim())
  )
})
const showStart = computed(
  () =>
    !ai.toolsOff &&
    rights.value.book &&
    (cardsMode.value || listMode.value) &&
    untouched.value &&
    !outlineDraft.chapters.length &&
    // A book being set up has its own steps (docs/start-with-ai, "Coming back").
    !settingUp.current &&
    !!workspace.currentId &&
    !started.value.includes(workspace.currentId),
)
function choseStart() {
  const id = workspace.currentId
  if (!id || started.value.includes(id)) return
  started.value = [...started.value, id].slice(-200)
  try {
    globalThis.localStorage?.setItem(STARTED_KEY, JSON.stringify(started.value))
  } catch {
    // Storage refused (a private window): the question comes back next time, nothing worse.
  }
}

// A plugin's Board mode (the Structure board, docs/structures): its board panel fills the Board, and
// is drawn again when the book changes. A mode whose plugin went off falls back to Cards.
const pluginMode = computed(() => {
  const m = boardStore.mode
  if (!m.startsWith('plugin:')) return null
  const key = m.slice('plugin:'.length)
  return plugins.panelOf(key) ? key : null
})
watch(
  () => [boardStore.mode, plugins.panels.length] as const,
  () => {
    if (boardStore.mode.startsWith('plugin:') && !pluginMode.value && plugins.panels.length)
      boardStore.mode = 'cards'
  },
)
watch(
  () => workspace.version,
  () => pluginMode.value && plugins.redrawPanel(pluginMode.value),
)
// The Timeline comes with the Timeline extension: turned off, a Board left on it shows Cards.
const timelineOn = computed(() => {
  void workspace.version
  const v = workspace.vault
  return !v || extensionsOn(v.project, v.series).includes('timeline')
})
watch(
  () => [boardStore.mode, timelineOn.value] as const,
  () => {
    if (boardStore.mode === 'timeline' && !timelineOn.value) boardStore.mode = 'cards'
  },
  { immediate: true },
)
async function undoWritten() {
  await plugins.written?.undo()
  if (pluginMode.value) plugins.redrawPanel(pluginMode.value)
}
/** What the writer's role lets them change: by chapter for scenes, by book for the rest. */
const rights = useBoardRights()
const folderOf = (id: string) => workspace.vault?.parentOf(id)?.path ?? ''
const mayMove = (id: string, col: number) => {
  const c = shown.value[col]
  return !!c && rights.value.move(folderOf(id), c.folder.path)
}
const sceneMenu = useSceneMenu()

const announce = ref('')
const menuFor = ref<string | null>(null)

// Hover actions (docs/board, "Hover actions"): a peek at a card's text, its status from its chip.
/** The card whose peek is open. */
const peekFor = ref<string | null>(null)
function setPeek(id: string, open: boolean) {
  if (open) menuFor.value = null
  peekFor.value = open ? id : peekFor.value === id ? null : peekFor.value
}
const { patchScene, mayEdit } = useScenePatch()
async function setStatus(id: string, status: string) {
  await patchScene(id, { status: status || undefined })
  announce.value = t('board.statusSet', { title: titleOf(id), status })
}
const focusId = ref<string | null>(null)

// ---------------------------------------------------------------- moving

interface Pending {
  /** The card taken: the card in hand shows it. */
  id: string
  /** Every card moving, in the book's order: the chosen cards travel together. */
  ids: string[]
  /** Where the card started, to put it back on Escape. */
  fromCol: number
  fromIndex: number
  col: number
  /** Its place among the column's cards that are not moving. */
  index: number
  keyboard: boolean
}
const pending = ref<Pending | null>(null)
/** A card is in hand (by the pointer): the moving cards show as the gap they would land in. */
const dragging = computed(() => !!pending.value && !pending.value.keyboard)
const movingIds = computed(() => new Set(pending.value?.ids ?? []))

/** Columns as shown: with the cards being moved at their new place. */
const shown = computed<BoardColumn[]>(() => {
  const cols = board.columns.value.map((c) => ({ ...c, scenes: [...c.scenes] }))
  const p = pending.value
  if (!p) return cols
  const taken = new Map<string, BoardScene>()
  for (const c of cols) {
    const keep: BoardScene[] = []
    for (const s of c.scenes) {
      if (p.ids.includes(s.node.id)) taken.set(s.node.id, s)
      else keep.push(s)
    }
    c.scenes = keep
  }
  const cards = p.ids.map((id) => taken.get(id)).filter((x): x is BoardScene => !!x)
  cols[p.col]?.scenes.splice(p.index, 0, ...cards)
  return cols
})
/** A column's cards that are not moving: where a moving card's place is counted. */
const staying = (col: number) =>
  shown.value[col]?.scenes.filter((s) => !movingIds.value.has(s.node.id)) ?? []

const shownIds = computed(() => shown.value.flatMap((c) => c.scenes.map((s) => s.node.id)))

// Runs of place (docs/board, "The card"): scenes one after another in a chapter that happen in the
// same place are joined by a rail beside their cards, and only the first says where.
const placesOn = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v || tiles.value || compact.value || !FACE_PARTS[boardStore.face].has('place')) return false
  const off = v.project.details?.offCards
  return (
    detailOn('location', v.project, v.series) && !(Array.isArray(off) && off.includes('location'))
  )
})
const runs = computed(() => {
  const out = new Map<string, 'start' | 'mid' | 'end'>()
  if (!placesOn.value) return out
  for (const c of shown.value) {
    // A suggested scene waiting between two cards keeps them apart.
    const joins = (i: number) => {
      const a = c.scenes[i]
      const b = c.scenes[i + 1]
      return (
        !!a?.info.location &&
        a.info.location === b?.info.location &&
        !suggestionsAfter(a.node.id).length
      )
    }
    c.scenes.forEach((x, i) => {
      const before = joins(i - 1)
      const after = joins(i)
      if (before || after) out.set(x.node.id, before ? (after ? 'mid' : 'end') : 'start')
    })
  }
  return out
})

// Runs of beat (docs/board, "The card"): a card that carries the same book beat as the card above
// it in its chapter names the beat fainter, so a beat told over three scenes reads as one.
const beatRuns = computed(() => {
  const out = new Set<string>()
  if (tiles.value || compact.value || !FACE_PARTS[boardStore.face].has('beats')) return out
  for (const c of shown.value) {
    c.scenes.forEach((x, i) => {
      const before = i > 0 ? structureBeatsOf(c.scenes[i - 1]!.node).join('\n') : ''
      if (before && before === structureBeatsOf(x.node).join('\n')) out.add(x.node.id)
    })
  }
  return out
})

function locate(id: string): { col: number; index: number } | null {
  for (const [col, c] of shown.value.entries()) {
    const index = c.scenes.findIndex((s) => s.node.id === id)
    if (index >= 0) return { col, index }
  }
  return null
}

/** Which chosen cards travel with the one taken: those on the Board, in the book's order. */
function travelling(id: string, keyboard: boolean): string[] {
  if (keyboard || chosen.value.length < 2 || !chosen.value.includes(id)) return [id]
  const at = numbers.value
  return chosen.value.filter((x) => locate(x)).sort((a, b) => (at.get(a) ?? 0) - (at.get(b) ?? 0))
}

function pickUp(id: string, keyboard: boolean): boolean {
  const at = locate(id)
  if (!at) return false
  const ids = travelling(id, keyboard)
  if (!ids.every((x) => rights.value.folder(folderOf(x)))) {
    if (keyboard) announce.value = t('board.viewOnlyHelp')
    return false
  }
  const moving = new Set(ids)
  const index = shown.value[at.col]!.scenes.slice(0, at.index).filter(
    (s) => !moving.has(s.node.id),
  ).length
  pending.value = { id, ids, fromCol: at.col, fromIndex: index, col: at.col, index, keyboard }
  if (keyboard) announce.value = t('board.picked', { title: titleOf(id) })
  else if (ids.length > 1)
    announce.value = t('board.drag.pickedMany', { n: ids.length, title: titleOf(id) })
  return true
}

/** Whether every moving card may go to a column. */
const mayTake = (col: number) => !!pending.value?.ids.every((id) => mayMove(id, col))

function moveTo(col: number, index: number) {
  const p = pending.value
  if (!p) return
  const c = shown.value[col]
  if (!c) return
  if (!mayTake(col)) {
    if (p.keyboard) announce.value = t('board.cannotMove', { chapter: c.title })
    return
  }
  const max = staying(col).length
  pending.value = { ...p, col, index: Math.max(0, Math.min(index, max)) }
  if (p.keyboard) {
    const at = pending.value
    announce.value = t('board.movedTo', {
      chapter: c.title,
      position: at.index + 1,
      total: max + 1,
    })
    void nextTick(() => focusCard(p.id))
  }
}

function cancel() {
  const p = pending.value
  if (!p) return
  pending.value = null
  if (p.keyboard) {
    announce.value = t('board.cancelled', { title: titleOf(p.id) })
    void nextTick(() => focusCard(p.id))
  }
}

/**
 * Writes the move to the vault: the first card before the next card shown, else after the one
 * before it, and the others after it, as one change. The cards keep their new place on the Board
 * until the vault has them there, so nothing jumps back meanwhile. `placed` runs as the move is
 * shown for good, in the same frame. Returns whether anything moved.
 */
async function drop(placed?: () => void): Promise<boolean> {
  const p = pending.value
  const v = workspace.vault
  if (!p || !v) return false
  const col = shown.value[p.col]!
  if (p.ids.length === 1 && p.col === p.fromCol && p.index === p.fromIndex) {
    pending.value = null
    placed?.()
    return false
  }
  const after = col.scenes[p.index + p.ids.length]
  const before = col.scenes[p.index - 1]
  const was = v.scenes().map((x) => x.id)
  const siblings = (of: string, skip: string) =>
    v.parentOf(of)!.children.filter((c) => c.id !== skip)
  const write = async () => {
    let prev: string | null = null
    // With no card left to land beside: the end of the chapter, or, for scenes outside chapters,
    // where their run sits in its folder.
    const start = col.loose ? col.nodes[0] : undefined
    const kids = col.folder.children
    for (const id of p.ids) {
      let parentId = col.folder.id
      let index = (start ? kids.slice(0, kids.indexOf(start)) : kids).filter(
        (c) => !p.ids.includes(c.id),
      ).length
      if (prev) {
        parentId = v.parentOf(prev)!.id
        index = siblings(prev, id).findIndex((c) => c.id === prev) + 1
      } else if (after) {
        parentId = v.parentOf(after.node.id)!.id
        index = siblings(after.node.id, id).findIndex((c) => c.id === after.node.id)
      } else if (before) {
        parentId = v.parentOf(before.node.id)!.id
        index = siblings(before.node.id, id).findIndex((c) => c.id === before.node.id) + 1
      }
      await v.move(id, parentId, index)
      prev = id
    }
  }
  try {
    // Several cards are one change, so one Undo takes them all back.
    if (p.ids.length > 1) await v.history.batch({}, write)
    else await write()
  } finally {
    workspace.touch()
    pending.value = null
    placed?.()
  }
  if (p.keyboard) {
    announce.value = t('board.dropped', {
      title: titleOf(p.id),
      chapter: col.title,
      position: p.index + 1,
    })
    void nextTick(() => focusCard(p.id))
  }
  tell(p, col, was)
  return true
}

/**
 * After a move: a card sent to another chapter says so, with Undo; one that makes the story's time
 * go back (a scene set on Day 3 now before one on Day 2) says that instead. It never stops the move:
 * a flashback is the writer's to make.
 */
function tell(p: Pending, col: BoardColumn, was: string[]) {
  const undo = { label: t('board.undo.undo'), run: () => void boardUndo.undo() }
  const back = p.ids.length === 1 ? goesBack(p.id, was) : null
  if (back) notices.say({ text: back, colour: 'ochre', key: 'board-move', action: undo })
  else if (p.ids.length > 1)
    notices.say({
      text: t('board.drag.movedMany', { n: p.ids.length, chapter: col.title }),
      key: 'board-move',
      action: undo,
    })
  else if (p.col !== p.fromCol)
    notices.say({
      text: t('board.drag.moved', { title: titleOf(p.id), chapter: col.title }),
      key: 'board-move',
      action: undo,
    })
}

/** The story time a move turned back, said in the writer's own words; null when it did not. */
function goesBack(id: string, was: string[]): string | null {
  const v = workspace.vault
  if (!v) return null
  const raw = (x: string) => {
    const node = v.node(x)
    return node ? sceneInfo(node).storyTime : null
  }
  const check = (order: string[]): [string, string] | null => {
    const times = storyTimes(order.map(raw), workspace.calendar)
    const k = order.indexOf(id)
    const me = times[k]
    if (k < 0 || !me) return null
    let j = k - 1
    while (j >= 0 && !times[j]) j--
    let m = k + 1
    while (m < order.length && !times[m]) m++
    if (j >= 0 && me.start < times[j]!.start) return [order[j]!, id]
    if (m < order.length && times[m]!.start < me.start) return [id, order[m]!]
    return null
  }
  const now = check(v.scenes().map((x) => x.id))
  if (!now || check(was)) return null
  const [a, b] = now
  return t('board.drag.backwards', {
    a: titleOf(a),
    aTime: raw(a) ?? '',
    b: titleOf(b),
    bTime: raw(b) ?? '',
  })
}

function titleOf(id: string) {
  return workspace.vault?.node(id)?.title || t('write.untitled')
}

// ---------------------------------------------------------------- what a move would change

/** Scene numbers as they would be with the moving cards where they are shown. */
const liveNumbers = computed(() => {
  const p = pending.value
  const v = workspace.vault
  if (!p || !v) return numbers.value
  void workspace.version
  const moving = new Set(p.ids)
  const rest = v
    .scenes()
    .map((x) => x.id)
    .filter((id) => !moving.has(id))
  const col = shown.value[p.col]
  const after = col?.scenes[p.index + p.ids.length]
  const before = col?.scenes[p.index - 1]
  let at = 0
  if (after) at = rest.indexOf(after.node.id)
  else if (before) at = rest.indexOf(before.node.id) + 1
  else
    for (const c of shown.value.slice(0, p.col))
      for (const s of c.scenes) at = Math.max(at, rest.indexOf(s.node.id) + 1)
  rest.splice(Math.max(0, at), 0, ...p.ids)
  return new Map(rest.map((id, i) => [id, i + 1]))
})

/** The words each chapter would gain or lose: the cards' own, while they are on their way. */
const wordShift = computed(() => {
  const out = new Map<number, number>()
  const p = pending.value
  const v = workspace.vault
  if (!p || !v) return out
  board.columns.value.forEach((c, ci) => {
    for (const id of p.ids) {
      const home = c.nodes.some((n) => n.id === id)
      const words = v.node(id)?.words ?? 0
      if (home && ci !== p.col) out.set(ci, (out.get(ci) ?? 0) - words)
      if (!home && ci === p.col) out.set(ci, (out.get(ci) ?? 0) + words)
    }
  })
  return out
})
/** "+342" or "−342", for a chapter's heading. */
function shiftLabel(ci: number): string {
  const d = wordShift.value.get(ci) ?? 0
  return d ? `${d > 0 ? '+' : '−'}${n(Math.abs(d), 'count')}` : ''
}

/** A chapter's colour: the label all its scenes carry, else the focus ink. */
const tint = (col: BoardColumn | undefined) =>
  col?.label ? `var(--label-${col.label.color})` : 'var(--focus)'

// ---------------------------------------------------------------- the card in hand

const columnsEl = ref<HTMLElement | null>(null)
/** List mode's table, which scrolls under a row in hand as the columns do under a card. */
const listEl = ref<HTMLElement | null>(null)
const scroller = () => columnsEl.value ?? listEl.value
const carry = useCardCarry(scroller)
/** A column that will not take the moving cards (the writer's role), while one is over it. */
const refused = ref<number | null>(null)
/** The cards on their way to their place (still hidden), then just landed (lit once). */
const arriving = ref<string[]>([])
const landed = ref<string[]>([])
let landing = false
/** Where the drag started, to tell a move far enough to zoom out for. */
let startX = 0

/** What the card in hand shows, kept while it flies to its place after the drop. */
const carried = ref({
  title: '',
  number: null as number | null,
  words: '',
  count: 1,
  landing: '',
  refused: false,
  tint: 'var(--focus)',
  tone: null as string | null,
})
watch([pending, refused, liveNumbers], () => {
  const p = pending.value
  const node = p && workspace.vault?.node(p.id)
  if (!p || p.keyboard || !node) return
  const no = refused.value
  const c = shown.value[no ?? p.col]
  carried.value = {
    title: titleOf(p.id),
    number: liveNumbers.value.get(p.id) ?? null,
    words: node.words ? t('board.wordsLong', { n: n(node.words, 'count') }) : '',
    count: p.ids.length,
    landing:
      no !== null
        ? t('board.drag.refused', { chapter: c?.title ?? '' })
        : p.ids.length > 1
          ? t('board.drag.landsMany', { n: p.ids.length, chapter: c?.title ?? '' })
          : t('board.drag.lands', {
              n: liveNumbers.value.get(p.id) ?? '',
              chapter: c?.title ?? '',
            }),
    refused: no !== null,
    tint: no !== null ? 'var(--line-strong)' : tint(c),
    tone: color.toneOf(node)?.color ?? null,
  }
})
function setCarryEl(c: unknown) {
  carry.el.value = (c as { $el?: HTMLElement } | null)?.$el ?? null
  carry.place()
}

// Bird's-eye: once a card is carried far (toward an edge, or a column and a half away), the cards
// go compact and the columns narrow, so more of the book is in reach; they come back on the drop.
// The column under the pointer stays under it as the Board narrows and widens.
const overview = ref(false)
const OVERVIEW_WIDTH = 216
const columnWidth = computed(() =>
  overview.value ? Math.min(colWidth.value, OVERVIEW_WIDTH) : colWidth.value,
)
let anchor: { id: string; x: number; across: number } | null = null
function columnAt(x: number): HTMLElement | null {
  const all = Array.from(columnsEl.value?.querySelectorAll<HTMLElement>('[data-column]') ?? [])
  let best: HTMLElement | null = null
  let gap = Infinity
  for (const el of all) {
    const r = el.getBoundingClientRect()
    const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
    if (d < gap) [best, gap] = [el, d]
  }
  return best
}
function setOverview(on: boolean, x: number) {
  if (overview.value === on) return
  const el = columnAt(x)
  const r = el?.getBoundingClientRect()
  anchor =
    el && r?.width
      ? { id: el.dataset.column!, x, across: Math.max(0, Math.min(1, (x - r.left) / r.width)) }
      : null
  overview.value = on
}
/** After the Board narrowed or widened: the anchored column back under the pointer. */
function keepAnchor() {
  const a = anchor
  anchor = null
  const sc = columnsEl.value
  if (!a || !sc) return
  const el = sc.querySelector<HTMLElement>(`[data-column="${CSS.escape(a.id)}"]`)
  if (!el) return
  const r = el.getBoundingClientRect()
  sc.scrollLeft += r.left + a.across * r.width - a.x
}
function reach(x: number) {
  if (!dragging.value || overview.value || tiles.value || !cardsMode.value) return
  if (Math.abs(x - startX) > colWidth.value * 1.5) setOverview(true, x)
}
watch(carry.edge, (e) => {
  if ((e === 'left' || e === 'right') && dragging.value && !tiles.value && cardsMode.value)
    setOverview(true, carry.at().x)
})

// ---------------------------------------------------------------- send to

// While a card is in hand and the book is wider than the Board, a strip of its chapters comes up
// at the foot: over a chapter, the card goes to its end; resting there, the Board scrolls to it.
const overflowing = ref(false)
const springing = ref<number | null>(null)
let springTimer: ReturnType<typeof setTimeout> | undefined
function clearSpring() {
  clearTimeout(springTimer)
  springTimer = undefined
  springing.value = null
}
function onChipOver(e: DragEvent, ci: number) {
  const p = pending.value
  if (!p || p.keyboard) return
  if (!mayTake(ci)) {
    refused.value = ci
    return
  }
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  refused.value = null
  const end = staying(ci).length
  if (p.col !== ci || p.index !== end) moveTo(ci, end)
  if (springing.value === ci) return
  clearSpring()
  springing.value = ci
  springTimer = setTimeout(() => {
    springing.value = null
    const id = shown.value[ci]?.key
    const el =
      id && columnsEl.value?.querySelector<HTMLElement>(`[data-column="${CSS.escape(id)}"]`)
    if (el) bringIntoView(el, true)
  }, SPRING_MS)
}
function onChipLeave(e: DragEvent) {
  const to = e.relatedTarget
  if (to instanceof Node && (e.currentTarget as HTMLElement).contains(to)) return
  clearSpring()
  refused.value = null
}

// ---------------------------------------------------------------- mouse

function onDragStart(e: DragEvent, id: string) {
  e.dataTransfer?.setData('text/plain', titleOf(id))
  e.dataTransfer?.setData(DOC_DRAG, JSON.stringify({ kind: 'doc', id }))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove'
  if (!pickUp(id, false)) return
  const slot = e.currentTarget as HTMLElement
  startX = e.clientX
  refused.value = null
  arriving.value = []
  landed.value = []
  const sc = columnsEl.value
  overflowing.value = cardsMode.value && !!sc && sc.scrollWidth > sc.clientWidth + 8
  carry.start(e, slot.getBoundingClientRect())
}
function onDragOverCard(e: DragEvent, col: number, id: string) {
  const p = pending.value
  if (!p || p.keyboard) return
  if (!mayTake(col)) {
    refused.value = col
    return
  }
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  refused.value = null
  // Over the gap itself: it stays.
  if (movingIds.value.has(id)) return
  const el = e.currentTarget as HTMLElement
  // Where the card rests, not where its glide has it this frame, so the drop place holds still.
  const r = restingRect(el)
  const h = staying(col).findIndex((s) => s.node.id === id)
  if (h < 0) return
  // Past the middle by a little before the gap changes sides, so it does not flicker there.
  const mid = r.top + r.height / 2
  const dead = r.height * 0.18
  const at = p.col === col ? p.index : -1
  const below =
    at === h ? e.clientY > mid + dead : at === h + 1 ? e.clientY > mid - dead : e.clientY > mid
  const i = h + (below ? 1 : 0)
  if (p.col !== col || p.index !== i) moveTo(col, i)
}
/** Where among a column's staying cards a point falls: after each whose middle is above it. */
function indexAt(col: number, y: number): number {
  let i = 0
  for (const s of staying(col)) {
    const el = cardEls.get(s.node.id)
    if (!el) continue
    const r = restingRect(el)
    if (r.top + r.height / 2 < y) i++
  }
  return i
}
function onDragOverColumn(e: DragEvent, col: number) {
  const p = pending.value
  if (!p || p.keyboard) return
  const target = e.target as HTMLElement
  if (target.closest('.slot')) return
  if (!mayTake(col)) {
    refused.value = col
    return
  }
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  refused.value = null
  // Over the heading: first in the chapter. Elsewhere: between the cards the pointer is between,
  // or at the end below them.
  const i = target.closest('.colhead') ? 0 : indexAt(col, e.clientY)
  if (p.col !== col || p.index !== i) moveTo(col, i)
}
/** Between the columns the card keeps its last place, rather than the drop being refused. */
function onDragOverBoard(e: DragEvent) {
  const p = pending.value
  if (!p || p.keyboard) return
  reach(e.clientX)
  if (e.defaultPrevented || (e.target as HTMLElement).closest?.('[data-column]')) return
  // Below a column's last card (a column is only as tall as its cards): the end of that column.
  const el = columnAt(e.clientX)
  const r = el?.getBoundingClientRect()
  if (el && r && e.clientX >= r.left && e.clientX <= r.right && e.clientY > r.bottom) {
    const ci = shown.value.findIndex((c) => c.key === el.dataset.column)
    if (ci >= 0 && !mayTake(ci)) {
      refused.value = ci
      return
    }
    const end = staying(ci).length
    if (ci >= 0 && (p.col !== ci || p.index !== end)) moveTo(ci, end)
  }
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  refused.value = null
}
/**
 * A card glides under a pointer that stays still (the gap opening under it): the element now under
 * the pointer takes the drop at once, without waiting for the next dragover.
 */
function onDragEnterBoard(e: DragEvent) {
  const p = pending.value
  if (!p || p.keyboard) return
  const el = (e.target as HTMLElement).closest?.<HTMLElement>('[data-column]')
  const ci = el ? shown.value.findIndex((c) => c.key === el.dataset.column) : -1
  if (ci >= 0 && !mayTake(ci)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
}
function onDrop(e: DragEvent) {
  e.preventDefault()
  if (pending.value && !pending.value.keyboard) void land()
}
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)))
/**
 * Scrolls the Board itself (never the page around it) so `el` is in sight: centred across, as a
 * chapter sent to is, or just enough, below the pinned headings, as a card that landed is.
 */
function bringIntoView(el: HTMLElement, centre: boolean) {
  const sc = scroller()
  if (!sc) return
  const box = sc.getBoundingClientRect()
  const r = restingRect(el)
  const top = box.top + (parseFloat(getComputedStyle(sc).scrollPaddingTop) || 0)
  let dx = 0
  let dy = 0
  if (centre) dx = r.left + r.width / 2 - (box.left + box.width / 2)
  else {
    if (r.left < box.left) dx = r.left - box.left - 20
    else if (r.right > box.right) dx = r.right - box.right + 20
    if (r.top < top) dy = r.top - top
    else if (r.bottom > box.bottom) dy = r.bottom - box.bottom + 20
  }
  if (dx || dy)
    sc.scrollBy({ left: dx, top: dy, behavior: centre && !stillMotion() ? 'smooth' : 'auto' })
}
/** Where a card rests on screen, brought into sight first if it is not. */
function restingPlace(id: string): DOMRect | null {
  const el = cardEls.get(id)
  if (!el) return null
  bringIntoView(el, false)
  return restingRect(el)
}
/** Lets go of the card in hand over the Board: the move is written, and the card flies into place. */
async function land() {
  const p = pending.value
  if (!p || landing) return
  landing = true
  clearSpring()
  refused.value = null
  arriving.value = [...p.ids]
  const x = carry.at().x
  let moved = false
  try {
    moved = await drop(() => setOverview(false, x))
  } catch (err) {
    arriving.value = []
    void carry.release(null)
    landing = false
    throw err
  }
  await nextTick()
  await nextFrame()
  const to = restingPlace(p.id)
  // The card shows in its place as the one in hand reaches it, and lights once if it moved.
  const shownAt = setTimeout(() => {
    arriving.value = []
    if (moved) landed.value = [...p.ids]
  }, flightMs() * 0.7)
  await carry.release(to)
  clearTimeout(shownAt)
  arriving.value = []
  if (moved && !landed.value.length) landed.value = [...p.ids]
  landing = false
  setTimeout(() => (landed.value = []), 900)
}
const flightMs = () =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur-drawer')) || 280
/**
 * The drag ended without a drop on the Board: cancelled (Escape, or let go where nothing takes
 * it), the card flies home; taken by something else (the whiteboard), it fades where it is.
 */
async function onDragEnd(e: DragEvent) {
  if (landing) return
  const p = pending.value
  clearSpring()
  refused.value = null
  if (!p || p.keyboard) {
    if (carry.active.value && !p) carry.stop()
    return
  }
  const away = !!e.dataTransfer && e.dataTransfer.dropEffect !== 'none'
  const x = carry.at().x
  arriving.value = away ? [] : [...p.ids]
  pending.value = null
  setOverview(false, x)
  await nextTick()
  await nextFrame()
  const shownAt = setTimeout(() => (arriving.value = []), flightMs() * 0.7)
  await carry.release(away ? null : restingPlace(p.id))
  clearTimeout(shownAt)
  arriving.value = []
}

// ---------------------------------------------------------------- keyboard

const cardEls = new Map<string, HTMLElement>()
/**
 * Keeps a map of elements by id from a template ref. A card moved to another column is a new
 * element there, and its old one can let go after the new one took its place (its menu is built
 * only when asked for, ItemMenu.vue): the id is forgotten only once no element of its shows.
 */
function keepEl(map: Map<string, HTMLElement>, id: string, el: unknown) {
  if (el instanceof HTMLElement) map.set(id, el)
  else queueMicrotask(() => map.get(id)?.isConnected || map.delete(id))
}
function setCardEl(id: string, el: unknown) {
  keepEl(cardEls, id, el)
}
/**
 * A co-author moving cards (or this writer's other device): each card glides from where it was to
 * where it is now instead of jumping. Moves made here, just after a key or a pointer, keep their
 * own drop animations.
 */
let localAt = 0
const markLocal = () => (localAt = Date.now())
for (const e of ['pointerup', 'keydown', 'drop'] as const)
  window.addEventListener(e, markLocal, { capture: true, passive: true })
onBeforeUnmount(() => {
  for (const e of ['pointerup', 'keydown', 'drop'] as const)
    window.removeEventListener(e, markLocal, { capture: true })
})
const order = computed(() =>
  shown.value.map((c) => c.scenes.map((x) => x.node.id).join(',')).join('|'),
)
let before: Map<string, DOMRect> | null = null
watch(
  order,
  () => {
    if (Date.now() - localAt < 1500 || dragging.value) return (before = null)
    before = new Map([...cardEls].map(([id, el]) => [id, el.getBoundingClientRect()]))
  },
  { flush: 'pre' },
)
watch(
  order,
  () => {
    const was = before
    before = null
    if (!was || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    for (const [id, el] of cardEls) {
      const a = was.get(id)
      if (!a) continue
      const b = el.getBoundingClientRect()
      const dx = a.left - b.left
      const dy = a.top - b.top
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) continue
      el.animate?.(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
      )
    }
  },
  { flush: 'post' },
)
const headEls = new Map<string, HTMLElement>()
function setHeadEl(id: string, el: unknown) {
  keepEl(headEls, `head:${id}`, el)
}
// Cards glide out of the way of the one being moved, and to their places after a drop, a sort,
// a filter or the bird's-eye view, rather than jumping (composables/useFlip.ts). The headings
// glide with them as the columns narrow and widen.
useFlip(
  () =>
    `${overview.value}:` +
    shown.value.map((c) => c.scenes.map((s) => s.node.id).join(',')).join('|'),
  function* () {
    yield* cardEls.entries()
    yield* headEls.entries()
  },
  keepAnchor,
)
function focusCard(id: string) {
  focusId.value = id
  cardEls.get(id)?.focus()
}
// A scene or chapter named in the Board's Versions: its card or column comes into sight, the
// history still open beside it. One not on the Board as it shows now opens in Write.
watch(
  () => boardStore.reveal,
  (r) => {
    // List mode brings its own rows into sight (BoardList).
    if (!r || boardStore.mode === 'list') return
    const el =
      cardEls.get(r.id) ??
      document.querySelector<HTMLElement>(`[data-column="${CSS.escape(r.id)}"]`)
    if (!el) {
      if (workspace.vault?.node(r.id)?.kind === 'scene' && workspace.currentId)
        void router.push({
          name: 'lens',
          params: { projectId: workspace.currentId, lens: 'write' },
          query: { scene: r.id },
        })
      return
    }
    el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
    if (cardEls.has(r.id)) {
      focusId.value = r.id
      el.focus({ preventScroll: true })
    }
  },
)
const tabStop = computed(() => {
  const all = shown.value.flatMap((c) => c.scenes.map((s) => s.node.id))
  const want = focusId.value ?? workspace.lastScene
  return want && all.includes(want) ? want : all[0]
})

function onCardKey(e: KeyboardEvent, id: string) {
  const at = locate(id)
  if (!at) return
  const p = pending.value
  const key = e.key
  if (p?.keyboard) {
    if (key === 'ArrowUp') moveTo(p.col, p.index - 1)
    else if (key === 'ArrowDown') moveTo(p.col, p.index + 1)
    else if (key === 'ArrowLeft' && p.col > 0) moveTo(p.col - 1, p.index)
    else if (key === 'ArrowRight' && p.col < shown.value.length - 1) moveTo(p.col + 1, p.index)
    else if (key === ' ' || key === 'Enter') void drop()
    else if (key === 'Escape') cancel()
    else if (key !== 'Tab') return
    e.preventDefault()
    return
  }
  const cols = shown.value
  const go = (col: number, index: number) => {
    const c = cols[col]
    if (!c?.scenes.length) return
    focusCard(c.scenes[Math.max(0, Math.min(index, c.scenes.length - 1))]!.node.id)
  }
  const nextCol = (dir: 1 | -1) => {
    for (let c = at.col + dir; c >= 0 && c < cols.length; c += dir)
      if (cols[c]!.scenes.length) return c
    return -1
  }
  if (key === 'ArrowUp') go(at.col, at.index - 1)
  else if (key === 'ArrowDown') go(at.col, at.index + 1)
  else if (key === 'ArrowLeft' && nextCol(-1) >= 0) go(nextCol(-1), at.index)
  else if (key === 'ArrowRight' && nextCol(1) >= 0) go(nextCol(1), at.index)
  else if (key === 'Home') go(at.col, 0)
  else if (key === 'End') go(at.col, Infinity)
  else if (key === 'Enter') void openScene(id)
  else if (key === ' ' && e.shiftKey)
    setPeek(id, peekFor.value !== id && !!shown.value[at.col]!.scenes[at.index]!.node.words)
  else if (key === ' ') pickUp(id, true)
  else if (key === 'Escape' && boardStore.selected) boardStore.selected = null
  else return
  e.preventDefault()
}

// ---------------------------------------------------------------- several cards

/** Cards picked with Shift or Cmd and a click, for Analyze on all of them (AI spec 5.2). A plain
 * click shows the card's scene in the panel beside the Board. Like Finder: Cmd (Ctrl) and a click
 * adds or takes away one card, Shift and a click picks every card from the last one clicked to this
 * one in the book's order, across chapters, on top of the cards picked before that last click. */
const chosen = ref<string[]>([])
let pickFrom: string | null = null
let pickedBefore: string[] = []
function choose(e: MouseEvent, id: string) {
  if (e.shiftKey) {
    const list = shownIds.value
    const from = pickFrom ?? id
    const a = list.indexOf(list.includes(from) ? from : id)
    const b = list.indexOf(id)
    if (b < 0) return
    if (pickFrom === null) {
      pickFrom = list[a]!
      pickedBefore = chosen.value.filter((x) => x !== pickFrom)
    }
    const range = list.slice(Math.min(a, b), Math.max(a, b) + 1)
    chosen.value = [...pickedBefore.filter((x) => !range.includes(x)), ...range]
    return
  }
  pickFrom = id
  if (!(e.metaKey || e.ctrlKey)) {
    chosen.value = []
    pickedBefore = []
    boardStore.selected = id
    return
  }
  chosen.value = chosen.value.includes(id)
    ? chosen.value.filter((x) => x !== id)
    : [...chosen.value, id]
  pickedBefore = chosen.value.filter((x) => x !== id)
}
// Cards let go elsewhere (Escape, Done, a merge) are not picked again by the next Shift click.
watch(
  () => chosen.value.length,
  (n) => {
    if (!n) pickedBefore = []
  },
)

// ---------------------------------------------------------------- the panel

/** While the panel shows a card, it follows the keyboard from card to card. */
function onCardFocus(id: string) {
  focusId.value = id
  if (boardStore.selected && boardStore.selected !== id) boardStore.selected = id
}
// The panel comes in over the Board's right side. The card picked moves along ahead of it, as far as
// it must and no further, so it stays in sight beside its details: frame by frame while the drawer
// slides, then a short glide when the drawer is already open.
let clearing = 0
function keepClear(id: string) {
  cancelAnimationFrame(clearing)
  const still = stillMotion()
  const begun = performance.now()
  let last = NaN
  // Whether the drawer has begun to slide: on a busy machine it can take a while to start.
  let moved = false
  const step = (now: number) => {
    const card = cardEls.get(id)
    const sc = columnsEl.value
    if (!card || !sc || boardStore.selected !== id) return
    const box = sc.getBoundingClientRect()
    const drawer = document.querySelector<HTMLElement>('#sheet-side .scene-drawer')
    const d = drawer?.getBoundingClientRect()
    const edge = d?.width ? Math.min(box.right, d.left) : box.right
    const r = card.getBoundingClientRect()
    const margin = 16
    // Never so far that the card's own left edge goes out of sight.
    const over = Math.min(r.right + margin - edge, r.left - margin - box.left)
    const sliding = !Number.isNaN(last) && edge !== last
    last = edge
    if (sliding) moved = true
    if (over > 0.5)
      sc.scrollLeft += sliding || still ? over : Math.max(over * 0.3, Math.min(over, 2))
    // Done once the drawer has come to rest with the card clear of it, or when it was already open.
    else if (!sliding && (moved || now - begun > 1000)) return
    if (now - begun < 2000) clearing = requestAnimationFrame(step)
  }
  clearing = requestAnimationFrame(step)
}
watch(
  () => boardStore.selected,
  (id) => {
    if (id && cardsMode.value) keepClear(id)
  },
)
onBeforeUnmount(() => cancelAnimationFrame(clearing))
/** A click on the Board around the cards closes the panel. */
function onBoardClick(e: MouseEvent) {
  if (!(e.target as HTMLElement).closest('.slot, button, a, input')) boardStore.selected = null
}
// The panel follows its scene from one view of the Board to another; another project closes it.
watch(
  () => workspace.currentId,
  () => (boardStore.selected = null),
)
/** Every view's details open in the panel; a Timeline scene with no story time, at its story time. */
function showDetails(id: string, field: 'storyTime' | null = null) {
  boardStore.detailsField = field
  boardStore.selected = id
}

// ---------------------------------------------------------------- actions

function openScene(id: string) {
  return router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}
/** A chapter's page in Write: its scenes as cards or a list. */
function openChapter(id: string) {
  return router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scope: `chapter:${id}` },
  })
}

// ---------------------------------------------------------------- new scenes

// A new scene starts as an empty card at the foot of its chapter, its title typed in place. Enter
// adds it and starts another; Shift and Enter add it and show it in the panel beside the Board, where
// its details are edited; Escape, or leaving it empty, cancels.
/** The chapter whose new card is being typed. */
const adding = ref<string | null>(null)
/** The scene the new one goes after, when it was asked for between two cards; else at the foot. */
const addAfter = ref<string | null>(null)
/** The composer is moving down under the scene it just added: its leaving is not a blur. */
let composerMoving = false
const draft = ref('')
let composerEl: HTMLInputElement | null = null
function setComposerEl(el: unknown) {
  composerEl = el instanceof HTMLInputElement ? el : null
}
function newScene(col: BoardColumn, after: string | null = null) {
  if (!workspace.vault || !rights.value.folder(col.folder.path)) return
  adding.value = col.key
  addAfter.value = after
  draft.value = ''
  void nextTick(() => composerEl?.focus())
}
async function addScene(col: BoardColumn, title: string, open: boolean) {
  const v = workspace.vault
  if (!v || !rights.value.folder(col.folder.path)) return
  // The chapter's or the book's default scene template, as everywhere a scene is made by hand.
  // After the last of a run of scenes outside chapters, which sits among its folder's chapters.
  // Asked for between two cards, right after the card above.
  const after = addAfter.value
  const last = after
    ? col.folder.children.find((c) => c.id === after)
    : col.loose
      ? col.nodes.at(-1)
      : undefined
  const index = last ? col.folder.children.indexOf(last) + 1 : undefined
  // No title: Shiro names it, as the book names new scenes (docs/specs/2026-11-22-scene-names.md).
  const node = await makeScene(col.folder.id, {
    ...(title ? { title } : {}),
    ...(index ? { index } : {}),
  })
  if (!node) return
  // The next one typed goes after this one, so a run of new scenes keeps the order it was typed in.
  if (after && adding.value === col.key) {
    composerMoving = true
    addAfter.value = node.id
    void nextTick(() => {
      composerEl?.focus()
      composerMoving = false
    })
  }
  workspace.touch()
  announce.value = t('board.added', { title: node.title, chapter: col.title })
  if (!open) return
  boardStore.selected = node.id
  void nextTick(() => focusCard(node.id))
}
function onComposerKey(e: KeyboardEvent, col: BoardColumn) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    const back = addAfter.value
    adding.value = null
    addAfter.value = null
    draft.value = ''
    void nextTick(() => (back ? focusCard(back) : addButtons.get(col.key)?.focus()))
    return
  }
  if (e.key !== 'Enter' || e.isComposing) return
  e.preventDefault()
  // Empty, Enter makes a scene Shiro names; leaving the card empty still makes none.
  const title = draft.value.trim()
  draft.value = ''
  // addScene reads where the scene goes before anything else, so a closing composer may forget it.
  void addScene(col, title, e.shiftKey)
  if (e.shiftKey) {
    adding.value = null
    addAfter.value = null
  }
}
/** Leaving the card adds what was typed, if anything. */
function onComposerBlur(col: BoardColumn) {
  if (adding.value !== col.key || composerMoving) return
  const title = draft.value.trim()
  adding.value = null
  draft.value = ''
  if (title) void addScene(col, title, false)
  addAfter.value = null
}
/** A new scene may go between this card and the next: not after a chapter's last, nor filtered. */
function mayInsert(col: BoardColumn, id: string) {
  return (
    !tiles.value &&
    !board.filtered.value &&
    !dragging.value &&
    col.scenes.at(-1)?.node.id !== id &&
    rights.value.folder(col.folder.path)
  )
}
const addButtons = new Map<string, HTMLElement>()
function setAddEl(id: string, el: unknown) {
  if (el instanceof HTMLElement) addButtons.set(id, el)
  else addButtons.delete(id)
}
watch(
  () => [boardStore.mode, workspace.currentId, board.filtered.value] as const,
  () => {
    adding.value = null
    addAfter.value = null
    peekFor.value = null
  },
)

/**
 * A new chapter at the end of the book, a column of its own: from the chapter template picked,
 * else the book's default (useNewChapter), with its template's scenes; a plain one starts empty.
 * A part holds what is under it: in a book that ends on a part, the chapter is the part's last.
 */
const { newChapter: makeChapter } = useNewChapter()
async function newChapter(template?: AvailableTemplate<ChapterTemplate>) {
  const v = workspace.vault
  if (!v || !rights.value.book) return
  const last = v.manuscript.children.at(-1)
  const parent = v.isPart(last) ? last! : v.manuscript
  await makeChapter(parent.id, { template: template ?? null, firstScene: false })
}
/** New chapter from a template: the book's own, its default first, then the library's. */
const chapterGroups = computed(() => {
  void workspace.version
  return templates.chapterGroups()
})

/** After a merge, from the card's menu or the bar of chosen cards: the scene that stays. */
function afterMerge(id: string) {
  chosen.value = []
  void nextTick(() => focusCard(id))
}
/** A right-click on a card outside the chosen ones acts on that card alone. */
function onCardMenu(open: boolean, id: string) {
  if (open && !chosen.value.includes(id)) chosen.value = []
}

/** List mode: the outline as a table (BoardList). */
const listMode = computed(
  () => !pluginMode.value && !!board.columns.value.length && boardStore.mode === 'list',
)
/** The cards view: what the Board shows when no other mode applies. */
const cardsMode = computed(
  () =>
    !pluginMode.value &&
    !!board.columns.value.length &&
    !['grid', 'timeline', 'list', 'charts'].includes(boardStore.mode),
)

// Cards show each scene's reading grade unless the Cards menu leaves it off: the prose worker
// counts the book while they do.
const prose = useProseStore()
const gradesOnCards = computed(() => {
  void workspace.version
  const off = workspace.vault?.project.details?.offCards
  return cardsMode.value && !(Array.isArray(off) && off.includes('reading'))
})
let stopGrades: (() => void) | null = null
watch(
  gradesOnCards,
  (on) => {
    if (on && !stopGrades) stopGrades = prose.watchGrades()
    else if (!on && stopGrades) {
      stopGrades()
      stopGrades = null
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => stopGrades?.())

/** The menu of a column's empty space: a new scene at its foot, a new chapter. */
// ---------------------------------------------------------------- a chapter's name and menu

/** A column that is a chapter (or an empty part's column): it has a name, a menu and a star. */
const isChapter = (col: BoardColumn) => !col.loose || (!!col.part && !col.total)
/** Its ⋯ menu, open: the column it belongs to. */
const colMenuFor = ref<string | null>(null)
/**
 * A double-click on a chapter's name, or Rename in its menu, names it in place, as in the Write
 * outline: Enter or leaving the field keeps the name, Escape puts it back. One the writer names
 * keeps its name as it moves; Shiro's "Chapter 3" follows its place (Vault.renameChapters).
 */
const namingCol = ref<string | null>(null)
const colDraft = ref('')
async function startColNaming(id: string) {
  if (!sceneMenu.mayRename(id) || !rights.value.book) return
  colDraft.value = workspace.vault?.node(id)?.title ?? ''
  namingCol.value = id
  // After a menu closes, it gives focus back to its trigger: the field takes it after that.
  await nextTick()
  setTimeout(() => {
    const input = columnsEl.value?.querySelector<HTMLInputElement>('.colname-input')
    input?.focus()
    input?.select()
  }, 0)
}
async function endColNaming(keep: boolean) {
  const id = namingCol.value
  if (!id) return
  namingCol.value = null
  const title = colDraft.value.trim()
  const node = workspace.vault?.node(id)
  if (keep && node && title && title !== node.title) await sceneMenu.rename(id, title)
}
function keyColName(e: KeyboardEvent) {
  e.stopPropagation()
  if (e.key === 'Enter') {
    e.preventDefault()
    void endColNaming(true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    void endColNaming(false)
  }
}

function columnNew(col: BoardColumn): NewItem[] {
  return [
    ...(!board.filtered.value && rights.value.folder(col.folder.path)
      ? [
          {
            id: 'scene',
            label: t('board.newSceneIn', { chapter: col.title }),
            icon: Plus,
            run: () => newScene(col),
          },
        ]
      : []),
    ...(!board.filtered.value && rights.value.book
      ? [
          {
            id: 'chapter',
            label: t('itemMenu.newChapter'),
            icon: FolderPlus,
            run: () => void newChapter(),
          },
          ...(chapterGroups.value.book.length || chapterGroups.value.more.length
            ? [
                {
                  id: 'chapter-template',
                  label: t('templates.chapter.newChapter'),
                  icon: LayoutTemplate,
                  testid: 'board-new-chapter-template',
                  templates: {
                    groups: chapterGroups.value,
                    pick: (x: AvailableTemplate<ItemTemplate>) =>
                      void newChapter(x as AvailableTemplate<ChapterTemplate>),
                  },
                  run: () => {},
                },
              ]
            : []),
        ]
      : []),
  ]
}
function newSceneHere() {
  if (boardStore.mode === 'list' && onListNew.value) return onListNew.value(tabStop.value ?? null)
  const col =
    shown.value.find((c) => c.scenes.some((s) => s.node.id === tabStop.value)) ??
    shown.value[shown.value.length - 1]
  if (col) void newScene(col)
}
// Cmd+Z takes back the last change to the binder; in a text field the field's own undo runs, and
// plugins' views have their own.
const boardUndo = useBoardUndo()
const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
}
const ownUndo = computed(() => !!pluginMode.value)
useShortcuts(
  () => ({
    'board-new-scene': newSceneHere,
    'board-undo': (e) => (typing(e) || ownUndo.value ? LEAVE_KEYS : void boardUndo.undo()),
    'board-redo': (e) => (typing(e) || ownUndo.value ? LEAVE_KEYS : void boardUndo.redo()),
  }),
  platform.mac,
)
watch(
  () => ui.command,
  (c) => c?.name === 'new-scene' && newSceneHere(),
)

// ---------------------------------------------------------------- List mode

// List moves its rows with the same move as the cards (docs/board, "List"): it says where the
// pointer aims, and the Board picks up, shows the card in hand, renumbers, writes and lands.
const onListNew = ref<((near: string | null) => void) | null>(null)
provide(BOARD_MOVE, {
  pending,
  dragging,
  movingIds,
  refused,
  arriving,
  landed,
  liveNumbers,
  wordShift,
  shiftLabel,
  tint: (ci: number) => tint(shown.value[ci]),
  staying,
  mayTake,
  pickUp,
  moveTo,
  cancel,
  drop: () => drop(),
  onDragStart,
  onDragEnd,
  onDrop,
  accept(e: DragEvent) {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    refused.value = null
  },
  refuse(ci: number) {
    refused.value = ci
  },
  setCardEl,
  setHeadEl,
  setScroller: (el: HTMLElement | null) => (listEl.value = el),
  chosen,
  announce,
  titleOf,
  folderOf,
  onNewScene: onListNew,
})
</script>

<template>
  <div class="board">
    <EmptyState
      v-if="!board.columns.value.length"
      art="heron-empty"
      :text="
        shortcuts.keys('board-new-scene')
          ? t('board.empty', { keys: shortcuts.show('board-new-scene', platform.mac) })
          : t('board.emptyPlain')
      "
    />
    <div v-else-if="pluginMode" class="plugin-mode">
      <PluginPanel :panel-key="pluginMode" fill />
      <p v-if="plugins.written" class="written" role="status">
        {{
          t(
            'plugins.board.changed',
            { plugin: plugins.written.plugin, n: plugins.written.n },
            plugins.written.n,
          )
        }}
        <button type="button" class="link" @click="undoWritten">{{ t('structures.undo') }}</button>
      </p>
    </div>
    <BoardGrid v-else-if="boardStore.mode === 'grid'" :scene-ids="shownIds" @open="openScene" />
    <BoardCharts
      v-else-if="boardStore.mode === 'charts'"
      :scene-ids="shownIds"
      @open="openScene"
      @open-chapter="openChapter"
    />
    <BoardTimeline
      v-else-if="boardStore.mode === 'timeline'"
      :scene-ids="shownIds"
      @open="openScene"
      @details="(id) => showDetails(id, 'storyTime')"
    />
    <!-- What runs now, in one line; the book's progress, process and passes are in its drawer. -->
    <BoardNow
      v-if="board.columns.value.length && !pluginMode && (cardsMode || boardStore.mode === 'list')"
    />
    <BoardGaps v-if="cardsMode || listMode" />
    <BoardAgentNews v-if="cardsMode || listMode" />
    <p
      v-if="(cardsMode || listMode) && color.legend.value.length"
      class="legend"
      role="note"
      :aria-label="t('board.color.legend', { by: color.active.value?.name ?? '' })"
      data-testid="board-legend"
    >
      <span class="legend-by">{{ color.active.value?.name }}</span>
      <span v-for="(l, i) in color.legend.value" :key="i" class="legend-item"
        ><i :style="{ background: l.color }" aria-hidden="true" />{{ l.name }}</span
      >
    </p>
    <BoardStart v-if="showStart" @chosen="choseStart" />
    <BoardList
      v-else-if="listMode"
      :columns="shown"
      @open="openScene"
      @open-chapter="openChapter"
      @details="showDetails"
    />
    <div
      v-else-if="cardsMode"
      ref="columnsEl"
      class="columns"
      :class="{
        tiles,
        compact: compact || overview,
        few: !tiles && shown.length <= 2,
        carrying: dragging,
        overview,
      }"
      :style="{ '--col-w': `${columnWidth}px` }"
      role="list"
      @dragenter="onDragEnterBoard"
      @dragover="onDragOverBoard"
      @drop="onDrop"
      @click="onBoardClick"
    >
      <ItemMenu
        v-for="(col, ci) in shown"
        :key="col.key"
        :disabled="!rights.book && !rights.folder(col.folder.path)"
        testid="column-menu"
      >
        <section
          class="column"
          :class="{ target: pending?.col === ci && refused === null, refused: refused === ci }"
          :style="{ '--land': tint(col) }"
          role="listitem"
          :aria-label="col.title"
          :data-column="col.key"
          @dragover="onDragOverColumn($event, ci)"
        >
          <!-- The heading stays in sight while its cards scroll under it. -->
          <header :ref="(el) => setHeadEl(col.key, el)" class="colhead">
            <!-- A part's name heads the first of its columns, on a line that runs over every
                 column the part holds and stops with it; a column outside parts keeps its room. -->
            <p
              v-if="shown.some((c) => c.part)"
              class="colpart"
              :class="{
                on: !!col.part,
                joined: !!col.part && shown[ci - 1]?.part?.id === col.part.id,
              }"
              data-testid="column-part"
            >
              <span
                v-if="col.part"
                :class="shown[ci - 1]?.part?.id === col.part.id ? 'sr-only' : 'colpart-name'"
                >{{ col.part.title }}</span
              >
            </p>
            <!-- A label the whole chapter carries is said once, on a line that runs over every
                 chapter in a row that shares it; the other columns keep the line's room. -->
            <p
              v-if="shown.some((c) => c.label)"
              class="colband"
              :class="{
                on: !!col.label,
                joined: !!col.label && shown[ci - 1]?.label?.name === col.label.name,
              }"
              :style="col.label ? { '--band': `var(--label-${col.label.color})` } : undefined"
              data-testid="column-label"
            >
              <span
                v-if="col.label"
                :class="shown[ci - 1]?.label?.name === col.label.name ? 'sr-only' : 'colband-name'"
                >{{ col.label.name }}</span
              >
            </p>
            <h2 class="colh">
              <span
                v-if="col.steps.length"
                class="colring"
                role="img"
                :aria-label="stepsLabel(col)"
                :title="stepsLabel(col)"
                data-testid="column-steps"
                ><StatusRing :step="chapterStep(col)" :total="board.statuses.value.length"
              /></span>
              <span v-if="col.number !== null" class="colnum" data-testid="column-number">{{
                col.number
              }}</span>
              <!-- An empty part's column has no name under the part's. -->
              <input
                v-if="namingCol === col.folder.id"
                v-model="colDraft"
                class="coltitle colname-input"
                :aria-label="t('itemMenu.renameChapter')"
                :lang="workspace.vault?.project.language"
                data-testid="column-name-input"
                @keydown="keyColName"
                @blur="endColNaming(true)"
              />
              <span
                v-else
                class="coltitle"
                data-testid="column-title"
                @dblclick="isChapter(col) && startColNaming(col.folder.id)"
                >{{ col.loose && col.part && !col.total ? '' : col.title }}</span
              >
              <button
                v-if="!col.loose || (!!col.part && !col.total)"
                type="button"
                class="colstar tap-tall"
                :class="{ on: bookmarks.has({ kind: 'folder', id: col.folder.id }) }"
                :aria-label="t('bookmarks.addItem', { title: col.title })"
                :aria-pressed="bookmarks.has({ kind: 'folder', id: col.folder.id })"
                :title="
                  bookmarks.has({ kind: 'folder', id: col.folder.id })
                    ? t('bookmarks.remove')
                    : t('bookmarks.add')
                "
                data-testid="bookmark-chapter"
                @click="bookmarks.toggle({ kind: 'folder', id: col.folder.id })"
              >
                <Star
                  :size="14"
                  :stroke-width="1.8"
                  :fill="
                    bookmarks.has({ kind: 'folder', id: col.folder.id }) ? 'currentColor' : 'none'
                  "
                  aria-hidden="true"
                />
              </button>
              <DropdownMenuRoot
                v-if="isChapter(col) && (rights.book || rights.folder(col.folder.path))"
                :open="colMenuFor === col.key"
                @update:open="(o: boolean) => (colMenuFor = o ? col.key : null)"
              >
                <DropdownMenuTrigger
                  class="colstar colmore tap-tall"
                  :class="{ open: colMenuFor === col.key }"
                  :aria-label="t('itemMenu.chapterMenu', { title: col.title })"
                  :title="t('itemMenu.chapterMenu', { title: col.title })"
                  data-testid="column-more"
                >
                  <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent
                    class="shiro-menu"
                    align="end"
                    :side-offset="4"
                    data-testid="column-more-menu"
                    @close-auto-focus="(e: Event) => namingCol && e.preventDefault()"
                  >
                    <ChapterMenuItems :id="col.folder.id" :rename-in-place="startColNaming">
                      <template #new><NewItems :items="columnNew(col)" /></template>
                    </ChapterMenuItems>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
              <span
                v-if="!tiles && chapterWords(col, ci)"
                class="colwords"
                data-testid="column-words"
                ><span
                  v-if="shiftLabel(ci)"
                  class="colshift"
                  :class="(wordShift.get(ci) ?? 0) > 0 ? 'gain' : 'loss'"
                  aria-hidden="true"
                  >{{ shiftLabel(ci) }}</span
                >{{ chapterWords(col, ci) }}</span
              >
            </h2>
            <!-- A quiet line under the heading: the ring before the name says how far it has come. -->
            <span v-if="!tiles" class="colline" aria-hidden="true" />
            <!-- The heading's right edge, pinned with it, widens or narrows every column; remembered on this device. -->
            <ResizeGrip
              v-if="!tiles"
              side="end"
              :width="colWidth"
              :min="PANEL_WIDTHS.boardColumn.min"
              :max="PANEL_WIDTHS.boardColumn.max"
              :initial="PANEL_WIDTHS.boardColumn.default"
              :label="t('panels.resizeBoardColumns')"
              :inset="0"
              quiet
              class="colgrip"
              data-testid="column-grip"
              @update:width="ui.setPanelWidth('boardColumn', $event)"
            />
          </header>
          <SuggestedCard
            v-for="g in suggestionsAfter(col.folder.id)"
            :key="g.key"
            :suggestion="g"
            :can-keep="rights.folder(col.folder.path)"
            @discuss="discussSuggestion(g)"
          />
          <template v-for="s in col.scenes" :key="s.node.id">
            <ItemMenu testid="card-context" @open="(o: boolean) => onCardMenu(o, s.node.id)">
              <div
                :ref="(el) => setCardEl(s.node.id, el)"
                class="slot"
                role="button"
                :tabindex="s.node.id === tabStop ? 0 : -1"
                :aria-label="
                  t('board.cardLabel', {
                    title: s.node.title || t('write.untitled'),
                    synopsis: plainLines(s.info.synopsis),
                  })
                "
                aria-describedby="board-help"
                :aria-pressed="pending?.keyboard && pending.id === s.node.id ? true : undefined"
                :data-scene="s.node.id"
                :data-kept="t('review.kept')"
                :draggable="rights.folder(folderOf(s.node.id))"
                :aria-selected="chosen.includes(s.node.id) || undefined"
                :aria-current="boardStore.selected === s.node.id || undefined"
                :class="[
                  {
                    chosen: chosen.includes(s.node.id) && !(dragging && movingIds.has(s.node.id)),
                    lit: boardStore.lit.includes(s.node.id),
                    gap: dragging && movingIds.has(s.node.id),
                    arriving: arriving.includes(s.node.id),
                    landed: landed.includes(s.node.id),
                    kept: review.kept.includes(s.node.id),
                  },
                  runs.has(s.node.id) ? `run run-${runs.get(s.node.id)}` : '',
                ]"
                @dragstart="onDragStart($event, s.node.id)"
                @dragover="onDragOverCard($event, ci, s.node.id)"
                @dragend="onDragEnd"
                @click="choose($event, s.node.id)"
                @dblclick="openScene(s.node.id)"
                @focus="onCardFocus(s.node.id)"
                @keydown="onCardKey($event, s.node.id)"
              >
                <BoardTile
                  v-if="tiles"
                  :scene="s"
                  :longest="longest"
                  :tone="color.toneOf(s.node)"
                  :current="!boardStore.selected && s.node.id === workspace.lastScene"
                  :selected="boardStore.selected === s.node.id"
                  :picked="!!pending?.keyboard && pending.id === s.node.id"
                  :untitled="t('write.untitled')"
                />
                <BoardBrief
                  v-else-if="compact || overview"
                  :scene="s"
                  :number="liveNumbers.get(s.node.id) ?? null"
                  :quiet-label="!!col.label && s.label?.name === col.label.name"
                  :tone="color.toneOf(s.node)"
                  :current="!boardStore.selected && s.node.id === workspace.lastScene"
                  :selected="boardStore.selected === s.node.id"
                  :picked="!!pending?.keyboard && pending.id === s.node.id"
                  :untitled="t('write.untitled')"
                />
                <BoardCard
                  v-else
                  :scene="s"
                  :number="liveNumbers.get(s.node.id) ?? null"
                  :lone-pov="lonePov"
                  :joined="['mid', 'end'].includes(runs.get(s.node.id) ?? '')"
                  :beat-continues="beatRuns.has(s.node.id)"
                  :current="!boardStore.selected && s.node.id === workspace.lastScene"
                  :selected="boardStore.selected === s.node.id"
                  :picked="!!pending?.keyboard && pending.id === s.node.id"
                  :untitled="t('write.untitled')"
                  :face="boardStore.face"
                  :step="steps.get(s.node.id) ?? null"
                  :day-length="day"
                  :tone="color.toneOf(s.node)"
                  :can-summarize="canSummarize(s.node.id)"
                  :can-split="sceneMenu.maySplit(s.node.id)"
                  :status-menu="mayEdit(s.node.id)"
                  @split="splitCard(s.node.id)"
                  @summarize="summarize(s.node.id)"
                  @status="(v: string) => setStatus(s.node.id, v)"
                />
                <!-- Under the pointer, beside the card's menu: a peek at its text and Open in
                     Write (docs/board, "Hover actions"). -->
                <span
                  v-if="!tiles"
                  class="card-acts"
                  :class="{
                    todo: !s.node.words,
                    held: peekFor === s.node.id || menuFor === s.node.id,
                  }"
                >
                  <CardPeek
                    v-if="s.node.words && !compact && !overview"
                    :open="peekFor === s.node.id"
                    :scene="s"
                    :number="liveNumbers.get(s.node.id) ?? null"
                    :untitled="t('write.untitled')"
                    @update:open="(o: boolean) => setPeek(s.node.id, o)"
                    @write="openScene(s.node.id)"
                  />
                  <button
                    type="button"
                    class="card-act tap"
                    tabindex="-1"
                    :aria-label="
                      t(s.node.words ? 'board.openScene' : 'board.startScene', {
                        title: s.node.title || t('write.untitled'),
                      })
                    "
                    :title="s.node.words ? t('board.open') : t('board.startWriting')"
                    data-testid="card-open"
                    @keydown.stop
                    @click.stop="openScene(s.node.id)"
                    @dblclick.stop
                  >
                    <PenLine :size="14" :stroke-width="1.8" aria-hidden="true" />
                  </button>
                  <DropdownMenuRoot
                    :open="menuFor === s.node.id"
                    @update:open="(o) => (menuFor = o ? s.node.id : null)"
                  >
                    <DropdownMenuTrigger
                      class="card-act tap"
                      tabindex="-1"
                      :aria-label="t('board.menu', { title: s.node.title })"
                      @keydown.stop
                      @click.stop
                      @dblclick.stop
                    >
                      <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
                    </DropdownMenuTrigger>
                    <DropdownMenuPortal>
                      <DropdownMenuContent
                        class="shiro-menu"
                        align="end"
                        :side-offset="4"
                        @close-auto-focus.prevent="focusCard(s.node.id)"
                      >
                        <SceneMenuItems :id="s.node.id" panel @merged="afterMerge" />
                      </DropdownMenuContent>
                    </DropdownMenuPortal>
                  </DropdownMenuRoot>
                </span>
                <!-- A picked card: the check in its bottom right corner, over the outline. -->
                <span
                  v-if="
                    chosen.length > 1 &&
                    chosen.includes(s.node.id) &&
                    !(dragging && movingIds.has(s.node.id))
                  "
                  class="chosen-check"
                  aria-hidden="true"
                  ><Check :size="10" :stroke-width="3"
                /></span>
                <!-- Between two cards: a new scene right there, its title typed in place. -->
                <button
                  v-if="mayInsert(col, s.node.id)"
                  type="button"
                  class="card-insert"
                  tabindex="-1"
                  draggable="false"
                  :aria-label="
                    t('board.insertAfter', { title: s.node.title || t('write.untitled') })
                  "
                  :title="t('board.insertHere')"
                  data-testid="card-insert"
                  @keydown.stop
                  @click.stop="newScene(col, s.node.id)"
                  @dblclick.stop
                  @dragstart.prevent.stop
                >
                  <span class="card-insert-plus" aria-hidden="true"
                    ><Plus :size="12" :stroke-width="2.4"
                  /></span>
                </button>
              </div>
              <template #items>
                <ScenesMenuItems
                  v-if="chosen.length > 1 && chosen.includes(s.node.id)"
                  :ids="chosen"
                  @done="chosen = []"
                  @merged="afterMerge"
                />
                <SceneMenuItems v-else :id="s.node.id" panel @merged="afterMerge" />
              </template>
            </ItemMenu>
            <!-- A new scene asked for between two cards, typed in place under the card above. -->
            <div v-if="adding === col.key && addAfter === s.node.id && !tiles" class="composer">
              <input
                :ref="setComposerEl"
                v-model="draft"
                class="composer-input"
                :aria-label="t('board.newSceneTitle', { chapter: col.title })"
                :placeholder="t('board.composerPlaceholder')"
                aria-describedby="composer-hint"
                enterkeyhint="done"
                data-testid="scene-composer"
                @keydown="onComposerKey($event, col)"
                @blur="onComposerBlur(col)"
              />
            </div>
            <SuggestedCard
              v-for="g in suggestionsAfter(s.node.id)"
              :key="g.key"
              :suggestion="g"
              :can-keep="rights.folder(folderOf(g.after))"
              @discuss="discussSuggestion(g)"
            />
          </template>
          <button
            v-if="
              nudges && col.scenes.length && rights.folder(col.folder.path) && adding !== col.key
            "
            type="button"
            class="nudge tap-tall"
            :class="{ always: ci === shown.length - 1 }"
            :disabled="suggested.busy"
            :aria-label="t('board.nudge.nextIn', { chapter: col.title })"
            data-testid="column-nudge"
            @click.stop="nextIn(col)"
          >
            <AiMark :size="13" :busy="suggested.busyFor === col.folder.id" />{{
              suggested.busyFor === col.folder.id
                ? t('board.nudge.thinking')
                : t('board.nudge.next')
            }}
          </button>
          <div v-if="adding === col.key && !addAfter && !tiles" class="composer">
            <input
              :ref="setComposerEl"
              v-model="draft"
              class="composer-input"
              :aria-label="t('board.newSceneTitle', { chapter: col.title })"
              :placeholder="t('board.composerPlaceholder')"
              aria-describedby="composer-hint"
              enterkeyhint="done"
              data-testid="scene-composer"
              @keydown="onComposerKey($event, col)"
              @blur="onComposerBlur(col)"
            />
            <p class="composer-keys" aria-hidden="true">
              <span><kbd>↵</kbd>{{ t('board.composerAdd') }}</span>
              <span><kbd>⇧↵</kbd>{{ t('board.composerDetails') }}</span>
              <span><kbd>Esc</kbd>{{ t('board.composerCancel') }}</span>
            </p>
          </div>
          <button
            v-else-if="!tiles && !board.filtered.value && rights.folder(col.folder.path)"
            :ref="(el) => setAddEl(col.key, el)"
            type="button"
            class="add"
            :aria-label="t('board.newSceneIn', { chapter: col.title })"
            @click="newScene(col)"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('board.newScene') }}
          </button>
        </section>
        <template #items>
          <ChapterMenuItems
            v-if="isChapter(col)"
            :id="col.folder.id"
            :rename-in-place="startColNaming"
          >
            <template #new><NewItems :items="columnNew(col)" /></template>
          </ChapterMenuItems>
          <NewItems v-else :items="columnNew(col)" />
        </template>
      </ItemMenu>
      <BoardDraftColumns v-if="!tiles && !board.filtered.value" />
      <div v-if="!tiles && !board.filtered.value && rights.book" class="column newcol">
        <!-- Pinned like a heading: + Chapter on the headings' line, the suggestion under it. -->
        <div class="colhead colhead-new" data-testid="next-chapter-head">
          <p v-if="shown.some((c) => c.part)" class="colpart" aria-hidden="true" />
          <p v-if="shown.some((c) => c.label)" class="colband" aria-hidden="true" />
          <button type="button" class="add chapter" @click="newChapter()">
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('board.newChapter') }}
          </button>
          <BoardNextChapter v-if="nudges && !untouched" />
        </div>
      </div>
      <p v-if="board.filtered.value && !shown.some((c) => c.scenes.length)" class="no-match">
        {{ t('board.noMatch') }}
      </p>
    </div>
    <Transition name="sendto">
      <nav
        v-if="cardsMode && dragging && overflowing && shown.length > 2"
        class="sendto"
        :aria-label="t('board.drag.sendToLabel')"
        data-testid="board-send-to"
        @drop="onDrop"
      >
        <span class="sendto-label">{{ t('board.drag.sendTo') }}</span>
        <span
          v-for="(col, ci) in shown"
          :key="col.key"
          class="chip"
          :class="{
            on: pending?.col === ci && refused === null,
            springing: springing === ci,
            refused: !mayTake(ci),
          }"
          :style="{ '--land': tint(col) }"
          :data-chip="col.key"
          @dragenter="onChipOver($event, ci)"
          @dragover="onChipOver($event, ci)"
          @dragleave="onChipLeave"
          ><i class="chip-dot" aria-hidden="true" /><span
            v-if="col.number !== null"
            class="chip-num"
            >{{ col.number }}</span
          ><span class="chip-title">{{ col.title }}</span></span
        >
      </nav>
    </Transition>
    <Teleport to="body">
      <BoardCarry v-if="carry.active.value" :ref="setCarryEl" v-bind="carried" />
    </Teleport>
    <p id="composer-hint" class="sr-only">{{ t('board.composerHint') }}</p>
    <p id="board-help" class="sr-only">
      {{ t(rights.any ? 'board.cardHelp' : 'board.viewOnlyHelp') }}
    </p>
    <p class="sr-only" role="status" aria-live="assertive">{{ announce }}</p>
    <ReviewPill
      v-if="
        review.items.length &&
        (cardsMode || listMode) &&
        !showStart &&
        !dragging &&
        chosen.length < 2
      "
      :count="review.items.length"
      :index="review.index"
      :busy="review.busy"
      :no-keep="!rights.book"
      @step="review.step"
      @keep-all="review.keepAll()"
      @discard-all="review.discardAll()"
    />
    <BoardChosenBar
      v-if="chosen.length > 1 && !dragging"
      :ids="chosen"
      :columns="board.columns.value"
      @done="chosen = []"
      @merged="afterMerge"
    />
  </div>
</template>

<style scoped>
.slot.chosen {
  outline: 2px solid var(--ai);
  outline-offset: 2px;
  border-radius: var(--radius-card);
}
.chosen-check {
  position: absolute;
  right: -8px;
  bottom: -8px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--ai);
  color: var(--on-ink);
  box-shadow: 0 0 0 2px var(--paper);
  pointer-events: none;
}
/* The scenes of the gap the writer opened. */
.slot.lit:not(.chosen) {
  outline: 2px solid var(--warning);
  outline-offset: 2px;
  border-radius: var(--radius-card);
}
.columns.few {
  grid-auto-columns: minmax(var(--col-w), max(360px, var(--col-w)));
}
.columns.tiles {
  grid-auto-columns: 112px;
  --col-gap: 10px;
}
.columns.compact .column {
  gap: 6px;
}
.columns.tiles .column {
  gap: 4px;
}
.columns.tiles .slot {
  border-radius: 4px;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin: 0;
  padding: 4px 20px 0;
  font: var(--type-ui-body);
  font-size: 12px;
  color: var(--ink-muted);
}
.legend-by {
  font-weight: 600;
  color: var(--ink);
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.legend-item i {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}
.nudge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ai);
  font: var(--type-ui-meta);
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--dur-fast, 120ms) var(--ease, ease);
}
/* Shown while the column is pointed at or holds the focus, and always on the last one. */
.column:hover .nudge,
.column:focus-within .nudge,
.nudge.always,
.nudge:disabled {
  opacity: 1;
}
.nudge:hover {
  background: var(--ai-soft);
}
.nudge:focus-visible {
  opacity: 1;
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
@media (hover: none) {
  .nudge {
    opacity: 1;
  }
}
.board {
  position: relative;
  flex: 1;
  min-height: 0;
  /* The columns scroll in their own box, so the strips above them keep the sheet's width. */
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.plugin-mode {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.plugin-mode > .plugin-panel {
  flex: 1;
}
.written {
  margin: 0;
  padding: var(--space-2) var(--space-4);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.written .link {
  margin-left: var(--space-2);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}
.columns {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: grid;
  grid-auto-flow: column;
  /* Every column has the width the writer set (dragged from any column's edge); a book with one or
     two chapters lets them widen into the sheet. Zoomed out, a column is a narrow strip. */
  grid-auto-columns: var(--col-w, 272px);
  --col-gap: 14px;
  gap: var(--col-gap);
  align-content: start;
  align-items: start;
  /* No room above the columns: their pinned headings bring their own, so nothing shows over
     them as the cards scroll. */
  padding: 0 20px 20px;
  /* A card brought into sight by the keyboard stops under the pinned headings, not behind them. */
  scroll-padding-top: 112px;
}
/* A column's heading is pinned while its cards scroll: it keeps the sheet's surface, a little
   past its own edges so nothing shows between two headings, and no line under it. */
.colhead {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 2px;
  /* It ends on its line: the cards pass under the line itself, with no band of sheet below it. */
  padding: 10px 2px 0;
  margin-bottom: 2px;
}
/* The column that offers a new chapter: its + Chapter sits on the headings' line (centred on the
   chapter names, so it overhangs the line above and below) and the suggestion under it, both
   pinned while the cards scroll. */
/* As tall as the longest chapter, so its pinned heading stays in sight all the way down. */
.newcol {
  align-self: stretch;
}
.colhead-new {
  gap: 10px;
  padding-bottom: 8px;
}
.colhead-new > .add.chapter {
  margin: -10px 0 -3px;
}
.colhead::before {
  content: '';
  position: absolute;
  /* Its own width and the gap to its right, so the column grip in that gap stays in reach. */
  inset: 0 calc(var(--col-gap) * -1 - 1px) 0 -3px;
  z-index: -1;
  background: var(--sheet);
}
/* The grip sits in the middle of the gap between two headings. */
.colhead > .colgrip.resize-grip {
  right: calc(var(--col-gap) / -2 - 6px);
}
/* A part's name above its first column, in the heading type, then a hairline to the column's
   edge, carried over the gap from the column before when the part holds that one too: the line
   runs over what the part holds and stops where the part does. */
.colpart {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 22px;
  margin: 0;
  font: var(--type-ui-heading);
  color: var(--ink);
}
.colpart-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.colpart.on::after {
  content: '';
  flex: 1;
  min-width: 12px;
  height: 1px;
  background: var(--line-strong);
}
.colpart.joined::before {
  content: '';
  position: absolute;
  top: 50%;
  right: 100%;
  width: calc(var(--col-gap) + 4px);
  height: 1px;
  background: var(--line-strong);
}
.column {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  min-height: 80px;
}
/* A label shared by the whole chapter: its name, then a line in its colour to the column's edge,
   carried over the gap from the chapter before when that one shares it. */
.colband {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 16px;
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.colband-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.colband.on::after {
  content: '';
  flex: 1;
  min-width: 12px;
  height: 2px;
  border-radius: 1px;
  background: var(--band);
}
.colband.joined::before {
  content: '';
  position: absolute;
  top: 7px;
  right: 100%;
  width: calc(var(--col-gap) + 4px);
  height: 2px;
  background: var(--band);
}
.colh {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.colnum {
  flex: none;
  font: var(--type-mono-count);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
/* The chapter's words at the right of its heading, in the type of a card's foot. */
.colwords {
  flex: none;
  font: var(--type-ui-caption);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
  white-space: nowrap;
}
/* How far the chapter's scenes have come, as one ring before its name (StatusRing); the split by
   status is its tooltip. */
.colring {
  flex: none;
  display: inline-flex;
  align-self: center;
}
/* A quiet hairline under the heading, the same for every chapter. */
.colline {
  height: 1px;
  margin-top: 6px;
  background: var(--line);
}
.coltitle {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.colstar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  opacity: 0;
}
.column:hover .colstar,
.column[data-menu-open] .colstar,
.colstar:focus-visible,
.colstar.on {
  opacity: 1;
}
.colstar:hover {
  background: var(--hover);
  color: var(--ink);
}
.colstar.on {
  color: var(--vermilion);
}
/* The chapter's ⋯ menu: like the star, out of sight until the column is under the pointer. */
.colmore.open {
  opacity: 1;
  background: var(--hover);
  color: var(--ink);
}
/* The chapter's name, typed in place: the heading's own type, on a quiet field. */
.colname-input {
  margin: -3px -6px;
  padding: 2px 5px;
  border: 1px solid var(--focus);
  border-radius: var(--radius-md);
  background: var(--sheet);
  font: inherit;
  color: inherit;
  outline: none;
}
.slot {
  position: relative;
  border-radius: 10px;
  cursor: grab;
}
/* Moving cards (docs/board, "Moving cards"). A card gives a little under the press, as a button
   does, before it is lifted. */
.slot > :first-child {
  transition: scale var(--dur-press) var(--ease);
}
.slot:active:not(.gap) > :first-child {
  scale: 0.985;
}
.slot:active {
  cursor: grabbing;
}
/* Where the card in hand would land: a gap its size, in the colour of the chapter it is in. */
.slot.gap,
.slot.arriving {
  cursor: grabbing;
}
.slot.gap > *,
.slot.arriving > * {
  visibility: hidden;
}
.slot.gap {
  background: color-mix(in srgb, var(--land) 9%, transparent);
  outline: 1.5px dashed color-mix(in srgb, var(--land) 60%, transparent);
  outline-offset: -1.5px;
  transition:
    background-color var(--dur-slide) var(--ease),
    outline-color var(--dur-slide) var(--ease);
}
/* Just kept from Shiro's suggestions (docs/review): the dashed edge and the AI tint it waited in
   fill in and fade where it stands, with a small "Kept" for a moment. */
.slot.kept {
  border-radius: var(--radius-card);
  animation: card-kept 1.4s var(--ease-out) both;
}
.slot.kept::after {
  content: attr(data-kept);
  position: absolute;
  top: -9px;
  right: 10px;
  padding: 1px 8px;
  border-radius: 999px;
  font: var(--type-ui-caption);
  font-weight: 600;
  color: var(--success);
  background: color-mix(in srgb, var(--success) 14%, var(--sheet));
  animation: kept-tag 2.2s var(--ease) both;
  pointer-events: none;
}
@keyframes card-kept {
  0% {
    outline: 1.5px dashed color-mix(in srgb, var(--ai) 55%, var(--line));
    outline-offset: 0;
    box-shadow: inset 0 0 0 999px color-mix(in srgb, var(--ai-soft) 60%, transparent);
  }
  60% {
    outline: 1.5px solid color-mix(in srgb, var(--ai) 30%, transparent);
  }
  100% {
    outline: 1.5px solid transparent;
    box-shadow: inset 0 0 0 999px transparent;
  }
}
@keyframes kept-tag {
  0%,
  80% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
/* Just landed: it settles with a little give, and its chapter's colour rings it once. */
.slot.landed {
  outline: 2px solid transparent;
  outline-offset: 3px;
  animation: card-land var(--dur-slow) var(--ease-out);
}
@keyframes card-land {
  0% {
    scale: 1.035;
    outline-color: var(--land);
  }
  35% {
    scale: 0.992;
  }
  100% {
    scale: 1;
    outline-color: transparent;
  }
}
/* The chapter the card would land in: a faint wash in its colour, and its line drawn in it. */
.column {
  position: relative;
  border-radius: 12px;
  transition:
    background-color var(--dur-slide) var(--ease),
    box-shadow var(--dur-slide) var(--ease);
}
.column.target {
  background: color-mix(in srgb, var(--land) 5%, transparent);
  box-shadow: 0 0 0 6px color-mix(in srgb, var(--land) 5%, transparent);
}
.colline {
  transition:
    background-color var(--dur-slide) var(--ease),
    box-shadow var(--dur-slide) var(--ease);
}
.column.target .colline {
  background: var(--land);
  box-shadow: 0 1px 0 var(--land);
}
.column.refused {
  opacity: 0.55;
  transition: opacity var(--dur-slide) var(--ease);
}
/* What the chapter would gain or lose, before its words. */
.colshift {
  margin-right: 6px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  font-weight: 600;
  animation: shift-in var(--dur-slide) var(--ease-out);
}
.colshift.gain {
  color: var(--success);
  background: color-mix(in srgb, var(--success) 12%, transparent);
}
.colshift.loss {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 10%, transparent);
}
@keyframes shift-in {
  from {
    opacity: 0;
    transform: translateY(var(--rise));
  }
}
/* Send to: the book's chapters at the Board's foot while a card is in hand. */
.sendto {
  position: absolute;
  inset: auto 20px 20px;
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 6px;
  width: max-content;
  max-width: calc(100% - 40px);
  margin-inline: auto;
  padding: 6px;
  overflow-x: auto;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  scrollbar-width: none;
}
.sendto-label {
  flex: none;
  padding: 0 6px 0 10px;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.chip {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  max-width: 180px;
  padding: 5px 12px;
  border-radius: var(--radius-pill);
  font: var(--type-ui-body);
  font-size: 13px;
  color: var(--ink);
  white-space: nowrap;
  transition:
    background-color var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.chip > * {
  pointer-events: none;
}
.chip-dot {
  align-self: center;
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--land);
}
.chip-num {
  flex: none;
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.chip-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chip.on {
  background: color-mix(in srgb, var(--land) 16%, transparent);
  box-shadow: inset 0 0 0 1.5px var(--land);
}
.chip.refused {
  color: var(--ink-faint);
  opacity: 0.6;
}
/* Resting on a chapter: a ring fills round it, then the Board scrolls to it (itemSpring.ts). */
.chip.springing::after {
  content: '';
  position: absolute;
  inset: -2px;
  padding: 2px;
  border-radius: var(--radius-pill);
  background: conic-gradient(var(--land) var(--spring), transparent 0);
  -webkit-mask:
    linear-gradient(black 0 0) content-box,
    linear-gradient(black 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  animation: spring-fill 700ms linear forwards;
  pointer-events: none;
}
.sendto-enter-active {
  transition:
    opacity var(--dur-slide) var(--ease-out),
    translate var(--dur-slide) var(--ease-out);
}
.sendto-leave-active {
  transition:
    opacity var(--dur-exit) var(--ease-in),
    translate var(--dur-exit) var(--ease-in);
}
.sendto-enter-from,
.sendto-leave-to {
  opacity: 0;
  translate: 0 calc(var(--rise) * 3);
}
@media (prefers-reduced-motion: reduce) {
  .slot.landed {
    animation-name: card-land-still;
  }
  .slot:active:not(.gap) > :first-child {
    scale: 1;
  }
}
@keyframes card-land-still {
  0% {
    outline-color: var(--land);
  }
  100% {
    outline-color: transparent;
  }
}
/* A run of place: a faint rail in the gutter beside the cards it joins, from the first card,
   which says where, to the last. It sits nearer its own cards than the column before, so it is
   never read as that column's, and is a plain line with round ends: ends that turned in toward the
   cards stopped short of them and read as a box's border cut off. */
.slot.run::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: -10px;
  left: -6px;
  width: 2px;
  background: var(--line-strong);
}
.slot.run-start::before {
  top: 14px;
  border-top-left-radius: 1px;
  border-top-right-radius: 1px;
}
.slot.run-end::before {
  bottom: 14px;
  border-bottom-left-radius: 1px;
  border-bottom-right-radius: 1px;
}
.slot:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 3px;
}
/* The card whose menu is open: a soft ring, under the ring of a card chosen or focused. */
.slot[data-menu-open]:not(.chosen, :focus-visible) {
  outline: 2px solid var(--line-strong);
  outline-offset: 3px;
}
/* The card's hover actions (docs/board, "Hover actions"): Peek, Open in Write and its menu, in its
   top corner under the pointer, on the card's own fill so a long title runs under them. */
.card-acts {
  position: absolute;
  top: 6px;
  right: 6px;
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: var(--card);
  opacity: 0;
}
.card-acts.todo {
  background: var(--sheet);
}
.slot:hover .card-acts,
.slot:focus-visible .card-acts,
.slot[data-menu-open] .card-acts,
.card-acts.held {
  opacity: 1;
}
/* Over the gap under a card, its actions stay away: the pointer is after it, not on it. */
.slot:has(.card-insert:hover) .card-acts:not(.held) {
  opacity: 0;
}
.card-acts :deep(.card-act) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
.card-acts :deep(.card-act:hover),
.card-acts :deep(.card-act[data-state='open']) {
  color: var(--ink);
  background: var(--hover);
}
/* By touch there is no pointer to reveal them: the card's menu and the chapter's star stay in
   sight, quieter than when lit, and Peek and Open, which a tap on the card stands for, stay away. */
@media (pointer: coarse) {
  .colstar {
    width: 32px;
    height: 32px;
    margin: -6px 0;
  }
}
@media (hover: none) {
  .colstar,
  .card-acts {
    opacity: 0.7;
    background: transparent;
  }
  .card-acts :deep(.card-act:not(:last-child)) {
    display: none;
  }
  .card-insert {
    display: none;
  }
}
/* Between two cards, the gap under the pointer is a place for a new scene: a line in the focus ink
   with a plus at its middle. */
.card-insert {
  position: absolute;
  left: 6px;
  right: 6px;
  top: 100%;
  height: 10px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  z-index: 1;
}
.columns.compact .card-insert {
  height: 6px;
}
.card-insert::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 2px;
  translate: 0 -50%;
  border-radius: 1px;
  background: var(--focus);
  opacity: 0;
  transition: opacity var(--dur-press) var(--ease);
}
.card-insert-plus {
  position: absolute;
  left: 50%;
  top: 50%;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  translate: -50% -50%;
  border-radius: 50%;
  background: var(--focus);
  color: var(--sheet);
  opacity: 0;
  scale: 0.8;
  transition:
    opacity var(--dur-press) var(--ease),
    scale var(--dur-press) var(--ease);
}
.card-insert:hover::before,
.card-insert:hover .card-insert-plus {
  opacity: 1;
  scale: 1;
}
.add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 40px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--ink-faint);
  font: var(--type-ui-body-strong);
}
.add:hover {
  background: var(--hover);
  color: var(--ink);
}
.composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--card);
  box-shadow:
    var(--shadow-card),
    0 0 0 2px var(--focus);
}
.composer-input {
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  /* The same face as the card's title (BoardCard .title), so the scene keeps its look once added. */
  font: var(--type-ui-body-strong);
  font-weight: 600;
}
.composer-input:focus-visible {
  outline: none;
}
.composer-keys {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 0;
  font: var(--type-ui-body);
  font-size: 12px;
  color: var(--ink-faint);
}
.composer-keys span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.composer-keys kbd {
  padding: 0 4px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.no-match {
  grid-column: 1 / -1;
  margin: 40px 0;
  text-align: center;
  color: var(--ink-faint);
}
@media (max-width: 699px) {
  .legend {
    padding: 4px var(--space-4) 0;
  }
  .columns.few {
    grid-auto-columns: auto;
  }
  /* Zoomed out, the book still reads left to right: the strip scrolls on its own. */
  .columns.tiles {
    grid-auto-flow: column;
    grid-auto-columns: 96px;
  }
  /* Chapters stack: a shared label's line stays in its own chapter. */
  .colband.joined::before {
    display: none;
  }
  .columns {
    grid-auto-flow: row;
    grid-auto-columns: auto;
    /* Each chapter as tall as its cards: left to auto, the rows kept to the columns' min-height
       inside this scroller and the chapters ran over each other. */
    grid-auto-rows: max-content;
    padding: 0 var(--space-4) 20px;
  }
}
</style>
