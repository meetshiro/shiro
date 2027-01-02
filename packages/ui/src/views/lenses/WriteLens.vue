<script setup lang="ts">
import { langOf, plainLines } from '@shiro/core'
import { bringBackImages, rememberImages } from '../../composables/restoreImages'
import {
  bookOf,
  bookPages,
  chapterParts,
  mainNew,
  isScriptFormat,
  sceneFormat,
  unusedImages,
  trashAside,
  restoreTrashed,
  mergeScenes,
  parseFile,
  saveAlternative,
  shiroSees,
  spellingOf,
  splitScene,
  startChapter,
  undoHistory,
  splitIntoChapters,
  fieldsOf,
  sceneKeeps,
  templateSource as coreTemplateSource,
  type SceneKeep,
  type ProseFinding,
  type ShiroSees,
  type AvailableTemplate,
  type ChapterTemplate,
  type TextTemplate,
  type BinderNode,
  type HistoryVersion,
  type Snapshot,
  markColor,
  markName,
  marksIn,
  plainProse,
} from '@shiro/core'
import {
  applyRules,
  fixTypographyText,
  typographyRules,
  findAllInDoc,
  selectText,
  setAiMarks,
  setAiProposals,
  setComments,
  titleFade,
  type SpellChecker,
  type StoryMarkAnchor,
} from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { Eye, EyeOff, Lock, MoreHorizontal, Star } from 'lucide-vue-next'
import {
  AudioLines as IconAudioLines,
  BookHeadphones as IconBookHeadphones,
  BookLock as IconBookLock,
  Camera as IconCamera,
  CheckCheck as IconCheckCheck,
  Columns2 as IconColumns2,
  FilePlus as IconFilePlus,
  FileStack as IconFileStack,
  GitBranch as IconGitBranch,
  GitBranchPlus as IconGitBranchPlus,
  History as IconHistory,
  LayoutTemplate as IconLayoutTemplate,
  ListTree as IconListTree,
  LockOpen as IconLockOpen,
  Merge as IconMerge,
  Mic as IconMic,
  PanelRight as IconPanelRight,
  PanelRightClose as IconPanelRightClose,
  Scissors as IconScissors,
  Share as IconShare,
  SlidersHorizontal as IconSliders,
  Trash2 as IconTrash2,
  Type as IconType,
  Volume2 as IconVolume2,
  X as IconX,
} from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  useDebounceFn,
  useElementSize,
  useEventListener,
  useMediaQuery,
  usePreferredDark,
} from '@vueuse/core'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type Directive,
} from 'vue'
import { itemDrag, itemOf, type DragItem } from '../../drop/itemDrag'
import DropSpot from '../../components/base/DropSpot.vue'
import { useI18n } from 'vue-i18n'
import { wordsIn } from '../../i18n/messages'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import ChapterPage from '../../components/write/ChapterPage.vue'
import type { PageAction } from '../../components/write/pageActions'
import FieldsDialog from '../../components/board/FieldsDialog.vue'
import { useBoardRights } from '../../composables/useBoardRights'
import PartPage from '../../components/write/PartPage.vue'
import ManuscriptOutline from '../../components/write/ManuscriptOutline.vue'
import UploadPreview from '../../components/write/UploadPreview.vue'
import WriteEmpty from '../../components/write/WriteEmpty.vue'
import { pageAsk, useBookPages } from '../../composables/useBookPages'
import { openNewMenu, writeNewAsk } from '../../composables/useWriteNew'
import OutlineTree from '../../components/write/OutlineTree.vue'
import OutlineSheet from '../../components/shell/OutlineSheet.vue'
import PlaceButton from '../../components/shell/PlaceButton.vue'
import FocusPage from '../../components/focus/FocusPage.vue'
import { useKeepPlace } from '../../focus/keepPlace'
import { leaveScene, takeSceneLeftAt } from '../../composables/sceneLeftAt'
import { useSteadyColumn } from '../../components/write/steadyColumn'
import type { OutlineChapter } from '../../components/write/OutlineTicks.vue'
import CiteDialog from '../../components/write/CiteDialog.vue'
import SiteCopyDialog from '../../components/write/SiteCopyDialog.vue'
import HindiCopyDialog from '../../components/write/HindiCopyDialog.vue'
import RecordFactDialog from '../../components/write/RecordFactDialog.vue'
import MarkDialog from '../../components/write/MarkDialog.vue'
import VersionPreview from '../../components/write/VersionPreview.vue'
import CompareDialog, {
  type ComparePane,
  type CompareVersion,
} from '../../components/write/CompareDialog.vue'
import ContinuousView, { type Scope } from '../../components/write/ContinuousView.vue'
import SceneDrawer from '../../components/write/SceneDrawer.vue'
import NoteLinks from '../../components/write/NoteLinks.vue'
import ScenePage from '../../components/write/ScenePage.vue'
import AuthorshipReplay from '../../components/write/AuthorshipReplay.vue'
import BesidePane from '../../components/write/BesidePane.vue'
import BesidePicker from '../../components/write/BesidePicker.vue'
import SaveTemplateDialog from '../../components/templates/SaveTemplateDialog.vue'
import MenuSubRow from '../../components/menu/MenuSubRow.vue'
import PhoneWriteItems from '../../components/write/PhoneWriteItems.vue'
import PhoneWriteMenu from '../../components/write/PhoneWriteMenu.vue'
import TemplateMenuItems from '../../components/templates/TemplateMenuItems.vue'
import SceneEditor, { type SceneCommand } from '../../components/write/SceneEditor.vue'
import SceneStepper from '../../components/write/SceneStepper.vue'
import { stepOrder } from '../../components/write/stepOrder'
import { stillMotion } from '../../motion'
import ReadAloudBar from '../../components/write/ReadAloudBar.vue'
import { languageName } from '../../speech'
import DictationBar from '../../components/write/DictationBar.vue'
import ShiroSeesItems from '../../components/write/ShiroSeesItems.vue'
import WordCount from '../../components/write/WordCount.vue'
import NextScenes from '../../components/actions/NextScenes.vue'
import { useAuthorship } from '../../composables/useAuthorship'
import { useRevisions } from '../../composables/useRevisions'
import { usePassesStore } from '../../stores/passes'
import { useSettingUpStore } from '../../stores/settingUp'
import { usePresenceStore } from '../../stores/presence'
import { useLive } from '../../composables/useLive'
import { besideOf, tabKey, useDeskTabs } from '../../composables/useDeskTabs'
import { useReadAloud } from '../../composables/useReadAloud'
import { TIDY_ACTION, useDictation } from '../../composables/useDictation'
import { useProjectRole } from '../../composables/useProjectRole'
import { useReferences } from '../../composables/useReferences'
import { useLinks } from '../../composables/useLinks'
import { useSaveStatus } from '../../composables/useSaveStatus'
import { useNewChapter } from '../../composables/useNewChapter'
import { useNewScene } from '../../composables/useNewScene'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useSceneSession } from '../../composables/useSceneSession'
import { useEditorText } from '../../composables/useEditorText'
import { kept } from '../../composables/kept'
import { LEAVE_KEYS, useShortcuts } from '../../composables/useShortcuts'
import { inChat } from '../../composables/textPlace'
import { useWriteView } from '../../composables/useWriteView'
import { useWriteWay } from '../../composables/useWriteWay'
import { mimeOf } from '../../composables/useMediaUrl'
import { sizeLabel } from '../../drop/limits'
import { useNoticesStore, type NoticeColour } from '../../stores/notices'
import { usePlatform } from '../../platform'
import { useAiStore } from '../../stores/ai'
import { useBookmarksStore } from '../../stores/bookmarks'
import { useStashStore } from '../../stores/stash'
import AgentNewsStrip from '../../components/write/AgentNewsStrip.vue'
import { useAgentNewsStore } from '../../stores/agentNews'
import { useAlternativesStore } from '../../stores/alternatives'
import { useCompareStore } from '../../stores/compare'
import AlternativeDoc from '../../components/write/AlternativeDoc.vue'
import ReviewPill from '../../components/base/ReviewPill.vue'
import { useWaitingStore } from '../../stores/waiting'
import { saveEverything } from '../../composables/saving'
import { useCommentsStore } from '../../stores/comments'
import { useStoryStore } from '../../stores/story'
import { useShiroStore } from '../../stores/shiro'
import { useSprintStore } from '../../stores/sprint'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useGrammarStore } from '../../stores/grammar'
import { useStructuresStore } from '../../stores/structures'
import { useTemplatesStore } from '../../stores/templates'
import { useUiStore, type Beside } from '../../stores/ui'
import { useDictionariesStore } from '../../stores/dictionaries'
import { pageAxis } from '../../composables/pageAxis'
import { manuscriptVars } from '../../manuscript'
import { useWorkspaceStore } from '../../stores/workspace'
import { useShareSceneStore } from '../../stores/shareScene'
import { checkInBook } from '../../onboarding/checklist'
import { useSettingsAction, type SettingsPlace } from '../../composables/useOpenSettings'
import { DICTATION_FIX } from '../../dictation/fix'
import { PHONE } from '../../composables/phoneNav'
import { usePlaceStore } from '../../stores/place'
import { turnPage } from '../../composables/viewTransition'

// Write: one scene on the sheet, its title above, the chapter outline at the left edge. Or a
// chapter, a collection or the whole book as one text (the continuous view). A panel beside the text
// holds every tool, each following what the sheet shows. Scenes and notes are tabs on the desk above the sheet (useDeskTabs), and a pane at the right
// keeps another scene, a note, an entry or a file from a media board beside the text while scenes
// change. A tab dragged onto the text goes into that pane.
const props = defineProps<{ sceneId: string | null; scope?: Scope | null }>()
const { t, d, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const writeView = useWriteView()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const workspace = useWorkspaceStore()
const ui = useUiStore()
const grammarStore = useGrammarStore()
const shiro = useShiroStore()
const comments = useCommentsStore()
const story = useStoryStore()
const bookmarks = useBookmarksStore()
const ai = useAiStore()

// What belongs to the open text can show while Write is on screen.
ui.inWrite = true
onBeforeUnmount(() => (ui.inWrite = false))
const authorship = useAuthorship()
const revisions = useRevisions()
const passes = usePassesStore()
const settingUp = useSettingUpStore()
const live = useLive()
// Live editing turned on or off: the open scene's editor starts again, bound or not.
watch(
  () => live.on.value,
  async () => {
    await session.flush()
    remakeEditor()
  },
)
const session = useSceneSession(() => workspace.vault, {
  live: {
    has: (id) => !!live.textFor(id),
    body: (id) => (id === loadedId.value ? (editor.value?.liveBody() ?? null) : null),
    text: (id) => (id === loadedId.value ? (editor.value?.liveText() ?? null) : null),
  },
  names: () => ({
    day: t('write.snapshotName.day'),
    writing: t('write.snapshotName.writing'),
    shrink: t('write.snapshotName.shrink'),
    theirs: t('write.snapshotName.theirs'),
    recovered: t('write.snapshotName.recovered'),
  }),
  onMerged(id, r) {
    // The file now holds the writer's text with the other changes merged in: show them, unless
    // the writer typed on since.
    if (id === loadedId.value && session.pending() === null) showText(r.body)
    if (r.conflicts) say(t('write.coMergedConflicts', { n: r.conflicts }, r.conflicts))
    else say(t('write.coMerged'))
  },
  onSaved(id) {
    void authorship.saved(id, id, editor.value?.people() ?? undefined)
    void revisions.saved(id)
    workspace.touch()
    workspace.editorSaved(id)
    void workspace.refreshToday()
    // A scene without an id gets one on its first save; keep the URL pointing at it. A save of
    // the scene being left (while another one loads) must not pull the URL back to it.
    if (id !== props.sceneId && !(props.sceneId && workspace.vault?.node(props.sceneId))) {
      loadedId.value = id
      workspace.lastScene = id
      void router.replace({ query: { ...route.query, scene: id } })
    }
  },
})

const loadedId = ref<string | null>(null)

// ---------------------------------------------------------------- alternatives

const altStore = useAlternativesStore()
/** The scene's alternatives, when it has some. */
const altList = computed(() => (props.scope ? [] : altStore.listFor(loadedId.value)))
/** The alternative open in place of the text in the book, if any. */
const openAlt = computed(() => (props.scope ? null : altStore.openFor(loadedId.value)))
const altInBook = computed(() => altStore.inBook(loadedId.value))
/** An action replaced the scene's text (Use in book, Settle): read it again, records and all. */
watch(
  () => altStore.replaced,
  async (r) => {
    const id = loadedId.value
    if (!r || r.scene !== id || !workspace.vault?.node(id)) return
    const { body: text } = await session.load(id)
    if (id !== loadedId.value) return
    body.value = text
    editorKey.value++
  },
)
async function useOpenAlt() {
  const a = openAlt.value
  const id = loadedId.value
  if (!a || !id) return
  const was = altInBook.value
  try {
    await altStore.use(id, a.id)
    say(t('alternatives.used', { name: a.name, words: a.words, was: was?.words ?? 0 }))
  } catch {
    say(t('alternatives.failed'))
  }
}
function openAlternatives() {
  ui.openSection('alternatives')
}
function newAlternative() {
  ui.openSection('alternatives')
  altStore.askNew()
}
watch(
  () => altStore.request,
  (r) => {
    if (!r) return
    // Beside the text, from whichever scene the drawer shows: in a view of several scenes it
    // follows the scroll, not the scene loaded first.
    if (r.kind === 'beside') {
      // A phone has no pane: the take opens in place of the scene's text instead.
      if (phoneNow()) {
        if (!props.scope && loadedId.value !== r.scene) void desk.open(r.scene)
        void altStore.open(r.scene, r.alternative)
        return
      }
      setPin({ kind: 'alternative', scene: r.scene, alternative: r.alternative })
      return
    }
    if (r.kind === 'compare') void compareAlternatives(r.scene, r.alternative)
  },
)
// The note left after the last sprint on this scene, until the writer dismisses it.
const sprintNotes = useSprintStore()
const noteGone = ref<string[]>([])
const lastNote = computed(() => {
  const n = loadedId.value ? sprintNotes.noteFor(loadedId.value) : null
  return n && !noteGone.value.includes(n.at) ? n : null
})
// You › Progress opens the scene where the last sprint stopped with ?sprint=1: one starts there,
// unless one is already running.
watch(
  () => [route.query.sprint, loadedId.value] as const,
  ([go, id]) => {
    if (go !== '1' || !id) return
    if (!sprintNotes.run) void sprintNotes.start({}, id)
    const query = { ...route.query }
    delete query.sprint
    void router.replace({ query })
  },
  { immediate: true },
)
/** The open scene's editor, for the authorship dock. */
const sceneEditor = shallowRef<Editor | null>(null)
/** Set when a scene is opened, so its editor takes the caret once ready (not on reloads). */
let focusOnReady = false
// A sprint started on this scene starts in the text: the caret goes back where it was, or to the
// end of the scene when it was never placed, with the last note above it. Not on a touch screen,
// where the keyboard would come up over the page.
watch(
  () => sprintNotes.run?.at,
  async (at, was) => {
    const r = sprintNotes.run
    if (!at || at === was || !r || r.round !== 1 || r.scene !== loadedId.value || touchFirst) return
    await nextTick()
    const ed = sceneEditor.value
    if (!ed || ed.isDestroyed || ed.isFocused) return
    if (ed.state.selection.from <= 1) ed.commands.focus('end')
    else ed.commands.focus()
  },
)
const speller = shallowRef<SpellChecker | null>(null)
const dictionaries = useDictionariesStore()
/**
 * The editor waits for the spellchecker (a few milliseconds) so it is created only once. Until
 * this device's dictionaries are known it does not wait on storage: it starts without one, and
 * starts again if the project's dictionary turns out to be here.
 */
const spellReady = ref(false)
const dictionariesKnown = dictionaries.installed !== null
void (ui.editor.spellcheck && dictionariesKnown ? workspace.spellChecker() : Promise.resolve(null))
  .then((s) => (speller.value = s))
  .finally(() => (spellReady.value = true))
if (ui.editor.spellcheck && !dictionariesKnown)
  void dictionaries.loaded.then(async () => {
    const v = workspace.vault
    if (v && (await dictionaries.has(spellingOf(v.project)))) await restartSpelling()
  })
const body = useEditorText()
/** Bumped to recreate the editor when the text is replaced from outside (restore, reload). */
const editorKey = ref(0)
/**
 * The scene the editor on screen was made for: set when a scene is opened, and not when its
 * first save gives the scene an id (`loadedId` follows that). Made again for the new id, the
 * editor lost its caret and its scroll a second after the writer's first words in a file that
 * came from elsewhere, and their next words went to the top of the scene.
 */
const editorScene = ref<string | null>(null)
/**
 * On a phone, where the writer was in each scene opened this session: the scene they come back to
 * opens where they left it, any other at its top (2026-11-20). Kept only while the app
 * is open.
 */
const scrollOf = new Map<string, number>()
const placeStore = usePlaceStore()
const phoneNow = () => typeof matchMedia === 'function' && matchMedia(PHONE).matches
/** The scroll of the single scene's sheet (not the chapter page's, nor the continuous view's). */
const sceneScroller = ref<HTMLElement>()
/** Notes where the writer is in the scene on screen, before another takes its place. */
function keepScroll() {
  const id = loadedId.value
  const box = sceneScroller.value
  if (id && box && phoneNow()) scrollOf.set(id, box.scrollTop)
}
/** The paragraphs of the scene on screen, as the page lays them out. */
const blocksOf = (box: HTMLElement) =>
  [...(box.querySelector('.ProseMirror')?.children ?? [])] as HTMLElement[]
/**
 * The first scene opened in a book on a phone opens where the writer stopped, on this device or
 * another (stores/place.ts), else on the last sentence: most visits go on writing. Null for any
 * scene after it, and for a text the screen holds whole.
 */
function resumeTop(id: string, box: HTMLElement): number | null {
  if (!placeStore.take()) return null
  const end = box.scrollHeight - box.clientHeight
  const kept = placeStore.place
  const el = kept?.scene === id && kept.block >= 0 ? blocksOf(box)[kept.block] : undefined
  if (el) {
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    return Math.max(0, Math.min(end, top - 72))
  }
  const last = blocksOf(box).at(-1)
  if (!last) return null
  // The last line two thirds down, room to write under it.
  const foot = last.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop
  return Math.max(0, Math.min(end, foot - box.clientHeight * 0.6))
}
/** Keeps the paragraph at the top of the screen with the book, as the page comes to rest. */
function notePlace() {
  const box = sceneScroller.value
  const id = loadedId.value
  if (!box || !id || props.scope) return
  const edge = box.getBoundingClientRect().top + 72
  const blocks = blocksOf(box)
  const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 4
  placeStore.set(id, atEnd ? -1 : blocks.findIndex((b) => b.getBoundingClientRect().bottom > edge))
}
useEventListener(sceneScroller, 'scroll', useDebounceFn(notePlace, 400), { passive: true })
/** A scene just opened on a phone: back where the writer left it, or at its top. */
function placeOpened(id: string | null) {
  const box = sceneScroller.value
  if (!box || !phoneNow()) return
  const top = (id && (scrollOf.get(id) ?? resumeTop(id, box))) || 0
  box.scrollTop = top
  // Again once the text is laid out: the sheet may not have its full height yet.
  requestAnimationFrame(() => {
    if (sceneScroller.value === box) box.scrollTop = top
  })
}
/**
 * Continue asked to go on writing: once the scene is there, the caret goes where the writer stopped.
 * The app's shell lets that open the keyboard (native.keyboard); a browser shows it at the first tap.
 */
watch(
  () => placeStore.writing && !!loadedId.value && !!editor.value && route.query.book !== '1',
  (on) => {
    if (!on) return
    // After the page is laid out and back at its place, which the caret must not move.
    setTimeout(() => {
      if (!placeStore.writing) return
      placeStore.writing = false
      if (locked.value || props.scope || !phoneNow()) return
      const kept = placeStore.place
      editor.value?.focusBlock(kept?.scene === loadedId.value ? kept.block : -1)
    }, 80)
  },
  { flush: 'post' },
)
/**
 * Which way a phone turns from one scene to another: forward when the new one comes later in the
 * book. None off a phone, in a chapter or the whole book, or for a scene not in the book's order.
 */
function turnWay(from: string | null, to: string): 'next' | 'prev' | null {
  const v = workspace.vault
  if (!from || from === to || !v || props.scope || !phoneNow()) return null
  const order = stepOrder(v).map((s) => s.id)
  const a = order.indexOf(from)
  const b = order.indexOf(to)
  if (a < 0 || b < 0) return null
  return b > a ? 'next' : 'prev'
}
/** Settles once the scene turned to has its editor and its place, or soon anyway. */
let turnSettled: (() => void) | null = null
function newPageShown(): Promise<void> {
  turnSettled?.()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(late)
      if (turnSettled === done) turnSettled = null
      resolve()
    }
    const late = setTimeout(done, 400)
    turnSettled = done
  })
}
/** A touch screen: putting the caret in the text there brings up the keyboard. */
const touchFirst =
  typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches
/** Where the writer was in an editor being made again, put back once the new one is ready. */
let keptPlace: { anchor: number; head: number; focused: boolean; scroll: number } | null = null
/**
 * Makes the editor again from the text as it is (a new spelling, live editing turned on or off,
 * a text replaced whole). The writer keeps their place: caret, focus and scroll. Without it the
 * new editor had no focus and sat at the top, so the next keys went nowhere, or to the first line.
 */
function remakeEditor() {
  const ed = editor.value?.editor
  if (ed && !ed.isDestroyed) {
    const { anchor, head } = ed.state.selection
    keptPlace = {
      anchor,
      head,
      focused: ed.view.hasFocus(),
      scroll: pageAxis(ed.view)?.pos ?? 0,
    }
  }
  editorKey.value++
}
/** Where the writer was when Write last closed for another lens, if it showed a scene alone. */
let cameBack = takeSceneLeftAt(workspace.currentId)
onBeforeUnmount(() => {
  const ed = editor.value?.editor
  const id = loadedId.value
  if (props.scope || !id || !workspace.currentId || !ed || ed.isDestroyed) return
  const { anchor, head } = ed.state.selection
  leaveScene(workspace.currentId, {
    scene: id,
    anchor,
    head,
    scroll: pageAxis(ed.view)?.pos ?? 0,
  })
})
/** Puts the writer back where they were in the editor made again (`remakeEditor`). */
function restorePlace(ed: Editor) {
  const p = keptPlace
  keptPlace = null
  if (!p) return
  const max = ed.state.doc.content.size
  const at = (pos: number) => Math.max(0, Math.min(pos, max))
  ed.commands.setTextSelection({ from: at(p.anchor), to: at(p.head) })
  if (p.focused && !locked.value) ed.view.focus()
  const page = pageAxis(ed.view)
  if (!page) return
  page.pos = p.scroll
  // Again once the text is laid out: the sheet may not have its full height yet.
  requestAnimationFrame(() => {
    if (!ed.isDestroyed) page.pos = p.scroll
  })
}
// A scene's shared text is another one once its file was renamed or given another number (the
// rename copies the text): the editor is bound again, to the text the file has now. Without
// this it would go on writing into the old one, which no longer belongs to the book.
const sharedText = computed(() => {
  void workspace.version
  return live.textFor(loadedId.value)?.text ?? null
})
watch(sharedText, async (now, was) => {
  if (!now || !was || now === was) return
  await session.flush()
  remakeEditor()
})
const notices = useNoticesStore()
const settingsAction = useSettingsAction()
/**
 * Says something short to the writer, as a card in the window's bottom right corner. With `fix`,
 * what is missing is set up in Settings: the card opens that place, and stays long enough to.
 */
function say(text: string, fix?: SettingsPlace) {
  if (!fix) return void notices.say(text)
  notices.say({ text, ms: 10_000, action: settingsAction(fix) })
}

const scene = computed<BinderNode | null>(() => {
  void workspace.version
  return (loadedId.value && workspace.vault?.node(loadedId.value)) || null
})
/** The open scene's format when it is a script (Fountain): screenplay or stage play, else ''. */
const scriptFormat = computed(() => {
  const v = workspace.vault
  const n = scene.value
  if (!v || !n || n.kind !== 'scene') return ''
  const f = sceneFormat(n.meta, bookOf(v.project, v.series))
  return isScriptFormat(f) ? f : ''
})
const starred = computed(
  () => !!loadedId.value && bookmarks.has({ kind: 'doc', id: loadedId.value }),
)
function toggleStar() {
  if (loadedId.value) void bookmarks.toggle({ kind: 'doc', id: loadedId.value })
}
const lang = computed(() => workspace.vault?.project.language ?? 'en')
const placeholder = computed(() => {
  // A scene's description is its plan's aim, shown above the text: the text itself starts empty.
  if (scene.value?.kind === 'scene') return t('write.startWriting')
  // A note's description as words to write from, without its Markdown.
  const syn = scene.value?.meta.synopsis
  const words = typeof syn === 'string' ? plainLines(syn) : ''
  return words || t('write.startWriting')
})

/** The newest load asked for, and how many are under way: only the newest shows its scene. */
let loadAsked = 0
let loadsRunning = 0
async function load(id: string | null) {
  // Nothing to do when the scene is the one shown, unless a load of another is still under way:
  // that one would leave the session on its scene while this one stays on screen.
  if (id === loadedId.value && body.value !== null && !loadsRunning) return
  const mine = ++loadAsked
  loadsRunning++
  let loaded: { body: string; recovered: boolean } | null = null
  try {
    if (id) [loaded] = await Promise.all([session.load(id), phoneNow() ? placeStore.ready() : null])
    else await session.flush()
  } finally {
    loadsRunning--
  }
  // A scene asked for since is loading behind this one (the session loads them in turn): the
  // sheet waits for it, and never shows one scene while the session saves into another.
  if (mine !== loadAsked) return
  keptPlace = null
  if (!id || !loaded) {
    loadedId.value = null
    editorScene.value = null
    body.value = null
    return
  }
  const { body: text, recovered } = loaded
  keepScroll()
  const show = () => {
    if (topOf === id) topFrom = sceneScroller.value?.scrollTop ?? 0
    loadedId.value = id
    editorScene.value = id
    workspace.lastScene = id
    shiro.focus = { view: 'write', scene: id }
    body.value = text
    focusOnReady = true
    editorKey.value++
  }
  const way = body.value !== null ? turnWay(loadedId.value, id) : null
  // On a phone the scene turns like a page; the new one is pictured once its editor is ready and
  // placed, so it slides in at the right scroll. Shown at once if a newer scene was asked for.
  if (way)
    turnPage(() => {
      if (mine !== loadAsked) return
      show()
      return newPageShown()
    }, way)
  else show()
  if (recovered) {
    say(t('write.recovered'))
    void session.flush()
  }
}
watch(
  () => props.sceneId,
  (id) => void load(id),
  { immediate: true },
)
// Files the project holds that Shiro could not read are not shown: say so, so none looks lost.
let unreadableShown = 0
watch(
  () => [workspace.vault, workspace.version] as const,
  ([v]) => {
    const n = v?.unreadable.length ?? 0
    if (n && n !== unreadableShown) say(t('write.unreadable', { n }, n))
    unreadableShown = n
  },
  { immediate: true },
)

/**
 * Puts the file's text in the open editor in place, keeping caret, scroll and undo (`history`:
 * the change itself can be undone). The editor is made again only if it is not there yet.
 */
function showText(text: string, opts: { history?: boolean } = {}) {
  body.value = text
  session.rebase(text)
  if (!editor.value?.setText(text, opts)) {
    if (editor.value?.editor?.isDestroyed !== false) remakeEditor()
  }
}

// Outside changes, or Shiro rewriting the text (replace): reload the open scene in place. With
// text not saved yet, an outside change pauses saving and asks which to keep.
async function reloadFromDisk(external: boolean) {
  const id = loadedId.value
  if (!id || !workspace.vault?.node(id) || session.state.value === 'blocked') return
  // A chapter or the book as one text: the continuous view edits, saves and reloads its scenes
  // itself. The scene opened here is never shown or saved, so its text would only be out of date.
  if (props.scope) return
  // Live: the editor follows the shared text itself, keystroke by keystroke.
  if (editor.value?.liveBody() != null) return
  const doc = await workspace.vault.readScene(id)
  if (id !== loadedId.value) return
  // The app's own save coming back (the one under way too, read before it ended), or nothing new.
  if (doc.body === body.value || session.own(doc.body)) return
  if (session.state.value !== 'saved' || session.pending() !== null) {
    if (!external) return
    // Cloud scenes merge on their own when saved; files on this device ask.
    if (isCloud.value) return void session.flush()
    session.pause()
    conflict.value = { theirs: doc.body }
    return
  }
  showText(doc.body)
  if (external) say(t('write.changedOutside'))
}

// ---------------------------------------------------------------- outside changes

/** The file changed outside Shiro while text here waits: the version on disk. */
const conflict = ref<{ theirs: string } | null>(null)
async function keepMine() {
  const v = workspace.vault
  const id = loadedId.value
  const c = conflict.value
  conflict.value = null
  if (!v || !id || !c) return
  // Theirs goes to the snapshots; mine is saved over the file as it stands.
  await v.addSnapshot(id, c.theirs, new Date(), t('write.snapshotName.outside')).catch(() => {})
  await session.resume({ base: c.theirs })
  say(t('write.conflict.keptMine'))
}
async function takeTheirs() {
  const v = workspace.vault
  const id = loadedId.value
  const c = conflict.value
  conflict.value = null
  if (!v || !id || !c) return
  const mine = session.pending() ?? body.value ?? ''
  await v.addSnapshot(id, mine, new Date(), t('write.snapshotName.mine')).catch(() => {})
  await session.discard(c.theirs)
  showText(c.theirs, { history: true })
  say(t('write.conflict.tookTheirs'))
}
/** Compare: the version on disk against the writer's, taking the changes they tick. */
function conflictCompare() {
  const id = loadedId.value
  if (!id) return
  openCompare({
    id: 'conflict',
    scene: id,
    versions: conflictVersions.value,
    base: 'outside',
    current: editorText,
    restore: takeSome,
  })
}
// Once the conflict is settled, its comparison has nothing left to show.
watch(conflict, (c) => {
  if (!c && comparePane.value?.id === 'conflict') comparePane.value = null
})
const conflictVersions = computed<CompareVersion[]>(() =>
  conflict.value
    ? [
        {
          key: 'outside',
          label: t('write.conflict.theirsLabel'),
          at: new Date().toISOString(),
          read: async () => conflict.value?.theirs ?? '',
        },
      ]
    : [],
)
const editorText = async () => session.pending() ?? body.value ?? ''
async function takeSome(text: string) {
  const v = workspace.vault
  const id = loadedId.value
  const c = conflict.value
  conflict.value = null
  if (!v || !id || !c) return
  await v.addSnapshot(id, c.theirs, new Date(), t('write.snapshotName.outside')).catch(() => {})
  showText(text, { history: true })
  session.change(text)
  await session.resume({ base: c.theirs })
  say(t('write.compare.restored'))
}
/** The editor could not hold all of the file: read only, the file untouched. */
const loadFailed = ref<{ expected: number; got: number } | null>(null)
function onLoadFailed(c: { expected: number; got: number }) {
  loadFailed.value = c
  session.block(`Editor holds ${c.got} of ${c.expected} words`)
}
watch(loadedId, () => {
  loadFailed.value = null
  conflict.value = null
})
// Cloud scenes: another writer's or device's changes come in while the scene is open.
let unwatchFile: (() => void) | null = null
watch(
  () => [loadedId.value, workspace.vault] as const,
  ([id, v]) => {
    unwatchFile?.()
    unwatchFile = null
    const path = id ? v?.node(id)?.path : undefined
    if (v?.fs.watchFile && path) unwatchFile = v.fs.watchFile(path, () => void reloadFromDisk(true))
  },
  { immediate: true },
)
onBeforeUnmount(() => unwatchFile?.())
watch(
  () => workspace.externalChange,
  () => reloadFromDisk(true),
)

// The project's spelling changed while Write is open (a co-author, Publish beside the text), or its
// dictionary was just downloaded: the editor starts again on the saved text with the new checker.
// Typing follows the spelling too (Quebec's spacing), so a new spelling restarts it even unchecked.
const spelling = computed(() => {
  void workspace.version
  return workspace.vault ? spellingOf(workspace.vault.project) : null
})
watch(
  () => [workspace.vault, spelling.value, dictionaries.version] as const,
  async ([v, s, kept], [was, before, keptBefore]) => {
    if (!v || v !== was || (s === before && kept === keptBefore)) return
    if (ui.editor.spellcheck || s !== before) await restartSpelling()
  },
)
/** A new checker, and the editor again on the saved text so it checks every word with it. */
async function restartSpelling() {
  const v = workspace.vault
  if (!v) return
  speller.value = ui.editor.spellcheck ? await workspace.spellChecker() : null
  await session.flush()
  const id = loadedId.value
  const saved = id && v.node(id) ? (await v.readScene(id)).body : null
  // What was typed while the file was read is not in it yet: the editor is made again with it.
  if (id === loadedId.value && saved !== null) body.value = session.pending() ?? saved
  remakeEditor()
}

watch(
  () => workspace.textChange,
  () => reloadFromDisk(false),
)

// Opened from search: select the first match.
function onReady(ed: Editor) {
  sceneEditor.value = ed
  void authorship.restore(ed, loadedId.value ? [loadedId.value] : [])
  void revisions.restore(ed, loadedId.value ? [loadedId.value] : [])
  if (marks.length) setAiMarks(ed.view, marks)
  marks = []
  const list = loadedId.value ? shiro.proposalsIn(loadedId.value) : []
  if (list.length) setAiProposals(ed.view, list)
  if (anchors.value.length) setComments(ed.view, anchors.value, comments.active)
  const q = route.query.q
  const found = typeof route.query.find === 'string' && route.query.find
  const opened = focusOnReady
  focusOnReady = false
  // Back from another lens on the scene left there: its caret and its page, not its end.
  const back =
    opened && cameBack?.scene === loadedId.value && !found && !(typeof q === 'string' && q)
      ? cameBack
      : null
  cameBack = null
  // A scene just opened: put the caret in the text, unless something else (the title of a new
  // scene, the Shiro panel) already has focus. Not on a touch screen: the keyboard would come up
  // over a scene the writer may only want to read, and the caret at its end would scroll there.
  // A tap in the text puts the caret where the writer wants it.
  const idle = !document.activeElement || document.activeElement === document.body
  const typeIn = opened && idle && !keepFocus && !locked.value && !(typeof q === 'string' && q)
  // A scene Shiro just numbered is written first, whatever had focus (the menu that made it).
  const first = writeFirst === loadedId.value
  writeFirst = null
  // Turned to the next scene: it opens at its top, the caret at its start, to read on from there.
  const onward = opened && topOf !== null && topOf === loadedId.value
  topOf = null
  if (first && !locked.value) ed.commands.focus('start')
  // Turned onward, the caret goes in without a jump: the sheet glides up to it (toTop).
  else if (typeIn && !found && !touchFirst && !back)
    ed.commands.focus(onward ? 'start' : 'end', { scrollIntoView: !onward })
  if (opened && !back && !found && !(typeof q === 'string' && q)) {
    if (onward) scrollOf.delete(loadedId.value!)
    placeOpened(loadedId.value)
    if (onward) toTop()
  }
  turnSettled?.()
  // The same scene, its editor made again, or Write opened again on it: where the writer was.
  if (back) {
    const { anchor, head, scroll } = back
    // The keys back in the text, as the whole book does: the rail's button had them.
    keptPlace = { anchor, head, scroll, focused: !keepFocus && !locked.value && !touchFirst }
    restorePlace(ed)
  } else if (!opened) restorePlace(ed)
  else keptPlace = null
  reading.ready(ed)
  dictation.ready(ed)
  if (found) return showFound()
  if (typeof q !== 'string' || !q) return
  // The occurrence clicked in find and replace, not the first with the same words; or the marker
  // clicked in the book's list of markers (`mk`: which of those showing these words).
  const qi = Number(route.query.qi ?? 0) || 0
  const mk = typeof route.query.mk === 'string' ? Number(route.query.mk) || 0 : null
  requestAnimationFrame(() => {
    if (mk !== null && editor.value?.selectMarker(q, mk)) return
    const at = findAllInDoc(ed.state, q)[qi]
    if (at) ed.chain().focus().setTextSelection(at).scrollIntoView().run()
    else selectText(ed, q)
  })
  const { q: _q, qi: _qi, mk: _mk, ...rest } = route.query
  void _q
  void _qi
  void _mk
  void router.replace({ query: rest })
}

/**
 * Opened from search across the project (`find`, and `fi`: which occurrence of those words, as it
 * reads): the words are lit where the result showed them, the caret after them.
 */
function showFound() {
  const { find, fi, ...rest } = route.query
  if (typeof find !== 'string' || !find) return
  const nth = Number(fi ?? 0) || 0
  requestAnimationFrame(() => editor.value?.spotText(find, nth))
  void router.replace({ query: rest })
}
// The scene is open already: no editor is made again, so light the words in this one.
watch(
  () => route.query.find,
  (find) => {
    const ed = editor.value?.editor
    if (typeof find !== 'string' || !find || props.scope || !ed || ed.isDestroyed) return
    if (loadedId.value === props.sceneId) showFound()
  },
)

function onChange(md: string) {
  body.value = md
  session.change(md)
  typing()
}

// ---------------------------------------------------------------- Shiro

/** Passages Shiro just wrote, underlined once the reloaded editor is ready. */
let marks: string[] = []
shiro.attach({
  scene: () => (props.scope ? (continuous.value?.current ?? null) : loadedId.value),
  holds: (id) => !!props.scope && !!continuous.value?.ids.includes(id),
  flush: flushAll,
  async reload(added, scene) {
    if (props.scope) {
      // Only the scene Shiro changed: the page stays where the writer is reading.
      if (!(scene && (await continuous.value?.reloadScene(scene)))) await continuous.value?.reload()
      return
    }
    const id = loadedId.value
    const v = workspace.vault
    if (!id || !v?.node(id)) return
    // The file once it holds what the writer typed and had not saved: shown the file as it was,
    // the editor lost those words until the next reload (see the session's `settled`).
    const text = await session.settled()
    if (id !== loadedId.value) return
    marks = added
    if (text !== null) showText(text, { history: true })
    // In place, the editor is ready already: underline what Shiro wrote now.
    const ed = editor.value?.editor
    if (ed && !ed.isDestroyed && marks.length) {
      setAiMarks(ed.view, marks)
      marks = []
    }
  },
})
onBeforeUnmount(() => shiro.attach(null))

const continuous = ref<InstanceType<typeof ContinuousView>>()
/** Saves what is typed, in the scene or in the continuous view. */
async function flushAll() {
  await session.flush()
  await continuous.value?.flush()
}
// Into the continuous view: save the scene first. Back to one scene: save the view, then read
// the scene again, which the view may have changed.
watch(
  () => props.scope,
  async (scope, old) => {
    if (scope && !old) await session.flush()
    else if (!scope && old) {
      await continuous.value?.flush()
      loadedId.value = null
      body.value = null
      await load(props.sceneId)
    }
  },
)
/** The scene the caret is in, in the continuous view. */
const continuousCurrent = ref<string | null>(null)
/** In a view of several scenes, the scene on screen once the caret is scrolled out of sight. */
const continuousViewing = ref<string | null>(null)

const locked = computed(() => shiro.isLocked(loadedId.value))
/**
 * What Shiro sees of this scene or note: always, when asked, or never. It reads the version too:
 * a change of front matter keeps the same node, which `scene` alone would not notice.
 */
const sees = computed(() => {
  void workspace.version
  return shiroSees(scene.value ?? undefined)
})
/** The writer hid this scene from Shiro: no AI in it, and no context or agent reads it. */
const hidden = computed(() => sees.value === 'never')
async function setSees(s: ShiroSees) {
  const id = loadedId.value
  if (!id || s === sees.value) return
  await session.flush()
  await workspace.setShiroSees(id, s)
  say(t(`sees.said.${s}`))
}
// In a shared project, the writer's role here: viewers read, commenters comment, editors suggest.
const role = useProjectRole()
// Read from the loaded scene, not `scene`, so it changes only when the scene or the role does.
const can = computed(() =>
  role.can(loadedId.value ? workspace.vault?.node(loadedId.value)?.path : null),
)
const bookLocked = computed(() => !!shiro.locks.book)

// What outside agents made or changed here since the writer last looked (agentNews): a strip under
// the scene's title, or atop the whole book for the scene on screen. The scene open is the one the
// writer watches, so what an agent changes there as they look is not news afterwards.
const agentNews = useAgentNewsStore()
const bookNewsScene = computed(() => {
  if (!props.scope) return null
  const id = continuousViewing.value ?? continuousCurrent.value
  return id && agentNews.of(id) ? id : null
})
watch(
  () => (props.scope ? (continuousViewing.value ?? continuousCurrent.value) : loadedId.value),
  (id) => (agentNews.watching = id),
  { immediate: true },
)
onBeforeUnmount(() => (agentNews.watching = null))
// A notice's Read beside or Compare, once Write is open (on the scene, for Compare).
let askDone = 0
watch(
  () => [agentNews.ask, loadedId.value] as const,
  ([a, id]) => {
    if (!a || a.n === askDone) return
    if (a.kind === 'beside') {
      askDone = a.n
      altStore.ask('beside', a.scene, a.alternative)
    } else if (!props.scope && id === a.scene) {
      askDone = a.n
      altStore.ask('compare', a.scene, a.alternative)
    }
  },
  { immediate: true },
)
async function toggleLock() {
  const id = loadedId.value
  if (!id) return
  await session.flush()
  if (bookLocked.value) await shiro.lock('book', false)
  else await shiro.lock(id, !locked.value)
}

function onView(v: { selection: string; before: string }) {
  if (!loadedId.value) return
  // In a scene hidden from Shiro, Shiro knows where the writer is, never what they selected.
  shiro.focus = {
    view: 'write',
    scene: loadedId.value,
    ...(v.selection && !hidden.value ? { selection: v.selection } : {}),
    ...(v.before && !hidden.value ? { cursorBefore: v.before } : {}),
  }
}
// Proposals in Manual show in the text as tracked changes.
watch(
  () => (loadedId.value ? shiro.proposalsIn(loadedId.value) : []),
  (list) => editor.value?.proposals(list),
)
function onShiro() {
  // The selection goes with the question, as a quote above the message box.
  shiro.quoteSelection()
  ui.run('ask-shiro')
}
// Comments: open ones are highlighted in the text, beside it in the margin, and in the panel.
const anchors = computed(() =>
  comments
    .forDoc(loadedId.value)
    .filter((c) => !c.resolved && c.quote)
    .map((c) => ({ id: c.id, quote: c.quote, ...(c.pos !== undefined ? { from: c.pos } : {}) }))
    // The passage of a comment being written, while it is written.
    .concat(loadedId.value ? comments.draftAnchors([loadedId.value]) : []),
)
watch([anchors, () => comments.active], ([list, active]) => editor.value?.comments(list, active))
// A quote clicked in the panel: show the passage.
watch(
  () => comments.active,
  async (id) => {
    const c = id ? comments.list.find((x) => x.id === id) : null
    if (!c || c.doc !== loadedId.value || !c.quote) return
    await nextTick()
    editor.value?.revealComment(c.quote, c.id)
  },
)
function onComment(quote: string, suggest = false, pos?: number) {
  if (!loadedId.value || !quote.trim()) return
  comments.start(loadedId.value, quote, suggest, pos)
}
// Record a fact… on a selection (docs/analysis 7.4).
const recording = ref(false)
const factQuote = ref('')
function onFact(quote: string) {
  if (!loadedId.value || !quote.trim()) return
  factQuote.value = quote.trim()
  recording.value = true
}
// Mark as… (docs/analysis 14.1); marks show as underlines, hidden in Focus mode.
const marking = ref(false)
const markQuote = ref('')
function onMark(quote: string) {
  if (!loadedId.value || !quote.trim()) return
  markQuote.value = quote.trim()
  marking.value = true
}
const markAnchors = computed<StoryMarkAnchor[]>(() => {
  const id = loadedId.value
  const d = story.data
  if (!id || !d || ui.focus) return []
  const lang = langOf(locale.value)
  return marksIn(d.readings(id)).flatMap((m) => {
    const k = story.markKinds.find((x) => x.id === m.kind)
    return k
      ? [{ id: m.id, quote: m.quote, label: markName(k, lang), color: markColor(k), line: k.line }]
      : []
  })
})
function onOpenComment(id: string) {
  comments.active = id
  // Beside the text, the thread opens in the margin; the panel opens only where there is none.
  if (!comments.inMargin(loadedId.value)) comments.open = true
}
function onProposal(id: string) {
  ui.shiroOpen = true
  const turn = id.split(':')[0]
  void nextTick(() =>
    document.querySelector(`[data-turn="${turn}"]`)?.scrollIntoView({ block: 'nearest' }),
  )
}

/** The chapter whose page shows, when Write's address is a chapter (`scope=chapter:<id>`). */
// Renamed, moved or renumbered, the chapter's folder has a new id before the address follows it
// (useWriteViewHost): the page and its outline stay as they are meanwhile.
let shownChapter: BinderNode | null = null
const chapterId = computed(() => {
  void workspace.version
  const s = props.scope
  const v = workspace.vault
  if (!s?.startsWith('chapter:') || !v) return (shownChapter = null)
  const n = v.node(s.slice('chapter:'.length))
  if (n?.kind === 'folder') shownChapter = n
  else if (!shownChapter || v.node(shownChapter.id) !== shownChapter) shownChapter = null
  return shownChapter?.id ?? null
})
/** When the page is a part's (Vault.isPart): it has a page of its own, and the panel covers it. */
const partId = computed(() => {
  void workspace.version
  const id = chapterId.value
  const v = workspace.vault
  return id && v?.isPart(v.node(id)) ? id : null
})
/** The part's name and scenes, for the panel beside its page. */
const partView = computed(() => {
  void workspace.version
  const v = workspace.vault
  const n = partId.value ? v?.node(partId.value) : undefined
  return v && n ? { title: n.title, ids: v.scenes(n).map((s) => s.id) } : null
})
/** The chapter page's words, for the line at the foot of the sheet. */
const chapterWords = computed(() => {
  void workspace.version
  return chapterId.value ? (workspace.vault?.node(chapterId.value)?.words ?? 0) : null
})
/** A chapter's page; with Cmd or Ctrl, in a new tab. */
function openChapter(id: string, newTab = false) {
  const scope = `chapter:${id}` as const
  if (newTab) {
    void desk.open(tabKey({ kind: 'text', scope }), { newTab: true })
    return
  }
  const { scene: _c, at: _a, ...rest } = route.query
  void [_c, _a]
  void router.push({ query: { ...rest, scope } })
}
/** The chapter as one text: the whole book, at its first scene. */
function readChapter(first: string) {
  const { at: _a, ...rest } = route.query
  void _a
  void router.push({ query: { ...rest, scope: 'book', scene: first } })
}
// Worked out again after every save: the same list as long as the book's shape, titles and
// word counts are the same, so the outline is not drawn again for a save that changed none.
const keptChapters = kept<OutlineChapter[]>()
const chapters = computed<OutlineChapter[]>(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return keptChapters([])
  // The book's shape (Vault.outline), in reading order: its chapters, those of a part marked with
  // it, and the scenes outside any chapter where they sit, each run of them a group of its own with
  // no chapter row. An empty part is a group with no scene, so its name still shows.
  const out: OutlineChapter[] = []
  let run: OutlineChapter | null = null
  const loose = (folder: BinderNode, s: BinderNode, part?: OutlineChapter['part']) => {
    if (!run) {
      run = {
        key: `loose:${s.id}`,
        id: folder.id,
        title: folder.title,
        scenes: [],
        ...(part ? { part } : {}),
        loose: true,
      }
      out.push(run)
    }
    run.scenes.push(tick(s))
  }
  const chapter = (c: BinderNode, part?: OutlineChapter['part']) => {
    run = null
    out.push({
      key: c.id,
      id: c.id,
      title: c.title,
      scenes: v.scenes(c).map(tick),
      ...(part ? { part } : {}),
    })
  }
  for (const item of v.outline().items) {
    if (item.kind === 'scene') loose(v.manuscript, item.node)
    else if (item.kind === 'chapter') chapter(item.node)
    else {
      run = null
      const { node, items } = item.part
      const part = { id: node.id, title: node.title }
      if (!items.length)
        out.push({
          key: `empty:${node.id}`,
          id: node.id,
          title: node.title,
          scenes: [],
          part,
          loose: true,
        })
      for (const x of items) {
        if (x.kind === 'scene') loose(node, x.node, part)
        else chapter(x.node, part)
      }
      run = null
    }
  }
  return keptChapters(out)
})
/**
 * Kinds of special block the project's files use, offered in the slash menu with Shiro's own.
 * Asked again after every save: only a text that changed is read again (each one's kinds are
 * kept with the text they were found in), where every scene of the book was read each time.
 */
const kindsIn = new Map<string, { body: string; kinds: string[] }>()
const keptKinds = kept<string[]>()
const blockKinds = computed(() => {
  void workspace.version
  const v = workspace.vault
  const kinds = new Set<string>()
  const here = new Set<string>()
  for (const n of v?.documents() ?? []) {
    const body = v!.bodyOf(n.id)
    here.add(n.id)
    let found = kindsIn.get(n.id)
    if (found?.body !== body) {
      found = {
        body,
        kinds: [...body.matchAll(/^>\s*\[!([a-z][\w-]{0,31})\]/gim)].map((m) =>
          m[1]!.toLowerCase(),
        ),
      }
      kindsIn.set(n.id, found)
    }
    for (const k of found.kinds) kinds.add(k)
  }
  for (const id of [...kindsIn.keys()]) if (!here.has(id)) kindsIn.delete(id)
  return keptKinds([...kinds].sort())
})
/** Scenes in the book, for the compact scene picker where the outline does not show. */
function tick(s: BinderNode) {
  return { id: s.id, title: s.title || t('write.untitled'), words: s.words }
}

/** A leaf Shiro makes that the writer asked for (useBookPages): lit in the outline. */
const leafOn = ref<string | null>(null)
let leafAt = 0
/**
 * The scene turned to with Next (the stepper under the scene, or the next scene keys): it opens
 * scrolled all the way up, not where the caret would put it. Previous keeps the usual place
 * (2026-12-03). The way up is a glide, not a jump, unless motion is reduced
 * (2026-12-05).
 */
let topOf: string | null = null
/** Where the sheet was when that scene took the place of the one before. */
let topFrom = 0
function toTop() {
  const box = sceneScroller.value
  if (!box) return
  // Between the two texts the sheet is empty for a moment, and the browser may take it to its top
  // at once: it glides from where the writer was. (A phone turns the page instead.)
  if (!stillMotion() && !phoneNow() && box.scrollTop < topFrom) box.scrollTop = topFrom
  // Once the text is laid out: the sheet may not have its full height before.
  requestAnimationFrame(() => {
    if (sceneScroller.value !== box || box.scrollTop === 0) return
    box.scrollTo({ top: 0, behavior: stillMotion() ? 'auto' : 'smooth' })
  })
}
/**
 * Opens a scene from the stepper or the keys: forward in the book, it opens at its top. The
 * stepper says which way it goes; the keys are worked out from the book's order (stepOrder).
 */
function stepTo(id: string, forward?: boolean) {
  const v = workspace.vault
  const here = loadedId.value
  if (!props.scope && v && here && id !== here) {
    if (forward === undefined) {
      const order = stepOrder(v).map((s) => s.id)
      const a = order.indexOf(here)
      const b = order.indexOf(id)
      forward = a >= 0 && b > a
    }
    topOf = forward ? id : null
  }
  openScene(id)
}
function openScene(id: string) {
  leafOn.value = null
  // In the continuous view, a scene in view is scrolled to; others open as Write shows scenes.
  if (props.scope && continuous.value && ids(props.scope).includes(id)) {
    continuous.value.showScene(id)
    return
  }
  void router.push({ query: writeView.follow(route.query, id) })
}
// Go there and Follow on a face in the bar (PresenceStack): the scene, scrolled to in the whole
// book (off the title page), else opened as the outline opens it.
const presence = usePresenceStore()
let goDone = presence.goAsk?.n ?? 0
watch(
  () => presence.goAsk,
  (a) => {
    if (!a || a.n === goDone) return
    goDone = a.n
    leafOn.value = null
    if (props.scope && continuous.value && ids(props.scope).includes(a.scene))
      return continuous.value.goToScene(a.scene)
    openScene(a.scene)
  },
)
/** The whole book's title page: scrolled to in the whole book, else the whole book opens on it. */
const titleInView = ref(false)
function openTitle() {
  leafOn.value = null
  if (props.scope === 'book' && continuous.value) {
    continuous.value.showTitle()
    return
  }
  const { scope: _s, scene: _c, at: _a, ...rest } = route.query
  void [_s, _c, _a]
  void router.push({ query: { ...rest, scope: 'book', at: 'title' } })
}
/**
 * A page before or after the story, asked by the outline, its New or its menus (useBookPages):
 * one the writer writes opens as a scene does; a leaf Shiro makes (the cover, a made page) is
 * scrolled to in the whole book, which opens first when another view shows.
 */
watch(pageAsk, async (ask) => {
  if (!ask) return
  if (ask.as === 'scene') {
    leafOn.value = null
    await nextTick()
    if (!(props.scope === 'book' && continuous.value)) return openScene(ask.id)
    // A page just made or switched on: the whole book takes it in first, then goes to it.
    for (let i = 0; i < 20; i++) {
      if (document.querySelector(`section.scene-section[data-scene="${CSS.escape(ask.id)}"]`))
        return openScene(ask.id)
      await new Promise((r) => setTimeout(r, 100))
    }
    return openScene(ask.id)
  }
  if (!(props.scope === 'book' && continuous.value)) openTitle()
  leafOn.value = ask.id
  leafAt = Date.now()
  // The whole book may still be opening, or the page just made: tried until it shows.
  for (let i = 0; i < 20; i++) {
    await nextTick()
    if (continuous.value?.showPage(ask.id)) return
    await new Promise((r) => setTimeout(r, 100))
  }
})
/** The outline's current page: a page the writer writes when it is the scene shown, else a leaf. */
const pageOn = computed(() => {
  void workspace.version
  const v = workspace.vault
  const shown = props.scope ? (titleInView.value ? null : shownScene.value) : loadedId.value
  if (props.scope === 'book' && leafOn.value) return leafOn.value
  return shown && v?.isMatter(shown) ? shown : null
})
/** The title page's row is lit while it shows, unless a leaf the writer asked for is. */
const titleLit = computed(
  () => !chapterId.value && props.scope === 'book' && titleInView.value && !leafOn.value,
)
/** One scene on the sheet, leaving the continuous view, whatever Write's view. */
function openAlone(id: string) {
  void router.push({ query: writeView.alone(route.query, id) })
}
/** The scenes a continuous view holds, as far as the outline needs to know. */
function ids(scope: Scope): string[] {
  const v = workspace.vault
  if (!v) return []
  if (scope === 'book')
    return [
      ...v.scenes().map((s) => s.id),
      // The pages the writer writes before and after the story are in the whole book's text.
      ...[...bookPages(v).front, ...bookPages(v).back]
        .filter((p) => !p.made && !p.off)
        .flatMap((p) => (p.node.kind === 'folder' ? v.scenes(p.node) : [p.node]))
        .map((s) => s.id),
    ]
  if (scope.startsWith('chapter:')) {
    const f = v.node(scope.slice('chapter:'.length))
    return f?.kind === 'folder' ? v.scenes(f).map((s) => s.id) : []
  }
  return []
}

// ---------------------------------------------------------------- title

const title = ref('')
/**
 * The name Shiro gave the open scene (`auto_title`, docs/specs/2026-11-22-scene-names.md): the
 * title field shows it faint, as its placeholder, so typing there names the scene.
 */
const autoTitle = computed(() => {
  void workspace.version
  const v = workspace.vault
  const n = scene.value
  return v && n && v.sceneNaming(n) ? n.title : ''
})
watch(
  () => [scene.value?.title, autoTitle.value] as const,
  ([v, auto]) => (title.value = auto ? '' : (v ?? '')),
  { immediate: true },
)
/** A title longer than its line fades at the edge instead of cropping a letter (title-fade.ts). */
type Faded = HTMLInputElement & { titleFade?: ReturnType<typeof titleFade> }
const vTitleFade: Directive<Faded> = {
  mounted: (el) => (el.titleFade = titleFade(el)),
  updated: (el) => el.titleFade?.refresh(),
  unmounted: (el) => el.titleFade?.stop(),
}
/** The title types with the same quotes, dashes and French spaces as the text. */
function titleInput(e: Event) {
  const el = e.target as HTMLInputElement
  if (!ui.editor.typography || (e as InputEvent).inputType !== 'insertText') return
  const at = el.selectionStart ?? el.value.length
  const hit = applyRules(
    el.value.slice(0, at),
    typographyRules(lang.value, {
      dashes: ui.editor.dashes,
      spelling: spelling.value ?? undefined,
    }),
  )
  if (!hit) return
  const before = el.value.slice(0, hit.from) + hit.text
  title.value = before + el.value.slice(at)
  void nextTick(() => el.setSelectionRange(before.length, before.length))
}
async function commitTitle() {
  const v = workspace.vault
  const id = loadedId.value
  const raw = title.value.trim()
  const next = ui.editor.typography
    ? fixTypographyText(raw, lang.value, {
        dashes: ui.editor.dashes,
        spelling: spelling.value ?? undefined,
      })
    : raw
  if (!v || !id || !next || next === scene.value?.title) {
    title.value = autoTitle.value ? '' : (scene.value?.title ?? '')
    return
  }
  await session.flush()
  await workspace.renameDoc(loadedId.value!, next)
}
/** A scene renamed from its header in the whole book, with the text's quotes and dashes. */
async function renameFromBook(id: string, raw: string) {
  const v = workspace.vault
  const n = v?.node(id)
  const next = ui.editor.typography
    ? fixTypographyText(raw.trim(), lang.value, {
        dashes: ui.editor.dashes,
        spelling: spelling.value ?? undefined,
      })
    : raw.trim()
  if (!v || !n || !next || next === n.title) return
  await continuous.value?.flush()
  await workspace.renameDoc(id, next)
}
const editor = ref<InstanceType<typeof SceneEditor>>()

// ---------------------------------------------------------------- moments and headings (moments.ts)

// The outline lists the open scene's moments and headings under it. The editor says when they may
// have changed; the list is read from it then, so it follows the text as it is typed.
const marksVersion = ref(0)
// The scene the outline lights: the one the caret is in, none while the book's title page is.
const outlineScene = computed(() =>
  props.scope ? (titleInView.value ? null : shownScene.value) : loadedId.value,
)
// Read again a moment after each key: the same list as long as the moments and headings are
// the same, so the outline is drawn again only when one of them changed.
const keptMarks = kept<{ kind: 'moment' | 'heading'; title: string; level: number }[]>()
const outlineMarks = computed(() => {
  void marksVersion.value
  const id = outlineScene.value
  if (!id) return keptMarks([])
  return keptMarks(
    ((props.scope ? continuous.value?.sceneMarks(id) : editor.value?.sceneMarks(null)) ?? []).map(
      ({ kind, title, level }) => ({ kind, title, level }),
    ),
  )
})
// The one the writer is at is lit among them, as the scene is: the caret's while it shows, else the
// one across the reading line, so it follows the text as it is scrolled.
const outlineMarkOn = ref(-1)
let markFrame = 0
function lookMark() {
  if (markFrame || typeof requestAnimationFrame !== 'function') return
  markFrame = requestAnimationFrame(() => {
    markFrame = 0
    const id = outlineScene.value
    outlineMarkOn.value = !id
      ? -1
      : props.scope
        ? (continuous.value?.markOn(id) ?? -1)
        : (editor.value?.markOn(null) ?? -1)
  })
}
onBeforeUnmount(() => markFrame && cancelAnimationFrame(markFrame))
function showOutlineMark(index: number) {
  const id = outlineScene.value
  if (!id) return
  if (props.scope) continuous.value?.showMark(id, index)
  else editor.value?.showMark(null, index)
}
/** Moves a moment with its text; `from` and `to` count moments only. */
function moveOutlineMoment(from: number, to: number) {
  const id = outlineScene.value
  if (!id) return false
  return props.scope
    ? (continuous.value?.moveMoment(id, from, to) ?? false)
    : (editor.value?.moveMoment(null, from, to) ?? false)
}
watch([markAnchors, editor], ([list]) => editor.value?.storyMarks(list), { immediate: true })

// ---------------------------------------------------------------- read aloud

/** The scenes of the open scene's chapter, in order; loose scenes count as one chapter. */
function chapterOf(id: string | null) {
  const v = workspace.vault
  const parent = id ? v?.parentOf(id) : undefined
  if (!v || !id || !parent) return { title: '', scenes: id ? [id] : [] }
  const scenes =
    parent.id === v.manuscript.id
      ? parent.children.filter((c) => c.kind === 'scene')
      : v.scenes(parent)
  return { title: parent.title, scenes: scenes.map((c) => c.id) }
}
// In the continuous view the scenes are already one text: reading runs on through them.
const reading = useReadAloud({
  editor: () => (props.scope ? continuous.value?.editor : editor.value?.editor),
  lang: () => lang.value,
  scene: () => (props.scope ? (continuous.value?.current ?? null) : loadedId.value),
  first: () => (props.scope ? null : (chapterOf(loadedId.value).scenes[0] ?? null)),
  next() {
    if (props.scope) return null
    const { scenes } = chapterOf(loadedId.value)
    return scenes[scenes.indexOf(loadedId.value!) + 1] ?? null
  },
  bookFirst: () => (props.scope ? null : (workspace.vault?.scenes()[0]?.id ?? null)),
  bookNext() {
    const all = workspace.vault?.scenes().map((s) => s.id) ?? []
    const i = all.indexOf(loadedId.value ?? '')
    return i >= 0 ? (all[i + 1] ?? null) : null
  },
  open: openScene,
  book: () => workspace.vault?.project.title ?? '',
  title: () => scene.value?.title || t('write.untitled'),
  after(kind) {
    const v = workspace.vault
    if (props.scope || !v) return []
    const ids = kind === 'book' ? v.scenes().map((s) => s.id) : chapterOf(loadedId.value).scenes
    // An hour or two of reading: what comes after is taken up when the app is next on screen.
    let words = 0
    const out: { id: string; title: string; paragraphs: string[] }[] = []
    for (const id of ids.slice(ids.indexOf(loadedId.value ?? '') + 1)) {
      const body = v.bodyOf(id) ?? ''
      words += v.node(id)?.words ?? 0
      if (words > 20_000) break
      out.push({
        id,
        title: v.node(id)?.title || t('write.untitled'),
        paragraphs: plainProse(body).split(/\n+/),
      })
    }
    return out
  },
  say,
  noVoice: (l) => {
    const name = languageName(l, locale.value)
    return t('read.noVoice', { lang: /^(fr|es)/.test(locale.value) ? name.toLowerCase() : name })
  },
  mac: platform.mac,
})

// ---------------------------------------------------------------- dictation

const dictation = useDictation({
  editor: () => (props.scope ? continuous.value?.editor : editor.value?.editor),
  lang: () => lang.value,
  // Dictation types into the text: not for a role that may only read, comment or suggest.
  locked: () => locked.value || can.value !== 'edit',
  speller: () => speller.value,
  // A speech model to download, or a recogniser to choose: the card that does it is one click away.
  say: (text, e) => say(text, DICTATION_FIX[e]),
  message: (e) => t(`dictate.error.${e}`),
})
/** The voice reading the text would be heard by the microphone: one or the other. */
async function toggleDictation() {
  if (dictation.state.value !== 'idle') return void dictation.stop()
  reading.stop()
  // Asking a browser for its recogniser can crash the page where it lacks one: save first.
  await flushAll()
  void dictation.start()
}
async function tidyDictation() {
  if (!(await dictation.selectDictated())) return
  ;(props.scope ? continuous.value : editor.value)?.rewrite(TIDY_ACTION)
}

// ---------------------------------------------------------------- make it easier to read

const EASIER_ACTION = 'com.meetshiro.core/easier'
/** Shiro may rewrite here: on, and the scene neither locked, hidden from it, nor read only. */
const canRewrite = computed(
  () => !ai.toolsOff && !locked.value && !hidden.value && can.value === 'edit',
)
/**
 * A hard sentence of the prose report, made easier to read: it is selected, and Shiro's rewrite
 * waits on it as a tracked change, like any Rewrite action. Accepted, the report reads it again.
 */
async function easier(f: ProseFinding) {
  const ed = props.scope ? continuous.value?.editor : editor.value?.editor
  if (!ed || f.from >= f.to || f.to > ed.state.doc.content.size) return
  ed.chain().focus().setTextSelection({ from: f.from, to: f.to }).run()
  // In a view of several scenes the caret's scene follows the selection first.
  await nextTick()
  ;(props.scope ? continuous.value : editor.value)?.rewrite(EASIER_ACTION)
}
watch(
  () => reading.state.value,
  (s) => s !== 'idle' && void dictation.close(),
)

const readingWhere = computed(() => {
  if (reading.scope.value === 'selection') return t('read.selection')
  if (reading.scope.value === 'scene') return t('read.scene')
  if (reading.scope.value === 'book') {
    void workspace.version
    const all = workspace.vault?.scenes() ?? []
    return t('read.inBook', {
      n: all.findIndex((s) => s.id === loadedId.value) + 1,
      total: all.length,
    })
  }
  void workspace.version
  const { title, scenes } = chapterOf(loadedId.value)
  return t('read.inChapter', {
    chapter: title,
    n: scenes.indexOf(loadedId.value ?? '') + 1,
    total: scenes.length,
  })
})

const references = useReferences(() => loadedId.value)
const citing = ref(false)
function insertCitation(text: string) {
  const ed = props.scope ? continuous.value?.editor : editor.value?.editor
  if (!ed) return
  const at = ed.state.selection.from
  const before = ed.state.doc.textBetween(Math.max(0, at - 1), at)
  ed.chain()
    .focus()
    .insertContent(before && !/\s/.test(before) ? ` ${text}` : text)
    .run()
}
const linkNames = useLinks().signature
// Names and sources can change in World or Research while the scene stays open.
watch([() => workspace.worldVersion, linkNames], () => editor.value?.refresh())
function titleKey(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === 'ArrowDown') {
    e.preventDefault()
    void commitTitle()
    editor.value?.focus('start')
    // At once, not a frame later: the next letter would go into the title.
    editor.value?.editor?.view.focus()
  }
}

// ---------------------------------------------------------------- new scene

/** Set while a new scene's title takes focus, so the menu does not pull focus back. */
let keepFocus = false
/** A new scene Shiro numbered, whose text takes the caret once it opens (`openNew`). */
let writeFirst: string | null = null
function onMenuClosed(e: Event) {
  if (keepFocus) e.preventDefault()
}
// Templates (docs/templates): a new scene from a scene template, and Save as template.
const templates = useTemplatesStore()
const structures = useStructuresStore()
const savingTemplate = ref(false)
/** What Save as template can keep of the scene's metadata, for its checklist. */
const templateKeeps = computed(() => {
  const v = workspace.vault
  const n = scene.value
  if (!v || n?.kind !== 'scene') return []
  // A scene structure shows by its name, as the scene's details show it.
  const named = structures.scenes
  return sceneKeeps({ meta: n.meta, fields: fieldsOf(v) }).map((k) =>
    k.key === 'scene_structure'
      ? { ...k, value: named.find((x) => x.id === k.value)?.name ?? k.value }
      : k,
  )
})
const templateSource = (name: string, description: string, keep: readonly string[] = []) => {
  const v = workspace.vault
  const n = scene.value
  return coreTemplateSource({
    kind: n?.kind === 'note' ? 'note' : 'scene',
    name,
    description,
    body: n ? (v?.bodyOf(n.id) ?? '') : '',
    ...(v && n?.kind === 'scene'
      ? { scene: { meta: n.meta, fields: fieldsOf(v), keep: keep as SceneKeep[] } }
      : {}),
  })
}
/** Saves the text first, so the template is made from what is on the page. */
async function saveAsTemplate() {
  await flushAll()
  savingTemplate.value = true
}
function savedTemplate(where: 'project' | 'library', name: string) {
  say(t(`templates.save.saved.${where}`, { name }))
}

/**
 * A new scene after this one (or after `after`, in the continuous view), from a template. With no
 * scene to follow, it goes at the end of `into` (a chapter), else of the first chapter.
 */
const { newScene: makeScene } = useNewScene()
/** New scene from a template's two groups, for the folder the new scene goes in. */
const sceneTemplateGroups = computed(() => {
  void workspace.version
  const v = workspace.vault
  const id = loadedId.value
  const parent = id && v?.node(id)?.kind === 'scene' ? v.parentOf(id) : undefined
  return templates.sceneGroups(parent?.id ?? v?.outline().chapters[0]?.id)
})
async function newScene(after?: string, template?: AvailableTemplate<TextTemplate>, into?: string) {
  const v = workspace.vault
  if (!v) return
  keepFocus = true
  await flushAll()
  let parentId: string
  let index: number | undefined
  // A note open in Write: the new scene goes to the manuscript, not to Notes.
  const anchorId = after ?? loadedId.value
  const anchor = anchorId && v.node(anchorId)?.kind === 'scene' ? anchorId : null
  const current = anchor ? v.parentOf(anchor) : undefined
  if (current && anchor) {
    parentId = current.id
    index = current.children.findIndex((c) => c.id === anchor) + 1
  } else if (into && v.node(into)?.kind === 'folder') {
    parentId = into
  } else {
    const firstChapter = v.outline().chapters[0]
    parentId =
      firstChapter?.id ??
      (await v.createFolder(v.manuscript.id, v.chapterTitle(1), undefined, { auto: true })).id
  }
  // The template picked, else the folder's or the book's default (docs/templates/README.md,
  // “Defaults”): its text and the scene's metadata, read against this book, over the Fields
  // defaults.
  const node = await makeScene(parentId, { index, template: template ?? null })
  if (node) await showNew(node.id)
}
/**
 * Shows a scene just made: in the continuous view with the caret at its start, or its header
 * selected when it is to be named first (docs/specs/2026-11-22-scene-names.md); else alone.
 */
async function showNew(id: string) {
  if (props.scope && continuous.value) {
    const n = workspace.vault?.node(id)
    continuous.value.expect(id, { title: !!n && workspace.vault!.sceneNaming(n) === 'title' })
    workspace.touch()
    keepFocus = false
    return
  }
  await openNew(id)
}
/**
 * Splits a scene in two: `head` stays, `tail` goes to a new scene right after it, which takes its
 * metadata, the comments on the moved text and its place in collections. A snapshot comes first.
 */
async function split(head: string, tail: string, at?: string, fromBreak = false) {
  const v = workspace.vault
  const id = at ?? loadedId.value
  const n = id ? v?.node(id) : undefined
  if (!v || !n || n.kind === 'folder') return
  if (shiro.isLocked(n.id)) return say(t('write.restructureLocked'))
  keepFocus = true
  await flushAll()
  await authorship.settled()
  const inBook = await wordsIn(t, lang.value)
  const made = await splitScene(v, n.id, head, tail, {
    title: inBook('write.splitTitle', { title: n.title || inBook('write.untitled') }),
    snapshot: t('write.beforeSplit'),
  })
  await authorship.carry([n.id], [n.id, made.id])
  await revisions.carry([n.id], [n.id, made.id])
  void comments.load()
  await showNew(made.id)
  if (fromBreak) await offerUnbreak(n.id)
}
/**
 * A scene made from a typed break (`***`): a notice says so, with Undo, which puts the scene back
 * as it was, the break kept as the writer typed it (the split's entry in History, undone).
 */
async function offerUnbreak(id: string) {
  const v = workspace.vault
  const entry = v?.history.enabled ? (await v.history.list())[0] : undefined
  notices.say({
    text: t('write.step.breakMade'),
    ms: 10_000,
    ...(entry?.what === 'split'
      ? {
          action: {
            label: t('itemMenu.undo'),
            run: () =>
              void (async () => {
                if (!v || workspace.vault !== v) return
                await flushAll()
                await undoHistory(v, entry.id, { world: workspace.world })
                workspace.touch()
                void comments.load()
                if (!props.scope) {
                  if (loadedId.value !== id) openAlone(id)
                  else showText((await v.readScene(id)).body, { history: true })
                }
                say(t('write.step.breakKept'))
              })(),
          },
        }
      : {}),
  })
}
/** The pager's + on the book's last scene: what it makes goes after the scene open. */
function stepNew(what: 'scene' | 'chapter' | 'start-chapter' | 'part') {
  const at = loadedId.value ?? undefined
  if (what === 'scene') void newScene(at)
  else if (what === 'chapter') void newChapter(at)
  else if (what === 'start-chapter') void startChapterHere(at)
  else void newPart(at)
}
/**
 * Start a chapter here: the scene and the rest of its chapter begin a new one
 * right after it. The scene stays open where it was.
 */
async function startChapterHere(at?: string) {
  const v = workspace.vault
  const id = at ?? loadedId.value
  if (!v || !id) return
  await flushAll()
  const title = v.node(id)?.title || t('write.untitled')
  const made = await startChapter(v, id)
  if (!made) return
  workspace.touch()
  say(t('itemMenu.chapterStarted', { chapter: made.title, title }))
}
// ---------------------------------------------------------------- very long scenes

/**
 * Past this many words one scene is a whole book (pasted, or imported as one file): typing slows,
 * as every keystroke writes the scene out again. Write offers to split it where chapters begin.
 */
const LONG_SCENE = 100_000
/** The open scene's chapters when it is that long, counted when it opens; 0 when it has none. */
const longChapters = ref(0)
const longDismissed = ref(false)
const splittingChapters = ref(false)
const longKey = (id: string) => `shiro.longScene.dismissed:${workspace.vault?.project.id}:${id}`
const longWords = computed(() => {
  void workspace.version
  const words = scene.value?.words ?? 0
  return !props.scope && words >= LONG_SCENE ? words : 0
})
watch(
  // Counted again on each save while the scene is that long: headings may have been added.
  () => [loadedId.value, longWords.value > 0, longWords.value ? workspace.version : 0] as const,
  ([id, long]) => {
    longChapters.value = long && body.value !== null ? chapterParts(body.value).length : 0
    try {
      longDismissed.value = !!id && localStorage.getItem(longKey(id)) === '1'
    } catch {
      longDismissed.value = false
    }
  },
  { immediate: true },
)
function dismissLong() {
  longDismissed.value = true
  try {
    if (loadedId.value) localStorage.setItem(longKey(loadedId.value), '1')
  } catch {
    // Shown again next time; nothing else depends on it.
  }
}
/** Splits the open scene into one scene per chapter, after saving it; one snapshot keeps the whole. */
async function splitLong() {
  const v = workspace.vault
  const id = loadedId.value
  const n = id ? v?.node(id) : undefined
  if (!v || !n || n.kind !== 'scene' || splittingChapters.value) return
  if (shiro.isLocked(n.id)) return say(t('write.restructureLocked'))
  splittingChapters.value = true
  try {
    await flushAll()
    // Nothing is split over text that could not be saved first.
    if (session.unsaved()) return say(t('write.longScene.failed'))
    await authorship.settled()
    const made = await splitIntoChapters(v, n.id, { snapshot: t('write.longScene.snapshot') })
    await authorship.carry([n.id], [n.id, ...made.map((m) => m.id)])
    void comments.load()
    showText((await v.readScene(n.id)).body)
    longChapters.value = 0
    workspace.touch()
    say(t('write.longScene.done', { n: made.length + 1 }))
  } catch (e) {
    console.error('Shiro: the scene could not be split into chapters', e)
    say(t('write.longScene.failed'))
  } finally {
    splittingChapters.value = false
  }
}

/** Merges the next scene in the chapter into this one; the next one goes to the trash. */
async function mergeNext(at?: string) {
  const v = workspace.vault
  const id = at ?? loadedId.value
  const n = id ? v?.node(id) : undefined
  if (!v || n?.kind !== 'scene') return
  const siblings = v.parentOf(n.id)?.children ?? []
  const next = siblings.slice(siblings.indexOf(n) + 1).find((c) => c.kind === 'scene')
  if (!next) return say(t('write.noNextScene'))
  if (shiro.isLocked(n.id) || shiro.isLocked(next.id)) return say(t('write.restructureLocked'))
  await flushAll()
  const title = next.title || t('write.untitled')
  await authorship.settled()
  const node = await mergeScenes(v, [n.id, next.id], { snapshot: t('write.beforeMerge') })
  await authorship.carry([n.id, next.id], [node.id])
  await revisions.carry([n.id, next.id], [node.id])
  void comments.load()
  void bookmarks.load()
  workspace.touch()
  say(t('write.merged', { title }))
  // The continuous view rebuilds itself once its scenes change.
  if (props.scope) return
  if (node.id !== loadedId.value) return openAlone(node.id)
  showText((await v.readScene(node.id)).body, { history: true })
}
/**
 * A new chapter after this one, from the template picked, else the part's or the book's default
 * (useNewChapter), with a first scene to write in.
 */
const { newChapter: makeChapter, newPart: makePart } = useNewChapter()
async function newChapter(after?: string, template?: AvailableTemplate<ChapterTemplate>) {
  const v = workspace.vault
  if (!v) return
  keepFocus = true
  await flushAll()
  await authorship.settled()
  const from = after ?? loadedId.value
  // After a scene's chapter, or after the chapter itself when its page shows, in the same part;
  // after the scene open when it is outside any chapter, in its part or in the book; at the end of
  // a part whose page shows; else at the end of the book, in its last part when the book ends on
  // one (a part holds what is under it).
  const chapter = from ? v.chapterOf(from) : undefined
  const part = from ? v.partOf(from) : undefined
  const last = from ? undefined : v.manuscript.children.at(-1)
  const parent =
    (chapter && v.parentOf(chapter.id)) ?? part ?? (v.isPart(last) ? last! : v.manuscript)
  const at = chapter ?? (from && v.parentOf(from) === parent ? v.node(from) : undefined)
  const index = at ? parent.children.indexOf(at) + 1 : undefined
  // Shiro names it after its place (Vault.renameChapters).
  const made = await makeChapter(parent.id, {
    ...(index !== undefined ? { index } : {}),
    template: template ?? null,
  })
  const node = made?.scenes[0]
  if (node) await showNew(node.id)
}
/**
 * A new part, where the writer is (useNewChapter): a part holds everything under it, so it takes
 * in what follows it, the whole book for the book's first part, and its name is selected to be
 * named: on its own page, or, in the book as one text, on its page there, above its first scene.
 * With nothing to take it gets a first chapter, made as New chapter makes one, and a scene to
 * write in, its title selected.
 */
async function newPart(after?: string) {
  const v = workspace.vault
  if (!v) return
  keepFocus = true
  await flushAll()
  await authorship.settled()
  const made = await makePart(after ?? loadedId.value ?? undefined)
  const node = made?.made?.scenes[0]
  if (node) return showNew(node.id)
  if (!made) return
  const first = v.scenes(made.part)[0]
  const inText = !!props.scope && !chapterId.value && !!first
  if (inText) await router.push({ query: writeView.follow(route.query, first.id) })
  else openChapter(made.part.id)
  // Its page reads the part before its name shows: wait for it, then select it.
  const field = inText ? 'part-heading' : 'part-name'
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => requestAnimationFrame(r))
    const name = [...document.querySelectorAll<HTMLInputElement>(`[data-testid="${field}"]`)].find(
      (x) => x.value === made.part.title,
    )
    if (!name) continue
    name.scrollIntoView({ block: 'center' })
    name.focus()
    name.select()
    break
  }
  setTimeout(() => (keepFocus = false), 300)
}
/**
 * The outline's New (OutlineNew.vue), where the writer is: a scene after the one the outline marks
 * as current, else at the end of the chapter whose page shows; a chapter or a part after the
 * current one.
 */
function newFromOutline(
  what: 'scene' | 'chapter' | 'part',
  template?: AvailableTemplate<ChapterTemplate>,
  into?: string,
) {
  const v = workspace.vault
  // A page before or after the story is not where the story's scenes and chapters go.
  const shown = chapterId.value ? null : outlineScene.value
  const at = (shown && !v?.isMatter(shown) ? shown : null) ?? undefined
  if (what === 'chapter') return void newChapter(at ?? chapterId.value ?? undefined, template)
  if (what === 'part') return void newPart(at ?? chapterId.value ?? undefined)
  // A writer who may write in some chapters only: at the end of the one New picked for them.
  const folder = into ?? (at ? null : chapterId.value)
  if (!folder) return void newScene(at)
  const ch = v?.node(folder)
  const last = ch?.children.filter((c) => c.kind === 'scene').at(-1)?.id
  void newScene(last, undefined, folder)
}
/**
 * What Write's main New button makes (OutlineNew.vue), for ⌘N and the palette's New scene: a
 * blank page beside the page before or after the story in view, a chapter in the part whose page
 * shows, else a scene where the writer is.
 */
const bookPagesApi = useBookPages()
function newMain() {
  const v = workspace.vault
  if (!v) return
  const shown = chapterId.value ? null : outlineScene.value
  const what = mainNew(v, { scene: shown, folder: chapterId.value, page: pageOn.value })
  if (what === 'page' && pageOn.value) {
    const side = bookPages(v).back.some((p) => p.node.id === pageOn.value) ? 'back' : 'front'
    return void bookPagesApi.add('page', side)
  }
  if (what === 'chapter') return newFromOutline('chapter')
  void newScene(here())
}
/**
 * A Prologue or an Epilogue from New's search: a chapter first in the book (in its first part
 * when it opens with one) or last (in its last part when it ends on one), named so, with a first
 * scene whose title is selected.
 */
async function newEndChapter(which: 'prologue' | 'epilogue') {
  const v = workspace.vault
  if (!v) return
  keepFocus = true
  await flushAll()
  await authorship.settled()
  const kids = v.manuscript.children
  const edge = which === 'prologue' ? kids.find((c) => c.kind === 'folder') : kids.at(-1)
  const parent = edge && v.isPart(edge) ? edge : v.manuscript
  const made = await makeChapter(parent.id, {
    ...(which === 'prologue' ? { index: 0 } : {}),
    template: null,
  })
  if (!made) return
  await v.rename(made.chapter.id, t(`write.new.${which}`))
  workspace.touch()
  const node = made.scenes[0]
  if (node) await showNew(node.id)
}
watch(writeNewAsk, (ask) => {
  if (!ask) return
  if (ask.what === 'title') openTitle()
  else void newEndChapter(ask.what)
})
/** Opens a scene or note just made, its title selected to be named. */
async function openNew(id: string) {
  workspace.touch()
  // A scene Shiro numbered is written first; one to be named, or named already, has its title
  // selected (docs/specs/2026-11-22-scene-names.md).
  const v = workspace.vault
  const n = v?.node(id)
  const naming = n ? v!.sceneNaming(n) : null
  if (naming && naming !== 'title') {
    // The editor puts the caret in its text as it opens (onReady).
    writeFirst = id
    keepFocus = false
    await router.push({ query: writeView.follow(route.query, id) })
    return
  }
  await router.push({ query: writeView.follow(route.query, id) })
  await nextTick()
  const input = document.querySelector<HTMLInputElement>('.scene-title')
  input?.focus()
  input?.select()
  setTimeout(() => (keepFocus = false), 300)
}
/** The slash menu's commands that reach beyond the scene's text. */
function onCommand(c: SceneCommand) {
  if (c.name === 'new-scene') void newScene(c.scene)
  else if (c.name === 'split-scene') void split(c.head, c.tail, c.scene, c.fromBreak)
  else if (c.name === 'merge-scene') void mergeNext(c.scene)
  else if (c.name === 'new-chapter') void newChapter(c.scene)
  else if (c.name === 'start-chapter') void startChapterHere(c.scene)
  else if (c.name === 'snapshot') void takeSnapshot(c.scene)
  else if (c.name === 'snapshot-view') snapshotView()
  else if (c.name === 'cite') citing.value = true
  else if (c.name === 'rename-scene') void renameFromBook(c.scene, c.title)
  else if (c.name === 'markers' || c.name === 'stash') ui.openSection(c.name)
}

// ---------------------------------------------------------------- markers and the stash

const stash = useStashStore()
/** Opens a marker from the book's list: in the text if it is shown, else its scene. */
function openMarker(scene: string, text: string, nth: number) {
  if (props.scope && continuous.value && ids(props.scope).includes(scene)) {
    if (!continuous.value.selectMarker(text, nth, scene)) continuous.value.showScene(scene)
    return
  }
  if (!props.scope && loadedId.value === scene) {
    if (editor.value?.selectMarker(text, nth)) return
    // A passage Shiro quoted (a beat's start, a fact, a mark): its words, in the open scene.
    const ed = editor.value?.editor
    const at = ed ? findAllInDoc(ed.state, text)[0] : null
    if (ed && at) return void ed.chain().focus().setTextSelection(at).scrollIntoView().run()
  }
  void router.push({ query: { ...writeView.follow(route.query, scene), q: text, mk: String(nth) } })
}
function onStash(markdown: string, scene: string | null) {
  void stash.add(markdown, scene)
  say(t('stash.cutDone'))
}
function cutFromText() {
  if (props.scope) continuous.value?.cutToStash()
  else editor.value?.cutToStash()
}
/** Puts Markdown at the caret in the text, as a citation from the pane beside does. */
/** A citation from the source beside: the caret goes after it, for the writer to type on. */
function insertCited(markdown: string): boolean {
  return !!(props.scope
    ? continuous.value?.insertAtCaret(markdown, true)
    : editor.value?.insertAtCaret(markdown, true))
}
function insertStashed(markdown: string) {
  const ok = props.scope
    ? continuous.value?.insertAtCaret(markdown)
    : editor.value?.insertAtCaret(markdown)
  if (!ok) say(t('stash.cannotInsert'))
}
/** The next or previous scene of the book, from the one open (or the caret's, in a view). */
function stepScene(dir: 1 | -1) {
  const v = workspace.vault
  const here = props.scope ? continuousCurrent.value : loadedId.value
  if (!v || !here) return
  // One scene alone steps as its stepper does: through the pages before the story, then back to
  // the title page. The whole book already shows those, above its first scene.
  const all = (props.scope ? v.scenes() : stepOrder(v)).map((s) => s.id)
  const at = all.indexOf(here)
  const next = all[at + dir]
  if (!next && dir < 0 && at === 0 && !props.scope) return openTitle()
  if (!next) return say(t(dir > 0 ? 'write.lastScene' : 'write.firstSceneReached'))
  stepTo(next, dir > 0)
}
/** Larger or smaller text, within the sizes Settings offers. */
function zoom(step: 1 | -1) {
  // In the chat, its own text grows instead (AppShell).
  if (inChat()) return LEAVE_KEYS
  ui.stepText('page', step)
}
/**
 * Images nothing in the project uses any more (core unusedImages: the same rule as Shiro Cloud's
 * file sweep), offered to move to the trash. None starts ticked; Undo puts them back.
 */
const unused = ref<{ path: string; on: boolean; size: number; url: string | null }[] | null>(null)
const unusedUrls: string[] = []
const unusedPicked = computed(() => unused.value?.filter((u) => u.on) ?? [])
const unusedAll = computed({
  get: () => !!unused.value?.length && unused.value.every((u) => u.on),
  set: (on: boolean) => unused.value?.forEach((u) => (u.on = on)),
})
async function findUnusedImages() {
  const v = workspace.vault
  if (!v) return
  await flushAll()
  const rows: NonNullable<typeof unused.value> = []
  for (const path of await unusedImages(v)) {
    let size = 0
    let url: string | null = null
    try {
      const bytes = await v.fs.readBytes(path)
      size = bytes.byteLength
      url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mimeOf(path) }))
      unusedUrls.push(url)
    } catch {
      // Shown by name without a picture.
    }
    rows.push({ path, on: false, size, url })
  }
  unused.value = rows
}
function closeUnused() {
  unused.value = null
  unusedUrls.splice(0).forEach((u) => URL.revokeObjectURL(u))
}
async function removeUnused() {
  const v = workspace.vault
  const list = unusedPicked.value.map((u) => u.path)
  closeUnused()
  if (!v || !list.length) return
  const moved: { path: string; from: string }[] = []
  for (const from of list) {
    const path = await trashAside(v.fs, from, 'unused-image').catch(() => null)
    if (path) moved.push({ path, from })
  }
  if (!moved.length) return
  notices.say({
    text: t('cleanImages.moved', { n: moved.length }, moved.length),
    ms: 12000,
    action: {
      label: t('cleanImages.undo'),
      run: () => {
        void (async () => {
          for (const m of moved) await restoreTrashed(v.fs, m).catch(() => null)
          say(t('cleanImages.back', { n: moved.length }, moved.length))
        })()
      },
    },
  })
}
/** Prints the text alone, without marks or the app around it, its title at the top. */
async function printText() {
  await flushAll()
  document.documentElement.classList.add('printing')
  const done = () => {
    document.documentElement.classList.remove('printing')
    window.removeEventListener('afterprint', done)
  }
  window.addEventListener('afterprint', done)
  window.print()
  setTimeout(done, 1000)
}
/** The scene new scenes follow: the one open, or the one the caret is in. */
const here = () => (props.scope ? (continuous.value?.current ?? undefined) : undefined)

/** Copy for a site: the scene the writer is in, saved first so the text is what they see. */
const siteCopy = ref(false)
const siteScene = ref<string | null>(null)
async function openSiteCopy() {
  siteScene.value = here() ?? loadedId.value
  await flushAll()
  siteCopy.value = true
}

useShortcuts(
  () => ({
    'new-scene': () => newMain(),
    'new-menu': () => openNewMenu(),
    'new-chapter': () => void newChapter(here()),
    'split-here': () => (props.scope ? continuous.value : editor.value)?.split(),
    save: () => void flushAll(),
    snapshot: () => void takeSnapshot(here()),
    beside: () => !phone.value && (picking.value = 'beside'),
    'read-aloud': () => reading.toggle(),
    dictate: () => toggleDictation(),
    'mode-suggest': () => writeWay.toggleSuggest(),
    'mode-cycle': () => writeWay.cycle(),
    find: () => (props.scope ? continuous.value : editor.value)?.find(),
    'find-replace': () => (props.scope ? continuous.value : editor.value)?.find(true),
    'find-next': () => (props.scope ? continuous.value : editor.value)?.findStep(1),
    'find-previous': () => (props.scope ? continuous.value : editor.value)?.findStep(-1),
    'next-scene': () => stepScene(1),
    'previous-scene': () => stepScene(-1),
    'book-page': () => bookPage(),
    'zoom-in': () => zoom(1),
    ...(workspace.vault?.project.language === 'ja'
      ? { vertical: () => ui.setEditor({ vertical: !ui.editor.vertical }) }
      : {}),
    'zoom-out': () => zoom(-1),
    'zoom-reset': () => (inChat() ? LEAVE_KEYS : ui.resetTextSize('page')),
    print: () => printText(),
    ...(workspace.world?.root === 'Research' ? { cite: () => (citing.value = true) } : {}),
  }),
  platform.mac,
)
// Find and replace edits files directly: save what is typed before it looks.
watch(
  () => ui.replaceOpen,
  (o) => o && void flushAll(),
)
watch(
  () => ui.command,
  (c) => {
    if (c?.name === 'new-scene') newMain()
    else if (c?.name === 'split-scene') (props.scope ? continuous.value : editor.value)?.split()
    else if (c?.name === 'merge-scene') void mergeNext(here())
    else if (c?.name === 'trash-scene') void trashHere(here() ?? loadedId.value)
    else if (c?.name === 'snapshot') void takeSnapshot(here())
    else if (c?.name === 'snapshots') void showSnapshots()
    else if (c?.name === 'book-page') bookPage()
    else if (c?.name === 'read-aloud') reading.toggle()
    else if (c?.name === 'read-scene') void reading.read('scene')
    else if (c?.name === 'read-chapter') void reading.read('chapter')
    else if (c?.name === 'read-book') void reading.read('book')
    else if (c?.name === 'clean-images') void findUnusedImages()
    else if (c?.name === 'dictate') toggleDictation()
    else if (c?.name === 'open-beside' || c?.name === 'beside-this') {
      // No pane on a phone.
      if (phone.value) return
      if (c.name === 'open-beside') picking.value = 'beside'
      else keepBeside()
    } else if (c?.name === 'close-beside') setPin(null)
    else if (c?.name === 'compare-pass') void comparePass()
    else if (c?.name === 'site-copy') void openSiteCopy()
    else if (c?.name === 'markers' || c?.name === 'stash') ui.openSection(c.name)
  },
)
// Changing how the writer works says once what the new way does, in the status line, with a way back
// to writing; the footer's pill keeps showing it after.
const writeWay = useWriteWay()
/** The colour the sheet takes faintly while not just writing: as the footer's pill. */
// Paper page in Ink (Settings › Appearance): the text column becomes a sheet of Paper on the dark
// desk, in Paper's own colours with the writer's tint and contrast; everything around it stays Ink.
const systemDark = usePreferredDark()
const paperPage = computed(
  () =>
    ui.paperPage &&
    !ui.focus &&
    (ui.theme === 'ink' || (ui.theme === 'system' && systemDark.value)),
)
const pageAttrs = computed(() =>
  paperPage.value
    ? {
        'data-theme': 'paper',
        'data-tint': ui.tint === 'none' ? undefined : ui.tint,
        'data-contrast': ui.contrast === 'high' ? 'high' : undefined,
      }
    : {},
)
const wayColour = computed<NoticeColour | undefined>(() => {
  const w = writeWay.way.value
  if (w === 'suggest') return 'moss'
  if (w === 'read') return 'slate'
  if (w === 'revise') return passes.active?.color ?? 'ochre'
  return undefined
})
watch(writeWay.way, (w) => {
  if (w === 'draft') return notices.dismissKey('write-way')
  // With AI's first draft puts Write in Read itself, its bar saying why: no notice over it.
  if (w === 'read' && settingUp.streaming) return
  notices.say({
    key: 'write-way',
    corner: 'bottom',
    colour: wayColour.value,
    text:
      w === 'read'
        ? t('revise.reading')
        : w === 'revise'
          ? t('revise.posture.toast.revise', { name: passes.active?.name ?? '' })
          : t('revise.posture.toast.suggest'),
    action: { label: t('revise.posture.back'), run: () => writeWay.pick('draft') },
  })
})

// ---------------------------------------------------------------- beside

/** What is pinned beside the text, if it still exists. */
const beside = computed<Beside | null>(() => {
  void workspace.version
  void workspace.worldVersion
  const b = workspace.currentId ? ui.beside[workspace.currentId] : undefined
  if (!b) return null
  if (b.kind === 'doc') {
    const kind = workspace.vault?.node(b.id)?.kind
    return kind === 'scene' || kind === 'note' ? b : null
  }
  if (b.kind === 'entry') return workspace.world?.get(b.id) ? b : null
  if (b.kind === 'alternative')
    return altStore.listFor(b.scene).some((a) => a.id === b.alternative && !a.inBook) ? b : null
  if (b.kind === 'pdf' || b.kind === 'clip') return workspace.world?.get(b.entry) ? b : null
  const board = workspace.world?.boards.find((x) => x.id === b.board)
  return board?.items.some((i) => i.id === b.item) ? b : null
})
// Made before `besideNow`: every watch below reads its getter at once, and a take pinned beside a
// view of several scenes reaches `pathScene` through it (Write would not draw at all).
/** The scene the caret is in. */
const caretScene = computed(() =>
  props.scope ? (continuousCurrent.value ?? props.sceneId) : loadedId.value,
)
/** The scene the drawer and the outline follow: the caret's while it is on screen, else the one the
 * writer scrolled to. Shiro and the scene's commands stay with the caret. */
const shownScene = computed(() =>
  props.scope ? (continuousViewing.value ?? caretScene.value) : caretScene.value,
)
/** The scene the panel offers in a view of several scenes: none while the book's title page shows. */
const pathScene = computed(() => {
  void workspace.version
  if (!props.scope || (props.scope === 'book' && titleInView.value) || partId.value) return null
  const id = shownScene.value
  return id && workspace.vault?.node(id)?.kind === 'scene' ? id : null
})
/** The alternative last shown beside each scene, so scrolling back finds it again. */
const altSeen = ref<Record<string, string>>({})
/** The last scene the panel was on, kept while the title page or a part page shows. */
const followed = ref<string | null>(null)
/** An alternative beside a view of several scenes follows the scene on screen, as the drawer does:
 * the one last shown for that scene, else one of the same name (a take made across chapters), else
 * its first. A scene with none keeps the pane open and says so, so the text does not jump in width
 * as the writer scrolls. */
const besideNow = computed<{ beside: Beside; none: string | null } | null>(() => {
  const b = beside.value
  if (!b) return null
  if (b.kind !== 'alternative' || !props.scope) return { beside: b, none: null }
  const s = pathScene.value ?? followed.value
  if (!s || s === b.scene) return { beside: b, none: null }
  const parked = altStore.listFor(s).filter((a) => !a.inBook)
  const name = altStore.listFor(b.scene).find((a) => a.id === b.alternative)?.name
  const a =
    parked.find((x) => x.id === altSeen.value[s]) ??
    parked.find((x) => x.name === name) ??
    parked[0]
  return a
    ? {
        beside: { kind: 'alternative', scene: s, alternative: a.id, compare: b.compare },
        none: null,
      }
    : { beside: b, none: s }
})
/** The note pinned beside the text, for the Notes panel. */
const pinned = computed(() =>
  beside.value?.kind === 'doc' && workspace.vault?.node(beside.value.id)?.kind === 'note'
    ? beside.value.id
    : null,
)
/** Not beside itself: a scene or note open in Write is not shown twice. */
const besideShown = computed(
  () =>
    (!!comparePane.value && !phone.value && !ui.focus) ||
    (!!beside.value &&
      !ui.focus &&
      !(beside.value.kind === 'doc' && !props.scope && beside.value.id === loadedId.value) &&
      // Not the alternative open in place of the text.
      !(beside.value.kind === 'alternative' && openAlt.value?.id === beside.value.alternative)),
)
/** A scene beside the continuous view that the view shows too is edited in the view. */
const besideReadOnly = computed(
  () =>
    !!props.scope &&
    beside.value?.kind === 'doc' &&
    !!continuous.value?.ids.includes(beside.value.id),
)
function setPin(what: Beside | null) {
  // What the writer puts in the pane takes the place of a comparison there.
  comparePane.value = null
  if (workspace.currentId) ui.pin(workspace.currentId, what)
}
/** Keeps the scene open now beside the text, to open another one in its place. */
function keepBeside() {
  const id = props.scope ? continuousCurrent.value : loadedId.value
  if (id) setPin({ kind: 'doc', id })
}
/** The picker for the pane. */
const picking = ref<'beside' | null>(null)
const pickerOpen = computed({
  get: () => picking.value !== null,
  set: (o: boolean) => {
    if (!o) picking.value = null
  },
})

// ---------------------------------------------------------------- tabs

const desk = useDeskTabs()
/** Opens a scene or note in a new tab, after the one open now. */
function openInTab(id: string) {
  void desk.open(id, { newTab: true })
}
/** A tab dragged over the text: a scene, note or entry can drop into the pane. */
const dropping = computed(() => {
  if (ui.focus || phone.value) return false
  if (itemDrag.active && itemDrag.item) return !!itemBeside(itemDrag.item)
  const key = desk.dragging.value
  return !!key && !!besideOf(key)
})
/**
 * A scene, chapter or passage dragged out of the outline or the text opens beside it: the scene,
 * a chapter's first scene, a passage's own scene.
 */
function itemBeside(item: DragItem): string | null {
  const v = workspace.vault
  if (!v) return null
  if (item.kind === 'passage') return v.node(item.scene) ? item.scene : null
  const n = v.node(item.id)
  if (!n) return null
  return n.kind === 'scene' ? n.id : (v.scenes(n)[0]?.id ?? null)
}
const dropOver = ref(false)
function onDrop(e: DragEvent) {
  dropOver.value = false
  const item = itemDrag.item ? itemOf(e) : null
  if (item) {
    const id = itemBeside(item)
    if (!id) return
    e.preventDefault()
    itemDrag.hint = ''
    setPin({ kind: 'doc', id })
    return
  }
  const key = e.dataTransfer?.getData('application/x-shiro-tab') || desk.dragging.value
  desk.dragging.value = null
  if (!key || !besideOf(key)) return
  e.preventDefault()
  desk.openBeside(key)
}

// ---------------------------------------------------------------- notes

async function openNote(id: string, fresh = false) {
  if (fresh) {
    await openNew(id)
    return
  }
  await router.push({ query: writeView.follow(route.query, id) })
}
/**
 * A note from the drawer on a scene opens in a tab of its own after the scene's, so the scene keeps
 * its place; with no tab open yet, the scene gets one first.
 */
function openNoteTab(id: string) {
  const c = desk.current.value
  if (c && c !== id && !desk.tabs.value.includes(c)) desk.insert(c)
  void desk.open(id, { newTab: true })
}

// ---------------------------------------------------------------- snapshots

const snapshots = ref<Snapshot[]>([])
// Cloud history (spec section 2): for cloud projects, the versions Shiro Cloud kept.
const cloud = useBackend().cloud ?? null
const isCloud = computed(() => !!workspace.currentId && !!cloud?.isCloud(workspace.currentId))
const history = ref<HistoryVersion[] | null>(null)
/** Taking a snapshot: its optional name is asked first, today's date by default. */
const naming = ref<{ ids: string[]; name: string } | null>(null)
async function takeSnapshot(id = loadedId.value ?? undefined) {
  if (!workspace.vault || !id) return
  naming.value = { ids: [id], name: '' }
}
/** One named snapshot of every scene in the continuous view (a chapter, the book). */
function snapshotView() {
  const list = continuous.value?.ids ?? []
  if (list.length) naming.value = { ids: [...list], name: '' }
}
async function confirmSnapshot() {
  const v = workspace.vault
  const n = naming.value
  naming.value = null
  if (!v || !n) return
  await flushAll()
  const name = n.name.trim() || undefined
  for (const id of n.ids) if (v.node(id)) await v.takeSnapshot(id, name)
  ui.versionsChanged++
  checkInBook('version')
  say(n.ids.length > 1 ? t('write.snapshotsTaken', { n: n.ids.length }) : t('write.snapshotTaken'))
}
/** Versions, in the panel, of the scene the drawer shows (or the one at the caret). */
function showSnapshots() {
  ui.openHistory(pageScene.value ?? loadedId.value)
}

const when = (s: { at: string }) => d(new Date(s.at), 'long')

// Compare (spec section 2): a snapshot or cloud version against the current text or another
// version, restoring only the changes the writer ticks. It shows in the pane beside the text, in
// place of what the pane held, which comes back once it is closed; on a phone, with no pane, in a
// window.
const compareVersions = computed<CompareVersion[]>(() => {
  const v = workspace.vault
  const project = workspace.currentId
  if (!v) return []
  return [
    ...snapshots.value.map((s) => ({
      key: `snapshot:${s.path}`,
      label: s.name ? t('write.compare.snapshot', { name: s.name, when: when(s) }) : when(s),
      at: s.at,
      read: () => v.readSnapshot(s),
    })),
    // The scene's other alternatives: the one open is the current text.
    ...altList.value
      .filter((a) => a.id !== (openAlt.value ?? altInBook.value)?.id)
      .map((a) => ({
        key: `alt:${a.id}`,
        label: t('alternatives.compareLabel', { name: a.name }),
        at: a.at,
        read: () => altStore.read(a.scene, a.id),
      })),
    ...(history.value ?? []).map((h) => ({
      key: `cloud:${h.id}`,
      label: t('write.compare.cloud', { when: when(h) }),
      at: h.at,
      read: async () => {
        if (!cloud || !project) return ''
        const r = await cloud.api.historyText(project, h.id)
        const body = parseFile(r.text).body
        rememberImages(body, r.images)
        return body
      },
    })),
  ]
})
/** Compares the scene with the snapshot the active pass took when it started. */
async function comparePass() {
  const v = workspace.vault
  const name = passes.active?.snapshot
  if (!v || !loadedId.value || !name) return
  await session.flush()
  snapshots.value = (await v.listSnapshots(loadedId.value)).reverse()
  const s = snapshots.value.find((x) => x.name === name)
  if (s) compare(`snapshot:${s.path}`)
}
function compare(key: string) {
  const id = loadedId.value
  if (id) compareScene(id, compareVersions.value, key)
}
// ---------------------------------------------------------------- versions in the panel

const pageShown = computed(() => ui.scenePage && !ui.focus && !!(props.scope || props.sceneId))
/** A version picked in Versions shows in the text, while Versions is open on that scene. */
const previewShown = computed(() => {
  const p = ui.versionPreview
  if (!p || !pageShown.value || ui.sceneSection !== 'versions') return false
  return props.scope ? !!continuous.value?.ids.includes(p.scene) : loadedId.value === p.scene
})
watch(
  () => [ui.sceneSection, pageShown.value, props.scope, props.sceneId] as const,
  ([s, shown]) => {
    if (s !== 'versions' || !shown) ui.versionPreview = null
  },
)
/** A scene's text as saved, what is typed saved first. */
async function sceneText(id: string) {
  const v = workspace.vault
  if (!v || !v.node(id)) return ''
  await flushAll()
  return (await v.readScene(id)).body
}
/** Puts an earlier version in place of the scene's text, the text before it kept as a version. */
async function restoreScene(id: string, text: string, label: string, said = t('write.restored')) {
  const v = workspace.vault
  if (!v || !v.node(id)) return
  await flushAll()
  await v.takeSnapshot(id, t('write.beforeRestore'))
  // Its images come back with it (never lose a file, C4).
  const restored = await bringBackImages(text)
  await v.history.batch({ what: 'restore', label }, () => v.saveScene(id, restored))
  ui.versionPreview = null
  ui.versionsChanged++
  if (props.scope) await continuous.value?.reload()
  else if (id === loadedId.value) showText((await v.readScene(id)).body, { history: true })
  workspace.touch()
  say(said)
}
async function restoreFrom(id: string, read: () => Promise<string>, label: string) {
  await restoreScene(id, await read(), label)
}
function restorePreview() {
  const p = ui.versionPreview
  if (p) void restoreScene(p.scene, p.text, p.label)
}
const comparePane = shallowRef<ComparePane | null>(null)
function openCompare(c: ComparePane) {
  comparePane.value = c
}
/** The comparison shown: the History's or a conflict's, else a take's against the book. */
const compareShown = computed<ComparePane | null>(() => {
  if (comparePane.value) return comparePane.value
  const b = besideNow.value?.beside
  return b?.kind === 'alternative' && b.compare ? takeCompare(b.scene, b.alternative) : null
})
/** Ticks and Restore are for those who may change the scene. */
const compareCanRestore = computed(() => {
  const s = compareShown.value?.scene
  return !!s && !bookLocked.value && role.can(workspace.vault?.node(s)?.path) === 'edit'
})
function pickCompared(key: string) {
  const c = compareShown.value
  if (!c) return
  if (c.id === 'alternative') {
    const take = key.replace(/^alt:/, '')
    altSeen.value = { ...altSeen.value, [c.scene]: take }
    setPin({ kind: 'alternative', scene: c.scene, alternative: take, compare: true })
  } else comparePane.value = { ...c, base: key }
}
/** Closes the comparison; a take's goes back to its text. */
function closeCompare() {
  if (comparePane.value) comparePane.value = null
  else setPin(null)
}
/** Read again once the writer stops typing, and when a text changes on disk. */
const typed = ref(0)
let typedTimer: ReturnType<typeof setTimeout> | undefined
function typing() {
  if (!compareShown.value) return
  clearTimeout(typedTimer)
  typedTimer = setTimeout(() => typed.value++, 1200)
}
onBeforeUnmount(() => clearTimeout(typedTimer))
const compareRefresh = computed(
  () =>
    `${typed.value}:${workspace.version}:${workspace.textChange}:${altStore.textChanged}:${ui.versionsChanged}`,
)
// A take compared with the book, side by side: both texts open to write in, each marking where it
// differs from the other. Its controls are in the drawer's Alternatives.
const compareStore = useCompareStore()
// What waits for the writer in the text, in the same pill as the Board's (docs/review).
const waiting = useWaitingStore()
const takeCompared = computed(() =>
  compareShown.value?.id === 'alternative' && compareStore.view === 'side'
    ? compareShown.value
    : null,
)
/** The take's text as the writer types in it beside the book. */
const takeLive = ref<string | null>(null)
watch(
  () => takeCompared.value?.base,
  () => (takeLive.value = null),
)
/** The book's text, for the take's side: as typed when the scene is open alone, else as saved. */
const takeBookRead = ref<string | null>(null)
watch(
  () => [takeCompared.value?.scene, compareRefresh.value] as const,
  async ([scene]) => {
    if (!scene) return void (takeBookRead.value = null)
    const text = await sceneText(scene)
    if (takeCompared.value?.scene === scene) takeBookRead.value = text
  },
  { immediate: true },
)
const takeBook = computed(() => {
  const c = takeCompared.value
  if (!c) return null
  return !props.scope && loadedId.value === c.scene && !openAlt.value
    ? body.value
    : takeBookRead.value
})
/** The book's side: the take's words beside it mark where the book differs. */
const bookMarks = computed(() => {
  const c = takeCompared.value
  const take = takeLive.value
  if (!c || take === null) return null
  if (props.scope) return { markdown: take, scene: c.scene }
  return loadedId.value === c.scene && !openAlt.value ? { markdown: take } : null
})
// A take's controls in the drawer: which take, side by side or inline.
watch(
  () => [compareShown.value, compareStore.view] as const,
  ([c]) => {
    if (c?.id !== 'alternative') {
      if (compareStore.shown?.id === 'alternative') compareStore.shown = null
      return
    }
    compareStore.other = compareStore.CURRENT
    compareStore.shown = {
      id: 'alternative',
      scene: c.scene,
      versions: c.versions.map((v) => ({ key: v.key, label: v.label })),
      base: c.base,
      currentLabel: c.currentLabel ?? '',
      forward: true,
      hint: null,
      pick: pickCompared,
      close: closeCompare,
    }
  },
  { immediate: true },
)
/**
 * A scene's text as it reads now, wherever it shows: the take open in place of the book's, or the
 * book's. Its label, and how changes are put back into it.
 */
function liveText(scene: string) {
  const open = altStore.openFor(scene)
  if (open)
    return {
      label: open.name,
      read: async () => {
        await flushAll()
        await saveEverything()
        return altStore.read(scene, open.id)
      },
      restore: async (text: string) => {
        const v = workspace.vault
        if (!v) return
        await flushAll()
        await saveEverything()
        await saveAlternative(v, scene, open.id, text)
        await altStore.changed(scene)
        say(t('write.compare.restored'))
      },
    }
  return {
    label: undefined,
    read: () => sceneText(scene),
    restore: (text: string) =>
      restoreScene(scene, text, t('write.compare.title'), t('write.compare.restored')),
  }
}
/** Compare, from History: that scene's versions, against its text now. */
function compareScene(id: string, list: CompareVersion[], initial: string) {
  // Its controls are in the drawer's History, beside the pane.
  if (!phone.value && ui.sceneSection !== 'versions') ui.openSection('versions')
  const live = liveText(id)
  openCompare({
    id: 'history',
    scene: id,
    versions: list,
    base: initial,
    current: live.read,
    currentLabel: live.label,
    restore: live.restore,
  })
}
/** A take against the one in the book: the scene's other takes to pick from, the book's text now. */
function takeCompare(scene: string, take: string): ComparePane {
  const book = altStore.inBook(scene)
  return {
    id: 'alternative',
    scene,
    versions: altStore
      .listFor(scene)
      .filter((a) => !a.inBook)
      .map((a) => ({
        key: `alt:${a.id}`,
        label: a.name,
        at: a.at,
        read: async () => {
          await saveEverything()
          return altStore.read(scene, a.id)
        },
      })),
    base: `alt:${take}`,
    current: () => sceneText(scene),
    currentLabel: book?.name,
    forward: true,
    hint: t('alternatives.compareHint', { book: book?.name ?? '' }),
    restoreKey: 'alternatives.takeChanges',
    restore: (text: string) =>
      restoreScene(scene, text, t('alternatives.compare'), t('alternatives.changesTaken')),
  }
}
/**
 * Compare, from Alternatives: the take beside the book's text, in the pane, showing what it changes.
 * From the one in the book, the take open, else the newest. A take open in place of the text goes
 * back to the book's, so the two sit side by side.
 */
async function compareAlternatives(scene: string, picked: string) {
  const list = altStore.listFor(scene)
  const takes = list.filter((a) => !a.inBook)
  const take =
    takes.find((a) => a.id === picked) ??
    altStore.openFor(scene) ??
    [...takes].sort((a, b) => b.at.localeCompare(a.at))[0]
  if (!take) return
  if (altStore.openFor(scene)?.id === take.id) await altStore.open(scene, null)
  comparePane.value = null
  if (!phone.value && ui.sceneSection !== 'alternatives') ui.openSection('alternatives')
  if (phone.value) openCompare(takeCompare(scene, take.id))
  else setPin({ kind: 'alternative', scene, alternative: take.id, compare: true })
}
/** No pane on a phone: Compare opens in a window there. */
const phone = ref(phoneNow())
let phoneQuery: MediaQueryList | undefined
const onPhone = () => (phone.value = !!phoneQuery?.matches)
onMounted(() => {
  phoneQuery = globalThis.matchMedia?.('(max-width: 699px)')
  onPhone()
  phoneQuery?.addEventListener?.('change', onPhone)
})
onBeforeUnmount(() => phoneQuery?.removeEventListener?.('change', onPhone))
const compareWindow = computed({
  get: () => phone.value && !!comparePane.value,
  set: (o: boolean) => {
    if (!o) comparePane.value = null
  },
})
// ---------------------------------------------------------------- the authorship record

// In a view of several scenes, the caret's is the one everything scene-sized follows, as soon as the
// view opens and before the writer has moved the caret.
watch(
  caretScene,
  (id) => {
    if (!props.scope || !id) return
    const f = shiro.focus
    if (f.view !== 'write' || f.scene !== id) shiro.focus = { view: 'write', scene: id }
  },
  { immediate: true },
)
// Read on past the leaf (its glide over): the outline follows the text again.
watch(
  () => shownScene.value,
  () => {
    if (leafOn.value && Date.now() - leafAt > 1500) leafOn.value = null
  },
)
// Watched only from here: in a view of several scenes the outline's scene is `shownScene`, which
// reading any earlier would find not yet made (and Write would not draw at all).
watch([outlineScene, outlineMarks], lookMark)
/** What a view of several scenes covers, as the panel names it. */
const viewLevel = computed(() => {
  const s = props.scope
  if (!s) return null
  if (s === 'book') return 'project' as const
  if (s.startsWith('chapter:')) return 'chapter' as const
  return 'collection' as const
})
/** In a view of several scenes the panel follows the caret's scene, until the writer steps up to the
 * whole view in its header; it stays there as the caret moves, until they step back down. */
const viewPicked = ref(false)
// The project's history, asked for from Cmd+K or a menu: the panel steps to that level. The whole
// book's, asked for in one scene on its own, waits for the whole book to open (ProjectView takes
// Write there), then steps up. Each ask is answered once, not again when Write next opens.
watch(
  () => [ui.historyAsk, props.scope] as const,
  ([a, scope]) => {
    if (!a || a.n === ui.historyHeard || (!a.scene && !scope)) return
    ui.historyHeard = a.n
    viewPicked.value = !a.scene
  },
  { immediate: true },
)
// Watched only from here, once `pathScene` is made.
watch(pathScene, (s) => s && (followed.value = s), { immediate: true })
watch(
  () => besideNow.value,
  (n) => {
    const b = n?.beside
    if (b?.kind === 'alternative' && !n?.none && altSeen.value[b.scene] !== b.alternative)
      altSeen.value = { ...altSeen.value, [b.scene]: b.alternative }
  },
)
/** The book's page in the drawer, from a key or Cmd+K, without scrolling to the title page; again,
 * back to the scene. In one scene on its own, the whole book opens on its title page. */
function bookPage() {
  const open = ui.scenePage
  ui.scenePage = true
  if (props.scope !== 'book') return openTitle()
  if (pathScene.value) viewPicked.value = !(open && pageLevel.value === 'project')
}
/** What the panel covers, which every tool in it follows. */
const pageLevel = computed(() => {
  void workspace.version
  const s = props.scope
  if (s) return viewPicked.value || !pathScene.value ? viewLevel.value! : ('scene' as const)
  // What the address asks for, not what is loaded: the panel does not pass through a scene on its way.
  const id = props.sceneId
  return id && workspace.vault?.node(id)?.kind === 'note' ? ('note' as const) : ('scene' as const)
})
// The text keeps a readable width. As room runs out the outline goes first, then the margins (and
// last the shell lays the drawer over the text). The sheet is measured, not the text beside the
// drawer, so all of this is decided once as the drawer starts to move, and not on each frame.
const isPhone = useMediaQuery('(max-width: 699px)')
// Where the outline does not fit beside the text (phones, tablets, narrow windows): the scene's place
// at the left of the header, "Chapter 1 › Salt Flats", opens the outline as a sheet over the text.
const outlineFolded = useMediaQuery('(max-width: 1023px)')
const placeShown = computed(
  () => !ui.focus && (outlineFolded.value || roomy.value['no-outline']) && !!workspace.vault,
)
const placeOpen = ref(false)
const placeScene = computed(() =>
  chapterId.value
    ? null
    : props.scope
      ? titleInView.value
        ? null
        : shownScene.value
      : loadedId.value,
)
const place = computed(() => {
  const id = placeScene.value
  for (const c of chapters.value) {
    const sc = id ? c.scenes.find((x) => x.id === id) : undefined
    if (sc) return { chapter: c.loose ? '' : c.title, scene: sc.title || t('write.untitled') }
    if (!id && chapterId.value === c.id) return { chapter: '', scene: c.title }
  }
  return { chapter: '', scene: workspace.vault?.project.title ?? '' }
})
/** Each choice in the sheet goes where it says and puts the sheet away. */
function fromPlace(run: () => void) {
  placeOpen.value = false
  run()
}
const writeEl = ref<HTMLElement>()
const sheetEl = shallowRef<HTMLElement | null>(null)
onMounted(() => (sheetEl.value = writeEl.value?.closest<HTMLElement>('section.sheet') ?? null))
const { width: sheetWidth } = useElementSize(sheetEl)
/** With the panel open on one scene or note, its bookmark and history are icons in the panel's
 * header (naming a version is on the Now line of its Versions), and the scene's menu leaves them
 * out. The header shows them only on the scene itself:
 * with one of the panel's tools open, the menu keeps them. */
const pageScene = computed(() => (props.scope ? pathScene.value : loadedId.value))
// A version asked for from Home's welcome checklist: the naming dialog, once a scene is here.
watch(
  () => [ui.versionAsk, pageScene.value ?? caretScene.value] as const,
  ([ask, id]) => {
    if (!ask || !id) return
    ui.versionAsk = false
    void takeSnapshot(id)
  },
  { immediate: true },
)
const actionsInPage = computed(
  () =>
    pageShown.value &&
    !ui.sceneSection &&
    (pageLevel.value === 'scene' || pageLevel.value === 'note') &&
    !!pageScene.value &&
    ['scene', 'note'].includes(workspace.vault?.node(pageScene.value)?.kind ?? ''),
)
/** The scene's menu leaves out what the panel's header shows; in a view of several scenes the menu
 * is about the view, so it keeps them. */
/** In one scene, Write's ⋯ moves into the drawer's header while the drawer shows the scene (pick 1B):
 * one menu for the scene, beside its name. */
const hostMenu = computed(() => actionsInPage.value && !props.scope)
const menuInDrawer = ref(false)
const menuTarget = computed(() =>
  hostMenu.value && menuInDrawer.value ? '#drawer-scene-menu' : '#write-title-tools',
)
const rights = useBoardRights()
const shareScene = useShareSceneStore()
const editingFields = ref(false)
const pageStarred = computed(
  () => !!pageScene.value && bookmarks.has({ kind: 'doc', id: pageScene.value }),
)
function togglePageStar() {
  if (pageScene.value) void bookmarks.toggle({ kind: 'doc', id: pageScene.value })
}
/**
 * Move to trash for what Write shows, from the panel's header, the scene's menu or the palette: a
 * scene or a book page (an afterword), as its menu in the outline does, with Undo on the notice.
 * What is typed is saved first, so Undo brings it back as it was.
 */
const sceneMenu = useSceneMenu()
const mayTrashHere = (id: string | null | undefined) =>
  !!id && !shiro.isLocked(id) && can.value === 'edit' && sceneMenu.mayTrashItem(id)
const pageTrashable = computed(() => mayTrashHere(pageScene.value))
async function trashHere(id: string | null | undefined) {
  if (!mayTrashHere(id)) return
  await flushAll()
  await sceneMenu.trashItem(id!)
}
/**
 * The scene's actions in the drawer's ⋯ menu: Star, Versions, then Move to trash set apart. In a
 * view of several scenes the header holds the view's name and the scene's, and the scene goes to the
 * trash from the outline (its menu, Delete) and the palette.
 */
const pageActions = computed<PageAction[] | undefined>(() => {
  // In one scene the drawer holds Write's own menu (hostMenu); its own ⋯ is for a view of several.
  if (!actionsInPage.value || hostMenu.value) return undefined
  const out: PageAction[] = [
    {
      id: 'star',
      label: pageStarred.value ? t('bookmarks.remove') : t('bookmarks.add'),
      icon: Star,
      testid: 'page-bookmark',
      on: pageStarred.value,
      run: togglePageStar,
    },
    {
      id: 'versions',
      label: t('versions.title'),
      icon: IconHistory,
      testid: 'page-history',
      run: () => ui.openHistory(pageScene.value),
    },
  ]
  if (pageTrashable.value && !props.scope)
    out.push({
      id: 'trash',
      label: t('board.trash'),
      icon: IconTrash2,
      testid: 'page-trash',
      danger: true,
      run: () => void trashHere(pageScene.value),
    })
  return out
})
/**
 * In the whole book, the header keeps a ⋯ for the scene in view, as one scene keeps Write's menu
 * there: the same Star, History and Edit fields as the drawer's ⋯, which takes over while the drawer
 * shows the scene.
 */
const bookMenuScene = computed(() => {
  void workspace.version
  const id = continuousCurrent.value
  // While the drawer shows the scene, its own ⋯ (pageActions) is the menu; on the book's page it is not.
  if (!props.scope || pageActions.value || titleInView.value || !id) return null
  return ['scene', 'note'].includes(workspace.vault?.node(id)?.kind ?? '') ? id : null
})
const bookMenuStarred = computed(
  () => !!bookMenuScene.value && bookmarks.has({ kind: 'doc', id: bookMenuScene.value }),
)
function toggleBookMenuStar() {
  if (bookMenuScene.value) void bookmarks.toggle({ kind: 'doc', id: bookMenuScene.value })
}
// Focus over a nook: the text is a floating page the writer places (FocusPage.vue).
const focusPage = computed(() => ui.focus)
// Going in or out, the text stays where the writer was reading (focus/keepPlace.ts).
useKeepPlace(writeEl, () => ui.focus)
// The drawer opening or closing beside the text: the text keeps the line the writer was reading, and
// its lines wrap once rather than on each frame of the slide.
useKeepPlace(writeEl, () => ui.scenePage, { caret: false })
useSteadyColumn(
  writeEl,
  () => ui.scenePage,
  () => !ui.focus && !isPhone.value && !!(props.scope || props.sceneId),
)
const room = computed(() => sheetWidth.value - (pageShown.value ? ui.panelWidth('drawer') : 0))
const roomy = computed(() => ({
  'no-outline': sheetWidth.value > 0 && room.value < 820,
  'slim-margins': sheetWidth.value > 0 && room.value < 640,
}))
// After roomy: the watch reads placeShown, which reads roomy, as soon as it is set up.
watch(placeShown, (on) => {
  if (!on) placeOpen.value = false
})
const dockEditor = computed(() =>
  props.scope ? (continuous.value?.editor ?? null) : sceneEditor.value,
)
const replayable = computed(() => (props.scope ? continuousCurrent.value : loadedId.value))
const replaying = ref<string | null>(null)
const replayTitle = computed(() => {
  void workspace.version
  return (replaying.value && workspace.vault?.node(replaying.value)?.title) || ''
})
/** Replay the scene in view, once what was typed is saved and recorded. */
async function openReplay() {
  const id = replayable.value
  if (!id) return
  await flushAll()
  await authorship.settled()
  replaying.value = props.scope ? id : (loadedId.value ?? id)
}

/** What the save indicator shows: the scene's session, or the continuous view's. */
const saveState = computed(() =>
  props.scope ? (continuous.value?.state ?? 'saved') : session.state.value,
)
const saveLabel = computed(() => t(`write.save.${saveState.value}`))
// The icon at the right of the sheet's header shows it, while a text is open.
/** A pane is open beside the text: the menu offers to close it. */
const besideOpen = computed(() => !!workspace.currentId && !!ui.beside[workspace.currentId])
const saveStatus = useSaveStatus()
watch(
  () => (props.scope || (props.sceneId && body.value !== null) ? saveState.value : null),
  (s) => saveStatus.publish(s, () => void flushAll()),
  { immediate: true },
)
onBeforeUnmount(() => saveStatus.publish(null))
</script>

<template>
  <div
    ref="writeEl"
    class="write"
    :class="[roomy, { 'focus-page': focusPage }]"
    :data-way="ui.focus ? undefined : writeWay.way.value"
    :data-rv="ui.focus ? undefined : wayColour"
    :data-take="openAlt ? openAlt.name : undefined"
    :data-page="paperPage ? 'paper' : undefined"
    :style="manuscriptVars(ui.editor, ui.focus ? 'draft' : writeWay.way.value)"
  >
    <div class="main">
      <NextScenes v-if="!scope && sceneId && !ai.toolsOff && !ui.focus" />
      <div class="sheet" @scroll.capture.passive="lookMark">
        <!-- A version picked in Versions, over the text, which stays as it is under it. -->
        <div v-if="previewShown" class="preview-over">
          <VersionPreview
            :preview="ui.versionPreview!"
            :can-edit="!locked && can === 'edit'"
            :current="sceneText"
            @restore="restorePreview"
            @back="ui.versionPreview = null"
          />
        </div>
        <!-- It fades in as the outline fades out (the drawer taking its room), and back. -->
        <Teleport to="#lens-place" defer>
          <PlaceButton
            :shown="placeShown"
            :open="placeOpen"
            :parent="place.chapter"
            :name="place.scene"
            :label="`${t('write.pickScene')}: ${place.chapter ? `${place.chapter}, ` : ''}${place.scene}`"
            testid="write-place"
            @toggle="placeOpen = !placeOpen"
          />
        </Teleport>
        <OutlineSheet v-model:open="placeOpen" :title="t('write.outline')" testid="outline-sheet">
          <OutlineTree
            :book="workspace.vault?.project.title ?? ''"
            :chapters="chapters"
            :current="chapterId ? null : scope ? (titleInView ? null : shownScene) : loadedId"
            :chapter="chapterId"
            :title-on="titleLit"
            :page-on="pageOn"
            @open="(id: string) => fromPlace(() => openScene(id))"
            @tab="(id: string) => fromPlace(() => openScene(id))"
            @title="fromPlace(openTitle)"
            @chapter="(id: string) => fromPlace(() => openChapter(id))"
            @new-scene="
              (into?: string) => fromPlace(() => newFromOutline('scene', undefined, into))
            "
            @new-chapter="
              (x?: AvailableTemplate<ChapterTemplate>) =>
                fromPlace(() => newFromOutline('chapter', x))
            "
            @new-part="fromPlace(() => newFromOutline('part'))"
          />
        </OutlineSheet>
        <!-- One outline whatever shows beside it, so it stays as it was (open, scrolled, focused) when
             a chapter's page, the book as one text or a scene takes the place of another. -->
        <ManuscriptOutline
          v-if="chapterId || scope || sceneId"
          class="outline-ticks"
          :class="{ 'as-tree pane-edge-end': ui.editor.outline === 'tree' }"
          :chapters="chapters"
          :current="chapterId ? null : scope ? (titleInView ? null : shownScene) : loadedId"
          :chapter="chapterId"
          :marks="chapterId ? undefined : outlineMarks"
          :mark-on="outlineMarkOn"
          :title-on="titleLit"
          :page-on="pageOn"
          @mark="showOutlineMark"
          @move-moment="moveOutlineMoment"
          @open="openScene"
          @tab="openInTab"
          @title="openTitle"
          @chapter="openChapter"
          @new-scene="(into?: string) => newFromOutline('scene', undefined, into)"
          @new-chapter="(x?: AvailableTemplate<ChapterTemplate>) => newFromOutline('chapter', x)"
          @new-part="newFromOutline('part')"
        />
        <template v-if="chapterId">
          <PhoneWriteMenu panel />
          <div class="ms chapter-ms">
            <PartPage
              v-if="partId"
              :id="partId"
              @open="openScene"
              @tab="openInTab"
              @read="readChapter"
              @book="openTitle"
              @chapter="openChapter"
            />
            <ChapterPage
              v-else
              :id="chapterId"
              @open="openScene"
              @tab="openInTab"
              @read="readChapter"
              @book="openTitle"
              @chapter="openChapter"
            />
          </div>
        </template>
        <template v-else-if="scope">
          <PhoneWriteMenu v-if="!bookMenuScene" panel />
          <Teleport v-if="bookMenuScene" to="#write-title-tools" defer>
            <span class="title-tools">
              <DropdownMenuRoot>
                <DropdownMenuTrigger
                  class="scene-menu tap"
                  :aria-label="t('write.menu')"
                  :title="t('write.menu')"
                  data-testid="book-scene-menu"
                >
                  <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent
                    class="shiro-menu"
                    align="end"
                    :side-offset="6"
                    @close-auto-focus="onMenuClosed"
                  >
                    <PhoneWriteItems panel />
                    <DropdownMenuItem
                      class="shiro-menu-item with-icon"
                      data-testid="bookmark"
                      :data-starred="bookMenuStarred"
                      @select="toggleBookMenuStar"
                      ><Star
                        :size="16"
                        :stroke-width="1.8"
                        :fill="bookMenuStarred ? 'currentColor' : 'none'"
                        :class="{ starred: bookMenuStarred }"
                        aria-hidden="true"
                      />{{
                        bookMenuStarred ? t('bookmarks.remove') : t('bookmarks.add')
                      }}</DropdownMenuItem
                    >
                    <DropdownMenuItem
                      class="shiro-menu-item with-icon"
                      data-testid="page-history"
                      @select="ui.openHistory(bookMenuScene)"
                      ><IconHistory :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                        t('versions.title')
                      }}</DropdownMenuItem
                    >
                    <DropdownMenuItem
                      v-if="rights.all"
                      class="shiro-menu-item with-icon"
                      data-testid="edit-fields"
                      @select="editingFields = true"
                      ><IconSliders :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                        t('fields.edit')
                      }}</DropdownMenuItem
                    >
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
            </span>
          </Teleport>
          <div class="ms-wrap">
            <div class="ms">
              <div class="column" v-bind="pageAttrs">
                <AgentNewsStrip
                  v-if="bookNewsScene"
                  class="book-news"
                  :scene="bookNewsScene"
                  titled
                  :can-edit="can === 'edit'"
                  :alone="false"
                  @say="say"
                />
                <ContinuousView
                  ref="continuous"
                  :compare-with="bookMarks"
                  :scope="scope"
                  :anchor="sceneId"
                  :anchor-asked="typeof route.query.scene === 'string'"
                  :lang="lang"
                  :spell="spellReady ? speller : null"
                  :research="workspace.world?.root === 'Research'"
                  :shared="isCloud"
                  :start="route.query.at === 'title' ? 'title' : undefined"
                  @current="(id: string | null) => (continuousCurrent = id)"
                  @title="(on: boolean) => (titleInView = on)"
                  @viewing="(id: string | null) => (continuousViewing = id)"
                  @marks="marksVersion++"
                  @place="(lookMark(), typing())"
                  @command="onCommand"
                  @stash="onStash"
                  @say="say"
                  @listen="reading.read('auto')"
                />
              </div>
            </div>
          </div>
        </template>
        <WriteEmpty v-else-if="!sceneId" @scene="newScene()" />
        <template v-else>
          <div class="ms-wrap">
            <div ref="sceneScroller" class="ms">
              <div class="column" v-bind="pageAttrs">
                <div class="title-row">
                  <input
                    v-model="title"
                    v-title-fade
                    class="scene-title"
                    :class="{ note: scene?.kind === 'note' }"
                    :lang="lang"
                    :aria-label="t('write.titleLabel')"
                    :placeholder="autoTitle || t('write.untitled')"
                    spellcheck="true"
                    @input="titleInput"
                    @blur="commitTitle"
                    @keydown="titleKey"
                  />
                  <!-- The scene's menu and its star, at the right of the sheet's header, beside the save
                     state. -->
                  <Teleport :to="menuTarget" defer>
                    <span class="title-tools">
                      <DropdownMenuRoot>
                        <DropdownMenuTrigger
                          class="scene-menu tap"
                          :aria-label="t('write.menu')"
                          :title="t('write.menu')"
                        >
                          <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
                        </DropdownMenuTrigger>
                        <DropdownMenuPortal>
                          <DropdownMenuContent
                            class="shiro-menu"
                            align="end"
                            :side-offset="6"
                            @close-auto-focus="onMenuClosed"
                          >
                            <PhoneWriteItems panel />
                            <DropdownMenuItem
                              v-if="loadedId"
                              class="shiro-menu-item with-icon"
                              data-testid="bookmark"
                              :data-starred="starred"
                              @select="toggleStar"
                              ><Star
                                :size="16"
                                :stroke-width="1.8"
                                :fill="starred ? 'currentColor' : 'none'"
                                :class="{ starred }"
                                aria-hidden="true"
                              />{{
                                starred ? t('bookmarks.remove') : t('bookmarks.add')
                              }}</DropdownMenuItem
                            >
                            <!-- In the drawer, the menu also edits the fields it shows. -->
                            <DropdownMenuItem
                              v-if="loadedId && hostMenu && menuInDrawer && rights.all"
                              class="shiro-menu-item with-icon"
                              data-testid="edit-fields"
                              @select="editingFields = true"
                              ><IconSliders :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                t('fields.edit')
                              }}</DropdownMenuItem
                            >
                            <DropdownMenuSeparator v-if="loadedId" class="shiro-menu-sep" />
                            <DropdownMenuLabel class="shiro-menu-label">{{
                              t('write.menuGroups.scene')
                            }}</DropdownMenuLabel>
                            <DropdownMenuItem
                              v-if="can === 'edit'"
                              class="shiro-menu-item with-icon"
                              @select="newScene()"
                              ><IconFilePlus :size="16" :stroke-width="1.8" aria-hidden="true" />
                              {{ t('write.newScene') }}
                              <span class="keys-hint">{{
                                shortcuts.show('new-scene', platform.mac)
                              }}</span>
                            </DropdownMenuItem>
                            <!-- On a phone, its templates open under it, in this menu (3.5). -->
                            <MenuSubRow
                              v-if="
                                can === 'edit' &&
                                (sceneTemplateGroups.book.length || sceneTemplateGroups.more.length)
                              "
                              :icon="IconLayoutTemplate"
                              :label="t('templates.newScene')"
                              testid="from-template"
                            >
                              <TemplateMenuItems
                                :groups="sceneTemplateGroups"
                                @pick="(x) => newScene(undefined, x)"
                              />
                            </MenuSubRow>
                            <DropdownMenuItem
                              v-if="!locked && can === 'edit'"
                              class="shiro-menu-item with-icon"
                              @select="editor?.split()"
                              ><IconScissors :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                t('palette.splitScene')
                              }}</DropdownMenuItem
                            >
                            <DropdownMenuItem
                              v-if="!locked && can === 'edit' && scene?.kind === 'scene'"
                              class="shiro-menu-item with-icon"
                              @select="mergeNext()"
                              ><IconMerge :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                t('palette.mergeScene')
                              }}</DropdownMenuItem
                            >
                            <DropdownMenuItem
                              class="shiro-menu-item with-icon"
                              @select="editor?.toggleIndex()"
                              ><IconListTree :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                t('sceneIndex.label')
                              }}</DropdownMenuItem
                            >
                            <DropdownMenuItem
                              class="shiro-menu-item with-icon"
                              data-testid="save-as-template"
                              @select="saveAsTemplate"
                              ><IconFileStack :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                t('templates.saveAs')
                              }}</DropdownMenuItem
                            >
                            <DropdownMenuItem
                              v-if="shareScene.available && rights.book && scene?.kind === 'scene'"
                              class="shiro-menu-item with-icon"
                              data-testid="share-scene-menu"
                              @select="shareScene.open(scene.id)"
                              ><IconShare :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                t('shareScene.menu')
                              }}</DropdownMenuItem
                            >

                            <!-- The scene's versions: snapshots, History, alternatives. With the panel open on
                               one scene this menu sits in the panel's header and holds them all. -->
                            <template v-if="loadedId">
                              <DropdownMenuSeparator class="shiro-menu-sep" />
                              <DropdownMenuLabel class="shiro-menu-label">{{
                                t('write.menuGroups.versions')
                              }}</DropdownMenuLabel>
                              <DropdownMenuItem
                                class="shiro-menu-item with-icon"
                                @select="takeSnapshot()"
                                ><IconCamera :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                  t('write.takeSnapshot')
                                }}</DropdownMenuItem
                              >
                              <DropdownMenuItem
                                class="shiro-menu-item with-icon"
                                data-testid="scene-history"
                                @select="showSnapshots"
                                ><IconHistory :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                  t('write.snapshots')
                                }}</DropdownMenuItem
                              >
                              <DropdownMenuItem
                                v-if="
                                  !locked &&
                                  (can === 'edit' || can === 'suggest') &&
                                  scene?.kind === 'scene'
                                "
                                class="shiro-menu-item with-icon"
                                data-testid="scene-new-alternative"
                                @select="newAlternative"
                                ><IconGitBranchPlus
                                  :size="16"
                                  :stroke-width="1.8"
                                  aria-hidden="true"
                                />{{ t('alternatives.menuNew') }}</DropdownMenuItem
                              >
                              <DropdownMenuItem
                                v-if="scene?.kind === 'scene'"
                                class="shiro-menu-item with-icon"
                                data-testid="scene-alternatives"
                                @select="openAlternatives"
                                ><IconGitBranch
                                  :size="16"
                                  :stroke-width="1.8"
                                  aria-hidden="true"
                                />{{ t('alternatives.menuOpen')
                                }}<span v-if="altList.length" class="mono-count">{{
                                  altList.length
                                }}</span></DropdownMenuItem
                              >
                            </template>

                            <template v-if="!locked && can === 'edit'">
                              <DropdownMenuSeparator class="shiro-menu-sep" />
                              <DropdownMenuLabel class="shiro-menu-label">{{
                                t('write.menuGroups.text')
                              }}</DropdownMenuLabel>
                              <DropdownMenuItem
                                class="shiro-menu-item with-icon"
                                @select="editor?.resolveEvery(true)"
                                ><IconCheckCheck
                                  :size="16"
                                  :stroke-width="1.8"
                                  aria-hidden="true"
                                />{{ t('suggestions.acceptAll') }}</DropdownMenuItem
                              >
                              <DropdownMenuItem
                                class="shiro-menu-item with-icon"
                                @select="editor?.resolveEvery(false)"
                                ><IconX :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                  t('suggestions.rejectAll')
                                }}</DropdownMenuItem
                              >
                              <DropdownMenuItem
                                class="shiro-menu-item with-icon"
                                @select="editor?.fixTypography()"
                                ><IconType :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                  t('slash.commands.fix-typography.title')
                                }}</DropdownMenuItem
                              >
                            </template>

                            <DropdownMenuSeparator class="shiro-menu-sep" />
                            <DropdownMenuLabel class="shiro-menu-label">{{
                              t('write.menuGroups.listen')
                            }}</DropdownMenuLabel>
                            <DropdownMenuItem
                              class="shiro-menu-item with-icon"
                              @select="reading.read('scene')"
                              ><IconVolume2 :size="16" :stroke-width="1.8" aria-hidden="true" />
                              {{ t('read.readScene') }}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              class="shiro-menu-item with-icon"
                              @select="reading.read('chapter')"
                              ><IconAudioLines :size="16" :stroke-width="1.8" aria-hidden="true" />
                              {{ t('read.readChapter') }}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              class="shiro-menu-item with-icon"
                              @select="reading.read('book')"
                              ><IconBookHeadphones
                                :size="16"
                                :stroke-width="1.8"
                                aria-hidden="true"
                              />
                              {{ t('read.readBook') }}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              v-if="!locked && can === 'edit'"
                              class="shiro-menu-item with-icon"
                              @select="toggleDictation"
                              ><IconMic :size="16" :stroke-width="1.8" aria-hidden="true" />
                              {{ t('dictate.menu') }}
                              <span class="keys-hint">{{
                                shortcuts.show('dictate', platform.mac)
                              }}</span>
                            </DropdownMenuItem>

                            <template v-if="(!ai.disabled && can === 'edit') || role.full.value">
                              <DropdownMenuSeparator class="shiro-menu-sep" />
                              <DropdownMenuLabel class="shiro-menu-label">{{
                                t('write.menuGroups.shiro')
                              }}</DropdownMenuLabel>
                            </template>
                            <ShiroSeesItems
                              v-if="!ai.disabled && can === 'edit'"
                              icon
                              :model-value="sees"
                              @update:model-value="setSees"
                            />
                            <DropdownMenuItem
                              v-if="role.full.value"
                              class="shiro-menu-item with-icon"
                              @select="toggleLock"
                              ><component
                                :is="locked || bookLocked ? IconLockOpen : Lock"
                                :size="16"
                                :stroke-width="1.8"
                                aria-hidden="true"
                              />{{
                                bookLocked
                                  ? t('shiro.lock.unlockBook')
                                  : locked
                                    ? t('shiro.lock.unlock')
                                    : t('shiro.lock.lock')
                              }}</DropdownMenuItem
                            >
                            <DropdownMenuItem
                              v-if="!bookLocked && role.full.value"
                              class="shiro-menu-item with-icon"
                              @select="shiro.lock('book', true)"
                              ><IconBookLock :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                t('shiro.lock.book')
                              }}</DropdownMenuItem
                            >
                            <!-- No pane on a phone: it has room for one text. -->
                            <template v-if="!phone">
                              <DropdownMenuSeparator class="shiro-menu-sep" />
                              <DropdownMenuLabel class="shiro-menu-label">{{
                                t('write.menuGroups.pane')
                              }}</DropdownMenuLabel>
                              <DropdownMenuItem
                                class="shiro-menu-item with-icon"
                                data-testid="open-beside"
                                @select="ui.run('open-beside')"
                                ><IconColumns2
                                  :size="16"
                                  :stroke-width="1.8"
                                  aria-hidden="true"
                                />{{ t('beside.openBeside')
                                }}<span class="keys-hint">{{
                                  shortcuts.show('beside', platform.mac)
                                }}</span></DropdownMenuItem
                              >
                              <DropdownMenuItem
                                class="shiro-menu-item with-icon"
                                @select="ui.run('beside-this')"
                                ><IconPanelRight
                                  :size="16"
                                  :stroke-width="1.8"
                                  aria-hidden="true"
                                />{{ t('beside.keepThis') }}</DropdownMenuItem
                              >
                              <DropdownMenuItem
                                v-if="besideOpen"
                                class="shiro-menu-item with-icon"
                                @select="ui.run('close-beside')"
                                ><IconPanelRightClose
                                  :size="16"
                                  :stroke-width="1.8"
                                  aria-hidden="true"
                                />{{ t('beside.close') }}</DropdownMenuItem
                              >
                            </template>
                            <!-- Last, set apart, as on every scene's menu. -->
                            <template v-if="mayTrashHere(loadedId)">
                              <DropdownMenuSeparator class="shiro-menu-sep" />
                              <DropdownMenuItem
                                class="shiro-menu-item with-icon danger"
                                data-testid="scene-trash"
                                @select="trashHere(loadedId)"
                                ><IconTrash2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                                  t('board.trash')
                                }}</DropdownMenuItem
                              >
                            </template>
                          </DropdownMenuContent>
                        </DropdownMenuPortal>
                      </DropdownMenuRoot>
                    </span>
                  </Teleport>
                </div>
                <NoteLinks v-if="scene?.kind === 'note'" :note="scene" class="note-links-row" />
                <AgentNewsStrip
                  v-if="loadedId && agentNews.of(loadedId)"
                  :scene="loadedId"
                  :can-edit="can === 'edit' && !locked"
                  alone
                  @say="say"
                />
                <div
                  v-if="openAlt"
                  class="locked alt-banner"
                  role="status"
                  data-testid="alternative-banner"
                >
                  <span>{{
                    t('alternatives.banner', { name: openAlt.name, book: altInBook?.name ?? '' })
                  }}</span>
                  <span class="row-actions">
                    <button type="button" @click="altStore.open(loadedId!, null)">
                      {{ t('alternatives.backToBook', { name: altInBook?.name ?? '' }) }}
                    </button>
                    <button type="button" @click="compareAlternatives(loadedId!, openAlt.id)">
                      {{ t('alternatives.compare') }}
                    </button>
                    <button
                      v-if="can === 'edit' && !locked"
                      type="button"
                      class="strong"
                      data-testid="alternative-use-banner"
                      @click="useOpenAlt"
                    >
                      {{ t('alternatives.use') }}
                    </button>
                  </span>
                </div>
                <p v-if="loadFailed" class="locked failed" role="alert" data-testid="load-failed">
                  <Lock :size="14" :stroke-width="1.8" aria-hidden="true" />
                  <span>{{ t('write.loadFailed', loadFailed) }}</span>
                </p>
                <div
                  v-if="conflict"
                  class="locked conflict"
                  role="alert"
                  data-testid="outside-conflict"
                >
                  <span>{{ t('write.conflict.title') }}</span>
                  <span class="row-actions">
                    <button type="button" @click="keepMine">{{ t('write.conflict.mine') }}</button>
                    <button type="button" @click="takeTheirs">
                      {{ t('write.conflict.theirs') }}
                    </button>
                    <button type="button" @click="conflictCompare">
                      {{ t('write.compare.action') }}
                    </button>
                  </span>
                </div>
                <div
                  v-if="longWords && !longDismissed && !loadFailed"
                  class="locked"
                  role="status"
                  data-testid="long-scene"
                >
                  <span>{{
                    longChapters
                      ? t('write.longScene.title', { words: longWords.toLocaleString(lang) })
                      : t('write.longScene.noChapters', { words: longWords.toLocaleString(lang) })
                  }}</span>
                  <span class="row-actions">
                    <button
                      v-if="longChapters && can === 'edit' && !locked"
                      type="button"
                      data-testid="split-chapters"
                      :disabled="splittingChapters"
                      @click="splitLong"
                    >
                      {{ t('write.longScene.split', { n: longChapters }) }}
                    </button>
                    <button type="button" @click="dismissLong">
                      {{ t('write.longScene.dismiss') }}
                    </button>
                  </span>
                </div>
                <p v-if="locked" class="locked" role="status">
                  <Lock :size="14" :stroke-width="1.8" aria-hidden="true" />
                  <span>{{ t('shiro.lock.locked') }}</span>
                  <button type="button" @click="toggleLock">
                    {{ bookLocked ? t('shiro.lock.unlockBook') : t('shiro.lock.unlock') }}
                  </button>
                </p>
                <p v-else-if="can !== 'edit'" class="locked" role="status" data-testid="role-note">
                  <Eye :size="14" :stroke-width="1.8" aria-hidden="true" />
                  <span>{{ t(`roles.note.${can}`) }}</span>
                </p>
                <p
                  v-else-if="hidden && !ai.disabled"
                  class="locked"
                  role="status"
                  data-testid="hidden-note"
                >
                  <EyeOff :size="14" :stroke-width="1.8" aria-hidden="true" />
                  <span>{{ t('write.hiddenNote') }}</span>
                  <button type="button" @click="setSees('request')">
                    {{ t('write.showToShiro') }}
                  </button>
                </p>
                <p v-if="lastNote" class="locked last-note" role="note" data-testid="session-note">
                  <span>{{ t('sprint.lastTime', { note: lastNote.note }) }}</span>
                  <button type="button" @click="noteGone = [...noteGone, lastNote.at]">
                    {{ t('sprint.dismissNote') }}
                  </button>
                </p>
                <AlternativeDoc
                  v-if="openAlt && loadedId && spellReady"
                  :key="`alt:${loadedId}:${openAlt.id}`"
                  :scene="loadedId"
                  :alternative="openAlt.id"
                  :lang="lang"
                  :spell="speller"
                  :locked="locked || can !== 'edit'"
                  :label="
                    t('alternatives.textLabel', {
                      name: openAlt.name,
                      title: scene?.title || t('write.untitled'),
                    })
                  "
                />
                <SceneEditor
                  v-else-if="body !== null && spellReady"
                  :key="`${editorScene}:${editorKey}:${scriptFormat}`"
                  ref="editor"
                  :markdown="body"
                  :compare-with="bookMarks"
                  :format="scriptFormat || undefined"
                  :highlight-key="workspace.vault?.project.highlights"
                  :live="live.on.value ? live.textFor : null"
                  :who-wrote="
                    live.on.value && ui.authorship.whoWrote !== 'off'
                      ? ui.authorship.whoWrote
                      : null
                  "
                  :lang="lang"
                  :placeholder="placeholder"
                  :label="t('write.textLabel', { title: scene?.title || t('write.untitled') })"
                  :spell="speller"
                  :grammar="ui.editor.grammar && grammarStore.enabled"
                  :typography="ui.editor.typography"
                  :dashes="ui.editor.dashes"
                  :indented="ui.editor.paragraphs === 'indented'"
                  :typewriter="(ui.focus || ui.editor.focusAnywhere) && ui.editor.typewriter"
                  :dim="(ui.focus || ui.editor.focusAnywhere) && ui.editor.dim"
                  :dim-sentence="ui.editor.dimBy === 'sentence'"
                  :typewriter-at="{ top: 0.25, middle: 0.5, bottom: 0.7 }[ui.editor.typewriterAt]"
                  :system-spellcheck="ui.editor.systemSpellcheck"
                  :ruler="ui.editor.ruler"
                  :references="references"
                  :locked="locked"
                  :can="can"
                  :no-shiro="ai.disabled || hidden"
                  :scene="loadedId"
                  :comment-docs="loadedId ? [loadedId] : undefined"
                  :shared="isCloud"
                  :research="workspace.world?.root === 'Research'"
                  :authorship="ui.authorship.record"
                  :provenance="ui.markingAuthorship"
                  :provenance-focus="ui.authorship.focus"
                  :block-kinds="blockKinds"
                  @say="say"
                  @ready="onReady"
                  @marks="marksVersion++"
                  @place="(lookMark(), typing())"
                  @view="onView"
                  @shiro="onShiro"
                  @proposal="onProposal"
                  @comment="onComment"
                  @fact="onFact"
                  @mark="onMark"
                  @open-comment="onOpenComment"
                  @listen="reading.read('auto')"
                  @change="onChange"
                  @live="(_s: string | null, md: string) => (body = md)"
                  @add-word="(w: string) => workspace.addToDictionary(w)"
                  @command="onCommand"
                  @stash="onStash"
                  @load-failed="onLoadFailed"
                  @detached="
                    (ids: string[]) =>
                      comments.setDetached(
                        ids,
                        anchors.map((a) => a.id),
                      )
                  "
                />
              </div>
            </div>
            <!-- Out of the scroll, so it is always there: the scenes before and after this one. -->
            <div
              v-if="loadedId && scene?.kind === 'scene' && body !== null && !ui.focus"
              class="ms-foot"
            >
              <div class="column">
                <SceneStepper
                  :scene="loadedId"
                  :templates="sceneTemplateGroups"
                  @open="stepTo"
                  @title="openTitle"
                  @new="stepNew"
                  @template="(x) => void newScene(loadedId ?? undefined, x)"
                />
              </div>
            </div>
          </div>
        </template>
        <FocusPage v-if="focusPage && (scope || sceneId)" />
      </div>
      <WordCount
        v-if="scope || (sceneId && body !== null)"
        :chapter-words="chapterWords"
        :editor="scope ? (continuous?.editor ?? null) : sceneEditor"
        :scene="scope ? (continuousViewing ?? continuousCurrent) : loadedId"
        :many="!!scope"
        :live="ui.editor.liveCount"
      />
    </div>
    <!-- In the sheet's own column, beside the header too. On a phone it is a bottom sheet, above the
         shell's scrim. -->
    <Teleport :to="isPhone ? 'body' : '#sheet-side'" defer>
      <SceneDrawer :open="pageShown">
        <ScenePage
          :actions="pageActions"
          :menu-host="hostMenu"
          :level="pageLevel"
          :view="viewLevel"
          :step-scene="pathScene"
          :title="partView ? partView.title : scope ? continuous?.title : undefined"
          :scene="shownScene"
          :many="
            partView
              ? partView.ids
              : scope && pageLevel !== 'scene'
                ? (continuous?.ids ?? [])
                : null
          "
          :part="partId"
          :editor="dockEditor"
          :can-replay="!!replayable"
          :current="shownScene"
          :pinned="pinned"
          :flush="flushAll"
          :can-insert="!locked && can === 'edit'"
          :can-suggest="!locked && can === 'suggest'"
          :can-rewrite="canRewrite"
          versions
          @menu-slot="(on: boolean) => (menuInDrawer = on)"
          @open="openScene"
          @note="openNote"
          @tab="openNoteTab"
          @pin="(id: string | null) => setPin(id ? { kind: 'doc', id } : null)"
          @marker="openMarker"
          @insert="insertStashed"
          @cut-from-text="cutFromText"
          @say="say"
          @replay="openReplay"
          @close="ui.scenePage = false"
          @step="(to: 'view' | 'scene') => (viewPicked = to === 'view')"
          @restore-version="restoreFrom"
          @compare-versions="compareScene"
          @easier="easier"
        />
      </SceneDrawer>
    </Teleport>
    <FieldsDialog v-model:open="editingFields" />
    <BesidePane
      v-if="besideShown && (besideNow || comparePane)"
      class="beside-pane"
      :beside="comparePane ? { kind: 'doc', id: comparePane.scene } : besideNow!.beside"
      :none-for="comparePane ? null : besideNow!.none"
      :compare="compareShown"
      :can-restore="compareCanRestore"
      :refresh="compareRefresh"
      :book-text="takeBook"
      :lang="lang"
      :spell="spellReady ? speller : null"
      :read-only="besideReadOnly"
      @unpin="comparePane ? (comparePane = null) : setPin(null)"
      @close-compare="closeCompare"
      @pick-compared="pickCompared"
      @take-text="(md: string) => (takeLive = md)"
      @open="openInTab"
      @pick="picking = 'beside'"
      @new-alternative="newAlternative"
      @show="setPin"
      @say="say"
      @insert="(md: string, done: (ok: boolean) => void) => done(insertCited(md))"
    />
    <div
      v-if="dropping"
      class="beside-drop"
      :class="{ over: dropOver }"
      data-testid="beside-drop"
      @dragenter.prevent="dropOver = true"
      @dragover.prevent="itemDrag.item && (itemDrag.hint = t('drag.hint.beside'))"
      @dragleave="((dropOver = false), itemDrag.item && (itemDrag.hint = ''))"
      @drop="onDrop"
    >
      <DropSpot bare no-files :items="(i: DragItem) => !!itemBeside(i)" />
      <span>{{ t('tabs.dropBeside') }}</span>
    </div>

    <div v-if="reading.state.value !== 'idle'" class="reading" :class="{ quiet: ui.focus }">
      <ReadAloudBar
        :playing="reading.state.value === 'playing'"
        :rate="ui.speech.rate"
        :voice="reading.voice.value"
        :voices="reading.voices.value"
        :where="readingWhere"
        :away="ui.speech.follow && !reading.following.value"
        :keys="shortcuts.show('read-aloud', platform.mac)"
        @toggle="reading.toggle()"
        @skip="reading.skip"
        @rate="reading.setRate"
        @voice="reading.setVoice"
        @back="reading.backToReading()"
        @stop="reading.stop()"
      />
    </div>

    <div v-if="dictation.open.value" class="reading" :class="{ quiet: ui.focus }">
      <DictationBar
        :state="dictation.state.value"
        :sound="dictation.sound.value"
        :kind="dictation.kind.value"
        :dictated="dictation.dictated.value"
        :no-ai="ai.toolsOff || hidden"
        :keys="shortcuts.show('dictate', platform.mac)"
        @toggle="toggleDictation"
        @tidy="tidyDictation"
        @close="dictation.close()"
      />
    </div>

    <AuthorshipReplay :scene="replaying" :title="replayTitle" @close="replaying = null" />

    <div
      class="status"
      :class="{
        raised: reading.state.value !== 'idle' || dictation.open.value,
      }"
      role="status"
      aria-live="polite"
      :data-save="saveState"
    >
      <span v-if="saveState === 'error'" class="error">
        {{ t('write.save.error') }}
        <button type="button" @click="flushAll()">{{ t('states.retry') }}</button>
      </span>

      <span v-else class="sr-only">{{ saveLabel }}</span>
    </div>

    <CompareDialog
      v-if="comparePane"
      v-model:open="compareWindow"
      :versions="comparePane.versions"
      :initial="comparePane.base"
      :current="comparePane.current"
      :current-label="comparePane.currentLabel"
      :forward="comparePane.forward"
      :can-restore="compareCanRestore"
      :hint="comparePane.hint"
      :restore-key="comparePane.restoreKey"
      @restore="comparePane.restore"
    />
    <DialogRoot :open="!!naming" @update:open="(o: boolean) => !o && (naming = null)">
      <DialogPortal>
        <DialogOverlay class="shiro-overlay" />
        <DialogContent class="shiro-dialog" :aria-describedby="undefined">
          <DialogTitle class="shiro-dialog-title">{{
            naming && naming.ids.length > 1
              ? t('write.snapshotMany', { n: naming.ids.length })
              : t('write.takeSnapshot')
          }}</DialogTitle>
          <form v-if="naming" @submit.prevent="confirmSnapshot">
            <label class="shiro-field">
              {{ t('write.snapshotNameLabel') }}
              <input
                v-model="naming.name"
                class="shiro-input"
                name="snapshot-name"
                :placeholder="d(new Date(), 'long')"
                autofocus
              />
            </label>
            <div class="shiro-dialog-actions">
              <DialogClose class="shiro-button">{{ t('write.close') }}</DialogClose>
              <button type="submit" class="shiro-button primary">
                {{ t('write.takeSnapshot') }}
              </button>
            </div>
          </form>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
    <DialogRoot :open="!!unused" @update:open="(o: boolean) => !o && closeUnused()">
      <DialogPortal>
        <DialogOverlay class="shiro-overlay" />
        <DialogContent class="shiro-dialog" :aria-describedby="undefined">
          <DialogTitle class="shiro-dialog-title">{{ t('cleanImages.title') }}</DialogTitle>
          <p v-if="unused && !unused.length" class="shiro-dialog-empty">
            {{ t('cleanImages.none') }}
          </p>
          <template v-else-if="unused">
            <p class="when">{{ t('cleanImages.hint') }}</p>
            <label class="unused-all"
              ><input v-model="unusedAll" type="checkbox" data-testid="unused-all" />
              {{ t('cleanImages.selectAll') }}</label
            >
            <ul class="unused-images" data-testid="unused-images">
              <li v-for="u in unused" :key="u.path">
                <label
                  ><input v-model="u.on" type="checkbox" />
                  <img v-if="u.url" :src="u.url" alt="" class="unused-thumb" />
                  <span v-else class="unused-thumb" aria-hidden="true" />
                  <span class="unused-name">{{ u.path.split('/').pop() }}</span>
                  <small>{{ sizeLabel(u.size, locale) }}</small></label
                >
              </li>
            </ul>
          </template>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button">{{ t('write.close') }}</DialogClose>
            <button
              v-if="unusedPicked.length"
              type="button"
              class="shiro-button primary"
              data-testid="unused-remove"
              @click="removeUnused"
            >
              {{
                t(
                  'cleanImages.remove',
                  {
                    n: unusedPicked.length,
                    size: sizeLabel(
                      unusedPicked.reduce((n, u) => n + u.size, 0),
                      locale,
                    ),
                  },
                  unusedPicked.length,
                )
              }}
            </button>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
    <CiteDialog v-model:open="citing" @insert="insertCitation" />
    <HindiCopyDialog
      v-if="workspace.vault?.project.language === 'hi'"
      v-model:open="siteCopy"
      :scene="siteScene"
      @say="say"
    />
    <SiteCopyDialog v-else v-model:open="siteCopy" :scene="siteScene" @say="say" />
    <RecordFactDialog
      v-if="loadedId"
      v-model:open="recording"
      :scene="loadedId"
      :quote="factQuote"
      @done="say"
    />
    <MarkDialog
      v-if="loadedId"
      v-model:open="marking"
      :scene="loadedId"
      :quote="markQuote"
      :writer="shiro.book()?.hooks?.writer?.()"
      @done="say"
    />
    <SaveTemplateDialog
      v-if="scene"
      v-model:open="savingTemplate"
      :kind="scene.kind === 'note' ? 'note' : 'scene'"
      :name="scene.title"
      :source="templateSource"
      :keeps="templateKeeps"
      @saved="savedTemplate"
    />
    <BesidePicker v-model:open="pickerOpen" :current="scope ? null : loadedId" @choose="setPin" />
    <UploadPreview />
    <ReviewPill
      v-if="waiting.pill"
      class="write-review"
      :count="waiting.count"
      :index="waiting.index"
      :no-keep="waiting.noKeep"
      :ai="waiting.ai"
      @step="waiting.step"
      @keep-all="waiting.keepAll()"
      @discard-all="waiting.discardAll()"
    />
  </div>
</template>

<style scoped>
/* The review pill rides above the scene stepper and the footer (docs/review). */
.write-review {
  bottom: 84px;
}
.locked {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 16px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.locked span {
  flex: 1;
}
.locked button {
  white-space: nowrap;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 26px;
}
.snap-name {
  display: block;
  width: 100%;
  padding: 2px 4px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.snap-name:hover,
.snap-name:focus {
  border-color: var(--line-control);
}
.locked.conflict {
  flex-wrap: wrap;
  color: var(--ink);
}
.locked.conflict .row-actions {
  flex: none;
  display: flex;
  gap: 6px;
}
.locked.failed {
  color: var(--ink);
}
.write {
  position: relative;
  flex: 1;
  /* Without these the scene title's natural width holds the sheet open past a phone's edge. */
  min-width: 0;
  min-height: 0;
  display: flex;
}
.beside-drop {
  position: absolute;
  top: 8px;
  right: 8px;
  bottom: 8px;
  z-index: 5;
  width: min(380px, 40%);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  border: 2px dashed var(--line-strong);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--sheet) 88%, transparent);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-align: center;
}
.beside-drop.over {
  border-color: var(--focus);
  color: var(--ink);
}
.main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.sheet {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}
/* A strip about work running (next scenes, analysis) comes under the header that floats over the top. */
.main > .next-strip,
.main > .analysis-strip {
  margin-top: 44px;
}
.ms {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  /* Write's 44px header floats over the sheet's top, and the title starts 28px under it: 72px down
     the sheet. */
  padding: 72px 48px 0;
  /* What scrolls into view (a scene, the title page) lands under that header, not behind it. */
  scroll-padding-top: 44px;
  transition: padding var(--dur-drawer) var(--ease);
  /* The text fades out where it meets the bottom bar, and under the header at the top, instead of
     being cut off by the edge. Eased stops, so there is no visible line where the fade begins. The
     scrollbar's strip on the right stays whole. Nothing rests in either band: the title starts 72px
     down and the editor leaves a third of the screen free under the last line. */
  --fade-top: 56px;
  --fade-bottom: 64px;
  -webkit-mask-image: var(--edge-fade), linear-gradient(black, black);
  mask-image: var(--edge-fade), linear-gradient(black, black);
  -webkit-mask-size:
    calc(100% - 14px) 100%,
    14px 100%;
  mask-size:
    calc(100% - 14px) 100%,
    14px 100%;
  -webkit-mask-position:
    left top,
    right top;
  mask-position:
    left top,
    right top;
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
  --edge-fade: linear-gradient(
    to bottom,
    transparent 0,
    rgb(0 0 0 / 0.18) calc(var(--fade-top) * 0.3),
    rgb(0 0 0 / 0.55) calc(var(--fade-top) * 0.6),
    black var(--fade-top),
    black calc(100% - var(--fade-bottom)),
    rgb(0 0 0 / 0.6) calc(100% - var(--fade-bottom) * 0.55),
    rgb(0 0 0 / 0.22) calc(100% - var(--fade-bottom) * 0.25),
    transparent 100%
  );
}
/* One scene: the text scrolls, and the scene steps stay under it, above the bottom bar. */
.ms-wrap {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.ms-wrap > .ms {
  min-height: 0;
}
.ms-foot {
  flex: none;
  padding: 0 48px;
  transition: padding var(--dur-drawer) var(--ease);
}
.preview-over {
  position: absolute;
  inset: 0;
  z-index: 3;
  overflow-y: auto;
  padding: 72px 48px 0;
  background: var(--sheet);
}
.column {
  max-width: var(--manuscript-measure, 640px);
  margin: 0 auto;
}
/* Paper page in Ink: the column is a sheet of paper lying on the dark desk. Its padding sits outside
   the measure, so the lines keep their length. */
/* Lines down the page: the strip takes the width there is, more lines of it on screen. */
.column:has(.scene-editor.vertical) {
  max-width: min(100%, 1120px);
}
.column:has(> .scene-editor.vertical) .title-row {
  margin-bottom: 8px;
}
.column:has(> .scene-editor.vertical) .scene-title {
  text-align: right;
}
/* The whole book holds the strip still between the header and the bottom bar. */
.ms:has(.scene-editor.vertical.continuous) {
  --vertical-around: 184px;
  scroll-snap-type: y proximity;
}
.ms :deep(.scene-editor.vertical.continuous) {
  scroll-snap-align: center;
  margin-bottom: 64px;
}
.write[data-page='paper'] .ms > .column {
  box-sizing: content-box;
  min-height: calc(100% - 40px);
  margin-bottom: 40px;
  padding: 48px 56px 0;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
}
.title-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 30px;
}
/* In the sheet's header (teleported), between the save state and the pane menu. */
.title-tools {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.scene-title {
  flex: 1;
  min-width: 0;
  /* A field crops its text to its line box, padding or not: a line tall enough for the serif's
     descenders, the margin keeping the layout's line. */
  margin: calc((50px - 1.4em) / 2) 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-scene-title);
  line-height: 1.4;
  letter-spacing: -0.01em;
  outline: none;
}
/* A note's title is a size down from a scene's, so a note never passes for a scene. */
.scene-title.note {
  margin-block: calc((40px - 1.4em) / 2);
  font: var(--type-page-title);
  line-height: 1.4;
}
.note-links-row {
  margin: var(--space-2) 0 var(--space-4);
}
.scene-title::placeholder {
  color: var(--ink-faint);
}
/* In the header: the scene's menu (its star, the pane beside and everything about the scene). */
.scene-menu {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.scene-menu:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.scene-menu:hover,
.scene-menu[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.shiro-menu-item > svg.starred {
  color: var(--vermilion);
}
/* These go along with the drawer's slide, so the text does not jump as it starts. */
/* The lines view always sits in the middle of the sheet's height; the tree starts at the top. */
.outline-ticks {
  flex: 0 0 var(--outline-width);
  align-self: center;
  max-height: 100%;
  padding-left: var(--nav-inset);
  transition:
    flex-basis var(--dur-drawer) var(--ease),
    padding var(--dur-drawer) var(--ease),
    opacity var(--dur-drawer) var(--ease),
    visibility var(--dur-drawer);
}
.outline-ticks.as-tree {
  flex-basis: var(--nav-width);
  align-self: stretch;
  margin-top: 0;
  max-height: none;
  padding-top: 8px;
  padding-right: 12px;
}
.no-outline .outline-ticks {
  flex-basis: 0;
  padding-left: 0;
  opacity: 0;
  visibility: hidden;
}
/* Focus over a nook: the text is a floating page, placed and dressed by the writer (FocusPage.vue
   sets --fp-* on .main). The word count sits at the page's foot; the outline keeps the left edge. */
.focus-page .main {
  position: relative;
  --fp-tint: var(--focus-veil);
  --fp-edge: color-mix(in srgb, var(--focus-glass) 40%, transparent);
}
.focus-page .main[data-tint='paper'] {
  --fp-tint: color-mix(in srgb, var(--focus-paper) 92%, transparent);
  --fp-edge: color-mix(in srgb, var(--print-ink) 8%, transparent);
  --fp-tab-ink: var(--print-ink);
}
.focus-page .main[data-tint='dusk'] {
  --fp-tint: color-mix(in srgb, var(--focus-dusk-veil) var(--focus-veil-amount, 66%), transparent);
  --fp-edge: color-mix(in srgb, var(--focus-glass) 10%, transparent);
  --fp-tab-ink: var(--focus-dusk-ink);
}
/* No page behind the text: the tab on its edge keeps a little glass of its own. */
.focus-page .main[data-tint='clear'] {
  --fp-tint: transparent;
  --fp-tab: color-mix(in srgb, var(--sheet) 78%, transparent);
}
/* Paper is read in dark ink and dusk in light ink, whatever the scene behind. */
.focus-page .main[data-tint='paper'] .ms,
.focus-page .main[data-tint='paper'] .word-count {
  color-scheme: light;
  --ink: var(--print-ink);
  --ink-muted: color-mix(in srgb, var(--print-ink) 72%, transparent);
  --ink-faint: color-mix(in srgb, var(--print-ink) 52%, transparent);
}
.focus-page .main[data-tint='dusk'] .ms,
.focus-page .main[data-tint='dusk'] .word-count {
  color-scheme: dark;
  --ink: var(--focus-dusk-ink);
  --ink-muted: color-mix(in srgb, var(--focus-dusk-ink) 74%, transparent);
  --ink-faint: color-mix(in srgb, var(--focus-dusk-ink) 56%, transparent);
}
.focus-page .sheet {
  position: relative;
}
.focus-page .ms {
  position: absolute;
  left: var(--fp-left);
  top: var(--fp-top);
  width: var(--fp-width);
  height: var(--fp-height);
  z-index: 1;
  padding: 56px var(--space-7) 56px;
  border-radius: var(--fp-radius, 10px);
  scroll-padding-top: 24px;
  animation: page-rise 0.6s var(--ease) both;
}
.focus-page .column {
  max-width: none;
}
.focus-page .word-count {
  position: absolute;
  z-index: 2;
  left: var(--fp-left);
  width: var(--fp-width);
  top: calc(var(--fp-top) + var(--fp-height) - 40px);
  min-height: 40px;
  padding: 0 var(--space-4);
}
/* The outline in one ink that follows the scene: names on hover, gone while the writer types. */
.focus-page .outline-ticks {
  position: relative;
  z-index: 2;
  --line-strong: color-mix(in srgb, var(--ink) 46%, transparent);
  transition: opacity 0.6s var(--ease);
}
.focus-page .outline-ticks:hover :deep(.lb) {
  opacity: 1;
}
.typing .focus-page .outline-ticks {
  opacity: 0;
}
@keyframes page-rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .focus-page .ms {
    animation: none;
  }
}
.slim-margins .ms,
.slim-margins .ms-foot {
  padding-left: var(--space-5);
  padding-right: var(--space-5);
}
.status {
  position: absolute;
  left: 50%;
  bottom: 44px;
  transform: translateX(-50%);
  font: var(--type-ui-body);
  pointer-events: none;
}
.status.raised {
  bottom: 92px;
}
.reading {
  position: absolute;
  left: 50%;
  bottom: 44px;
  z-index: 10;
  transform: translateX(-50%);
  transition: opacity var(--dur-press) var(--ease);
}
/* In Focus the player steps back while it reads, and comes forward under the pointer. */
.reading.quiet:not(:hover, :focus-within) {
  opacity: 0.35;
}
.status > span:not(.sr-only) {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink);
  box-shadow: var(--shadow-float);
  pointer-events: auto;
}
.status .error button {
  border: 0;
  background: transparent;
  color: var(--on-ink);
  font: inherit;
  text-decoration: underline;
}
.snapshots {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: calc(50 * var(--vh));
  overflow-y: auto;
}
.snapshots li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
}
.row-actions {
  display: flex;
  flex-shrink: 0;
  gap: var(--space-2);
}
.snapshots b {
  display: block;
  font: var(--type-ui-body);
  font-weight: 500;
}
.history-title {
  margin: 20px 0 2px;
}
.when {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
@media (max-width: 1023px) {
  .outline-ticks {
    display: none;
  }
}
@media (max-width: 699px) {
  /* Phone: the player spans the screen just above the word count. */
  .reading {
    position: fixed;
    left: var(--space-4);
    right: var(--space-4);
    bottom: calc(
      56px + env(safe-area-inset-bottom, 0) + var(--keyboard-inset, 0px) + var(--dock-height, 0px)
    );
    transform: none;
  }
  .au-dock {
    position: fixed;
    bottom: calc(
      56px + env(safe-area-inset-bottom, 0) + var(--keyboard-inset, 0px) + var(--dock-height, 0px)
    );
  }
  .au-dock.raised {
    bottom: calc(
      120px + env(safe-area-inset-bottom, 0) + var(--keyboard-inset, 0px) + var(--dock-height, 0px)
    );
  }
  /* On a phone, Notes cover the sheet, and the pane beside waits for a wider screen. */
  .beside-pane {
    display: none;
  }
  /* The phone's header keeps its own row. */
  .ms {
    padding: 24px var(--space-4) 0;
    scroll-padding-top: 0;
  }
  .ms-foot {
    padding: 0 var(--space-4);
  }
  .scene-title:not(.note) {
    margin-block: calc((38px - 1.4em) / 2);
    font-size: 32px;
  }
}

.unused-all {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 4px 0 8px;
}
.unused-images {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: calc(50 * var(--vh));
  overflow: auto;
}
.unused-images label {
  display: grid;
  grid-template-columns: auto 40px 1fr auto;
  gap: 10px;
  align-items: center;
  padding: 6px 0;
}
.unused-thumb {
  width: 40px;
  height: 40px;
  border-radius: 4px;
  object-fit: cover;
  background: var(--paper-2, rgba(0, 0, 0, 0.05));
}
.unused-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.unused-images small {
  color: var(--ink-3, inherit);
  font-variant-numeric: tabular-nums;
}
</style>

<style>
/* Print (Mod-P): the text and its title alone, without marks, panels or the app around it. */
@media print {
  body * {
    visibility: hidden;
  }
  .write .ms,
  .write .ms * {
    visibility: visible;
  }
  .write .ms {
    position: absolute;
    inset: 0 auto auto 0;
    width: 100%;
  }
  .write .ms .scene-menu,
  .write .ms .locked,
  .write .ms [data-testid='word-count'],
  .write .ms .ruler {
    display: none !important;
  }
  .write .spell-error,
  .write .grammar-issue,
  .write .comment-mark,
  .write .mention,
  .write .search-match,
  .write .au {
    background: none !important;
    text-decoration: none !important;
    border: 0 !important;
  }
  .write .ai-new,
  .write .ai-ghost {
    display: none !important;
  }
  .write .ai-old {
    text-decoration: none !important;
  }
}
@page {
  margin: 2cm;
  @bottom-center {
    content: counter(page);
  }
}
.book-news {
  position: sticky;
  top: 8px;
  z-index: 3;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--ink) 10%, transparent);
}
.alt-banner .strong {
  font-weight: 600;
}
</style>
