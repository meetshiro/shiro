<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import {
  allNotes,
  mainImage,
  type BookmarkItem,
  type Entry,
  type EntryKind,
  type InboxItem,
  type WorldSort,
} from '@shiro/core'
import {
  ArrowDownUp,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clapperboard,
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  ImagePlus,
  House,
  Images,
  Inbox,
  ListChecks,
  MoreHorizontal,
  Network,
  NotebookPen,
  SpellCheck,
  Plus,
  Sparkles,
  TrendingUp,
  Waypoints,
} from 'lucide-vue-next'
import {
  DropdownMenuSeparator,
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, provide, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBookmarks } from '../../composables/useBookmarks'
import { useRovingList } from '../../composables/useRovingList'
import { tabKey, useDeskTabs, type TabTarget } from '../../composables/useDeskTabs'
import { scanDrop, type DropScan } from '../../drop/scan'
import { captureOf } from '../../drop/captureDrag'
import { itemDrag, itemOf, type DragItem } from '../../drop/itemDrag'
import { useFoldsStore } from '../../stores/folds'
import { useInboxStore } from '../../stores/inbox'
import { useItemDrops, type ItemDropped } from '../../composables/useItemDrops'
import { useFileDrops } from '../../drop/useFileDrops'
import { useBackend } from '../../backend/types'
import { useWorld, type OutlineGroup } from '../../composables/useWorld'
import { usePlatform } from '../../platform'
import { useAiStore } from '../../stores/ai'
import { useMediaStore } from '../../stores/media'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWorldScanStore } from '../../stores/worldScan'
import BookmarkList from '../base/BookmarkList.vue'
import IconButton from '../base/IconButton.vue'
import type { NewItem } from '../base/NewMenu.vue'
import EntryMenuItems from '../menu/EntryMenuItems.vue'
import ItemMenu from '../menu/ItemMenu.vue'
import MenuRow from '../menu/MenuRow.vue'
import MenuSubRow from '../menu/MenuSubRow.vue'
import NewItems from '../menu/NewItems.vue'
import OpenItems from '../menu/OpenItems.vue'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import NameDialog from '../base/NameDialog.vue'
import { customKindIcon, KIND_ICONS } from './kindIcons'
import DeleteFolderDialog from './DeleteFolderDialog.vue'
import FolderMenuItems from './FolderMenuItems.vue'
import MoveToDialog from './MoveToDialog.vue'
import {
  ENTRY_DRAG,
  FOLDER_DRAG,
  OUTLINE,
  type DragRow,
  type DropRow,
  type DropWhere,
} from './outline'
import WorldNew from './WorldNew.vue'
import WorldOutlineRows from './WorldOutlineRows.vue'
import { useNotebookName } from '../../composables/useNotebookName'

// The World's outline, at the left of the sheet as the chapter outline is in Write: New at the top,
// then the project's bookmarks, the pages that are always there (map, continuity, review queue, style sheet), then a
// folder per kind with its shelves and entries, the writer's own folders and the media boards. Kinds,
// shelves and Media fold, and remember it. An entry drags onto a shelf or another folder to move there; files
// dragged in from the computer become entries where they are dropped, or join the entry they are
// dropped on (docs/world/README.md). Every page and folder has its icon, the one New gives its kind;
// a folder's arrow takes the icon's place while it is pointed at or focused, as its fold button.
// Every row is one ink, icons one step softer (full ink on the selected row). Two hairlines split the
// home row, the pages and the folders (picked 1A 2A 4B 5A 6A, lines in place of titles). Folders
// carry no count: World's home and the folder pages say how many entries each holds.
// The menu of the empty space wraps the list and renders no element of its own, so the class and
// listeners the lens gives the outline (its width, the floating card, Escape) go on the list.
defineOptions({ inheritAttrs: false })

const { t } = useI18n()
const notebookName = useNotebookName()
const platform = usePlatform()
const list = ref<HTMLElement>()
useRovingList(list)
const w = useWorld()
const media = useMediaStore()
/** Images and shorts being made with Shiro, newest first, until kept or dropped. */
const drafts = computed(() => [...media.drafts.values()].reverse())
const drops = useFileDrops()
const itemDrops = useItemDrops()
const scan = useWorldScanStore()
const ai = useAiStore()
// Scan for World sits on the Review queue's row, beside the count it feeds (option A): it opens
// the queue, where its progress and result are told, and reads the changed scenes.
const canScan = computed(() => !w.research.value && !ai.toolsOff)
async function scanWorld() {
  w.openQueue()
  await scan.scan()
}
const workspace = useWorkspaceStore()
const sel = computed(() => w.selection.value)
const on = (type: string, id?: string) => {
  const s = sel.value
  return s.type === type && (!id || ('id' in s && s.id === id) || ('key' in s && s.key === id))
}
const { open } = useBookmarks()
const desk = useDeskTabs()
/** Cmd or Ctrl, or the middle button, opens in a new tab; a plain click opens in this one. */
function pick(e: MouseEvent, target: TabTarget, here: () => void) {
  if (e.metaKey || e.ctrlKey || e.button === 1) void desk.open(tabKey(target), { newTab: true })
  else here()
}
const middle = (e: MouseEvent, target: TabTarget) => e.button === 1 && pick(e, target, () => {})
/** Entries and boards open here; scenes and notes in Write. */
const openStarred = (b: BookmarkItem) =>
  b.kind === 'entry' ? w.openEntry(b.id) : b.kind === 'board' ? w.openBoard(b.id) : open(b)

const current = computed(() => (sel.value.type === 'entry' ? sel.value.id : null))
/** Write's notes are the Notebook's pages too (docs/book): listed here, opened in Write, still
 *  linked to their scenes. */
const notes = computed(() => {
  void workspace.version
  const v = workspace.vault
  // A Carnet has no Write notes: its pages are its notes.
  return v && !v.isCarnet ? allNotes(v.notes) : []
})

/** World's own pages, each with its menu: open here or in a new tab. */
const pages = computed(() => {
  // The style sheet's count changes in place: read the World's version so it follows.
  void workspace.worldVersion
  const all = [
    { view: 'map', label: t('world.map.title'), icon: Network, open: w.openMap, count: 0 },
    {
      view: 'continuity',
      label: t('world.continuity.title'),
      icon: ListChecks,
      open: w.openContinuity,
      count: 0,
    },
    {
      view: 'trackers',
      label: t('world.trackers.title'),
      icon: TrendingUp,
      open: w.openTrackers,
      count: 0,
    },
    {
      view: 'threads',
      label: t('world.threadsPage.title'),
      icon: Waypoints,
      open: w.openThreads,
      count: 0,
    },
    {
      view: 'queue',
      label: t('world.scan.queue'),
      icon: Inbox,
      open: w.openQueue,
      count: scan.waiting.length,
    },
    {
      view: 'style',
      label: t('world.kinds.style'),
      icon: SpellCheck,
      open: w.openStyle,
      count: w.world.value?.style.length ?? 0,
    },
  ] as const
  // A Carnet reads no book: only the relationship map, once People is on (its characters' links).
  if (w.carnet.value)
    return all.filter((p) => p.view === 'map' && w.kinds.value.includes('character'))
  return all.filter(
    (p) =>
      p.view === 'style' || (!w.research.value && (p.view !== 'threads' || !!workspace.series)),
  )
})

// ---------------------------------------------------------------- folding

/** Folded kinds, shelves and places, kept with the book (stores/folds.ts). */
const folds = useFoldsStore()
const folded = computed(() => folds.of('world'))
const save = (next: Set<string>) => folds.set('world', next)
function toggle(key: string) {
  const next = new Set(folded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  save(next)
}
const isOpen = (key: string) => !folded.value.has(key)
/** Folds every kind, or opens them all, from the menu of the outline's empty space. */
function foldAll(fold: boolean) {
  const next = new Set(fold ? [...w.outline.value.map((g) => g.key), 'media'] : [])
  save(next)
}
/** A right-click on a row without a menu of its own (Media, Notes, a note) opens the empty space's
 * menu: that row stays lit while it shows, as a thing's own menu lights its row. The rows that have
 * their own menu stop the event, so only these reach the list. */
let spaceRow: Element | null = null
function spaceMenuAt(e: MouseEvent) {
  spaceRow?.removeAttribute('data-menu-open')
  spaceRow = (e.target as Element | null)?.closest('.head, .nav-row') ?? null
  spaceRow?.setAttribute('data-menu-open', '')
}
function spaceMenuOpen(open: boolean) {
  if (open) return
  spaceRow?.removeAttribute('data-menu-open')
  spaceRow = null
}
/** What the empty space's New makes: an entry of each kind (sources ask more, from New), a board. */
const newItems = computed<NewItem[]>(() => [
  {
    id: 'page',
    label: t('world.newPage'),
    icon: FileText,
    run: () => void w.create('custom', { root: true }),
  },
  ...w.kinds.value
    .filter((k) => k !== 'source')
    .map((k) => ({
      id: k,
      label: t(`world.kind.${k}`),
      icon: KIND_ICONS[k],
      run: () => void w.create(k),
    })),
  { id: 'media', label: t('world.kind.media'), icon: Images, run: () => void w.createBoard() },
])
const groupOpen = (g: OutlineGroup) => isOpen(g.key)
const groupLabel = (g: OutlineGroup) => g.own ?? t(`world.kinds.${g.kind}`)
const groupIcon = (g: OutlineGroup) =>
  g.custom ? customKindIcon(g.custom) : g.own ? Folder : KIND_ICONS[g.kind]

// ---------------------------------------------------------------- places

const lensName = computed(() => notebookName.value)
/** A folder's name as the outline shows it: the root's, a kind's (translated), or its own. */
function dirLabel(dir: string): string {
  if (!dir) return lensName.value
  if (!dir.includes('/')) {
    const g = w.outline.value.find((x) => x.folder === dir)
    return g ? groupLabel(g) : dir
  }
  return dir.slice(dir.lastIndexOf('/') + 1)
}
const parentOf = (dir: string) => (dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '')
const baseOf = (dir: string) => dir.slice(dir.lastIndexOf('/') + 1)
const entryDir = (id: string) => {
  const e = w.world.value?.get(id)
  return e ? [e.folder, e.shelf].filter(Boolean).join('/') : ''
}
/** The key a folder folds under: its group's key, then the path inside it. */
function foldKey(dir: string): string {
  const [top, ...rest] = dir.split('/')
  const g = w.outline.value.find((x) => x.folder === top)
  const key = g?.key ?? `own:${top}`
  return rest.length ? `${key}/${rest.join('/')}` : key
}
function setFolded(keys: string[], fold: boolean) {
  const next = new Set(folded.value)
  for (const k of keys) {
    if (fold) next.add(k)
    else next.delete(k)
  }
  save(next)
}

// ---------------------------------------------------------------- the note at the foot

/** What just happened, at the foot of the outline for a few seconds, with Open and Undo (1A). */
interface Note {
  text: string
  open?: () => void
  undo?: () => Promise<unknown>
}
const note = ref<Note | null>(null)
let noteTimer: ReturnType<typeof setTimeout> | undefined
function tell(n: Note) {
  note.value = n
  said.value = n.text
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => {
    note.value = null
    said.value = ''
  }, 5000)
}
async function undoNote() {
  const n = note.value
  note.value = null
  said.value = ''
  await n?.undo?.()
}
function openNote() {
  const n = note.value
  note.value = null
  said.value = ''
  n?.open?.()
}
onBeforeUnmount(() => clearTimeout(noteTimer))

// ---------------------------------------------------------------- dragging and dropping

const over = ref<{ uid: string; where: DropWhere } | null>(null)
const dragging = ref<DragRow | null>(null)
const said = ref('')
let opening: { uid: string; timer: ReturnType<typeof setTimeout> } | null = null
const hasFiles = (e: DragEvent) => (e.dataTransfer?.types ?? []).includes('Files')

function dragStart(e: DragEvent, row: DragRow, name: string) {
  dragging.value = row
  if (row.kind === 'entry') e.dataTransfer?.setData(ENTRY_DRAG, row.id)
  else e.dataTransfer?.setData(FOLDER_DRAG, row.dir)
  e.dataTransfer?.setData('text/plain', name)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function dragEnd() {
  dragging.value = null
  over.value = null
  rootOver.value = false
}
/**
 * Where a scene, chapter or passage dragged out of Write lands on a row: in a folder, beside a row,
 * or on an entry (a scene links to it, a passage is quoted there; a chapter only goes beside it).
 */
function itemWhere(e: DragEvent, row: DropRow, item: DragItem): DropWhere {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const y = (e.clientY - r.top) / Math.max(1, r.height)
  if (row.folder) return y < 0.25 ? 'before' : y > 0.75 && !row.open ? 'after' : 'into'
  if (row.entry && item.kind !== 'chapter') return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'into'
  return y < 0.5 ? 'before' : 'after'
}
/** What letting the item go here would do, said under the pointer. */
function itemHint(item: DragItem, row: DropRow | null, where: DropWhere | null): string {
  const entry = row?.entry && where === 'into' ? w.world.value?.get(row.entry) : undefined
  if (entry)
    return item.kind === 'scene'
      ? t(
          `drag.hint.link.${entry.kind === 'character' ? 'cast' : entry.kind === 'place' ? 'location' : 'mentioned'}`,
          {
            name: entry.name,
          },
        )
      : t(itemDrag.copy ? 'drag.hint.quoteCopy' : 'drag.hint.quote', { name: entry.name })
  const dir = !row ? '' : where === 'into' ? row.folder! : row.dir
  return t(itemDrag.copy ? 'drag.hint.copyTo' : 'drag.hint.moveTo', { where: dirLabel(dir) })
}
/** Where a drag over a row lands, or null where it cannot. */
function whereOn(e: DragEvent, row: DropRow): DropWhere | null {
  // An Inbox item joins the entry it is let go on (inbox pick 5B): its words to the notes, its
  // files to the pictures.
  if (captureOf(e)) return row.entry ? 'into' : null
  const item = dragging.value ? null : itemOf(e)
  if (item) return itemWhere(e, row, item)
  if (hasFiles(e) && !dragging.value) return row.entry || row.folder ? 'into' : null
  const d = dragging.value
  if (!d) return null
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const y = (e.clientY - r.top) / Math.max(1, r.height)
  if (d.kind === 'entry' && row.entry === d.id) return null
  if (d.kind === 'folder') {
    // Not onto itself, nor anywhere inside it.
    const inside = (p?: string) => !!p && (p === d.dir || p.startsWith(`${d.dir}/`))
    if (inside(row.folder) || inside(row.dir)) return null
    // A kind's folder stays at the root: it only takes a place among the top rows.
    if (w.world.value?.isKindFolder(d.dir)) {
      if (row.dir !== '') return null
      return y < 0.5 ? 'before' : 'after'
    }
  }
  if (row.folder) return y < 0.25 ? 'before' : y > 0.75 && !row.open ? 'after' : 'into'
  return y < 0.5 ? 'before' : 'after'
}
function dragOver(e: DragEvent, row: DropRow) {
  const where = whereOn(e, row)
  if (!where) return
  e.preventDefault()
  e.stopPropagation()
  const item = dragging.value ? null : itemOf(e)
  if (e.dataTransfer)
    e.dataTransfer.dropEffect = item
      ? row.entry && where === 'into' && item.kind === 'scene'
        ? 'link'
        : itemDrag.copy
          ? 'copy'
          : 'move'
      : dragging.value
        ? 'move'
        : 'copy'
  if (item) itemDrag.hint = itemHint(item, row, where)
  over.value = { uid: row.uid, where }
  rootOver.value = false
  // Held a moment over a folded folder, it opens.
  if (where === 'into' && row.folder && !row.open) {
    if (opening?.uid !== row.uid) {
      if (opening) clearTimeout(opening.timer)
      const key = foldKey(row.folder)
      opening = {
        uid: row.uid,
        timer: setTimeout(() => !isOpen(key) && toggle(key), 700),
      }
    }
  } else if (opening) {
    clearTimeout(opening.timer)
    opening = null
  }
}
function dragLeave(uid: string) {
  if (over.value?.uid === uid) over.value = null
  if (itemDrag.item) itemDrag.hint = ''
}
async function drop(e: DragEvent, row: DropRow) {
  const where = whereOn(e, row)
  if (!where) return
  e.preventDefault()
  e.stopPropagation()
  over.value = null
  if (opening) clearTimeout(opening.timer)
  opening = null
  const d = dragging.value
  dragging.value = null
  const capture = captureOf(e)
  if (capture && row.entry) return dropCapture(capture, row.entry)
  const item = d ? null : itemOf(e)
  if (item) return dropItem(item, row, where)
  if (!d) {
    if (row.entry) return dropOnEntry(e, row.entry)
    if (row.folder) return dropFilesIn(e, row.folder)
    return
  }
  const dest = where === 'into' ? row.folder! : row.dir
  await moveRow(d, dest, where === 'into' ? null : row.key, where === 'into' ? 'after' : where)
}

/** The empty space under the outline takes drops for the root (pick 2A). */
const rootOver = ref(false)
function rootDragOver(e: DragEvent) {
  const d = dragging.value
  const item = d ? null : itemOf(e)
  if (!d && !item && !hasFiles(e)) return
  if (d?.kind === 'folder' && w.world.value?.isKindFolder(d.dir)) return
  e.preventDefault()
  if (e.dataTransfer)
    e.dataTransfer.dropEffect = item ? (itemDrag.copy ? 'copy' : 'move') : d ? 'move' : 'copy'
  if (item) itemDrag.hint = itemHint(item, null, null)
  over.value = null
  rootOver.value = true
}
async function rootDrop(e: DragEvent) {
  if (!rootOver.value) return
  e.preventDefault()
  rootOver.value = false
  const d = dragging.value
  dragging.value = null
  const item = d ? null : itemOf(e)
  if (item) await dropItem(item, null, null)
  else if (d) await moveRow(d, '', null, 'after')
  else await dropFilesIn(e, '')
}

/**
 * A scene, chapter or passage let go in the outline (docs/design, "Dragging into the Notebook"):
 * an entry where it was let go, moved out of the book unless Alt was held, or on an entry a link
 * (a scene) or a quote (a passage). The note at the foot says so, with Open and Undo (7A).
 */
async function dropItem(item: DragItem, row: DropRow | null, where: DropWhere | null) {
  const copy = itemDrag.copy
  itemDrag.hint = ''
  let done: ItemDropped | null
  if (row?.entry && where === 'into') {
    const entry = w.world.value?.get(row.entry)
    if (!entry) return
    done =
      item.kind === 'scene'
        ? await itemDrops.linkScene(item.id, entry)
        : item.kind === 'passage'
          ? await itemDrops.quoteOnEntry(item, entry, copy)
          : null
  } else {
    const dir = !row ? '' : where === 'into' ? row.folder! : row.dir
    if (dir && isFolded(dir)) setFolded([foldKey(dir)], false)
    done = await itemDrops.entryFromItem(
      item,
      dir,
      copy,
      row && where !== 'into' ? { anchor: row.key, where: where as 'before' | 'after' } : undefined,
    )
  }
  if (!done) return
  const id = done.entry.id
  flash(id)
  tell({ text: done.text, open: () => w.openEntry(id), undo: done.undo })
}

const inbox = useInboxStore()
async function dropCapture(item: InboxItem, entry: string) {
  try {
    const done = await inbox.file(item, { to: 'onto-entry', entry })
    if (!done) return
    flash(entry)
    tell({ text: t('inbox.filed.entry', { title: done.title }), open: () => w.openEntry(entry) })
  } catch (e) {
    tell({ text: (e as Error).message })
  }
}

async function dropOnEntry(e: DragEvent, id: string) {
  // Read now, in the drop itself: the browser forgets the files once the event is over.
  const scanning = scanDrop(e.dataTransfer)
  const name = w.world.value?.get(id)?.name ?? ''
  const scan = await scanning
  const ok = await drops.admit(scan, name)
  if (!ok) return
  const r = await drops.progress(name, ok.take.length, (step, signal) =>
    w.dropOnEntry(id, ok.take, { step, signal }),
  )
  tell({
    text: [
      r.taken ? t('world.drop.added', { n: r.taken, name }, r.taken) : t('world.drop.nothing'),
      r.cancelled ? t('world.drop.stopped', { n: r.taken, total: ok.take.length }) : '',
      drops.leftOut({
        scan,
        tooLarge: ok.tooLarge,
        unreadable: r.unreadable,
        longText: r.longText,
      }),
    ]
      .filter(Boolean)
      .join(' '),
  })
}
/**
 * Files and folders dropped in a folder ('' for the root) become entries there, at the end of its
 * rows; a dropped folder comes in whole, as a folder of it.
 */
function dropFilesIn(e: DragEvent, dir: string) {
  // Read now, in the drop itself: the browser forgets the files once the event is over.
  return takeIn(scanDrop(e.dataTransfer), dir)
}
/** Files and folders, dropped or picked with New › Upload, coming into a folder ('' the root). */
async function takeIn(scanning: DropScan | Promise<DropScan>, dir: string) {
  const label = dirLabel(dir)
  const scan = await scanning
  const ok = await drops.admit(scan, label)
  if (!ok) return
  const files = ok.take
  const folders = scan.folders.filter((f) => files.some((x) => x.path.startsWith(`${f}/`)))
  const [top = '', ...rest] = dir.split('/')
  const r = await drops.progress(label, files.length, (step, signal) =>
    w.dropTree(
      files,
      folders,
      { kind: w.kindAt(dir), folder: top, shelf: rest.join('/') },
      { step, signal },
    ),
  )
  const more = drops.leftOut({
    scan,
    tooLarge: ok.tooLarge,
    unreadable: r.unreadable,
    longText: r.longText,
  })
  if (!r.made && !r.folders.length)
    return tell({ text: [t('world.drop.nothing'), more].filter(Boolean).join(' ') })
  if (dir && isFolded(dir)) setFolded([foldKey(dir)], false)
  // Images on their own become pictures, kept in Pictures whatever folder they were dropped on.
  const where = r.pictures === r.made && !r.tops.length ? t('world.kinds.picture') : label
  const last = r.last
  const text =
    r.tops.length === 1
      ? t('world.drop.folder', { name: baseOf(r.tops[0]!), where, n: r.made }, r.made)
      : r.made === 1 && last
        ? t('world.drop.one', { name: last.name, where })
        : t('world.drop.many', { n: r.made, where }, r.made)
  tell({
    text: [
      text,
      r.cancelled ? t('world.drop.stopped', { n: r.made, total: files.length }) : '',
      more,
    ]
      .filter(Boolean)
      .join(' '),
    open: last ? () => w.openEntry(last.id) : undefined,
    undo: () => w.undoDrop(r),
  })
  if (last) flash(last.id)
}
const isFolded = (dir: string) => !isOpen(foldKey(dir))
/** The row of a new or moved entry lights for a moment, scrolled into view. */
const fresh = ref<string | null>(null)
function flash(id: string) {
  fresh.value = id
  void nextTick(() =>
    list.value?.querySelector(`[data-entry="${id}"]`)?.scrollIntoView({ block: 'nearest' }),
  )
  setTimeout(() => fresh.value === id && (fresh.value = null), 1600)
}

/**
 * Moves a row to a folder ('' for the root), before or after `anchor` there (null: at the end).
 * A folder sorted another way takes the writer's own order, and the note offers Undo (8A).
 */
async function moveRow(d: DragRow, dest: string, anchor: string | null, where: 'before' | 'after') {
  const ww = w.world.value
  if (!ww) return
  let key: string
  let name: string
  let moved = false
  if (d.kind === 'entry') {
    const e = ww.get(d.id)
    if (!e) return
    name = e.name
    if (entryDir(d.id) !== dest) {
      if (!(await w.moveEntryTo(d.id, dest))) return
      moved = true
    }
    key = `e:${d.id}`
  } else {
    name = dirLabel(d.dir)
    if (ww.isKindFolder(d.dir)) {
      if (dest !== '') return
      key = `f:${d.dir}`
    } else {
      let dir = d.dir
      if (parentOf(d.dir) !== dest) {
        const n = w.entriesUnder(d.dir)
        const kind = w.kindAt(dest)
        if (n && kind !== w.kindAt(d.dir) && !(await askKind(n, kind))) return
        const next = await w.moveFolderTo(d.dir, dest)
        if (!next) return
        dir = next
        moved = true
      }
      key = `f:${baseOf(dir)}`
    }
  }
  const own = (ww.orderOf(dest).sort ?? (dest ? 'name' : 'own')) === 'own'
  const was = anchor || own ? await w.placeRow(dest, key, anchor, where) : null
  const text = moved
    ? t('world.outline.movedTo', { name, where: dirLabel(dest) })
    : t('world.outline.moved', { name })
  tell(
    was
      ? {
          text: `${text} ${t('world.sort.nowOwn', { name: dirLabel(dest) })}`,
          undo: () => w.restoreOrder(dest, was),
        }
      : { text },
  )
  if (d.kind === 'entry') flash(d.id)
}

/** Entries that change kind with their folder: asked first (5A). */
const kindAsk = ref<{ n: number; kind: EntryKind; resolve: (ok: boolean) => void } | null>(null)
const kindAskOpen = computed({
  get: () => !!kindAsk.value,
  set: (v) => {
    if (!v) {
      kindAsk.value?.resolve(false)
      kindAsk.value = null
    }
  },
})
function askKind(n: number, kind: EntryKind) {
  return new Promise<boolean>((resolve) => (kindAsk.value = { n, kind, resolve }))
}
function kindAskYes() {
  kindAsk.value?.resolve(true)
  kindAsk.value = null
}

/** Alt+Up and Alt+Down move a row a step in its folder; the row's shortcuts act on it. */
async function step(e: KeyboardEvent, dir: string, key: string) {
  const mod = platform.mac ? e.metaKey : e.ctrlKey
  const id = key.startsWith('e:') ? key.slice(2) : null
  const folder = key.startsWith('f:') ? [dir, key.slice(2)].filter(Boolean).join('/') : null
  const k = e.key.toLowerCase()
  if (mod && !e.altKey) {
    if (id && !e.shiftKey && k === 'd') {
      e.preventDefault()
      return void w.duplicate(id)
    }
    if (id && !e.shiftKey && k === 'l') {
      e.preventDefault()
      const name = w.world.value?.get(id)?.name
      if (name) await navigator.clipboard?.writeText(`[[${name}]]`).catch(() => {})
      return
    }
    if (e.shiftKey && k === 'r') {
      e.preventDefault()
      if (id) renameEntry(id)
      else if (folder && !w.world.value?.isKindFolder(folder)) renameFolder(folder)
      return
    }
    if (e.shiftKey && k === 'p') {
      e.preventDefault()
      if (id) moveEntry(id)
      else if (folder && !w.world.value?.isKindFolder(folder)) moveFolder(folder)
      return
    }
  }
  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  e.preventDefault()
  const keys = w.keysIn(dir)
  const i = keys.indexOf(key)
  const j = e.key === 'ArrowUp' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= keys.length) return
  const was = await w.placeRow(dir, key, keys[j]!, e.key === 'ArrowUp' ? 'before' : 'after')
  const name = id ? (w.world.value?.get(id)?.name ?? '') : dirLabel(folder ?? '')
  const text = t('world.outline.stepped', { name, n: j + 1, total: keys.length })
  tell(
    was
      ? {
          text: `${text} ${t('world.sort.nowOwn', { name: dirLabel(dir) })}`,
          undo: () => w.restoreOrder(dir, was),
        }
      : { text },
  )
  await nextTick()
  const sel = id ? `[data-entry="${id}"]` : `[data-dir="${folder}"] a`
  list.value?.querySelector<HTMLElement>(sel)?.focus()
}

// ---------------------------------------------------------------- menus

type Naming =
  | { what: 'folder'; parent: string }
  | { what: 'renameFolder'; dir: string }
  | { what: 'renameEntry'; id: string }
const naming = ref<Naming | null>(null)
/** What the dialog was opened for: it closes before it hands back the name. */
let asked: Naming | null = null
watch(naming, (n) => {
  if (n) asked = n
})
const namingOpen = computed({
  get: () => !!naming.value,
  set: (v) => {
    if (!v) naming.value = null
  },
})
const namingTitle = computed(() =>
  naming.value?.what === 'folder' ? t('world.folder.new') : t('itemMenu.rename'),
)
const namingInitial = computed(() => {
  const n = naming.value
  if (n?.what === 'renameFolder') return baseOf(n.dir)
  if (n?.what === 'renameEntry') return w.world.value?.get(n.id)?.name ?? ''
  return ''
})
async function named(name: string) {
  const n = asked
  asked = null
  naming.value = null
  if (!n) return
  if (n.what === 'renameEntry') return w.rename(n.id, name)
  if (n.what === 'renameFolder') {
    const next = await w.renameFolder(n.dir, name)
    if (next) tell({ text: t('world.folder.renamed', { name: baseOf(next) }) })
    return
  }
  const dir = await w.createFolderIn(n.parent, name)
  if (!dir) return
  if (n.parent && isFolded(n.parent)) setFolded([foldKey(n.parent)], false)
  tell({ text: t('world.shelf.made', { name: baseOf(dir) }) })
}
const newEntryIn = (dir: string) => {
  if (!dir) return void w.create('custom', { root: true })
  const [top = '', ...rest] = dir.split('/')
  const kind = w.kindAt(dir)
  void w.create(kind, { folder: kind === 'custom' ? top : undefined, shelf: rest.join('/') })
  if (isFolded(dir)) setFolded([foldKey(dir)], false)
}
const newFolderIn = (parent: string) => (naming.value = { what: 'folder', parent })
const renameFolder = (dir: string) => (naming.value = { what: 'renameFolder', dir })
const renameEntry = (id: string) => (naming.value = { what: 'renameEntry', id })

/** Move to… for an entry or a folder. */
const moving = ref<{ name: string; from: string; folder?: string; id?: string } | null>(null)
const movingOpen = computed({
  get: () => !!moving.value,
  set: (v) => {
    if (!v) moving.value = null
  },
})
function moveEntry(id: string) {
  const e = w.world.value?.get(id)
  if (e) moving.value = { name: e.name, from: entryDir(id), id }
}
function moveFolder(dir: string) {
  moving.value = { name: dirLabel(dir), from: parentOf(dir), folder: dir }
}
async function movedTo(dest: string) {
  const m = moving.value
  moving.value = null
  if (!m) return
  if (m.id) await moveRow({ kind: 'entry', id: m.id }, dest, null, 'after')
  else if (m.folder) await moveRow({ kind: 'folder', dir: m.folder }, dest, null, 'after')
}

/** Delete folder: an empty one goes at once, with Undo; a full one asks (4A). */
const deleting = ref<{ dir: string; entries: number; folders: number } | null>(null)
const deletingOpen = computed({
  get: () => !!deleting.value,
  set: (v) => {
    if (!v) deleting.value = null
  },
})
async function deleteFolder(dir: string) {
  const entries = w.entriesUnder(dir)
  const folders = (w.world.value?.allFolders() ?? []).filter((f) => f.startsWith(`${dir}/`)).length
  if (entries) return void (deleting.value = { dir, entries, folders })
  const parent = parentOf(dir)
  await w.removeFolder(dir, 'up')
  tell({
    text: t('world.deleteFolder.gone', { name: baseOf(dir) }),
    undo: () => w.createFolderIn(parent, baseOf(dir)),
  })
}
async function deleteChosen(mode: 'up' | 'trash') {
  const d = deleting.value
  deleting.value = null
  if (!d) return
  const sel = w.selection.value
  await w.removeFolder(d.dir, mode)
  if (mode === 'trash' && sel.type === 'entry' && !w.world.value?.get(sel.id)) w.openHome()
  tell({
    text:
      mode === 'trash'
        ? t('world.deleteFolder.trashed', { name: baseOf(d.dir), n: d.entries }, d.entries)
        : t(
            'world.deleteFolder.movedUp',
            { name: baseOf(d.dir), n: d.entries, where: dirLabel(parentOf(d.dir)) },
            d.entries,
          ),
  })
}

/** Show in Finder: the backend opens the file manager on the file or folder (desktop). */
const backend = useBackend()
const canReveal = !!backend.reveal && !!backend.location?.(workspace.currentId ?? '')
function reveal(path: string) {
  const root = w.world.value?.root
  const id = workspace.currentId
  // A Carnet's root is the project's own folder (''): the path is already the project's.
  if (root !== undefined && id) void backend.reveal?.(id, root ? `${root}/${path}` : path)
}
/** A kind's folder shows in the outline before anything is filed in it, so it may not exist yet. */
async function revealFolder(dir: string) {
  const world = w.world.value
  const id = workspace.currentId
  if (!world || !id) return
  const path = world.root ? `${world.root}/${dir}` : dir
  await world.fs.mkdir(path)
  await backend.reveal?.(id, path)
}
const keyHint = (keys: string) =>
  platform.mac ? `⌘${keys}` : `Ctrl+${keys.replace('⇧', 'Shift+')}`

provide(OUTLINE, {
  current,
  isOpen,
  toggle,
  pick,
  middle,
  openEntry: (id) => w.openEntry(id),
  over,
  dragging,
  dragStart,
  dragOver,
  dragLeave,
  drop,
  dragEnd,
  fresh,
  step: (e, dir, key) => void step(e, dir, key),
  newEntryIn,
  newFolderIn,
  renameFolder,
  moveFolder,
  deleteFolder: (dir) => void deleteFolder(dir),
  renameEntry,
  moveEntry,
  canReveal,
  reveal,
  revealFolder: (dir) => void revealFolder(dir),
  keyHint,
})

/** A row at the root: a top folder, or a page with no kind. */
const rootRows = computed(() => w.rootRows.value)
const groupSpot = (g: OutlineGroup): DropRow => ({
  uid: `top:${g.folder}`,
  dir: '',
  key: `f:${g.folder}`,
  folder: g.folder,
  open: groupOpen(g),
})
const pageSpot = (e: Entry): DropRow => ({
  uid: `e:${e.id}`,
  dir: '',
  key: `e:${e.id}`,
  entry: e.id,
})
const whereOver = (uid: string) => (over.value?.uid === uid ? over.value.where : null)
const pageIcon = (e: Entry) => (mainImage(e) ? ImageIcon : FileText)

const SORTS: WorldSort[] = ['own', 'name', 'edited', 'made', 'story', 'named']
</script>

<template>
  <ItemMenu testid="world-space-menu" @open="spaceMenuOpen">
    <nav
      ref="list"
      v-bind="$attrs"
      class="world-outline nav-dense"
      :aria-label="t('world.index')"
      data-testid="world-outline"
      @contextmenu="spaceMenuAt"
    >
      <WorldNew class="new" @upload="(scan) => takeIn(scan, '')" />
      <BookmarkList
        :current="sel.type === 'entry' || sel.type === 'board' ? sel.id : null"
        @open="openStarred"
      />
      <section
        v-if="drafts.length"
        class="views drafts"
        :aria-label="t('create.menu')"
        data-testid="world-drafts"
      >
        <a
          v-for="d in drafts"
          :key="d.id"
          href="#"
          class="nav-row"
          :class="{ on: on('create', d.id) }"
          :aria-current="on('create', d.id) ? 'page' : undefined"
          data-testid="world-draft-row"
          @click.prevent="w.openDraft(d.id)"
        >
          <Clapperboard
            v-if="d.kind === 'video'"
            class="icon"
            :size="16"
            :stroke-width="1.8"
            aria-hidden="true"
          />
          <ImagePlus v-else class="icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
          <span class="draft-name">{{
            d.kind === 'video' ? t('create.untitledShort') : t('create.untitledImage')
          }}</span>
          <span
            v-if="d.state === 'busy'"
            class="draft-dot"
            role="img"
            :aria-label="t('create.making')"
          />
        </a>
      </section>
      <section class="views home-row">
        <ItemMenu testid="world-page-menu">
          <a
            href="#"
            class="nav-row"
            :class="{ on: on('home') }"
            :aria-current="on('home') ? 'page' : undefined"
            data-testid="world-home-row"
            @click.prevent="pick($event, { kind: 'view', view: 'home' }, w.openHome)"
            @auxclick.prevent="middle($event, { kind: 'view', view: 'home' })"
            ><House class="icon" :size="16" :stroke-width="1.8" aria-hidden="true" />{{
              notebookName
            }}</a
          >
          <template #items>
            <OpenItems :target="{ kind: 'view', view: 'home' }" :open="w.openHome" />
          </template>
        </ItemMenu>
      </section>
      <div class="divider" role="separator"></div>
      <section class="views">
        <ItemMenu v-for="p in pages" :key="p.view" testid="world-page-menu">
          <div v-if="p.view === 'queue' && canScan" class="tool-row">
            <a
              href="#"
              class="nav-row"
              :class="{ on: on(p.view) }"
              :aria-current="on(p.view) ? 'page' : undefined"
              @click.prevent="pick($event, { kind: 'view', view: p.view }, p.open)"
              @auxclick.prevent="middle($event, { kind: 'view', view: p.view })"
              ><component
                :is="p.icon"
                class="icon"
                :size="16"
                :stroke-width="1.8"
                aria-hidden="true"
              />{{ p.label
              }}<span v-if="p.count" class="count pill" data-testid="world-queue-count">{{
                p.count
              }}</span></a
            >
            <IconButton
              class="row-tool"
              :class="{ busy: scan.state === 'busy' }"
              :label="scan.state === 'busy' ? t('world.scan.scanning') : t('world.scan.scan')"
              :size="28"
              :disabled="scan.state === 'busy'"
              data-testid="world-scan"
              @click="scanWorld"
            >
              <AiMark :size="16" :busy="scan.state === 'busy'" aria-hidden="true" />
            </IconButton>
          </div>
          <a
            v-else
            href="#"
            class="nav-row"
            :class="{ on: on(p.view) }"
            :aria-current="on(p.view) ? 'page' : undefined"
            @click.prevent="pick($event, { kind: 'view', view: p.view }, p.open)"
            @auxclick.prevent="middle($event, { kind: 'view', view: p.view })"
            ><component
              :is="p.icon"
              class="icon"
              :size="16"
              :stroke-width="1.8"
              aria-hidden="true"
            />{{ p.label }}<span v-if="p.count" class="count">{{ p.count }}</span></a
          >
          <template #items>
            <OpenItems :target="{ kind: 'view', view: p.view }" :open="p.open" />
          </template>
        </ItemMenu>
      </section>

      <div class="divider" role="separator"></div>
      <template v-for="r in rootRows" :key="r.type === 'group' ? r.group.key : r.entry.id">
        <section
          v-if="r.type === 'group'"
          class="group"
          :data-folder="r.group.folder"
          :aria-label="groupLabel(r.group)"
        >
          <ItemMenu testid="folder-menu">
            <div
              class="head"
              :class="[
                whereOver(groupSpot(r.group).uid)
                  ? `drop-${whereOver(groupSpot(r.group).uid)}`
                  : '',
                { faded: dragging?.kind === 'folder' && dragging.dir === r.group.folder },
              ]"
              :data-dir="r.group.folder"
              @dragover="dragOver($event, groupSpot(r.group))"
              @dragleave="dragLeave(groupSpot(r.group).uid)"
              @drop="drop($event, groupSpot(r.group))"
            >
              <button
                type="button"
                class="lead twist"
                :aria-expanded="groupOpen(r.group)"
                :aria-label="t('world.folder.fold', { name: groupLabel(r.group) })"
                data-testid="outline-fold"
                @click="toggle(r.group.key)"
              >
                <component
                  :is="groupIcon(r.group)"
                  :size="16"
                  :stroke-width="1.8"
                  class="kind-icon"
                />
                <ChevronRight
                  :size="14"
                  :stroke-width="1.8"
                  class="chev"
                  :class="{ down: groupOpen(r.group) }"
                />
              </button>
              <a
                href="#"
                class="fold"
                :class="{ on: on('folder', r.group.key) }"
                :aria-current="on('folder', r.group.key) ? 'page' : undefined"
                draggable="true"
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                data-testid="outline-folder"
                @click.prevent="
                  pick($event, { kind: 'folder', id: r.group.key }, () => w.openFolder(r.group.key))
                "
                @auxclick.prevent="middle($event, { kind: 'folder', id: r.group.key })"
                @keydown="step($event, '', `f:${r.group.folder}`)"
                @dragstart="
                  dragStart($event, { kind: 'folder', dir: r.group.folder }, groupLabel(r.group))
                "
                @dragend="dragEnd"
              >
                <span class="label">{{ groupLabel(r.group) }}</span>
              </a>
              <DropdownMenuRoot>
                <DropdownMenuTrigger
                  class="more"
                  :aria-label="t('world.folder.menu', { name: groupLabel(r.group) })"
                >
                  <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
                    <FolderMenuItems
                      :dir="r.group.folder"
                      :name="groupLabel(r.group)"
                      :page="r.group.key"
                    />
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
            </div>
            <template #items>
              <FolderMenuItems
                :dir="r.group.folder"
                :name="groupLabel(r.group)"
                :page="r.group.key"
              />
            </template>
          </ItemMenu>
          <WorldOutlineRows
            v-if="groupOpen(r.group)"
            :group="r.group"
            :nodes="r.group.nodes"
            :depth="1"
            :dir="r.group.folder"
          />
        </section>
        <ItemMenu v-else testid="entry-menu">
          <div
            class="head page"
            :class="[
              whereOver(pageSpot(r.entry).uid) ? `drop-${whereOver(pageSpot(r.entry).uid)}` : '',
              {
                faded: dragging?.kind === 'entry' && dragging.id === r.entry.id,
                fresh: fresh === r.entry.id,
              },
            ]"
            data-testid="outline-page"
            @dragover="dragOver($event, pageSpot(r.entry))"
            @dragleave="dragLeave(pageSpot(r.entry).uid)"
            @drop="drop($event, pageSpot(r.entry))"
          >
            <span class="lead" aria-hidden="true">
              <component :is="pageIcon(r.entry)" :size="16" :stroke-width="1.8" class="kind-icon" />
            </span>
            <a
              href="#"
              class="fold"
              :class="{ on: current === r.entry.id }"
              :aria-current="current === r.entry.id ? 'page' : undefined"
              draggable="true"
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
              :data-entry="r.entry.id"
              @click.prevent="
                pick($event, { kind: 'entry', id: r.entry.id }, () => w.openEntry(r.entry.id))
              "
              @auxclick.prevent="middle($event, { kind: 'entry', id: r.entry.id })"
              @keydown="step($event, '', `e:${r.entry.id}`)"
              @dragstart="dragStart($event, { kind: 'entry', id: r.entry.id }, r.entry.name)"
              @dragend="dragEnd"
            >
              <span class="label">{{ r.entry.name }}</span>
            </a>
            <DropdownMenuRoot>
              <DropdownMenuTrigger
                class="more"
                :aria-label="t('world.menu', { name: r.entry.name })"
                data-testid="entry-more"
              >
                <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
                  <EntryMenuItems :id="r.entry.id" :open="() => w.openEntry(r.entry.id)" />
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </div>
          <template #items>
            <EntryMenuItems :id="r.entry.id" :open="() => w.openEntry(r.entry.id)" />
          </template>
        </ItemMenu>
      </template>

      <section class="group" :aria-label="t('world.kinds.media')">
        <div class="head">
          <button
            type="button"
            class="fold"
            :aria-expanded="isOpen('media')"
            @click="toggle('media')"
          >
            <span class="lead" aria-hidden="true">
              <Images :size="16" :stroke-width="1.8" class="kind-icon" />
              <ChevronRight
                :size="14"
                :stroke-width="1.8"
                class="chev"
                :class="{ down: isOpen('media') }"
              />
            </span>
            <span class="label">{{ t('world.kinds.media') }}</span>
          </button>
        </div>
        <template v-if="isOpen('media')">
          <ItemMenu v-for="b in w.boards.value" :key="b.id" testid="world-board-menu">
            <a
              href="#"
              class="nav-row item"
              :class="{ on: on('board', b.id) }"
              :aria-current="on('board', b.id) ? 'page' : undefined"
              @click.prevent="pick($event, { kind: 'board', id: b.id }, () => w.openBoard(b.id))"
              @auxclick.prevent="middle($event, { kind: 'board', id: b.id })"
              >{{ b.name }}</a
            >
            <template #items>
              <OpenItems :target="{ kind: 'board', id: b.id }" :open="() => w.openBoard(b.id)" />
            </template>
          </ItemMenu>
        </template>
      </section>
      <section v-if="notes.length" class="group" data-testid="world-notes">
        <div class="head">
          <button
            type="button"
            class="fold"
            :aria-expanded="isOpen('notes')"
            @click="toggle('notes')"
          >
            <span class="lead" aria-hidden="true">
              <NotebookPen :size="16" :stroke-width="1.8" class="kind-icon" />
              <ChevronRight
                :size="14"
                :stroke-width="1.8"
                class="chev"
                :class="{ down: isOpen('notes') }"
              />
            </span>
            <span class="label">{{ t('world.notesGroup') }}</span>
          </button>
        </div>
        <template v-if="isOpen('notes')">
          <a
            v-for="n in notes"
            :key="n.id"
            href="#"
            class="nav-row item"
            :data-note="n.id"
            @click.prevent="open({ kind: 'doc', id: n.id })"
            >{{ n.title }}</a
          >
        </template>
      </section>
      <div
        class="root-drop"
        :class="{ over: rootOver, live: !!dragging || rootOver }"
        data-testid="world-root-drop"
        @dragover="rootDragOver"
        @dragleave="rootOver = false"
        @drop="rootDrop"
      >
        <span v-if="rootOver">{{ t('world.drop.root', { name: lensName }) }}</span>
      </div>
      <p class="said" role="status">{{ said }}</p>
      <div v-if="note" class="note" data-testid="world-note">
        <span class="note-text">{{ note.text }}</span>
        <button v-if="note.open" type="button" class="note-act" @click="openNote">
          {{ t('itemMenu.open') }}
        </button>
        <button
          v-if="note.undo"
          type="button"
          class="note-act"
          data-testid="world-note-undo"
          @click="undoNote"
        >
          {{ t('world.undo') }}
        </button>
      </div>

      <NameDialog
        v-model:open="namingOpen"
        :title="namingTitle"
        :label="t('world.shelf.name')"
        :initial="namingInitial"
        @submit="named"
      />
      <MoveToDialog
        v-model:open="movingOpen"
        :name="moving?.name ?? ''"
        :from="moving?.from ?? ''"
        :folder="moving?.folder"
        @pick="movedTo"
      />
      <DeleteFolderDialog
        v-model:open="deletingOpen"
        :name="deleting ? dirLabel(deleting.dir) : ''"
        :entries="deleting?.entries ?? 0"
        :folders="deleting?.folders ?? 0"
        :up="deleting ? dirLabel(parentOf(deleting.dir)) : ''"
        @choose="deleteChosen"
      />
      <ConfirmDialog
        v-model:open="kindAskOpen"
        :title="t('world.kindChange.title', { n: kindAsk?.n ?? 0 }, kindAsk?.n ?? 0)"
        :message="
          t(
            'world.kindChange.message',
            { n: kindAsk?.n ?? 0, kind: kindAsk ? t(`world.kinds.${kindAsk.kind}`) : '' },
            kindAsk?.n ?? 0,
          )
        "
        :action="t('world.kindChange.move')"
        @confirm="kindAskYes"
      />
    </nav>
    <template #items>
      <MenuSubRow :icon="Plus" :label="t('itemMenu.new')">
        <NewItems :items="newItems" />
      </MenuSubRow>
      <MenuRow :icon="FolderPlus" :label="t('world.folder.new')" @select="newFolderIn('')" />
      <DropdownMenuSeparator class="shiro-menu-sep" />
      <MenuSubRow :icon="ArrowDownUp" :label="t('world.sort.all')" testid="world-sort-all">
        <MenuRow
          v-for="s in SORTS"
          :key="s"
          :icon="s === 'story' || s === 'named' ? Sparkles : ArrowDownUp"
          :label="t(`world.sort.${s}`)"
          :data-testid="`sort-all-${s}`"
          @select="w.sortAll(s)"
        />
      </MenuSubRow>
      <MenuRow :icon="ChevronsDownUp" :label="t('itemMenu.foldAll')" @select="foldAll(true)" />
      <MenuRow :icon="ChevronsUpDown" :label="t('itemMenu.unfoldAll')" @select="foldAll(false)" />
    </template>
  </ItemMenu>
</template>

<style scoped>
.world-outline {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 4px 0 24px;
}
.new {
  position: sticky;
  top: -4px;
  z-index: 1;
  padding-top: 4px;
  background-color: var(--sheet);
}
.views {
  display: flex;
  flex-direction: column;
}
/* Drafts being made with Shiro sit above the home row while they last; a dot while one runs. */
.drafts .draft-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.draft-dot {
  flex: none;
  width: 7px;
  height: 7px;
  margin-right: 4px;
  border-radius: 50%;
  background: var(--ai);
}
/* Hairlines set the home row, the World's pages and the folders apart: the outline's only lines.
   Where the folders stand alone (claims only), the space below the pages is all there is. */
.divider {
  flex: none;
  height: 1px;
  margin: 8px 10px;
  background: var(--line);
}
/* One ink for every row, pages as folders and entries: hover and selection show by their fill. */
.world-outline .nav-row,
.world-outline .nav-row:hover {
  color: var(--ink);
}
.views .nav-row {
  gap: 12px;
}
/* The Review queue's row: what waits on the writer is a pill at rest; pointed at or focused, Scan
   for World takes its place, as a folder's menu button does. It stays while it reads. */
.tool-row {
  position: relative;
}
.tool-row .nav-row {
  white-space: nowrap;
}
.row-tool {
  position: absolute;
  top: 50%;
  right: 4px;
  transform: translateY(-50%);
  opacity: 0;
}
.tool-row:hover .row-tool,
.tool-row:focus-within .row-tool,
.row-tool.busy {
  opacity: 1;
}
.tool-row:hover .count,
.tool-row:focus-within .count,
.tool-row:has(.row-tool.busy) .count {
  /* Out of sight, still in the row's name. */
  opacity: 0;
}
.count.pill {
  min-width: 20px;
  height: 20px;
  margin-left: auto;
  padding: 0 6px;
  border-radius: var(--radius-pill, 999px);
  background: var(--nav-hover);
  color: var(--ink);
  font: var(--type-ui-meta);
  line-height: 20px;
  text-align: center;
}
.nav-row:hover .count.pill,
.nav-row.on .count.pill {
  background: var(--sheet);
}
.nav-row .count.pill {
  padding: 0 6px;
}
.row-tool:disabled {
  cursor: default;
}
.row-tool.busy svg {
  animation: row-tool-turn 1.2s linear infinite;
}
@keyframes row-tool-turn {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .row-tool.busy svg {
    animation: none;
  }
}
.icon,
.kind-icon {
  flex: none;
  color: var(--ink-muted);
}
.nav-row.on .icon,
.head:has(.fold.on) .kind-icon {
  color: var(--ink);
}
.group {
  display: flex;
  flex-direction: column;
}
.head {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: var(--radius-md);
}
.head.over {
  box-shadow: inset 0 0 0 1.5px var(--focus);
  background: var(--nav-hover);
}
.fold {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  /* The fold button sits over the start: the row's own name follows the 16px icon slot. */
  padding: calc((var(--nav-row-dense) - 20px) / 2) 10px calc((var(--nav-row-dense) - 20px) / 2) 38px;
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
  color: var(--ink);
  text-decoration: none;
}
.head:hover .fold,
.head[data-menu-open] .fold {
  background: var(--nav-hover);
}
.fold.on {
  background: var(--nav-selected);
}
.label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.count {
  margin-left: auto;
  font: var(--type-ui-body);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
/* The icon and the arrow share one 16px slot: the icon at rest, the arrow while the folder's row is
   pointed at or focused, so the arrow reads as what the row does. */
/* The folder's icon and its arrow share one slot, a button of its own that folds the folder: the
   icon at rest, the arrow while the row is pointed at or focused. The rest of the row opens it. */
.lead {
  position: absolute;
  z-index: 1;
  left: 4px;
  top: 50%;
  transform: translateY(-50%);
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: transparent;
  display: grid;
  place-items: center;
}
.lead:hover {
  background: var(--sheet);
}
.lead > * {
  grid-area: 1 / 1;
}
.chev {
  flex: none;
  color: var(--ink-muted);
  opacity: 0;
  transition: transform var(--dur-fast) var(--ease);
}
.head:hover .chev,
.head:focus-within .chev,
.head.over .chev {
  opacity: 1;
}
.head:hover .kind-icon,
.head:focus-within .kind-icon,
.head.over .kind-icon {
  opacity: 0;
}
.chev.down {
  transform: rotate(90deg);
}
.more {
  position: absolute;
  right: 2px;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: transparent;
  color: var(--ink-muted);
  display: grid;
  place-items: center;
  opacity: 0;
}
.head:hover .more,
.more:focus-visible,
.more[data-state='open'] {
  opacity: 1;
  background: var(--sheet);
}
/* The button sits at the row's edge, and the outline scrolls, so it clips: the ring is drawn inside. */
.more:focus-visible {
  outline-offset: -2px;
}
.nav-row .count {
  padding-left: 8px;
}
/* Level with the entries of a kind, a little past its name. */
.item {
  display: block;
  padding-left: 38px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.said {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.said:empty {
  display: none;
}
/* A page at the root: its icon stands where a folder's does, and it never folds. */
.head.page .lead {
  pointer-events: none;
}
.head.page:hover .kind-icon,
.head.page:focus-within .kind-icon {
  opacity: 1;
}
.fold.on {
  background: var(--nav-selected);
}
/* Dragging (docs/design, "Reordering by drag and drop"): the row moving fades to half; a line
   from where names start marks a place between rows; a folder taking it inside fills. */
.faded {
  opacity: 0.5;
}
.head.drop-into .fold {
  background: var(--nav-selected);
}
.head.drop-before::before,
.head.drop-after::after {
  content: '';
  position: absolute;
  left: 38px;
  right: 4px;
  height: 2px;
  border-radius: 2px;
  background: var(--focus);
  pointer-events: none;
  z-index: 2;
}
.head.drop-before::before {
  top: -1px;
}
.head.drop-after::after {
  bottom: -1px;
}
/* What was just added lights at once, so the eye finds it, holds, then fades (the class is held
   1600ms, WorldOutline.vue). */
.head.fresh .fold {
  animation: fresh-light 1600ms var(--ease) both;
}
@keyframes fresh-light {
  0%,
  55% {
    background: color-mix(in srgb, var(--focus) 14%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .head.fresh .fold {
    animation: none;
    background: color-mix(in srgb, var(--focus) 14%, transparent);
  }
}
/* The space under the folders: a drop there lands at the root (2A). */
.root-drop {
  flex: 1 0 48px;
  margin: 8px 6px 0;
  border-radius: var(--radius-md);
  display: grid;
  place-items: center;
  font: var(--type-ui-meta);
  color: var(--focus);
}
.root-drop.over {
  min-height: 48px;
  border: 1.5px dashed var(--focus);
  background: color-mix(in srgb, var(--focus) 7%, transparent);
}
/* What just happened, at the foot of the outline for a few seconds, with Open and Undo (1A). */
.note {
  position: sticky;
  bottom: 8px;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 4px 0;
  padding: 8px 8px 8px 12px;
  border-radius: var(--radius-md);
  background: var(--ink);
  color: var(--sheet);
  font: var(--type-ui-meta);
  box-shadow: var(--shadow-pop, 0 8px 22px rgb(0 0 0 / 0.2));
}
.note-text {
  min-width: 0;
  flex: 1;
}
.note-act {
  flex: none;
  padding: 2px 8px;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: color-mix(in srgb, var(--sheet) 16%, transparent);
  color: var(--sheet);
  font: var(--type-ui-meta);
}
.note-act:hover {
  background: color-mix(in srgb, var(--sheet) 26%, transparent);
}
@media (prefers-reduced-motion: reduce) {
  .chev {
    transition: none;
  }
}
</style>
