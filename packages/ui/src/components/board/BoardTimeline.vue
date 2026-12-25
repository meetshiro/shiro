<script setup lang="ts">
import AiButton from '../base/AiButton.vue'
import ItemMenu from '../menu/ItemMenu.vue'
import SceneMenuItems from '../menu/SceneMenuItems.vue'
import {
  chronology,
  formatStoryTime,
  gapOf,
  hiddenFromShiro,
  parseStoryTime,
  sceneInfo,
  seriesChronology,
  setStoryTime,
  shiftStoryTime,
  storyTimeBetween,
  Vault,
  type Chronology,
  type ChronologyBlock,
  type ChronologyLanes,
  type SeriesBook,
  type StoryTime,
} from '@shiro/core'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useBoardRights } from '../../composables/useBoardRights'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useWorkspaceStore } from '../../stores/workspace'

// Board, Timeline mode (docs/board, Timeline): the book's scenes in story order, a column per
// moment, a lane per point of view, label or plotline. Columns are evenly spaced and a label over
// each says how much time passed, so a book of four days and one of forty years both fit. A
// scene without a story time keeps its reading place after the scene before it that has one,
// dashed. The reading path draws the book's order through the lanes: where it runs back, the book
// goes back in time. Everything comes from the scenes' properties; putting a scene in another
// column changes its story time and nothing else. In a series dated on a calendar, Whole series
// shows every book on one story order, a lane per book; other books' scenes are shown, not moved.
// To scale spaces the columns by the time between them, a long gap folded to a break.
const props = defineProps<{ sceneIds: string[] }>()
const emit = defineEmits<{ open: [id: string]; details: [id: string] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const backend = useBackend()
const router = useRouter()
const ai = useAiStore()
const actions = useActionsStore()

type LanesBy = ChronologyLanes | 'series'
type Spacing = 'even' | 'scale'
const lanesBy = ref<LanesBy>('pov')
/** The spacing and the reading path are this device's (`localStorage`), as the Board's look is. */
const PREFS_KEY = 'shiro.board.timeline'
function savedPrefs(): { spacing?: Spacing; path?: boolean } {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(PREFS_KEY) ?? '{}') as Record<
      string,
      unknown
    >
    return {
      ...(v.spacing === 'scale' ? { spacing: 'scale' as const } : {}),
      ...(v.path === true ? { path: true } : {}),
    }
  } catch {
    return {}
  }
}
const prefs = savedPrefs()
const spacing = ref<Spacing>(prefs.spacing ?? 'even')
const showPath = ref(prefs.path ?? false)
watch([spacing, showPath], ([sp, path]) => {
  try {
    globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify({ spacing: sp, path }))
  } catch {
    // The choice lasts for this visit.
  }
})
const announce = ref('')

const noLane = computed(() =>
  lanesBy.value === 'label'
    ? t('board.timelineView.noLabel')
    : lanesBy.value === 'plotline'
      ? t('board.timelineView.noPlotline')
      : t('board.timelineView.noPov'),
)

/** The open book alone, unfiltered: what the empty state and Whole series go by. */
const own = computed(() => {
  void workspace.version
  void workspace.calendar
  const v = workspace.vault
  return v ? chronology(v, 'pov', '') : null
})

const books = computed(() => workspace.series?.members.filter((m) => m.kind === 'book') ?? [])
/** Books line up only on a calendar: one book's Day 1 is not another's. */
const canSeries = computed(
  () => books.value.length > 1 && (own.value?.kind === 'date' || own.value?.kind === 'calendar'),
)
const modes = computed<LanesBy[]>(() =>
  canSeries.value ? ['pov', 'label', 'plotline', 'series'] : ['pov', 'label', 'plotline'],
)
watch(canSeries, (on) => {
  if (!on && lanesBy.value === 'series') lanesBy.value = 'pov'
})

/** The other books, opened when Whole series is chosen; the open book is read from memory. */
const others = shallowRef<SeriesBook[]>([])
watch(
  () => lanesBy.value === 'series' && books.value.map((b) => b.id).join(),
  async (on) => {
    if (!on) return
    const out: SeriesBook[] = []
    for (const [i, m] of books.value.entries()) {
      if (!m.id || m.id === workspace.currentId) continue
      try {
        out.push({ book: i + 1, title: m.title, vault: await Vault.open(await backend.fs(m.id)) })
      } catch {
        // A book that cannot be opened is left out.
      }
    }
    others.value = out
  },
  { immediate: true },
)

const data = computed<Chronology | null>(() => {
  void workspace.version
  void workspace.calendar
  const v = workspace.vault
  if (!v) return null
  const keep = new Set(props.sceneIds)
  if (lanesBy.value === 'series') {
    const n = workspace.bookIndex ?? 1
    const all = [...others.value, { book: n, title: books.value[n - 1]?.title ?? '', vault: v }]
    return seriesChronology(
      all.sort((a, b) => a.book - b.book),
      v.project.language,
      // The Board's filter is the open book's: other books' scenes all show.
      (id) => keep.has(id) || !v.node(id),
    )
  }
  return chronology(v, lanesBy.value, noLane.value, (id) => keep.has(id))
})

/** A block can move when it is the open book's and the writer may change its chapter. */
const rights = useBoardRights()
const ownBlock = (b: ChronologyBlock) =>
  lanesBy.value !== 'series' || b.book === (workspace.bookIndex ?? 1)
const mayShift = (b: ChronologyBlock) => {
  const n = workspace.vault?.node(b.id)
  return ownBlock(b) && !!n && rights.value.scene(n.path)
}

const blockOf = computed(() => {
  const m = new Map<string, ChronologyBlock>()
  for (const l of data.value?.lanes ?? [])
    for (const b of l.blocks) if (!m.has(b.id)) m.set(b.id, b)
  return m
})
const titleOf = (id: string) => blockOf.value.get(id)?.title || t('write.untitled')
const overlapping = computed(() => {
  const s = new Set<string>()
  for (const o of data.value?.overlaps ?? []) s.add(o.a).add(o.b)
  return s
})
/** Jumps back in time that no frame explains, for the Checks line. */
const backs = computed(() => data.value?.jumps.filter((j) => !j.framed) ?? [])
const goingBack = computed(() => new Set(backs.value.map((j) => j.to)))

// ---------------------------------------------------------------- empty state and filling

const scenes = computed(() => {
  void workspace.version
  return workspace.vault?.scenes() ?? []
})
/** Scenes Shiro may fill a story time for: none yet, and not hidden from it. */
const fillable = computed(() =>
  scenes.value.filter((s) => !sceneInfo(s).storyTime && !hiddenFromShiro(s)).map((s) => s.id),
)
const sceneInfoAction = computed(() => (ai.toolsOff ? null : actions.find('scene-info')))
const canFill = computed(() => !!sceneInfoAction.value && fillable.value.length > 0)
function fill() {
  const a = sceneInfoAction.value
  const ids = fillable.value
  if (a && ids.length) void actions.start(a, { scene: ids[0]! }, 'scene', ids)
}
/** Shiro is reading the scenes for their story times. */
const filling = computed(
  () => !!sceneInfoAction.value && actions.running.includes(sceneInfoAction.value.key),
)

// The empty state shows what the Timeline draws on a short example book (docs/board, Timeline):
// two points of view over four days, a flashback, the time between moments and a scene not dated
// yet. The numbers on it match the list beside it. It is a picture, not a working Timeline.
const POINTS = ['lanes', 'gaps', 'flashback', 'placed'] as const
interface SampleBlock {
  key: 'arrival' | 'dock' | 'dinner' | 'summer' | 'letter' | 'ferry'
  n: number
  column: number
  row: number
  flashback?: boolean
  placed?: boolean
  mark?: number
}
const SAMPLE_HEADS = [
  { day: 'before', gap: null },
  { day: 'day1', gap: 'morning' },
  { day: null, gap: 'hours' },
  { day: 'day2', gap: 'day' },
  { day: null, gap: null },
] as const
const SAMPLE_BLOCKS: SampleBlock[] = [
  { key: 'arrival', n: 1, column: 2, row: 1 },
  { key: 'dock', n: 2, column: 2, row: 2 },
  { key: 'dinner', n: 3, column: 3, row: 1 },
  { key: 'summer', n: 4, column: 1, row: 2, flashback: true, mark: 3 },
  { key: 'letter', n: 5, column: 4, row: 2 },
  { key: 'ferry', n: 6, column: 5, row: 1, placed: true, mark: 4 },
]
const empty = computed(() => (own.value?.dated ?? 0) === 0)
const placedCount = computed(() => [...blockOf.value.values()].filter((b) => b.placed).length)

function openChecks() {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'world' },
    query: { view: 'continuity' },
  })
}

// ---------------------------------------------------------------- layout

const LABEL = 148
const COL = 152
const INSET = 12
const BLOCK = COL - INSET - 4
const ROW = 40
const AXIS = 52
/** The widest a gap is drawn to scale; a longer one is folded to a break. */
const FOLD = 6 * COL
const BREAK = COL + 32
/** How near the gutter between two columns a dragged scene's middle puts it between them. */
const GAP_ZONE = 12

const columns = computed(() => data.value?.columns ?? [])
/**
 * Each column's left edge. Even: one column apart. To scale: the time since the column before at
 * the scale of the shortest gap, one column at least; a gap wider than FOLD is folded.
 */
const geometry = computed(() => {
  const cols = columns.value
  let perMinute = 0
  if (spacing.value === 'scale') {
    let least = Infinity
    for (let i = 1; i < cols.length; i++) {
      const c = cols[i]!
      if (c.time && cols[i - 1]!.time && c.gap) least = Math.min(least, c.gap)
    }
    if (least < Infinity) perMinute = COL / Math.max(15, least)
  }
  const xs: number[] = []
  const folded: boolean[] = []
  let x = 0
  for (let i = 0; i < cols.length; i++) {
    let fold = false
    if (i > 0) {
      const c = cols[i]!
      let step = COL
      if (perMinute && c.time && cols[i - 1]!.time && c.gap) {
        const w = c.gap * perMinute
        fold = w > FOLD
        step = fold ? BREAK : Math.max(COL, w)
      }
      x += step
    }
    xs.push(x)
    folded.push(fold)
  }
  return { xs, folded, width: x + COL }
})
const width = computed(() => geometry.value.width)
const colX = (i: number) => geometry.value.xs[i] ?? 0
const gapText = (i: number) => {
  const c = columns.value[i]
  if (!c?.gap || !c.time) return ''
  const g = gapOf(c.gap, workspace.calendar, c.time.start - c.gap)
  return t(`board.timelineView.gap.${g.unit}`, { n: g.n }, g.n)
}

/** Scenes at one moment in a lane go on rows below each other. */
const layout = computed(() => {
  const row = new Map<string, number>()
  const heights: number[] = []
  const tops: number[] = []
  let top = AXIS
  for (const [li, lane] of (data.value?.lanes ?? []).entries()) {
    const used = new Map<number, number>()
    for (const b of lane.blocks) {
      const r = used.get(b.column) ?? 0
      used.set(b.column, r + 1)
      row.set(`${li}\u0000${b.id}`, r)
    }
    const h = Math.max(1, ...used.values()) * ROW + 8
    heights.push(h)
    tops.push(top)
    top += h + 1
  }
  return {
    rowOf: (li: number, id: string) => row.get(`${li}\u0000${id}`) ?? 0,
    heights,
    tops,
    total: top,
  }
})

/** The reading path: the centre of each scene's first block, in the book's order. */
const path = computed(() => {
  if (!showPath.value || !data.value) return []
  const at = new Map<string, { x: number; y: number; book: number; column: number }>()
  for (const [li, lane] of data.value.lanes.entries())
    for (const b of lane.blocks)
      if (!at.has(b.id))
        at.set(b.id, {
          x: colX(b.column) + INSET + BLOCK / 2,
          y: layout.value.tops[li]! + 8 + layout.value.rowOf(li, b.id) * ROW + 16,
          book: b.book,
          column: b.column,
        })
  const flash = new Set(data.value.jumps.filter((j) => j.framed).map((j) => j.to))
  const out: { key: string; x1: number; y1: number; x2: number; y2: number; kind: string }[] = []
  const ids = data.value.path.filter((id) => at.has(id))
  for (let i = 1; i < ids.length; i++) {
    const a = at.get(ids[i - 1]!)!
    const b = at.get(ids[i]!)!
    if (a.book !== b.book) continue
    const kind = b.column >= a.column ? 'on' : flash.has(ids[i]!) ? 'flash' : 'back'
    out.push({ key: `${ids[i - 1]}>${ids[i]}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind })
  }
  return out
})

// ---------------------------------------------------------------- moving

const blockEls = new Map<string, HTMLElement>()
function moved(id: string, next: string | null) {
  if (!next) return
  workspace.touch()
  announce.value = t('board.timelineView.moved', { title: titleOf(id), time: next })
  void nextTick(() => blockEls.get(id)?.focus())
}

async function toColumn(b: ChronologyBlock, column: number) {
  const v = workspace.vault
  const time = columns.value[column]?.time
  if (!v || !time || !mayShift(b) || column === b.column) return
  moved(b.id, await setStoryTime(v, b.id, time))
}

/** The nearest column with a time before or after this one. */
function timedNear(from: number, dir: -1 | 1) {
  for (let i = from + dir; i >= 0 && i < columns.value.length; i += dir)
    if (columns.value[i]!.time) return i
  return null
}

function activate(b: ChronologyBlock) {
  if (b.placed && ownBlock(b)) emit('details', b.id)
  else if (ownBlock(b)) emit('open', b.id)
}

async function onKey(e: KeyboardEvent, b: ChronologyBlock) {
  if (!ownBlock(b)) return
  if (e.key === 'Enter') return activate(b)
  if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
  e.preventDefault()
  const dir = e.key === 'ArrowLeft' ? -1 : 1
  const v = workspace.vault
  if (!v || !mayShift(b)) return
  if (b.placed || !b.time) {
    // A scene without a time takes the time of the moment beside it.
    const c = timedNear(b.column, dir)
    if (c !== null) await toColumn(b, c)
    return
  }
  // An exact time moves by the hour (a quarter with Shift); a day or a part of the day, by days.
  const precise = b.time.timed && !b.time.part
  const hour = b.time.kind === 'calendar' && workspace.calendar ? workspace.calendar.minutes : 60
  const day =
    b.time.kind === 'calendar' && workspace.calendar
      ? workspace.calendar.hours * workspace.calendar.minutes
      : 1440
  const step = precise ? (e.shiftKey ? 15 : hour) : day
  moved(b.id, await shiftStoryTime(v, b.id, dir * step))
}

const drag = ref<{ id: string; x: number; dx: number; column: number } | null>(null)
type Target = { kind: 'column'; i: number } | { kind: 'gap'; k: number; time: StoryTime }
/**
 * Where a dragged scene would go: in the gutter between two columns that have a time, between
 * them (a time to type, offered halfway); else the column nearest its middle.
 */
const target = computed<Target | null>(() => {
  const d = drag.value
  if (!d || Math.abs(d.dx) < 4) return null
  const xs = geometry.value.xs
  const mid = colX(d.column) + INSET + BLOCK / 2 + d.dx
  for (let k = 1; k < xs.length; k++) {
    if (mid < xs[k - 1]! + INSET + BLOCK - GAP_ZONE || mid > xs[k]! + INSET + GAP_ZONE) continue
    const a = timedNear(k, -1)
    const b = timedNear(k - 1, 1)
    const ta = a === null ? null : columns.value[a]!.time
    const tb = b === null ? null : columns.value[b]!.time
    if (ta && tb) return { kind: 'gap', k, time: storyTimeBetween(ta, tb, workspace.calendar) }
  }
  let best = 0
  for (let i = 1; i < xs.length; i++)
    if (
      Math.abs(mid - (xs[i]! + INSET + BLOCK / 2)) < Math.abs(mid - (xs[best]! + INSET + BLOCK / 2))
    )
      best = i
  return { kind: 'column', i: best }
})
const language = computed(() => workspace.vault?.project.language ?? 'en')
const targetTime = computed(() => {
  const g = target.value
  return g?.kind === 'gap' ? formatStoryTime(g.time, language.value, workspace.calendar) : ''
})
function down(e: PointerEvent, b: ChronologyBlock) {
  if (!ownBlock(b) || e.button !== 0) return
  drag.value = { id: b.id, x: e.clientX, dx: 0, column: b.column }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function moveDrag(e: PointerEvent) {
  const d = drag.value
  const b = d && blockOf.value.get(d.id)
  // A scene the writer may not change still opens on a click, but does not slide.
  if (d && b && mayShift(b)) drag.value = { ...d, dx: e.clientX - d.x }
}
async function up() {
  const d = drag.value
  const c = target.value
  const text = targetTime.value
  drag.value = null
  const b = d && blockOf.value.get(d.id)
  if (!d || !b) return
  if (c === null) return activate(b)
  if (c.kind === 'column') return toColumn(b, c.i)
  if (!mayShift(b)) return
  ask.value = { id: b.id, k: c.k, text, error: '' }
  void nextTick(() => {
    askInput.value?.focus()
    askInput.value?.select()
  })
}

// ---------------------------------------------------------------- a time between two columns

/** The time field a scene dropped between two columns opens, filled with the time halfway. */
const ask = ref<{ id: string; k: number; text: string; error: string } | null>(null)
const askInput = ref<HTMLInputElement | null>(null)
const askForm = ref<HTMLElement | null>(null)
async function setAsked() {
  const a = ask.value
  const v = workspace.vault
  if (!a || !v) return
  const text = a.text.trim()
  if (!parseStoryTime(text, { calendar: workspace.calendar })) {
    ask.value = { ...a, error: t('board.timelineView.unreadable') }
    return
  }
  ask.value = null
  await v.updateMeta(a.id, { story_time: text, story_date: undefined })
  moved(a.id, text)
}
function leaveAsked() {
  const id = ask.value?.id
  ask.value = null
  if (id) void nextTick(() => blockEls.get(id)?.focus())
}
function askBlur(e: FocusEvent) {
  if (!askForm.value?.contains(e.relatedTarget as Node | null)) leaveAsked()
}
</script>

<template>
  <div v-if="data" class="tl">
    <div v-if="empty" class="empty" data-testid="timeline-empty">
      <section class="intro">
        <h2 class="intro-title">{{ t('board.timelineView.sample.title') }}</h2>
        <p class="lede">{{ t('board.timelineView.empty') }}</p>
        <ol class="points">
          <li v-for="(p, i) in POINTS" :key="p">
            <span class="num" aria-hidden="true">{{ i + 1 }}</span>
            <span>{{ t(`board.timelineView.sample.points.${p}`) }}</span>
          </li>
        </ol>
        <div class="actions">
          <AiButton
            v-if="canFill"
            variant="primary"
            :busy="filling"
            data-testid="timeline-fill"
            :title="t('board.timelineView.fillHint')"
            @click="fill"
          >
            {{ t('board.timelineView.fill') }}
          </AiButton>
          <button
            v-if="scenes.length"
            type="button"
            class="shiro-button"
            @click="emit('details', scenes[0]!.id)"
          >
            {{ t('board.timelineView.setFirst') }}
          </button>
        </div>
      </section>
      <figure class="sample" data-testid="timeline-sample">
        <figcaption>
          <span class="t-section-title">{{ t('board.timelineView.sample.example') }}</span>
          <span class="sample-note">{{ t('board.timelineView.sample.note') }}</span>
        </figcaption>
        <div class="sample-scroll">
          <div class="sample-grid" role="img" :aria-label="t('board.timelineView.sample.alt')">
            <div class="sample-corner" aria-hidden="true" />
            <div
              v-for="(h, i) in SAMPLE_HEADS"
              :key="`h${i}`"
              class="sample-head"
              :style="{ gridColumn: i + 2 }"
              aria-hidden="true"
            >
              <span class="sample-day">{{
                h.day ? t(`board.timelineView.sample.heads.${h.day}`) : ''
              }}</span>
              <span class="sample-gap" :class="{ timed: h.gap && h.gap !== 'morning' }">
                <span v-if="h.gap === 'hours'" class="num small">2</span>
                {{ h.gap ? t(`board.timelineView.sample.gaps.${h.gap}`) : '' }}
              </span>
            </div>
            <div
              v-for="(lane, r) in ['ana', 'tom'] as const"
              :key="lane"
              class="sample-lane"
              :style="{ gridRow: r + 2 }"
              aria-hidden="true"
            >
              <span v-if="r === 0" class="num small">1</span>
              {{ t(`board.timelineView.sample.lanes.${lane}`) }}
            </div>
            <div
              v-for="b in SAMPLE_BLOCKS"
              :key="b.key"
              class="sample-block"
              :class="{ placed: b.placed, flash: b.flashback }"
              :style="{ gridColumn: b.column + 1, gridRow: b.row + 1 }"
              aria-hidden="true"
            >
              <span class="sample-title"
                ><span class="sample-n">{{ b.n }}</span
                >{{ t(`board.timelineView.sample.scenes.${b.key}`) }}</span
              >
              <span v-if="b.flashback" class="flag">{{ t('board.timelineView.flashback') }}</span>
              <span v-if="b.mark" class="num small corner">{{ b.mark }}</span>
            </div>
          </div>
        </div>
      </figure>
    </div>

    <template v-else>
      <div class="tools">
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('board.timelineView.lanes')">
          <button
            v-for="m in modes"
            :key="m"
            type="button"
            role="radio"
            :aria-checked="lanesBy === m"
            :class="{ on: lanesBy === m }"
            @click="lanesBy = m"
          >
            {{ t(`board.timelineView.by.${m}`) }}
          </button>
        </div>
        <div class="shiro-segmented">
          <button
            type="button"
            :aria-pressed="showPath"
            :title="t('board.timelineView.pathHint')"
            data-testid="timeline-path"
            @click="showPath = !showPath"
          >
            {{ t('board.timelineView.path') }}
          </button>
        </div>
        <div
          class="shiro-segmented"
          role="radiogroup"
          :aria-label="t('board.timelineView.spacing')"
        >
          <button
            v-for="m in ['even', 'scale'] as const"
            :key="m"
            type="button"
            role="radio"
            :aria-checked="spacing === m"
            :class="{ on: spacing === m }"
            :data-testid="`timeline-spacing-${m}`"
            @click="spacing = m"
          >
            {{ t(`board.timelineView.spacings.${m}`) }}
          </button>
        </div>
        <AiButton
          v-if="canFill && placedCount"
          variant="quiet"
          class="fill"
          :busy="filling"
          data-testid="timeline-fill"
          :title="t('board.timelineView.fillHint')"
          @click="fill"
        >
          {{ t('board.timelineView.fill') }}
        </AiButton>
      </div>

      <p v-if="!data.lanes.length" class="none">{{ t('board.timelineView.noneShown') }}</p>
      <div v-else class="scroll" @pointermove="moveDrag" @pointerup="up">
        <div class="sheet" :style="{ width: `${LABEL + width}px`, height: `${layout.total}px` }">
          <div class="axis" :style="{ height: `${AXIS}px` }" aria-hidden="true">
            <div class="corner" />
            <div class="heads" :style="{ width: `${width}px` }">
              <div
                v-for="(c, i) in columns"
                :key="i"
                class="head"
                :class="{
                  target: target?.kind === 'column' && target.i === i && !!c.time,
                  placed: !c.time,
                  folded: geometry.folded[i],
                }"
                :data-folded="geometry.folded[i] ? 'true' : undefined"
                :style="{ left: `${colX(i)}px`, width: `${COL}px` }"
              >
                <span class="gap">{{ gapText(i) }}</span>
                <span class="when">
                  <span v-if="c.day" class="day">{{ c.day }}</span>
                  <span v-if="c.at" class="at">{{ c.at }}</span>
                </span>
              </div>
              <template v-for="(f, i) in geometry.folded" :key="`break-${i}`">
                <span
                  v-if="f"
                  class="break"
                  :style="{ left: `${colX(i) - 14}px` }"
                  :title="t('board.timelineView.folded')"
                />
              </template>
            </div>
          </div>

          <div
            v-if="target?.kind === 'gap'"
            class="insert"
            :style="{ left: `${LABEL + colX(target.k) + 3}px`, height: `${layout.total}px` }"
            data-testid="timeline-insert"
          >
            <span>{{ targetTime }}</span>
          </div>

          <form
            v-if="ask"
            ref="askForm"
            class="ask"
            :style="{ left: `${LABEL + Math.max(0, colX(ask.k) - 110)}px`, top: `${AXIS + 4}px` }"
            data-testid="timeline-ask"
            @submit.prevent="setAsked"
            @keydown.esc.prevent.stop="leaveAsked"
            @focusout="askBlur"
          >
            <label>
              <span>{{ t('board.timelineView.askLabel', { title: titleOf(ask.id) }) }}</span>
              <input
                ref="askInput"
                v-model="ask.text"
                class="shiro-input"
                type="text"
                spellcheck="false"
                :aria-invalid="ask.error ? 'true' : undefined"
                :aria-describedby="ask.error ? 'tl-ask-error' : 'tl-ask-hint'"
              />
            </label>
            <p v-if="ask.error" id="tl-ask-error" class="err" role="alert">{{ ask.error }}</p>
            <p v-else id="tl-ask-hint" class="ask-hint">{{ t('board.timelineView.askHint') }}</p>
          </form>

          <svg
            v-if="path.length"
            class="path"
            :width="width"
            :height="layout.total"
            :style="{ left: `${LABEL}px` }"
            aria-hidden="true"
            data-testid="timeline-path-line"
          >
            <line
              v-for="s in path"
              :key="s.key"
              :class="s.kind"
              :x1="s.x1"
              :y1="s.y1"
              :x2="s.x2"
              :y2="s.y2"
            />
          </svg>

          <section
            v-for="(lane, li) in data.lanes"
            :key="lane.name"
            class="lane"
            :aria-label="t('board.timelineView.lane', { name: lane.name })"
          >
            <h3 :style="{ height: `${layout.heights[li]}px` }">{{ lane.name }}</h3>
            <div class="track" :style="{ width: `${width}px`, height: `${layout.heights[li]}px` }">
              <ItemMenu
                v-for="b in lane.blocks"
                :key="b.id"
                :disabled="!ownBlock(b)"
                testid="scene-menu"
              >
                <button
                  :ref="(el) => el && blockEls.set(b.id, el as HTMLElement)"
                  type="button"
                  class="block"
                  :class="{
                    warn: overlapping.has(b.id) || goingBack.has(b.id),
                    placed: b.placed,
                    moving: drag?.id === b.id,
                    other: !ownBlock(b),
                  }"
                  :data-testid="b.placed ? 'timeline-placed' : 'timeline-block'"
                  :aria-disabled="ownBlock(b) ? undefined : 'true'"
                  :style="{
                    left: `${colX(b.column) + INSET + (drag?.id === b.id ? drag.dx : 0)}px`,
                    top: `${8 + layout.rowOf(li, b.id) * ROW}px`,
                    width: `${BLOCK}px`,
                  }"
                  :aria-label="
                    b.placed && b.other
                      ? t('board.timelineView.placedOther', {
                          title: b.title || t('write.untitled'),
                          time: b.other,
                        })
                      : b.placed
                        ? t('board.timelineView.placed', { title: b.title || t('write.untitled') })
                        : t('board.timelineView.block', {
                            title: b.title || t('write.untitled'),
                            time: b.when,
                          })
                  "
                  :aria-describedby="
                    overlapping.has(b.id)
                      ? 'tl-overlaps'
                      : goingBack.has(b.id)
                        ? 'tl-back'
                        : undefined
                  "
                  @pointerdown="down($event, b)"
                  @keydown="onKey($event, b)"
                >
                  <span class="mono-count">{{ b.n }}</span>
                  <span class="title">{{ b.title || t('write.untitled') }}</span>
                  <span v-if="b.frame" class="flag">{{ t(`scene.frames.${b.frame}`) }}</span>
                </button>
                <template #items><SceneMenuItems :id="b.id" panel /></template>
              </ItemMenu>
            </div>
          </section>
        </div>
      </div>

      <section v-if="data.overlaps.length" id="tl-overlaps" class="notes" role="status">
        <h3 class="t-section-title">{{ t('board.timelineView.overlaps') }}</h3>
        <p v-for="o in data.overlaps" :key="`${o.character}${o.a}${o.b}`">
          {{
            t('board.timelineView.overlap', { name: o.character, a: titleOf(o.a), b: titleOf(o.b) })
          }}
        </p>
      </section>
      <section v-if="backs.length" id="tl-back" class="notes" role="status">
        <h3 class="t-section-title">{{ t('board.timelineView.back') }}</h3>
        <p v-for="j in backs" :key="`${j.from}${j.to}`">
          {{ t('board.timelineView.backOne', { a: titleOf(j.from), b: titleOf(j.to) }) }}
        </p>
      </section>
      <p v-if="data.overlaps.length || backs.length" class="checks">
        <button type="button" class="link" @click="openChecks">
          {{ t('board.timelineView.openChecks') }}
        </button>
      </p>
      <p v-if="rights.any" class="hint">
        {{ t('board.timelineView.hint') }}
        <template v-if="placedCount">{{ t('board.timelineView.placedHint') }}</template>
      </p>
    </template>
    <div class="sr-only" aria-live="polite">{{ announce }}</div>
  </div>
</template>

<style scoped>
.tl {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 8px 20px 16px;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.fill {
  margin-left: auto;
}
.scroll {
  overflow: auto;
  min-height: 0;
  flex: 1;
}
.sheet {
  position: relative;
}
.axis {
  position: sticky;
  top: 0;
  z-index: 3;
  display: flex;
  background: var(--sheet);
  border-bottom: 1px solid var(--line);
}
.corner {
  position: sticky;
  left: 0;
  z-index: 1;
  flex: none;
  width: 148px;
  background: var(--sheet);
}
.heads {
  position: relative;
  flex: none;
}
.head {
  position: absolute;
  top: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 2px;
  padding: 0 0 6px 12px;
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  white-space: nowrap;
  overflow: hidden;
}
.head.target {
  background: var(--hover);
}
/* A long gap folded to a break: two short strokes over the gutter. */
.break {
  position: absolute;
  top: 10px;
  width: 8px;
  height: 14px;
  border-left: 1.5px solid var(--line-strong);
  border-right: 1.5px solid var(--line-strong);
  transform: skewX(-20deg);
}
.insert {
  position: absolute;
  top: 0;
  z-index: 4;
  width: 2px;
  background: var(--ink);
  pointer-events: none;
}
.insert span {
  position: absolute;
  top: 4px;
  left: 6px;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  background: var(--ink);
  color: var(--sheet);
  font: var(--type-ui-caption);
  white-space: nowrap;
}
.ask {
  position: absolute;
  z-index: 5;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 240px;
  padding: 10px;
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow: var(--shadow-card);
}
.ask label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.ask-hint,
.ask .err {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.ask .err {
  color: var(--danger);
}
.gap {
  min-height: 16px;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.when {
  display: flex;
  gap: 6px;
  min-height: 18px;
  font: var(--type-ui-meta);
}
.day {
  color: var(--ink);
  font-weight: 500;
}
.at {
  color: var(--ink-muted);
}
.path {
  position: absolute;
  top: 0;
  z-index: 0;
  pointer-events: none;
}
.path line {
  stroke: var(--line-strong);
  stroke-width: 1.5;
}
.path line.flash {
  stroke: var(--ink-muted);
  stroke-dasharray: 4 3;
}
.path line.back {
  stroke: var(--danger);
  stroke-dasharray: 4 3;
}
.lane {
  position: relative;
  display: flex;
  border-bottom: 1px solid var(--line);
}
.lane h3 {
  position: sticky;
  left: 0;
  z-index: 2;
  flex: none;
  width: 148px;
  margin: 0;
  padding: 14px 8px 0 0;
  background: var(--sheet);
  font: var(--type-ui-body-strong);
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.track {
  position: relative;
  z-index: 1;
  flex: none;
}
.block {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  white-space: nowrap;
  touch-action: none;
  cursor: grab;
}
.block .title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.block .flag {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.block:hover,
.block[data-menu-open] {
  background: var(--hover);
}
.block.placed {
  border-style: dashed;
  color: var(--ink-muted);
}
.block.other {
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  cursor: default;
}
.block.moving {
  cursor: grabbing;
  z-index: 1;
  box-shadow: var(--shadow-card);
}
.block.warn {
  border-color: var(--danger);
}
.notes p {
  margin: 0 0 4px;
  font: var(--type-ui-body);
  color: var(--danger);
}
/* The empty state: what the Timeline draws, beside the way to start. */
.empty {
  display: flex;
  flex-wrap: wrap;
  gap: 40px;
  align-items: flex-start;
  padding: 24px 4px;
}
.intro {
  flex: 0 1 400px;
  min-width: 280px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.intro-title {
  margin: 0;
  font: var(--type-book-title);
}
.lede {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.points {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
}
.points li {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.num {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: var(--radius-pill);
  background: var(--ai);
  color: var(--on-ink);
  font: var(--type-ui-label);
}
.num.small {
  width: 16px;
  height: 16px;
  font-size: 10px;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 4px;
}
.sample {
  flex: 999 1 480px;
  min-width: 0;
  margin: 0;
  padding: 20px;
  border-radius: var(--radius-sheet);
  background: var(--sheet-sunken);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.sample figcaption {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
}
.sample-note {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sample-scroll {
  overflow-x: auto;
}
.sample-grid {
  display: grid;
  grid-template-columns: 64px repeat(5, minmax(96px, 1fr));
  column-gap: 10px;
  row-gap: 10px;
  min-width: 560px;
  align-items: center;
}
.sample-head {
  grid-row: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
  min-height: 36px;
  justify-content: flex-end;
}
.sample-day {
  font: var(--type-ui-body-strong);
}
.sample-gap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 16px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sample-gap.timed {
  color: var(--ai);
}
.sample-lane {
  grid-column: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body-strong);
}
.sample-block {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 40px;
  padding: 7px 10px;
  box-sizing: border-box;
  border: 1.5px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--card);
  font: var(--type-ui-body);
}
.sample-block.flash {
  border-color: color-mix(in srgb, var(--ai) 55%, var(--line-strong));
}
.sample-block.placed {
  border-style: dashed;
  background: transparent;
  color: var(--ink-muted);
}
.sample-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sample-n {
  margin-right: 6px;
  color: var(--ink-faint);
}
.sample-block .flag {
  font: var(--type-ui-caption);
  color: var(--ai);
}
.num.corner {
  position: absolute;
  top: -7px;
  right: -7px;
}
.none,
.hint,
.checks {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
