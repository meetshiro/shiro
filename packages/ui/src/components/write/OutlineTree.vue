<script lang="ts">
/** The chapter just named in place, whose row takes the focus back once it shows. */
const renamed: { focus: string | null } = { focus: null }
</script>

<script setup lang="ts">
import { canFile, type AvailableTemplate, type ChapterTemplate } from '@shiro/core'
import { haptic } from '../../native/haptics'
import { EyeOff } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DOC_DRAG } from '../../composables/useCanvas'
import { captureDrag, captureOf } from '../../drop/captureDrag'
import { itemDrag, itemSpots, startItemDrag } from '../../drop/itemDrag'
import { useFoldsStore } from '../../stores/folds'
import { useInboxStore } from '../../stores/inbox'
import { useOutlineMarks } from '../../composables/useOutlineMarks'
import { useOutlineMoves, type OutlineSpot } from '../../composables/useOutlineMoves'
import { useRovingList } from '../../composables/useRovingList'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useScrollEdges } from '../../composables/useScrollEdges'
import { useWorkspaceStore } from '../../stores/workspace'
import { hereOf, uploadFlash, useOutlineFileDrops } from '../../composables/useWriteUpload'
import OutlineChapterRow from './OutlineChapterRow.vue'
import OutlineNew from './OutlineNew.vue'
import OutlinePages from './OutlinePages.vue'
import OutlineSceneRow from './OutlineSceneRow.vue'
import { startsPart, type OutlineChapter, type OutlineMark } from './OutlineTicks.vue'
import OutlineViewSwitch from './OutlineViewSwitch.vue'
import HomeCrumb from '../shell/HomeCrumb.vue'

// The chapter outline as a tree, the other view of OutlineTicks.vue: every part and chapter is a
// row that opens its page (ChapterPage.vue) and folds by its arrow, and every scene is named, as in
// the World's outline. A part is a folder: what it holds, its chapters and the scenes it holds
// outside any chapter, sits a step in under it, so what is in a part and what is not reads at a
// glance; a scene outside any chapter is a row with no chapter over it, where it sits in the book.
// Folding is kept with the book (stores/folds.ts); the current scene's chapter and part open by
// themselves. A click with Cmd or Ctrl, or a middle click, opens the scene in a new tab. Scenes,
// chapters and parts drag into a new order (docs/design, "Reordering"): a scene into another
// chapter (dropped on a chapter's row, it goes to the chapter's end) or out of its chapter, a
// chapter into or out of a part (dropped on the lower half of a part's row, it goes to the part's
// end). Past the last row of a chapter or a part, how far left the pointer is says how deep it
// lands: the line starts there. Alt+Up and Alt+Down move the focused one a step. New, under the
// book's name as at the top of the World's outline, makes a scene, a chapter or a part where the
// writer is (OutlineNew.vue).
const props = defineProps<{
  /** The book's name, the heading at the top. */
  book?: string
  chapters: OutlineChapter[]
  current: string | null
  /** The whole book's title page is in view: its row is the current one. */
  titleOn?: boolean
  /** The page before or after the story in view (a page's id, or `cover`): its row is current. */
  pageOn?: string | null
  /** The current scene's moments and headings, listed under it (moments.ts). */
  marks?: OutlineMark[]
  /** The one the writer is at, by its place in `marks`, lit as they read or scroll. */
  markOn?: number
  /** The chapter whose page shows: its row is the current one. */
  chapter?: string | null
}>()
const emit = defineEmits<{
  open: [id: string]
  tab: [id: string]
  title: []
  /** A chapter's page; `newTab` with Cmd or Ctrl, or a middle click. */
  chapter: [id: string, newTab: boolean]
  /** Go to the current scene's moment or heading, by its place in `marks`. */
  mark: [index: number]
  /** Move a moment with its text: `from` and `to` count the scene's moments only. */
  moveMoment: [from: number, to: number]
  /** New › Scene (or Section): one after the scene open, or at the end of the chapter shown. */
  newScene: [into?: string]
  /** New › Chapter: one after the current chapter, with its first scene. */
  newChapter: [template?: AvailableTemplate<ChapterTemplate>]
  /** New › Part: one where the writer is, which takes in what follows it. */
  newPart: []
}>()
const { t } = useI18n()
const { newsIn } = useOutlineMarks()
const workspace = useWorkspaceStore()

const list = ref<HTMLElement>()
// Files from the computer dropped on a row come into the book there (useWriteUpload).
const files = useOutlineFileDrops(
  list,
  () => hereOf(workspace.vault, props.current, props.chapter, props.pageOn),
  true,
)
// While a scene or chapter is dragged, the outline stays clear of the mist: it still reorders them.
watch(
  [list, () => itemDrag.active && !!itemDrag.item && itemDrag.item.kind !== 'passage'],
  ([el, on], _, onCleanup) => {
    if (!el || !on) return
    itemSpots.add(el)
    onCleanup(() => itemSpots.delete(el))
  },
  { immediate: true },
)
useRovingList(list)
/** The rows fade out at the edge they run past; at the top, under New, which stays whole. */
const edges = useScrollEdges(list, '.new')

// ---------------------------------------------------------------- folding

/** Folded parts and chapters, kept with the book (stores/folds.ts). */
const folds = useFoldsStore()
const folded = computed(() => folds.of('write'))
const save = (next: Set<string>) => folds.set('write', next)
function toggle(id: string) {
  const next = new Set(folded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  save(next)
}
const isOpen = (id: string) => !folded.value.has(id)
/**
 * A group set off from the rows above it by a little space: the first chapter or scene after a
 * part, outside it, and scenes outside chapters that follow a chapter, so neither reads as the
 * end of what comes before.
 */
const setApart = (ch: OutlineChapter, ci: number) => {
  const prev = props.chapters[ci - 1]
  return !!prev && ((!ch.part && !!prev.part) || (!!ch.loose && !prev.loose))
}
/** A chapter's scenes show while it is open; scenes outside chapters have no row to fold them. */
const showsScenes = (ch: OutlineChapter) => !!ch.loose || isOpen(ch.id)
/** A chapter in a folded part: hidden with the part's other rows. */
const inFolded = (ch: OutlineChapter) => !!ch.part && folded.value.has(ch.part.id)
/** How many chapters a part holds, said at the end of its divider while it is folded. */
const chaptersIn = (part: string) =>
  props.chapters.filter((c) => c.part?.id === part && !c.loose).length

// The scene being written is always in view: its chapter opens, and the list scrolls to it.
/** A scene's row (OutlineSceneRow.vue), found by its id when it is needed: the rows keep to themselves. */
const rowOf = (id: string) =>
  [...(list.value?.querySelectorAll<HTMLElement>('a[data-scene]') ?? [])].find(
    (el) => el.dataset.scene === id,
  )
function reveal() {
  const id = props.current
  if (!id) return
  const ch = props.chapters.find((c) => c.scenes.some((s) => s.id === id))
  const shut = [ch?.loose ? undefined : ch?.id, ch?.part?.id].filter(
    (x): x is string => !!x && folded.value.has(x),
  )
  if (shut.length) {
    const next = new Set(folded.value)
    for (const x of shut) next.delete(x)
    save(next)
  }
  void nextTick(() => rowOf(id)?.scrollIntoView({ block: 'nearest' }))
}
watch(() => props.current, reveal)
onMounted(reveal)

// ---------------------------------------------------------------- reordering

const moves = useOutlineMoves(() => props.chapters)
// The writer's rights are worked out again at every save: as plain yes or no here, a save that
// changed neither leaves every row as it is.
const mayDrag = computed(() => moves.mayDrag())
const mayMoveChapters = computed(() => moves.mayMoveChapters())
const said = moves.said
/** A chapter's or part's row (OutlineChapterRow.vue), found by its id when it is needed. */
const groupOf = (id: string) =>
  [...(list.value?.querySelectorAll<HTMLElement>('section.group') ?? [])].find(
    (el) => el.dataset.chapter === id || el.dataset.part === id,
  )
const headOf = (id: string) => groupOf(id)?.querySelector<HTMLElement>('.head a.fold')
/** Its fold arrow, which moves the chapter with Alt+arrows as its row does. */
const twistOf = (id: string) => groupOf(id)?.querySelector<HTMLElement>('.head .twist')
function open(id: string) {
  if (!folded.value.has(id)) return
  const next = new Set(folded.value)
  next.delete(id)
  save(next)
}

// Where rows start, in px from the outline's left edge (the styles below place them the same way):
// a part's rows sit INDENT further in; a chapter's row and a scene outside chapters start at EDGE,
// a chapter's name at LABEL, its scenes' names at NAMES.
const INDENT = 12
const EDGE = 10
const LABEL = 28
const NAMES = 38

type Drag = { kind: 'scene' | 'chapter' | 'part'; id: string }
/**
 * Where the drag would land: its place in the book (`spot`), and how the outline shows it. `line`
 * is a 2px line before or after a row (a scene's id, a group's key, or `part:` and a part's id),
 * starting `inset` px in, so its start says how deep the item lands; `into` is the chapter or part
 * whose row lights to take it at its end. `part` is the part it would be in, whose name lights.
 */
interface Mark {
  spot: OutlineSpot
  line?: { on: string; place: 'before' | 'after' }
  into?: string
  inset: number
  part?: string
}
const drag = ref<Drag | null>(null)
const mark = ref<Mark | null>(null)

// An Inbox item dragged in from the Inbox (inbox pick 5B) lands as a new scene where a scene would:
// it is dragged like one, under an id no scene has.
const CAPTURE = '\u0000inbox'
const inbox = useInboxStore()
function adopt(e: DragEvent) {
  if (drag.value) return
  const item = captureOf(e)
  if (item && workspace.vault && canFile(item, 'scene')) drag.value = { kind: 'scene', id: CAPTURE }
}
let opening: { id: string; timer: ReturnType<typeof setTimeout> } | null = null
function stopOpening() {
  if (opening) clearTimeout(opening.timer)
  opening = null
}

function dragScene(e: DragEvent, id: string, title: string) {
  if (!moves.mayDrag()) return e.preventDefault()
  drag.value = { kind: 'scene', id }
  e.dataTransfer?.setData('text/plain', title)
  // The Board's type too, so a scene dragged from here still opens where docs drop.
  e.dataTransfer?.setData(DOC_DRAG, JSON.stringify({ kind: 'doc', id }))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove'
  // It can go to the Notebook, Ask Shiro or beside the text as well (docs/design, "Dragging into
  // the Notebook").
  startItemDrag(e, { kind: 'scene', id, title }, { kind: t('drag.kind.scene') })
}
function dragChapter(e: DragEvent, id: string, title: string) {
  if (!moves.mayMoveChapters()) return e.preventDefault()
  const part = !!workspace.vault?.isPart(workspace.vault.node(id))
  drag.value = { kind: part ? 'part' : 'chapter', id }
  e.dataTransfer?.setData('text/plain', title)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = part ? 'move' : 'copyMove'
  // A chapter goes to the Notebook whole, as one entry; a part only moves in the outline.
  if (part) return
  const scenes = props.chapters.find((c) => c.id === id && !c.loose)?.scenes.length ?? 0
  startItemDrag(
    e,
    { kind: 'chapter', id, title, scenes },
    { kind: t('drag.kind.chapter', { n: scenes }, scenes) },
  )
}
const lower = (e: DragEvent, el: Element) => {
  const r = el.getBoundingClientRect()
  return e.clientY > r.top + r.height / 2
}
/** How far the pointer is from the outline's left edge. */
const pointerX = (e: DragEvent) => e.clientX - (list.value?.getBoundingClientRect().left ?? 0)
/** The last group of a part, under which the line shows for what lands after the part. */
const lastOf = (part: string) => props.chapters.findLast((c) => c.part?.id === part)
const endsPart = (ch: OutlineChapter, ci: number) =>
  !!ch.part && props.chapters[ci + 1]?.part?.id !== ch.part.id

/**
 * Where the drag would land, from the group under the pointer; null where it cannot.
 *
 * A scene lands before or after the scene it is over, or at the end of the chapter whose row it is
 * over. A chapter lands before or after the chapter it is over (its upper or lower half), or the
 * scene outside chapters it is over; a part lands before or after what is at the top of the book,
 * after the part whose rows it is over.
 *
 * Past the last row of a chapter or a part there is more than one place to land, and how far left
 * the pointer is chooses: under the chapter's scenes, in the chapter; further left, out of it,
 * just after it; and at the end of a part, left of the part's rows, out of the part, after it. So
 * dragging a part's last chapter or scene to the left takes it out of the part.
 */
function markFor(e: DragEvent, ch: OutlineChapter, ci: number): Mark | null {
  const d = drag.value
  const v = workspace.vault
  if (!d || !v) return null
  const at = moves.spots(d.id)
  const target = e.target as Element
  const depth = ch.part ? INDENT : 0
  const x = pointerX(e)
  const part = ch.part ? v.node(ch.part.id) : undefined
  const inPart = ch.part ? { part: ch.part.id } : {}
  const row = target.closest<HTMLElement>('[data-scene]')
  const scene = row ? v.node(row.dataset.scene!) : undefined
  const below = row ? lower(e, row) : false
  const lastRow = !!scene && ch.scenes.at(-1)?.id === scene.id
  /** After the part, outside it: from its last row, with the pointer left of the part's rows. */
  const afterPart = (): Mark | null => {
    const spot = part && endsPart(ch, ci) && x < EDGE + INDENT ? at.after(part) : null
    return spot && { spot, line: { on: ch.key, place: 'after' }, inset: EDGE }
  }
  /** Before or after a scene outside chapters, at its level. */
  const beside = (): Mark | null => {
    if (!scene || scene.id === d.id) return null
    const spot = below ? at.after(scene) : at.before(scene)
    const line = { on: scene.id, place: below ? 'after' : 'before' } as const
    return spot && { spot, line, inset: EDGE + depth, ...inPart }
  }

  if (d.kind === 'scene') {
    if (scene && row) {
      // The chapter's last scene, or the one dragged when it is the last: to the left, out of it.
      if (lastRow && (below || scene.id === d.id)) {
        const out = afterPart()
        if (out) return out
        const folder = ch.loose ? undefined : v.node(ch.id)
        const spot = folder && x < LABEL + depth ? at.after(folder) : null
        if (spot)
          return { spot, line: { on: ch.key, place: 'after' }, inset: EDGE + depth, ...inPart }
      }
      if (ch.loose) return beside()
      if (scene.id === d.id) return null
      const i = ch.scenes.filter((s) => s.id !== d.id).findIndex((s) => s.id === scene.id)
      const spot = at.inGroup(ch, i + (below ? 1 : 0))
      const line = { on: scene.id, place: below ? 'after' : 'before' } as const
      return spot && { spot, line, inset: NAMES + depth, ...inPart }
    }
    if (ch.loose || !target.closest('.head')) return null
    const spot = at.inGroup(ch, ch.scenes.filter((s) => s.id !== d.id).length)
    return spot && { spot, into: ch.id, inset: 0, ...inPart }
  }

  if (d.kind === 'part') {
    if (part) {
      const spot = part.id === d.id ? null : at.after(part)
      return (
        spot && { spot, line: { on: lastOf(part.id)?.key ?? ch.key, place: 'after' }, inset: EDGE }
      )
    }
    if (ch.loose) return beside()
  } else if (ch.loose) {
    if (lastRow && below) return afterPart() ?? beside()
    return beside()
  }
  // A chapter or part over a chapter: before it or after it, by the half of its rows it is over.
  const section = target.closest('section')
  const folder = v.node(ch.id)
  if (!section || !folder) return null
  const under = lower(e, section)
  if (under && d.kind === 'chapter') {
    const out = afterPart()
    if (out) return out
  }
  if (ch.id === d.id) return null
  const spot = under ? at.after(folder) : at.before(folder)
  const line = { on: ch.key, place: under ? 'after' : 'before' } as const
  return spot && { spot, line, inset: EDGE + depth, ...inPart }
}
/**
 * Over a part's own row: a part goes before it; a chapter or a scene goes before it from the row's
 * upper half, or into it from its lower half, a scene outside its chapters. What goes in goes to
 * its end.
 */
function markForPart(e: DragEvent, id: string): Mark | null {
  const d = drag.value
  const part = workspace.vault?.node(id)
  if (!d || !part || d.id === id) return null
  const at = moves.spots(d.id)
  const head = (e.target as Element).closest('.head')
  if (d.kind !== 'part' && head && lower(e, head))
    return { spot: at.end(part), into: id, inset: 0, part: id }
  const spot = at.before(part)
  return spot && { spot, line: { on: `part:${id}`, place: 'before' }, inset: EDGE }
}
/** Under the last row: the end of the book, outside any part. */
function markForEnd(e: DragEvent): Mark | null {
  const d = drag.value
  const v = workspace.vault
  const rows = list.value?.querySelectorAll('section.group')
  const bottom = rows?.length ? rows[rows.length - 1]!.getBoundingClientRect().bottom : null
  if (!d || !v || bottom === null || e.clientY < bottom) return null
  const last = props.chapters.at(-1)
  const on = last?.part && inFolded(last) ? `part:${last.part.id}` : last?.key
  return {
    spot: moves.spots(d.id).end(v.manuscript),
    ...(on ? { line: { on, place: 'after' as const } } : {}),
    inset: EDGE,
  }
}
const sameMark = (a: Mark | null, b: Mark) =>
  !!a &&
  a.line?.on === b.line?.on &&
  a.line?.place === b.line?.place &&
  a.into === b.into &&
  a.inset === b.inset &&
  a.part === b.part &&
  a.spot.parent === b.spot.parent &&
  a.spot.index === b.spot.index
function show(e: DragEvent, m: Mark | null) {
  if (!m) {
    mark.value = null
    stopOpening()
    return
  }
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  if (!sameMark(mark.value, m)) mark.value = m
  // Held over a folded chapter's or part's row a moment, it opens to take what moves in its place.
  const folder = m.into
  if (folder && folded.value.has(folder)) {
    if (opening?.id !== folder) {
      stopOpening()
      opening = { id: folder, timer: setTimeout(() => open(folder), 700) }
    }
  } else stopOpening()
}
const dragOverPart = (e: DragEvent, id: string) => (adopt(e), show(e, markForPart(e, id)))
const dragOver = (e: DragEvent, ch: OutlineChapter, ci: number) => (
  adopt(e),
  show(e, markFor(e, ch, ci))
)
/** Over the outline itself, clear of its rows: under the last one, the end of the book. */
function dragOverList(e: DragEvent) {
  adopt(e)
  if (!drag.value || (e.target as Element).closest('section.group')) return
  show(e, markForEnd(e))
}
function dragLeave(e: DragEvent) {
  const to = e.relatedTarget as Node | null
  if (!to || !list.value?.contains(to)) {
    mark.value = null
    stopOpening()
    if (drag.value?.id === CAPTURE) drag.value = null
  }
}
/** Runs a move and keeps the folded chapters folded: a chapter's id follows its folder's name. */
async function moving(run: () => Promise<string | null>) {
  const { moved, kept } = await moves.following(folded.value, run)
  if (moved) save(new Set(kept))
  return moved
}
/** Moves what is dragged to where the mark says. */
async function land(e: DragEvent, m: Mark | null) {
  const d = drag.value
  const item = d?.id === CAPTURE ? captureDrag.value : null
  dragEnd()
  if (!m || !d) return
  e.preventDefault()
  haptic('drop')
  if (d.id === CAPTURE) {
    if (item) await inbox.file(item, { to: 'scene', parent: m.spot.parent.id, index: m.spot.index })
    return
  }
  await moving(() => moves.moveTo(d.id, m.spot))
}
const dropPart = (e: DragEvent, id: string) => land(e, markForPart(e, id))
const drop = (e: DragEvent, ch: OutlineChapter, ci: number) => land(e, markFor(e, ch, ci))
function dropList(e: DragEvent) {
  if (!drag.value || (e.target as Element).closest('section.group')) return
  void land(e, markForEnd(e))
}
function dragEnd() {
  drag.value = null
  mark.value = null
  stopOpening()
}
/** The drop line on a row: a scene's (its id), a group's (its key) or a part's (`part:` and its id). */
const lineOn = (key: string) =>
  mark.value?.line?.on === key ? `drop-${mark.value.line.place}` : undefined

/**
 * Delete or Backspace on a focused row sends its scene, chapter or part to the trash, as its menu's
 * Move to trash does (Undo on the notice); the focus goes to the row that takes its place.
 */
function keyTrash(e: KeyboardEvent, id: string) {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return false
  if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return false
  e.preventDefault()
  if (!sceneMenu.mayTrashItem(id)) return true
  const rows = [...(list.value?.querySelectorAll<HTMLElement>('a.nav-row.scene, a.fold') ?? [])]
  const at = rows.indexOf(e.target as HTMLElement)
  const next = at < 0 ? undefined : (rows[at + 1] ?? rows[at - 1])
  void sceneMenu.trashItem(id).then(() => {
    // The rows are drawn again: the one after is found by what it was, if it still is.
    void nextTick(() => {
      const scene = next?.dataset.scene
      const again = scene ? rowOf(scene) : undefined
      ;(again ?? (next?.isConnected ? next : undefined))?.focus()
    })
  })
  return true
}
async function keyScene(e: KeyboardEvent, id: string) {
  if (keyTrash(e, id)) return
  if (!e.altKey || e.metaKey || e.ctrlKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  e.preventDefault()
  const now = await moving(() => moves.stepScene(id, e.key === 'ArrowUp'))
  if (!now) return
  const ch = props.chapters.find((c) => c.scenes.some((s) => s.id === now))
  if (ch && !ch.loose) open(ch.id)
  if (ch?.part) open(ch.part.id)
  await nextTick()
  const row = rowOf(now)
  row?.focus()
  row?.scrollIntoView({ block: 'nearest' })
}
async function keyChapter(e: KeyboardEvent, id: string) {
  if (!e.altKey || e.metaKey || e.ctrlKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  e.preventDefault()
  const from = (e.target as HTMLElement).classList.contains('twist') ? twistOf : headOf
  const now = await moving(() => moves.stepChapter(id, e.key === 'ArrowUp'))
  if (!now) return
  const part = workspace.vault?.partOf(now)
  if (part && part.id !== now) open(part.id)
  await nextTick()
  const row = from(now)
  row?.focus()
  row?.scrollIntoView({ block: 'nearest' })
}

// ---------------------------------------------------------------- moments (moments.ts)

// The open scene's moments drag into a new order among themselves, and Alt+Up and Alt+Down move the
// focused one a step, with the text that follows each. Headings are listed to jump to, not moved.
const marks = computed(() => props.marks ?? [])
/** A row's place among the moments only, as the editor counts them. */
const momentAt = (i: number) => marks.value.slice(0, i).filter((m) => m.kind === 'moment').length
const momentCount = computed(() => marks.value.filter((m) => m.kind === 'moment').length)
const markRows: HTMLElement[] = []
function setMarkRow(i: number, el: unknown) {
  if (el instanceof HTMLElement) markRows[i] = el
}
const markDrag = ref<number | null>(null)
const markDrop = ref<{ i: number; place: 'before' | 'after' } | null>(null)
const markSaid = ref('')
// One live region for the outline: a scene or chapter moved since speaks instead.
watch(said, () => (markSaid.value = ''))
const markName = (m: OutlineMark) => m.title || t('moments.unnamed')

function dragMark(e: DragEvent, i: number) {
  markDrag.value = i
  e.dataTransfer?.setData('text/plain', markName(marks.value[i]!))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function overMark(e: DragEvent, i: number) {
  if (markDrag.value === null || marks.value[i]?.kind !== 'moment') return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const place = lower(e, e.currentTarget as Element) ? 'after' : 'before'
  if (markDrop.value?.i !== i || markDrop.value.place !== place) markDrop.value = { i, place }
}
function dropMark(e: DragEvent) {
  const from = markDrag.value
  const at = markDrop.value
  endMark()
  if (from === null || !at) return
  e.preventDefault()
  moveMark(from, momentAt(at.i) + (at.place === 'after' ? 1 : 0))
}
function endMark() {
  markDrag.value = null
  markDrop.value = null
}
/** Moves the moment of row `row` so it comes before the moment now at `to`, and keeps it focused. */
function moveMark(row: number, to: number) {
  const from = momentAt(row)
  if (to === from || to === from + 1 || to < 0 || to > momentCount.value) return
  const now = to > from ? to - 1 : to
  focusAfter = { moment: now, name: markName(marks.value[row]!) }
  emit('moveMoment', from, to)
}
// The editor gives the outline its new list once the text has moved: the moved row keeps the focus
// then, and the move is said aloud.
let focusAfter: { moment: number; name: string } | null = null
watch(marks, async () => {
  const f = focusAfter
  if (!f) return
  focusAfter = null
  await nextTick()
  const i = marks.value.findIndex((m, k) => m.kind === 'moment' && momentAt(k) === f.moment)
  markRows[i]?.focus()
  markSaid.value = t('moments.moved', { title: f.name, n: f.moment + 1, total: momentCount.value })
})
function keyMark(e: KeyboardEvent, i: number) {
  if (!e.altKey || e.metaKey || e.ctrlKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  if (marks.value[i]?.kind !== 'moment') return
  e.preventDefault()
  const from = momentAt(i)
  moveMark(i, e.key === 'ArrowUp' ? from - 1 : from + 2)
}
const markClass = (i: number) =>
  markDrop.value?.i === i ? `drop-${markDrop.value.place}` : undefined

// ---------------------------------------------------------------- renaming

// A double-click on a chapter's or part's name, or F2 on its row, names it in place: Enter or
// leaving the field keeps the name, Escape puts it back. One the writer names keeps its name as it
// moves; the ones Shiro named ("Chapter 3", "Part 2") follow their place (Vault.renameChapters).
const sceneMenu = useSceneMenu()
const naming = ref<string | null>(null)
const nameDraft = ref('')
const mayName = (id: string) => sceneMenu.mayRename(id)
async function startNaming(id: string) {
  if (!mayName(id)) return
  nameDraft.value = workspace.vault?.node(id)?.title ?? ''
  naming.value = id
  await nextTick()
  const input = list.value?.querySelector<HTMLInputElement>('.name-input')
  input?.focus()
  input?.select()
}
async function endNaming(keep: boolean) {
  const id = naming.value
  if (!id) return
  naming.value = null
  const title = nameDraft.value.trim()
  const node = workspace.vault?.node(id)
  let now: string | null = id
  if (keep && node && title && title !== node.title)
    now = await moving(async () => {
      await sceneMenu.rename(id, title)
      return node.id
    })
  // Its row comes back once the outline has the new name: here, or in the outline Write shows
  // again when a chapter page follows its chapter to its new address.
  renamed.focus = now ?? id
  await nextTick()
  focusRenamed()
}
function focusRenamed() {
  const el = renamed.focus ? headOf(renamed.focus) : undefined
  if (!el) return
  renamed.focus = null
  el.focus()
}
watch(() => props.chapters, focusRenamed, { flush: 'post' })
onMounted(() => void nextTick(focusRenamed))
function keyName(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    void endNaming(true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    void endNaming(false)
  }
}
function keyHead(e: KeyboardEvent, id: string) {
  if (e.key === 'F2' && !e.altKey && !e.metaKey && !e.ctrlKey) {
    e.preventDefault()
    void startNaming(id)
  } else if (!keyTrash(e, id)) void keyChapter(e, id)
}

/** A chapter's or part's row opens its page, as a World folder's does. */
function pickChapter(e: MouseEvent, id: string) {
  emit('chapter', id, e.metaKey || e.ctrlKey || e.button === 1)
}
function pick(e: MouseEvent, id: string) {
  if (e.metaKey || e.ctrlKey) emit('tab', id)
  else emit('open', id)
}
</script>

<template>
  <nav
    ref="list"
    class="tree nav-dense edge-fade"
    :class="{ 'more-above': edges.above, 'more-below': edges.below }"
    :aria-label="t('write.outline')"
    :style="{ '--part-indent': `${INDENT}px`, '--drop-inset': `${mark?.inset ?? 0}px` }"
    data-testid="outline-tree"
    @dragover="dragOverList"
    @dragleave="dragLeave"
    @drop="dropList"
    @dragover.capture="files.over"
    @dragleave.capture="files.leave"
    @drop.capture="files.drop"
  >
    <div v-if="book" class="book-row">
      <HomeCrumb class="home" />
      <h3 class="t-section-title book" data-testid="outline-book">{{ book }}</h3>
      <OutlineViewSwitch class="view-switch" />
    </div>
    <!-- Under the book's name, which sits where the Board's does (outline-book.spec). -->
    <OutlineNew
      class="new"
      :current="current"
      :chapter="chapter"
      :page-on="pageOn"
      @scene="(into?: string) => emit('newScene', into)"
      @chapter="(x?: AvailableTemplate<ChapterTemplate>) => emit('newChapter', x)"
      @part="emit('newPart')"
    />
    <!-- Before the chapters: the cover, the title page and the pages before the story. -->
    <OutlinePages
      side="front"
      :indent="INDENT"
      :title-on="titleOn"
      :on="pageOn"
      @title="emit('title')"
    />
    <template v-for="(ch, ci) in chapters" :key="ch.key">
      <!-- A part's row, above what it holds: its name in small capitals on a rule that runs to the
           edge; its chapters and its scenes outside chapters sit under it, a step in. -->
      <section
        v-if="startsPart(chapters, ci)"
        class="group part"
        :class="[
          lineOn(`part:${ch.part!.id}`),
          { dragging: drag?.id === ch.part!.id, takes: mark?.part === ch.part!.id },
        ]"
        :aria-label="ch.part!.title"
        :data-part="ch.part!.id"
        data-testid="outline-part-group"
        @dragover="dragOverPart($event, ch.part!.id)"
        @dragleave="dragLeave"
        @drop="dropPart($event, ch.part!.id)"
      >
        <OutlineChapterRow
          :id="ch.part!.id"
          :draft="naming === ch.part!.id ? nameDraft : ''"
          :title="ch.part!.title"
          part
          :open="isOpen(ch.part!.id)"
          :on="ch.part!.id === chapter"
          :into="mark?.into === ch.part!.id"
          :naming="naming === ch.part!.id"
          :draggable="naming !== ch.part!.id && mayMoveChapters"
          :count="isOpen(ch.part!.id) ? undefined : chaptersIn(ch.part!.id)"
          :view-switch="ci === 0 && !book"
          @drag="(e: DragEvent) => dragChapter(e, ch.part!.id, ch.part!.title)"
          @drag-end="dragEnd"
          @toggle="toggle(ch.part!.id)"
          @move-key="(e: KeyboardEvent) => keyChapter(e, ch.part!.id)"
          @key="(e: KeyboardEvent) => keyHead(e, ch.part!.id)"
          @pick="(e: MouseEvent) => pickChapter(e, ch.part!.id)"
          @rename="startNaming(ch.part!.id)"
          @update:draft="(name: string) => (nameDraft = name)"
          @name-key="keyName"
          @name-end="endNaming(true)"
        />
      </section>
      <section
        v-if="!inFolded(ch)"
        class="group"
        :class="[
          lineOn(ch.key),
          {
            dragging: !ch.loose && drag?.id === ch.id,
            'in-part': !!ch.part,
            apart: setApart(ch, ci),
            loose: ch.loose,
            flash: !ch.loose && uploadFlash.has(ch.id),
          },
        ]"
        :data-chapter="ch.loose ? undefined : ch.id"
        :aria-label="ch.part && ch.loose ? ch.part.title : ch.title"
        @dragover="dragOver($event, ch, ci)"
        @dragleave="dragLeave"
        @drop="drop($event, ch, ci)"
      >
        <!-- Scenes outside any chapter have no row over them: they sit where a chapter would. -->
        <OutlineChapterRow
          v-if="!ch.loose"
          :id="ch.id"
          :draft="naming === ch.id ? nameDraft : ''"
          :title="ch.title"
          :open="isOpen(ch.id)"
          :on="ch.id === chapter"
          :into="mark?.into === ch.id"
          :naming="naming === ch.id"
          :draggable="naming !== ch.id && mayMoveChapters"
          :news="!isOpen(ch.id) && newsIn(ch.scenes.map((x) => x.id))"
          :view-switch="ci === 0 && !book && !ch.part"
          @drag="(e: DragEvent) => dragChapter(e, ch.id, ch.title)"
          @drag-end="dragEnd"
          @toggle="toggle(ch.id)"
          @move-key="(e: KeyboardEvent) => keyChapter(e, ch.id)"
          @key="(e: KeyboardEvent) => keyHead(e, ch.id)"
          @pick="(e: MouseEvent) => pickChapter(e, ch.id)"
          @rename="startNaming(ch.id)"
          @update:draft="(name: string) => (nameDraft = name)"
          @name-key="keyName"
          @name-end="endNaming(true)"
        />
        <template v-if="showsScenes(ch)">
          <template v-for="s in ch.scenes" :key="s.id">
            <OutlineSceneRow
              :id="s.id"
              :title="s.title"
              :words="s.words"
              :chapter="ch.part && ch.loose ? ch.part.title : ch.title"
              :on="s.id === current"
              :dragging="drag?.id === s.id"
              :line="lineOn(s.id)"
              :flash="uploadFlash.has(s.id)"
              :draggable="mayDrag"
              @drag="(e: DragEvent) => dragScene(e, s.id, s.title)"
              @drag-end="dragEnd"
              @key="(e: KeyboardEvent) => keyScene(e, s.id)"
              @pick="(e: MouseEvent) => pick(e, s.id)"
              @tab="emit('tab', s.id)"
            />
            <!-- The open scene's moments and headings, a step in from its name. -->
            <template v-if="s.id === current">
              <a
                v-for="(m, i) in marks"
                :key="`${i}:${m.kind}:${m.title}`"
                :ref="(el) => setMarkRow(i, el)"
                href="#"
                class="nav-row mark"
                :class="[m.kind, markClass(i), { dragging: markDrag === i, here: i === markOn }]"
                :aria-current="i === markOn ? 'location' : undefined"
                :draggable="m.kind === 'moment'"
                :title="m.kind === 'moment' ? t('moments.hint') : undefined"
                :aria-label="
                  m.kind === 'moment' ? t('moments.label', { title: markName(m) }) : m.title
                "
                :aria-keyshortcuts="m.kind === 'moment' ? 'Alt+ArrowUp Alt+ArrowDown' : undefined"
                data-testid="outline-mark"
                @click.prevent="emit('mark', i)"
                @keydown="keyMark($event, i)"
                @dragstart.stop="dragMark($event, i)"
                @dragover.stop="overMark($event, i)"
                @drop.stop="dropMark"
                @dragend.stop="endMark"
              >
                <EyeOff
                  v-if="m.kind === 'moment'"
                  :size="12"
                  :stroke-width="1.8"
                  class="eye"
                  aria-hidden="true"
                />
                <span class="name">{{ markName(m) }}</span>
              </a>
            </template>
          </template>
        </template>
      </section>
    </template>
    <!-- After the chapters: the pages after the story. -->
    <OutlinePages side="back" :indent="INDENT" :on="pageOn" />
    <p class="sr-only" role="status">{{ markSaid || said }}</p>
  </nav>
</template>

<style scoped>
/* A file dragged from the computer over a row: it comes in there (useOutlineFileDrops). */
.file-over {
  border-radius: var(--radius-sm);
  box-shadow: inset 0 0 0 2px var(--focus);
}
/* Rows an upload just made, lit a moment. */
.flash {
  animation: upload-flash 1.6s var(--ease-out, ease-out);
}
@keyframes upload-flash {
  from {
    background: color-mix(in srgb, var(--focus) 18%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .flash {
    animation: none;
  }
}
.tree {
  display: flex;
  flex-direction: column;
  overflow: hidden auto;
  scrollbar-width: none;
  padding-bottom: 24px;
}
/* New stays at the top as the outline scrolls, as it does in the World's. */
.new {
  position: sticky;
  top: 0;
  z-index: 2;
  margin-bottom: 10px;
  padding-top: 4px;
  background-color: var(--sheet);
}
/* Chapters are split by space, not lines (docs/design, Lines and dividers). What a part holds sits
   a step in under its name (--part-indent): its chapters, their scenes and its scenes outside
   chapters all start that much further in, so the first row back at the edge is out of the part. */
.group {
  display: flex;
  flex-direction: column;
  --inset: 0px;
}
.group.in-part {
  --inset: var(--part-indent);
}
/* Set off from the rows above (setApart): what follows a part, outside it, and scenes outside
   chapters after a chapter's own. */
.group.apart {
  margin-top: var(--space-2);
}
/* A chapter's or part's row styles itself (OutlineChapterRow.vue), a scene's too
   (OutlineSceneRow.vue). The way back to lines sits at the end of the book's name. */
.view-switch {
  position: absolute;
  right: 4px;
}
/* A moment or heading of the open scene: a step further in, in the smaller type. A moment, which
   only the writer sees, is fainter and carries the eye-off mark. */
.mark {
  position: relative;
  gap: 6px;
  padding-left: calc(52px + var(--inset));
  min-width: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.mark.moment {
  padding-left: calc(34px + var(--inset));
  color: var(--ink-faint);
}
.loose .mark {
  padding-left: calc(var(--outline-text-inset) + 14px + var(--inset));
}
.loose .mark.moment {
  padding-left: calc(var(--outline-text-inset) - 4px + var(--inset));
}
.mark .eye {
  flex: none;
}
/* The one the writer is at: in ink, under the scene's own lit row. */
.mark.here {
  color: var(--ink);
}
.mark.drop-before::after,
.mark.drop-after::after {
  content: '';
  position: absolute;
  left: calc(34px + var(--inset));
  right: 6px;
  height: 2px;
  border-radius: 1px;
  background: var(--focus);
  pointer-events: none;
}
.book-row {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  min-height: 24px;
  margin-bottom: 4px;
}
/* Home's crumb starts where the Board's does, at the sheet header's inset (the cards' left edge
   there), so the house and the name stay put when switching between the two; New and the rows sit
   10px further out. The name sits 8px past the slash, where the Board's starts inside its hover
   pill. */
.home {
  padding-left: calc(var(--sheet-header-inset) - var(--nav-inset));
}
.book {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 0 32px 0 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.title-row {
  flex: none;
  padding-left: var(--outline-text-inset);
  margin-bottom: 4px;
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* A part is a folder drawn as a divider (docs/design, "Reordering", parts): a little space above
   it, its name in small capitals, quieter than a chapter's, on a hairline that runs to the edge,
   and its arrow always there, as a chapter's is. The current part's name and rule are in ink
   rather than on the lit ground, as they are while a drag would land in the part. What it holds
   sits a step in under it. The row's own styles are in OutlineChapterRow.vue. */
.part {
  margin-top: var(--space-3);
}
/* Reordering (docs/design, "Reordering"): what moves fades to half; a 2px line in the focus colour
   shows where it lands, starting where what lands would start (--drop-inset: under a chapter's
   scenes, at a part's rows, or at the edge for the book), so its start says how deep; a chapter or
   part that takes what moves at its end fills as a lit row. */
.dragging {
  opacity: 0.5;
}
.group {
  position: relative;
}
.group.drop-before::after,
.group.drop-after::after {
  content: '';
  position: absolute;
  left: var(--drop-inset);
  right: 6px;
  height: 2px;
  border-radius: 1px;
  background: var(--focus);
  pointer-events: none;
  z-index: 1;
}
.drop-before::after {
  top: -1px;
}
.drop-after::after {
  bottom: -1px;
}
</style>
