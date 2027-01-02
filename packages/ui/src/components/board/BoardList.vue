<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { haptic } from '../../native/haptics'
import {
  addKeywords,
  asLink,
  fieldMeta,
  fieldValue,
  passCoverage,
  passesOf,
  RATING_MAX,
  sceneInfo,
  sceneKeywords,
  SCENE_STEPS,
  type SceneStep,
} from '@shiro/core'
import {
  ArrowDown,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Columns3,
  EyeOff,
  Plus,
  RotateCcw,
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
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BOARD_MOVE } from '../../composables/boardMove'
import { restingRect } from '../../composables/useFlip'
import { pageRect } from '../../uiZoom'
import { useBoard, type BoardColumn, type BoardScene } from '../../composables/useBoard'
import { useBoardRights } from '../../composables/useBoardRights'
import { useCardColor } from '../../composables/useCardColor'
import { useNewScene } from '../../composables/useNewScene'
import { useSceneDetails } from '../../composables/useSceneDetails'
import { useScenePatch } from '../../composables/useScenePatch'
import { statusTone } from '../../composables/statusSteps'
import { SPRING_MS } from '../../drop/itemSpring'
import { useBoardStore } from '../../stores/board'
import { usePassesStore } from '../../stores/passes'
import { useStructuresStore } from '../../stores/structures'
import { useSuggestedScenesStore } from '../../stores/suggestedScenes'
import { useBoardReviewStore } from '../../stores/boardReview'
import KeepMarks from '../base/KeepMarks.vue'
import { useWorkspaceStore } from '../../stores/workspace'
import ItemMenu from '../menu/ItemMenu.vue'
import PropertyHelp from '../base/PropertyHelp.vue'
import MenuRow from '../menu/MenuRow.vue'
import SceneMenuItems from '../menu/SceneMenuItems.vue'
import ScenesMenuItems from '../menu/ScenesMenuItems.vue'
import ResizeGrip from '../base/ResizeGrip.vue'
import ListCell from './ListCell.vue'
import { agentBrand } from '../write/agentBrand'
import { oldValueLine } from '../../composables/agentNews'
import { useAgentNewsStore } from '../../stores/agentNews'
import ListEditor, { type EditorHow, type EditorOption } from './ListEditor.vue'
import {
  columnMetaKey,
  listColumns,
  shownColumns,
  sortScenes,
  type ListColumn,
  type ListContext,
} from './listColumns'
import StatusRing from './StatusRing.vue'

// Board, List mode (docs/board, "List"): the outline as a table you can work in. One group per
// chapter, its heading a summary of the chapter (its status, its label, its words, its pace);
// a row per scene. The cells are edited where they are, by keyboard as in a spreadsheet; rows move
// by drag and drop exactly as cards do, through the Board's own move (boardMove.ts); several rows
// chosen are edited and moved together. The columns follow the card face, and the writer can show,
// hide, order and sort them.
// The groups follow the book's reading order (useBoard): a part's name heads the groups it holds,
// which sit a step in under it, and scenes outside any chapter are a group where they sit.
const props = defineProps<{ columns: BoardColumn[] }>()
const emit = defineEmits<{ open: [id: string]; openChapter: [id: string]; details: [id: string] }>()
const { t, n, locale } = useI18n()
// A detail an outside agent changed and the writer has not looked at yet: its cell washes in the
// agent's colour and says who changed it and what it held, as its row does in the drawer.
const agentNews = useAgentNewsStore()
const agentCells = computed(() => {
  const out = new Map<string, Map<string, { tone: string; line: string }>>()
  for (const item of Object.values(agentNews.news)) {
    const row = new Map<string, { tone: string; line: string }>()
    for (const c of cols.value) {
      const key = columnMetaKey(c)
      const f = key ? item.fields[key] : undefined
      if (!f) continue
      const by = f.by || t('alternatives.anAgent')
      const was = oldValueLine(f.from)
      const line = [
        t('agentNews.field.changed', { by }),
        was === null
          ? ''
          : was
            ? `${t('agentNews.field.was')} ${was}`
            : t('agentNews.field.wasEmpty'),
      ]
        .filter(Boolean)
        .join(' · ')
      row.set(c.id, { tone: agentBrand(by).tone, line })
    }
    if (row.size) out.set(item.scene, row)
  }
  return out
})
const agentCell = (scene: string, col: string) => agentCells.value.get(scene)?.get(col)
const workspace = useWorkspaceStore()
const boardStore = useBoardStore()
const structures = useStructuresStore()
const passesStore = usePassesStore()
const suggested = useSuggestedScenesStore()
const review = useBoardReviewStore()
const board = useBoard()
const color = useCardColor()
const rights = useBoardRights()
const details = useSceneDetails()
const { patchScenes, mayEdit } = useScenePatch()
const { newScene: makeScene } = useNewScene()
const move = inject(BOARD_MOVE)!

// ---------------------------------------------------------------- columns

const passes = computed(() => {
  void workspace.version
  return workspace.vault ? passesOf(workspace.vault.project) : []
})
const covers = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? passCoverage(v) : () => false
})
const ctx = computed<ListContext>(() => ({
  fields: board.fields.value,
  passes: passes.value,
  keywords: board.values.value.keyword.length > 0,
  structure: !!structures.book,
  lonePov: board.values.value.pov.length === 1,
}))
const allColumns = computed(() => listColumns(ctx.value))
const cols = computed(() =>
  shownColumns(
    boardStore.face,
    boardStore.list.columns[boardStore.face],
    allColumns.value,
    ctx.value,
  ),
)
const colById = (id: string) => cols.value.find((c) => c.id === id)
const povShown = computed(() => cols.value.some((c) => c.kind === 'pov'))

function nameOf(c: ListColumn): string {
  switch (c.kind) {
    case 'number':
      return t('board.table.number')
    case 'title':
      return t('board.columns.title')
    case 'synopsis':
      return t('board.columns.synopsis')
    case 'status':
      return t('board.columns.status')
    case 'label':
      return t('board.columns.label')
    case 'keywords':
      return t('board.keywords')
    case 'pov':
      return t('board.columns.pov')
    case 'cast':
      return details.nameOf('cast')
    case 'place':
      return details.nameOf('location')
    case 'storyTime':
      return details.nameOf('storyTime')
    case 'beat':
      return t('board.beat')
    case 'edited':
      return t('board.color.edited')
    case 'words':
      return t('board.columns.words')
    case 'pass':
      return c.pass?.name ?? ''
    default:
      return c.def?.name ?? ''
  }
}

/** The scene detail a column shows, for its help: Shiro's own by id, the writer's by field. */
const COLUMN_DETAIL: Partial<Record<ListColumn['kind'], string>> = {
  status: 'status',
  label: 'label',
  keywords: 'keywords',
  pov: 'pov',
  cast: 'cast',
  place: 'location',
  storyTime: 'storyTime',
  beat: 'beat',
  words: 'words',
}
/** What a column's property is for, as its header's question mark says it. */
function helpOfCol(c: ListColumn): string {
  if (c.def) return c.def.help ?? ''
  const id = COLUMN_DETAIL[c.kind]
  return id ? details.helpOf(id) : ''
}

/** Shows or hides a column for the face shown, or moves it one place. */
function setColumns(ids: string[]) {
  boardStore.setListColumns(ids)
}
function toggleColumn(id: string, on: boolean) {
  const now = cols.value.map((c) => c.id)
  if (on) {
    // Back where All details puts it among the columns shown.
    const order = allColumns.value.map((c) => c.id)
    const next = [...now, id].sort((a, b) => order.indexOf(a) - order.indexOf(b))
    setColumns(next)
  } else setColumns(now.filter((x) => x !== id))
}
function shiftColumn(id: string, by: -1 | 1) {
  const now = cols.value.map((c) => c.id)
  const i = now.indexOf(id)
  const j = i + by
  if (i < 2 || j < 2 || j >= now.length) return
  ;[now[i], now[j]] = [now[j]!, now[i]!]
  setColumns(now)
}
const customised = computed(() => !!boardStore.list.columns[boardStore.face])

// ---------------------------------------------------------------- sort

const sortCol = computed(() => {
  const s = boardStore.listSort
  return s ? (allColumns.value.find((c) => c.id === s.column) ?? null) : null
})
const sorted = computed(() => !!sortCol.value)
/** Figures read high to low first; words, low to high. */
function firstDir(c: ListColumn): 'asc' | 'desc' {
  return ['tension', 'words', 'edited'].includes(c.kind) || c.def?.type === 'rating'
    ? 'desc'
    : 'asc'
}
function sortBy(c: ListColumn, dir?: 'asc' | 'desc' | null) {
  const s = boardStore.listSort
  if (dir !== undefined) {
    boardStore.listSort = dir ? { column: c.id, dir } : null
  } else if (c.kind === 'number') boardStore.listSort = null
  else if (!s || s.column !== c.id) boardStore.listSort = { column: c.id, dir: firstDir(c) }
  else if (s.dir === firstDir(c))
    boardStore.listSort = { column: c.id, dir: s.dir === 'asc' ? 'desc' : 'asc' }
  else boardStore.listSort = null
  const now = boardStore.listSort
  move.announce.value = now
    ? t('board.table.sorted', { column: nameOf(c), dir: t(`board.table.dir.${now.dir}`) })
    : t('board.table.bookOrder')
}
function ariaSort(c: ListColumn) {
  const s = boardStore.listSort
  if (!s) return c.kind === 'number' ? 'ascending' : undefined
  return s.column === c.id ? (s.dir === 'asc' ? 'ascending' : 'descending') : undefined
}

// ---------------------------------------------------------------- groups and rows

const editedAt = (id: string) => workspace.vault?.editedAt(id) ?? null
interface Group {
  ci: number
  col: BoardColumn | null
  scenes: BoardScene[]
}
const chapterOf = computed(() => {
  const m = new Map<string, BoardColumn>()
  for (const c of props.columns) for (const s of c.scenes) m.set(s.node.id, c)
  return m
})
const groups = computed<Group[]>(() => {
  const c = sortCol.value
  if (c && boardStore.listSort) {
    const all = props.columns.flatMap((x) => x.scenes)
    return [
      {
        ci: -1,
        col: null,
        scenes: sortScenes(all, boardStore.listSort, c, {
          numbers: move.liveNumbers.value,
          statuses: board.statuses.value,
          labels: board.labels.value.map((l) => l.name),
          editedAt,
        }),
      },
    ]
  }
  return props.columns.map((col, ci) => ({ ci, col, scenes: col.scenes }))
})
const folded = (col: BoardColumn | null) =>
  !!col && !sorted.value && boardStore.list.folded.includes(col.key)
/** A new scene may be added at a chapter's foot: the book's order, nothing filtered, its role. */
const addable = (col: BoardColumn | null) =>
  !!col && !sorted.value && !board.filtered.value && rights.value.folder(col.folder.path)
const suggestionsAfter = (id: string) =>
  sorted.value || board.filtered.value ? [] : suggested.list.filter((x) => x.after === id)
const partHead = (g: Group) =>
  !!g.col?.part && props.columns[g.ci - 1]?.part?.id !== g.col.part.id ? g.col.part.title : ''

/** The rows the keyboard walks, in order: chapter headings, scenes, and each New scene row. */
const navRows = computed(() => {
  const out: string[] = []
  for (const g of groups.value) {
    if (g.col) out.push(`c:${g.col.key}`)
    if (folded(g.col)) continue
    for (const s of g.scenes) out.push(s.node.id)
    if (addable(g.col)) out.push(`a:${g.col!.key}`)
  }
  return out
})
const isScene = (row: string) => !row.startsWith('c:') && !row.startsWith('a:')
const sceneRows = computed(() => navRows.value.filter(isScene))
const shownScenes = computed(() => groups.value.flatMap((g) => g.scenes))

// ---------------------------------------------------------------- the cursor

const table = ref<HTMLTableElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
onMounted(() => move.setScroller(listEl.value))
onBeforeUnmount(() => move.setScroller(null))

// ---------------------------------------------------------------- widths

// Every column has a width, so the table lays out fixed and nothing runs under its neighbour. A
// column the writer dragged keeps that width (per book, on this device); the others fit what they
// hold when the list opens: the table is laid out once at its natural size, without wrapping, and
// each column takes what it measured, within its bounds. The synopsis, which wraps, takes the room
// left over. Double-clicking a column's edge lets it fit its content again.
const NUM_W = 52
const END_W = 36
function bounds(c: ListColumn): { min: number; max: number } {
  if (c.kind === 'title') return { min: 140, max: 520 }
  if (c.kind === 'synopsis') return { min: 160, max: 900 }
  return { min: 56, max: 420 }
}
/** Widths fitted to the content, for the columns the writer has not dragged. */
const fitted = ref<Record<string, number>>({})
const measuring = ref(false)
function widthOf(c: ListColumn): number {
  if (c.kind === 'number') return NUM_W
  const b = bounds(c)
  const w = boardStore.list.widths[c.id] ?? fitted.value[c.id]
  if (w) return Math.min(b.max, Math.max(b.min, w))
  return c.kind === 'title' ? 240 : c.kind === 'synopsis' ? 320 : 96
}
const titleW = computed(() => {
  const c = cols.value.find((x) => x.kind === 'title')
  return c ? widthOf(c) : 240
})
const tableW = computed(() => cols.value.reduce((sum, c) => sum + widthOf(c), END_W))
let fitting = false
async function fit() {
  if (fitting || !table.value || !listEl.value) return
  fitting = true
  const el = listEl.value
  const at = { left: el.scrollLeft, top: el.scrollTop }
  measuring.value = true
  await nextTick()
  const heads = new Map<string, HTMLElement>()
  for (const th of table.value?.querySelectorAll<HTMLElement>('thead th[data-col]') ?? [])
    heads.set(th.dataset.col!, th)
  const next: Record<string, number> = {}
  let synopsis: ListColumn | null = null
  let used = END_W
  for (const c of cols.value) {
    if (c.kind === 'number') {
      used += NUM_W
      continue
    }
    if (c.kind === 'synopsis') {
      synopsis = c
      continue
    }
    const th = heads.get(c.id)
    const b = bounds(c)
    // A little air past the widest cell, so a title that fits does not sit on the edge.
    const w = th ? th.offsetWidth + 12 : widthOf(c)
    next[c.id] = Math.min(b.max, Math.max(b.min, w))
    used += boardStore.list.widths[c.id] ?? next[c.id]!
  }
  if (synopsis) {
    const b = bounds(synopsis)
    const pad = 40
    next[synopsis.id] = Math.min(560, Math.max(280, el.clientWidth - pad - used, b.min))
  }
  fitted.value = next
  measuring.value = false
  await nextTick()
  el.scrollLeft = at.left
  el.scrollTop = at.top
  fitting = false
}
// Fits again when what the columns hold changes shape: other columns, rows, density or language.
const fitKey = computed(() =>
  [
    cols.value.map((c) => c.id).join(','),
    shownScenes.value.length,
    groups.value.length,
    boardStore.list.density,
    locale.value,
  ].join('|'),
)
onMounted(() => void fit())
watch(fitKey, () => void fit(), { flush: 'post' })
/** Whether the writer has dragged any column shown. */
const sized = computed(() => cols.value.some((c) => boardStore.list.widths[c.id] !== undefined))
function fitAll() {
  for (const c of cols.value) boardStore.setListWidth(c.id, null)
  void fit()
}
function resizeLabel(c: ListColumn) {
  return t('board.table.resize', { column: nameOf(c) })
}

/** The cell the keyboard is on: its row (a scene, `c:` a chapter, `a:` its New scene row) and column. */
const cursor = ref<{ row: string; col: string }>({ row: '', col: 'title' })
const tabRow = computed(() => {
  const want = cursor.value.row || workspace.lastScene || ''
  return navRows.value.includes(want) ? want : (navRows.value[0] ?? '')
})
/** A heading and a New scene row have one cell the keyboard stops on, the title. */
const colFor = (row: string, col: string) => (isScene(row) && colById(col) ? col : 'title')
const isTab = (row: string, col: string) =>
  row === tabRow.value && colFor(row, cursor.value.col) === col

function cellEl(row: string, col: string): HTMLElement | null {
  return (
    table.value?.querySelector<HTMLElement>(
      `[data-row="${CSS.escape(row)}"] > [data-col="${CSS.escape(colFor(row, col))}"]`,
    ) ?? null
  )
}
function focusCell(row: string, col = cursor.value.col) {
  cursor.value = { row, col }
  void nextTick(() => {
    const el = cellEl(row, col)
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}
/** The panel beside the Board follows the keyboard from scene to scene, as it does on Cards. */
function onCellFocus(row: string, col: string) {
  cursor.value = { row, col: isScene(row) ? col : cursor.value.col }
  if (isScene(row) && boardStore.selected && boardStore.selected !== row && !move.pending.value)
    boardStore.selected = row
}
/** The Board focuses a row after a move: the keyboard goes on from the cell it was on. */
function onRowFocus(e: FocusEvent, row: string) {
  if (e.target === e.currentTarget) focusCell(row)
}

// ---------------------------------------------------------------- several scenes

const chosen = move.chosen
let anchor: string | null = null
function chooseRange(to: string) {
  const list = sceneRows.value
  const a = list.indexOf(anchor ?? to)
  const b = list.indexOf(to)
  if (a < 0 || b < 0) return
  chosen.value = list.slice(Math.min(a, b), Math.max(a, b) + 1)
}
function chooseClick(e: MouseEvent, row: string) {
  if (e.shiftKey) {
    anchor ??= isScene(cursor.value.row) ? cursor.value.row : row
    chooseRange(row)
  } else {
    chosen.value = chosen.value.includes(row)
      ? chosen.value.filter((x) => x !== row)
      : [...chosen.value, row]
    anchor = row
  }
  cursor.value = { ...cursor.value, row }
}
/** An edit made in a row that is chosen goes to every chosen scene. */
const targetsOf = (row: string) =>
  chosen.value.length > 1 && chosen.value.includes(row) ? [...chosen.value] : [row]

// ---------------------------------------------------------------- editing

interface Editing {
  row: string
  col: string
  rect: { left: number; top: number; width: number; height: number }
  kind: 'text' | 'long' | 'rich' | 'choice' | 'shift'
  value: string
  label: string
  options?: EditorOption[]
  suggestions?: string[]
  inputType?: 'text' | 'number' | 'date'
  typed?: string
  many: number
}
const editing = ref<Editing | null>(null)
let editedAtTime = 0

const node = (id: string) => workspace.vault?.node(id) ?? null
const unique = (list: string[]) => [...new Set(list.filter(Boolean))]
const minus = (c: string) => (c === '-' ? '−' : '+')
const TURN_COLORS: Record<string, string> = {
  up: 'var(--label-moss)',
  down: 'var(--label-vermilion)',
  flat: 'var(--label-slate)',
}
const turnHow = (k: string) => (k[0] === k[1] ? 'flat' : k[1] === '+' ? 'up' : 'down')
const ratingOptions = (): EditorOption[] => [
  { value: '', label: t('board.table.clear') },
  ...Array.from({ length: RATING_MAX }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
]

/** What a cell's editor offers, and the value it starts from. */
function spec(
  c: ListColumn,
  row: string,
): Omit<Editing, 'row' | 'col' | 'rect' | 'typed' | 'many' | 'label'> | null {
  const x = node(row)
  if (!x) return null
  const info = sceneInfo(x)
  const values = board.values.value
  switch (c.kind) {
    case 'title':
      return { kind: 'text', value: x.title }
    case 'synopsis':
      return { kind: 'rich', value: info.synopsis }
    case 'status':
      return {
        kind: 'choice',
        value: info.status ?? '',
        options: [
          { value: '', label: t('board.noStatus') },
          ...board.statuses.value.map((s, i) => ({
            value: s,
            label: s,
            color: statusTone(i, board.statuses.value.length),
          })),
        ],
      }
    case 'label':
      return {
        kind: 'choice',
        value: info.label ?? '',
        options: [
          { value: '', label: t('scene.noLabel') },
          ...board.labels.value.map((l) => ({
            value: l.name,
            label: l.name,
            color: `var(--label-${l.color})`,
          })),
        ],
      }
    case 'keywords':
      return { kind: 'text', value: sceneKeywords(x).join(', '), suggestions: values.keyword }
    case 'pov':
      return {
        kind: 'text',
        value: info.pov ?? '',
        suggestions: unique([...values.pov, ...values.with]),
      }
    case 'cast':
      return {
        kind: 'text',
        value: info.cast.filter((p) => p !== info.pov).join(', '),
        suggestions: values.with,
      }
    case 'place':
      return { kind: 'text', value: info.location ?? '', suggestions: values.where }
    case 'storyTime':
      return { kind: 'text', value: info.storyTime ?? '' }
    case 'pass':
      return {
        kind: 'choice',
        value: c.pass ? (covers.value(c.pass.id, row) ? stepOf(row, c.pass.id) : '') : '',
        options: SCENE_STEPS.map((s) => ({ value: s, label: t(`revise.steps.${s}`) })),
      }
    case 'shift':
      return {
        kind: 'shift',
        value: typeof x.meta[c.def!.key] === 'string' ? (x.meta[c.def!.key] as string) : '',
        options: [
          { value: '', label: t('board.table.noShift') },
          ...['++', '+-', '-+', '--'].map((k) => ({
            value: k,
            label: t('board.shift.option', {
              from: minus(k[0]!),
              to: minus(k[1]!),
              how: t(`board.shift.quiet.${turnHow(k)}`),
            }),
            color: TURN_COLORS[turnHow(k)],
          })),
        ],
      }
    case 'tension':
    case 'field': {
      const def = c.def!
      const v = fieldValue(x, def)
      const text = v === null || v === false ? '' : Array.isArray(v) ? v.join(', ') : String(v)
      switch (def.type) {
        case 'rating':
          return { kind: 'choice', value: text, options: ratingOptions() }
        case 'list':
          return {
            kind: 'choice',
            value: text,
            options: [
              { value: '', label: t('board.table.clear') },
              ...(def.options ?? []).map((o) => ({
                value: o,
                label: o,
                ...(def.colors?.[o] ? { color: `var(--label-${def.colors[o]})` } : {}),
              })),
            ],
          }
        case 'number':
          return { kind: 'text', value: text, inputType: 'number' }
        case 'date':
          return { kind: 'text', value: text, inputType: 'date' }
        case 'tags':
          return { kind: 'text', value: text, suggestions: def.options ?? [] }
        case 'entry':
        case 'entries':
          return {
            kind: 'text',
            value: text,
            suggestions: unique([...values.with, ...values.where]),
          }
        case 'shift':
          return null
        case 'checkbox':
          return null
        default:
          return { kind: def.long ? 'long' : 'text', value: text }
      }
    }
    default:
      return null
  }
}
function stepOf(row: string, pass: string): SceneStep {
  const x = node(row)
  if (!x) return 'todo'
  const raw = x.meta.passes as Record<string, unknown> | undefined
  const v = raw?.[pass]
  const s = typeof v === 'string' ? v : (v as { step?: string } | undefined)?.step
  return (SCENE_STEPS as readonly string[]).includes(s ?? '') ? (s as SceneStep) : 'todo'
}

const editable = (c: ListColumn | undefined, row: string) =>
  !!c && c.editable && isScene(row) && mayEdit(row) && !move.pending.value

function startEdit(row: string, colId: string, typed?: string) {
  const c = colById(colId)
  if (!c || !isScene(row)) return
  if (!mayEdit(row)) {
    move.announce.value = t('board.viewOnlyHelp')
    return
  }
  if (!editable(c, row)) return
  if (c.def?.type === 'checkbox') return void toggleBox(row, c)
  const s = spec(c, row)
  const el = cellEl(row, colId)
  if (!s || !el) return
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  const r = pageRect(el)
  const many = targetsOf(row).length
  editedAtTime = performance.now()
  editing.value = {
    ...s,
    row,
    col: colId,
    rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    label: t('board.table.editing', {
      column: nameOf(c),
      title: node(row)?.title || t('write.untitled'),
    }),
    many: c.kind === 'title' ? 1 : many,
    ...(typed !== undefined ? { typed } : {}),
  }
}
async function commit(value: string, how: EditorHow) {
  const ed = editing.value
  editing.value = null
  if (!ed) return
  if (value !== ed.value || ed.many > 1) await save(ed.row, ed.col, value)
  after(ed.row, ed.col, how)
}
function cancelEdit() {
  const ed = editing.value
  editing.value = null
  if (ed) focusCell(ed.row, ed.col)
}
/** Where the keyboard goes once a value is kept: down after Enter, across after Tab. */
function after(row: string, col: string, how: EditorHow) {
  if (how === 'blur') return
  if (how === 'enter') {
    const list = sceneRows.value
    const next = list[list.indexOf(row) + 1]
    return focusCell(next ?? row, col)
  }
  const ids = cols.value.map((c) => c.id)
  const i = ids.indexOf(col) + (how === 'tab' ? 1 : -1)
  focusCell(row, ids[Math.max(0, Math.min(ids.length - 1, i))]!)
}
function onListScroll() {
  // The editor sits over its cell: scrolling the table away keeps what was typed and closes it.
  if (editing.value && performance.now() - editedAtTime > 200) {
    const ed = editing.value
    const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      '[data-testid="list-editor"] .field',
    )
    void commit(el && 'value' in el ? el.value : ed.value, 'blur')
  }
}

const split = (raw: string) =>
  raw
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

/** Writes what a cell was given to its scene, or to every chosen scene. */
async function save(row: string, colId: string, raw: string) {
  const c = colById(colId)
  const v = workspace.vault
  if (!c || !v) return
  const ids = c.kind === 'title' ? [row] : targetsOf(row)
  const link = (s: string) => (s.trim() ? asLink(s.trim()) : undefined)
  switch (c.kind) {
    case 'title': {
      const title = raw.trim()
      if (title && title !== node(row)?.title) await workspace.renameDoc(row, title)
      return
    }
    case 'synopsis':
      await patchScenes(ids, { synopsis: raw.trim() || undefined })
      break
    case 'status':
      await patchScenes(ids, { status: raw || undefined })
      break
    case 'label':
      await patchScenes(ids, { label: raw || undefined })
      break
    case 'keywords': {
      const known = board.keywords.value
      const list = unique(
        split(raw).map(
          (k) => known.find((x) => x.name.toLowerCase() === k.toLowerCase())?.name ?? k,
        ),
      )
      if (list.length) await addKeywords(v, list)
      await patchScenes(ids, { keywords: list.length ? list : undefined })
      break
    }
    case 'pov':
      await patchScenes(ids, { pov: link(raw) })
      break
    case 'cast': {
      const list = split(raw).map(asLink)
      await patchScenes(ids, { cast: list.length ? list : undefined })
      break
    }
    case 'place':
      await patchScenes(ids, { location: link(raw) })
      break
    case 'storyTime':
      await patchScenes(ids, { story_time: raw.trim() || undefined })
      break
    case 'shift':
      await patchScenes(ids, { [c.def!.key]: raw || undefined })
      break
    case 'pass': {
      const pass = c.pass!
      const list = ids.filter((id) => covers.value(pass.id, id) && mayEdit(id))
      const write = async () => {
        for (const id of list) await passesStore.setStep(id, pass.id, raw as SceneStep)
      }
      if (list.length > 1) await v.history.batch({}, write)
      else await write()
      break
    }
    case 'tension':
    case 'field': {
      const def = c.def!
      const value =
        def.type === 'tags' || def.type === 'entries' ? split(raw) : raw.trim() === '' ? '' : raw
      await patchScenes(ids, { [def.key]: fieldMeta(def, value) })
      break
    }
    default:
      return
  }
  if (ids.length > 1)
    move.announce.value = t('board.table.setMany', { n: ids.length, column: nameOf(c) })
}
async function toggleBox(row: string, c: ListColumn) {
  const x = node(row)
  if (!x || !c.def) return
  const on = fieldValue(x, c.def) === true
  await patchScenes(targetsOf(row), { [c.def.key]: on ? undefined : true })
}
/** Delete or Backspace on a cell empties it. */
async function clearCell(row: string, colId: string) {
  const c = colById(colId)
  if (!editable(c, row) || c!.kind === 'title') return
  if (c!.kind === 'pass') return save(row, colId, 'todo')
  await save(row, colId, '')
}

// ---------------------------------------------------------------- keyboard

let altMove = false
/** One step for the scene in hand: across the end of a chapter to the next one that takes it. */
function step(dir: 1 | -1) {
  const p = move.pending.value
  if (!p) return
  if (dir < 0 && p.index > 0) return move.moveTo(p.col, p.index - 1)
  if (dir > 0 && p.index < move.staying(p.col).length) return move.moveTo(p.col, p.index + 1)
  for (let ci = p.col + dir; ci >= 0 && ci < props.columns.length; ci += dir) {
    if (!move.mayTake(ci)) continue
    const col = props.columns[ci]!
    if (folded(col)) boardStore.fold(col.key, false)
    return move.moveTo(ci, dir > 0 ? 0 : move.staying(ci).length)
  }
}
function onAltUp(e: KeyboardEvent) {
  if (e.key !== 'Alt' || !altMove) return
  altMove = false
  if (move.pending.value?.keyboard) void move.drop()
}
onMounted(() => window.addEventListener('keyup', onAltUp))
onBeforeUnmount(() => window.removeEventListener('keyup', onAltUp))

function onKey(e: KeyboardEvent) {
  if (editing.value || e.isComposing) return
  const td = (e.target as HTMLElement).closest<HTMLElement>('[data-col]')
  const tr = td?.closest<HTMLElement>('[data-row]')
  if (!td || !tr || (e.target as HTMLElement).tagName === 'INPUT') return
  const row = tr.dataset.row!
  const colId = td.dataset.col!
  const key = e.key
  const mod = e.metaKey || e.ctrlKey
  const p = move.pending.value

  // A scene in hand: the arrows move it, Space or Enter drops it, Escape puts it back.
  if (p?.keyboard) {
    if (key === 'ArrowUp' || key === 'ArrowDown') step(key === 'ArrowUp' ? -1 : 1)
    else if ((key === ' ' || key === 'Enter') && !altMove) void move.drop()
    else if (key === 'Escape') {
      altMove = false
      move.cancel()
    } else if (key !== 'Tab' && key !== 'Alt') return
    e.preventDefault()
    return
  }
  if (e.altKey && (key === 'ArrowUp' || key === 'ArrowDown') && isScene(row)) {
    e.preventDefault()
    if (sorted.value) {
      move.announce.value = t('board.table.sortedNoMove')
      return
    }
    if (!move.pickUp(row, true)) return
    altMove = true
    step(key === 'ArrowUp' ? -1 : 1)
    return
  }

  const rows = navRows.value
  const at = rows.indexOf(row)
  const ids = cols.value.map((c) => c.id)
  const ci = ids.indexOf(colFor(row, cursor.value.col))
  const go = (i: number) => {
    const r = rows[Math.max(0, Math.min(rows.length - 1, i))]
    if (r) focusCell(r, cursor.value.col)
  }
  const across = (i: number) => focusCell(row, ids[Math.max(0, Math.min(ids.length - 1, i))]!)
  const c = colById(colId)

  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const d = key === 'ArrowDown' ? 1 : -1
    if (e.shiftKey && isScene(row)) {
      const list = sceneRows.value
      const next = list[list.indexOf(row) + d]
      if (!next) return e.preventDefault()
      anchor ??= row
      chooseRange(next)
      focusCell(next, cursor.value.col)
    } else if (mod) go(d > 0 ? rows.length - 1 : 0)
    else go(at + d)
  } else if (key === 'ArrowRight' || key === 'ArrowLeft') {
    const d = key === 'ArrowRight' ? 1 : -1
    if (row.startsWith('c:')) boardStore.fold(row.slice(2), d < 0)
    else if (isScene(row)) across(mod ? (d > 0 ? ids.length - 1 : 0) : ci + d)
    else return
  } else if (key === 'Home' || key === 'End') {
    if (mod) go(key === 'Home' ? 0 : rows.length - 1)
    else if (isScene(row)) across(key === 'Home' ? 0 : ids.length - 1)
  } else if (key === 'PageDown' || key === 'PageUp') go(at + (key === 'PageDown' ? 10 : -10))
  else if (key === 'Enter') {
    if (row.startsWith('c:')) {
      if (mod) emit('openChapter', row.slice(2))
      else
        boardStore.fold(
          row.slice(2),
          !folded(props.columns.find((x) => `c:${x.key}` === row) ?? null),
        )
    } else if (row.startsWith('a:')) startAdd(row.slice(2))
    else if (mod) emit('open', row)
    else if (!c?.editable) emit('details', row)
    else startEdit(row, colId)
  } else if (key === 'F2' && isScene(row)) startEdit(row, colId)
  else if (key === ' ') {
    if (!isScene(row)) return
    if (c?.kind === 'number') {
      if (sorted.value) move.announce.value = t('board.table.sortedNoMove')
      else move.pickUp(row, true)
    } else if (c?.def?.type === 'checkbox') startEdit(row, colId)
    else boardStore.selected = boardStore.selected === row ? null : row
  } else if (key === 'Escape') {
    if (chosen.value.length) chosen.value = []
    else if (boardStore.selected) boardStore.selected = null
    else return
  } else if ((key === 'Delete' || key === 'Backspace') && isScene(row)) void clearCell(row, colId)
  else if (mod && key.toLowerCase() === 'a' && isScene(row)) {
    chosen.value = [...sceneRows.value]
    move.announce.value = t('board.chosen', { n: chosen.value.length })
  } else if (isScene(row) && key.length === 1 && !mod && !e.altKey && editable(c, row)) {
    // Fill as you go: a figure in a rating sets it and steps down to the next scene.
    if (c!.def?.type === 'rating' && /\d/.test(key)) {
      const v = key === '0' ? RATING_MAX : Number(key)
      void save(row, colId, String(v))
      const list = sceneRows.value
      focusCell(list[list.indexOf(row) + 1] ?? row, colId)
    } else startEdit(row, colId, key)
  } else return
  e.preventDefault()
}

// ---------------------------------------------------------------- the pointer

let pressedOn: HTMLElement | null = null
let wasFocused = false
function onCellDown(e: PointerEvent) {
  pressedOn = e.currentTarget as HTMLElement
  wasFocused = document.activeElement === pressedOn
}
function onCellClick(e: MouseEvent, row: string, colId: string) {
  if ((e.target as HTMLElement).closest('button, a, input')) return
  if (isScene(row) && (e.shiftKey || e.metaKey || e.ctrlKey)) {
    chooseClick(e, row)
    return
  }
  if (chosen.value.length && !chosen.value.includes(row)) chosen.value = []
  const again = wasFocused && pressedOn === e.currentTarget
  focusCell(row, colId)
  if (!isScene(row)) return
  anchor = row
  if (boardStore.selected) boardStore.selected = row
  if (again) startEdit(row, colId)
}
function onCellDouble(row: string, colId: string) {
  const c = colById(colId)
  if (!isScene(row)) return
  if (c?.kind === 'number') emit('open', row)
  else if (c && editable(c, row)) startEdit(row, colId)
  else emit('details', row)
}
function showDetails(id: string) {
  focusCell(id, 'title')
  emit('details', id)
}

// ---------------------------------------------------------------- moving rows

const canDrag = (id: string) =>
  !sorted.value && !editing.value && rights.value.folder(move.folderOf(id))
const pendingIs = (id: string) => move.pending.value?.keyboard && move.pending.value.id === id

function onOverRow(e: DragEvent, ci: number, id: string) {
  const p = move.pending.value
  if (!p || p.keyboard) return
  if (!move.mayTake(ci)) return move.refuse(ci)
  move.accept(e)
  if (move.movingIds.value.has(id)) return
  const r = restingRect(e.currentTarget as HTMLElement)
  const h = move.staying(ci).findIndex((s) => s.node.id === id)
  if (h < 0) return
  // Past the middle by a little before the gap changes sides, so it does not flicker there.
  const mid = r.top + r.height / 2
  const dead = r.height * 0.18
  const at = p.col === ci ? p.index : -1
  const below =
    at === h ? e.clientY > mid + dead : at === h + 1 ? e.clientY > mid - dead : e.clientY > mid
  const i = h + (below ? 1 : 0)
  if (p.col !== ci || p.index !== i) move.moveTo(ci, i)
}
let springTimer: ReturnType<typeof setTimeout> | undefined
const springing = ref<string | null>(null)
function clearSpring() {
  clearTimeout(springTimer)
  springTimer = undefined
  springing.value = null
}
/** Over a chapter's heading the scene goes first; a folded chapter takes it last, and opens. */
function onOverChapter(e: DragEvent, ci: number) {
  const p = move.pending.value
  const col = props.columns[ci]
  if (!p || p.keyboard || !col) return
  if (!move.mayTake(ci)) return move.refuse(ci)
  move.accept(e)
  const shut = folded(col)
  const i = shut ? move.staying(ci).length : 0
  if (p.col !== ci || p.index !== i) move.moveTo(ci, i)
  if (!shut || springing.value === col.key) return
  clearSpring()
  springing.value = col.key
  springTimer = setTimeout(() => {
    springing.value = null
    boardStore.fold(col.key, false)
  }, SPRING_MS)
}
function onLeaveChapter(e: DragEvent) {
  const to = e.relatedTarget
  if (to instanceof Node && (e.currentTarget as HTMLElement).contains(to)) return
  clearSpring()
}
/** Below a chapter's last scene: its end. */
function onOverEnd(e: DragEvent, ci: number) {
  const p = move.pending.value
  if (!p || p.keyboard) return
  if (!move.mayTake(ci)) return move.refuse(ci)
  move.accept(e)
  const end = move.staying(ci).length
  if (p.col !== ci || p.index !== end) move.moveTo(ci, end)
}
/** Anywhere else in the table the scene keeps its last place, rather than the drop being refused. */
function onOverList(e: DragEvent) {
  const p = move.pending.value
  if (!p || p.keyboard || e.defaultPrevented) return
  move.accept(e)
}
function onEnterList(e: DragEvent) {
  const p = move.pending.value
  if (!p || p.keyboard) return
  const body = (e.target as HTMLElement).closest?.<HTMLElement>('[data-group]')
  const ci = body ? Number(body.dataset.group) : -1
  if (ci >= 0 && !move.mayTake(ci)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
}
function onDrop(e: DragEvent) {
  clearSpring()
  const p = move.pending.value
  // A folded chapter opens to show where the scene went.
  const col = p ? props.columns[p.col] : null
  if (col && folded(col)) boardStore.fold(col.key, false)
  if (p) haptic('drop')
  move.onDrop(e)
}
function onDragEnd(e: DragEvent) {
  clearSpring()
  move.onDragEnd(e)
}

// ---------------------------------------------------------------- new scenes

// A New scene row at each chapter's foot: the title typed in place. Enter adds it and starts the
// next; Tab adds it and goes on to its description; Shift and Enter add it and show it in the
// panel; Escape, or leaving it empty, cancels.
const adding = ref<string | null>(null)
const draft = ref('')
const composer = ref<HTMLInputElement | null>(null)
function setComposer(el: unknown) {
  composer.value = el instanceof HTMLInputElement ? el : null
}
/** `key`: the group's own (`BoardColumn.key`), as its rows carry it. */
function startAdd(key: string) {
  const col = props.columns.find((c) => c.key === key)
  if (!col || !addable(col)) return
  if (folded(col)) boardStore.fold(key, false)
  adding.value = key
  draft.value = ''
  cursor.value = { row: `a:${key}`, col: 'title' }
  void nextTick(() => composer.value?.focus())
}
async function addScene(key: string, title: string, then: 'next' | 'details' | 'synopsis') {
  const col = props.columns.find((c) => c.key === key)
  if (!col || !rights.value.folder(col.folder.path)) return
  // After the last of a run of scenes outside chapters, which sits among its folder's chapters.
  const last = col.loose ? col.nodes.at(-1) : undefined
  const index = last ? col.folder.children.indexOf(last) + 1 : undefined
  // No title: Shiro names it, as the book names new scenes (docs/specs/2026-11-22-scene-names.md).
  const made = await makeScene(col.folder.id, {
    ...(title ? { title } : {}),
    ...(index ? { index } : {}),
  })
  if (!made) return
  workspace.touch()
  move.announce.value = t('board.added', { title: made.title, chapter: col.title })
  if (then === 'details') {
    boardStore.selected = made.id
    focusCell(made.id, 'title')
  } else if (then === 'synopsis') {
    cursor.value = { row: made.id, col: 'synopsis' }
    await nextTick()
    if (colById('synopsis')) startEdit(made.id, 'synopsis')
    else focusCell(made.id, 'title')
  }
}
function onComposerKey(e: KeyboardEvent, folderId: string) {
  if (e.isComposing) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    adding.value = null
    draft.value = ''
    focusCell(`a:${folderId}`, 'title')
    return
  }
  if (e.key !== 'Enter' && e.key !== 'Tab') return
  const title = draft.value.trim()
  // Empty, Enter makes a scene Shiro names; Tab moves on, and leaving the row makes none.
  if (!title && e.key === 'Tab') return
  e.preventDefault()
  e.stopPropagation()
  draft.value = ''
  const then = e.key === 'Tab' ? 'synopsis' : e.shiftKey ? 'details' : 'next'
  if (then !== 'next') adding.value = null
  void addScene(folderId, title, then)
}
function onComposerBlur(folderId: string) {
  if (adding.value !== folderId) return
  const title = draft.value.trim()
  adding.value = null
  draft.value = ''
  if (title) void addScene(folderId, title, 'next')
}
watch(
  () => [boardStore.mode, workspace.currentId, board.filtered.value, sorted.value] as const,
  () => (adding.value = null),
)
onMounted(() => {
  move.onNewScene.value = (near) => {
    const row = isScene(cursor.value.row) ? cursor.value.row : near
    const col = (row && chapterOf.value.get(row)) ?? props.columns[props.columns.length - 1]
    if (col) startAdd(col.key)
  }
})
onBeforeUnmount(() => (move.onNewScene.value = null))

// ---------------------------------------------------------------- chapters and totals

function chapterStep(col: BoardColumn): number {
  const list = board.statuses.value
  const last = list.length - 1
  const count = col.steps.reduce((sum, x) => sum + x.count, 0)
  if (!count || last < 1) return 0
  const total = col.steps.reduce((sum, x) => sum + Math.max(0, list.indexOf(x.key)) * x.count, 0)
  if (total === last * count) return last
  return Math.min(last - 1, Math.round(total / count))
}
function stepsLabel(col: BoardColumn): string {
  return t('board.statusLine', {
    chapter: col.title,
    list: col.steps
      .map((x) => t('board.statusCount', { status: x.key || t('board.noStatus'), n: x.count }))
      .join(', '),
  })
}
const stepColor = (key: string) => {
  const list = board.statuses.value
  if (!key) return 'var(--line-strong)'
  return statusTone(Math.max(0, list.indexOf(key)), list.length)
}
const fmt1 = (x: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(x)
const numberOf = (s: BoardScene, c: ListColumn): number | null => {
  const v = c.def ? fieldValue(s.node, c.def) : null
  return typeof v === 'number' ? v : null
}
/** A chapter's pace: each scene's tension as a bar, in the chapter's order. */
function pace(col: BoardColumn, c: ListColumn) {
  const vals = col.scenes.map((s) => numberOf(s, c))
  if (!vals.some((x) => x !== null)) return null
  const top = c.def?.type === 'rating' ? RATING_MAX : Math.max(1, ...vals.map((x) => x ?? 0))
  return {
    bars: vals.map((x, i) => ({ x: i * 5, h: x === null ? 0 : Math.max(1.5, (x / top) * 14) })),
    width: vals.length * 5,
    label: t('board.table.pace', {
      chapter: col.title,
      list: vals.map((x) => (x === null ? '–' : String(x))).join(', '),
    }),
  }
}
function average(scenes: BoardScene[], c: ListColumn): string {
  const vals = scenes.map((s) => numberOf(s, c)).filter((x): x is number => x !== null)
  return vals.length ? fmt1(vals.reduce((a, b) => a + b, 0) / vals.length) : ''
}
function chapterWords(col: BoardColumn, ci: number): string {
  const words = col.words + (move.wordShift.value.get(ci) ?? 0)
  return words ? n(words, 'count') : ''
}
const totals = computed(() => {
  const scenes = shownScenes.value
  return {
    count: scenes.length,
    words: scenes.reduce((sum, s) => sum + s.node.words, 0),
  }
})
function total(c: ListColumn): string {
  const scenes = shownScenes.value
  if (c.kind === 'words') return totals.value.words ? n(totals.value.words, 'count') : ''
  if (
    c.kind === 'tension' ||
    (c.kind === 'field' && (c.def?.type === 'rating' || c.def?.type === 'number'))
  )
    return average(scenes, c) ? t('board.table.average', { n: average(scenes, c) }) : ''
  if (c.def?.type === 'checkbox') {
    const k = scenes.filter((s) => c.def && fieldValue(s.node, c.def) === true).length
    return k ? t('board.table.ticked', { n: k }, k) : ''
  }
  return ''
}

// ---------------------------------------------------------------- bringing a scene into sight

// A gap opened above the table (BoardGaps), or a scene named in the Board's Versions: its chapter
// opens and its row comes into sight, with the keyboard on it.
watch(
  () => boardStore.reveal,
  (r) => {
    if (!r) return
    const col = chapterOf.value.get(r.id) ?? props.columns.find((c) => c.folder.id === r.id)
    if (col && folded(col)) boardStore.fold(col.key, false)
    void nextTick(() => {
      const row = isScene(r.id) && chapterOf.value.has(r.id) ? r.id : col ? `c:${col.key}` : ''
      if (row) focusCell(row, isScene(row) ? cursor.value.col : 'title')
    })
  },
)
// A filter that hides the row the keyboard was on: it goes to the first row shown.
watch(navRows, (rows) => {
  if (cursor.value.row && !rows.includes(cursor.value.row) && !move.pending.value)
    cursor.value = { ...cursor.value, row: '' }
})

const tone = (s: BoardScene) => color.toneOf(s.node)
const groupKey = (g: Group) => g.col?.key ?? 'sorted'
</script>

<template>
  <div
    ref="listEl"
    class="list"
    :class="{
      compact: boardStore.list.density === 'compact',
      carrying: move.dragging.value,
      sorted,
    }"
    data-testid="board-list"
    @dragenter="onEnterList"
    @dragover="onOverList"
    @drop="onDrop"
    @scroll.passive="onListScroll"
  >
    <p v-if="sorted && sortCol" class="sortbar" data-testid="list-sorted">
      <ArrowDownUp :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{
        t('board.table.sorted', {
          column: nameOf(sortCol),
          dir: t(`board.table.dir.${boardStore.listSort!.dir}`),
        })
      }}</span>
      <span class="sortnote">{{ t('board.table.sortedNote') }}</span>
      <button type="button" class="shiro-button quiet" @click="boardStore.listSort = null">
        {{ t('board.table.bookOrder') }}
      </button>
    </p>
    <table
      ref="table"
      role="grid"
      :class="{ measuring }"
      :style="measuring ? undefined : { minWidth: `${tableW}px`, '--title-w': `${titleW}px` }"
      :aria-label="t('board.table.label')"
      aria-describedby="list-help"
      :aria-multiselectable="true"
      @keydown="onKey"
    >
      <colgroup v-if="!measuring">
        <col v-for="c in cols" :key="c.id" :style="{ width: `${widthOf(c)}px` }" />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th
            v-for="c in cols"
            :key="c.id"
            scope="col"
            :class="[`k-${c.kind}`, { num: c.numeric, 'help-row': !!helpOfCol(c) }]"
            :data-column="c.def?.key"
            :data-pass="c.pass?.id"
            :data-col="c.id"
            :aria-sort="ariaSort(c)"
          >
            <ItemMenu testid="column-head-menu">
              <button
                type="button"
                class="th"
                :class="{ on: boardStore.listSort?.column === c.id }"
                :aria-label="c.kind === 'number' ? t('board.table.number') : undefined"
                :title="t('board.table.sortHint', { column: nameOf(c) })"
                @click="sortBy(c)"
              >
                <span>{{ c.kind === 'number' ? '#' : nameOf(c) }}</span>
                <ArrowUp
                  v-if="boardStore.listSort?.column === c.id && boardStore.listSort.dir === 'asc'"
                  :size="12"
                  :stroke-width="2"
                  aria-hidden="true"
                />
                <ArrowDown
                  v-else-if="boardStore.listSort?.column === c.id"
                  :size="12"
                  :stroke-width="2"
                  aria-hidden="true"
                />
              </button>
              <template #items>
                <MenuRow
                  v-if="c.kind !== 'number'"
                  :icon="ArrowUp"
                  :label="t('board.table.sortAsc')"
                  @select="sortBy(c, 'asc')"
                />
                <MenuRow
                  v-if="c.kind !== 'number'"
                  :icon="ArrowDown"
                  :label="t('board.table.sortDesc')"
                  @select="sortBy(c, 'desc')"
                />
                <MenuRow
                  v-if="sorted"
                  :icon="RotateCcw"
                  :label="t('board.table.bookOrder')"
                  @select="boardStore.listSort = null"
                />
                <template v-if="!c.fixed">
                  <DropdownMenuSeparator class="shiro-menu-sep" />
                  <MenuRow
                    :icon="ArrowLeft"
                    :label="t('board.table.moveLeft')"
                    :disabled="cols.indexOf(c) <= 2"
                    @select="shiftColumn(c.id, -1)"
                  />
                  <MenuRow
                    :icon="ArrowRight"
                    :label="t('board.table.moveRight')"
                    :disabled="cols.indexOf(c) >= cols.length - 1"
                    @select="shiftColumn(c.id, 1)"
                  />
                  <MenuRow
                    :icon="EyeOff"
                    :label="t('board.table.hide')"
                    data-testid="column-hide"
                    @select="toggleColumn(c.id, false)"
                  />
                </template>
              </template>
            </ItemMenu>
            <span v-if="helpOfCol(c)" class="col-help"
              ><PropertyHelp :name="nameOf(c)" :help="helpOfCol(c)"
            /></span>
            <ResizeGrip
              v-if="c.kind !== 'number' && !measuring"
              class="colgrip"
              :width="widthOf(c)"
              :min="bounds(c).min"
              :max="bounds(c).max"
              :initial="fitted[c.id] ?? widthOf(c)"
              :label="resizeLabel(c)"
              :inset="4"
              quiet
              data-testid="list-column-grip"
              @update:width="boardStore.setListWidth(c.id, $event)"
              @dblclick="boardStore.setListWidth(c.id, null)"
            />
          </th>
          <th class="end" scope="col">
            <DropdownMenuRoot>
              <DropdownMenuTrigger
                class="colpick"
                :aria-label="t('board.table.columns')"
                :title="t('board.table.columns')"
                data-testid="list-columns"
              >
                <Columns3 :size="15" :stroke-width="1.8" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="end" :side-offset="6">
                  <DropdownMenuLabel class="shiro-menu-label">{{
                    t('board.table.columnsFor', { face: t(`board.faces.${boardStore.face}`) })
                  }}</DropdownMenuLabel>
                  <DropdownMenuCheckboxItem
                    v-for="c in allColumns.filter((x) => !x.fixed)"
                    :key="c.id"
                    class="shiro-menu-item"
                    :data-pick="c.id"
                    :model-value="cols.some((x) => x.id === c.id)"
                    @select.prevent="toggleColumn(c.id, !cols.some((x) => x.id === c.id))"
                    >{{ nameOf(c) }}</DropdownMenuCheckboxItem
                  >
                  <template v-if="sized">
                    <DropdownMenuSeparator class="shiro-menu-sep" />
                    <DropdownMenuItem
                      class="shiro-menu-item"
                      data-testid="list-columns-fit"
                      @select="fitAll"
                      >{{ t('board.table.fitWidths') }}</DropdownMenuItem
                    >
                  </template>
                  <template v-if="customised">
                    <DropdownMenuSeparator class="shiro-menu-sep" />
                    <DropdownMenuItem
                      class="shiro-menu-item"
                      data-testid="list-columns-reset"
                      @select="boardStore.setListColumns(null)"
                      >{{
                        t('board.table.resetColumns', { face: t(`board.faces.${boardStore.face}`) })
                      }}</DropdownMenuItem
                    >
                  </template>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </th>
        </tr>
      </thead>
      <tbody
        v-for="g in groups"
        :key="groupKey(g)"
        :class="{
          target: g.ci >= 0 && move.pending.value?.col === g.ci && move.refused.value === null,
          refused: g.ci >= 0 && move.refused.value === g.ci,
          'in-part': !!g.col?.part,
          apart: !!g.col && !g.col.part && !!columns[g.ci - 1]?.part,
        }"
        :style="g.ci >= 0 ? { '--land': move.tint(g.ci) } : undefined"
        :data-group="g.ci"
      >
        <tr v-if="partHead(g)" class="part" data-testid="list-part">
          <th :colspan="cols.length + 1" scope="rowgroup">
            <span class="part-name"
              ><span class="part-label">{{ partHead(g) }}</span
              ><span class="part-rule" aria-hidden="true"
            /></span>
          </th>
        </tr>
        <tr
          v-if="g.col"
          :ref="(el) => move.setHeadEl(g.col!.key, el)"
          class="chapter"
          :class="{ springing: springing === g.col.key }"
          :data-row="`c:${g.col.key}`"
          :data-chapter="g.col.key"
          :aria-expanded="!folded(g.col)"
          @dragover="onOverChapter($event, g.ci)"
          @dragleave="onLeaveChapter"
        >
          <template v-for="c in cols" :key="c.id">
            <td v-if="c.kind === 'number'" class="k-number" data-col="number">
              <button
                type="button"
                class="fold tap"
                tabindex="-1"
                :aria-label="
                  t(folded(g.col) ? 'board.table.unfold' : 'board.table.fold', {
                    chapter: g.col.title,
                  })
                "
                :aria-expanded="!folded(g.col)"
                data-testid="list-fold"
                @click="boardStore.fold(g.col.key, !folded(g.col))"
              >
                <ChevronRight :size="14" :stroke-width="2" aria-hidden="true" />
              </button>
            </td>
            <th
              v-else-if="c.kind === 'title'"
              scope="rowgroup"
              class="k-title"
              data-col="title"
              :tabindex="isTab(`c:${g.col.key}`, 'title') ? 0 : -1"
              @focus="onCellFocus(`c:${g.col.key}`, 'title')"
              @pointerdown="onCellDown"
              @click="onCellClick($event, `c:${g.col.key}`, 'title')"
              @dblclick="emit('openChapter', g.col.folder.id)"
            >
              <span class="chead">
                <span
                  v-if="g.col.steps.length"
                  class="ring"
                  role="img"
                  :aria-label="stepsLabel(g.col)"
                  :title="stepsLabel(g.col)"
                  ><StatusRing :step="chapterStep(g.col)" :total="board.statuses.value.length"
                /></span>
                <span v-if="g.col.number !== null" class="cnum">{{ g.col.number }}</span>
                <!-- An empty part's group has no name under the part's. -->
                <span class="ctitle">{{
                  g.col.loose && g.col.part && !g.col.total ? '' : g.col.title
                }}</span>
                <span class="ccount">{{
                  t('board.table.scenes', { n: g.col.total }, g.col.total)
                }}</span>
              </span>
            </th>
            <td v-else-if="c.kind === 'synopsis'" :data-col="c.id" class="k-synopsis">
              <span v-if="g.col.steps.length" class="hairline" aria-hidden="true"
                ><i
                  v-for="x in g.col.steps"
                  :key="x.key"
                  :style="{ flexGrow: x.count, background: stepColor(x.key) }"
              /></span>
            </td>
            <td v-else-if="c.kind === 'status'" :data-col="c.id">
              <span v-if="g.col.status" class="lead">{{ g.col.status }}</span>
            </td>
            <td v-else-if="c.kind === 'label'" :data-col="c.id">
              <span v-if="g.col.label" class="lead"
                ><i
                  class="dot"
                  :style="{ background: `var(--label-${g.col.label.color})` }"
                  aria-hidden="true"
                />{{ g.col.label.name }}</span
              >
            </td>
            <td v-else-if="c.kind === 'tension' && pace(g.col, c)" :data-col="c.id">
              <svg
                class="pace"
                :width="pace(g.col, c)!.width"
                height="14"
                role="img"
                :aria-label="pace(g.col, c)!.label"
                data-testid="list-pace"
              >
                <title>{{ pace(g.col, c)!.label }}</title>
                <rect
                  v-for="(b, i) in pace(g.col, c)!.bars"
                  :key="i"
                  :x="b.x"
                  :y="14 - b.h"
                  width="3"
                  :height="b.h"
                  rx="0.5"
                />
              </svg>
            </td>
            <td
              v-else-if="
                c.kind === 'field' && (c.def?.type === 'rating' || c.def?.type === 'number')
              "
              :data-col="c.id"
              class="num"
            >
              <span class="lead">{{ average(g.col.scenes, c) }}</span>
            </td>
            <td v-else-if="c.kind === 'words'" :data-col="c.id" class="num">
              <span class="cwords" data-testid="list-chapter-words"
                ><span
                  v-if="move.shiftLabel(g.ci)"
                  class="cshift"
                  :class="(move.wordShift.value.get(g.ci) ?? 0) > 0 ? 'gain' : 'loss'"
                  aria-hidden="true"
                  >{{ move.shiftLabel(g.ci) }}</span
                >{{ chapterWords(g.col, g.ci) }}</span
              >
            </td>
            <td v-else :data-col="c.id" />
          </template>
          <td class="end" aria-hidden="true" />
        </tr>
        <template v-if="!folded(g.col)">
          <template v-for="s in g.scenes" :key="s.node.id">
            <ItemMenu testid="scene-menu">
              <tr
                :ref="(el) => move.setCardEl(s.node.id, el)"
                tabindex="-1"
                :class="{
                  current: !boardStore.selected && s.node.id === workspace.lastScene,
                  shown: boardStore.selected === s.node.id,
                  lit: boardStore.lit.includes(s.node.id),
                  gap: move.dragging.value && move.movingIds.value.has(s.node.id),
                  arriving: move.arriving.value.includes(s.node.id),
                  landed: move.landed.value.includes(s.node.id),
                  picked: pendingIs(s.node.id),
                }"
                :style="
                  !g.col && chapterOf.get(s.node.id)
                    ? { '--land': move.tint(columns.indexOf(chapterOf.get(s.node.id)!)) }
                    : undefined
                "
                :aria-current="boardStore.selected === s.node.id || undefined"
                :aria-selected="chosen.includes(s.node.id)"
                :data-scene="s.node.id"
                :data-row="s.node.id"
                :draggable="canDrag(s.node.id)"
                @dragstart="move.onDragStart($event, s.node.id)"
                @dragover="onOverRow($event, g.ci >= 0 ? g.ci : 0, s.node.id)"
                @dragend="onDragEnd"
                @focus="onRowFocus($event, s.node.id)"
              >
                <td
                  v-for="c in cols"
                  :key="c.id"
                  :class="[
                    `k-${c.kind}`,
                    {
                      num: c.numeric,
                      kws: c.kind === 'keywords',
                      toned: c.kind === 'number' && !!tone(s),
                      editable: editable(c, s.node.id),
                      editing: editing?.row === s.node.id && editing.col === c.id,
                      'by-agent': !!agentCell(s.node.id, c.id),
                    },
                  ]"
                  :data-agent="agentCell(s.node.id, c.id)?.tone"
                  :title="agentCell(s.node.id, c.id)?.line"
                  :style="c.kind === 'number' && tone(s) ? { '--tone': tone(s)!.color } : undefined"
                  :data-col="c.id"
                  :data-cell="c.def?.key"
                  :data-pass-cell="c.pass?.id"
                  :tabindex="isTab(s.node.id, c.id) ? 0 : -1"
                  :aria-label="
                    c.kind === 'number'
                      ? t('board.table.handle', { title: s.node.title || t('write.untitled') })
                      : undefined
                  "
                  :aria-readonly="!editable(c, s.node.id) || undefined"
                  @focus="onCellFocus(s.node.id, c.id)"
                  @pointerdown="onCellDown"
                  @click="onCellClick($event, s.node.id, c.id)"
                  @dblclick="onCellDouble(s.node.id, c.id)"
                >
                  <ListCell
                    :column="c"
                    :scene="s"
                    :chapter="g.col"
                    :number="move.liveNumbers.value.get(s.node.id) ?? null"
                    :statuses="board.statuses.value"
                    :pass-covers="covers"
                    :pov-shown="povShown"
                    @open="emit('open', s.node.id)"
                    @details="showDetails(s.node.id)"
                  />
                  <span v-if="c.kind === 'title' && !g.col" class="in">{{
                    chapterOf.get(s.node.id)?.title
                  }}</span>
                </td>
                <td class="end" aria-hidden="true" />
              </tr>
              <template #items>
                <ScenesMenuItems
                  v-if="chosen.length > 1 && chosen.includes(s.node.id)"
                  :ids="chosen"
                  @done="chosen = []"
                />
                <SceneMenuItems v-else :id="s.node.id" panel />
              </template>
            </ItemMenu>
            <tr
              v-for="sg in suggestionsAfter(s.node.id)"
              :key="sg.key"
              class="suggested"
              :class="{ lit: review.lit === sg.key }"
              tabindex="-1"
              :data-waiting="sg.key"
              data-testid="suggested-scene"
            >
              <td class="k-number" />
              <td :colspan="cols.length" :aria-label="t('board.suggest.card', { title: sg.title })">
                <span class="sg">
                  <span class="sg-tag"
                    ><AiMark :size="13" :stroke-width="1.8" aria-hidden="true" />{{
                      t('board.suggest.tag')
                    }}</span
                  >
                  <b class="sg-title">{{ sg.title }}</b>
                  <span v-if="sg.synopsis" class="sg-synopsis">{{ sg.synopsis }}</span>
                  <span v-if="sg.why" class="sg-why">{{ sg.why }}</span>
                  <KeepMarks
                    class="sg-marks"
                    :no-keep="!rights.folder(move.folderOf(sg.after))"
                    :busy="review.busy"
                    :keep-label="t('board.outline.keepScene', { title: sg.title })"
                    :discard-label="t('board.outline.discardScene', { title: sg.title })"
                    @keep="review.keepGap(sg.key)"
                    @discard="review.discard(sg.key)"
                  />
                </span>
              </td>
            </tr>
          </template>
          <tr
            v-if="addable(g.col)"
            class="add"
            :data-row="`a:${g.col!.key}`"
            @dragover="onOverEnd($event, g.ci)"
          >
            <td class="k-number" data-col="number" />
            <td
              class="k-title"
              data-col="title"
              :tabindex="isTab(`a:${g.col!.key}`, 'title') && adding !== g.col!.key ? 0 : -1"
              @focus="onCellFocus(`a:${g.col!.key}`, 'title')"
              @click="startAdd(g.col!.key)"
            >
              <input
                v-if="adding === g.col!.key"
                :ref="setComposer"
                v-model="draft"
                class="composer"
                :aria-label="t('board.newSceneTitle', { chapter: g.col!.title })"
                aria-describedby="list-composer-hint"
                :placeholder="t('board.table.newPlaceholder')"
                enterkeyhint="done"
                data-testid="list-composer"
                @keydown="onComposerKey($event, g.col!.key)"
                @blur="onComposerBlur(g.col!.key)"
              />
              <span v-else class="addlabel" data-testid="list-add">
                <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('board.newScene') }}
              </span>
            </td>
            <td :colspan="cols.length - 1" class="addkeys">
              <span v-if="adding === g.col!.key" aria-hidden="true">
                <span><kbd>↵</kbd>{{ t('board.composerAdd') }}</span>
                <span><kbd>Tab</kbd>{{ t('board.table.composerSynopsis') }}</span>
                <span><kbd>⇧↵</kbd>{{ t('board.composerDetails') }}</span>
                <span><kbd>Esc</kbd>{{ t('board.composerCancel') }}</span>
              </span>
            </td>
          </tr>
        </template>
      </tbody>
      <tfoot>
        <tr>
          <template v-for="c in cols" :key="c.id">
            <td v-if="c.kind === 'number'" class="k-number" />
            <th v-else-if="c.kind === 'title'" scope="row" class="k-title" data-testid="list-total">
              {{ t('board.table.total', { n: totals.count }, totals.count) }}
            </th>
            <td v-else :class="{ num: c.numeric }">{{ total(c) }}</td>
          </template>
          <td class="end" />
        </tr>
      </tfoot>
    </table>
    <p v-if="board.filtered.value && !shownScenes.length" class="no-match">
      {{ t('board.noMatch') }}
    </p>
    <p id="list-help" class="sr-only">
      {{ t(rights.any ? 'board.table.help' : 'board.viewOnlyHelp') }}
    </p>
    <p id="list-composer-hint" class="sr-only">{{ t('board.table.composerHint') }}</p>
    <Teleport to="body">
      <ListEditor
        v-if="editing"
        :key="`${editing.row}:${editing.col}`"
        :kind="editing.kind"
        :rect="editing.rect"
        :value="editing.value"
        :label="editing.label"
        :options="editing.options"
        :suggestions="editing.suggestions"
        :input-type="editing.inputType"
        :typed="editing.typed"
        :many="editing.many"
        @commit="commit"
        @cancel="cancelEdit"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.list {
  --num-w: 52px;
  --title-w: 240px;
  --head-h: 33px;
  --clamp: 2;
  --pad-y: 8px;
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0 20px 24px;
  scroll-padding: calc(var(--head-h) + 36px) 0 24px calc(var(--num-w) + var(--title-w));
}
.list.compact {
  --clamp: 1;
  --pad-y: 4px;
}
.sortbar {
  position: sticky;
  left: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--hover);
  font: var(--type-ui-body);
  color: var(--ink);
}
.sortnote {
  flex: 1;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
}
.sortbar .shiro-button {
  min-width: 0;
  padding: 0 10px;
}
table {
  width: 100%;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  font: var(--type-ui-body);
}
/* Every column has its width: what does not fit wraps or ends in an ellipsis, never under the
   next column. */
td,
tbody th {
  overflow: hidden;
}
/* Laid out once at its natural size, unwrapped, to measure what each column holds. Rows that span
   the table and the synopsis, which wraps, stay out of the measure. */
table.measuring {
  table-layout: auto;
  width: auto;
}
table.measuring td,
table.measuring th {
  white-space: nowrap;
}
table.measuring .k-synopsis > *,
table.measuring tr.part,
table.measuring tr.suggested,
table.measuring tr.add {
  display: none;
}

/* ---------------------------------------------------------------- header */
thead th {
  position: sticky;
  top: 0;
  z-index: 4;
  height: var(--head-h);
  padding: 0;
  border-bottom: 1px solid var(--line);
  background: var(--sheet);
  text-align: left;
  white-space: nowrap;
}
.th {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  height: 100%;
  padding: 0 8px;
  border: 0;
  background: transparent;
  font: var(--type-ui-meta);
  font-weight: 500;
  color: var(--ink-faint);
  cursor: pointer;
}
.th:hover,
.th.on {
  color: var(--ink);
}
th.num .th {
  justify-content: flex-end;
}
/* A column's question mark sits at its far edge, over the header, clear of the grip. */
thead th .col-help {
  position: absolute;
  top: 50%;
  right: 8px;
  display: flex;
  transform: translateY(-50%);
  background: var(--sheet);
}
thead th.help-row .th {
  padding-right: 28px;
}
.colpick {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: 4px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
.colpick:hover,
.colpick[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
th.end,
td.end {
  width: 36px;
}

/* ---------------------------------------------------------------- the two columns that stay */
.k-number {
  position: sticky;
  left: 0;
  z-index: 1;
  width: var(--num-w);
  min-width: var(--num-w);
  max-width: var(--num-w);
  background: var(--sheet);
}
.k-title {
  position: sticky;
  left: var(--num-w);
  z-index: 1;
  background: var(--sheet);
  box-shadow: inset -1px 0 0 transparent;
}
thead .k-number,
thead .k-title {
  z-index: 5;
}
/* Each column's edge moves from its heading. The grip sits just inside the edge, so the next
   heading, painted after it, does not cover it. */
thead th :deep(.colgrip.end) {
  right: 0;
}

/* ---------------------------------------------------------------- rows */
td,
tbody th {
  padding: var(--pad-y) 8px;
  border-bottom: 1px solid var(--line);
  color: var(--ink-muted);
  vertical-align: top;
  text-align: left;
  font-weight: 400;
}
td.num {
  text-align: right;
}
td:focus,
th:focus {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
  border-radius: 3px;
}
td.editing {
  outline: none;
}
.list:not(.carrying) tbody tr[data-scene]:hover td {
  background: color-mix(in srgb, var(--ink) 4%, var(--sheet));
}
td.toned {
  box-shadow: inset 4px 0 0 var(--tone);
}
/* A detail an outside agent changed, not looked at yet: its cell in the agent's colour. */
tbody tr[data-scene] td.by-agent,
.list:not(.carrying) tbody tr[data-scene]:hover td.by-agent {
  background: color-mix(in srgb, var(--agent) 11%, var(--sheet));
  box-shadow: inset 0 -1.5px 0 color-mix(in srgb, var(--agent) 55%, transparent);
}
tr.current td.k-title {
  box-shadow: inset 2px 0 0 var(--ink-muted);
}
tr.shown td {
  background: color-mix(in srgb, var(--ink) 6%, var(--sheet));
}
tr.shown td.k-title {
  box-shadow: inset 2px 0 0 var(--ink);
}
tbody tr[aria-selected='true'] td,
.list:not(.carrying) tbody tr[aria-selected='true']:hover td {
  background: color-mix(in srgb, var(--ai) 9%, var(--sheet));
}
/* The scenes of the gap the writer opened above the table. */
tr.lit td {
  background: color-mix(in srgb, var(--warning) 12%, var(--sheet));
}
tr.lit td.k-number {
  box-shadow: inset 3px 0 0 var(--warning);
}
td.editable {
  cursor: text;
}
td.k-number {
  cursor: grab;
}
.in {
  display: block;
  margin-top: 2px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}

/* ---------------------------------------------------------------- chapters */
tr.chapter > * {
  position: sticky;
  top: var(--head-h);
  z-index: 2;
  padding-top: 14px;
  padding-bottom: 8px;
  background: var(--sheet);
  vertical-align: bottom;
  border-bottom: 1px solid var(--line-strong);
  transition:
    background-color var(--dur-slide) var(--ease),
    border-color var(--dur-slide) var(--ease);
}
tr.chapter > .k-number,
tr.chapter > .k-title {
  z-index: 3;
}
.fold {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
tr.chapter > .k-number {
  text-align: right;
}
.fold svg {
  transition: transform var(--dur-slide) var(--ease);
}
.fold[aria-expanded='true'] svg {
  transform: rotate(90deg);
}
.fold:hover {
  background: var(--hover);
  color: var(--ink);
}
.chead {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.cnum {
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.ctitle {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.ccount {
  flex: none;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.ring {
  display: inline-flex;
}
.hairline {
  display: flex;
  gap: 2px;
  width: 100%;
  max-width: 220px;
  height: 3px;
  margin-bottom: 6px;
}
.hairline i {
  flex-basis: 0;
  border-radius: 2px;
}
.lead {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
}
.dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
}
.pace {
  display: block;
  fill: color-mix(in srgb, var(--label-vermilion) 70%, var(--sheet));
}
.cwords {
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
  white-space: nowrap;
}
.cshift {
  margin-right: 6px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  font-weight: 600;
  animation: shift-in var(--dur-slide) var(--ease-out);
}
.cshift.gain {
  background: color-mix(in srgb, var(--label-moss) 16%, transparent);
  color: var(--label-moss);
}
.cshift.loss {
  background: color-mix(in srgb, var(--label-vermilion) 14%, transparent);
  color: var(--label-vermilion);
}
@keyframes shift-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }
}
/* A part's name heads the groups it holds, as Write's outline sets it: small capitals on a
   hairline to the edge. What the part holds sits a step in under it (its chapters' names and
   their scenes' titles), and the first group after it, outside it, is set off and back at the
   edge: a part is a folder that holds what is under it. */
tr.part th {
  padding: 26px 8px 0;
  border: 0;
  font: var(--type-ui-caption);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.part-name {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.part-label {
  flex: none;
  max-width: 70%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.part-rule {
  flex: 1;
  height: 1px;
  background: var(--line);
}
tbody.in-part .k-title {
  padding-left: 20px;
}
tbody.apart tr.chapter > * {
  padding-top: 30px;
}

/* ---------------------------------------------------------------- new scene, suggested */
tr.add td {
  height: 26px;
  padding-top: 3px;
  padding-bottom: 3px;
  border-bottom: 0;
  vertical-align: middle;
}
.addlabel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--dur-fast, 120ms) var(--ease);
}
tbody:hover .addlabel,
td:focus .addlabel {
  opacity: 1;
}
.addlabel:hover {
  color: var(--ink);
}
.composer {
  width: 100%;
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  outline: 2px solid var(--focus);
  background: var(--card);
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.addkeys > span {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  padding-top: 6px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.addkeys kbd {
  margin-right: 4px;
  font: inherit;
  font-weight: 600;
  color: var(--ink-muted);
}
tr.suggested td {
  background: color-mix(in srgb, var(--ai-soft) 50%, transparent);
}
.sg {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 12px;
  padding: 4px 10px;
  border-left: 2px dashed color-mix(in srgb, var(--ai) 55%, var(--line));
}
.sg-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-caption);
  color: var(--ai);
}
.sg-title {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.sg-synopsis {
  color: var(--ink-muted);
}
.sg-why {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
/* ✓ ✕ at the row's right end, like the bottom right of a suggested card on the Board. */
.sg-marks {
  margin-left: auto;
  align-self: center;
}
tr.suggested {
  outline: none;
}
tr.suggested.lit td,
tr.suggested:focus-visible td {
  background: color-mix(in srgb, var(--ai-soft) 90%, transparent);
}

/* ---------------------------------------------------------------- totals */
tfoot td,
tfoot th {
  position: sticky;
  bottom: 0;
  z-index: 2;
  padding: 8px;
  border-top: 1px solid var(--line-strong);
  border-bottom: 0;
  background: var(--sheet);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
  text-align: left;
}
tfoot td.num {
  text-align: right;
}
tfoot .k-number,
tfoot .k-title {
  z-index: 3;
}

/* ---------------------------------------------------------------- moving */
.list.carrying {
  cursor: grabbing;
}
/* The chapter a scene would land in, washed in its colour, its heading's line drawn in it. */
tbody.target td,
tbody.target tbody th {
  background: color-mix(in srgb, var(--land) 5%, var(--sheet));
}
tbody.target tr.chapter > * {
  background: color-mix(in srgb, var(--land) 8%, var(--sheet));
  border-bottom-color: var(--land);
}
tbody.refused {
  opacity: 0.55;
  transition: opacity var(--dur-slide) var(--ease);
}
tr.chapter.springing > * {
  background: color-mix(in srgb, var(--land) 16%, var(--sheet));
}
/* Where the scene would land: a dashed gap its size, in the chapter's colour. */
tr.gap td,
tr.arriving td {
  cursor: grabbing;
}
tr.gap td > *,
tr.arriving td > * {
  visibility: hidden;
}
tr.gap td {
  background: color-mix(in srgb, var(--land) 9%, var(--sheet));
  border-top: 1.5px dashed color-mix(in srgb, var(--land) 60%, transparent);
  border-bottom: 1.5px dashed color-mix(in srgb, var(--land) 60%, transparent);
}
tr.gap td:first-child {
  border-left: 1.5px dashed color-mix(in srgb, var(--land) 60%, transparent);
  border-radius: 6px 0 0 6px;
}
tr.gap td:last-child {
  border-right: 1.5px dashed color-mix(in srgb, var(--land) 60%, transparent);
  border-radius: 0 6px 6px 0;
}
/* Picked up by the keyboard: lit where it is going. */
tr.picked td {
  background: color-mix(in srgb, var(--land, var(--focus)) 12%, var(--sheet));
}
tr.picked td.k-number {
  box-shadow: inset 3px 0 0 var(--land, var(--focus));
}
/* Just landed: its chapter's colour washes it once. */
tr.landed td {
  animation: row-land var(--dur-slow) var(--ease-out);
}
@keyframes row-land {
  0% {
    background: color-mix(in srgb, var(--land) 22%, var(--sheet));
  }
  100% {
    background: var(--sheet);
  }
}
.no-match {
  margin: 24px 8px;
  color: var(--ink-faint);
}
@media (prefers-reduced-motion: reduce) {
  .fold svg,
  .addlabel,
  tr.chapter > *,
  tbody.refused {
    transition: none;
  }
  .cshift {
    animation: none;
  }
}
</style>
