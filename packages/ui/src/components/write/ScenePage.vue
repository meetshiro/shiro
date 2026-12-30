<script setup lang="ts">
import {
  allNotes,
  AUTHOR_KINDS,
  bookMarkers,
  emptyTally,
  markerTally,
  noteLinks,
  scenesInPass,
  tallyWords,
  type ProseFinding,
  type ProseReport,
} from '@shiro/core'
import { proseSource, readRuns, sceneRange } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import {
  Archive,
  Bookmark,
  BookOpenCheck,
  ChevronDown,
  ChevronRight,
  CornerUpLeft,
  Fingerprint,
  Layers,
  ListChecks,
  BookOpen,
  FolderClosed,
  History,
  Info,
  Lightbulb,
  Library,
  MessageSquare,
  MoreHorizontal,
  NotebookText,
  PenLine,
  Puzzle,
  ScanText,
  ShieldCheck,
  Users,
  SlidersHorizontal,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'reka-ui'
import { useEventListener } from '@vueuse/core'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  provide,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
  type Component,
} from 'vue'
import { useI18n } from 'vue-i18n'
import { percentOf } from '../../authorship'
import { useCommentsStore } from '../../stores/comments'
import { useAgentsStore } from '../../stores/agents'
import { waitingIn } from '../../composables/changeOps'
import { usePassesStore } from '../../stores/passes'
import { usePluginsStore } from '../../stores/plugins'
import { useProseStore } from '../../stores/prose'
import { useStashStore } from '../../stores/stash'
import { useAlternativesStore } from '../../stores/alternatives'
import { useUiStore, type SceneSection } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { useStoryStore } from '../../stores/story'
import IconButton from '../base/IconButton.vue'
import FieldsDialog from '../board/FieldsDialog.vue'
import SceneDetailsPanel from '../board/SceneDetailsPanel.vue'
import { useAgentNewsStore } from '../../stores/agentNews'
import OdometerText from '../base/OdometerText.vue'
import { ODOMETER_DIRECTION } from '../../odometer'
import { stillMotion } from '../../motion'
import {
  ARRIVE_AFTER,
  cascade,
  foldIntoRow,
  freeze,
  greet,
  growFromRow,
  shootRow,
  slideIn,
  type RowShot,
} from './sheetMotion'
import AdaptLink from './AdaptLink.vue'
import type { PageAction } from './pageActions'
import { useBoardRights } from '../../composables/useBoardRights'
import { useTyped } from '../../composables/useTyped'
import PluginPanel from '../plugins/PluginPanel.vue'
import ScopedPasses from '../revise/ScopedPasses.vue'
import CommentsView from '../shell/CommentsView.vue'
import AlternativesPanel from './AlternativesPanel.vue'
import AuthorshipPanel from './AuthorshipPanel.vue'
import MarkersPanel from './MarkersPanel.vue'
import NoteDetails from './NoteDetails.vue'
import NotesPanel from './NotesPanel.vue'
import PartDetails from './PartDetails.vue'
import ProseMenu from './ProseMenu.vue'
import ProsePanel from './ProsePanel.vue'
import StashPanel from './StashPanel.vue'
import FindingsPanel from './FindingsPanel.vue'
import VersionsPanel from './VersionsPanel.vue'
import type { CompareVersion } from './CompareDialog.vue'
import BookCastPanel from './BookCastPanel.vue'
import BookChecksPanel from './BookChecksPanel.vue'
import BookJacket from './BookJacket.vue'
import BookReadersPanel from './BookReadersPanel.vue'
import BookStructurePanel from './BookStructurePanel.vue'
import { useBookFindings } from '../../composables/useBookFindings'
import { useScrollEdges } from '../../composables/useScrollEdges'
import { usePublishStore } from '../../stores/publish'
import { useStructuresStore } from '../../stores/structures'

// The one panel of what the sheet shows, inside the sheet. Its first page is the scene itself (its
// synopsis under its name, then its details) and a list of the panel's parts, every one always in
// the same order, the empty ones faint and last. A part opens in the panel with a back arrow, and its title
// is a menu of the other parts, so going from Notes to Comments is one choice; Alt+Down and Alt+Up
// step through them. Every part follows the scope of the view: one scene shows
// that scene's notes, comments, markers and checklist; a chapter or a collection shows its scenes';
// the whole project shows everything. Its title is the name of what it covers, on the same row as the
// sheet's header. Prose and Authorship read the text itself, and mark it up while they are open.
// The whole book is not a big scene: its page is the book as an object (cover, subtitle, author,
// series, description, words and deadline, typed by you), and its parts are its own: Versions,
// Structure, Checks, Cast & places, Readers, Passes, Notes and Comments.
export type PageLevel = 'scene' | 'note' | 'chapter' | 'collection' | 'project'
const props = defineProps<{
  level: PageLevel
  /** What a chapter or a collection is called. */
  title?: string
  /** The scene the caret is in. */
  scene: string | null
  /** The scenes on the sheet, when it holds several. */
  many: string[] | null
  /** The editor holding the text on the sheet; none outside Write. */
  editor: Editor | null
  canReplay: boolean
  current: string | null
  pinned: string | null
  flush: () => Promise<void>
  canInsert: boolean
  /** Suggest mode: changes go to the owner as proposals. */
  canSuggest?: boolean
  /** Shiro may rewrite the text: the prose report offers Make it easier to read. */
  canRewrite?: boolean
  /** In a view of several scenes (Write's whole book, a chapter, a collection): what the whole view
   *  is. The header is then a path, the view then the caret's scene, and either is one click. */
  view?: Exclude<PageLevel, 'scene' | 'note'> | null
  /** The scene that path offers; none while the book's title page shows. */
  stepScene?: string | null
  /** Write's panel: Versions of the scene, or every change to the book. */
  versions?: boolean
  /** A part's page beside it: the part's details as the panel's card (PartDetails.vue). */
  part?: string | null
  /** The Board's panel: its Versions are the outline's changes only. */
  outline?: boolean
  /** The scene's own actions, from the sheet that holds it (Write: star, versions, trash), in the
   *  header's ⋯ menu with Edit properties. */
  actions?: PageAction[]
  /** The sheet's own menu sits in the header instead (Write in one scene: its ⋯ moves here while the
   *  drawer is open, pick 1B), in the slot this leaves. */
  menuHost?: boolean
}>()
/** The panel's scroll area: what scrolls past the header or the foot fades out instead of being cut on a line. */
const bodyEl = ref<HTMLElement>()
const edges = useScrollEdges(bodyEl)
const emit = defineEmits<{
  /** The slot for the sheet's menu is there (true) or gone (false). */
  menuSlot: [on: boolean]
  open: [id: string]
  note: [id: string, fresh?: boolean]
  /** A note opened in a tab of its own, the scene keeping its tab. */
  tab: [id: string]
  pin: [id: string | null]
  marker: [scene: string, text: string, nth: number]
  insert: [markdown: string]
  cutFromText: []
  say: [text: string]
  replay: []
  close: []
  /** Up to the whole view, or down to the caret's scene. */
  step: [to: 'view' | 'scene']
  restoreVersion: [scene: string, read: () => Promise<string>, label: string]
  compareVersions: [scene: string, versions: CompareVersion[], initial: string]
  /** Make it easier to read, on a hard sentence of the prose report. */
  easier: [finding: ProseFinding]
  /** The Board's Versions: a scene or chapter named there, to bring into sight on the Board. */
  reveal: [id: string]
}>()
const { t, n, locale } = useI18n()
const ui = useUiStore()
const passes = usePassesStore()
const comments = useCommentsStore()
const plugins = usePluginsStore()
const prose = useProseStore()
const stash = useStashStore()
const alternatives = useAlternativesStore()
const workspace = useWorkspaceStore()
const story = useStoryStore()
const pub = usePublishStore()
const structures = useStructuresStore()

/** The scenes it covers; left out for the whole project. */
const ids = computed<string[] | undefined>(() => {
  if (props.level === 'project') return undefined
  if (props.many) return props.many
  return props.scene ? [props.scene] : []
})
const node = computed(() => {
  void workspace.version
  return props.scene ? (workspace.vault?.node(props.scene) ?? null) : null
})
const isNote = computed(() => props.level === 'note')
/** The name of what the panel covers. */
const heading = computed(() => {
  void workspace.version
  if (props.level === 'project') return workspace.vault?.project.title ?? ''
  if (props.level === 'chapter' || props.level === 'collection')
    return props.title || t('write.untitled')
  return node.value?.title || t('write.untitled')
})
const readsText = computed(() => !!props.editor)
/** The name of the whole view, and of the scene the header's path offers. */
const viewName = computed(() => {
  void workspace.version
  if (props.view === 'project') return workspace.vault?.project.title || t('write.untitled')
  return props.title || t('write.untitled')
})
const stepName = computed(() => {
  void workspace.version
  const n = props.stepScene ? workspace.vault?.node(props.stepScene) : null
  return n?.title || t('write.untitled')
})
const onScene = computed(() => props.level === 'scene')
/** The whole book: its own page (cover, description, progress) and its own parts. */
const onBook = computed(() => props.level === 'project')
const viewIcon = computed(() =>
  props.view === 'project' ? BookOpen : props.view === 'chapter' ? FolderClosed : Library,
)

// The panel's values roll to the next scene's when the caret moves to another scene (odometer.ts):
// up going on through the manuscript, down going back.
const direction = ref<1 | -1>(1)
watch(
  () => props.scene,
  (to, from) => {
    const list = workspace.vault?.scenes() ?? []
    const a = list.findIndex((x) => x.id === from)
    const b = list.findIndex((x) => x.id === to)
    direction.value = a >= 0 && b >= 0 && b < a ? -1 : 1
  },
  { flush: 'sync' },
)
provide(ODOMETER_DIRECTION, direction)

// ---------------------------------------------------------------- each section's line

/** The scene itself, on its tab: its details, edited in place. */
const card = computed(() =>
  node.value?.kind === 'scene' && props.level === 'scene' ? node.value.id : null,
)
// Without an editor beside it (on the Board), the scene's title is the panel's heading, renamed
// there; in Write the title above the text does that.
const rights = useBoardRights()
/** The project's fields, edited from the scene's header (docs/fields). */
const editingFields = ref(false)
/** Tells the sheet when the slot for its menu comes and goes, so its menu moves in and back out. */
function menuSlotRef(el: unknown) {
  emit('menuSlot', !!el)
}
const fieldsEditable = computed(() => !!card.value && rights.value.all)
const menuActions = computed(() => (props.actions ?? []).filter((a) => !a.danger))
const dangerActions = computed(() => (props.actions ?? []).filter((a) => a.danger))
const renames = computed(
  () => !!card.value && !props.editor && rights.value.scene(node.value?.path ?? ''),
)
/** The title as typed (useTyped), so a re-render while typing does not put the old one back. */
const typed = useTyped()
watch(card, () => typed.drop())
async function rename(e: Event) {
  const el = e.target as HTMLInputElement
  const title = el.value.trim()
  if (!card.value || !title || title === node.value?.title) {
    typed.drop('title')
    el.value = heading.value
    return
  }
  await workspace.renameDoc(card.value, title)
  workspace.touch()
}
/** Escape puts the title back as it was. */
function cancelRename(e: KeyboardEvent) {
  const el = e.target as HTMLInputElement
  typed.drop('title')
  el.value = heading.value
  el.blur()
}
const agents = useAgentsStore()
/** Open comments, with the changes agents and co-authors propose here (they wait in Comments). */
const openComments = computed(() => {
  const list = ids.value ? ids.value.flatMap((id) => comments.forDoc(id)) : comments.list
  return (
    list.filter((c) => !c.resolved).length +
    agents.proposals.reduce((n, p) => n + (waitingIn(p.change, ids.value) ? 1 : 0), 0)
  )
})
const passLine = computed(() => {
  void workspace.version
  const p = passes.active
  if (!p) return t('scenePage.noPass')
  const v = workspace.vault
  if (!v) return ''
  if (props.level === 'scene' && props.scene) {
    const done = passes
      .stepOf(props.scene, p.id)
      .checks.filter((c) => c < p.checklist.length).length
    return t('scenePage.checks', { done, total: p.checklist.length })
  }
  const inPass = scenesInPass(v, p)
    .map((x) => x.id)
    .filter((id) => !ids.value || ids.value.includes(id))
  const done = inPass.filter((id) => {
    const s = passes.stepOf(id, p.id).step
    return s === 'done' || s === 'skip'
  }).length
  return t('revise.panel.progress', { done, total: inPass.length })
})
/** Notes are about scenes: on a note, or over the whole project, only the whole tree shows. */
const allNotesShown = computed(() => props.level === 'project' || props.level === 'note')
const linkedLabel = computed(() =>
  props.level === 'chapter'
    ? t('notes.linkedChapter')
    : props.level === 'collection'
      ? t('notes.linkedCollection')
      : t('notes.linkedScene'),
)
/**
 * The plan (beats, description, tips) an outside agent changed and the writer has not looked at:
 * said on Notes' row, where the plan is, so the change is found from the drawer's first page.
 */
const agentNews = useAgentNewsStore()
const PLAN_KEYS = new Set(['beats', 'synopsis', 'tips'])
const planNews = computed(() => {
  const i = props.level === 'scene' ? agentNews.of(props.scene) : null
  const names = (i?.details ?? [])
    .filter((k) => PLAN_KEYS.has(k))
    .map((k) => agentNews.fieldName(k) ?? k)
  return names.length ? t('beatsCard.agent.by', { by: i!.by, changes: names.join(', ') }) : ''
})
const noteCount = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return 0
  const all = allNotes(v.notes)
  const list = allNotesShown.value ? undefined : ids.value
  return list ? all.filter((x) => noteLinks(x).some((id) => list.includes(id))).length : all.length
})
const markerCount = computed(() => {
  void workspace.version
  void workspace.textChange
  const v = workspace.vault
  if (!v) return 0
  const list = ids.value
  const all = bookMarkers(v, { kinds: ['tk', 'highlight'] })
  return markerTally(list ? all.filter((s) => list.includes(s.id)) : all).all
})
const stashCount = computed(() => {
  const list = ids.value
  return list
    ? stash.list.filter((x) => !!x.from && list.includes(x.from)).length
    : stash.list.length
})

// What reads the text is measured from the editor, a moment after typing stops.
const tally = shallowRef(emptyTally())
const report = shallowRef<ProseReport | null>(null)
/** Long texts are only counted once their section is open: the worker reads all of it. */
const SUMMARY_WORDS = 30_000
let timer: ReturnType<typeof setTimeout> | undefined
let run = 0
function measure() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    const ed = props.editor
    if (!ed || ed.isDestroyed) return
    // On a scene's page in a view of several, only that scene's section: the editor holds them all.
    const range = props.level === 'scene' && props.scene ? sceneRange(ed.state, props.scene) : null
    const r = readRuns(ed.state, range ?? undefined)
    tally.value = tallyWords(r.text, r.runs, r.events)
    const words = AUTHOR_KINDS.reduce((sum, k) => sum + tally.value[k], 0)
    if (words > SUMMARY_WORDS) {
      report.value = null
      return
    }
    const mine = ++run
    void prose.summarize(proseSource(ed.state.doc, range).text).then(
      (x) => {
        if (mine === run) report.value = x
      },
      () => undefined,
    )
  }, 500)
}
const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }) => {
  if (transaction.docChanged) measure()
}
watch(
  () => props.editor,
  (ed, old) => {
    old?.off('transaction', onTransaction)
    ed?.on('transaction', onTransaction)
    measure()
  },
  { immediate: true },
)
// Stepping between the view and the caret's scene, or the caret moving to another scene.
watch(() => [props.level, props.scene], measure)
// The prose report reads the scene whose page this is, not the whole book around it.
watch(
  () => (props.level === 'scene' ? (props.scene ?? null) : null),
  (id) => (prose.scene = id),
  { immediate: true },
)
onBeforeUnmount(() => {
  if (props.level === 'scene' && prose.scene === props.scene) prose.scene = null
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  props.editor?.off('transaction', onTransaction)
})
const total = computed(() => AUTHOR_KINDS.reduce((sum, k) => sum + tally.value[k], 0))
const authorshipLine = computed(() => {
  if (!total.value) return ''
  if (tally.value.unrecorded === total.value) return t('scenePage.unrecorded')
  return t('scenePage.typed', { n: percentOf(tally.value.typed, total.value) })
})
function schoolYear(grade: number) {
  const g = Math.max(1, Math.round(grade))
  if (g >= 17) return t('prose.school.graduate')
  if (g >= 13) return t('prose.school.college')
  return t(`prose.school.g${g}`)
}
const proseLine = computed(() => {
  const r = report.value
  if (!r?.stats.words) return ''
  const look = r.findings.length
  const grade = schoolYear(r.readability.grade)
  return look ? t('scenePage.gradeLook', { grade, n: n(look) }) : grade
})

/** Here: how many findings are open in the scene. */
const findingsLine = computed(() => {
  const id = props.scene
  if (!id) return ''
  const k = story.findings.filter(
    (f) => !story.isDismissed(f.id) && f.passages.some((p) => p.scene === id),
  ).length
  return k ? t('here.findingCount', { n: n(k) }, k) : ''
})

// ---------------------------------------------------------------- the tabs

/** Plugins' side panels (plugins spec section 7.3). */
const sidePanels = computed(() =>
  plugins.panels
    .filter((x) => x.panel.location === 'side')
    .map((x) => ({
      key: x.key,
      title: locale.value === 'fr' && x.panel.titleFr ? x.panel.titleFr : x.panel.title,
    })),
)
/** One scene: how many alternatives, and the one in the book. More: how many scenes have some. */
const alternativesLine = computed(() => {
  void workspace.version
  if (props.level === 'scene' && props.scene) {
    const list = alternatives.listFor(props.scene)
    if (!list.length) return ''
    const name = alternatives.inBook(props.scene)?.name ?? ''
    return t('scenePage.alternativesCount', { n: n(list.length), name }, list.length)
  }
  const v = workspace.vault
  const with_ = (v?.scenes() ?? []).filter(
    (s) => alternatives.listFor(s.id).length && (!ids.value || ids.value.includes(s.id)),
  ).length
  return with_ ? t('scenePage.alternativesScenes', { n: n(with_) }, with_) : ''
})
interface Tool {
  id: SceneSection
  label: string
  icon: Component
  /** What it has here, in a line; empty when it has nothing. */
  line: string
  rv?: string
  /** Reached from a row of the page, not listed with the parts (the book's Authorship). */
  hidden?: boolean
}
// The book's own parts' lines.
const { findings: bookFindings } = useBookFindings()
const castLine = computed(() => {
  void workspace.worldVersion
  const all = workspace.world?.list() ?? []
  const people = all.filter((e) => e.kind === 'character').length
  const places = all.filter((e) => e.kind === 'place').length
  if (!people && !places) return ''
  return t('bookPage.cast.line', {
    people: t('bookPage.cast.peopleCount', { n: n(people) }, people),
    places: t('bookPage.cast.placesCount', { n: n(places) }, places),
  })
})
const readersLine = computed(() => {
  const live = comments.links.filter((l) => !l.revokedAt)
  if (!live.length) return ''
  const r = live.reduce((a, l) => a + l.readers, 0)
  return t('bookPage.readers.line', {
    copies: t('bookPage.readers.copies', { n: n(live.length) }, live.length),
    readers: t('publish.review.readersCount', { n: n(r) }, r),
  })
})
/** The book's parts (Versions, Structure, Checks, Cast & places, Readers, Passes, Notes, Comments). */
function bookTools(): Tool[] {
  const out: Tool[] = []
  if (props.versions)
    out.push({ id: 'versions', label: t('versions.title'), icon: History, line: '' })
  out.push({
    id: 'structure',
    label: t('bookPage.structure.title'),
    icon: BookOpenCheck,
    line: structures.book?.name ?? '',
  })
  if (workspace.world) {
    const k = bookFindings.value.length
    out.push({
      id: 'checks',
      label: t('bookPage.checks.title'),
      icon: ShieldCheck,
      line: k ? t('bookPage.checks.count', { n: n(k) }, k) : '',
    })
    out.push({ id: 'cast', label: t('bookPage.cast.title'), icon: Users, line: castLine.value })
  }
  out.push({
    id: 'readers',
    label: t('bookPage.readers.title'),
    icon: Library,
    line: readersLine.value,
  })
  out.push({
    id: 'pass',
    label: t('scenePage.passes'),
    icon: ListChecks,
    line: passes.active ? `${passes.active.name}, ${passLine.value}` : '',
    ...(passes.active ? { rv: passes.active.color } : {}),
  })
  out.push({
    id: 'notes',
    label: t('notes.title'),
    icon: NotebookText,
    line: noteCount.value
      ? t('scenePage.noteCount', { n: n(noteCount.value) }, noteCount.value)
      : '',
  })
  out.push({
    id: 'comments',
    label: t('comments.title'),
    icon: MessageSquare,
    line: openComments.value ? t('scenePage.open', { n: openComments.value }) : '',
  })
  // Authorship opens from "Typed by you" on the book's page; Prose stays on scenes.
  if (readsText.value && ui.authorship.record)
    out.push({
      id: 'authorship',
      label: t('authorship.title'),
      icon: Fingerprint,
      line: '',
      hidden: true,
    })
  return out
}
/** "94%", typed by the writer in the text on the sheet; empty when nothing is recorded. */
const typedShare = computed(() =>
  !ui.authorship.record || !total.value || tally.value.unrecorded === total.value
    ? ''
    : t('bookPage.typedValue', { n: percentOf(tally.value.typed, total.value) }),
)
const tools = computed<Tool[]>(() => {
  if (onBook.value) return bookTools()
  const out: Tool[] = []
  // Versions: the scene's or the note's, or every change to the book. Only in Write, where the
  // text is. A chapter or a collection has none: its scenes each have theirs.
  if (props.versions && (props.level === 'scene' || props.level === 'note' || onBook.value))
    out.push({ id: 'versions', label: t('versions.title'), icon: History, line: '' })
  // What Shiro found in the scene and its marks (docs/analysis 21.2). What each person knows is on
  // their name in the scene's details.
  if (props.level === 'scene' && props.scene && workspace.world)
    out.push({
      id: 'findings',
      label: t('here.findings'),
      icon: Lightbulb,
      line: findingsLine.value,
    })
  out.push({
    id: 'notes',
    label: t('notes.title'),
    icon: NotebookText,
    line:
      planNews.value ||
      (noteCount.value ? t('scenePage.noteCount', { n: n(noteCount.value) }, noteCount.value) : ''),
  })
  out.push({
    id: 'comments',
    label: t('comments.title'),
    icon: MessageSquare,
    line: openComments.value ? t('scenePage.open', { n: openComments.value }) : '',
  })
  if (!isNote.value)
    out.push({
      id: 'pass',
      label: t('scenePage.passes'),
      icon: ListChecks,
      line: passes.active ? `${passes.active.name}, ${passLine.value}` : '',
      ...(passes.active ? { rv: passes.active.color } : {}),
    })
  // A note keeps what reads a text, not what tracks a scene's writing.
  if (!isNote.value)
    out.push({
      id: 'markers',
      label: t('scenePage.markers'),
      icon: Bookmark,
      line: markerCount.value
        ? t('scenePage.markerCount', { n: n(markerCount.value) }, markerCount.value)
        : '',
    })
  if (!isNote.value)
    out.push({
      id: 'stash',
      label: t('stash.title'),
      icon: Archive,
      line: stashCount.value
        ? t('scenePage.stashCount', { n: n(stashCount.value) }, stashCount.value)
        : '',
    })
  if (!isNote.value)
    out.push({
      id: 'alternatives',
      label: t('alternatives.title'),
      icon: Layers,
      line: alternativesLine.value,
    })
  if (readsText.value) {
    out.push({ id: 'prose', label: t('prose.title'), icon: ScanText, line: proseLine.value })
    if (ui.authorship.record && !isNote.value)
      out.push({
        id: 'authorship',
        label: t('authorship.title'),
        icon: Fingerprint,
        line: tally.value.unrecorded === total.value ? '' : authorshipLine.value,
      })
  }
  return out
})
/** The tab showing: none is the first, the scene or the overview. */
const tab = computed<SceneSection | null>(() => {
  const s = ui.sceneSection
  if (s === 'plugin') return plugins.opened.side ? s : null
  return tools.value.some((x) => x.id === s) ? s : null
})
const openTool = computed(() => tools.value.find((x) => x.id === tab.value) ?? null)
/** The open part's name, its switcher's label: during a pass, the pass's. */
const toolName = computed(() => {
  if (tab.value === 'plugin') return pluginTitle.value
  if (tab.value === 'pass' && passes.active) return passes.active.name
  return openTool.value?.label ?? ''
})
/** Every part of the panel, in its one order: Shiro's tools, then plugins' panels; the parts that
 *  hold something first, the empty ones after, each keeping that order. */
interface Part {
  id: string
  label: string
  icon: Component
  line: string
  testid: string
}
const parts = computed<Part[]>(() =>
  [
    ...tools.value
      .filter((x) => !x.hidden || x.id === tab.value)
      .map((x) => ({
        id: x.id as string,
        label: x.label,
        icon: x.icon,
        line: x.line,
        testid: `section-${x.id}`,
      })),
    ...sidePanels.value.map((p) => ({
      id: `plugin:${p.key}`,
      label: p.title,
      icon: Puzzle,
      line: '',
      testid: 'side-panel-tab',
    })),
  ].sort((a, b) => Number(!a.line) - Number(!b.line)),
)
const activeTab = computed(() =>
  !tab.value ? 'overview' : tab.value === 'plugin' ? `plugin:${plugins.opened.side}` : tab.value,
)
const list = useTemplateRef<HTMLElement>('list')
const switcher = useTemplateRef<{ $el: HTMLElement }>('switcher')
async function selectTab(id: string) {
  if (id === 'overview') ui.sceneSection = null
  else if (id.startsWith('plugin:')) plugins.openPanel(id.slice('plugin:'.length))
  else ui.openSection(id as SceneSection)
}
/** Back to the scene's page, the caret on the part just left. */
async function back() {
  const from = activeTab.value
  ui.sceneSection = null
  await nextTick()
  list.value?.querySelector<HTMLElement>(`[data-part="${from}"]`)?.focus()
}
/**
 * With a part open, Escape goes back to the page, as the ‹ does: when the keyboard is in the panel,
 * or nowhere (the row pressed has gone with the page). Escape in the text, or in a menu or a field
 * that has used it already, stays theirs, and so does one under a dialog open over the page.
 */
const pageEl = useTemplateRef<HTMLElement>('pageEl')
useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
    return
  if (!tab.value) return
  if (document.querySelector('[role="dialog"][data-state="open"]')) return
  const at = document.activeElement
  if (at && at !== document.body && !pageEl.value?.contains(at)) return
  e.preventDefault()
  void back()
})
/** With a part open, a click on the strip above its sheet (not on one of its buttons) closes it. */
function peekClick(e: MouseEvent) {
  if (!tab.value || (e.target as Element | null)?.closest('button, a, input, [role="menuitem"]'))
    return
  void back()
}
/** Alt+Down and Alt+Up: the next or the previous part. */
async function step(e: KeyboardEvent) {
  if (e.defaultPrevented || !e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
  const all = parts.value
  if (!all.length) return
  e.preventDefault()
  const at = all.findIndex((x) => x.id === activeTab.value)
  const by = e.key === 'ArrowDown' ? 1 : -1
  const next = at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length
  await selectTab(all[next]!.id)
  await nextTick()
  switcher.value?.$el?.focus()
}
const pluginTitle = computed(
  () => sidePanels.value.find((p) => p.key === plugins.opened.side)?.title ?? '',
)

// ---------------------------------------------------------------- the sheet's motion (sheetMotion.ts)

/** The row pressed, measured as the page leaves: where the sheet grows from. */
let shot: RowShot | null = null
/** The part opened from the page and its line then, to roll the row to its new line on the way back. */
let opened: { id: string; line: string } | null = null
/** A row showing the line it had when its part opened, until the sheet has folded into it. */
/** The sheet growing in, which the page it covers waits for before it goes. */
let growing: Promise<unknown> | null = null
const held = ref<{ id: string; line: string } | null>(null)
const lineOf = (x: Part) => (held.value?.id === x.id ? held.value.line : x.line)
const rowIn = (root: Element | null | undefined, id: string) =>
  root?.querySelector<HTMLElement>(`.sheet:not(.over) [data-part="${CSS.escape(id)}"]`) ?? null

function sheetBeforeLeave(el: Element) {
  const e = el as HTMLElement
  if (e.classList.contains('over')) {
    const id = e.dataset.partOpen ?? ''
    const now = parts.value.find((x) => x.id === id)?.line ?? ''
    held.value = opened && opened.id === id && opened.line !== now ? { ...opened } : null
    opened = null
    freeze(e, 3)
  } else {
    const id = activeTab.value
    shot = shootRow(e.querySelector<HTMLElement>(`[data-part="${CSS.escape(id)}"]`))
    opened = { id, line: parts.value.find((x) => x.id === id)?.line ?? '' }
    freeze(e, 0)
    e.style.backgroundColor = 'var(--sheet)'
  }
}
async function sheetLeave(el: Element, done: () => void) {
  const e = el as HTMLElement
  if (!e.classList.contains('over')) {
    // The page stays under the growing sheet until it has landed.
    await nextTick()
    await (growing ?? Promise.resolve())
    done()
    return
  }
  await nextTick()
  const row = rowIn(e.parentElement, e.dataset.partOpen ?? '')
  await foldIntoRow(e, row)
  done()
  held.value = null
  greet(row)
}
async function sheetEnter(el: Element, done: () => void) {
  const e = el as HTMLElement
  if (!e.classList.contains('over')) return done()
  const from = shot
  shot = null
  cascade(e.querySelector<HTMLElement>('.body'), from ? ARRIVE_AFTER : 120)
  const grow = (growing = growFromRow(e, from))
  await grow
  if (growing === grow) growing = null
  done()
}

/** Switching parts: the title rolls and the content slides in from the side of the list it sits on. */
const titleRoll = ref<{ from: string; dir: 1 | -1; run: number } | null>(null)
let rollTimer: ReturnType<typeof setTimeout> | undefined
watch(activeTab, async (to, from) => {
  if (to === 'overview' || !from || from === 'overview') return
  const at = (id: string) => parts.value.findIndex((x) => x.id === id)
  const dir: 1 | -1 = at(to) < at(from) ? -1 : 1
  const was = switcherName.value
  await nextTick()
  if (!stillMotion() && was && was !== switcherName.value) {
    titleRoll.value = { from: was, dir, run: (titleRoll.value?.run ?? 0) + 1 }
    clearTimeout(rollTimer)
    rollTimer = setTimeout(() => (titleRoll.value = null), 420)
  }
  slideIn(bodyEl.value ?? null, dir)
})
/** The name the switcher showed last, the one the title rolls away from. */
const switcherName = ref('')
watch(toolName, (v) => (switcherName.value = v), { immediate: true, flush: 'sync' })
onBeforeUnmount(() => clearTimeout(rollTimer))
</script>

<template>
  <aside
    ref="pageEl"
    class="scene-page pane-edge-start"
    :aria-label="t(`scenePage.${level === 'project' ? 'book' : level}`)"
    data-testid="scene-page"
  >
    <header
      class="head"
      :class="{ peek: tab }"
      :title="tab ? t('scenePage.backTo', { name: heading }) : undefined"
      @click="peekClick"
    >
      <!-- A part opens as a sheet laid over the page: the page stays above it as a strip with its
           name, a label only; the way back is the ‹ on the part's own line. -->
      <template v-if="tab">
        <!-- In a view of several scenes the strip keeps the path: the view, then the page. -->
        <template v-if="view && onScene">
          <button
            type="button"
            class="peek-step"
            data-testid="path-view"
            :title="t('scenePage.showView', { name: viewName })"
            @click="emit('step', 'view')"
          >
            {{ viewName }}
          </button>
          <span class="peek-sep" aria-hidden="true">/</span>
        </template>
        <span class="peek-name" data-testid="scope-title">{{ heading }}</span>
        <template v-if="view && onBook && stepScene">
          <span class="peek-sep" aria-hidden="true">/</span>
          <button
            type="button"
            class="peek-step"
            data-testid="path-scene"
            :title="t('scenePage.showScene', { name: stepName })"
            @click="emit('step', 'scene')"
          >
            {{ stepName }}
          </button>
        </template>
      </template>
      <input
        v-else-if="renames"
        class="title-input"
        data-testid="scope-title"
        :value="typed.held('title', heading)"
        :aria-label="t('scene.title')"
        @input="typed.typing('title', $event)"
        @change="typed.keep('title', () => rename($event))"
        @blur="typed.left('title')"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
        @keydown.escape.stop="cancelRename"
      />
      <nav v-else-if="view" class="path" :aria-label="t('scenePage.path')" data-testid="page-path">
        <button
          v-if="onScene"
          type="button"
          class="step path-view"
          :class="{ long: viewName.length > 6 }"
          data-testid="path-view"
          :title="t('scenePage.showView', { name: viewName })"
          @click="emit('step', 'view')"
        >
          <span class="path-lead" aria-hidden="true">
            <img
              v-if="view === 'project' && pub.cover"
              class="mini-cover"
              :src="pub.cover.url"
              alt=""
            />
            <component :is="viewIcon" v-else :size="16" :stroke-width="1.8" />
          </span>
          <span class="path-view-name" data-testid="path-view-name">{{ viewName }}</span>
        </button>
        <!-- On the book, from a scene: the same crumb, the book lit and the cover where it sat. -->
        <span v-else-if="onBook && stepScene" class="path-lead" aria-hidden="true">
          <img v-if="pub.cover" class="mini-cover" :src="pub.cover.url" alt="" />
          <component :is="viewIcon" v-else :size="16" :stroke-width="1.8" />
        </span>
        <!-- On the book alone, its cover and name sit large on the page below: named for screen readers only. -->
        <h2
          v-if="onBook"
          :class="{ 'sr-only': !stepScene }"
          data-testid="scope-title"
          :title="viewName"
          aria-current="page"
        >
          {{ viewName }}
        </h2>
        <h2 v-else-if="!onScene" data-testid="scope-title" :title="viewName" aria-current="page">
          {{ viewName }}
        </h2>
        <template v-if="stepScene">
          <span class="sep" aria-hidden="true">/</span>
          <h2 v-if="onScene" data-testid="scope-title" :title="stepName" aria-current="page">
            <OdometerText :text="stepName" :scope="stepScene" />
          </h2>
          <button
            v-else
            type="button"
            class="step"
            data-testid="path-scene"
            :title="t('scenePage.showScene', { name: stepName })"
            @click="emit('step', 'scene')"
          >
            {{ stepName }}
          </button>
        </template>
      </nav>
      <h2 v-else-if="onBook" class="sr-only" data-testid="scope-title">{{ heading }}</h2>
      <h2 v-else data-testid="scope-title" :title="heading">
        <OdometerText :text="heading" :scope="scene" />
      </h2>
      <span v-if="!renames || tab" class="spacer" />
      <IconButton
        v-if="card && !editor && !tab"
        :label="t('board.open')"
        :size="28"
        data-testid="open-in-write"
        @click="emit('open', card)"
      >
        <PenLine :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <!-- The scene's actions in one ⋯ menu: its state and tools, then Move to trash set apart. -->
      <span
        v-if="menuHost && !tab"
        id="drawer-scene-menu"
        :ref="menuSlotRef"
        class="head-menu"
        data-testid="drawer-scene-menu"
      />
      <DropdownMenuRoot v-else-if="!tab && (menuActions.length || fieldsEditable)">
        <DropdownMenuTrigger as-child>
          <IconButton :label="t('scenePage.actions')" :size="28" data-testid="page-more">
            <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
            <DropdownMenuItem
              v-for="a in menuActions"
              :key="a.id"
              class="shiro-menu-item with-icon"
              :data-testid="a.testid"
              :data-on="a.on ? 'true' : undefined"
              @select="a.run()"
            >
              <component
                :is="a.icon"
                :size="16"
                :stroke-width="1.8"
                :fill="a.on ? 'currentColor' : 'none'"
                aria-hidden="true"
              />{{ a.label }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="fieldsEditable"
              class="shiro-menu-item with-icon"
              data-testid="edit-fields"
              @select="editingFields = true"
            >
              <SlidersHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                t('fields.edit')
              }}
            </DropdownMenuItem>
            <template v-if="dangerActions.length">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuItem
                v-for="a in dangerActions"
                :key="a.id"
                class="shiro-menu-item with-icon danger"
                :data-testid="a.testid"
                @select="a.run()"
              >
                <component :is="a.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                  a.label
                }}
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <!-- On a phone the drawer is a bottom sheet, away from the button in the sheet's corner. -->
      <IconButton
        class="sheet-close tap"
        :label="t('scenePage.close')"
        :size="28"
        @click="emit('close')"
      >
        <X :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
    </header>

    <Transition
      :css="false"
      @before-leave="sheetBeforeLeave"
      @leave="sheetLeave"
      @enter="sheetEnter"
    >
      <div
        :key="tab ? 'over' : 'page'"
        class="sheet"
        :class="{ over: tab }"
        :data-part-open="tab ? activeTab : undefined"
      >
        <div v-if="tab" class="part-head">
          <button
            type="button"
            class="part-back"
            data-testid="part-back"
            :aria-label="t('scenePage.backTo', { name: heading })"
            :title="t('scenePage.backTo', { name: heading })"
            @click="back"
          >
            <CornerUpLeft :size="17" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <DropdownMenuRoot>
            <DropdownMenuTrigger
              ref="switcher"
              class="switcher"
              data-testid="tool-name"
              :aria-label="t('scenePage.switchFrom', { name: toolName })"
              @keydown="step"
            >
              <span
                v-if="titleRoll"
                :key="titleRoll.run"
                class="switcher-name rolling"
                :style="{ '--roll-dir': titleRoll.dir }"
                ><span class="roll-to">{{ toolName }}</span
                ><span class="roll-from" aria-hidden="true">{{ titleRoll.from }}</span></span
              >
              <span v-else class="switcher-name">{{ toolName }}</span>
              <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu parts-menu" align="start" :side-offset="4">
                <DropdownMenuItem
                  v-for="x in parts"
                  :key="x.id"
                  class="shiro-menu-item part-item"
                  :class="{ on: x.id === activeTab, quiet: !x.line }"
                  :data-switch="x.id"
                  @select="selectTab(x.id)"
                >
                  <component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true" />
                  <span class="part-name">{{ x.label }}</span>
                  <span v-if="x.line" class="part-line">{{ x.line }}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <PopoverRoot v-if="tab === 'versions' && (level === 'scene' || level === 'note')">
            <PopoverTrigger
              class="part-info"
              :aria-label="t('versions.about')"
              data-testid="versions-about"
            >
              <Info :size="14" :stroke-width="1.8" aria-hidden="true" />
            </PopoverTrigger>
            <PopoverPortal>
              <PopoverContent
                class="part-info-card"
                side="bottom"
                align="start"
                :side-offset="6"
                :collision-padding="12"
              >
                {{ t('versions.lede') }}
              </PopoverContent>
            </PopoverPortal>
          </PopoverRoot>
          <template v-if="tab === 'prose'">
            <span class="part-spacer" />
            <ProseMenu />
          </template>
        </div>

        <div
          ref="bodyEl"
          class="body edge-fade"
          :class="{ first: !tab, 'more-above': edges.above, 'more-below': edges.below }"
        >
          <template v-if="!tab">
            <div v-if="card" class="card" data-testid="scene-card">
              <SceneDetailsPanel
                :scene-id="card"
                @passage="(q: string) => emit('marker', card!, q, 0)"
              />
              <AdaptLink :scene-id="card" />
            </div>
            <PartDetails v-else-if="part && level === 'chapter'" :id="part" class="card" />
            <NoteDetails v-else-if="isNote && node?.kind === 'note'" :note="node" class="card" />
            <BookJacket
              v-else-if="onBook"
              :typed="typedShare"
              class="card"
              @authorship="ui.openSection('authorship')"
            />
            <nav ref="list" class="parts" :aria-label="t('scenePage.title')" @keydown="step">
              <button
                v-for="x in parts"
                :key="x.id"
                type="button"
                class="part"
                :class="{ quiet: !lineOf(x) }"
                :data-part="x.id"
                :data-testid="x.testid"
                :title="t(`scenePage.tips.${x.id.startsWith('plugin:') ? 'plugin' : x.id}`)"
                @click="selectTab(x.id)"
              >
                <span class="tile"
                  ><component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true"
                /></span>
                <span class="part-text">
                  <span class="part-name">{{ x.label }}</span>
                  <span v-if="lineOf(x)" class="part-line"
                    ><OdometerText :text="lineOf(x)" :scope="held?.id === x.id ? 'held' : scene"
                  /></span>
                </span>
                <ChevronRight class="go" :size="14" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </nav>
          </template>
          <template v-else-if="tab === 'notes'">
            <NotesPanel
              :current="current"
              :pinned="pinned"
              :flush="flush"
              :linked="allNotesShown ? null : (ids ?? [])"
              :scene="allNotesShown ? null : scene"
              :linked-label="linkedLabel"
              @open="(id: string, fresh?: boolean) => emit('note', id, fresh)"
              @tab="(id: string) => emit('tab', id)"
              @pin="(id: string | null) => emit('pin', id)"
              @say="(x: string) => emit('say', x)"
              @passage="(q: string) => emit('marker', scene!, q, 0)"
            />
          </template>
          <FindingsPanel
            v-else-if="tab === 'findings' && scene"
            :scene="scene"
            @passage="(q: string) => emit('marker', scene!, q, 0)"
            @say="(x: string) => emit('say', x)"
          />
          <VersionsPanel
            v-else-if="tab === 'versions'"
            :scene="level === 'scene' || level === 'note' ? scene : null"
            :can-edit="canInsert"
            :outline="outline"
            @restore="
              (id: string, read: () => Promise<string>, label: string) =>
                emit('restoreVersion', id, read, label)
            "
            @compare="
              (id: string, list: CompareVersion[], initial: string) =>
                emit('compareVersions', id, list, initial)
            "
            @open="(id: string) => (outline ? emit('reveal', id) : emit('open', id))"
          />
          <CommentsView v-else-if="tab === 'comments'" :docs="ids" />
          <BookStructurePanel
            v-else-if="tab === 'structure'"
            class="book-part"
            @open="(id: string) => emit('open', id)"
          />
          <BookChecksPanel
            v-else-if="tab === 'checks'"
            class="book-part"
            @passage="(id: string, q: string) => emit('marker', id, q, 0)"
            @open="(id: string) => emit('open', id)"
          />
          <BookCastPanel v-else-if="tab === 'cast'" class="book-part" />
          <BookReadersPanel v-else-if="tab === 'readers'" class="book-part" />
          <ScopedPasses
            v-else-if="tab === 'pass'"
            :ids="ids"
            :scene="editor ? scene : null"
            :several="!!many"
            @open="(id: string) => emit('open', id)"
          />
          <MarkersPanel
            v-else-if="tab === 'markers'"
            :docs="ids"
            @open="(id: string, text: string, nth: number) => emit('marker', id, text, nth)"
          />
          <StashPanel
            v-else-if="tab === 'stash'"
            :docs="ids"
            :can-insert="canInsert"
            @insert="(x: string) => emit('insert', x)"
            @cut-from-text="emit('cutFromText')"
          />
          <AlternativesPanel
            v-else-if="tab === 'alternatives'"
            :docs="ids"
            :scene="level === 'scene' ? scene : null"
            :can-edit="canInsert"
            :can-suggest="canSuggest"
            @open="(id: string) => emit('open', id)"
            @say="(x: string) => emit('say', x)"
          />
          <ProsePanel
            v-else-if="tab === 'prose'"
            :can-rewrite="canRewrite"
            :subject="many ? many.join(' ') : scene"
            @easier="(f: ProseFinding) => emit('easier', f)"
          />
          <AuthorshipPanel
            v-else-if="tab === 'authorship'"
            :tally="tally"
            :can-replay="canReplay"
            @replay="emit('replay')"
          />
          <PluginPanel
            v-else-if="tab === 'plugin' && plugins.opened.side"
            :panel-key="plugins.opened.side"
            fill
          />
        </div>
      </div>
    </Transition>
    <FieldsDialog v-model:open="editingFields" />
  </aside>
</template>

<style scoped>
.scene-page {
  position: relative;
  flex: 0 0 var(--drawer-width, 320px);
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background-color: var(--sheet);
}
/* The header's row, clear of the button in the sheet's corner. */
.head {
  flex: none;
  display: flex;
  align-items: center;
  min-height: var(--sheet-header-h, 52px);
  padding: 0 50px 0 var(--space-4);
}
.head .sheet-close {
  display: none;
}
/* In a view of several scenes: the view, then the caret's scene. The one shown is in ink; the other
   is a quiet link. Short of room, the link gives way first. */
.path {
  flex: 0 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 2px;
}
.path > .path-lead {
  margin-left: -6px;
}
/* The cover's 28px place, the same whether the book is the link or the page shown. */
.path-lead {
  flex: none;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  color: var(--ink-muted);
}
.path .sep {
  flex: none;
  padding: 0 2px;
  color: var(--ink-faint);
  font: var(--type-ui-body);
}
.path h2 {
  flex: 0 1 auto;
}
.path .step {
  flex: 0 4 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 6px;
  margin: 0 -6px 0 -4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
  font: var(--type-ui-body);
  cursor: pointer;
}
.path .step:hover {
  background: var(--hover);
  color: var(--ink);
}
.path .step:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
/* The view as the link: its cover and name stay where they sit on the book's own page. A long name
   gives the scene's its room, down to a few letters and never to nothing; a short one stays whole. */
.path .path-view {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 4px 0 0;
  margin: 0 -4px 0 -6px;
}
.path .path-view.long {
  flex: 0 10000 auto;
  min-width: 76px;
}
.path-view-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.head h2 {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
/* The book in a scene's path: its cover, small, in place of the book icon. */
.mini-cover {
  flex: none;
  object-fit: cover;
  border-radius: 2px;
}
.path-lead .mini-cover {
  width: 14px;
  height: 21px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.book-part {
  padding: 4px var(--space-4) var(--space-4);
}
.spacer {
  flex: 1;
}
.head > .icon-button,
.head-menu {
  margin-left: 2px;
}
.head-menu {
  display: flex;
  flex: none;
}
.body {
  --fade-top: 28px;
  --fade-bottom: 40px;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.title-input {
  flex: 1;
  margin-right: var(--space-1);
  min-width: 0;
  height: 32px;
  margin-left: -8px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  text-overflow: ellipsis;
}
.title-input:hover {
  background: var(--hover);
}
.title-input:focus-visible {
  outline: none;
  border-color: var(--line-control);
  background: var(--paper);
}
/* A part's own page: back to the scene, then its name, a menu of the other parts. */
/* A part's sheet, laid over the page: the page shows above it as a strip with its name. */
.scene-page:has(> .sheet.over) {
  background-color: var(--sheet-sunken);
}
.sheet {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.sheet.over {
  position: relative;
  z-index: 1;
  margin: 0 6px;
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  background-color: var(--sheet);
  box-shadow:
    0 0 0 1px var(--line),
    0 -6px 16px color-mix(in srgb, var(--ink) 6%, transparent);
}
/* A part's name rolls to the next one's when you switch, in the list's direction. */
.switcher-name.rolling {
  position: relative;
  display: inline-grid;
  overflow-y: clip;
}
.roll-to,
.roll-from {
  grid-area: 1 / 1;
  overflow: hidden;
  text-overflow: ellipsis;
  animation: var(--dur-drawer) var(--ease-out) both;
}
.roll-to {
  animation-name: roll-in;
}
.roll-from {
  animation-name: roll-out;
}
@keyframes roll-in {
  from {
    opacity: 0;
    transform: translateY(calc(var(--roll-dir) * 80%));
  }
}
@keyframes roll-out {
  to {
    opacity: 0;
    transform: translateY(calc(var(--roll-dir) * -80%));
  }
}
/* The row a part's sheet folded back into holds a soft wash, so the eye lands there. */
.part.came-back {
  animation: part-came-back 1.5s ease-out;
}
@keyframes part-came-back {
  0%,
  25% {
    border-radius: var(--radius-sm);
    background: var(--ai-soft);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ai) 28%, transparent);
  }
  100% {
    border-radius: var(--radius-sm);
    background: transparent;
    box-shadow: inset 0 0 0 1px transparent;
  }
}
.head.peek {
  min-height: 40px;
  cursor: pointer;
}
.head.peek:hover .peek-name {
  color: var(--ink);
}
.part-back {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-right: 2px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.part-back:hover {
  color: var(--ink);
  background: var(--hover);
}
.part-back:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.peek-step {
  flex: 0 4 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
  font: var(--type-ui-body);
  cursor: pointer;
}
.peek-step:hover {
  color: var(--ink);
  background: var(--hover);
}
.peek-step:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.peek-sep {
  flex: none;
  color: var(--ink-faint);
  font: var(--type-ui-body);
}
.peek-name {
  flex: 0 1 auto;
  min-width: 0;
  padding: 0 6px;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.part-spacer {
  flex: 1;
}
.part-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 48px;
  padding: var(--space-2) var(--space-3) var(--space-2) var(--space-2);
}
.switcher {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-heading);
}
.switcher:hover,
.switcher[data-state='open'] {
  background: var(--hover);
}
.switcher svg {
  flex: none;
  color: var(--ink-muted);
}
.switcher-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The scene's page lists every part, always in the same order. Each part is a row that leads
   somewhere: an icon tile, its name, and under it a muted line of what it holds. An empty part is
   its faint name alone. The parts sit on one tinted block, ruled between, apart from the fields. */
.parts {
  display: flex;
  flex-direction: column;
  margin: var(--space-2) var(--space-4) var(--space-4);
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
/* A rule between parts, hidden around the one under the pointer. */
.part + .part {
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.part:hover,
.part:hover + .part {
  border-top-color: transparent;
}
.part {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 48px;
  padding: 6px var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.part:hover {
  border-radius: var(--radius-sm);
  background: var(--sheet);
}
.part .tile {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
}
.part-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.part .part-name {
  font: var(--type-ui-body-strong);
}
.part-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.part.quiet {
  min-height: 36px;
  padding-block: 3px;
}
.part.quiet .tile {
  height: 24px;
  background: transparent;
  color: var(--ink-faint);
}
.part.quiet .part-name {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.part .go {
  flex: none;
  color: var(--ink-faint);
  opacity: 0;
}
.part:hover .go,
.part:focus-visible .go {
  opacity: 1;
}
.shiro-menu-item.part-item {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  min-width: 240px;
}
.part-item .part-name {
  flex: 1;
  text-align: left;
}
.part-item svg {
  flex: none;
  color: var(--ink-muted);
}
.part-item.quiet {
  color: var(--ink-faint);
}
.part-item.on {
  font-weight: 600;
}
.muted {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.pad {
  padding: var(--space-4);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
/* A phone: a bottom sheet. */
@media (max-width: 699px) {
  .scene-page {
    position: fixed;
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 10;
    width: 100%;
    height: 80%;
    padding-bottom: env(safe-area-inset-bottom, 0);
    background-image: none;
    border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
  }
  .head {
    min-height: 40px;
    padding-right: 6px;
  }
  .head .sheet-close {
    display: inline-flex;
  }
}
.part-info {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
  cursor: pointer;
}
.part-info:hover,
.part-info[data-state='open'] {
  color: var(--ink);
  background: var(--nav-hover, var(--sheet-sunken));
}
.part-info:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>

<style>
.part-info-card {
  z-index: 60;
  width: min(280px, calc(100 * var(--vw) - 24px));
  padding: 10px 12px;
  border-radius: var(--radius-card);
  background: var(--paper-raised, var(--sheet));
  border: 1px solid var(--line);
  box-shadow: var(--shadow-float);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
</style>
