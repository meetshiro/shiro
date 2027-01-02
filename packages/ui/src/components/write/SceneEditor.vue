<script lang="ts">
import { langOf } from '@shiro/core'
/**
 * What the slash menu asks of the Write lens: scenes, chapters, snapshots, citations. In the
 * continuous view, `scene` is the scene the caret is in.
 */
export type SceneCommand =
  | {
      name: 'new-scene' | 'new-chapter' | 'start-chapter' | 'snapshot' | 'cite' | 'merge-scene'
      scene?: string
    }
  /** `fromBreak`: the writer typed a scene break (`***`), which goes with neither part. */
  | { name: 'split-scene'; head: string; tail: string; scene?: string; fromBreak?: boolean }
  | { name: 'rename-scene'; scene: string; title: string }
  | { name: 'rename-folder'; folder: string; title: string }
  | { name: 'snapshot-view' }
  | { name: 'markers' | 'stash' }
</script>

<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { useMakeSkillStore } from '../../stores/makeSkill'
import KeepMarks from '../base/KeepMarks.vue'
import { useWaitingStore } from '../../stores/waiting'
import { stillMotion } from '../../motion'
import MenuRow from '../menu/MenuRow.vue'
import OpenItems from '../menu/OpenItems.vue'
import PointMenu from '../menu/PointMenu.vue'
import { DropdownMenuLabel, DropdownMenuSeparator } from 'reka-ui'
import type { TabTarget } from '../../composables/useDeskTabs'
import { actionDescription, actionTitle, type Action } from '@shiro/ai'
import {
  acceptWord,
  authorshipInfo,
  BLOCK_KINDS,
  isAuthorshipLoad,
  showAuthorship,
  clearSlashQuery,
  closeSlashMenu,
  openSlashMenu,
  closeLinkMenu,
  insertLink,
  LinkMenu as LinkTrigger,
  type LinkQuery,
  checkLoad,
  checkMarkdownLoad,
  createSceneEditor,
  applyRuby,
  caretBox,
  readingsFor,
  rubyTarget,
  setVertical,
  LiveBinding,
  resolveAll,
  resolveSuggestion,
  suggestionAt,
  suggestions,
  type Suggestion,
  marksAt,
  mentionAt,
  linkAt,
  nextIssue,
  recheckSpelling,
  spellingAt,
  wordAt,
  copyAsMarkdown,
  fixTypographyRange,
  replaceMarkdown,
  replaceSectionMarkdown,
  blockSpot,
  blockAt,
  PeerMarks,
  PeerCursors,
  Arrivals,
  addArrivals,
  AuthorMarks,
  setAuthorMarks,
  type AuthorMark,
  peerCursorsKey,
  peersKey,
  setPeerCursors,
  setPeerMarks,
  type PeerCursor,
  CurrentBlock,
  editorMarkdown,
  leaveHistory,
  takeHistory,
  Grammar,
  grammarIssueAt,
  recheckGrammar,
  refreshGrammar,
  References,
  refreshReferences,
  selectedText,
  setAiMarks,
  setComments,
  setStoryMarks,
  revealComment,
  ShiroAi,
  ShiroWrites as ShiroWritesExtension,
  ShiroComments,
  ShiroStoryMarks,
  ShiroGhost,
  ReadAloud,
  Dictation,
  ProseHighlights,
  SceneBreakSplit,
  SlashMenu as SlashTrigger,
  Spellcheck,
  textBeforeCursor,
  docToMarkdown,
  findMarker,
  findFolded,
  findAllInDoc,
  spotlight,
  insertMarkdown,
  markdownToDoc,
  isWebImage,
  sceneAt,
  sceneMarks,
  showMark,
  moveMoment,
  markAt,
  type SceneMark,
  sceneRange,
  sectionMarkdown,
  setSectionBreaks,
  type SectionBreak,
  isScript,
  type PMNode,
  type SceneSource,
  type SlashQuery,
  type AiProposal,
  type CommentAnchor,
  type StoryMarkAnchor,
  type ReferencesOptions,
  type GrammarIssue,
  type GhostKey,
  type SpellChecker,
  TypingEffect,
  setCompareWith,
  type CompareWith,
  versesAt,
  type HindiKeys,
} from '@shiro/editor'
import type { LiveText, ProseFinding } from '@shiro/core'
import type { Editor } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { NodeSelection, type Transaction } from '@tiptap/pm/state'
import {
  Archive,
  Inbox as InboxIcon,
  ArrowLeftRight,
  Ban,
  Bold,
  BookPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  CaseUpper,
  Ellipsis,
  Code,
  Highlighter,
  Italic,
  Keyboard,
  Music2,
  Link as LinkIcon,
  ListTodo,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
  Wand2,
  Heading4,
  Heading5,
  Heading6,
  Copy,
  Languages,
  ListTree,
  AlignCenter,
  AlignLeft,
  AlignRight,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalStart,
  PanelTop,
  BetweenVerticalEnd,
  BookA,
  ClipboardPaste,
  Link,
  BookMarked,
  Columns3,
  Clapperboard,
  Feather,
  FilePlus,
  FileText,
  FolderInput,
  FolderPlus,
  Heading1,
  Heading2,
  Heading3,
  History,
  ImagePlus,
  Info,
  List,
  ListEnd,
  ListOrdered,
  Mail,
  MessageSquare,
  MessagesSquare,
  PenLine,
  Tag,
  Pilcrow,
  Quote,
  Rows3,
  Merge,
  Scissors,
  SeparatorHorizontal,
  Bookmark,
  Table,
  TextQuote,
  Trash2,
  Ungroup,
  Volume2,
  Workflow,
  CalendarRange,
  Network,
  ArrowRightLeft,
  Blocks,
  Heading,
  AtSign,
  BellRing,
  Camera,
  Heart,
  MessageSquareText,
  Newspaper,
  Search,
  Shapes,
  Smartphone,
  Star,
} from 'lucide-vue-next'
import {
  computed,
  getCurrentInstance,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { usePlatform } from '../../platform'
import { useManuscriptImages } from '../../composables/useManuscriptImages'
import { useHindiTyping } from '../../composables/useHindiTyping'
import HindiKeysDialog from './HindiKeysDialog.vue'
import HindiVerseDialog from './HindiVerseDialog.vue'
import { useNotebookName } from '../../composables/useNotebookName'
import type { Can } from '../../composables/useProjectRole'
import { matches } from '../../composables/useShortcuts'
import { useInboxStore } from '../../stores/inbox'
import { useActionsStore } from '../../stores/actions'
import { useGrammarStore } from '../../stores/grammar'
import { peerName, usePresenceStore } from '../../stores/presence'
import { useShortcutsStore } from '../../stores/shortcuts'
import { pageAxis, verticalWheel } from '../../composables/pageAxis'
import { useUiStore, type ReplaceStart } from '../../stores/ui'
import { useFocusStore } from '../../stores/focus'
import { useNextScenesStore } from '../../stores/nextScenes'
import { useShiroStore } from '../../stores/shiro'
import { useAiStore } from '../../stores/ai'
import { DIAGRAM_STARTERS, drawDiagram, starterCode } from '../../diagrams/mermaid'
import { usePassesStore } from '../../stores/passes'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import {
  HIGHLIGHT_COLORS,
  closestWords,
  spellingOf,
  wordKey,
  type LanguageWords,
  type LexWord,
  templateText,
  plannedScene,
  sceneVariables,
  wikilinkFor,
  appScreen,
  handleOn,
  chapterStartAt,
  SCREEN_KINDS,
  TEXT_STYLES,
  type ScreenKind,
  type HighlightColor,
  type HighlightKey,
  type AvailableTemplate,
  type TextTemplate,
  mainImage,
  type Entry,
} from '@shiro/core'
import { useLinks, type LinkOption } from '../../composables/useLinks'
import AuthorshipCard from './AuthorshipCard.vue'
import BreakMark from './BreakMark.vue'
import BreakStyleGrid from './BreakStyleGrid.vue'
import { useSceneBreak, type BreakChoice } from '../../composables/useSceneBreak'
import { useProseStore } from '../../stores/prose'
import FindBar from './FindBar.vue'
import SceneIndex from './SceneIndex.vue'
import KeyboardBar from './KeyboardBar.vue'
import { dockHeight, useDock } from '../../composables/useDock'
import { useKeyboardInset } from '../../composables/useKeyboardInset'
import FootnotePopover from './FootnotePopover.vue'
import ImageInsertDialog from './ImageInsertDialog.vue'
import ImageCreate from '../world/ImageCreate.vue'
import ImagePopover from './ImagePopover.vue'
import ShiroInline from './ShiroInline.vue'
import ShiroWrites from './ShiroWrites.vue'
import { agentBrand } from './agentBrand'
import SlashMenu from './SlashMenu.vue'
import WikiLinkMenu from './WikiLinkMenu.vue'
import ThesaurusMenu from './ThesaurusMenu.vue'
import LexiconCard from './LexiconCard.vue'
import CommentMargin from '../comments/CommentMargin.vue'
import {
  templatePlaces,
  type SlashCommand,
  type SlashFamily,
  type SlashGroup,
} from './slashCommands'
import { fitCase, thesaurusLang, type Lookup, type ThesaurusLang } from '../../thesaurus'
import { thesaurusFor } from '../../dictionaries/store'
import { DRAFT_ANCHOR } from '../../stores/comments'
import { useDictionariesStore } from '../../stores/dictionaries'
import { dropSpots } from '../../drop/fileDrag'
import {
  folderMenu,
  itemDrag,
  itemSpots,
  passageCutters,
  startItemDrag,
  type DragItem,
  type PassageCutter,
} from '../../drop/itemDrag'
import { fromRect, pagePoint, pageRect, pageWindow } from '../../uiZoom'

// One scene's text in the editor. Recreated per scene (keyed by the parent) so undo history and
// typography never leak from one scene into another.

const props = defineProps<{
  markdown: string
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  placeholder: string
  label: string
  spell?: SpellChecker | null
  /** Underline grammar and style with the project's checkers; read when the editor is created. */
  grammar?: boolean
  /** Mentions of World entries and citations of sources. */
  references?: Partial<ReferencesOptions>
  /** Locked for the writer and Shiro alike: read only. */
  locked?: boolean
  /** Shiro is off for this project: no selection toolbar. */
  noShiro?: boolean
  /** The scene's id, for Write and Rewrite. */
  scene?: string | null
  /** The scenes this editor holds, when their comments show beside the text (Write). */
  commentDocs?: string[]
  /** What each highlight colour means in this project, for the colour buttons' names. */
  highlightKey?: HighlightKey
  /** A shared cloud project: the toolbar offers Suggest, for a change others review. */
  shared?: boolean
  /**
   * What the writer's role lets them do here (spec section 12): edit (default), suggest new words,
   * comment, or only read. Anything but edit keeps the text read only.
   */
  can?: Can
  /** Smart typography as the writer types; read when the editor is created. */
  typography?: boolean
  dashes?: boolean
  /** Paragraphs indented, not spaced. */
  indented?: boolean
  /** Keep the line being written at mid-height. */
  typewriter?: boolean
  /** Fade every paragraph but the one being written. */
  dim?: boolean
  /** A band behind the line the caret is on. */
  ruler?: boolean
  /** The project keeps sources (Research): the slash menu offers Cite. */
  research?: boolean
  /** Several scenes as one text (the continuous view), in place of `markdown`. */
  scenes?: SceneSource[]
  /** One scene's format when it is a script (`screenplay`, `stage-play`): its text is Fountain. */
  format?: string
  /** A note beside the scene: formatting and footnotes only, no Shiro, no selection toolbar. */
  simple?: boolean
  /** Record how text arrives (the authorship record); read when the editor is created. */
  authorship?: boolean
  /** Show how the text arrived over it, with one origin brought forward if `provenanceFocus`. */
  provenance?: boolean
  provenanceFocus?: string | null
  /** Dimming fades all but the sentence being written, not the paragraph. */
  dimSentence?: boolean
  /** Where typewriter scrolling keeps the line: a share of the height (0.5, the middle). */
  typewriterAt?: number
  /** The system's own spellchecker and autocorrect in the text (phones expect them). */
  systemSpellcheck?: boolean
  /** Continuous view: a scene shown but not to be changed here. */
  readOnlyScene?: (id: string) => boolean
  /** Continuous view: whether a part or chapter may be renamed from its heading in the text. */
  mayRenameFolder?: (id: string) => boolean
  /** Kinds of special block the project uses beyond Shiro's own (`> [!sidebar]`). */
  blockKinds?: string[]
  /**
   * Live editing (docs/coediting/README.md): a scene's shared text, to bind the editor to (each
   * scene's own in the continuous view). Read when the editor is created.
   */
  live?: ((scene: string) => LiveText | null) | null
  /**
   * Live editing: recent edits underlined in their author's colour, the co-authors' only or
   * everyone's (docs/coediting/README.md). Off when absent.
   */
  whoWrote?: 'others' | 'everyone' | null
  /**
   * Compare while writing (docs/alternatives): another text, whose differences from this one are
   * marked in it, both still editable. In a view of several scenes, one scene's.
   */
  compareWith?: CompareWith | null
}>()
const ai = useAiStore()
/**
 * Shiro's tools in the text (the write bar, slash actions, rewrites): hidden where Shiro is, and
 * when AI is on in the chat only. Asking about a selection goes to the chat, so it stays.
 */
const noTools = computed(() => !!props.noShiro || ai.toolsOff)
const emit = defineEmits<{
  change: [markdown: string]
  ready: [editor: Editor]
  addWord: [word: string]
  /** The selection or cursor moved: what Shiro would see. */
  view: [v: { selection: string; before: string }]
  /** A click on a proposal in the text. */
  proposal: [id: string]
  /** The selection toolbar's Ask Shiro (decision D6). */
  shiro: [action: 'ask']
  /** Comment on the selected words, or suggest new ones; `pos` is where they start (one scene). */
  comment: [quote: string, suggest?: boolean, pos?: number]
  /** A click on a commented passage. */
  openComment: [id: string]
  /** Record a fact… on the selected words (docs/analysis 7.4). */
  fact: [quote: string]
  /** Mark as… on the selected words (docs/analysis 14.1). */
  mark: [quote: string]
  /** Read the selection aloud. */
  listen: []
  /** A command from the slash menu that reaches beyond this scene's text. */
  command: [c: SceneCommand]
  /** Passages cut to the stash: their Markdown, and the scene they came from. */
  stash: [markdown: string, scene: string | null]
  /** Continuous view: one scene's text changed. */
  sceneChange: [id: string, markdown: string]
  /** Continuous view: the scene the caret is in. */
  currentScene: [id: string | null]
  /** The moments or headings may have changed: the outline asks again (moments.ts). */
  marks: []
  /** The caret moved or the text changed: the outline's moment or heading may be another one. */
  place: []
  /** Continuous view: an edit that would cross from one scene into the next was refused. */
  blocked: []
  /** The writer went back to the one in the book, from a scene showing an alternative. */
  alternativeBack: [scene: string]
  /**
   * The editor could not hold all of the file's text (`scenes`: the ones it lost, in the
   * continuous view). The text stays read only, so nothing is saved over the file.
   */
  loadFailed: [check: { expected: number; got: number; scenes?: string[] }]
  /** Comments whose passage is no longer in the text. */
  detached: [ids: string[]]
  /** Something to tell the writer in the status line. */
  say: [text: string]
  /** Continuous view: an edit in a read-only scene was refused. */
  readOnly: [id: string]
  /** Live editing: another writer's change came into a scene (null: the one scene). */
  live: [scene: string | null, markdown: string]
}>()
const { t, te, tm, rt, locale } = useI18n()
// A highlighted passage's tooltip. A book has thousands of findings and a few dozen distinct
// tooltips: each is worded once, until the language changes.
const proseTips = new Map<string, string>()
watch(locale, () => proseTips.clear())
/** What a note on Japanese notation is about, and what it would read once fixed. */
function notationTip(m: ProseFinding): string {
  const what = t(`${props.lang === 'hi' ? 'hindi' : 'japanese'}.kinds.${m.key}`)
  return m.hint?.trim() ? t('japanese.fixTo', { what, hint: m.hint }) : what
}
function proseTip(m: ProseFinding): string {
  const key = `${m.rule}\n${m.key ?? ''}\n${m.hint ?? ''}`
  let tip = proseTips.get(key)
  if (tip === undefined) {
    tip = t(`prose.mark.${m.rule}`, {
      // An Easy Read finding says which rule: its hint is the rule's key.
      hint:
        m.rule === 'easyread'
          ? t(`prose.easyRead.${m.hint}`)
          : m.rule === 'notation'
            ? notationTip(m)
            : (m.hint ?? ''),
    })
    proseTips.set(key, tip)
  }
  return tip
}
const platform = usePlatform()
const backend = useBackend()
const shortcuts = useShortcutsStore()
const actions = useActionsStore()
const grammarStore = useGrammarStore()
const prose = useProseStore()
const workspace = useWorkspaceStore()
const inboxStore = useInboxStore()
const notebookName = useNotebookName()
const presence = usePresenceStore()
/** The project's spelling, for typing that follows a region (Quebec's spacing). */
const spelling = computed(() =>
  spellingOf({ language: props.lang, spelling: workspace.vault?.project.spelling }),
)
const ui = useUiStore()
const focusMode = useFocusStore()
const hindiTyping = useHindiTyping()
hindiTyping.follow(() => props.lang === 'hi')
const hindiKeysOpen = ref(false)
const verseOpen = ref(false)
const verseLines = ref<string[]>([])
function sayHindiKeys(k: HindiKeys) {
  emit('say', k === 'off' ? t('hindi.off') : t('hindi.on', { way: t(`hindi.ways.${k}`) }))
}
/** The mātrās of the lines selected, else of the verse the caret is in. */
function countMatras() {
  const ed = editor.value
  if (!ed) return
  verseLines.value = versesAt(ed.state)
  if (!verseLines.value.length) return void emit('say', t('hindi.verse.needs'))
  bar.value = null
  verseOpen.value = true
}
const passes = usePassesStore()
/** An on-screen keyboard's height, when one is up: the row of keys sits on it. */
const keyboard = useKeyboardInset()
// The keyboard coming up takes the bottom of the screen: the line being written stays in view.
watch(keyboard, (h, was) => {
  if (h > was && focused.value) requestAnimationFrame(() => editor.value?.commands.scrollIntoView())
})
const focused = ref(false)
/**
 * A touch screen: the selection toolbar is a row at the foot of the screen, in the place of the row
 * of writing keys (on the keyboard, or by itself with none), clear of the system's own menu.
 */
const touch = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches

const el = ref<HTMLElement>()
// While a file is dragged, the text stays clear of the paper mist: an image dropped in it lands
// at the caret. Nothing is drawn on it; the caret shows where.
watch(
  [el, () => !props.locked && !props.simple],
  ([now, takes], _, onCleanup) => {
    if (!now || !takes) return
    dropSpots.add(now)
    onCleanup(() => dropSpots.delete(now))
  },
  { immediate: true },
)
// A passage dragged in the text can be let go in it again: the text stays clear of the mist.
watch(
  [el, () => itemDrag.active && itemDrag.item?.kind === 'passage' && !props.locked],
  ([now, on], _, onCleanup) => {
    if (!now || !on) return
    itemSpots.add(now)
    onCleanup(() => itemSpots.delete(now))
  },
  { immediate: true },
)
const editor = shallowRef<Editor>()
/** The footnote being edited: where its number sits. */
const noteAt = ref<number | null>(null)
/**
 * Which opening of the note's (and the picture's) popover this is. The popover is made for an
 * opening, not for a position: its note moves when words arrive above it (a co-author, an agent,
 * a merge), and the position follows it (`followNode`). Held where it was opened, every key typed
 * in the popover from then on was dropped: there was no note there any more.
 */
const noteOpening = ref(0)
const imageOpening = ref(0)
/** Images: the one being edited, the insert dialog, and a file that could not be taken. */
const images = useManuscriptImages()
const imageAt = ref<number | null>(null)
const inserting = ref(false)

// ---------------------------------------------------------------- story screens
// A post, a dating profile, an email… (docs/write/screens.md). The Notebook's apps name them and
// give each character's handle; a photo's picture is dropped, chosen, a character's portrait, or
// made with Shiro from the photo's words.
const screenWords = () => ({
  kinds: Object.fromEntries(SCREEN_KINDS.map((k) => [k, t(`screens.kinds.${k}`)])),
  kind: t('screens.kind'),
  app: Object.fromEntries(SCREEN_KINDS.map((k) => [k, t(`screens.app.${k}`)])),
  // Keyed `kind.key`: read whole, since a dot in a key reads as a path.
  fields: Object.fromEntries(
    Object.entries(tm('screens.fields') as Record<string, Parameters<typeof rt>[0]>).map(
      ([k, v]) => [k, rt(v)],
    ),
  ),
  add: Object.fromEntries(
    SCREEN_KINDS.filter((k) => te(`screens.add.${k}`)).map((k) => [k, t(`screens.add.${k}`)]),
  ),
  photo: {
    choose: t('screens.photo.choose'),
    replace: t('screens.photo.replace'),
    remove: t('screens.photo.remove'),
    drop: t('screens.photo.drop'),
    create: t('screens.photo.create'),
    // The editor puts the character's name in.
    portrait: t('screens.photo.portrait', { name: '{name}' }),
  },
})
/** The character a screen names: by full name, first name or alias, without case. */
function characterNamed(name: string) {
  const key = name.trim().toLocaleLowerCase()
  if (!key) return undefined
  return workspace.world
    ?.list('character')
    .find((c) =>
      [c.name, c.name.split(/\s+/)[0] ?? '', ...c.aliases].some(
        (n) => n.trim().toLocaleLowerCase() === key,
      ),
    )
}
const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
}
/** A character's main image, when it is a kind a screen's portrait can be drawn from. */
const screenPicture = (c: Entry) => {
  const p = mainImage(c)
  return p && /\.(png|jpe?g|webp|gif)$/i.test(p) ? p : undefined
}
const screenPortraits = {
  has: (name: string) => {
    const c = characterNamed(name)
    return c && screenPicture(c) ? c.name : null
  },
  take: async (name: string) => {
    const c = characterNamed(name)
    const path = c && screenPicture(c)
    const fs = workspace.world?.fs
    if (!c || !path || !fs) return null
    try {
      const data = await fs.readBytes(path)
      const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
      const file = new File([new Uint8Array(data)], path.slice(path.lastIndexOf('/') + 1), {
        type: MIME[ext] ?? 'image/png',
      })
      return (await images.upload([file]))[0]?.src ?? null
    } catch {
      return null
    }
  },
}
/** Create with Shiro for a photo: the dialog, and the answer the editor waits for. */
const storyPhoto = ref<{ prompt: string; title: string } | null>(null)
const storyPhotoOpen = ref(false)
let storyPhotoDone: ((path: string | null) => void) | null = null
function createStoryPhoto(alt: string): Promise<string | null> {
  storyPhotoDone?.(null)
  storyPhoto.value = {
    prompt: alt,
    title:
      alt
        .split(/[,.;:]/)[0]!
        .trim()
        .slice(0, 40) || 'photo',
  }
  storyPhotoOpen.value = true
  return new Promise((done) => (storyPhotoDone = done))
}
function storyPhotoMade(path: string) {
  storyPhotoDone?.(path)
  storyPhotoDone = null
}
watch(storyPhotoOpen, (o) => {
  if (o) return
  // Closed without a picture.
  storyPhotoDone?.(null)
  storyPhotoDone = null
})
const imageError = ref<string | null>(null)
let imageErrorTimer: ReturnType<typeof setTimeout> | undefined
watch(images.error, (e) => {
  clearTimeout(imageErrorTimer)
  imageError.value = e ? t(`sceneImages.errors.${e}`) : null
  if (e) imageErrorTimer = setTimeout(() => (imageError.value = null), 6000)
})
onBeforeUnmount(() => clearTimeout(imageErrorTimer))
function openNote(pos: number) {
  noteOpening.value++
  noteAt.value = pos
}
/** A node's position after a change: where the node of that kind now is. */
function followNode(tr: Transaction, pos: number, kind: string): number {
  for (const side of [-1, 1] as const) {
    const at = tr.mapping.map(pos, side)
    if (tr.doc.nodeAt(at)?.type.name === kind) return at
  }
  return tr.mapping.map(pos, -1)
}
function insertImages(list: Parameters<Editor['commands']['insertImages']>[0]) {
  editor.value?.chain().focus().insertImages(list).run()
}
const continuous = !!props.scenes
/** The first scene of the text: the prose report counts what the reader met before it. */
const firstScene = computed(() => props.scenes?.[0]?.id ?? props.scene ?? null)
watch(firstScene, (id) => {
  if (editor.value && !props.simple) prose.readFrom(editor.value.view, id)
})
/** Continuous view: the scene the caret is in, which Shiro reads and writes. */
const current = ref<string | null>(props.scenes?.[0]?.id ?? null)
const sceneHere = computed(() => (continuous ? current.value : (props.scene ?? null)))
/** Continuous view: each scene's section as last seen, to find the ones an edit changed. */
const sections = new Map<string, PMNodeType>()
function onEdit(e: Editor) {
  if (!continuous) {
    // Live: the text as it went into the shared document, its untouched blocks as they were.
    emit('change', bindings.get(null)?.body() ?? editorMarkdown(e))
    return
  }
  e.state.doc.forEach((node) => {
    const id = String(node.attrs.id)
    const was = sections.get(id)
    if (was === node) return
    sections.set(id, node)
    // Its heading or its part and chapter changed, not its text: nothing to save.
    if (was?.content.eq(node.content)) return
    emit('sceneChange', id, bindings.get(id)?.body() ?? sectionMarkdown(node))
  })
}

// ---------------------------------------------------------------- live editing (cloud books)

/** Each bound scene's binding: null in a single scene, the scene's id in the continuous view. */
const bindings = new Map<string | null, LiveBinding>()
let refusedAt = 0
function bindLive(ed: Editor) {
  if (!props.live || incomplete.value) return
  const one = (scene: string, key: string | null) => {
    const text = props.live?.(scene)
    if (!text) return
    bindings.set(
      key,
      new LiveBinding(ed, text, {
        ...(key ? { section: key } : {}),
        onLocal: () => authorsSoon(),
        // Text held back by a composition went out after the editor's last change was told:
        // the scene is told again, with the text as it now is, so its save takes it.
        onSettled: (body) => {
          if (key) emit('sceneChange', key, body)
          else emit('change', body)
        },
        onArrived: (ranges, client) => {
          // Another writer's words, or the writer's own from another device: their colour, briefly.
          // A co-author's are theirs to point at and undo until the writer types (ShiroWrites).
          const color = presence.colourOfClient(client)
          const who = presence.coauthorOfClient(client) ?? undefined
          if (color && !ed.isDestroyed)
            addArrivals(
              ed.view,
              ranges.map((r) => ({ ...r, color, ...(who ? { who } : {}) })),
            )
        },
        onRemote: (body) => {
          authorsSoon()
          if (key) {
            const node = ed.state.doc.content.content.find((n) => n.attrs.id === key)
            if (node) sections.set(key, node)
          }
          emit('live', key, body)
        },
        onRefused: () => {
          if (Date.now() - refusedAt < 4000) return
          refusedAt = Date.now()
          emit('say', t('live.refused'))
        },
      }),
    )
  }
  if (continuous) for (const s of props.scenes ?? []) one(s.id, s.id)
  else if (props.scene) one(props.scene, null)
  // A session joining the book (its writer found by the server) changes who wrote what.
  const first = [...bindings.values()][0]
  if (first) {
    const authors = first.live.doc.getMap('authors')
    authors.observe(authorsSoon)
    unobserveAuthors = () => authors.unobserve(authorsSoon)
  }
  authorsSoon()
}

/** Recent edits shown for this long (docs/coediting/README.md). */
const WHO_WROTE_MS = 7 * 24 * 60 * 60 * 1000
let authorsTimer: ReturnType<typeof setTimeout> | undefined
function authorsSoon() {
  clearTimeout(authorsTimer)
  authorsTimer = setTimeout(showAuthors, 300)
}
onBeforeUnmount(() => clearTimeout(authorsTimer))
/** Who wrote what: each recent stretch by a member, in their colour, their name on hover. */
function showAuthors() {
  const ed = editor.value
  if (!ed || ed.isDestroyed || props.simple) return
  const mode = props.whoWrote
  const me = backend.cloud?.state.account?.id ?? null
  const since = Date.now() - WHO_WROTE_MS
  const marks: AuthorMark[] = []
  if (mode)
    for (const b of bindings.values())
      for (const r of b.memberRanges(
        (x) => !x.imp && x.t >= since && (mode === 'everyone' || x.by !== me),
      )) {
        const who = presence.person(r.by)
        if (who)
          marks.push({
            from: r.from,
            to: r.to,
            color: who.colour,
            name: t('whoWrote.by', { name: who.name }),
          })
      }
  setAuthorMarks(ed.view, marks)
}
watch(
  () => [props.whoWrote, presence.people] as const,
  ([mode]) => {
    if (mode) presence.loadPeople()
    authorsSoon()
  },
)
let unobserveAuthors: (() => void) | null = null
onBeforeUnmount(() => {
  unobserveAuthors?.()
  for (const b of bindings.values()) b.destroy()
  bindings.clear()
})
// Compare while writing: the other text's differences marked, read again as either changes.
watch(
  () => [editor.value, props.compareWith?.markdown, props.compareWith?.scene] as const,
  ([ed]) => {
    if (ed && !ed.isDestroyed) setCompareWith(ed.view, props.compareWith ?? null)
  },
  { immediate: true },
)
// The outline lists the open scene's moments and headings: it hears when they may have changed.
let marksTimer: ReturnType<typeof setTimeout> | undefined
/**
 * The moment or heading the writer is at, by its place in `sceneMarks(section)`, as the outline
 * lights it: the caret's while it is on screen, else the one across a reading line a third of the
 * way down the text, as the continuous view picks the scene on screen. -1: before the first.
 */
function markOn(section: string | null = null): number {
  const view = editor.value?.view
  if (!view) return -1
  const head = view.state.selection.head
  const scroller = view.dom.closest<HTMLElement>('.ms')
  if (!scroller) return markAt(view, section, { pos: head })
  const page = pageAxis(view)
  if (page?.vertical) {
    // Lines down the page: the strip runs from right to left, so the last one started is told.
    const caret = caretBox(view)
    if (caret && page.endOf(caret) > 0 && page.startOf(caret) < page.shown)
      return markAt(view, section, { pos: head })
    const box = page.el.getBoundingClientRect()
    const at = view.posAtCoords({ left: box.right - box.width / 3, top: box.top + box.height / 2 })
    return markAt(view, section, { pos: at?.pos ?? head })
  }
  const box = scroller.getBoundingClientRect()
  // The sheet's header floats over the top of the text.
  const top = box.top + (parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0)
  let caretShown = false
  try {
    const c = view.coordsAtPos(head)
    caretShown = c.bottom > top && c.top < box.bottom
  } catch {
    // No place for the caret yet: the text on screen decides.
  }
  if (caretShown || box.bottom <= top) return markAt(view, section, { pos: head })
  // At the end of the text, the last ones on screen may never reach the line: they count too.
  const end = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
  return markAt(view, section, { y: end ? box.bottom : top + (box.bottom - top) / 3 })
}
function marksChanged() {
  clearTimeout(marksTimer)
  marksTimer = setTimeout(() => emit('marks'), 150)
}
onBeforeUnmount(() => clearTimeout(marksTimer))
/**
 * The scene last told to the view. Not `current`, which starts on the first scene before the caret
 * is anywhere: told against that, the caret in the first scene was never told, and the view
 * (Comment, the scene's panel) had no scene to act on there.
 */
let told: string | null = null
function trackScene() {
  const ed = editor.value
  if (!continuous || !ed) return
  const id = sceneAt(ed.state)
  if (id && id !== told) {
    told = id
    current.value = id
    emit('currentScene', id)
  }
}
const inline = ref<InstanceType<typeof ShiroInline>>()
/**
 * The ghost's keys, as the writer set them in Settings. Enter keeps Shiro's text, Mod-Enter keeps
 * it as an alternative of the scene (docs/alternatives), Tab writes it again, Esc stops or
 * dismisses it.
 */
function ghostKey(e: KeyboardEvent): GhostKey | null {
  const mac = platform.mac
  const mod = mac ? e.metaKey : e.ctrlKey
  const plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
  if (e.key === 'Enter' && plain) return 'accept'
  if (e.key === 'Enter' && mod && !e.altKey && !e.shiftKey) return 'keep'
  if (e.key === 'Tab' && plain) return 'again'
  if (e.key === 'Escape') return 'dismiss'
  if (matches(e, shortcuts.keys('accept-word'), mac)) return 'word'
  if (matches(e, shortcuts.keys('accept-sentence'), mac)) return 'sentence'
  if (matches(e, shortcuts.keys('write-again'), mac)) return 'again'
  if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'BracketRight') return 'next'
  if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'BracketLeft') return 'previous'
  return null
}

/** A stage play in French is set as the French theatre sets it: didascalies in italics, full width. */
const theatre = computed(() => /^fr\b/i.test(props.lang))

/** Names a cue may be: each character in the World, by full name, first name and alias, in capitals. */
function cueNames(): string[] {
  const out = new Set<string>()
  for (const e of workspace.world?.list('character') ?? [])
    for (const n of [e.name, e.name.split(/\s+/)[0] ?? '', ...e.aliases])
      if (/\p{L}/u.test(n)) out.add(n.trim().toLocaleUpperCase(props.lang))
  return [...out]
}

/** Whoever shows this editor: an editor made again in its place has the same one. */
const shown = getCurrentInstance()?.parent ?? null
/**
 * The scene whose undo history an editor made again keeps (history-keep.ts). One scene's text
 * only: a view of several scenes is made again with other scenes in it, and a note has no scene.
 */
const undoScene = computed(() => (props.scenes || props.simple ? null : (props.scene ?? null)))
onMounted(() => {
  editor.value = createSceneEditor({
    element: el.value,
    markdown: props.markdown,
    ...(props.format ? { format: props.format } : {}),
    scriptNames: cueNames,
    lang: props.lang,
    spelling: spelling.value,
    placeholder: props.placeholder,
    typography: props.typography,
    dashes: props.dashes,
    indentParagraphs: () => ui.editor.indentJapanese,
    ...(props.lang === 'hi' ? { hindi: hindiTyping.options } : {}),
    authorship: props.authorship !== false,
    revision: { restoreLabel: (text: string) => t('revise.restoreDeleted', { text }) },
    ...(props.scenes
      ? {
          scenes: props.scenes,
          sections: {
            onRename: (id: string, title: string) =>
              emit('command', { name: 'rename-scene', scene: id, title }),
            titleLabel: t('write.titleLabel'),
            untitled: t('write.untitled'),
            onBlocked: () => emit('blocked'),
            readOnly: (id: string) => !!props.readOnlyScene?.(id),
            onReadOnly: (id: string) => emit('readOnly', id),
            formatLabel: (f: string) => (te(`book.formats.${f}`) ? t(`book.formats.${f}`) : ''),
            onRenameBreak: (folder: string, title: string) =>
              emit('command', { name: 'rename-folder', folder, title }),
            mayRenameBreak: (id: string) => !!props.mayRenameFolder?.(id),
            breakLabel: (kind: 'part' | 'chapter') => t(`continuous.${kind}Title`),
            alternativeLine: (name: string, book: string) =>
              t('alternatives.bannerShort', { name, book }),
            alternativeBack: (book: string) => t('alternatives.backToBook', { name: book }),
            onAlternativeBack: (id: string) => emit('alternativeBack', id),
          },
        }
      : {}),
    footnote: {
      onOpen: (pos) => openNote(pos),
      label: (n) => t('footnotes.label', { n }),
      // The writer's keys, from Settings, below.
      keys: null,
    },
    moment: { hint: t('moments.hint'), placeholder: t('moments.placeholder') },
    blocks: {
      labels: {
        kind: t('blocks.kind'),
        kinds: Object.fromEntries(BLOCK_KINDS.map((k) => [k, t(`blocks.kinds.${k}`)])),
        title: {
          callout: t('blocks.title.callout'),
          texts: t('blocks.title.texts'),
          quote: t('blocks.title.quote'),
        },
        texts: {
          add: t('blocks.texts.add'),
          someone: t('blocks.texts.someone'),
          name: t('blocks.texts.name'),
          change: t('blocks.texts.change', { name: '{name}' }),
          owner: t('blocks.texts.owner'),
          look: t('blocks.texts.look'),
          looks: Object.fromEntries(TEXT_STYLES.map((s) => [s, t(`blocks.texts.looks.${s}`)])),
        },
      },
    },
    screens: {
      labels: screenWords(),
      apps: (kind: ScreenKind) =>
        (workspace.world?.list('app') ?? [])
          .filter((a) => {
            const k = appScreen(a)
            return !k || k === kind
          })
          .map((a) => a.name),
      create: props.simple ? null : createStoryPhoto,
      portraits: props.simple ? null : screenPortraits,
      handle: (app: string, name: string) => {
        const c = characterNamed(name)
        return handleOn(workspace.world?.list('app') ?? [], app, c ?? name)
      },
    },
    diagram: {
      draw: drawDiagram,
      label: t('diagrams.label'),
      editHint: t('diagrams.editHint'),
      empty: t('diagrams.empty'),
      broken: t('diagrams.broken'),
    },
    image: {
      resolve: images.resolve,
      onOpen: (pos) => {
        imageOpening.value++
        imageAt.value = pos
      },
      upload: props.simple ? null : images.upload,
      download: props.simple ? null : images.download,
      missing: (path) =>
        isWebImage(path)
          ? t('sceneImages.webMissing', { url: path })
          : t('sceneImages.missing', { path }),
      badge: (p) => t(`sceneImages.badge.${p}`),
    },
    pasteTypography: () => !!props.typography && ui.editor.pasteTypography,
    autocorrect: {
      typos: ui.editor.autocorrect,
      capitals: ui.editor.autocorrect,
      replacements: ui.editor.replacements
        .split('\n')
        .map((l) => l.split('=').map((x) => x.trim()) as [string, string])
        .filter((p) => p.length === 2 && p[0] && p[1]),
    },
    critic: { suggesting: () => suggesting.value, onSuggestion: openSuggestion },
    extensions: [
      CurrentBlock.configure({ sentence: () => !!props.dim && !!props.dimSentence }),
      // Focus's typing effect: only in Focus, and never for a reader who asked for less motion.
      TypingEffect.configure({
        effect: () => (ui.focus && !stillMotion() ? focusMode.effect : 'none'),
      }),
      ...(props.simple ? [] : [PeerMarks, PeerCursors, AuthorMarks, Arrivals]),
      ReadAloud,
      Dictation,
      ...(props.spell || workspace.languages.size
        ? [
            Spellcheck.configure({
              checker: props.spell ?? null,
              label: (word: string) => t('write.misspelled', { word }),
              // Passages in an invented language: checked against its lexicon.
              lexicon: (code: string, word: string) => {
                const l = workspace.languages.get(code)
                return l ? l.words.has(wordKey(word)) : null
              },
            }),
          ]
        : []),
      ...(props.grammar
        ? [
            Grammar.configure({
              checker: grammarStore.checker,
              dialogue: grammarStore.dialogue,
              keep: grammarStore.keep,
            }),
          ]
        : []),
      ...(props.references
        ? [References.configure({ ...props.references, tapOpens: () => touch })]
        : []),
      ShiroAi.configure({
        onProposal: (id) => (inline.value ? inline.value.onProposal(id) : emit('proposal', id)),
      }),
      ShiroWritesExtension.configure({
        // With AI's first draft writes quietly, and is no chat reply: its caret pauses the draft.
        onStop: (w) => (w?.quiet ? useNextScenesStore().pauseBook() : useShiroStore().stop()),
        stopLabel: (w) =>
          !w?.quiet
            ? t('inline.stopKey')
            : useNextScenesStore().pausing
              ? t('start.draftPage.pauseNow')
              : t('inline.pauseKey'),
        name: () => t('shiroWrites.name'),
        toneOf: (name) => agentBrand(name).tone,
      }),
      ShiroGhost.configure({
        onKey: (k) => inline.value?.onGhostKey(k) ?? false,
        onBeat: (n) => inline.value?.onBeat(n),
        onStop: () => inline.value?.stop(),
        stopLabel: () => t('inline.stopKey'),
        keyFor: ghostKey,
        tabIndents: () => ui.editor.tabIndents,
      }),
      ShiroComments.configure({
        onComment: (id) => id !== DRAFT_ANCHOR && emit('openComment', id),
        onDetached: (ids) => emit('detached', ids),
      }),
      ShiroStoryMarks,
      // The prose report reads Write's text, not a note pinned beside it.
      ...(props.simple
        ? []
        : [
            ProseHighlights.configure({
              analyze: prose.analyze,
              onReport: (r) => editor.value && prose.report(editor.value.view, r),
              onMark: prose.clicked,
              describe: proseTip,
            }),
          ]),
      // `***` and Enter: a new scene from there; not in a note or a field.
      ...(props.simple ? [] : [SceneBreakSplit.configure({ onBreak: splitAtBreak })]),
      SlashTrigger.configure({
        onChange: onSlash,
        onKey: (e) => slashMenu.value?.onKey(e) ?? false,
      }),
      // Wikilinks to scenes, notes and entries, where the editor knows the project's links.
      ...(props.references?.link
        ? [
            LinkTrigger.configure({
              onChange: onLinkQuery,
              onKey: (e) => linkMenu.value?.onKey(e) ?? false,
            }),
          ]
        : []),
    ],
    onChange: onEdit,
  })
  editor.value.state.doc.forEach((node) => sections.set(String(node.attrs.id), node))
  verifyLoad(editor.value)
  bindLive(editor.value)
  editor.value.setEditable(typable.value, false)
  editor.value.on('selectionUpdate', onSelection)
  // A scene opened with moments in it: the outline lists them at once.
  marksChanged()
  editor.value.on('transaction', ({ transaction, editor: ed }) => {
    // Origins put back from the record are no edit: the scenes as they now stand are the ones saved.
    if (continuous && isAuthorshipLoad(transaction))
      ed.state.doc.forEach((node) => sections.set(String(node.attrs.id), node))
    if (transaction.docChanged || transaction.selectionSet) trackScene()
    if (transaction.docChanged) marksChanged()
    // The note or the picture a popover is open on moves with the text, and so does the
    // passage an open menu is about (a word to replace, a fix to make, a suggestion to keep):
    // words that arrive above it while it is open (a co-author, an agent) must not send the
    // replacement into other words.
    if (transaction.docChanged) {
      const { mapping } = transaction
      if (noteAt.value !== null) noteAt.value = followNode(transaction, noteAt.value, 'footnote')
      if (imageAt.value !== null) imageAt.value = followNode(transaction, imageAt.value, 'image')
      const moved = <T extends { from: number; to: number }>(m: T): T => {
        const from = mapping.map(m.from, 1)
        return { ...m, from, to: Math.max(from, mapping.map(m.to, -1)) }
      }
      if (issue.value) issue.value = moved(issue.value)
      if (menu.value) menu.value = moved(menu.value)
      if (suggestion.value) suggestion.value = { ...suggestion.value, s: moved(suggestion.value.s) }
    }
    if (transaction.docChanged || transaction.selectionSet) emit('place')
    if (transaction.docChanged) commentTick.value++
    if (props.typewriter && (transaction.docChanged || transaction.selectionSet)) centreCaret()
    if (props.ruler && (transaction.docChanged || transaction.selectionSet)) placeRuler()
    if (transaction.docChanged || transaction.selectionSet) inline.value?.onActivity()
    if (transaction.docChanged || transaction.selectionSet) reportSpot()
    // What the writer types; not Shiro putting new text from elsewhere in, nor other writers' bars.
    if (
      transaction.docChanged &&
      ed.view.hasFocus() &&
      !transaction.getMeta('shiroReplace') &&
      !transaction.getMeta(peersKey) &&
      !transaction.getMeta(peerCursorsKey) &&
      !isAuthorshipLoad(transaction)
    )
      typedHere()
  })
  reportSpot()
  showPeers()
  // Write's keys (Cmd+J, `/` on an empty line) come before the editor's own.
  el.value?.addEventListener(
    'keydown',
    (e) => {
      // Keys that confirm an accent (a dead key) or a conversion belong to the input method.
      if (e.isComposing || e.keyCode === 229 || editor.value?.view.composing) return
      const mac = platform.mac
      const own = (id: string) => matches(e, shortcuts.keys(id), mac)
      // Enter on a selected section break opens its styles, with the keyboard on them.
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.altKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        onBreak.value &&
        writable.value &&
        bar.value
      ) {
        e.preventDefault()
        e.stopPropagation()
        openBreakStyles(true)
        return
      }
      const handled = own('find')
        ? (find(), true)
        : own('find-replace')
          ? (find(true), true)
          : own('find-next')
            ? (findStep(1), true)
            : own('find-previous')
              ? (findStep(-1), true)
              : own('next-issue')
                ? (stepIssue(1), true)
                : own('previous-issue')
                  ? (stepIssue(-1), true)
                  : own('whats-here')
                    ? (whatsHere(), true)
                    : own('thesaurus')
                      ? (lookUpHere(), true)
                      : own('link') && writable.value
                        ? (void openLink(), true)
                        : own('ruby') && writable.value && props.lang === 'ja'
                          ? (void openRuby(), true)
                          : own('hindi-keys') && writable.value && props.lang === 'hi'
                            ? (sayHindiKeys(hindiTyping.toggle()), true)
                            : own('comment') &&
                                canComment.value &&
                                !editor.value?.state.selection.empty
                              ? (comment(), true)
                              : own('stash') &&
                                  writable.value &&
                                  !editor.value?.state.selection.empty
                                ? (cutToStash(), true)
                                : false
      if (handled) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (!noTools.value && !props.simple && inline.value?.onKey(e)) {
        e.preventDefault()
        e.stopPropagation()
      } else if (!props.locked && matches(e, shortcuts.keys('footnote'), platform.mac)) {
        e.preventDefault()
        e.stopPropagation()
        editor.value?.chain().focus().insertFootnote().run()
      }
    },
    true,
  )
  // The bar stays while the keyboard is in it (a section break's styles), or back in the text by
  // then (a style chosen from the keyboard within the wait).
  editor.value.on('blur', () =>
    setTimeout(() => {
      const ed = editor.value
      if (barEl.value?.contains(document.activeElement)) return
      // The writer may have left the scene since the blur: a destroyed editor's view throws.
      if (ed && !ed.isDestroyed && ed.view.hasFocus()) return
      bar.value = null
    }, 150),
  )
  editor.value.on('focus', placeRuler)
  editor.value.on('focus', () => (focused.value = true))
  editor.value.on('blur', () =>
    setTimeout(() => {
      // The writer may have left the scene since the blur: a destroyed editor's view throws.
      const ed = editor.value
      focused.value = !!ed && !ed.isDestroyed && ed.view.hasFocus()
    }, 150),
  )
  editor.value.on('blur', placeRuler)
  if (el.value) reflow.observe(el.value)
  offWheel = verticalWheel(editor.value.view)
  editor.value.view.dom.addEventListener('scroll', placeRuler, { passive: true })
  setVertical(editor.value.view, vertical.value)
  editor.value.view.dom.setAttribute('aria-label', props.label)
  editor.value.view.dom.setAttribute('aria-multiline', 'true')
  editor.value.view.dom.setAttribute('role', 'textbox')
  systemSpelling(!!props.systemSpellcheck)
  if (props.provenance) showAuthorship(editor.value.view, true)
  if (!props.simple) prose.attach(editor.value.view, firstScene.value)
  // Made again over the same text (a new spelling, live editing turned on or off): Mod-Z still
  // takes back what was typed before. Before whoever listens to `ready` changes the text.
  if (shown && undoScene.value) takeHistory(shown, undoScene.value, editor.value)
  emit('ready', editor.value)
})
onBeforeUnmount(() => {
  if (editor.value && shown && undoScene.value)
    leaveHistory(shown, undoScene.value, editor.value.state)
  if (editor.value && !props.simple) prose.detach(editor.value.view)
  if (!props.simple) presence.here(null)
  editor.value?.destroy()
})

// ---------------------------------------------------------------- presence (cloud books)

/** Tells the other writers which paragraph the caret is in (stores/presence.ts). */
function reportSpot() {
  const ed = editor.value
  if (!ed || props.simple) return
  const spot = blockSpot(ed.state)
  const scene = continuous ? (spot?.scene ?? current.value) : (props.scene ?? null)
  // Live editing: the caret and selection too, on the scene's shared text (cloud books only).
  const binding = bindings.get(continuous ? scene : null)
  const { anchor, head } = ed.state.selection
  const cursor = scene && binding ? binding.encodeCursor(anchor, head) : null
  presence.here(scene ? { scene, block: spot?.block ?? null, cursor } : null)
  checkClash()
}
/**
 * Someone else typing in the paragraph the caret is in: a bar in their colour beside it and a
 * quiet line under it, so two people do not rewrite the same sentence unawares. Nothing is
 * blocked; the shared text merges both.
 */
const clash = ref<{ name: string; colour: string; top: number; bottom: number } | null>(null)
function checkClash() {
  const ed = editor.value
  const box = el.value
  if (!ed || ed.isDestroyed || !box || props.simple) return void (clash.value = null)
  const spot = blockSpot(ed.state)
  const scene = continuous ? (spot?.scene ?? null) : (props.scene ?? null)
  const p = spot
    ? presence.peers.find(
        (x) => !x.self && !x.away && x.typing && x.scene === scene && x.block === spot.block,
      )
    : null
  if (!p || !spot) return void (clash.value = null)
  const at = blockAt(ed.state.doc, { scene: continuous ? scene : null, block: spot.block })
  const dom = at ? (ed.view.nodeDOM(at.from) as HTMLElement | null) : null
  if (!dom?.getBoundingClientRect) return void (clash.value = null)
  const r = pageRect(dom)
  const b = pageRect(box)
  clash.value = {
    name: peerName(p, t),
    colour: p.colour,
    top: r.top - b.top,
    bottom: r.bottom - b.top,
  }
}
// Shown again after the window was hidden: the cursor is shared again from where it is.
const onVisible = () => {
  if (document.visibilityState === 'visible') reportSpot()
}
document.addEventListener('visibilitychange', onVisible)
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))
function typedHere() {
  if (!props.simple) presence.typed()
}
/** The scene a peer's cursor is in, bound here: its binding (null when it is not in view). */
function bindingFor(scene: string | null) {
  if (!scene) return null
  return continuous
    ? (bindings.get(scene) ?? null)
    : scene === props.scene
      ? bindings.get(null)
      : null
}
/**
 * The other writers in this text: a caret and selection for each one who shares a cursor, a bar
 * beside the paragraph for those on an older build.
 */
const peerMarks = computed(() => {
  if (props.simple) return []
  const ids = continuous ? new Set(props.scenes?.map((s) => s.id)) : null
  return presence.peers.flatMap((p) =>
    // Someone following this writer is only watching: their place would just shadow the writer's.
    !p.followsMe &&
    p.block !== null &&
    p.scene &&
    !(p.cursor && bindingFor(p.scene)) &&
    (ids ? ids.has(p.scene) : p.scene === props.scene)
      ? [
          {
            scene: p.scene,
            block: p.block,
            color: p.colour,
            name: peerName(p, t),
            typing: p.typing,
          },
        ]
      : [],
  )
})
/** When each writer's cursor last moved, for their label. */
const moved = new Map<string, { key: string; at: number }>()
function peerCursors(): PeerCursor[] {
  if (props.simple) return []
  return presence.peers.flatMap((p) => {
    if (p.followsMe) return []
    const b = p.cursor ? bindingFor(p.scene) : null
    const at = b && p.cursor ? b.decodeCursor(p.cursor) : null
    if (!at) return []
    const key = JSON.stringify(p.cursor)
    const was = moved.get(p.key)
    const when = was && was.key === key ? was.at : Date.now()
    moved.set(p.key, { key, at: when })
    return [
      {
        user: p.key,
        name: peerName(p, t),
        color: p.colour,
        anchor: at.anchor,
        head: at.head,
        at: when,
        ...(p.photo && !p.self ? { photo: p.photo } : {}),
      },
    ]
  })
}
function showPeers() {
  if (!editor.value || props.simple) return
  setPeerMarks(editor.value.view, peerMarks.value)
  setPeerCursors(editor.value.view, peerCursors())
  keepFollowed()
  checkClash()
}
/**
 * Following someone: their caret stays in the middle band of the page, the page scrolling gently
 * when it leaves it. Their paragraph, from a device that shares no caret.
 */
function keepFollowed() {
  const key = presence.following
  const view = editor.value?.view
  if (!key || !view) return
  const css = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(key) : key
  const el =
    view.dom.querySelector<HTMLElement>(`.peer-caret[data-user="${css}"]`) ??
    view.dom.querySelector<HTMLElement>(
      '.peer-here[style*="' + (presence.followed?.colour ?? '-') + '"]',
    )
  const scroller = view.dom.closest<HTMLElement>('.ms')
  if (!el || !scroller) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const page = pageAxis(view)
  if (page?.vertical) {
    const from = page.startOf(el.getBoundingClientRect())
    if (from > page.shown * 0.2 && from < page.shown * 0.7) return
    return page.by(from - page.shown * 0.4, reduce ? 'auto' : 'smooth')
  }
  const box = pageRect(scroller)
  const at = pageRect(el)
  const top = at.top - box.top
  if (top > box.height * 0.2 && top < box.height * 0.7) return
  scroller.scrollBy({ top: top - box.height * 0.4, behavior: reduce ? 'auto' : 'smooth' })
}
watch(
  () => presence.following,
  () => nextTick(keepFollowed),
)
watch(peerMarks, showPeers)
watch(() => presence.peers, showPeers)
/** Set when the editor could not hold all of the file: read only, so the file stays as it is. */
const incomplete = ref(false)
function verifyLoad(ed: Editor) {
  if (!continuous) {
    const c = checkLoad(props.markdown, ed)
    if (c.ok) return
    incomplete.value = true
    console.error('Shiro: the editor could not hold the whole scene', c)
    emit('loadFailed', { expected: c.expected, got: c.got })
    return
  }
  const lost: string[] = []
  let expected = 0
  let got = 0
  for (const s of props.scenes ?? []) {
    const node = sections.get(s.id)
    const c = checkMarkdownLoad(s.markdown, node ? sectionMarkdown(node) : '', isScript(s.format))
    if (c.ok) continue
    lost.push(s.id)
    expected += c.expected
    got += c.got
  }
  if (!lost.length) return
  incomplete.value = true
  console.error('Shiro: the editor could not hold every scene', lost)
  emit('loadFailed', { expected, got, scenes: lost })
}
/** Write's Read posture: the manuscript takes no typing, only notes and tasks on passages. */
const reading = computed(() => !props.simple && passes.mode === 'read')
const writable = computed(
  () => !props.locked && !incomplete.value && !reading.value && (props.can ?? 'edit') === 'edit',
)
/** Typing becomes suggestions: chosen by the writer, or always for a role that may only suggest. */
const suggesting = computed(
  () => (props.can === 'suggest' && !!props.shared) || (writable.value && ui.suggesting),
)
/** The text takes typing: to edit it, or to suggest in it. */
const typable = computed(
  () =>
    writable.value || (!props.locked && !incomplete.value && !reading.value && suggesting.value),
)
watch(typable, (w) => editor.value?.setEditable(w, false))

// ---------------------------------------------------------------- suggestions

const suggestion = ref<{ x: number; y: number; s: Suggestion; hover?: boolean } | null>(null)
const suggestionEl = ref<HTMLElement>()
/**
 * A tap or click on a suggestion opens its Accept and Reject. On a touch screen they sit in a bar
 * along the bottom, above the keyboard, with room for a thumb: next to the words they would run off
 * a phone's edge. Elsewhere they open under the suggestion, kept inside the window.
 */
async function openSuggestion(pos: number, hover = false) {
  const ed = editor.value
  const s = ed ? suggestionAt(ed.state, pos) : null
  if (!ed || !s) return
  // Its ✓ ✕ at its bottom right (docs/review), like Shiro's rewrites and the Board's cards.
  const c = pageRect(ed.view.coordsAtPos(s.to))
  suggestion.value = { x: c.right, y: c.bottom + 4, s, ...(hover ? { hover } : {}) }
  await nextTick()
  const box = suggestionEl.value
  if (!box || touch) return
  const r = box.getBoundingClientRect()
  const x = Math.max(8, Math.min(c.right - r.width, window.innerWidth - r.width - 8))
  const y = c.bottom + 4 + r.height > window.innerHeight - 8 ? c.top - 4 - r.height : c.bottom + 4
  suggestion.value = { ...suggestion.value!, x, y: Math.max(8, y) }
  // A touch screen keeps its keyboard: moving the focus to a button would put it away. A change
  // the pointer only rests on leaves the caret where it is.
  if (!hover) box.querySelector<HTMLElement>('button')?.focus()
}
// Resting the pointer on a tracked change shows its ✓ ✕ too; it goes when the pointer leaves both.
let suggestionLeaving: ReturnType<typeof setTimeout> | undefined
const CHANGE = '.critic-add, .critic-del'
function onChangeOver(e: MouseEvent) {
  if (touch || !writable.value) return
  const el = (e.target as HTMLElement | null)?.closest?.(CHANGE)
  const ed = editor.value
  if (!el || !ed) return
  clearTimeout(suggestionLeaving)
  if (suggestion.value && !suggestion.value.hover) return
  const pos = ed.view.posAtDOM(el, 0)
  if (suggestion.value?.s && suggestion.value.s.from <= pos && suggestion.value.s.to >= pos) return
  void openSuggestion(pos + 1, true)
}
function onChangeOut(e: MouseEvent) {
  if (!suggestion.value?.hover) return
  const to = e.relatedTarget as HTMLElement | null
  if (to?.closest?.(CHANGE) || suggestionEl.value?.contains(to)) return
  suggestionLeaveSoon()
}
function suggestionStay() {
  clearTimeout(suggestionLeaving)
}
function suggestionLeaveSoon() {
  clearTimeout(suggestionLeaving)
  suggestionLeaving = setTimeout(() => {
    if (suggestion.value?.hover) suggestion.value = null
  }, 260)
}
/** The tracked changes in the text (in the continuous view: in the scene), in order. */
function changesHere(): Suggestion[] {
  const ed = editor.value
  if (!ed) return []
  const r = continuous && sceneHere.value ? sceneRange(ed.state, sceneHere.value) : null
  return suggestions(ed.state.doc).filter(
    (x) =>
      x.kind !== 'comment' && x.kind !== 'highlight' && (!r || (x.from >= r.from && x.to <= r.to)),
  )
}
/** Opens the next or previous tracked change from the one open, else from the caret. */
function stepChange(dir: 1 | -1) {
  const ed = editor.value
  const list = changesHere()
  if (!ed || !list.length) return
  const open = suggestion.value?.s
  const i = open ? list.findIndex((x) => x.from === open.from) : -1
  const head = ed.state.selection.head
  const next =
    i >= 0
      ? list[(i + dir + list.length) % list.length]!
      : dir > 0
        ? (list.find((x) => x.from > head) ?? list[0]!)
        : (list.findLast((x) => x.to < head) ?? list[list.length - 1]!)
  ed.commands.setTextSelection(next.from)
  ed.view.domAtPos(next.from).node.parentElement?.scrollIntoView({ block: 'nearest' })
  void openSuggestion(next.from + 1)
}
// The review pill counts them with Shiro's rewrites (stores/waiting).
const waiting = useWaitingStore()
const changesId = Symbol('tracked-changes')
function countChanges() {
  const list = writable.value ? changesHere() : []
  const open = suggestion.value?.s
  const at = open ? list.findIndex((x) => x.from === open.from) : -1
  waiting.set(changesId, {
    count: list.length,
    index: at < 0 ? null : at,
    step: stepChange,
    keepAll: () => void resolveEvery(true),
    discardAll: () => void resolveEvery(false),
  })
}
watch([editor, writable, suggestion, () => sceneHere.value], countChanges)
watch(
  editor,
  (ed, was) => {
    was?.off('transaction', countChanges)
    ed?.on('transaction', countChanges)
  },
  { immediate: true },
)
/** The editor's own element, once it is mounted. */
function editorDom(): HTMLElement | null {
  try {
    return editor.value?.view.dom ?? null
  } catch {
    return null
  }
}
// Listened for on the document: the editor's element may not exist yet when this mounts.
function onDocOver(e: MouseEvent) {
  if (editorDom()?.contains(e.target as Node)) onChangeOver(e)
}
function onDocOut(e: MouseEvent) {
  if (editorDom()?.contains(e.target as Node)) onChangeOut(e)
}
document.addEventListener('mouseover', onDocOver)
document.addEventListener('mouseout', onDocOut)
onBeforeUnmount(() => {
  clearTimeout(suggestionLeaving)
  waiting.set(changesId, null)
  editor.value?.off('transaction', countChanges)
  document.removeEventListener('mouseover', onDocOver)
  document.removeEventListener('mouseout', onDocOut)
})
function resolveOne(accept: boolean) {
  const ed = editor.value
  const s = suggestion.value?.s
  if (!ed || !s) return
  resolveSuggestion(ed.view, s.from + (s.kind === 'comment' ? 0 : 1), accept)
  suggestion.value = null
  ed.commands.focus()
}
/** Accepts or rejects every suggestion in the text (in the continuous view: in the scene). */
function resolveEvery(accept: boolean) {
  const ed = editor.value
  if (!ed || !writable.value) return 0
  const r = continuous && sceneHere.value ? sceneRange(ed.state, sceneHere.value) : null
  const n = resolveAll(ed.view, accept, r?.from ?? 0, r?.to)
  emit(
    'say',
    n
      ? t(accept ? 'suggestions.acceptedAll' : 'suggestions.rejectedAll', { n }, n)
      : t('suggestions.none'),
  )
  return n
}
function suggestionKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  suggestion.value = null
  editor.value?.commands.focus()
}
watch(
  () => props.provenance,
  (on) => {
    if (editor.value) showAuthorship(editor.value.view, !!on)
    if (!on) hover.value = null
  },
)

// The provenance overlay: what a passage is, under the pointer.
const hover = ref<{
  x: number
  y: number
  kind: string
  id: string | null
  by: string | null
} | null>(null)
/** Cloud books: who wrote the text at a position, by name. */
function whoAt(pos: number): string | null {
  for (const b of bindings.values()) {
    const r = b.memberRanges().find((x) => x.from <= pos && pos < x.to)
    if (r) return presence.person(r.by)?.name ?? null
  }
  return null
}
let hoverTimer: ReturnType<typeof setTimeout> | undefined
function onHover(e: MouseEvent) {
  if (!props.provenance) return
  const target = e.target as HTMLElement
  const edited = target.closest<HTMLElement>('.au-edited')
  const mark = target.closest<HTMLElement>('.au')
  const none = target.closest<HTMLElement>('.au-none')
  clearTimeout(hoverTimer)
  if (!mark && !none) {
    hoverTimer = setTimeout(() => (hover.value = null), 120)
    return
  }
  const kind = none ? 'unrecorded' : edited ? 'edited' : (mark?.dataset.o ?? 'typed')
  const id = mark?.dataset.a ?? null
  if (hover.value && hover.value.kind === kind && hover.value.id === id) return
  hoverTimer = setTimeout(() => {
    const el = (mark ?? none)!
    const box = pageRect(el)
    let pos: number | null
    try {
      pos = editor.value?.view.posAtDOM(el, 0) ?? null
    } catch {
      pos = null
    }
    hover.value = {
      x: pagePoint(e).x,
      y: box.bottom + 8,
      kind,
      id,
      by: pos === null ? null : whoAt(pos),
    }
  }, 220)
}
function onLeave() {
  clearTimeout(hoverTimer)
  hoverTimer = setTimeout(() => (hover.value = null), 120)
}
onBeforeUnmount(() => clearTimeout(hoverTimer))
const hoverInfo = computed(() => {
  const h = hover.value
  const ed = editor.value
  if (!h || !ed) return null
  const info = h.id ? authorshipInfo(ed.state, h.id) : { event: null, edited: false }
  return { ...h, event: info.event }
})

// A renamed scene: screen readers hear the new title.
watch(
  () => props.label,
  (l) => editor.value?.view.dom.setAttribute('aria-label', l),
)

// Typewriter scrolling: the line being written stays at mid-height of the scrolling column.
function scroller(from: HTMLElement): HTMLElement | null {
  for (let n = from.parentElement; n; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY
    if (y === 'auto' || y === 'scroll') return n
  }
  return null
}
let centring = 0
function centreCaret() {
  cancelAnimationFrame(centring)
  centring = requestAnimationFrame(() => {
    const ed = editor.value
    const box = ed && scroller(ed.view.dom)
    if (!ed || !box || !ed.view.hasFocus()) return
    const page = pageAxis(ed.view)
    if (page?.vertical) {
      const at = caretBox(ed.view)
      if (at) page.by(page.startOf(at) - page.shown * (props.typewriterAt ?? 0.5))
      return
    }
    const caret = ed.view.coordsAtPos(ed.state.selection.head)
    const frame = box.getBoundingClientRect()
    // On a phone, the part of the screen the keyboard leaves free.
    const vv = window.visualViewport
    const bottom = vv ? Math.min(frame.bottom, vv.offsetTop + vv.height) : frame.bottom
    const at = props.typewriterAt ?? 0.5
    box.scrollTop += fromRect(caret.top - (frame.top + (bottom - frame.top) * at))
  })
}
watch(
  () => props.typewriter,
  (on) => on && centreCaret(),
)
onBeforeUnmount(() => cancelAnimationFrame(centring))

/** Bumped as the text changes, so the comments beside it follow their passages. */
const commentTick = ref(0)

// The line ruler: a band behind the line the caret is on, while the text has focus. It sits in the
// editor's box, so it scrolls with the text and only moves when the caret or the layout does.
const ruled = ref<{ top: number; height: number; left?: number; width?: number } | null>(null)
let ruling = 0
function placeRuler() {
  cancelAnimationFrame(ruling)
  ruling = requestAnimationFrame(() => {
    const ed = editor.value
    const host = el.value
    if (!props.ruler || !ed || !host || !ed.view.hasFocus()) return void (ruled.value = null)
    const { head } = ed.state.selection
    const at = ed.view.domAtPos(head).node
    const block = at instanceof HTMLElement ? at : at.parentElement
    if (vertical.value) {
      const c = caretBox(ed.view)
      if (!c) return void (ruled.value = null)
      const caret = pageRect(c)
      const strip = pageRect(ed.view.dom)
      const width = (block && parseFloat(getComputedStyle(block).lineHeight)) || 32
      const x = (caret.left + caret.right) / 2
      ruled.value =
        x < strip.left || x > strip.right
          ? null
          : {
              top: strip.top - pageRect(host).top,
              height: strip.height,
              left: x - width / 2 - pageRect(host).left,
              width,
            }
      return
    }
    const caret = pageRect(ed.view.coordsAtPos(head))
    const height =
      (block && parseFloat(getComputedStyle(block).lineHeight)) || caret.bottom - caret.top
    const top = (caret.top + caret.bottom) / 2 - height / 2 - pageRect(host).top
    ruled.value = { top, height }
  })
}
const reflow = new ResizeObserver(() => props.ruler && placeRuler())
watch(() => props.ruler, placeRuler)

// Japanese: lines down the page, right to left, for as long as the writer has them so.
const vertical = computed(
  () => props.lang === 'ja' && ui.editor.vertical && !props.simple && !isScript(props.format),
)
let offWheel: (() => void) | null = null
watch(vertical, async (on) => {
  const ed = editor.value
  if (!ed) return
  setVertical(ed.view, on)
  await nextTick()
  // The caret's line stays in view as the page turns.
  requestAnimationFrame(() => {
    if (ed.isDestroyed) return
    if (!on) ed.view.dom.scrollLeft = 0
    ed.commands.scrollIntoView()
    placeRuler()
  })
})
onBeforeUnmount(() => offWheel?.())
onBeforeUnmount(() => {
  cancelAnimationFrame(ruling)
  reflow.disconnect()
})

// The selection toolbar: Ask Shiro opens the panel; Rewrite (in More) opens the Write bar on the
// selection. The bar holds formatting, Ask Shiro and Comment; everything else is in its More menu,
// so it stays narrow. `bar` is where the selection is; `barAt` is where the bar lands once measured:
// just above the selection, or just below it when the visible text has no room above, so it never
// covers the selected words or the lines around them. It follows the selection as the text scrolls.
const bar = ref<{ x: number; top: number; bottom: number } | null>(null)
const barEl = ref<HTMLElement>()
const barAt = ref<{ left: number; top: number; menuUp: boolean; hidden: boolean } | null>(null)
const barMenuEl = ref<HTMLElement>()
useDock(barEl, ref(touch))
/** The toolbar's More menu is open; on a section break, its styles. */
const barMore = ref(false)
/**
 * A section break is selected: the bar offers its style (the book's, as Export › Design sets it)
 * and Delete, not formatting that cannot apply to it. `breakKeys` puts the keyboard on the styles.
 */
const onBreak = ref(false)
const breakKeys = ref(false)
const sceneBreak = useSceneBreak()
const { drawing: breakDrawing, saved: breakSaved, nameOf: breakName } = sceneBreak
/** The selected section break's place on screen, or null when the selection is not one. */
function breakBox(): { x: number; top: number; bottom: number } | null {
  const ed = editor.value
  const sel = ed?.state.selection
  if (!ed || !(sel instanceof NodeSelection) || sel.node.type.name !== 'horizontalRule') return null
  const dom = ed.view.nodeDOM(sel.from)
  if (!(dom instanceof HTMLElement)) return null
  const r = dom.getBoundingClientRect()
  return { x: (r.left + r.right) / 2, top: r.top, bottom: r.bottom }
}
function openBreakStyles(keys: boolean) {
  breakKeys.value = keys
  barMore.value = true
}
function closeBreakStyles() {
  barMore.value = false
  sceneBreak.preview.value = null
  editor.value?.commands.focus()
}
function previewBreak(c: BreakChoice | null) {
  sceneBreak.preview.value = c
}
async function pickBreak(c: BreakChoice) {
  closeBreakStyles()
  await sceneBreak.choose(c)
}
function removeBreak() {
  editor.value?.chain().focus().deleteSelection().run()
}
/** Focus leaves the bar for somewhere other than the text: the bar goes. */
function onBarFocusOut(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  if (!to || barEl.value?.contains(to) || editor.value?.view.dom.contains(to)) return
  bar.value = null
}
/** Room kept between the bar and the window's edges, and between the bar and the selection. */
const BAR_MARGIN = 8
let viewTimer: ReturnType<typeof setTimeout> | undefined
/** Where the selection is on screen now: its box, centred across its lines. */
function selectionBox(): { x: number; top: number; bottom: number } | null {
  const ed = editor.value
  if (!ed) return null
  const { from, to, empty } = ed.state.selection
  if (empty) return null
  try {
    const hr = breakBox()
    if (hr) return hr
    const a = pageRect(ed.view.coordsAtPos(from))
    const b = pageRect(ed.view.coordsAtPos(to))
    const box = pageRect(ed.view.dom)
    if (vertical.value)
      return {
        x: (Math.min(a.left, b.left) + Math.max(a.right, b.right)) / 2,
        // More than one line down the page: from the top of the strip to its foot.
        top: Math.abs(a.left - b.left) < 4 ? Math.min(a.top, b.top) : box.top,
        bottom: Math.abs(a.left - b.left) < 4 ? Math.max(a.bottom, b.bottom) : box.bottom,
      }
    const left = a.top === b.top ? a.left : box.left
    const right = a.top === b.top ? b.right : box.right
    return {
      x: (left + right) / 2,
      top: Math.min(a.top, b.top),
      bottom: Math.max(a.bottom, b.bottom),
    }
  } catch {
    // A destroyed or rebuilt view: no place for the selection.
    return null
  }
}
function onSelection() {
  const ed = editor.value
  if (!ed) return
  readActive()
  readLinkCard()
  const wasBreak = onBreak.value
  onBreak.value = !props.simple && !!breakBox()
  if (wasBreak !== onBreak.value) barMore.value = false
  // A locked scene still offers Listen, for proofreading by ear. A pinned note has no toolbar.
  bar.value = props.simple ? null : selectionBox()
  clearTimeout(viewTimer)
  viewTimer = setTimeout(emitView, 120)
}
/**
 * The phone's own menu over selected words (Copy, Look Up) has Shiro's two as well, while the words
 * are this text's. A command picked there comes back by its id.
 */
const native = backend.native
if (native?.selectionMenu) {
  const offered = computed(() =>
    bar.value
      ? [
          ...(props.noShiro || ui.focus
            ? []
            : [{ id: 'selection-ask', title: t('shiro.selection.ask') }]),
          ...(canComment.value && !ui.focus
            ? [{ id: 'selection-comment', title: t('comments.comment') }]
            : []),
        ]
      : [],
  )
  watch(
    () => offered.value.map((o) => o.id).join(),
    () => native.selectionMenu!(offered.value),
  )
  const stop = native.keys.listen((id) => {
    if (!bar.value) return
    if (id === 'selection-ask') ask()
    else if (id === 'selection-comment') comment()
  })
  onBeforeUnmount(() => {
    stop()
    if (offered.value.length) native.selectionMenu!([])
  })
}
/**
 * The part of the window where the text shows: the scrolling column, less the sheet's floating
 * header (its scroll padding), inside the window.
 */
function textRoom(): { top: number; bottom: number } {
  const vh = pageWindow().height
  const dom = editor.value?.view.dom
  const col = dom ? scroller(dom) : null
  if (!col) return { top: 0, bottom: vh }
  const box = pageRect(col)
  const pad = parseFloat(getComputedStyle(col).scrollPaddingTop) || 0
  return { top: Math.max(0, box.top + pad), bottom: Math.min(vh, box.bottom) }
}
/** Measures the bar (and its open menu) and puts it against the selection, where it fits. */
function placeBar() {
  const at = bar.value
  const el = barEl.value
  if (!at || !el) {
    barAt.value = null
    return
  }
  // Docked at the foot of the screen: its menus open upwards.
  if (touch) return void (barAt.value = { left: 0, top: 0, menuUp: true, hidden: false })
  const w = el.offsetWidth
  const h = el.offsetHeight
  const { width: vw, height: vh } = pageWindow()
  const room = textRoom()
  const left = Math.max(BAR_MARGIN, Math.min(at.x - w / 2, vw - w - BAR_MARGIN))
  const above = at.top - BAR_MARGIN - h
  const below = at.bottom + BAR_MARGIN
  const fitsAbove = above >= room.top
  const fitsBelow = below + h <= room.bottom
  let top: number
  if (fitsAbove) top = above
  else if (fitsBelow) top = below
  // A selection taller than the text on screen: the bar keeps to the edge it is nearest to.
  else top = at.top >= room.top ? Math.max(room.top, above) : Math.min(below, room.bottom - h)
  top = Math.max(BAR_MARGIN, Math.min(top, vh - h - BAR_MARGIN))
  // Scrolled out of sight: the bar waits, hidden, for the selection to come back.
  const hidden = at.bottom <= room.top || at.top >= room.bottom
  const menuH = (barMenuEl.value ?? styleMenuEl.value)?.offsetHeight ?? 0
  const menuUp = menuH > 0 && top + h + 4 + menuH > vh - BAR_MARGIN && top - 4 - menuH >= 0
  barAt.value = { left, top, menuUp, hidden }
}
// The text scrolls (by wheel, typewriter scrolling or the outline): the bar moves with the selection.
let barFrame = 0
function followSelection() {
  if (!bar.value || barFrame) return
  barFrame = requestAnimationFrame(() => {
    barFrame = 0
    if (!bar.value) return
    const now = selectionBox()
    if (now) bar.value = now
    else bar.value = null
  })
}
watch(bar, (b, was) => {
  if (b && !was)
    window.addEventListener('scroll', followSelection, { capture: true, passive: true })
  if (!b && was) window.removeEventListener('scroll', followSelection, { capture: true })
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', followSelection, { capture: true })
  cancelAnimationFrame(barFrame)
})
watch(bar, (b) => {
  if (!b) {
    barMore.value = false
    sceneBreak.preview.value = null
  }
})
function onBarResize() {
  if (bar.value) placeBar()
}
onMounted(() => window.addEventListener('resize', onBarResize))
onBeforeUnmount(() => window.removeEventListener('resize', onBarResize))
/**
 * Who may comment, and suggest a change for others to review, on the selection. Only where the
 * view showing this editor takes the comment: an alternative take, say, has nowhere to write one,
 * so Comment does not show there.
 */
const takesComments = !!getCurrentInstance()?.vnode.props?.onComment
const canComment = computed(
  () => takesComments && !props.locked && (props.can ?? 'edit') !== 'view',
)
const canSuggest = computed(
  () =>
    takesComments &&
    !!props.shared &&
    !props.locked &&
    ['edit', 'suggest'].includes(props.can ?? 'edit'),
)
/** Runs a More menu item: closes the menu first. */
function fromMore(run: () => void) {
  barMore.value = false
  run()
}
function emitView() {
  clearTimeout(viewTimer)
  const ed = editor.value
  if (ed) emit('view', { selection: selectedText(ed.state), before: textBeforeCursor(ed.state) })
}
/** Which formats the selection has, for the toolbar's pressed buttons. */
const active = ref({ bold: false, italic: false, link: false })
function readActive() {
  const ed = editor.value
  if (!ed) return
  active.value = {
    bold: ed.isActive('bold'),
    italic: ed.isActive('italic'),
    link: ed.isActive('link'),
  }
  blockStyle.value = readBlockStyle(ed)
}
function toggle(mark: 'bold' | 'italic') {
  const ed = editor.value
  if (!ed) return
  ed.chain().focus().toggleMark(mark).run()
  readActive()
}
function clearFormatting() {
  editor.value?.chain().focus().unsetAllMarks().run()
  readActive()
}

// ---------------------------------------------------------------- paragraph styles

/**
 * What the selected paragraphs are, offered in the toolbar's style menu: plain text, a heading,
 * a quote or a list. `hint` is the Markdown that makes the same style as you type. A script's
 * lines are Fountain, so a script scene has no such menu.
 */
type BlockStyle = 'text' | 'h1' | 'h2' | 'h3' | 'quote' | 'bullets' | 'numbers' | 'tasks'
const BLOCK_STYLES: { id: BlockStyle; icon: typeof Pilcrow; hint?: string }[] = [
  { id: 'text', icon: Pilcrow },
  { id: 'h1', icon: Heading1, hint: '#' },
  { id: 'h2', icon: Heading2, hint: '##' },
  { id: 'h3', icon: Heading3, hint: '###' },
  { id: 'quote', icon: TextQuote, hint: '>' },
  { id: 'bullets', icon: List, hint: '-' },
  { id: 'numbers', icon: ListOrdered, hint: '1.' },
  { id: 'tasks', icon: ListTodo },
]
/**
 * The style menu hangs under the bar, from its named button; the formatting stays in view.
 * (It used to swap the whole bar for a row of style icons behind a Back arrow.)
 */
const turning = ref(false)
const styleMenuEl = ref<HTMLElement>()
/** The style of the block holding the selection's start; null for one the menu does not offer. */
const blockStyle = ref<BlockStyle | null>('text')
/** The style menu's button says what the paragraph is now, in words, not as an icon. */
const blockName = computed(() =>
  blockStyle.value ? t(`slash.commands.${blockStyle.value}.title`) : t('format.style'),
)
const canTurn = computed(() => !isScript(props.format))
/** A menu pick: the style it already has only closes the menu (a tick there means "this one"). */
function pickStyle(style: BlockStyle) {
  if (style === blockStyle.value) {
    turning.value = false
    editor.value?.commands.focus()
    return
  }
  turnInto(style)
}
function readBlockStyle(ed: Editor): BlockStyle | null {
  const { $from } = ed.state.selection
  // The nearest wrapper wins: a list in a quote is a list.
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d)
    switch (n.type.name) {
      case 'heading':
        return n.attrs.level <= 3 ? (`h${n.attrs.level}` as BlockStyle) : null
      case 'listItem':
        if (n.attrs.checked !== null && n.attrs.checked !== undefined) return 'tasks'
        break
      case 'bulletList':
        return 'bullets'
      case 'orderedList':
        return 'numbers'
      case 'blockquote':
        return 'quote'
    }
  }
  return $from.parent.type.name === 'paragraph' ? 'text' : null
}
/** Ticks boxes on (false), or takes them off (null), the items of the list holding the selection. */
function setTasks(ed: Editor, checked: false | null) {
  const { $from, $to } = ed.state.selection
  const range = $from.blockRange($to, (n) => n.type.name === 'bulletList')
  if (!range) return
  const tr = ed.state.tr
  let pos = range.start
  for (let i = range.startIndex; i < range.endIndex; i++) {
    const item = range.parent.child(i)
    if (item.type.name === 'listItem')
      tr.setNodeMarkup(pos, undefined, { ...item.attrs, checked: checked === null ? null : false })
    pos += item.nodeSize
  }
  if (tr.docChanged) ed.view.dispatch(tr)
}
/** Takes the selection out of its list or quote, back to plain paragraphs. */
function unwrap(ed: Editor) {
  const was = readBlockStyle(ed)
  if (was === 'bullets' || was === 'tasks') {
    if (was === 'tasks') setTasks(ed, null)
    ed.chain().focus().toggleBulletList().run()
  } else if (was === 'numbers') ed.chain().focus().toggleOrderedList().run()
  else if (was === 'quote') ed.chain().focus().unsetBlockquote().run()
}
/** Gives the selected paragraphs a style; the style they already have takes them back to text. */
function turnInto(style: BlockStyle) {
  const ed = editor.value
  if (!ed || !writable.value) return
  const was = readBlockStyle(ed)
  const to = style === was ? 'text' : style
  switch (to) {
    case 'text':
      unwrap(ed)
      ed.chain().focus().setParagraph().run()
      break
    case 'h1':
    case 'h2':
    case 'h3':
      // A list item opens with a paragraph: a heading leaves the list first.
      unwrap(ed)
      ed.chain()
        .focus()
        .setHeading({ level: Number(to[1]) as 1 | 2 | 3 })
        .run()
      break
    case 'quote':
      if (was === 'bullets' || was === 'numbers' || was === 'tasks') unwrap(ed)
      ed.chain().focus().setParagraph().setBlockquote().run()
      break
    case 'bullets':
      if (was === 'tasks') setTasks(ed, null)
      else {
        if (was === 'quote') unwrap(ed)
        ed.chain().focus().setParagraph().toggleBulletList().run()
      }
      break
    case 'numbers':
      if (was === 'tasks') setTasks(ed, null)
      if (was === 'quote') unwrap(ed)
      ed.chain().focus().setParagraph().toggleOrderedList().run()
      break
    case 'tasks':
      if (was === 'quote') unwrap(ed)
      if (was !== 'bullets') ed.chain().focus().setParagraph().toggleBulletList().run()
      setTasks(ed, false)
      ed.commands.focus()
      break
  }
  readActive()
  turning.value = false
  // The block may have moved (a heading is taller): the bar follows.
  void nextTick(() => {
    const now = selectionBox()
    if (now) bar.value = now
  })
}

// ---------------------------------------------------------------- highlights and the stash

/** The highlight colours shown in the selection toolbar. */
const colouring = ref(false)
watch(bar, (b) => {
  if (!b) {
    colouring.value = false
    turning.value = false
  }
})
watch(colouring, (c) => {
  if (c) barMore.value = false
})
watch(turning, (c) => {
  if (c) barMore.value = false
})
watch(barMore, (m) => {
  if (m) turning.value = false
})
watch([bar, barMore, colouring, turning], () => void nextTick(placeBar), { flush: 'post' })
const colourName = (c: HighlightColor) => {
  const name = t(`markers.colors.${c}`)
  const meaning = props.highlightKey?.[c]
  return meaning ? t('markers.colorMeaning', { color: name, meaning }) : name
}
function highlight(c: HighlightColor) {
  editor.value?.chain().focus().setHighlightColor(c).run()
  colouring.value = false
}
function unhighlight() {
  editor.value?.chain().focus().unsetMark('highlight').run()
  colouring.value = false
}

/**
 * Cuts the selection to the stash: its Markdown goes there, and it leaves the text. In the
 * continuous view, only within one scene.
 */
function cutToStash() {
  const ed = editor.value
  if (!ed || !writable.value) return
  const { from, to, empty } = ed.state.selection
  if (empty) return
  const scene = continuous ? sceneAtPos(ed, from) : (props.scene ?? null)
  if (continuous) {
    const r = scene ? sceneRange(ed.state, scene) : null
    if (!r || to > r.to) return
  }
  const cut = ed.state.doc.cut(from, to).toJSON() as PMNode
  const markdown = docToMarkdown(
    continuous ? { type: 'doc', content: cut.content?.[0]?.content ?? [] } : cut,
  ).trim()
  if (!markdown) return
  ed.chain().focus().deleteSelection().run()
  emit('stash', markdown, scene)
  bar.value = null
}
/**
 * A selection dragged out of the text carries a passage (itemDrag.ts): its Markdown, the scene, its
 * first words. The text's own drag stays as it is for a drop in the text. A drop in the Notebook
 * moves it there with this editor's own cut, while the words are still where they were.
 */
function onPassageDrag(e: DragEvent) {
  const ed = editor.value
  if (!ed || !e.dataTransfer || !ed.view.dragging) return
  const p = selectedPassage()
  if (!p) return
  startItemDrag(e, p, { kind: t('drag.kind.passage') })
}
/**
 * The selection as a passage the Notebook can take, in one scene; its cut is offered while the
 * text stays as it is now.
 */
function selectedPassage(): Extract<DragItem, { kind: 'passage' }> | null {
  const ed = editor.value
  if (!ed) return null
  const { from, to, empty } = ed.state.selection
  if (empty) return null
  const scene = continuous ? sceneAtPos(ed, from) : (props.scene ?? null)
  if (!scene) return null
  if (continuous) {
    const r = sceneRange(ed.state, scene)
    if (!r || to > r.to) return null
  }
  const cut = ed.state.doc.cut(from, to).toJSON() as PMNode
  const markdown = docToMarkdown(
    continuous ? { type: 'doc', content: cut.content?.[0]?.content ?? [] } : cut,
  ).trim()
  if (!markdown) return null
  const words = ed.state.doc.textBetween(from, to, ' ', ' ')
  const label = words.length > 40 ? `${words.slice(0, 40).trimEnd()}…` : words
  const doc = ed.state.doc
  const cutter: PassageCutter = (md) => {
    const now = editor.value
    if (!now || md !== markdown || !writable.value) return false
    // The text changed in between: the passage is cut from the saved scene instead.
    if (!now.state.doc.eq(doc)) return false
    now.chain().setTextSelection({ from, to }).deleteSelection().run()
    // Undo puts the words back where they were, while this editor is open.
    return () => {
      const back = editor.value
      return !!back && !back.isDestroyed && insertMarkdown(back.view, from, markdown)
    }
  }
  passageCutters.set(scene, cutter)
  myCutters.set(scene, cutter)
  return { kind: 'passage', scene, text: markdown, label }
}
/** Move to the Notebook, from the selection's menu: the folder menu, as after a drop on its icon. */
/** "Make a skill from this" on the selection: the writer's own words, as a voice or anything else. */
function skillFromPassage() {
  const p = selectedPassage()
  if (!p) return
  useMakeSkillStore().open({ kind: 'text', text: p.text, title: p.label, own: true })
}
function passageToNotebook() {
  const p = selectedPassage()
  const at = barEl.value?.getBoundingClientRect() ?? el.value?.getBoundingClientRect()
  if (!p || !at) return
  folderMenu.value = { item: p, copy: false, at }
}
/** The cuts this editor offered: gone with it, since a closed editor cannot cut. */
const myCutters = new Map<string, PassageCutter>()
onBeforeUnmount(() => {
  for (const [scene, fn] of myCutters)
    if (passageCutters.get(scene) === fn) passageCutters.delete(scene)
})
/** Opens the Inbox with the selected passage in its field, the text left as it is. */
function sendToInbox() {
  const ed = editor.value
  if (!ed) return
  const { from, to, empty } = ed.state.selection
  if (empty) return
  const cut = ed.state.doc.cut(from, to).toJSON() as PMNode
  const markdown = docToMarkdown(
    continuous ? { type: 'doc', content: cut.content?.[0]?.content ?? [] } : cut,
  ).trim()
  if (markdown) inboxStore.openWith(markdown)
}
function sceneAtPos(ed: Editor, pos: number): string | null {
  const $pos = ed.state.doc.resolve(pos)
  for (let d = $pos.depth; d > 0; d--)
    if ($pos.node(d).type.name === 'sceneSection')
      return String($pos.node(d).attrs.id ?? '') || null
  return null
}
/** Puts a stashed passage at the caret. */
function insertAtCaret(markdown: string, caretAfter = false): boolean {
  const ed = editor.value
  if (!ed || !writable.value) return false
  if (!insertMarkdown(ed.view, ed.state.selection.to, markdown)) return false
  // What went in is left selected, unless the writer is to type on after it.
  if (caretAfter) ed.commands.setTextSelection(ed.state.selection.to)
  return true
}
/**
 * Selects a marker the book's list points at (`bookMarkers`): the `nth` showing `text`, in
 * `scene` in the continuous view. False when it is not in the text any more.
 */
function selectMarker(text: string, nth = 0, scene?: string | null): boolean {
  const ed = editor.value
  if (!ed) return false
  const within = continuous && scene ? sceneRange(ed.state, scene) : null
  const m = findMarker(ed.state, text, nth, within)
  if (!m) return false
  ed.chain().focus().setTextSelection({ from: m.from, to: m.to }).scrollIntoView().run()
  return true
}
/**
 * Opened from search across the project: lights the `nth` place `query` reads (ignoring case and
 * accents, as that search does), in `scene` in the continuous view, with the caret after it and
 * the line in the middle of the sheet. The first when there are fewer now; false when none.
 */
function spotText(query: string, nth = 0, scene?: string | null): boolean {
  const ed = editor.value
  if (!ed) return false
  const within = continuous && scene ? sceneRange(ed.state, scene) : null
  let all = findFolded(ed.state.doc, query, within)
  // A passage over several paragraphs (the whole of an edit Shiro wrote): found across them.
  if (!all.length)
    all = findAllInDoc(ed.state, query).filter(
      (r) => !within || (r.from >= within.from && r.to <= within.to),
    )
  const m = all[nth] ?? all[0]
  if (!m) return false
  ed.commands.focus(undefined, { scrollIntoView: false })
  spotlight(ed.view, m)
  const dom = ed.view.domAtPos(m.from).node
  const el = dom instanceof Element ? dom : dom.parentElement
  el?.scrollIntoView({ block: 'center' })
  return true
}

// ---------------------------------------------------------------- readings (ruby)

const rubying = ref<{ x: number; y: number; words: string; reading: string; had: boolean } | null>(
  null,
)
const rubyField = ref<HTMLInputElement>()
/** The readings the book already gives these words, offered under the field. */
const rubyOffers = ref<string[]>([])
/** Opens the reading of the selected words, or of the kanji beside the caret (Mod-Alt-K). */
async function openRuby() {
  const ed = editor.value
  if (!ed || !writable.value) return
  const at = rubyTarget(ed.state)
  if (!at) return void emit('say', t('japanese.rubyNeeds'))
  ed.commands.setTextSelection({ from: at.from, to: at.to })
  const c = pageRect(ed.view.coordsAtPos(at.from))
  const end = pageRect(ed.view.coordsAtPos(at.to, -1))
  rubyOffers.value = readingsFor(ed.state.doc, at.text).filter((r) => r !== at.reading)
  const { width: vw, height: vh } = pageWindow()
  rubying.value = {
    x: Math.max(8, Math.min(c.left, vw - 364)),
    y: Math.min(Math.max(c.bottom, end.bottom) + 10, vh - 110),
    words: at.text,
    reading: at.reading || (rubyOffers.value.length === 1 ? rubyOffers.value[0]! : ''),
    had: !!at.reading,
  }
  linkCard.value = null
  bar.value = null
  await nextTick()
  rubyField.value?.focus()
  rubyField.value?.select()
}
function saveRuby(reading = rubying.value?.reading ?? '') {
  const ed = editor.value
  if (!ed || !rubying.value) return
  rubying.value = null
  if (!applyRuby(ed, reading)) emit('say', t('japanese.rubyRefused'))
}
function closeRuby() {
  rubying.value = null
  editor.value?.commands.focus()
}
function rubyKey(e: KeyboardEvent) {
  // The key that ends an input method's word is not the dialog's.
  if (e.isComposing) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeRuby()
  } else if (e.key === 'Enter' && e.target === rubyField.value) {
    e.preventDefault()
    saveRuby()
  }
}
function toggleDots() {
  editor.value?.chain().focus().toggleDots().run()
}

// ---------------------------------------------------------------- links

const linking = ref<{ x: number; y: number; href: string } | null>(null)
const linkField = ref<HTMLInputElement>()
/** Opens the link popover on the selection, or on the link the caret is in (Mod-Shift-K). */
async function openLink() {
  const ed = editor.value
  if (!ed || !writable.value) return
  const href = String(ed.getAttributes('link').href ?? '')
  if (href) ed.chain().extendMarkRange('link').run()
  const c = pageRect(ed.view.coordsAtPos(ed.state.selection.from))
  linking.value = { x: c.left, y: c.bottom + 6, href }
  linkCard.value = null
  bar.value = null
  await nextTick()
  linkField.value?.focus()
  linkField.value?.select()
}
function applyLink() {
  const ed = editor.value
  const l = linking.value
  if (!ed || !l) return
  const raw = l.href.trim()
  // An address without its scheme is a web address.
  const href = raw && !/^[a-z][a-z0-9+.-]*:|^[#/]/i.test(raw) ? `https://${raw}` : raw
  if (!href) ed.chain().focus().extendMarkRange('link').unsetLink().run()
  else if (ed.state.selection.empty && !ed.isActive('link'))
    ed.chain()
      .focus()
      .insertContent({ type: 'text', text: raw, marks: [{ type: 'link', attrs: { href } }] })
      .run()
  else ed.chain().focus().extendMarkRange('link').setLink({ href }).run()
  linking.value = null
}
function removeLink() {
  editor.value?.chain().focus().extendMarkRange('link').unsetLink().run()
  linking.value = null
  linkCard.value = null
}
function openHref(href: string) {
  if (!href) return
  if (backend.openExternal) backend.openExternal(href)
  else window.open(href, '_blank', 'noopener')
}
function closeLink() {
  linking.value = null
  editor.value?.commands.focus()
}
function linkKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    closeLink()
  } else if (e.key === 'Enter' && e.target === linkField.value) {
    e.preventDefault()
    applyLink()
  }
}
/** A caret resting in a link shows its address, with Open, Edit and Remove. */
const linkCard = ref<{ x: number; y: number; href: string } | null>(null)
function readLinkCard() {
  const ed = editor.value
  if (!ed || linking.value || !ed.state.selection.empty || !ed.view.hasFocus()) {
    linkCard.value = null
    return
  }
  const href = ed.isActive('link') ? String(ed.getAttributes('link').href ?? '') : ''
  if (!href) return void (linkCard.value = null)
  const c = pageRect(ed.view.coordsAtPos(ed.state.selection.from))
  linkCard.value = { x: c.left, y: c.bottom + 6, href }
}

/** The system's spellchecker and autocorrect on the text, or Shiro's own only. */
function systemSpelling(on: boolean) {
  const dom = editor.value?.view.dom
  if (!dom) return
  dom.setAttribute('spellcheck', on ? 'true' : 'false')
  dom.setAttribute('autocorrect', on ? 'on' : 'off')
  dom.setAttribute('autocapitalize', on ? 'sentences' : 'off')
}
watch(
  () => props.systemSpellcheck,
  (on) => systemSpelling(!!on),
)

/** Fixes quotes, dashes and spacing in the selection, or in the whole text. */
function fixTypography() {
  const ed = editor.value
  if (!ed || !writable.value) return 0
  const { from, to, empty } = ed.state.selection
  const n = fixTypographyRange(ed.view, props.lang, {
    dashes: props.dashes !== false,
    spelling: spelling.value,
    ...(empty ? {} : { from, to }),
  })
  emit('say', n ? t('typography.fixed', { n }, n) : t('typography.none'))
  return n
}
async function copyMarkdown() {
  const ed = editor.value
  if (!ed) return
  emit('say', (await copyAsMarkdown(ed.view)) ? t('write.copiedMarkdown') : t('write.copyFailed'))
}

/** Ask Shiro: the panel sees the selection as it is now. */
function ask() {
  emitView()
  emit('shiro', 'ask')
}
function rewrite() {
  bar.value = null
  void inline.value?.openBar()
}
function listen() {
  bar.value = null
  emit('listen')
}
/**
 * Marks the selection for the print index: `%%index: words%%` right after it, the words standing
 * as the term for the writer to change. With nothing selected, an empty mark with the caret in it.
 */
function markIndex() {
  const ed = editor.value
  if (!ed) return
  const { from, to, empty } = ed.state.selection
  const term = empty
    ? ''
    : ed.state.doc.textBetween(from, to, ' ', ' ').replace(/%%/g, '%').replace(/\s+/g, ' ').trim()
  const mark = `%%index: ${term}%%`
  ed.chain().focus().insertContentAt(to, { type: 'text', text: mark }).run()
  if (!term) ed.commands.setTextSelection(to + mark.length - 2)
  bar.value = null
}
function comment(suggest = false) {
  const ed = editor.value
  if (!ed) return
  emit('comment', selectedText(ed.state), suggest, continuous ? undefined : ed.state.selection.from)
  bar.value = null
}

function recordFact() {
  const ed = editor.value
  if (!ed) return
  emit('fact', selectedText(ed.state))
  bar.value = null
}
function markAs() {
  const ed = editor.value
  if (!ed) return
  emit('mark', selectedText(ed.state))
  bar.value = null
}

// Right-click on an underlined word: suggestions and "Add to dictionary".
const menu = ref<{
  x: number
  y: number
  word: string
  from: number
  to: number
  suggestions: string[] | null
  /** The invented language of the passage, whose lexicon the word is missing from. */
  language?: LanguageWords
} | null>(null)
const menuEl = ref<HTMLElement>()
async function onContextMenu(e: MouseEvent) {
  const ed = editor.value
  if (!ed) return
  const target = (e.target as HTMLElement).closest<HTMLElement>('.spell-error')
  // From the keyboard (the menu key, Shift-F10) the event lands on the editor: use the caret.
  const keyboard = !target && !e.clientX && !e.clientY
  // The pop-ups placed here by hand (spelling, the thesaurus) take the pointer in the page's own
  // pixels. The text's own menu (PointMenu) and posAtCoords take it as the event gives it.
  const pointer = pagePoint(e)
  if ((props.spell || target?.dataset.lang || keyboard) && (target || keyboard)) {
    const hit = target
      ? (() => {
          const from = ed.view.posAtDOM(target, 0)
          const word = target.dataset.word ?? target.textContent ?? ''
          return { from, to: from + word.length, word, lang: target.dataset.lang ?? null }
        })()
      : spellingAt(ed.state, ed.state.selection.head)
    if (hit && (props.spell || hit.lang)) {
      e.preventDefault()
      const at = keyboard ? pageRect(ed.view.coordsAtPos(hit.from)) : null
      return openSpelling(hit, at?.left ?? pointer.x, at?.bottom ?? pointer.y)
    }
  }
  const head = ed.state.selection.head
  // A mention of a World entry or a link to a scene, a note or an entry: its menu, to open it.
  const refEl = keyboard
    ? null
    : (e.target as HTMLElement).closest<HTMLElement>('.mention, .wikilink')
  const refId =
    refEl?.getAttribute('data-entry') ??
    refEl?.getAttribute('data-link') ??
    (keyboard && props.references && !grammarIssueAt(ed.state, head)
      ? (mentionAt(ed.state, head) ?? linkAt(ed.state, head))
      : null)
  if (!refId && openIssue(e)) return
  // Shift with the click, or the system's own spelling suggestions: the system's menu.
  if (e.shiftKey || props.systemSpellcheck) return
  const pos = keyboard ? head : ed.view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos
  const { from, to, empty } = ed.state.selection
  const onSelection = !empty && (keyboard || (pos !== undefined && pos >= from && pos <= to))
  const hit = pos !== undefined && !onSelection ? wordAt(ed.state, pos) : null
  const caret = keyboard ? ed.view.coordsAtPos(head) : null
  const x = caret?.left ?? e.clientX
  const y = caret?.bottom ?? e.clientY
  e.preventDefault()
  if (refId) return openTextMenu(x, y, hit, refId)
  // A word, with nothing selected over it: the thesaurus, when the writer asked for it.
  if (hit && ui.editor.thesaurusMenu && typable.value) {
    const at = keyboard ? pageRect(ed.view.coordsAtPos(hit.from)) : null
    return openThesaurus(hit, at?.left ?? pointer.x, at?.bottom ?? pointer.y)
  }
  // As in any text, a right-click away from the selection puts the caret there, for Paste.
  if (!keyboard && pos !== undefined && !onSelection) ed.commands.setTextSelection(pos)
  openTextMenu(x, y, hit, null)
}

// The text's own menu (docs/design, "Menus"), where the system's menu used to be: cut, copy and
// paste, then what Shiro and the writer do with words. On a mention or a link, the ways to open
// what it points to come first. Shift with the right-click still shows the system's menu.
const textMenu = ref<{
  x: number
  y: number
  word: { from: number; to: number; word: string } | null
  ref: { target: TabTarget; id: string; name: string } | null
} | null>(null)
const hasSelection = computed(() => !!textMenu.value && !editor.value?.state.selection.empty)
function openTextMenu(
  x: number,
  y: number,
  word: { from: number; to: number; word: string } | null,
  refId: string | null,
) {
  const entry = refId ? workspace.world?.get(refId) : undefined
  const node = refId && !entry ? workspace.vault?.node(refId) : undefined
  const ref = entry
    ? { target: { kind: 'entry', id: entry.id } as TabTarget, id: entry.id, name: entry.name }
    : node && (node.kind === 'scene' || node.kind === 'note')
      ? {
          target: { kind: 'doc', id: node.id } as TabTarget,
          id: node.id,
          name: node.title || t('write.untitled'),
        }
      : null
  textMenu.value = { x, y, word, ref }
}
function closeTextMenu() {
  textMenu.value = null
  // Escape or a click away: back to the text. A row that went elsewhere (Ask Shiro) keeps its place.
  void nextTick(() => {
    const a = document.activeElement
    if (!a || a === document.body) editor.value?.commands.focus()
  })
}
/** Cut and copy go through the editor, so the clipboard gets its formatting as a paste does. */
function clip(how: 'cut' | 'copy') {
  editor.value?.view.focus()
  document.execCommand(how)
}
async function pasteHere() {
  const ed = editor.value
  if (!ed) return
  ed.view.focus()
  const text = await navigator.clipboard?.readText().catch(() => null)
  if (text) ed.view.pasteText(text)
  else emit('say', t('textMenu.pasteKeys', { keys: platform.mac ? '⌘V' : 'Ctrl+V' }))
}
function lookUpWordAt() {
  const m = textMenu.value
  if (m?.word) openThesaurus(m.word, m.x, m.y)
}

/**
 * A word of the World's invented languages: in a passage marked with one, from its lexicon; in the
 * book's own prose, a word used in it (a loanword).
 */
function lexiconWord(word: string, lang: string | null) {
  const key = wordKey(word)
  const marked = lang ? workspace.languages.get(lang) : undefined
  if (marked) {
    const w = marked.words.get(key)
    return w ? { language: marked, word: w } : null
  }
  for (const l of workspace.languages.values()) {
    const w = l.words.get(key)
    if (w?.loan) return { language: l, word: w }
  }
  return null
}
const lexiconCard = ref<{ x: number; y: number; language: LanguageWords; word: LexWord } | null>(
  null,
)
const router = useRouter()
function openLanguage(id: string, word: string) {
  lexiconCard.value = null
  void router?.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'world' },
    query: { entry: id, word },
  })
}
// A lexicon changed: passages in its language are checked again.
watch(
  () =>
    [...workspace.languages.values()]
      .map((l) => `${l.code}:${[...l.words.keys()].join(' ')}`)
      .join('|'),
  () => editor.value && recheckSpelling(editor.value.view),
)

// The thesaurus: synonyms, opposites and definitions of a word, offline, with one-click replacement.
const dictionaries = useDictionariesStore()
const lookupMenu = ref<{
  x: number
  y: number
  word: string
  from: number
  to: number
  lang: ThesaurusLang | null
  result: Lookup | null | 'none' | 'unavailable' | 'failed' | 'missing'
} | null>(null)
/** The thesaurus to download, while the menu says its language's is missing. */
const thesaurusOffer = computed(() => {
  const m = lookupMenu.value
  return m?.result === 'missing' && m.lang ? (thesaurusFor(m.lang) ?? null) : null
})
function openThesaurus(
  hit: { from: number; to: number; word: string; lang?: string | null },
  x: number,
  y: number,
) {
  // A word of an invented language: its lexicon card in place of the thesaurus.
  const lex = lexiconWord(hit.word, hit.lang ?? null)
  if (lex) {
    lexiconCard.value = { x, y, ...lex }
    return
  }
  const lang = thesaurusLang(hit.lang ?? props.lang)
  const result = lang && thesaurusFor(lang) ? null : 'unavailable'
  lookupMenu.value = { x, y, word: hit.word, from: hit.from, to: hit.to, lang, result }
  if (!result) void lookUpWord()
}
async function lookUpWord() {
  const m = lookupMenu.value
  if (!m?.lang) return
  lookupMenu.value = { ...m, result: null }
  const result = await dictionaries.lookUp(m.word, m.lang).then(
    (r) => r ?? ('none' as const),
    () => 'failed' as const,
  )
  const now = lookupMenu.value
  if (now && now.from === m.from && now.word === m.word) lookupMenu.value = { ...now, result }
}
// Downloaded from the menu: the word is looked up at once.
watch(
  () => thesaurusOffer.value && dictionaries.installed?.includes(thesaurusOffer.value.id),
  (here) => here && void lookUpWord(),
)
/** The caret as the browser has it: a click just before the key may not be read by the editor yet. */
function caretNow(ed: Editor): number {
  const sel = globalThis.getSelection?.()
  if (sel?.isCollapsed && sel.focusNode && ed.view.dom.contains(sel.focusNode))
    try {
      return ed.view.posAtDOM(sel.focusNode, sel.focusOffset)
    } catch {
      // A position the editor does not map: its own selection then.
    }
  return ed.state.selection.head
}
/** From the keyboard: the selected words, or the word at the caret. */
function lookUpHere() {
  const ed = editor.value
  if (!ed || !typable.value) return
  const { from, to, empty, $from, $to } = ed.state.selection
  const picked = empty || !$from.sameParent($to) ? '' : ed.state.doc.textBetween(from, to).trim()
  const hit =
    picked && picked.length <= 60 && /\p{L}/u.test(picked)
      ? { from, to, word: picked, lang: wordAt(ed.state, from)?.lang ?? null }
      : wordAt(ed.state, empty ? caretNow(ed) : ed.state.selection.head)
  if (!hit) return emit('say', t('write.thesaurus.noWord'))
  const at = pageRect(ed.view.coordsAtPos(hit.from))
  openThesaurus(hit, at.left, at.bottom)
}
function replaceFromThesaurus(word: string) {
  const m = lookupMenu.value
  const ed = editor.value
  lookupMenu.value = null
  if (!m || !ed) return
  // Only if the word is still there: the text may have changed while the menu was open.
  if (ed.state.doc.textBetween(m.from, m.to) !== m.word) return void ed.commands.focus()
  // As plain text, with the marks around it, written like the word it replaces.
  ed.chain()
    .focus()
    .command(({ tr }) => {
      tr.insertText(fitCase(m.word, word), m.from, m.to)
      return true
    })
    .run()
}
function closeThesaurus() {
  lookupMenu.value = null
  editor.value?.commands.focus()
}
/** The spelling menu for a word: its suggestions, and Add to dictionary. */
async function openSpelling(
  hit: { from: number; to: number; word: string; lang?: string | null },
  x: number,
  y: number,
) {
  const { word, from, to } = hit
  // A word of an invented language: the closest words of its lexicon, and Add to it.
  const language = hit.lang ? workspace.languages.get(hit.lang) : undefined
  if (language) {
    menu.value = { x, y, word, from, to, suggestions: closestWords(language, word), language }
    await nextTick()
    menuEl.value?.querySelector<HTMLElement>('button')?.focus()
    return
  }
  if (!props.spell) return
  menu.value = { x, y, word, from, to, suggestions: null }
  await nextTick()
  menuEl.value?.querySelector<HTMLElement>('button')?.focus()
  const suggestions = await props.spell.suggest(word).catch(() => [])
  if (menu.value?.word === word) menu.value = { ...menu.value, suggestions }
  await nextTick()
  menuEl.value?.querySelector<HTMLElement>('button')?.focus()
}
/** On a touch screen, a tap on an underlined word opens its suggestions (no right-click there). */
function onTap(e: MouseEvent) {
  if (!touch) return
  const ed = editor.value
  const target = (e.target as HTMLElement).closest<HTMLElement>('.spell-error')
  if (!ed || !target || !(props.spell || target.dataset.lang)) return
  const from = ed.view.posAtDOM(target, 0)
  const word = target.dataset.word ?? target.textContent ?? ''
  const box = pageRect(target)
  void openSpelling(
    { from, to: from + word.length, word, lang: target.dataset.lang ?? null },
    box.left,
    box.bottom,
  )
}
/** Moves to the next or previous spelling or grammar issue, selects it and says what it is. */
function stepIssue(dir: 1 | -1) {
  const ed = editor.value
  if (!ed) return
  const pos = dir > 0 ? ed.state.selection.to : ed.state.selection.from
  const i = nextIssue(ed.state, pos, dir)
  if (!i) return emit('say', t('write.noIssues'))
  ed.chain().focus().setTextSelection({ from: i.from, to: i.to }).scrollIntoView().run()
  emit(
    'say',
    i.kind === 'spelling'
      ? t('write.issueSpelling', { word: i.text })
      : t('write.issueGrammar', { message: i.text }),
  )
}
/** Says what is marked where the caret is: issues, comments, proposed changes. */
function whatsHere() {
  const ed = editor.value
  if (!ed) return
  const m = marksAt(ed.state, ed.state.selection.head)
  const parts = [
    ...m.issues.map((i) =>
      i.kind === 'spelling'
        ? t('write.issueSpelling', { word: i.text })
        : t('write.issueGrammar', { message: i.text }),
    ),
    ...(m.comments.length
      ? [t('write.hereComments', { n: m.comments.length }, m.comments.length)]
      : []),
    ...(m.proposals.length
      ? [t('write.hereChanges', { n: m.proposals.length }, m.proposals.length)]
      : []),
  ]
  emit('say', parts.length ? parts.join(' ') : t('write.hereNothing'))
}
function replace(s: string) {
  const m = menu.value
  const ed = editor.value
  menu.value = null
  if (!m || !ed) return
  // Only if the word is still there: the text may have changed while the menu was open.
  if (ed.state.doc.textBetween(m.from, m.to) !== m.word) return void ed.commands.focus()
  ed.chain().focus().insertContentAt({ from: m.from, to: m.to }, s).run()
}
function addWord() {
  const m = menu.value
  if (!m || !editor.value) return
  if (m.language) void workspace.addToLexicon(m.language.code, { word: m.word })
  else emit('addWord', m.word)
  acceptWord(editor.value.view, m.word)
  menu.value = null
  editor.value.commands.focus()
}
function closeMenu() {
  menu.value = null
  editor.value?.commands.focus()
}
function menuKey(e: KeyboardEvent) {
  const items = [...(menuEl.value?.querySelectorAll<HTMLElement>('button') ?? [])]
  const i = items.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'Escape') closeMenu()
  else if (e.key === 'ArrowDown') items[(i + 1) % items.length]?.focus()
  else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length]?.focus()
  else return
  e.preventDefault()
}

// ---------------------------------------------------------------- grammar and style

// Right-click on an underline, or the menu key with the caret on one: what is wrong and why, the
// fixes, and Ignore, Add to style sheet, Turn off the rule.
const issue = ref<{
  x: number
  y: number
  from: number
  to: number
  issue: GrammarIssue
  text: string
} | null>(null)
const issueEl = ref<HTMLElement>()
/** The grammar menu for the issue under the click or the caret; false when there is none. */
function openIssue(e: MouseEvent): boolean {
  const ed = editor.value
  if (!ed || !props.grammar) return false
  const target = (e.target as HTMLElement).closest<HTMLElement>('.grammar-issue')
  // From the keyboard, the event lands on the editor itself: use the caret.
  const pos = target ? ed.view.posAtDOM(target, 0) : ed.state.selection.head
  const hit = grammarIssueAt(ed.state, target ? pos + 1 : pos)
  if (!hit) return false
  e.preventDefault()
  const at = target || e.clientX || e.clientY ? null : pageRect(ed.view.coordsAtPos(hit.from))
  const pointer = pagePoint(e)
  issue.value = { x: at?.left ?? pointer.x, y: at?.bottom ?? pointer.y, ...hit }
  void nextTick(() => issueEl.value?.querySelector<HTMLElement>('button')?.focus())
  return true
}
/** A fix as it reads on its button: no-break spaces made visible, a removal said in words. */
function fixLabel(r: string, i: { issue: GrammarIssue; text: string }) {
  if (!r) return t('grammar.remove', { text: i.text.slice(i.issue.start, i.issue.end).trim() })
  return r.replace(/[\u00a0\u202f]/g, '⍽')
}
function applyFix(r: string) {
  const i = issue.value
  const ed = editor.value
  if (!i || !ed) return
  // Only while the issue is still there: the text may have changed while the menu was open.
  const now = grammarIssueAt(ed.state, i.to > i.from ? i.from + 1 : i.from)
  if (!now || now.from !== i.from || now.to !== i.to) {
    issue.value = null
    return void ed.commands.focus()
  }
  // As plain text, with the marks around it: a fix never brings markup of its own.
  ed.chain()
    .focus()
    .command(({ tr }) => {
      if (r) tr.insertText(r, i.from, i.to)
      else tr.delete(i.from, i.to)
      return true
    })
    .run()
  issue.value = null
}
/** Words of the issue the style sheet can keep: letters, not a lone space or sign. */
const keepable = computed(() => {
  const i = issue.value
  const words = i ? i.text.slice(i.issue.start, i.issue.end).trim() : ''
  return /\p{L}{2}/u.test(words) ? words : ''
})
async function ignoreIssue() {
  const i = issue.value
  if (!i) return
  await grammarStore.ignore(i.issue, i.text)
  closeIssue()
}
async function keepInStyleSheet() {
  const i = issue.value
  if (!i || !keepable.value) return
  await grammarStore.addToStyleSheet(keepable.value, i.issue.title)
  closeIssue()
}
async function turnOffRule() {
  const i = issue.value
  if (!i) return
  await grammarStore.setRule(i.issue.rule, false)
  closeIssue()
}
function closeIssue() {
  issue.value = null
  editor.value?.commands.focus()
}
function issueKey(e: KeyboardEvent) {
  const items = [...(issueEl.value?.querySelectorAll<HTMLElement>('button') ?? [])]
  const i = items.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'Escape') closeIssue()
  else if (e.key === 'ArrowDown') items[(i + 1) % items.length]?.focus()
  else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length]?.focus()
  else return
  e.preventDefault()
}
watch(
  () => grammarStore.version,
  () => editor.value && props.grammar && refreshGrammar(editor.value.view),
)
watch(
  () => grammarStore.generation,
  () => editor.value && props.grammar && recheckGrammar(editor.value.view),
)

// ---------------------------------------------------------------- the slash menu

const slash = ref<{
  query: string
  at: { x: number; top: number; bottom: number }
  /** The slash is alone in a paragraph: the menu leads with the bar of headings and lists. */
  emptyLine: boolean
} | null>(null)
const slashMenu = ref<InstanceType<typeof SlashMenu>>()
/**
 * Where a menu opened at the caret goes: under the line, or beside it when lines run down the page,
 * so the words typed into the menu stay in sight.
 */
function menuPlace(
  view: Parameters<typeof pageAxis>[0],
  c: { left: number; right: number; top: number; bottom: number },
  width: number,
) {
  if (!pageAxis(view)?.vertical) return { x: c.left, top: c.top, bottom: c.bottom }
  const left = c.left - width - 10
  return { x: left > 8 ? left : c.right + 10, top: c.bottom, bottom: c.top - 6 }
}
function onSlash(q: SlashQuery | null) {
  const ed = editor.value
  if (!q || !ed) {
    slash.value = null
    return
  }
  const c = pageRect(ed.view.coordsAtPos(q.from))
  const line = ed.state.selection.$from.parent
  const emptyLine =
    line.type.name === 'paragraph' &&
    line.textContent.trim() === `/${q.query}`.trim() &&
    !ed.isActive('table')
  slash.value = { query: q.query, at: menuPlace(ed.view, c, 320), emptyLine }
}
function closeSlash() {
  if (editor.value) closeSlashMenu(editor.value.view)
}
/**
 * With an on-screen keyboard up, the menu is a tray docked on it, in the keyboard bar's place:
 * the keyboard's height, or 0 for the menu at the caret.
 */
const slashDock = computed(() => (touch && focused.value ? keyboard.value : 0))
// What is docked at the foot of the screen grew (the slash menu's tray, Shiro's): the page ends at its
// top (AppShell), and the line being written scrolls up to stay just above it.
watch(dockHeight, async (h, was) => {
  if (h <= was) return
  await nextTick()
  const ed = editor.value
  if (!ed || ed.isDestroyed) return
  const { from, to, empty } = ed.state.selection
  const caret = pageRect(ed.view.coordsAtPos(empty ? from : to))
  // Clear of the soft edge the text fades out under, too.
  const over = caret.bottom + 40 - (pageWindow().height - keyboard.value - h)
  if (over > 0) scroller(ed.view.dom)?.scrollBy({ top: over })
})
// The text box keeps the focus while the menu is open; screen readers follow the highlighted row.
watch(
  () => [slash.value, slashMenu.value?.activeId, slashMenu.value?.controls] as const,
  ([open, id, controls]) => {
    const dom = editor.value?.view.dom
    if (!dom) return
    dom.setAttribute('aria-expanded', String(!!open))
    if (open) dom.setAttribute('aria-controls', controls ?? 'slash-menu')
    else dom.removeAttribute('aria-controls')
    if (open && id) dom.setAttribute('aria-activedescendant', id)
    else dom.removeAttribute('aria-activedescendant')
  },
)

const loc = computed(() => langOf(locale.value))
const keys = (id: string) => shortcuts.show(id, platform.mac)
/** Words each built-in command answers to in any language, beside its title. */
const ALIASES: Record<string, string[]> = {
  'diagram-flowchart': ['diagram', 'mermaid', 'chart', 'schema', 'schéma', 'diagramme'],
  'diagram-timeline': ['diagram', 'mermaid', 'chronology', 'chronologie', 'diagramme'],
  'diagram-family': ['diagram', 'mermaid', 'tree', 'arbre', 'famille', 'diagramme'],
  'diagram-sequence': ['diagram', 'mermaid', 'séquence', 'diagramme'],
  'diagram-ask': ['diagram', 'mermaid', 'draw', 'dessiner', 'schéma', 'diagramme'],
  continue: ['write', 'next', 'ai', 'écrire', 'suite'],
  beats: ['outline', 'plan', 'temps forts'],
  brainstorm: ['ideas', 'chat'],
  'rest-of-scene': ['finish', 'end', 'beats', 'fin'],
  'next-scenes': ['draft', 'chapter', 'brouillon'],
  'new-scene': ['add', 'page', 'nouvelle'],
  'split-scene': ['cut', 'divide', 'couper'],
  'merge-scene': ['join', 'glue', 'combine', 'fusionner', 'joindre'],
  'new-chapter': ['add', 'part', 'nouveau'],
  'start-chapter': ['chapter', 'begin', 'break', 'chapitre', 'commencer'],
  moment: ['beat', 'part', 'mark', 'bookmark', 'temps', 'repère', 'passage', 'hidden', 'caché'],
  'section-break': ['hr', '***', 'divider', 'separator', 'line', 'rule', 'blank', 'saut'],
  snapshot: ['save', 'version', 'backup', 'copie'],
  cite: ['source', 'reference', 'citation'],
  'index-term': ['index', 'term', 'keyword', 'back of book', 'terme', 'mot-clé'],
  footnote: ['note', 'endnote', 'fn', 'notes', 'bas de page', 'note de fin'],
  image: ['picture', 'photo', 'illustration', 'figure', 'img', 'media', 'média', 'planche'],
  text: ['paragraph', 'plain', 'body', 'normal', 'p'],
  h1: ['h1', 'heading', 'title', '#'],
  h2: ['h2', 'heading', 'subtitle', '##'],
  h3: ['h3', 'heading', '###'],
  quote: ['blockquote', 'citation', '>'],
  callout: ['note', 'tip', 'warning', 'box', 'aside', 'info', 'encadré', 'astuce'],
  verse: ['poem', 'poetry', 'lyrics', 'stanza', 'poème', 'vers', 'chanson'],
  script: ['screenplay', 'play', 'fountain', 'dialogue', 'scénario', 'théâtre', 'pièce'],
  letter: ['note', 'written', 'mail', 'lettre', 'mot'],
  'screen-post': [
    'instagram',
    'social',
    'photo',
    'feed',
    'réseau',
    'publication',
    'screen',
    'écran',
  ],
  'screen-profile': [
    'tinder',
    'dating',
    'match',
    'rencontre',
    'appli',
    'bumble',
    'hinge',
    'screen',
  ],
  'screen-email': ['mail', 'gmail', 'inbox', 'courriel', 'e-mail', 'screen'],
  'screen-search': ['google', 'search', 'results', 'recherche', 'résultats', 'screen'],
  'screen-news': ['article', 'newspaper', 'press', 'journal', 'presse', 'une', 'screen'],
  'screen-review': ['yelp', 'stars', 'rating', 'avis', 'étoiles', 'note', 'screen'],
  'screen-notifications': [
    'lock screen',
    'phone',
    'notification',
    'écran verrouillé',
    'téléphone',
    'screen',
  ],
  'screen-thread': ['reddit', 'forum', 'comments', 'replies', 'commentaires', 'fil', 'screen'],
  texts: ['texts', 'sms', 'messages', 'chat', 'phone', 'imessage', 'whatsapp', 'textos'],
  epigraph: ['quote', 'attribution', 'cite', 'épigraphe'],
  table: ['grid', 'columns', 'rows', 'tableau'],
  'row-after': ['table', 'add', 'ligne'],
  'row-before': ['table', 'add', 'above', 'ligne', 'avant'],
  'column-before': ['table', 'add', 'left', 'colonne', 'avant'],
  'header-row': ['table', 'header', 'title', 'en-tête'],
  'column-after': ['table', 'add', 'colonne'],
  'delete-row': ['table', 'remove', 'ligne'],
  'delete-column': ['table', 'remove', 'colonne'],
  'delete-table': ['remove', 'tableau'],
  'align-left': ['table', 'column', 'gauche', 'aligner'],
  'align-center': ['table', 'column', 'centre', 'middle', 'centrer'],
  'align-right': ['table', 'column', 'droite', 'numbers', 'aligner'],
  'plain-text': ['unwrap', 'remove', 'paragraph', 'normal'],
  bullets: ['ul', 'unordered', 'list', '-'],
  h4: ['h4', 'heading', '####'],
  h5: ['h5', 'heading', '#####'],
  h6: ['h6', 'heading', '######'],
  tasks: ['todo', 'task', 'checkbox', 'checklist', 'tâche', 'case'],
  bold: ['strong', 'b', 'gras'],
  italic: ['emphasis', 'em', 'i', 'italique'],
  underline: ['u', 'souligné'],
  strike: ['strikethrough', 'delete', 'barré'],
  highlight: ['mark', 'marker', 'surligner', 'tk'],
  code: ['monospace', 'backtick'],
  link: ['url', 'href', 'lien', 'web'],
  'clear-format': ['plain', 'remove', 'reset', 'effacer'],
  'fix-typography': ['quotes', 'smart', 'curly', 'guillemets', 'typographie', 'apostrophes'],
  'copy-markdown': ['copy', 'export', 'copier'],
  'lang-fr': ['language', 'french', 'langue', 'français'],
  'lang-en': ['language', 'english', 'langue', 'anglais'],
  'lang-clear': ['language', 'langue'],
  'scene-index': ['outline', 'headings', 'notes', 'footnotes', 'markers', 'tk', 'issues', 'plan'],
  markers: ['tk', 'highlights', 'book', 'repères', 'surlignages', 'livre'],
  stash: ['cut', 'cuts', 'kept', 'later', 'coupes', 'réserve', 'chutes'],
  undo: ['back', 'annuler'],
  redo: ['again', 'rétablir'],
  numbers: ['ol', 'ordered', 'list', '1.'],
}

const templates = useTemplatesStore()
/** The scene templates the slash menu offers, for the folder the caret's scene is in. */
const sceneTemplates = computed(() => {
  void workspace.version
  const v = workspace.vault
  const id = sceneHere.value
  return templates.sceneGroups((id && v?.parentOf(id)?.id) || undefined)
})
/**
 * A template's text at the caret: its headings as headings, its prompts as the scene's tips, and its
 * variables read from the scene it goes into (its point of view, synopsis, title and chapter) and
 * the book. Only the text and its tips come: the rest of the scene's metadata is the writer's. A template that
 * asks is not asked here, in the middle of the writer's line: its questions take their defaults
 * (docs/templates/README.md, “Questions when an item is made”).
 */
async function insertTemplate(ed: Editor, picked: AvailableTemplate<TextTemplate>) {
  const id = sceneHere.value
  const v = workspace.vault
  // One from More templates is the book's from now on: a change of its own in the history (its
  // text comes in as typing does).
  const x = await templates.action(picked, () => templates.take(picked))
  const vars = v
    ? await sceneVariables(v, id ? v.node(id) : undefined, {
        world: workspace.world ?? undefined,
      })
    : {}
  let text = templateText(x, vars, { library: templates.items })
  // In a scene its prompts join the plan's tips, never the text (docs/templates, “The scene's
  // plan”); a note keeps them as its own.
  const node = id && v ? v.node(id) : undefined
  if (v && node?.kind === 'scene') {
    const planned = plannedScene(text, { tips: node.meta.tips })
    if (planned.meta.tips !== node.meta.tips) {
      await v.updateMeta(node.id, { tips: planned.meta.tips })
      workspace.touch()
    }
    text = planned.body
  }
  const doc = markdownToDoc(text)
  if (ed.isDestroyed) return
  ed.chain()
    .focus()
    .insertContent((doc.content ?? []) as never)
    .run()
}

/** Runs a command on the editor once the `/word` is gone. */
function onEditor(run: (ed: Editor) => void) {
  return () => {
    const ed = editor.value
    if (ed) run(ed)
  }
}
/**
 * Splits the scene at the caret: the text before it stays, the text after it leaves for a new
 * scene. The Write lens saves, takes a snapshot and cuts the files; the text here is left alone.
 */
function split(cut?: { from: number; to: number }): boolean {
  const ed = editor.value
  if (!ed) return false
  const at = ed.state.selection.from
  const scene = sceneHere.value ?? undefined
  // In the continuous view, the scene starts and ends where its section does.
  const range = continuous && scene ? sceneRange(ed.state, scene) : null
  if (continuous && !range) return false
  const start = range?.from ?? 0
  const end = range?.to ?? ed.state.doc.content.size
  const markdown = (from: number, to: number) => {
    const cut = ed.state.doc.cut(from, to).toJSON() as PMNode
    return docToMarkdown(
      continuous ? { type: 'doc', content: cut.content?.[0]?.content ?? [] } : cut,
    ).trim()
  }
  const head = markdown(start, cut?.from ?? at)
  // A break typed on the scene's first line leaves nothing to keep: it stays a section break.
  if (cut && !head) return false
  emit('command', {
    name: 'split-scene',
    head,
    tail: markdown(cut?.to ?? at, end),
    ...(scene ? { scene } : {}),
    ...(cut ? { fromBreak: true } : {}),
  })
  return true
}
/**
 * A scene break typed on its own line (`***`) and Enter: the text before it stays, the text after
 * it goes to a new scene, and the line goes with neither (Undo brings it back as it was typed).
 */
function splitAtBreak(from: number, to: number): boolean {
  if (!editor.value?.isEditable) return false
  return split({ from, to })
}
/** Start a chapter here: the scene the caret is in, after its chapter's first (`chapterStartAt`). */
const mayStartChapter = computed(() => {
  void workspace.version
  const v = workspace.vault
  return !!v && !!sceneHere.value && !!chapterStartAt(v, sceneHere.value)
})
/** A command for the Write lens, naming the scene the caret is in. */
function command(
  name: 'new-scene' | 'new-chapter' | 'start-chapter' | 'snapshot' | 'cite' | 'merge-scene',
) {
  return () => emit('command', { name, ...(sceneHere.value ? { scene: sceneHere.value } : {}) })
}

/** The families of commands that fold into one row with a submenu, before anything is typed. */
const slashFamilies = computed<Record<string, SlashFamily>>(() => {
  const family = (id: string, group: SlashGroup, icon: SlashFamily['icon']): SlashFamily => ({
    id,
    group,
    icon,
    title: t(`slash.families.${id}.title`),
    description: t(`slash.families.${id}.description`),
  })
  return {
    heading: family('heading', 'turn', Heading),
    diagram: family('diagram', 'insert', Workflow),
    block: family('block', 'insert', Blocks),
    screen: family('screen', 'insert', Smartphone),
    highlight: family('highlight', 'format', Highlighter),
    language: family('language', 'format', Languages),
    template: family('template', 'scene', FileText),
    'more-templates': {
      id: 'more-templates',
      group: 'scene',
      icon: Shapes,
      title: t('templates.menu.more'),
      description: t('templates.menu.moreHint'),
    },
  }
})

const slashCommands = computed<SlashCommand[]>(() => {
  const list: SlashCommand[] = []
  // Read each time the menu opens: what the caret is in decides the table and block commands.
  const ed = slash.value ? editor.value : undefined
  const inTable = !!ed?.isActive('table')
  const inBlock = !!ed?.isActive('callout')
  type Extra = Pick<SlashCommand, 'hint' | 'markdown' | 'family' | 'bar' | 'searchOnly'>
  const add = (
    id: string,
    group: SlashGroup,
    icon: SlashCommand['icon'],
    run: () => void,
    extra: Extra = {},
  ) =>
    list.push({
      id,
      group,
      icon,
      run,
      title: t(`slash.commands.${id}.title`),
      description: t(`slash.commands.${id}.description`),
      keywords: ALIASES[id] ?? [],
      ...extra,
    })

  // Write with Shiro: the actions on the slash surface, then two lengths of Continue worth a name
  // of their own.
  if (!noTools.value && !props.simple && sceneHere.value) {
    for (const a of actions.on('slash').filter((x: Action) => x.kind !== 'rewrite'))
      list.push({
        id: `action:${a.key}`,
        group: 'shiro',
        // Every row of Shiro's group is led by the ensō (docs/design, "AI marks").
        icon: AiMark,
        title: actionTitle(a, loc.value),
        description: actionDescription(a, loc.value),
        keywords: [...(a.builtin ? (ALIASES[a.id] ?? []) : []), a.id, 'shiro'],
        ...(a.key === 'com.meetshiro.core/continue' ? { hint: keys('write-bar') } : {}),
        run: () => void inline.value?.openBar({ action: a.key, slash: true }),
      })
    if (actions.find('continue')) {
      add('rest-of-scene', 'shiro', AiMark, () =>
        inline.value?.openBar({ action: 'continue', length: 'scene', slash: true }),
      )
      add('next-scenes', 'shiro', AiMark, () =>
        inline.value?.openBar({ action: 'continue', length: 'scenes', slash: true }),
      )
    }
  }

  // Insert: what goes in the text at the caret, the most used first.
  add(
    'section-break',
    'insert',
    SeparatorHorizontal,
    onEditor((ed) => ed.chain().focus().setHorizontalRule().run()),
    { markdown: '***' },
  )
  add(
    'footnote',
    'insert',
    ListEnd,
    onEditor((ed) => ed.chain().focus().insertFootnote().run()),
    { hint: keys('footnote') },
  )
  if (!props.simple) add('image', 'insert', ImagePlus, () => (inserting.value = true))
  // A moment: a named break inside the scene that only the writer sees (moments.ts).
  if (!props.simple)
    add(
      'moment',
      'insert',
      Bookmark,
      onEditor((ed) => ed.chain().focus().insertMoment().run()),
    )
  if (!inTable)
    add(
      'table',
      'insert',
      Table,
      onEditor((ed) =>
        ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      ),
      { markdown: '|' },
    )
  // Diagrams (option D4 A): a starter to change, or Shiro drawing one from the World.
  const DIAGRAM_ICONS = {
    flowchart: Workflow,
    timeline: CalendarRange,
    family: Network,
    sequence: ArrowRightLeft,
  } as const
  for (const kind of DIAGRAM_STARTERS)
    add(
      `diagram-${kind}`,
      'insert',
      DIAGRAM_ICONS[kind],
      onEditor((ed) =>
        ed
          .chain()
          .focus()
          .insertContent({
            type: 'codeBlock',
            attrs: { language: 'mermaid', fence: '```' },
            content: [{ type: 'text', text: starterCode(kind, props.lang) }],
          })
          .run(),
      ),
      { markdown: '```mermaid', family: 'diagram' },
    )
  add(
    'diagram-ask',
    'shiro',
    AiMark,
    () => {
      ui.shiroOpen = true
      useShiroStore().setPrefill(t('diagrams.askPrompt'))
    },
    { family: 'diagram' },
  )
  // Special blocks: each wraps the paragraph (or the selection), or changes the kind it is in.
  const block = (id: string, icon: SlashCommand['icon'], kind: string) =>
    add(
      id,
      'insert',
      icon,
      onEditor((ed) => ed.chain().focus().setSpecialBlock(kind).run()),
      { markdown: `> [!${kind}]`, family: 'block' },
    )
  block('callout', Info, 'note')
  block('verse', Feather, 'verse')
  block('letter', Mail, 'letter')
  block('texts', MessagesSquare, 'texts')
  block('epigraph', Quote, 'quote')
  block('script', Clapperboard, 'script')
  // Story screens: a post, a dating profile… typed straight into, drawn like the app.
  const SCREEN_ICONS: Record<ScreenKind, SlashCommand['icon']> = {
    post: Camera,
    profile: Heart,
    email: AtSign,
    search: Search,
    news: Newspaper,
    review: Star,
    notifications: BellRing,
    thread: MessageSquareText,
  }
  for (const kind of SCREEN_KINDS)
    add(
      `screen-${kind}`,
      'insert',
      SCREEN_ICONS[kind],
      onEditor((ed) => ed.chain().focus().insertScreen(kind).run()),
      { markdown: `> [!${kind}]`, family: 'screen' },
    )
  // The project's own kinds, as its files name them.
  for (const kind of props.blockKinds ?? [])
    if (!(BLOCK_KINDS as readonly string[]).includes(kind))
      list.push({
        id: `block:${kind}`,
        group: 'insert',
        icon: Info,
        title: kind.charAt(0).toUpperCase() + kind.replace(/-/g, ' ').slice(1),
        description: t('slash.customBlock', { kind }),
        keywords: [kind, 'callout', 'block'],
        markdown: `> [!${kind}]`,
        family: 'block',
        run: onEditor((ed) => ed.chain().focus().setSpecialBlock(kind).run()),
      })
  if (props.research && !props.simple) {
    add('cite', 'insert', BookMarked, command('cite'), { hint: keys('cite') })
    add('index-term', 'insert', BookA, markIndex)
  }

  // Scene and chapter: the shape of the book around the caret.
  if (!props.simple) {
    add('new-scene', 'scene', FilePlus, command('new-scene'), { hint: keys('new-scene') })
    add('split-scene', 'scene', Scissors, () => void split(), { hint: keys('split-here') })
    add('merge-scene', 'scene', Merge, command('merge-scene'))
    add('new-chapter', 'scene', FolderPlus, command('new-chapter'), { hint: keys('new-chapter') })
    if (mayStartChapter.value) add('start-chapter', 'scene', FolderInput, command('start-chapter'))
    add('snapshot', 'scene', History, command('snapshot'), { hint: keys('snapshot') })
  }
  if (continuous)
    add('snapshot-view', 'scene', History, () => emit('command', { name: 'snapshot-view' }))
  // `/template`: a scene template's headings and prompts at the caret (docs/templates), in the
  // two groups of every template menu (docs/templates/README.md, “Template menus”): This book, then
  // More templates folded into a row of its own unless This book is empty; those for other genres
  // only found by typing.
  for (const p of templatePlaces(sceneTemplates.value))
    list.push({
      id: `template:${p.template.id}`,
      group: 'scene',
      icon: FileText,
      title: t('templates.slash', { name: p.template.name }),
      description: p.template.description || t('templates.slashHint'),
      keywords: ['template', 'modele', 'modèle', p.template.id],
      ...(p.isDefault ? { hint: t('templates.menu.default') } : {}),
      family: p.family,
      ...(p.group === 'elsewhere' ? { searchOnly: true } : {}),
      run: onEditor((ed) => void insertTemplate(ed, p.template)),
    })

  // Turn into: what this paragraph is. On an empty line the bar offers the first eight.
  add(
    'text',
    'turn',
    Pilcrow,
    onEditor((ed) => ed.chain().focus().setParagraph().run()),
    { bar: true },
  )
  for (const [id, icon, level] of [
    ['h1', Heading1, 1],
    ['h2', Heading2, 2],
    ['h3', Heading3, 3],
    ['h4', Heading4, 4],
    ['h5', Heading5, 5],
    ['h6', Heading6, 6],
  ] as const)
    add(
      id,
      'turn',
      icon,
      onEditor((ed) => ed.chain().focus().setHeading({ level }).run()),
      { markdown: '#'.repeat(level), family: 'heading', bar: level <= 3 },
    )
  add(
    'quote',
    'turn',
    TextQuote,
    onEditor((ed) => ed.chain().focus().setBlockquote().run()),
    { markdown: '>', bar: true },
  )
  add(
    'bullets',
    'turn',
    List,
    onEditor((ed) => ed.chain().focus().toggleBulletList().run()),
    { markdown: '-', bar: true },
  )
  add(
    'numbers',
    'turn',
    ListOrdered,
    onEditor((ed) => ed.chain().focus().toggleOrderedList().run()),
    { markdown: '1.', bar: true },
  )
  add(
    'tasks',
    'turn',
    ListTodo,
    onEditor((ed) => {
      ed.chain().focus().toggleBulletList().run()
      const { $from } = ed.state.selection
      for (let d = $from.depth; d > 0; d--)
        if ($from.node(d).type.name === 'listItem') {
          ed.view.dispatch(
            ed.state.tr.setNodeMarkup($from.before(d), undefined, {
              ...$from.node(d).attrs,
              checked: false,
            }),
          )
          break
        }
    }),
    { markdown: '- [ ]', bar: true },
  )
  if (inBlock)
    add(
      'plain-text',
      'turn',
      Ungroup,
      onEditor((ed) => ed.chain().focus().unsetSpecialBlock().run()),
    )

  // Format: inline marks. On a phone without a keyboard, the only way to them.
  {
    const mark = (id: string, icon: SlashCommand['icon'], name: string, extra: Extra) =>
      add(
        id,
        'format',
        icon,
        onEditor((ed) => ed.chain().focus().toggleMark(name).run()),
        extra,
      )
    mark('bold', Bold, 'bold', { hint: keys('bold') })
    mark('italic', Italic, 'italic', { hint: keys('italic') })
    mark('underline', Underline, 'underline', { hint: keys('underline') })
    mark('strike', Strikethrough, 'strike', { markdown: '~~' })
    mark('highlight', Highlighter, 'highlight', { markdown: '==', family: 'highlight' })
    // The other colours: on a phone, the only way to them.
    for (const c of HIGHLIGHT_COLORS.filter((x) => x !== 'yellow'))
      list.push({
        id: `highlight-${c}`,
        group: 'format',
        icon: Highlighter,
        title: t('slash.highlightIn', { color: t(`markers.colors.${c}`) }),
        description: props.highlightKey?.[c] ?? t('slash.commands.highlight.description'),
        keywords: [...(ALIASES.highlight ?? []), c, t(`markers.colors.${c}`).toLowerCase()],
        family: 'highlight',
        run: onEditor((ed) => {
          const { from, to } = ed.state.selection
          if (from === to) ed.chain().focus().setMark('highlight', { color: c }).run()
          else ed.chain().focus().setHighlightColor(c).run()
        }),
      })
    mark('code', Code, 'code', { markdown: '`' })
    if (props.lang === 'ja') {
      const ja = (
        id: 'ruby' | 'dots',
        icon: SlashCommand['icon'],
        run: () => void,
        extra: Partial<SlashCommand>,
      ) =>
        list.push({
          id,
          group: 'format',
          icon,
          title: t(`japanese.${id}`),
          description: t(`japanese.${id}Hint`),
          run,
          ...extra,
        })
      ja('ruby', CaseUpper, () => void openRuby(), {
        hint: keys('ruby'),
        markdown: '｜《》',
        keywords: ['ruby', 'furigana', 'reading', 'ルビ', 'ふりがな', 'るび'],
      })
      ja('dots', Ellipsis, toggleDots, {
        markdown: '《《》》',
        keywords: ['dots', 'emphasis', 'bouten', '傍点', '圏点', 'ぼうてん'],
      })
    }
    if (props.lang === 'hi') {
      const hi = (id: string, icon: SlashCommand['icon'], words: string[], run: () => void) =>
        list.push({
          id,
          group: 'format',
          icon,
          title: t(id === 'hindi-keys' ? 'hindi.typing' : 'hindi.verse.title'),
          description: t(id === 'hindi-keys' ? 'hindi.typingHint' : 'hindi.verse.hint'),
          keywords: words,
          run,
          ...(id === 'hindi-keys' ? { hint: keys('hindi-keys') } : {}),
        })
      hi(
        'hindi-keys',
        Keyboard,
        ['hindi', 'phonetic', 'inscript', 'remington', 'kruti', 'टाइपिंग', 'कीबोर्ड', 'लिप्यंतरण'],
        () => (hindiKeysOpen.value = true),
      )
      hi(
        'hindi-verse',
        Music2,
        ['matra', 'chhand', 'doha', 'chaupai', 'verse', 'मात्रा', 'छंद', 'दोहा', 'चौपाई', 'कविता'],
        countMatras,
      )
    }
    add('link', 'format', LinkIcon, () => void openLink(), { hint: keys('link') })
    add(
      'clear-format',
      'format',
      RemoveFormatting,
      onEditor((ed) => ed.chain().focus().unsetAllMarks().run()),
    )
    add('fix-typography', 'format', Wand2, () => void fixTypography())
    // A passage in the book's other language: checked, typed and read as that language.
    const other = props.lang === 'en' ? 'fr' : 'en'
    if (ed?.isActive('lang'))
      add(
        'lang-clear',
        'format',
        Languages,
        onEditor((e) => e.chain().focus().extendMarkRange('lang').unsetMark('lang').run()),
        { family: 'language' },
      )
    else
      add(
        `lang-${other}`,
        'format',
        Languages,
        onEditor((e) => e.chain().focus().setMark('lang', { lang: other }).run()),
        { family: 'language' },
      )
    // A passage in one of the World's invented languages: checked against its lexicon.
    if (!ed?.isActive('lang'))
      for (const l of workspace.languages.values())
        list.push({
          id: `lang-${l.code}`,
          group: 'format',
          icon: Languages,
          title: t('slash.markAsLanguage', { name: l.name }),
          description: t('slash.markAsLanguageHint', { name: l.name }),
          keywords: [...(ALIASES['lang-clear'] ?? []), l.name.toLowerCase(), 'conlang'],
          family: 'language',
          run: onEditor((e) => e.chain().focus().setMark('lang', { lang: l.code }).run()),
        })
    add('copy-markdown', 'format', Copy, () => void copyMarkdown())
    if (props.lang === 'ja' && !props.simple)
      list.push({
        id: 'site-copy',
        group: 'format',
        icon: Copy,
        title: t('japanese.site.title'),
        description: t('japanese.site.about'),
        keywords: ['copy', 'narou', 'kakuyomu', 'pixiv', 'なろう', 'カクヨム', 'コピー'],
        run: () => ui.run('site-copy'),
      })
    if (props.lang === 'hi' && !props.simple)
      list.push({
        id: 'site-copy',
        group: 'format',
        icon: Copy,
        title: t('hindi.copy.title'),
        description: t('hindi.copy.about'),
        keywords: ['copy', 'pratilipi', 'kruti dev', 'कॉपी', 'प्रतिलिपि', 'कृति देव'],
        run: () => ui.run('site-copy'),
      })
    // A keystroke away: found by typing, not listed.
    add(
      'undo',
      'format',
      Undo2,
      onEditor((ed) => ed.chain().focus().undo().run()),
      { hint: keys('undo'), searchOnly: true },
    )
    add(
      'redo',
      'format',
      Redo2,
      onEditor((ed) => ed.chain().focus().redo().run()),
      { hint: keys('redo'), searchOnly: true },
    )
  }

  // Go to: panels that open beside the text, without changing it.
  add('scene-index', 'goto', ListTree, () => (indexing.value = true))
  if (!props.simple) {
    add('markers', 'goto', Highlighter, () => emit('command', { name: 'markers' }))
    add('stash', 'goto', Archive, () => emit('command', { name: 'stash' }), { hint: keys('stash') })
  }

  if (inTable) {
    const cell = (id: string, icon: SlashCommand['icon'], run: Parameters<typeof onEditor>[0]) =>
      add(id, 'table', icon, onEditor(run))
    cell('row-after', BetweenHorizontalEnd, (ed) => ed.chain().focus().addRowAfter().run())
    cell('column-after', BetweenVerticalEnd, (ed) => ed.chain().focus().addColumnAfter().run())
    cell('row-before', BetweenHorizontalStart, (ed) => ed.chain().focus().addRowBefore().run())
    cell('column-before', BetweenVerticalStart, (ed) => ed.chain().focus().addColumnBefore().run())
    cell('header-row', PanelTop, (ed) => ed.chain().focus().toggleHeaderRow().run())
    cell('align-left', AlignLeft, (ed) => ed.chain().focus().setColumnAlign('left').run())
    cell('align-center', AlignCenter, (ed) => ed.chain().focus().setColumnAlign('center').run())
    cell('align-right', AlignRight, (ed) => ed.chain().focus().setColumnAlign('right').run())
    cell('delete-row', Rows3, (ed) => ed.chain().focus().deleteRow().run())
    cell('delete-column', Columns3, (ed) => ed.chain().focus().deleteColumn().run())
    cell('delete-table', Trash2, (ed) => ed.chain().focus().deleteTable().run())
  }

  // A family answers to its own name too: `/diagram` lists every diagram, `/heading` every size.
  for (const c of list)
    if (c.family && slashFamilies.value[c.family])
      c.keywords = [...(c.keywords ?? []), slashFamilies.value[c.family]!.title]
  return list
})

// ---------------------------------------------------------------- the [[ link menu

const wikiLinking = ref<{ query: string; at: { x: number; top: number; bottom: number } } | null>(
  null,
)
const linkMenu = ref<InstanceType<typeof WikiLinkMenu>>()
const links = useLinks()
function onLinkQuery(q: LinkQuery | null) {
  const ed = editor.value
  if (!q || !ed) {
    wikiLinking.value = null
    return
  }
  const c = pageRect(ed.view.coordsAtPos(q.from))
  wikiLinking.value = { query: q.query, at: menuPlace(ed.view, c, 320) }
}
function closeLinking() {
  if (editor.value) closeLinkMenu(editor.value.view)
}
function pickLink(o: LinkOption) {
  const ed = editor.value
  if (!ed) return
  insertLink(ed.view, wikilinkFor(o.target, links.index.value))
  wikiLinking.value = null
}
watch(
  () => [wikiLinking.value, linkMenu.value?.activeId] as const,
  ([open, id]) => {
    const dom = editor.value?.view.dom
    if (!dom || slash.value) return
    dom.setAttribute('aria-expanded', String(!!open))
    if (open) dom.setAttribute('aria-controls', 'link-menu')
    else dom.removeAttribute('aria-controls')
    if (open && id) dom.setAttribute('aria-activedescendant', id)
    else dom.removeAttribute('aria-activedescendant')
  },
)

function pickSlash(c: SlashCommand) {
  const ed = editor.value
  if (!ed) return
  clearSlashQuery(ed.view)
  slash.value = null
  c.run()
}

// ---------------------------------------------------------------- find in the text

const finding = ref<{ replacing: boolean; initial: string } | null>(null)
/** The "In this scene" panel: headings, notes, markers, suggestions and issues. */
const indexing = ref(false)
const findBar = ref<InstanceType<typeof FindBar>>()
/** Opens the find bar (with the replace row), the selection as the words to look for. */
function find(replacing = false) {
  const ed = editor.value
  if (!ed) return
  const sel = selectedText(ed.state)
  const initial = sel && !sel.includes('\n') ? sel : ''
  if (finding.value) {
    if (initial) findBar.value?.setQuery(initial)
    void findBar.value?.focus(replacing)
    return
  }
  finding.value = { replacing, initial }
}
function findStep(dir: 1 | -1) {
  if (!finding.value) return find()
  findBar.value?.step(dir)
}
/** The same words and options, in the project's find and replace. */
function findInProject(start: ReplaceStart) {
  finding.value = null
  ui.openReplace(start)
}

defineExpose({
  /** The whole book: each scene's part and chapter headings as they are now. */
  setBreaks: (breaksOf: (id: string) => SectionBreak[]) => {
    if (editor.value) setSectionBreaks(editor.value.view, breaksOf)
  },
  /** A scene's moments and headings (section: the continuous view's scene; null: the one scene). */
  sceneMarks: (section: string | null = null): SceneMark[] =>
    editor.value ? sceneMarks(editor.value.state, section) : [],
  showMark: (section: string | null, index: number) =>
    !!editor.value && showMark(editor.value.view, section, index),
  markOn,
  /** Moves a moment with its text, among the scene's moments only (moments.ts). */
  moveMoment: (section: string | null, from: number, to: number) =>
    !!editor.value && typable.value && moveMoment(editor.value.view, section, from, to),
  focus: (pos: 'start' | 'end' = 'end') => editor.value?.commands.focus(pos),
  /** The caret at the end of a paragraph, counted from 0; of the text for -1. */
  focusBlock(block: number) {
    const ed = editor.value
    if (!ed) return
    const { doc } = ed.state
    if (block < 0 || block >= doc.childCount) return void ed.commands.focus('end')
    let end = 0
    for (let i = 0; i <= block; i++) end += doc.child(i).nodeSize
    ed.commands.focus(Math.max(1, end - 1))
  },
  find,
  findStep,
  toggleIndex: () => (indexing.value = !indexing.value),
  cutToStash,
  insertAtCaret,
  selectMarker,
  spotText,
  fixTypography,
  resolveEvery,
  openLink,
  openRuby,
  /** Names and words changed in World or the dictionary: mentions and spelling see them now. */
  refresh: () => {
    if (!editor.value) return
    refreshReferences(editor.value.view)
    if (props.spell) recheckSpelling(editor.value.view)
  },
  marks: (texts: string[]) => editor.value && setAiMarks(editor.value.view, texts),
  proposals: (list: AiProposal[]) => inline.value?.setExternal(list),
  write: (opts?: { action?: string; guide?: string }) => inline.value?.openBar(opts),
  /** Runs a Rewrite action on the selection, its result a tracked change. */
  rewrite: (key: string) => inline.value?.rewrite(key),
  comments: (list: CommentAnchor[], active: string | null) =>
    editor.value && setComments(editor.value.view, list, active),
  /** Marks on passages (docs/analysis 14.1), underlined in their kind's colour and line. */
  storyMarks: (list: StoryMarkAnchor[]) => editor.value && setStoryMarks(editor.value.view, list),
  revealComment: (quote: string, id?: string) =>
    editor.value && revealComment(editor.value.view, quote, id, { smooth: !stillMotion() }),
  /**
   * Continuous view: puts the caret in a scene, at its start, its end or `at` characters in, and
   * scrolls to it. `scroll: false` leaves the scroll as it is (the title page stays in view).
   * `focus: false` leaves the keys where they are.
   */
  showScene: (id: string, at: 'start' | 'end' | number = 'start', scroll = true, focus = true) => {
    const ed = editor.value
    const r = ed && sceneRange(ed.state, id)
    if (!ed || !r) return
    const pos =
      at === 'start'
        ? r.from + 1
        : at === 'end'
          ? r.to - 1
          : Math.min(Math.max(r.from + 1, r.from + 1 + at), r.to - 1)
    // `focus: false`: the caret is put there without taking the keys from where they are.
    const chain = (
      focus ? ed.chain().focus(undefined, { scrollIntoView: scroll }) : ed.chain()
    ).setTextSelection(pos)
    if (scroll) chain.scrollIntoView()
    chain.run()
    if (!scroll) return
    if (typeof at === 'number') {
      // The line the caret is on, in the middle of the sheet.
      const dom = ed.view.domAtPos(pos).node
      const el = dom instanceof Element ? dom : dom.parentElement
      el?.scrollIntoView({ block: 'center' })
      return
    }
    ed.view.dom
      .querySelector(`[data-scene="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: 'start' })
  },
  /** Continuous view: the scene the caret is in and how far into it, for Write to come back to. */
  caret: (): { scene: string; offset: number } | null => {
    const ed = editor.value
    if (!continuous || !ed || ed.isDestroyed) return null
    const id = sceneAt(ed.state)
    const r = id ? sceneRange(ed.state, id) : null
    return id && r ? { scene: id, offset: ed.state.selection.from - (r.from + 1) } : null
  },
  /** Splits the scene at the caret, as the slash menu's command does. */
  split,
  /**
   * Puts the file's text in place of what the editor holds, changing only what differs: caret,
   * scroll and undo stay. `history`: Mod-Z can take it back (a restore). False if nothing changed.
   */
  /**
   * Live editing: who wrote each stretch of a bound scene, every member and every day, as editor
   * positions (for the authorship record). Null when the scene is not bound.
   */
  people: (scene: string | null = null) =>
    bindings
      .get(scene)
      ?.memberRanges()
      .map((r) => ({ from: r.from, to: r.to, by: r.by })) ?? null,
  /** Live editing: a bound scene's text as it is in the shared document, or null. */
  liveBody: (scene: string | null = null) => bindings.get(scene)?.body() ?? null,
  /** Live editing: the shared text a scene's editor is bound to, or null. */
  liveText: (scene: string | null = null) => bindings.get(scene)?.live.text ?? null,
  /**
   * Continuous view: puts a scene's file text in its section, changing only what differs, so the
   * scroll and the other scenes stay. False if the section is not here or nothing changed.
   */
  setSceneText: (section: string, markdown: string, opts: { history?: boolean } = {}) => {
    const ed = editor.value
    if (!ed || ed.isDestroyed || !continuous) return false
    return replaceSectionMarkdown(ed, section, markdown, opts)
  },
  setText: (markdown: string, opts: { history?: boolean } = {}) => {
    const ed = editor.value
    if (!ed || ed.isDestroyed || continuous) return false
    return replaceMarkdown(ed, markdown, opts)
  },
  editor,
})
</script>

<template>
  <div
    ref="el"
    class="scene-editor"
    :class="[
      {
        indented,
        dim,
        continuous: !!scenes,
        simple,
        provenance,
        theatre,
        japanese: lang === 'ja',
        hindi: lang === 'hi',
        vertical,
      },
      breakDrawing.class,
    ]"
    :style="breakDrawing.style"
    :data-au-focus="provenance && provenanceFocus ? provenanceFocus : undefined"
    @contextmenu="onContextMenu"
    @click="onTap"
    @dragstart="onPassageDrag"
    @mouseover="onHover"
    @mouseleave="onLeave"
  >
    <div
      v-show="ruled"
      class="ruler"
      data-testid="line-ruler"
      aria-hidden="true"
      :style="
        ruled
          ? {
              top: `${ruled.top}px`,
              height: `${ruled.height}px`,
              ...(ruled.width !== undefined
                ? { left: `${ruled.left}px`, width: `${ruled.width}px`, right: 'auto' }
                : {}),
            }
          : undefined
      "
    />
    <CommentMargin
      v-if="editor && commentDocs?.length && !vertical"
      :editor="editor"
      :docs="commentDocs"
      :tick="commentTick"
      @back="editor?.commands.focus()"
    />
    <template v-if="clash">
      <div
        class="clash-bar"
        aria-hidden="true"
        :style="{
          '--peer': clash.colour,
          top: `${clash.top}px`,
          height: `${clash.bottom - clash.top}px`,
        }"
      />
      <p
        class="clash-note"
        role="status"
        data-testid="paragraph-clash"
        :style="{ '--peer': clash.colour, top: `${clash.bottom + 4}px` }"
      >
        {{ t('presence.clash', { name: clash.name }) }}
      </p>
    </template>
  </div>
  <ShiroInline
    v-if="editor"
    ref="inline"
    :editor="editor"
    :scene="sceneHere"
    :locked="locked || (!!sceneHere && !!readOnlyScene?.(sceneHere))"
    :off="noTools || simple"
    @proposal="(id) => emit('proposal', id)"
    @say="(x: string) => emit('say', x)"
  />
  <ShiroWrites
    v-if="editor"
    :editor="editor"
    :scene="continuous ? null : (scene ?? null)"
    :continuous="continuous"
    :off="noShiro || simple"
    @say="(x: string) => emit('say', x)"
  />
  <FootnotePopover
    v-if="editor && noteAt !== null"
    :key="noteOpening"
    :editor="editor"
    :pos="noteAt"
    :lang="lang"
    :spelling="spelling"
    :typography="typography"
    :dashes="dashes"
    :locked="locked"
    @close="noteAt = null"
  />
  <ImagePopover
    v-if="editor && imageAt !== null"
    :key="imageOpening"
    :editor="editor"
    :pos="imageAt"
    :locked="locked"
    :upload="images.upload"
    :download="images.download"
    :size="images.size"
    @close="imageAt = null"
  />
  <ImageCreate
    v-if="!simple && storyPhoto"
    v-model:open="storyPhotoOpen"
    :story="storyPhoto"
    @made="storyPhotoMade"
  />
  <template v-if="lang === 'hi'">
    <HindiKeysDialog
      v-model:open="hindiKeysOpen"
      :keys="keys('hindi-keys')"
      @back="editor?.commands.focus()"
    />
    <HindiVerseDialog
      v-model:open="verseOpen"
      :lines="verseLines"
      @back="editor?.commands.focus()"
    />
  </template>
  <ImageInsertDialog
    v-if="!simple"
    v-model:open="inserting"
    :upload="images.upload"
    @insert="insertImages"
  />
  <Teleport v-if="imageError" to="body">
    <p class="image-error" role="alert">{{ imageError }}</p>
  </Teleport>
  <Teleport
    v-if="editor && keyboard && focused && writable && !simple && !slash && !inline?.docked && !bar"
    to="body"
  >
    <KeyboardBar
      :editor="editor"
      :lang="lang"
      :inset="keyboard"
      :no-shiro="noTools || locked"
      :can-comment="canComment && !editor.state.selection.empty"
      @write="inline?.openBar()"
      @comment="comment()"
      @slash="openSlashMenu(editor.view)"
    />
  </Teleport>
  <Teleport v-if="editor && indexing" to="body">
    <SceneIndex :editor="editor" @close="indexing = false" @note="openNote" />
  </Teleport>
  <Teleport v-if="suggestion" to="body">
    <div v-if="!suggestion.hover" class="spell-backdrop" @mousedown="suggestion = null" />
    <div
      ref="suggestionEl"
      class="shiro-menu link-pop"
      :class="{ 'suggestion-sheet': touch, 'suggestion-pop': !touch }"
      role="dialog"
      :aria-label="t(`suggestions.kind.${suggestion.s.kind}`)"
      data-testid="suggestion-popover"
      :style="touch ? undefined : { left: `${suggestion.x}px`, top: `${suggestion.y}px` }"
      @keydown="suggestionKey"
      @mouseenter="suggestionStay"
      @mouseleave="suggestion.hover && suggestionLeaveSoon()"
    >
      <span class="link-href suggestion-what"
        >{{ t(`suggestions.kind.${suggestion.s.kind}`) }}: {{ suggestion.s.text }}</span
      >
      <template v-if="writable">
        <button
          v-if="suggestion.s.kind === 'comment' || suggestion.s.kind === 'highlight'"
          type="button"
          class="shiro-button primary"
          @click="resolveOne(true)"
        >
          {{ t('suggestions.done') }}
        </button>
        <div v-else-if="touch" class="suggestion-actions">
          <button type="button" class="shiro-button primary" @click="resolveOne(true)">
            {{ t('inline.accept') }}
          </button>
          <button type="button" class="shiro-button" @click="resolveOne(false)">
            {{ t('inline.reject') }}
          </button>
        </div>
        <KeepMarks v-else @keep="resolveOne(true)" @discard="resolveOne(false)" />
      </template>
    </div>
  </Teleport>
  <Teleport v-if="linking" to="body">
    <div class="spell-backdrop" @mousedown="closeLink" />
    <div
      class="shiro-menu link-pop"
      role="dialog"
      :aria-label="t('format.linkDialog')"
      data-testid="link-popover"
      :style="{ left: `${linking.x}px`, top: `${linking.y}px` }"
      @keydown="linkKey"
    >
      <input
        ref="linkField"
        v-model="linking.href"
        class="link-field"
        type="url"
        inputmode="url"
        :aria-label="t('format.linkAddress')"
        :placeholder="t('format.linkPlaceholder')"
        spellcheck="false"
        autocomplete="off"
      />
      <button type="button" class="shiro-button primary" @click="applyLink">
        {{ t('format.linkApply') }}
      </button>
      <button v-if="active.link" type="button" class="shiro-button" @click="removeLink">
        {{ t('format.linkRemove') }}
      </button>
    </div>
  </Teleport>
  <Teleport v-if="rubying" to="body">
    <div class="spell-backdrop" @mousedown="closeRuby" />
    <div
      class="shiro-menu link-pop ruby-pop"
      role="dialog"
      :aria-label="t('japanese.rubyOf', { words: rubying.words })"
      data-testid="ruby-popover"
      :style="{ left: `${rubying.x}px`, top: `${rubying.y}px` }"
      @keydown="rubyKey"
    >
      <input
        ref="rubyField"
        v-model="rubying.reading"
        class="link-field ruby-field"
        type="text"
        lang="ja"
        maxlength="60"
        :aria-label="t('japanese.rubyOf', { words: rubying.words })"
        :placeholder="t('japanese.rubyPlaceholder')"
        spellcheck="false"
        autocomplete="off"
      />
      <button type="button" class="shiro-button primary" @click="saveRuby()">
        {{ t('format.linkApply') }}
      </button>
      <button v-if="rubying.had" type="button" class="shiro-button" @click="saveRuby('')">
        {{ t('japanese.rubyRemove') }}
      </button>
      <div
        v-if="rubyOffers.length"
        class="ruby-offers"
        role="group"
        :aria-label="t('japanese.rubyUsed')"
      >
        <button
          v-for="r in rubyOffers.slice(0, 4)"
          :key="r"
          type="button"
          class="shiro-button"
          lang="ja"
          @click="saveRuby(r)"
        >
          {{ r }}
        </button>
      </div>
    </div>
  </Teleport>
  <Teleport v-if="linkCard && !linking" to="body">
    <div
      class="shiro-menu link-card"
      role="group"
      :aria-label="t('format.linkCard', { href: linkCard.href })"
      :style="{ left: `${linkCard.x}px`, top: `${linkCard.y}px` }"
      @mousedown.prevent
    >
      <span class="link-href">{{ linkCard.href }}</span>
      <button type="button" class="shiro-button" @click="openHref(linkCard.href)">
        {{ t('format.linkOpen') }}
      </button>
      <button v-if="writable" type="button" class="shiro-button" @click="openLink()">
        {{ t('format.linkEdit') }}
      </button>
      <button v-if="writable" type="button" class="shiro-button" @click="removeLink">
        {{ t('format.linkRemove') }}
      </button>
    </div>
  </Teleport>
  <Teleport v-if="editor && finding" to="body">
    <FindBar
      ref="findBar"
      :editor="editor"
      :replacing="finding.replacing"
      :initial="finding.initial"
      :editable="writable"
      @close="finding = null"
      @project="findInProject"
    />
  </Teleport>
  <WikiLinkMenu
    v-if="wikiLinking"
    ref="linkMenu"
    :query="wikiLinking.query"
    :self="scene ?? null"
    :at="wikiLinking.at"
    @pick="pickLink"
    @close="closeLinking"
  />
  <SlashMenu
    v-if="slash"
    ref="slashMenu"
    :commands="slashCommands"
    :families="slashFamilies"
    :query="slash.query"
    :at="slash.at"
    :empty-line="slash.emptyLine"
    :dock="slashDock"
    @pick="pickSlash"
    @close="closeSlash"
  />
  <Teleport v-if="bar && !(touch && inline?.docked)" to="body">
    <div
      ref="barEl"
      class="shiro-bar"
      :class="{ docked: touch }"
      role="toolbar"
      :aria-label="t('shiro.selection.label')"
      :style="
        touch
          ? { bottom: `${keyboard}px` }
          : barAt
            ? {
                left: `${barAt.left}px`,
                top: `${barAt.top}px`,
                ...(barAt.hidden ? { visibility: 'hidden' } : {}),
              }
            : { left: `${bar.x}px`, top: `${bar.top}px`, visibility: 'hidden' }
      "
      @mousedown.prevent
      @keydown.esc="barMore ? (barMore = false) : turning ? (turning = false) : (colouring = false)"
      @focusout="onBarFocusOut"
    >
      <template v-if="writable && onBreak">
        <button
          type="button"
          class="break-style"
          aria-haspopup="dialog"
          :aria-expanded="barMore"
          :aria-label="t('write.sceneBreak.styleOf', { style: breakName(breakSaved) })"
          :title="t('write.sceneBreak.styleHint')"
          data-testid="break-style"
          @click="barMore ? closeBreakStyles() : openBreakStyles(false)"
        >
          <BreakMark class="break-swatch" :look="breakSaved" /><span
            v-if="breakSaved.kind !== 'text' || !breakSaved.text.trim()"
            class="bar-label"
            >{{ breakName(breakSaved) }}</span
          ><ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <span class="bar-sep" aria-hidden="true" />
        <button
          type="button"
          class="fmt"
          :aria-label="t('write.sceneBreak.remove')"
          :title="t('write.sceneBreak.remove')"
          data-testid="break-remove"
          @click="removeBreak"
        >
          <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <div
          v-if="barMore"
          ref="barMenuEl"
          class="shiro-menu bar-menu break-menu"
          :class="{ up: barAt?.menuUp }"
          role="dialog"
          :aria-label="t('write.sceneBreak.style')"
        >
          <BreakStyleGrid
            :look="breakSaved"
            :name-of="breakName"
            :autofocus="breakKeys"
            @preview="previewBreak"
            @pick="pickBreak"
            @close="closeBreakStyles"
          />
        </div>
      </template>
      <template v-else-if="writable && colouring">
        <button
          type="button"
          class="fmt"
          :aria-label="t('markers.highlightBack')"
          :title="t('markers.highlightBack')"
          @click="colouring = false"
        >
          <ChevronLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <span class="bar-sep" aria-hidden="true" />
        <button
          v-for="c in HIGHLIGHT_COLORS"
          :key="c"
          type="button"
          class="swatch"
          :data-color="c"
          :aria-label="colourName(c)"
          :title="colourName(c)"
          @click="highlight(c)"
        />
        <button
          type="button"
          class="fmt"
          :aria-label="t('markers.noHighlight')"
          :title="t('markers.noHighlight')"
          @click="unhighlight"
        >
          <Ban :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </template>
      <template v-else-if="writable">
        <!-- The paragraph's style, named, first: it opens its menu under the bar. -->
        <template v-if="canTurn">
          <button
            type="button"
            class="style-trigger"
            :aria-expanded="turning"
            aria-haspopup="menu"
            :aria-label="t('format.styleIs', { style: blockName })"
            :title="t('format.style')"
            data-testid="block-styles"
            @click="turning = !turning"
          >
            <span class="style-name">{{ blockName }}</span
            ><ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <span class="bar-sep" aria-hidden="true" />
          <div
            v-if="turning"
            ref="styleMenuEl"
            class="shiro-menu bar-menu style-menu"
            :class="{ up: barAt?.menuUp }"
            role="menu"
            :aria-label="t('format.style')"
          >
            <template v-for="s in BLOCK_STYLES" :key="s.id">
              <div v-if="s.id === 'bullets'" class="shiro-menu-sep" role="separator" />
              <button
                type="button"
                role="menuitemradio"
                class="shiro-menu-item with-icon"
                :aria-checked="blockStyle === s.id"
                :data-testid="`block-style-${s.id}`"
                @click="pickStyle(s.id)"
              >
                <component :is="s.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="shiro-menu-text">{{ t(`slash.commands.${s.id}.title`) }}</span>
                <span v-if="s.hint" class="shiro-menu-hint" aria-hidden="true">{{ s.hint }}</span>
                <span class="style-check" aria-hidden="true"
                  ><Check v-if="blockStyle === s.id" :size="16" :stroke-width="1.8"
                /></span>
              </button>
            </template>
          </div>
        </template>
        <button
          type="button"
          class="fmt"
          :aria-pressed="active.bold"
          :aria-label="t('format.bold')"
          :title="`${t('format.bold')} (${keys('bold')})`"
          @click="toggle('bold')"
        >
          <Bold :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="fmt"
          :aria-pressed="active.italic"
          :aria-label="t('format.italic')"
          :title="`${t('format.italic')} (${keys('italic')})`"
          @click="toggle('italic')"
        >
          <Italic :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <template v-if="lang === 'hi'">
          <button
            type="button"
            class="fmt"
            :aria-pressed="ui.editor.hindiKeys !== 'off'"
            :aria-label="t('hindi.typing')"
            :title="`${t('hindi.typing')} (${keys('hindi-keys')})`"
            aria-haspopup="dialog"
            data-testid="format-hindi-keys"
            @click="hindiKeysOpen = true"
          >
            <span class="ja-sign" lang="hi" aria-hidden="true">अ</span>
          </button>
          <button
            type="button"
            class="fmt"
            :aria-label="t('hindi.verse.title')"
            :title="t('hindi.verse.title')"
            aria-haspopup="dialog"
            data-testid="format-hindi-verse"
            @click="countMatras"
          >
            <Music2 :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </template>
        <template v-if="lang === 'ja'">
          <button
            type="button"
            class="fmt"
            :aria-label="t('japanese.ruby')"
            :title="`${t('japanese.ruby')} (${keys('ruby')})`"
            aria-haspopup="dialog"
            data-testid="format-ruby"
            @click="openRuby()"
          >
            <span class="ja-sign" lang="ja" aria-hidden="true">ルビ</span>
          </button>
          <button
            type="button"
            class="fmt"
            :aria-pressed="editor?.isActive('dots')"
            :aria-label="t('japanese.dots')"
            :title="t('japanese.dots')"
            data-testid="format-dots"
            @click="toggleDots"
          >
            <span class="ja-sign dotted" lang="ja" aria-hidden="true">点</span>
          </button>
        </template>
        <button
          type="button"
          class="fmt"
          :aria-pressed="active.link"
          :aria-label="t('format.link')"
          :title="`${t('format.link')} (${keys('link')})`"
          aria-haspopup="dialog"
          @click="openLink()"
        >
          <LinkIcon :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="fmt"
          :aria-expanded="colouring"
          :aria-label="t('markers.highlight')"
          :title="t('markers.highlight')"
          data-testid="highlight-colours"
          @click="colouring = true"
        >
          <Highlighter :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <span class="bar-sep" aria-hidden="true" />
        <button
          type="button"
          class="fmt"
          :aria-label="t('format.clear')"
          :title="t('format.clear')"
          @click="clearFormatting"
        >
          <RemoveFormatting :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <!-- In focus the bar keeps to formatting: no Shiro, comments or More. -->
        <template v-if="!ui.focus">
          <span class="bar-sep" aria-hidden="true" />
          <button
            v-if="!noShiro"
            type="button"
            class="ask"
            :aria-label="t('shiro.selection.ask')"
            @click="ask"
          >
            <AiMark :size="16" :stroke-width="1.8" aria-hidden="true" /><span class="bar-label">{{
              t('shiro.selection.ask')
            }}</span>
          </button>
          <!-- Rewrite, beside Ask: the box it opens takes the writer's words first. -->
          <button
            v-if="!noTools && writable && !simple"
            type="button"
            class="ask first"
            :aria-label="t('shiro.selection.rewriteButton')"
            :title="`${t('shiro.selection.rewriteButton')} (${keys('write-bar')})`"
            aria-haspopup="dialog"
            data-testid="selection-rewrite"
            @click="rewrite"
          >
            <PenLine :size="16" :stroke-width="1.8" aria-hidden="true" /><span class="bar-label">{{
              t('shiro.selection.rewriteButton')
            }}</span>
          </button>
          <button
            v-if="canComment"
            type="button"
            class="first"
            :aria-label="t('comments.comment')"
            @click="comment()"
          >
            <MessageSquare :size="16" :stroke-width="1.8" aria-hidden="true" /><span
              class="bar-label"
              >{{ t('comments.comment') }}</span
            >
          </button>
          <span class="bar-sep" aria-hidden="true" />
          <button
            type="button"
            class="fmt"
            :aria-pressed="barMore"
            :aria-expanded="barMore"
            aria-haspopup="menu"
            :aria-label="t('shiro.selection.more')"
            :title="t('shiro.selection.more')"
            data-testid="selection-more"
            @click="barMore = !barMore"
          >
            <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <div
            v-if="barMore"
            ref="barMenuEl"
            class="shiro-menu bar-menu"
            :class="{ up: barAt?.menuUp }"
            role="menu"
            :aria-label="t('shiro.selection.more')"
          >
            <button
              type="button"
              role="menuitem"
              class="shiro-menu-item with-icon"
              :aria-label="t('read.listenLabel')"
              @click="fromMore(listen)"
            >
              <Volume2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('read.listen') }}
            </button>
            <button
              type="button"
              role="menuitem"
              class="shiro-menu-item with-icon"
              :title="`${t('stash.cut')} (${keys('stash')})`"
              data-testid="cut-to-stash"
              @click="fromMore(cutToStash)"
            >
              <Archive :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('stash.cutShort') }}
            </button>
            <button
              v-if="writable && workspace.world"
              type="button"
              role="menuitem"
              class="shiro-menu-item with-icon"
              data-testid="passage-to-notebook"
              @click="fromMore(passageToNotebook)"
            >
              <BookMarked :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                t('drag.menu.move', { notebook: notebookName })
              }}
            </button>
            <button
              v-if="!ai.toolsOff"
              type="button"
              role="menuitem"
              class="shiro-menu-item with-icon"
              aria-haspopup="dialog"
              data-testid="selection-make-skill"
              @click="fromMore(skillFromPassage)"
            >
              <AiMark :size="16" />{{ t('makeSkill.menu') }}
            </button>
            <template v-if="!continuous || research">
              <div class="shiro-menu-sep" role="separator" />
              <button
                v-if="!continuous && workspace.world"
                type="button"
                role="menuitem"
                class="shiro-menu-item with-icon"
                aria-haspopup="dialog"
                @click="fromMore(recordFact)"
              >
                <BookPlus :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                  t('write.fact.menu')
                }}
              </button>
              <button
                v-if="!continuous"
                type="button"
                role="menuitem"
                class="shiro-menu-item with-icon"
                aria-haspopup="dialog"
                @click="fromMore(markAs)"
              >
                <Tag :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('write.mark.menu') }}
              </button>
              <button
                v-if="research"
                type="button"
                role="menuitem"
                class="shiro-menu-item with-icon"
                :title="t('write.indexTermHint')"
                @click="fromMore(markIndex)"
              >
                <List :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('write.indexTerm') }}
              </button>
            </template>
            <div v-if="canSuggest" class="shiro-menu-sep" role="separator" />
            <button
              v-if="canSuggest"
              type="button"
              role="menuitem"
              class="shiro-menu-item with-icon"
              @click="fromMore(() => comment(true))"
            >
              <ArrowLeftRight :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                t('comments.suggest')
              }}
            </button>
          </div>
        </template>
      </template>
      <template v-else>
        <!-- Read only (a locked scene, a view-only share): only what does not change the text. -->
        <button type="button" :aria-label="t('read.listenLabel')" @click="listen">
          <Volume2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('read.listen') }}
        </button>
        <button v-if="canComment" type="button" @click="comment()">
          <MessageSquare :size="16" :stroke-width="1.8" aria-hidden="true" />{{
            t('comments.comment')
          }}
        </button>
        <button v-if="canSuggest" type="button" @click="comment(true)">
          <ArrowLeftRight :size="16" :stroke-width="1.8" aria-hidden="true" />{{
            t('comments.suggest')
          }}
        </button>
      </template>
    </div>
  </Teleport>
  <Teleport v-if="issue" to="body">
    <div class="spell-backdrop" @mousedown="closeIssue" />
    <div
      ref="issueEl"
      class="shiro-menu grammar-menu"
      role="dialog"
      aria-labelledby="grammar-menu-title"
      aria-describedby="grammar-menu-message"
      data-testid="grammar-menu"
      :style="{ left: `${issue.x}px`, top: `${issue.y + 4}px` }"
      @keydown="issueKey"
    >
      <b id="grammar-menu-title" class="grammar-title">{{ issue.issue.title }}</b>
      <p id="grammar-menu-message" class="grammar-message">{{ issue.issue.message }}</p>
      <p v-if="issue.issue.explanation" class="grammar-why">{{ issue.issue.explanation }}</p>
      <template v-if="!locked">
        <button
          v-for="r in issue.issue.replacements ?? []"
          :key="r"
          type="button"
          class="shiro-menu-item fix"
          :aria-label="t('grammar.fix', { fix: r ? fixLabel(r, issue) : t('grammar.nothing') })"
          @click="applyFix(r)"
        >
          {{ fixLabel(r, issue) }}
        </button>
      </template>
      <hr />
      <button type="button" class="shiro-menu-item" @click="ignoreIssue">
        {{ t('grammar.ignore') }}
      </button>
      <button v-if="keepable" type="button" class="shiro-menu-item" @click="keepInStyleSheet">
        {{ t('grammar.addToStyleSheet', { words: keepable }) }}
      </button>
      <button type="button" class="shiro-menu-item" @click="turnOffRule">
        {{ t('grammar.turnOff', { rule: issue.issue.title }) }}
      </button>
    </div>
  </Teleport>
  <AuthorshipCard
    v-if="hoverInfo"
    :kind="hoverInfo.kind"
    :event="hoverInfo.event"
    :x="hoverInfo.x"
    :y="hoverInfo.y"
    :by="hoverInfo.by"
  />
  <LexiconCard
    v-if="lexiconCard"
    :x="lexiconCard.x"
    :y="lexiconCard.y"
    :language="lexiconCard.language.name"
    :word="lexiconCard.word"
    @open="openLanguage(lexiconCard.language.id, lexiconCard.word.word)"
    @close="((lexiconCard = null), editor?.commands.focus())"
  />
  <ThesaurusMenu
    v-if="lookupMenu"
    :x="lookupMenu.x"
    :y="lookupMenu.y"
    :word="lookupMenu.word"
    :result="lookupMenu.result"
    :offer="thesaurusOffer"
    @replace="replaceFromThesaurus"
    @close="closeThesaurus"
  />
  <Teleport v-if="menu" to="body">
    <div class="spell-backdrop" @mousedown="closeMenu" />
    <div
      ref="menuEl"
      class="shiro-menu spell-menu"
      role="menu"
      :aria-label="t('write.spelling', { word: menu.word })"
      :style="{ left: `${menu.x}px`, top: `${menu.y + 4}px` }"
      @keydown="menuKey"
    >
      <span v-if="menu.suggestions === null" class="spell-note">{{ t('states.loading') }}</span>
      <span v-else-if="!menu.suggestions.length" class="spell-note">{{
        t('write.noSuggestions')
      }}</span>
      <button
        v-for="s in menu.suggestions ?? []"
        :key="s"
        type="button"
        role="menuitem"
        class="shiro-menu-item"
        @click="replace(s)"
      >
        {{ s }}
      </button>
      <button
        type="button"
        role="menuitem"
        class="shiro-menu-item"
        data-testid="spell-add"
        @click="addWord"
      >
        {{
          menu.language
            ? t('write.addToLexicon', { name: menu.language.name })
            : t('write.addToDictionary')
        }}
      </button>
    </div>
  </Teleport>
  <PointMenu
    v-if="textMenu"
    :key="`${textMenu.x},${textMenu.y}`"
    :x="textMenu.x"
    :y="textMenu.y"
    :label="t('textMenu.label')"
    testid="text-menu"
    @close="closeTextMenu"
  >
    <template v-if="textMenu.ref">
      <DropdownMenuLabel class="shiro-menu-label">{{ textMenu.ref.name }}</DropdownMenuLabel>
      <OpenItems
        :target="textMenu.ref.target"
        :open="() => references?.onOpen?.(textMenu!.ref!.id)"
        :no-beside="textMenu.ref.id === sceneHere"
      />
      <DropdownMenuSeparator class="shiro-menu-sep" />
    </template>
    <MenuRow
      v-if="writable && hasSelection"
      :icon="Scissors"
      :label="t('textMenu.cut')"
      :hint="platform.mac ? '⌘X' : 'Ctrl+X'"
      @select="clip('cut')"
    />
    <MenuRow
      v-if="hasSelection"
      :icon="Copy"
      :label="t('textMenu.copy')"
      :hint="platform.mac ? '⌘C' : 'Ctrl+C'"
      @select="clip('copy')"
    />
    <MenuRow
      v-if="writable"
      :icon="ClipboardPaste"
      :label="t('textMenu.paste')"
      :hint="platform.mac ? '⌘V' : 'Ctrl+V'"
      @select="pasteHere"
    />
    <DropdownMenuSeparator v-if="writable || hasSelection" class="shiro-menu-sep" />
    <MenuRow
      v-if="!noShiro"
      :icon="AiMark"
      :label="t('shiro.selection.ask')"
      :hint="keys('shiro')"
      data-testid="text-menu-ask"
      @select="ask"
    />
    <MenuRow
      v-if="!noTools && writable && hasSelection && !simple"
      :icon="PenLine"
      :label="t('shiro.selection.rewrite')"
      :hint="keys('write-bar')"
      @select="rewrite"
    />
    <MenuRow
      v-if="canComment && hasSelection"
      :icon="MessageSquare"
      :label="t('comments.comment')"
      :hint="keys('comment')"
      @select="comment()"
    />
    <MenuRow
      v-if="!continuous && hasSelection"
      :icon="Tag"
      :label="t('write.mark.menu')"
      @select="markAs"
    />
    <MenuRow
      v-if="hasSelection"
      :icon="InboxIcon"
      :label="t('inbox.sendSelection')"
      data-testid="text-menu-inbox"
      @select="sendToInbox"
    />
    <MenuRow
      v-if="textMenu.word && typable && !textMenu.ref"
      :icon="BookA"
      :label="t('textMenu.lookUp', { word: textMenu.word.word })"
      :hint="keys('thesaurus')"
      @select="lookUpWordAt"
    />
    <MenuRow
      v-if="writable && !textMenu.ref"
      :icon="Link"
      :label="t('textMenu.link')"
      :hint="keys('link')"
      @select="openLink"
    />
  </PointMenu>
</template>

<style scoped>
.scene-editor {
  position: relative;
  isolation: isolate;
}
/* Another scene opens: its text fades in over the sheet, so the change reads as turning to it
   rather than a cut. On mount only, so nothing waits for the old scene to leave. */
.scene-editor:not(.continuous) {
  animation: scene-in var(--dur-slide) var(--ease-out);
}
@keyframes scene-in {
  from {
    opacity: 0;
  }
}
.ruler {
  position: absolute;
  z-index: -1;
  left: -12px;
  right: -12px;
  border-radius: var(--radius-sm);
  background: var(--ruler);
  pointer-events: none;
  transition: top 80ms;
}
@media (prefers-reduced-motion: reduce) {
  .ruler {
    transition: none;
  }
}
.scene-editor :deep(.manuscript) {
  outline: none;
  /* The space a line wraps at stays at the end of that line, past the margin. The editor's own
     default (break-spaces) gives every space its width, so the one that did not fit opened the
     next line: " beside him." */
  white-space: pre-wrap;
  min-height: calc(40 * var(--vh));
  padding-bottom: calc(30 * var(--vh));
  font: var(--type-manuscript-body);
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: var(--manuscript-size, 20px);
  line-height: var(--manuscript-leading, 1.65);
  letter-spacing: var(--manuscript-tracking, normal);
  word-spacing: var(--manuscript-word-spacing, normal);
  color: var(--ink);
  caret-color: var(--ink);
  font-kerning: normal;
  font-variant-ligatures: common-ligatures;
  hyphens: auto;
}
.scene-editor :deep(.manuscript p) {
  margin: 0 0 16px;
}
.scene-editor.indented :deep(.manuscript p) {
  margin: 0;
}
.scene-editor.indented :deep(.manuscript p + p) {
  text-indent: 1.5em;
}
.scene-editor :deep(.manuscript > *) {
  transition: opacity 0.2s;
}
/* Another writer's paragraph in a cloud book: a bar in the margin in their colour, their name
   beside it while the pointer is over the paragraph. Faint while they only read, full while they
   type. */
.scene-editor :deep(.peer-here) {
  position: relative;
}
.scene-editor :deep(.peer-here)::before {
  content: '';
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: -14px;
  width: 2px;
  border-radius: 1px;
  background: var(--peer);
  opacity: 0.55;
  transition: opacity 0.2s;
  pointer-events: none;
}
.scene-editor :deep(.peer-here.peer-typing)::before {
  opacity: 1;
}
.scene-editor :deep(.peer-here)::after {
  content: attr(data-peer);
  position: absolute;
  top: 0;
  right: calc(100% + 20px);
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-indent: 0;
  font: var(--type-ui-body);
  font-style: normal;
  color: var(--ink-muted);
  opacity: 0;
  transition: opacity 0.2s;
  pointer-events: none;
}
.scene-editor :deep(.peer-here:hover)::after {
  opacity: 1;
}
@media (max-width: 640px) {
  .scene-editor :deep(.peer-here)::before {
    left: -8px;
  }
  .scene-editor :deep(.peer-here)::after {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .scene-editor :deep(.peer-here)::before,
  .scene-editor :deep(.peer-here)::after {
    transition: none;
  }
}
/* Another writer's caret (live editing): a thin line in their colour, their name on a small label
   above it that fades three seconds after they stop moving. Their selection: a tint of their
   colour under the text, which keeps its contrast (tokens test). */
.scene-editor :deep(.peer-caret) {
  position: relative;
  display: inline-block;
  width: 0;
  height: 1.15em;
  margin: 0 -1px;
  border-left: 2px solid var(--peer);
  vertical-align: text-bottom;
  pointer-events: none;
}
.scene-editor :deep(.peer-caret)::after {
  content: attr(data-peer);
  position: absolute;
  bottom: 100%;
  left: -2px;
  padding: 1px 6px;
  border-left: 2px solid var(--peer);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: color-mix(in srgb, var(--peer) 22%, var(--sheet));
  color: var(--ink);
  font: var(--type-ui-body);
  font-style: normal;
  font-weight: normal;
  text-indent: 0;
  white-space: nowrap;
  user-select: none;
  animation: peer-label-fade 0.4s ease 3s forwards;
}
/* A writer with a picture: it sits round at the start of the label, fading with it. */
.scene-editor :deep(.peer-caret.has-photo)::after {
  padding-left: 22px;
}
.scene-editor :deep(.peer-caret.has-photo)::before {
  content: '';
  position: absolute;
  z-index: 1;
  bottom: calc(100% + 0.25em);
  left: 4px;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--peer-photo) center / cover no-repeat;
  animation: peer-label-fade 0.4s ease 3s forwards;
}
.scene-editor :deep(.peer-selection) {
  background: color-mix(in srgb, var(--peer) 22%, transparent);
}
/* Someone else typing in the writer's paragraph: a bar beside it, a quiet line under it. */
.clash-bar {
  position: absolute;
  left: -14px;
  width: 3px;
  border-radius: 2px;
  background: var(--peer);
  pointer-events: none;
}
.clash-note {
  position: absolute;
  left: 0;
  z-index: 2;
  margin: 0;
  padding: 3px 10px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--peer) 14%, var(--sheet));
  color: var(--ink);
  font: var(--type-ui-caption);
  pointer-events: none;
  animation: clash-in 0.2s ease both;
}
@keyframes clash-in {
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .clash-note {
    animation: none;
  }
}
/* Words that just arrived from another writer (or the writer's other device): a tint of their
   colour for a few seconds, then fading out (editor/src/arrivals.ts). */
.scene-editor :deep(.peer-arrived) {
  background: color-mix(in srgb, var(--peer) 24%, transparent);
  border-radius: 2px;
}
.scene-editor :deep(.peer-arrived.fading) {
  animation: peer-arrived-fade 1.2s ease forwards;
}
@keyframes peer-arrived-fade {
  to {
    background: transparent;
  }
}
@media (prefers-reduced-motion: reduce) {
  .scene-editor :deep(.peer-arrived.fading) {
    animation: none;
    background: transparent;
  }
}
/* Who wrote what: a co-author's recent words underlined in their colour, their name on hover. */
.scene-editor :deep(.by-peer) {
  text-decoration: underline 2px var(--peer);
  text-underline-offset: 3px;
  text-decoration-skip-ink: none;
}
@keyframes peer-label-fade {
  to {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .scene-editor :deep(.peer-caret)::after,
  .scene-editor :deep(.peer-caret.has-photo)::before {
    animation-duration: 0s;
  }
}
.scene-editor.dim:not(.continuous) :deep(.manuscript > :not(.is-current)) {
  opacity: 0.3;
}
.scene-editor :deep(.manuscript h1),
.scene-editor :deep(.manuscript h2),
.scene-editor :deep(.manuscript h3) {
  font-family: var(--font-serif);
  font-weight: 500;
  margin: 32px 0 16px;
}
.scene-editor :deep(.manuscript blockquote) {
  margin: 0 0 16px;
  padding-left: 24px;
  font-style: italic;
}
/* Lists: the app's CSS reset takes their bullets, numbers and indent away; the text gives them
   back, one marker shape per level. */
.scene-editor :deep(.manuscript ul),
.scene-editor :deep(.manuscript ol) {
  margin: 0 0 16px;
  padding-left: 1.5em;
}
.scene-editor.indented :deep(.manuscript :is(ul, ol)) {
  margin: 8px 0;
}
.scene-editor :deep(.manuscript ul) {
  list-style: disc;
}
.scene-editor :deep(.manuscript ul ul) {
  list-style: circle;
}
.scene-editor :deep(.manuscript ul ul ul) {
  list-style: square;
}
.scene-editor :deep(.manuscript ol) {
  list-style: decimal;
}
.scene-editor :deep(.manuscript ol ol) {
  list-style: lower-alpha;
}
.scene-editor :deep(.manuscript ol ol ol) {
  list-style: lower-roman;
}
.scene-editor :deep(.manuscript li) {
  padding-left: 0.2em;
}
.scene-editor :deep(.manuscript li + li) {
  margin-top: 4px;
}
.scene-editor :deep(.manuscript li::marker) {
  color: var(--ink-muted);
}
.scene-editor :deep(.manuscript li p),
.scene-editor.indented :deep(.manuscript li p) {
  margin: 0;
  text-indent: 0;
}
.scene-editor :deep(.manuscript li :is(ul, ol)),
.scene-editor.indented :deep(.manuscript li :is(ul, ol)) {
  margin: 4px 0 0;
}
.scene-editor :deep(.manuscript .callout) {
  margin: 0 0 16px;
}
.scene-editor :deep(.manuscript .callout .callout-body p) {
  margin: 0 0 12px;
  text-indent: 0;
}
.scene-editor :deep(.manuscript .callout .callout-body > :last-child) {
  margin-bottom: 0;
}
.scene-editor :deep(.callout-head),
.scene-editor :deep(.callout-foot) {
  display: flex;
  align-items: center;
  gap: 8px;
  user-select: none;
}
.scene-editor :deep(.callout-head) {
  margin-bottom: 8px;
}
.scene-editor :deep(.callout-foot) {
  justify-content: flex-end;
  margin-top: 8px;
}
.scene-editor :deep(.callout-kind) {
  field-sizing: content;
  font: var(--type-ui-body);
  font-family: var(--font-sans);
  color: var(--ink-muted);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  padding: 2px 4px;
  cursor: pointer;
}
.scene-editor :deep(.callout-kind:hover) {
  background: var(--hover);
}
.scene-editor :deep(.callout-title) {
  flex: 1;
  min-width: 0;
  font: inherit;
  font-weight: 600;
  color: var(--ink);
  background: transparent;
  border: 0;
  border-radius: var(--radius-sm);
  padding: 2px 4px;
}
.scene-editor :deep(.callout-title::placeholder) {
  color: var(--ink-faint);
  font-weight: 400;
}
.scene-editor :deep(.callout-kind:focus-visible),
.scene-editor :deep(.callout-title:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
/* A callout: a box beside the text. */
.scene-editor :deep(.callout[data-family='callout']) {
  padding: 12px 16px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--ink-muted);
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
}
.scene-editor :deep(.callout[data-kind='tip']) {
  border-left-color: var(--success);
}
.scene-editor :deep(.callout[data-kind='warning']) {
  border-left-color: var(--warning);
}
/* A script passage: its lines touch, a blank line is the only space, as in a script scene. */
.scene-editor :deep(.manuscript .callout[data-family='script'] .callout-body p) {
  margin: 0;
}
.scene-editor :deep(.callout[data-family='script'] .callout-head) {
  margin-left: -4px;
}
/* Verse and letters: set apart, lines as written. */
.scene-editor :deep(.callout[data-family='verse']) {
  padding-left: 2em;
}
.scene-editor :deep(.callout[data-family='verse'] .callout-body) {
  hyphens: none;
}
.scene-editor :deep(.callout[data-family='letter']) {
  padding: 0 2em;
}
.scene-editor :deep(.callout[data-family='verse'] .callout-head),
.scene-editor :deep(.callout[data-family='letter'] .callout-head) {
  margin-left: -4px;
}
/* A quote with its attribution under it. */
.scene-editor :deep(.callout[data-family='quote']) {
  padding-left: 24px;
}
.scene-editor :deep(.callout[data-family='quote'] .callout-body) {
  font-style: italic;
}
.scene-editor :deep(.callout[data-family='quote'] .callout-foot)::before {
  content: '—';
  font-style: italic;
  color: var(--ink-muted);
}
.scene-editor :deep(.callout[data-family='quote'] .callout-title) {
  flex: 0 1 auto;
  field-sizing: content;
  max-width: 70%;
  font-weight: 400;
  font-style: italic;
}
/* Tables. */
.scene-editor :deep(.tableWrapper) {
  overflow-x: auto;
  margin: 0 0 16px;
}
.scene-editor :deep(.manuscript table) {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 0.85em;
  line-height: 1.45;
}
.scene-editor :deep(.manuscript th),
.scene-editor :deep(.manuscript td) {
  position: relative;
  border: 1px solid var(--line-strong);
  padding: 4px 8px;
  vertical-align: top;
  text-align: left;
}
.scene-editor :deep(.manuscript th) {
  font-weight: 600;
  background: var(--sheet-sunken);
}
.scene-editor.indented :deep(.manuscript td p),
.scene-editor.indented :deep(.manuscript th p),
.scene-editor :deep(.manuscript td p),
.scene-editor :deep(.manuscript th p) {
  margin: 0;
  text-indent: 0;
}
.scene-editor :deep(.manuscript .selectedCell)::after {
  content: '';
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--focus) 18%, transparent);
  pointer-events: none;
}
.scene-editor :deep(.manuscript hr) {
  border: 0;
  margin: 24px 0 40px;
  text-align: center;
  height: auto;
}
.scene-editor :deep(.manuscript hr)::after {
  /* The book's scene break (Publish › Export › Design), drawn as the export prints it. */
  content: var(--break-text, '* * *');
  letter-spacing: 0.4em;
  color: var(--ink-muted);
}
.scene-editor.break-ornament :deep(.manuscript hr)::after {
  content: '';
  display: inline-block;
  width: var(--break-w);
  height: var(--break-h);
  vertical-align: middle;
  background-color: currentColor;
  -webkit-mask: var(--break-mask) center / contain no-repeat;
  mask: var(--break-mask) center / contain no-repeat;
}
/* The mask would clip the selection's outline: a ring of its own goes around the ornament. */
.scene-editor.break-ornament :deep(.manuscript hr) {
  position: relative;
}
.scene-editor.break-ornament :deep(.manuscript hr.ProseMirror-selectednode)::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--break-w);
  height: var(--break-h);
  transform: translate(-50%, -50%);
  outline: 2px solid var(--focus);
  outline-offset: 4px;
}
/* A blank line prints as space; here a faint dashed line names it, so it can be found and selected. */
.scene-editor.break-blank :deep(.manuscript hr) {
  position: relative;
}
.scene-editor.break-blank :deep(.manuscript hr)::before {
  content: '';
  position: absolute;
  left: 30%;
  right: 30%;
  top: 50%;
  border-top: 1px dashed var(--line-strong);
}
.scene-editor.break-blank :deep(.manuscript hr)::after {
  position: relative;
  padding: 0 8px;
  background: var(--sheet);
  font: var(--type-ui-caption);
  letter-spacing: 0.02em;
  color: var(--ink-faint);
}
.scene-editor :deep(.manuscript hr.ProseMirror-selectednode)::after {
  color: var(--ink);
  outline: 2px solid var(--focus);
  outline-offset: 4px;
}
.scene-editor :deep(.manuscript a) {
  color: inherit;
  text-decoration-color: var(--line-control);
}
/* A template's prompt (docs/templates): its question, faint and italic, in the place where the
   writer's words go. The question and the caret share one cell, so a long question wraps without
   pushing the caret below it. */
.scene-editor :deep(.manuscript p.shiro-prompt) {
  display: grid;
  /* Chrome gives the trailing line break a row of its own; it holds nothing to see. */
  grid-template-rows: auto;
  grid-auto-rows: 0;
}
.scene-editor :deep(.manuscript p.shiro-prompt)::before,
.scene-editor :deep(.manuscript p.shiro-prompt > *) {
  grid-area: 1 / 1;
}
.scene-editor :deep(.manuscript p.shiro-prompt)::before {
  content: attr(data-prompt);
  pointer-events: none;
  color: var(--ink-faint);
  font-style: italic;
}
/* Moments (moments.ts): a named break only the writer sees, in the interface's type so it never
   reads as the book's text. An eye-off mark, the name typed in place, and a hairline to the edge. */
.scene-editor :deep(.manuscript .shiro-moment) {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 28px 0 12px;
  text-indent: 0;
  font: var(--type-ui-caption);
  letter-spacing: 0.02em;
  color: var(--ink-faint);
}
.scene-editor :deep(.manuscript .shiro-moment)::before {
  content: '';
  flex: none;
  width: 14px;
  height: 14px;
  background: currentColor;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49'/%3E%3Cpath d='M14.084 14.158a3 3 0 0 1-4.242-4.242'/%3E%3Cpath d='M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143'/%3E%3Cpath d='m2 2 20 20'/%3E%3C/svg%3E")
    center / contain no-repeat;
}
.scene-editor :deep(.manuscript .shiro-moment)::after {
  content: '';
  flex: 1;
  min-width: 24px;
  height: 1px;
  background: var(--line-strong);
}
.scene-editor :deep(.manuscript .shiro-moment .moment-name) {
  min-width: 1ch;
  max-width: 70%;
  color: var(--ink-muted);
  white-space: pre-wrap;
}
.scene-editor :deep(.manuscript .shiro-moment.moment-empty .moment-name)::before {
  content: attr(data-moment-placeholder);
  float: left;
  height: 0;
  white-space: nowrap;
  pointer-events: none;
  color: var(--ink-faint);
  font-style: italic;
}
.scene-editor :deep(.manuscript p.is-editor-empty:first-child:not(.shiro-prompt))::before {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  pointer-events: none;
  color: var(--ink-faint);
  font-style: italic;
}
.scene-editor :deep(.wikilink) {
  text-decoration: underline solid var(--ink-muted);
  text-underline-offset: 4px;
  text-decoration-thickness: 1px;
}
.scene-editor :deep(.wikilink.missing) {
  text-decoration-style: dashed;
  color: var(--ink-muted);
}
.scene-editor :deep(.wikilink-syntax) {
  color: var(--ink-faint);
  text-decoration: none;
}
.scene-editor :deep(.mention) {
  text-decoration: underline dotted var(--ink-faint);
  text-underline-offset: 4px;
  text-decoration-thickness: 1px;
}
.scene-editor :deep(.citation) {
  font-family: var(--font-sans);
  font-size: 0.72em;
  color: var(--ink-faint);
}
.scene-editor :deep(.citation.missing) {
  color: var(--danger);
}
.scene-editor :deep(.citation-label) {
  margin-left: 4px;
  color: var(--ink-muted);
  user-select: none;
}
.scene-editor :deep(.citation-note) {
  margin-left: 1px;
  font: 500 0.6em/1 var(--font-sans);
  color: var(--ink-muted);
  user-select: none;
}
/* Read aloud: flat fills, so the marks stay one band across mentions and line breaks. */
.scene-editor :deep(.read-sentence) {
  background: var(--sheet-sunken);
}
.scene-editor :deep(.read-word) {
  background: color-mix(in srgb, var(--focus) 28%, transparent);
}
/* Dictation: the words still being heard, before they become text. */
.scene-editor :deep(.dictation-interim) {
  color: var(--ink-faint);
}
.scene-editor.simple :deep(.manuscript) {
  min-height: calc(30 * var(--vh));
  padding-bottom: calc(10 * var(--vh));
  font-size: calc(var(--manuscript-size, 20px) * 0.85);
}
.scene-editor :deep(.scene-section + .scene-section) {
  padding-top: var(--space-6);
}
/*
 * The whole book: every scene is a page at least as tall as the sheet, headed by its title as one
 * scene alone shows it.
 */
/*
 * Scripts (docs/script): a screenplay or stage-play scene is Fountain, a paragraph per line. Each
 * line's role, read from the text as it's typed, places it as an industry page does, in Courier
 * Prime: dialogue in a narrow column, names further in, transitions to the right. Widths are in
 * characters of the monospaced face, so a line breaks where it will on the printed page.
 */
.scene-editor :deep(.script-scene .sc),
.scene-editor :deep(.manuscript.script-scene > p) {
  font-family: var(--font-script);
  font-size: calc(var(--manuscript-size, 20px) * 0.85);
  line-height: 1.5;
  hyphens: none;
  margin: 0;
  text-indent: 0;
  max-width: 61ch;
}
.scene-editor :deep(.sc-heading) {
  font-weight: 700;
  text-transform: uppercase;
}
.scene-editor :deep(.sc-character) {
  padding-left: 22ch;
  text-transform: uppercase;
}
.scene-editor :deep(.sc-parenthetical) {
  padding-left: 16ch;
  max-width: 41ch;
}
.scene-editor :deep(.sc-dialogue),
.scene-editor :deep(.sc-lyric) {
  padding-left: 10ch;
  max-width: 45ch;
}
.scene-editor :deep(.sc-lyric) {
  font-style: italic;
}
.scene-editor :deep(.sc-transition) {
  text-align: right;
  text-transform: uppercase;
}
.scene-editor :deep(.sc-centered) {
  text-align: center;
}
.scene-editor :deep(.sc-section),
.scene-editor :deep(.sc-synopsis),
.scene-editor :deep(.sc-note),
.scene-editor :deep(.sc-boneyard) {
  color: var(--ink-muted);
}
.scene-editor :deep(.sc-synopsis),
.scene-editor :deep(.sc-boneyard) {
  font-style: italic;
}
.scene-editor :deep(.sc-complete) {
  color: var(--ink-faint);
  pointer-events: none;
}
.scene-editor :deep(.sc-break) {
  border-bottom: 1px dashed var(--ink-faint);
}
/*
 * A stage play: acts and scenes centred, names centred over speech that runs nearly the full
 * measure, directions set in from the left in italics. The French theatre keeps its didascalies
 * at full width.
 */
.scene-editor :deep(.script-stage .sc-heading),
.scene-editor :deep(.script-stage .sc-character) {
  padding-left: 0;
  text-align: center;
}
.scene-editor :deep(.script-stage .sc-dialogue) {
  padding-left: 0;
  max-width: 55ch;
}
.scene-editor :deep(.script-stage .sc-parenthetical) {
  padding-left: 10ch;
  font-style: italic;
}
.scene-editor :deep(.script-stage .sc-action) {
  padding-left: 16ch;
  font-style: italic;
}
.scene-editor.theatre :deep(.script-stage .sc-action) {
  padding-left: 0;
}
/* Dual dialogue: two speeches side by side, each in its own column. */
.scene-editor :deep(.scene-section.script-dual > .scene-text),
.scene-editor :deep(.manuscript.script-scene.script-dual) {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 3ch;
  max-width: 61ch;
}
.scene-editor :deep(.sc-left.sc-character),
.scene-editor :deep(.sc-right.sc-character) {
  padding-left: 8ch;
}
.scene-editor :deep(.sc-left.sc-parenthetical),
.scene-editor :deep(.sc-right.sc-parenthetical) {
  padding-left: 4ch;
}
.scene-editor :deep(.sc-left.sc-dialogue),
.scene-editor :deep(.sc-right.sc-dialogue) {
  padding-left: 0;
}
.scene-editor :deep(.scene-format) {
  flex: none;
  margin-top: var(--space-2);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.scene-editor.continuous :deep(.scene-section) {
  min-height: var(--scene-min-height, auto);
}
/* In the whole book, only the stretch of a scene showing an alternative takes the sheet's take
   tint, edge to edge across the sheet; over a mode's wash, as the whole sheet does. */
.scene-editor :deep(.scene-section.alt-take) {
  --take-ground: color-mix(in srgb, var(--take) var(--take-wash), transparent);
  background: var(--take-ground);
  box-shadow: 0 0 0 100vmax var(--take-ground);
  clip-path: inset(0 -100vmax);
}
/* A scene showing an alternative, not the one in the book: the line above its title says so,
   with the way back, as one scene alone has it (WriteLens .alt-banner). */
/* Compare while writing: what this text has that the other does not, and a tick where the other
   has words this one lacks (its words on hover). */
.scene-editor :deep(.cmp-add) {
  background: color-mix(in srgb, var(--take) 18%, transparent);
  border-bottom: 1.5px solid color-mix(in srgb, var(--take) 65%, transparent);
  border-radius: 2px;
}
.scene-editor :deep(.cmp-gone) {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin: 0 1px;
  vertical-align: -0.1em;
  border-radius: 1px;
  background: var(--vermilion);
  opacity: 0.7;
  cursor: help;
}
.scene-editor :deep(.alt-line) {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 16px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  user-select: none;
}
.scene-editor :deep(.alt-line span) {
  flex: 1;
}
.scene-editor :deep(.alt-line button) {
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-meta);
  font-weight: 500;
}
.scene-editor :deep(.scene-head) {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 30px;
  user-select: none;
}
.scene-editor :deep(.scene-heading) {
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
  user-select: text;
}
/*
 * The whole book: a part is a page of its own, its number over its title in the middle; a chapter
 * opens lower on its page, centred, as a printed book starts one, before its first scene's title.
 */
.scene-editor :deep(.book-breaks) {
  user-select: none;
}
.scene-editor :deep(.book-break) {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  text-align: center;
}
.scene-editor :deep(.part-break) {
  justify-content: center;
  min-height: var(--scene-min-height, min(56 * var(--vh), 520px));
  margin-bottom: var(--space-6);
}
.scene-editor :deep(.part-break)::before {
  content: '';
  width: min(240px, 50%);
  height: 5px;
  margin-bottom: var(--space-2);
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
}
/*
 * A page before or after the story (core pages.ts): a page of its own, its name centred lower on
 * it as a chapter's is; a dedication or epigraph has no name in print, its text centred in italics
 * in the upper third, as books set them.
 */
.scene-editor :deep(.matter-page) {
  padding-top: clamp(56px, 16 * var(--vh), 180px);
}
.scene-editor :deep(.matter-page .scene-head) {
  justify-content: center;
}
.scene-editor :deep(.matter-page .scene-heading) {
  text-align: center;
}
.scene-editor :deep(.matter-page[data-page='dedication'] .scene-head),
.scene-editor :deep(.matter-page[data-page='epigraph'] .scene-head) {
  opacity: 0.45;
}
.scene-editor :deep(.matter-page[data-page='dedication'] .scene-heading),
.scene-editor :deep(.matter-page[data-page='epigraph'] .scene-heading) {
  margin-block: 0;
  font: var(--type-section-title);
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.scene-editor :deep(.matter-page[data-page='dedication'] .scene-text),
.scene-editor :deep(.matter-page[data-page='epigraph'] .scene-text) {
  max-width: 28em;
  margin-inline: auto;
  font-style: italic;
  text-align: center;
}
.scene-editor :deep(.chapter-break) {
  padding: clamp(56px, 16 * var(--vh), 180px) 0 0;
  margin-bottom: clamp(48px, 9 * var(--vh), 96px);
}
.scene-editor :deep(.chapter-break)::after {
  content: '';
  width: 40px;
  margin-top: var(--space-4);
  border-top: 1px solid var(--line-strong);
}
.scene-editor :deep(.break-label) {
  margin: 0;
  font: var(--type-section-title);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.scene-editor :deep(.break-title) {
  width: 100%;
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
  text-align: center;
  outline: none;
  user-select: text;
}
.scene-editor :deep(.part-break .break-title) {
  margin-block: -0.125em;
  font-size: clamp(34px, 5.5 * var(--vw), 52px);
  line-height: 1.4;
}
.scene-editor :deep(.break-title[readonly]) {
  cursor: default;
}
@media (max-width: 699px) {
  .scene-editor :deep(.break-title) {
    margin-block: calc((38px - 1.4em) / 2);
    font-size: 32px;
  }
}
.scene-editor :deep(.scene-heading::placeholder) {
  color: var(--ink-faint);
}
@media (max-width: 699px) {
  .scene-editor :deep(.scene-heading) {
    margin-block: calc((38px - 1.4em) / 2);
    font-size: 32px;
  }
}
.scene-editor.continuous.dim :deep(.scene-text > :not(.is-current)) {
  opacity: 0.3;
}
.scene-editor :deep(.footnote-ref) {
  padding: 0 1px;
  font: 500 0.6em/1 var(--font-sans);
  color: var(--ink-muted);
  cursor: pointer;
  user-select: none;
}
.scene-editor :deep(.footnote-ref)::after {
  content: attr(data-n);
}
.scene-editor :deep(.footnote-ref:hover) {
  color: var(--ink);
}
.scene-editor :deep(.footnote-ref.ProseMirror-selectednode) {
  border-radius: 2px;
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.scene-editor :deep(.manuscript-image) {
  position: relative;
  margin: 8px 0 24px;
  text-align: center;
  cursor: pointer;
}
.scene-editor :deep(.manuscript-image .image-frame) {
  display: inline-block;
  max-width: 100%;
  vertical-align: top;
}
.scene-editor :deep(.manuscript-image img) {
  display: block;
  width: 100%;
  height: auto;
  border-radius: var(--radius-md);
}
.scene-editor :deep(.manuscript-image[data-placement='page'] img),
.scene-editor :deep(.manuscript-image[data-placement='spread'] img) {
  max-height: calc(70 * var(--vh));
  object-fit: contain;
}
.scene-editor :deep(.manuscript-image figcaption) {
  margin-top: 8px;
  font-size: 0.8em;
  font-style: italic;
  color: var(--ink-muted);
}
.scene-editor :deep(.manuscript-image .image-badge) {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 1;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.scene-editor :deep(.manuscript-image .image-missing) {
  padding: 32px 16px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.scene-editor :deep(.manuscript-image.ProseMirror-selectednode .image-frame) {
  outline: 2px solid var(--focus);
  outline-offset: 3px;
  border-radius: var(--radius-md);
}
.image-error {
  position: fixed;
  bottom: 24px;
  left: 50%;
  z-index: 50;
  margin: 0;
  padding: 8px 14px;
  transform: translateX(-50%);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--danger);
}
.scene-editor :deep(.spell-error) {
  text-decoration: underline wavy var(--danger);
  text-decoration-thickness: 1px;
  text-underline-offset: 4px;
  text-decoration-skip-ink: none;
}
.scene-editor :deep(.grammar-issue) {
  text-decoration: underline wavy var(--label-indigo);
  text-decoration-thickness: 1px;
  text-underline-offset: 4px;
  text-decoration-skip-ink: none;
}
.scene-editor :deep(.grammar-style) {
  text-decoration-style: dotted;
  text-decoration-thickness: 2px;
}
.grammar-menu {
  position: fixed;
  z-index: 50;
  display: flex;
  flex-direction: column;
  max-width: 340px;
}
.grammar-menu button {
  border: 0;
  text-align: left;
}
.grammar-menu .fix {
  font-weight: 600;
}
.grammar-title {
  padding: 6px 10px 0;
  font: var(--type-ui-body-strong);
}
.grammar-message,
.grammar-why {
  margin: 0;
  padding: 2px 10px 6px;
  font: var(--type-ui-body);
}
.grammar-why {
  color: var(--ink-muted);
}
.grammar-menu hr {
  width: 100%;
  margin: 4px 0;
  border: 0;
  border-top: 1px solid var(--line);
}
.spell-backdrop {
  position: fixed;
  inset: 0;
  z-index: 49;
}
.spell-menu {
  position: fixed;
  z-index: 50;
  display: flex;
  flex-direction: column;
}
.spell-menu button {
  border: 0;
  text-align: left;
}
.spell-note {
  padding: 6px 10px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* The prose report: sentences and words in the colours of their cards in the panel. */
.scene-editor :deep(.prose-veryHard) {
  background: color-mix(in srgb, var(--label-vermilion) 20%, transparent);
}
.scene-editor :deep(.prose-hard) {
  background: color-mix(in srgb, var(--label-ochre) 22%, transparent);
}
.scene-editor :deep(.prose-sticky) {
  background: color-mix(in srgb, var(--label-slate) 16%, transparent);
}
.scene-editor :deep(.prose-adverb) {
  background: color-mix(in srgb, var(--label-indigo) 22%, transparent);
}
.scene-editor :deep(.prose-passive) {
  background: color-mix(in srgb, var(--label-moss) 24%, transparent);
}
.scene-editor :deep(.prose-simpler) {
  background: color-mix(in srgb, var(--label-plum) 22%, transparent);
}
.scene-editor :deep(.prose-filler) {
  background: color-mix(in srgb, var(--label-slate) 24%, transparent);
}
.scene-editor :deep(.prose-cliche) {
  text-decoration: underline wavy var(--label-plum);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-echo) {
  text-decoration: underline 2px var(--label-vermilion);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-overused) {
  text-decoration: underline dotted 2px var(--label-indigo);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-phrase) {
  text-decoration: underline dashed var(--label-ochre);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-tag) {
  text-decoration: underline 2px var(--label-moss);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-rare) {
  text-decoration: underline dotted 2px var(--label-plum);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-acronym) {
  text-decoration: underline double var(--label-indigo);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-language) {
  background: color-mix(in srgb, var(--label-vermilion) 14%, transparent);
  text-decoration: underline wavy var(--label-vermilion);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-easyread) {
  background: color-mix(in srgb, var(--label-moss) 16%, transparent);
  text-decoration: underline dashed var(--label-moss);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-starter) {
  text-decoration: underline 2px var(--label-slate);
  text-underline-offset: 4px;
}
.scene-editor :deep(.prose-current) {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
  border-radius: 2px;
}
/* Linguistic focus: everything fades but what is kept. Colour, not opacity, so kept words inside a
   faded paragraph stay bright. */
.scene-editor :deep(.manuscript.prose-focus),
.scene-editor :deep(.prose-fade) {
  color: var(--ink-faint);
}
.scene-editor :deep(.manuscript.prose-focus .prose-keep) {
  color: var(--ink);
}
/* Marks (docs/analysis 14.1): the kind's colour and line, so no two are told apart by colour alone. */
.scene-editor :deep(.story-mark) {
  text-decoration-line: underline;
  text-decoration-color: var(--story-mark);
  text-decoration-thickness: 2px;
  text-underline-offset: 4px;
  text-decoration-skip-ink: none;
}
.scene-editor :deep(.story-mark.line-dotted) {
  text-decoration-style: dotted;
}
.scene-editor :deep(.story-mark.line-dashed) {
  text-decoration-style: dashed;
}
.scene-editor :deep(.story-mark.line-wavy) {
  text-decoration-style: wavy;
  text-decoration-thickness: 1.5px;
}
.scene-editor :deep(.comment-mark) {
  background: color-mix(in srgb, var(--label-ochre) 16%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--label-ochre) 60%, transparent);
  cursor: pointer;
}
.scene-editor :deep(.comment-mark.active),
.scene-editor :deep(.comment-mark.hover) {
  background: color-mix(in srgb, var(--label-ochre) 30%, transparent);
}
.scene-editor :deep(.ai-mark) {
  text-decoration: underline 2px var(--ai);
  text-underline-offset: 5px;
}
.scene-editor :deep(.ai-old) {
  text-decoration: line-through;
  color: var(--ink-faint);
  cursor: pointer;
}
/* Shiro's text before it is kept: full-strength ink on a pale wash of Shiro's colour. While it
   streams, each new stretch soaks in from a blur, and a dot after the last word turns into a
   Stop square under the pointer. */
.scene-editor :deep(.ai-ghost) {
  color: var(--ink);
  background: var(--ai-soft);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  border-radius: 2px;
  white-space: pre-wrap;
  pointer-events: none;
  user-select: none;
}
/* The empty headings a draft writes under: the draft shows them in their place. */
.scene-editor :deep(.ai-ghost-replaced) {
  display: none;
}
.scene-editor :deep(.ai-ghost-new) {
  animation: ghost-soak 700ms ease-out both;
}
.scene-editor :deep(.ai-ghost-divider) {
  display: block;
  height: 0;
  margin: 10px 0;
  border-top: 1px dashed var(--line-strong);
}
/* Beats take the pointer, for "Keep up to here". */
.scene-editor :deep(.ai-ghost-divider ~ .ai-ghost-beat),
.scene-editor :deep(.ai-ghost-beat:has(~ .ai-ghost-divider)) {
  pointer-events: auto;
  cursor: default;
}
.scene-editor :deep(.ai-ghost-beat:hover) {
  box-shadow: inset 0 -2px var(--ai);
}
.scene-editor :deep(.ai-ghost-stop) {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  margin-left: 2px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  vertical-align: -0.1em;
  pointer-events: auto;
  cursor: pointer;
}
.scene-editor :deep(.ai-ghost-dot) {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--ai);
  animation: ghost-pulse 1.4s ease-in-out infinite;
}
.scene-editor :deep(.ai-ghost-square) {
  display: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: var(--ai);
}
.scene-editor :deep(.ai-ghost-stop:hover),
.scene-editor :deep(.ai-ghost-stop.is-hover) {
  background: var(--sheet);
}
.scene-editor :deep(.ai-ghost-stop:hover .ai-ghost-dot),
.scene-editor :deep(.ai-ghost-stop.is-hover .ai-ghost-dot) {
  display: none;
}
.scene-editor :deep(.ai-ghost-stop:hover .ai-ghost-square),
.scene-editor :deep(.ai-ghost-stop.is-hover .ai-ghost-square) {
  display: block;
}
@keyframes ghost-soak {
  from {
    opacity: 0;
    filter: blur(3px);
  }
  to {
    opacity: 1;
    filter: blur(0);
  }
}
@keyframes ghost-pulse {
  50% {
    opacity: 0.45;
    transform: scale(0.65);
  }
}
/* Focus's typing effects (docs/focus/README.md): ink settling into the paper, letters rising,
   phosphor flaring bright and cooling to the text's colour, or a dab of the painting's own colour
   drying to ink (the Monet nook sets --focus-dab). */
.scene-editor :deep(.typed-ink) {
  animation: typed-ink 900ms cubic-bezier(0.2, 0.6, 0.2, 1) both;
}
.scene-editor :deep(.typed-rise) {
  display: inline-block;
  animation: typed-rise 420ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.scene-editor :deep(.typed-glow) {
  animation: typed-glow 900ms cubic-bezier(0.2, 0.6, 0.2, 1) both;
}
.scene-editor :deep(.typed-dab) {
  animation: typed-dab 900ms cubic-bezier(0.2, 0.6, 0.2, 1) both;
}
@keyframes typed-dab {
  0% {
    opacity: 0;
    color: var(--focus-dab, var(--ai));
    text-shadow:
      0 0 3px var(--focus-dab, var(--ai)),
      0.05em 0.03em 7px var(--focus-dab, var(--ai));
  }
  20% {
    opacity: 1;
    color: var(--focus-dab, var(--ai));
  }
  100% {
    text-shadow: 0 0 0 transparent;
  }
}
@keyframes typed-glow {
  0% {
    color: var(--sheet);
    text-shadow:
      0 0 2px currentColor,
      0 0 10px currentColor;
  }
  30% {
    text-shadow:
      0 0 1px currentColor,
      0 0 8px currentColor;
  }
  100% {
    text-shadow: 0 0 0 transparent;
  }
}
@keyframes typed-ink {
  0% {
    opacity: 0;
    filter: blur(2.5px);
    text-shadow: 0 0 6px currentColor;
  }
  45% {
    opacity: 0.85;
  }
  100% {
    opacity: 1;
    filter: blur(0);
    text-shadow: 0 0 0 transparent;
  }
}
@keyframes typed-rise {
  from {
    opacity: 0;
    transform: translateY(0.28em);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .scene-editor :deep(.typed-ink),
  .scene-editor :deep(.typed-rise),
  .scene-editor :deep(.typed-glow),
  .scene-editor :deep(.typed-dab),
  .scene-editor :deep(.ai-ghost-new),
  .scene-editor :deep(.ai-ghost-dot) {
    animation: none;
  }
}
.scene-editor :deep(.ai-new) {
  margin-left: 4px;
  text-decoration: underline 2px var(--ai);
  text-underline-offset: 5px;
  cursor: pointer;
  user-select: none;
}
/* Revision colours: text written in a pass takes the pass's label colour, underlined; earlier
   passes are dimmed while another is active. Deleted text stays struck through, and a click puts
   it back. */
.scene-editor :deep(.rv) {
  --rv: var(--label-slate);
  color: var(--rv);
  text-decoration: underline 1px color-mix(in srgb, var(--rv) 45%, transparent);
  text-underline-offset: 4px;
}
.scene-editor :deep(.rv-old) {
  color: color-mix(in srgb, var(--rv) 60%, var(--ink-muted));
  text-decoration-color: color-mix(in srgb, var(--rv) 25%, transparent);
}
.scene-editor :deep(.rv-del) {
  --rv: var(--label-slate);
  color: color-mix(in srgb, var(--rv) 65%, var(--ink-muted));
  text-decoration: line-through 1px;
  font-size: 0.9em;
  margin: 0 2px;
  cursor: pointer;
  border-radius: var(--radius-sm);
}
.scene-editor :deep(.rv-del:hover) {
  background: color-mix(in srgb, var(--rv) 12%, transparent);
  text-decoration-thickness: 2px;
}
.scene-editor :deep([data-rv='vermilion']) {
  --rv: var(--label-vermilion);
}
.scene-editor :deep([data-rv='ochre']) {
  --rv: var(--label-ochre);
}
.scene-editor :deep([data-rv='moss']) {
  --rv: var(--label-moss);
}
.scene-editor :deep([data-rv='indigo']) {
  --rv: var(--label-indigo);
}
.scene-editor :deep([data-rv='plum']) {
  --rv: var(--label-plum);
}
@media print {
  .scene-editor :deep(.rv),
  .scene-editor :deep(.rv-old) {
    color: inherit;
    text-decoration: none;
  }
  .scene-editor :deep(.rv-del) {
    display: none;
  }
}
/* The provenance overlay: how the text arrived. The writer's typing stays as it is; everything
   else gets a tint and a line under it, inner spans (edited) drawn over outer ones. */
.scene-editor.provenance :deep(.au),
.scene-editor.provenance :deep(.au-edited),
.scene-editor.provenance :deep(.au-none) {
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  transition:
    background-color 160ms,
    box-shadow 160ms,
    color 160ms;
}
.scene-editor.provenance :deep(.au[data-o='pasted']) {
  background: color-mix(in srgb, var(--label-ochre) 15%, transparent);
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--label-ochre) 75%, transparent);
}
.scene-editor.provenance :deep(.au[data-o='generated']) {
  background: color-mix(in srgb, var(--ai) 14%, transparent);
  box-shadow: inset 0 -2px 0 var(--ai);
}
.scene-editor.provenance :deep(.au[data-o='assisted']) {
  background: color-mix(in srgb, var(--label-indigo) 8%, transparent);
  box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--label-indigo) 70%, transparent);
}
.scene-editor.provenance :deep(.au-edited) {
  background: color-mix(in srgb, var(--label-plum) 13%, var(--sheet));
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--label-plum) 70%, transparent);
}
.scene-editor.provenance :deep(.au-none) {
  color: var(--ink-muted);
}
/* One origin brought forward: the rest of the text recedes. */
.scene-editor[data-au-focus] :deep(.manuscript) {
  color: color-mix(in srgb, var(--ink) 30%, transparent);
}
.scene-editor[data-au-focus] :deep(.au),
.scene-editor[data-au-focus] :deep(.au-edited),
.scene-editor[data-au-focus] :deep(.au-none) {
  background: transparent;
  box-shadow: none;
  color: inherit;
}
.scene-editor[data-au-focus='typed'] :deep(.au[data-o='typed']),
.scene-editor[data-au-focus='pasted'] :deep(.au[data-o='pasted']),
.scene-editor[data-au-focus='assisted'] :deep(.au[data-o='assisted']),
.scene-editor[data-au-focus='generated'] :deep(.au[data-o='generated']),
.scene-editor[data-au-focus='edited'] :deep(.au-edited),
.scene-editor[data-au-focus='unrecorded'] :deep(.au-none) {
  color: var(--ink);
}
.scene-editor[data-au-focus='generated'] :deep(.au[data-o='generated'] .au-edited) {
  color: color-mix(in srgb, var(--ink) 30%, transparent);
}
.scene-editor[data-au-focus='pasted'] :deep(.au[data-o='pasted']) {
  background: color-mix(in srgb, var(--label-ochre) 15%, transparent);
}
.scene-editor[data-au-focus='generated'] :deep(.au[data-o='generated']) {
  background: color-mix(in srgb, var(--ai) 14%, transparent);
}
.scene-editor[data-au-focus='assisted'] :deep(.au[data-o='assisted']) {
  background: color-mix(in srgb, var(--label-indigo) 10%, transparent);
}
.scene-editor[data-au-focus='edited'] :deep(.au-edited) {
  background: color-mix(in srgb, var(--label-plum) 13%, transparent);
}
@media (prefers-reduced-motion: reduce) {
  .scene-editor.provenance :deep(.au),
  .scene-editor.provenance :deep(.au-edited),
  .scene-editor.provenance :deep(.au-none) {
    transition: none;
  }
}
.shiro-bar {
  position: fixed;
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  /* A button and the menu it opens share their radius; buttons inside are concentric. */
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  white-space: nowrap;
}
.shiro-bar > button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: calc(var(--radius-md) - 4px);
  background: transparent;
  font: var(--type-ui-body-strong);
  line-height: 30px;
  color: var(--ink);
  white-space: nowrap;
}
.shiro-bar > button:hover {
  background: var(--hover);
}
.shiro-bar .bar-sep {
  flex: none;
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: var(--line);
}
/* The More menu hangs from the bar's right end, below it (above it near the window's foot). */
.shiro-bar .bar-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  display: flex;
  flex-direction: column;
  min-width: 200px;
}
.shiro-bar .bar-menu.up {
  top: auto;
  bottom: calc(100% + 4px);
}
.shiro-bar .ask {
  background: var(--ai-soft);
  color: var(--ai);
}
/* The paragraph's style, in words, opens its menu under the bar's left end. A floor on its width
   keeps the bar from jumping as the style changes. */
.shiro-bar .style-trigger {
  min-width: 128px;
  justify-content: space-between;
  padding: 0 8px 0 10px;
}
.shiro-bar .style-trigger > svg {
  flex: none;
  color: var(--ink-muted);
}
.shiro-bar .style-trigger[aria-expanded='true'] {
  background: var(--hover);
}
.shiro-bar .style-menu {
  left: 0;
  right: auto;
  min-width: 232px;
}
.style-menu .style-check {
  display: inline-flex;
  flex: none;
  width: 16px;
  margin-left: 4px;
  color: var(--ink);
}
.style-menu .shiro-menu-item {
  text-align: left;
}
.style-menu .shiro-menu-item[aria-checked='true'] {
  font-weight: 500;
}
/* A section break's bar: its style, shown as it prints, opens the styles below it. */
.shiro-bar .break-style[aria-expanded='true'] {
  background: var(--hover);
}
.shiro-bar .break-swatch {
  min-width: 28px;
  max-width: 72px;
}
/* A text mark is its own name: the swatch alone, a little smaller than in the text. */
.shiro-bar .break-swatch.txt {
  font-size: 15px;
}
.shiro-bar .break-menu {
  left: 0;
  right: auto;
  min-width: 0;
}
/* On a touch screen: a row at the foot of the screen, as wide as it is, in the row of writing keys'
   place. Shiro and comments come first, in words; formatting follows, and the row scrolls sideways.
   Its menus are fixed above it, so the row does not cut them. */
.shiro-bar.docked {
  z-index: 50;
  left: 0;
  right: 0;
  padding: 4px env(safe-area-inset-right, 0) 4px env(safe-area-inset-left, 0);
  overflow-x: auto;
  scrollbar-width: none;
  border-radius: 0;
  background: var(--sheet);
  box-shadow: 0 -1px 0 var(--line);
}
:global(html:not(.keyboard-open) .shiro-bar.docked) {
  padding-bottom: calc(4px + env(safe-area-inset-bottom, 0px));
}
.shiro-bar.docked > button {
  flex: none;
  justify-content: center;
  min-width: var(--touch-target);
  height: var(--touch-target);
  padding: 0 12px;
}
.shiro-bar.docked > .first {
  order: -1;
}
.shiro-bar.docked .ask:not(.first) {
  background: transparent;
  color: var(--ink);
}
.shiro-bar.docked .bar-menu {
  position: fixed;
  top: auto;
  right: 8px;
  bottom: calc(var(--keyboard-inset, 0px) + var(--dock-height, 52px) + 8px);
  max-height: calc(var(--viewport-height, 100svh) - var(--dock-height, 52px) - 72px);
  overflow-y: auto;
}
.shiro-bar.docked .style-menu {
  right: auto;
  left: 8px;
}
@media (max-width: 699px) {
  /* A phone's menus are sheets as wide as the screen (base.css). */
  .shiro-bar.docked .bar-menu {
    right: 0;
    left: 0;
    padding-bottom: var(--space-2);
  }
}
.shiro-bar.docked .bar-menu .shiro-menu-item {
  min-height: var(--touch-target);
}
/* On a narrow window the bar keeps to the screen: Ask and Comment drop their words, the buttons
   grow to a finger's size, and what still does not fit scrolls sideways. */
@media (max-width: 599px) {
  .shiro-bar:not(.docked) {
    max-width: calc(100 * var(--vw) - 16px);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .shiro-bar:not(.docked):has(.bar-menu) {
    overflow: visible;
  }
  .shiro-bar:not(.docked) > button {
    min-width: 40px;
    height: 40px;
    justify-content: center;
    padding: 0 8px;
  }
  .shiro-bar:not(.docked) .bar-label {
    display: none;
  }
}
.scene-editor :deep(.manuscript ::selection) {
  background: color-mix(in srgb, var(--ai) 18%, transparent);
}
/* Code, kept as written and styled quietly. */
.scene-editor :deep(.manuscript code.code) {
  font-family: var(--font-mono);
  font-size: 0.85em;
  padding: 0 0.2em;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
}
.scene-editor :deep(.manuscript pre.code-block) {
  margin: 0 0 16px;
  padding: 12px 16px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font-family: var(--font-mono);
  font-size: 0.8em;
  line-height: 1.5;
  white-space: pre-wrap;
  hyphens: none;
}
/* Indented code from imported prose reads as an indented passage. */
.scene-editor :deep(.manuscript pre.code-block.indented) {
  padding: 0 0 0 2em;
  background: transparent;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
}
.scene-editor :deep(.manuscript pre.code-block code) {
  font: inherit;
  background: none;
}
/* HTML from the file: shown as dimmed source, kept byte for byte. */
.scene-editor :deep(.raw-html),
.scene-editor :deep(.raw-html-block) {
  font-family: var(--font-mono);
  font-size: 0.75em;
  color: var(--ink-muted);
  white-space: pre-wrap;
}
.scene-editor :deep(.raw-html-block) {
  margin: 0 0 16px;
  padding: 4px 8px;
  border-left: 2px solid var(--line-control);
}
.scene-editor :deep(.ProseMirror-selectednode.raw-html),
.scene-editor :deep(.ProseMirror-selectednode.raw-html-block) {
  outline: 2px solid var(--focus);
}
/* The words a search across the project opened the scene at, lit as in its results. */
.scene-editor :deep(.search-spot) {
  background: var(--vermilion-soft);
  border-radius: 2px;
  box-shadow: 0 0 0 2px var(--vermilion-soft);
  animation: search-spot 1.2s ease-out;
}
@keyframes search-spot {
  0%,
  30% {
    box-shadow: 0 0 0 4px var(--vermilion-soft);
  }
}
@media (prefers-reduced-motion: reduce) {
  .scene-editor :deep(.search-spot) {
    animation: none;
  }
}
/* Find: every match, the current one stronger. */
.scene-editor :deep(.search-match) {
  background: color-mix(in srgb, var(--label-indigo) 20%, transparent);
  border-radius: 2px;
}
.scene-editor :deep(.search-match.current) {
  background: color-mix(in srgb, var(--label-indigo) 40%, transparent);
  outline: 1px solid var(--label-indigo);
}
.scene-editor :deep(.ai-new) {
  white-space: pre-wrap;
}
.scene-editor :deep(.ai-new.detached) {
  opacity: 0.6;
}
/* A rewrite read in place (AI spec section 4): the passage steps aside and the new words stand in
   its place on Shiro's wash. Holding ⌥ (peek-original) shows the passage again instead. */
.scene-editor :deep(.ai-old.ai-in-place) {
  display: none;
}
.scene-editor :deep(.ai-new.ai-in-place) {
  margin-left: 0;
  text-decoration: none;
  background: var(--ai-soft);
  border-radius: 2px;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
.scene-editor :deep(.peek-original .ai-old.ai-in-place) {
  display: inline;
  text-decoration: none;
  color: var(--ink-muted);
  font-style: italic;
  background: var(--sheet-sunken);
}
.scene-editor :deep(.peek-original .ai-new.ai-in-place) {
  display: none;
}
/* A rewrite just kept: the wash drains into the ink, from the first word to the last. */
.scene-editor :deep(.ai-mark.ai-kept) {
  text-decoration: none;
  background-image: linear-gradient(90deg, transparent 0 50%, var(--ai-soft) 50% 100%);
  background-size: 200% 100%;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  animation: ai-kept-drain 900ms 80ms cubic-bezier(0.5, 0, 0.3, 1) both;
}
@keyframes ai-kept-drain {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: 0 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .scene-editor :deep(.ai-mark.ai-kept) {
    animation: none;
    background-image: none;
  }
}
/* Shiro writing from the chat (ShiroWrites): the words streaming in on Shiro's wash, soaking in
   from a blur, the passage they replace struck through, then Shiro's caret like a co-writer's: a
   thin line with a flag holding its name and three typing dots while it writes (Stop under the
   pointer, the dots turn to a square). */
.scene-editor :deep(.sw-old) {
  text-decoration: line-through;
  text-decoration-color: var(--ink-faint);
  color: var(--ink-faint);
}
.scene-editor :deep(.sw-live) {
  color: var(--ink);
  background: var(--ai-soft);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  border-radius: 2px;
  white-space: pre-wrap;
  text-indent: 0;
}
/* The newest words come up from nothing, without a blur: at catch-up speed a blur covered two or
   three lines, which could not be read, and cost a third of each frame. */
.scene-editor :deep(.sw-new) {
  animation: sw-soak 300ms ease-out both;
}
@keyframes sw-soak {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
/* A whole scene on its way into an empty one (the first draft): the manuscript's own paragraphs,
   in a block where the scene's empty paragraph was, so the scene landing moves nothing. Shiro's
   wash is on the words, not the block; on a page that is all Shiro's (With AI's first draft) there
   is none, and none once they land. */
.scene-editor :deep(.sw-replaced) {
  display: none;
}
.scene-editor :deep(.sw-live.sw-page) {
  background: none;
  border-radius: 0;
  white-space: inherit;
}
.scene-editor :deep(.sw-page .sw-run) {
  background: var(--ai-soft);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  border-radius: 2px;
}
.scene-editor :deep(.sw-page.sw-quiet .sw-run) {
  background: none;
}
/* What Shiro does while its caret waits for a scene's first words, and the scene's brief: quiet,
   in the manuscript's own type, under the caret. In the scene's flow, never laid over it: a scene
   in the whole book paints nothing past its own edge (content-visibility), so lines hung below an
   empty scene were cut in half, and the next scene's title came over them. A scene is a sheet tall,
   so they take no room; the block keeps their height once the words come (LivePage), so the first
   word takes their place and nothing moves. */
.scene-editor :deep(.sw-waiting) {
  color: var(--ink-faint);
  font-style: italic;
  pointer-events: none;
  user-select: none;
}
.scene-editor :deep(.sw-waiting p) {
  margin: 0 0 0.35em;
}
/* No margin past the last line, which the block's kept height would not hold. */
.scene-editor :deep(.sw-waiting p:last-child) {
  margin-bottom: 0;
}
.scene-editor :deep(.sw-stop) {
  position: relative;
  display: inline-block;
  width: 0;
  height: 1.15em;
  margin: 0 1px 0 2px;
  padding: 0;
  border: 0;
  background: transparent;
  vertical-align: text-bottom;
  cursor: pointer;
}
.scene-editor :deep(.sw-caret) {
  position: absolute;
  inset: 0 auto 0 -1px;
  width: 2px;
  border-radius: 1px;
  background: var(--ai);
  animation: sw-blink 1s steps(1) infinite;
}
.scene-editor :deep(.sw-flag) {
  position: absolute;
  bottom: 100%;
  left: -1px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 18px;
  padding: 0 6px;
  border-radius: var(--radius-sm) var(--radius-sm) var(--radius-sm) 0;
  background: var(--ai);
  color: var(--on-ai);
  font: var(--type-ui-caption);
  font-style: normal;
  font-weight: 500;
  line-height: 18px;
  text-indent: 0;
  white-space: nowrap;
  user-select: none;
}
.scene-editor :deep(.sw-dots) {
  display: inline-flex;
  gap: 2px;
}
.scene-editor :deep(.sw-dot) {
  width: 4px;
  height: 4px;
  border-radius: var(--radius-pill);
  background: currentColor;
  animation: sw-type 1.2s ease-in-out infinite;
}
.scene-editor :deep(.sw-square) {
  display: none;
  width: 7px;
  height: 7px;
  border-radius: 1px;
  background: currentColor;
}
.scene-editor :deep(.sw-stop:hover .sw-dots) {
  display: none;
}
.scene-editor :deep(.sw-stop:hover .sw-square) {
  display: block;
}
/* The draft's caret pauses: two bars, not a square. */
.scene-editor :deep(.sw-pause .sw-square) {
  width: 7px;
  border-radius: 0;
  background: linear-gradient(
    to right,
    currentColor 0 2px,
    transparent 2px 5px,
    currentColor 5px 7px
  );
}
/* Once it landed: the struck words fade away and the new ones stay highlighted, brighter at first,
   until the writer's next keystroke or for ten seconds, fading out at the end (hover them for what
   they read before). No rule in the margin: that is the chat card's. */
.scene-editor :deep(.sw-gone) {
  color: var(--ink-faint);
  text-decoration: line-through;
  text-decoration-color: var(--ink-faint);
  white-space: pre-wrap;
  animation: sw-gone 700ms ease-in forwards;
}
.scene-editor :deep(.sw-text) {
  background: color-mix(in srgb, var(--ai) 14%, transparent);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  border-radius: 2px;
  /* Words to write in like any others: the I-beam stays over them (hover shows the card). */
  cursor: text;
  animation: sw-mark 10s linear both;
}
/* An outside agent's caret and words, in its maker's colour (AgentFace's data-agent tones): its
   words stay marked a few seconds after they land (editor AGENT_MARK_MS), then fade. */
.scene-editor :deep(.sw-live[data-agent]) {
  background: color-mix(in srgb, var(--agent) 14%, transparent);
}
.scene-editor :deep(.sw-live.sw-page[data-agent]) {
  background: none;
}
.scene-editor :deep(.sw-page[data-agent] .sw-run) {
  background: color-mix(in srgb, var(--agent) 14%, transparent);
}
.scene-editor :deep(.sw-live[data-agent] .sw-caret),
.scene-editor :deep(.sw-live[data-agent] .sw-flag) {
  background: var(--agent);
  color: var(--on-agent);
}
.scene-editor :deep(.sw-live[data-agent] .sw-stop) {
  cursor: default;
}
.scene-editor :deep(.sw-live[data-agent] .sw-stop:hover .sw-dots) {
  display: inline-flex;
}
.scene-editor :deep(.sw-live[data-agent] .sw-stop:hover .sw-square) {
  display: none;
}
.scene-editor :deep(.sw-text.sw-by) {
  background: color-mix(in srgb, var(--agent) 16%, transparent);
  animation: none;
  transition: background-color 1.6s ease-in;
}
.scene-editor :deep(.sw-text.sw-by.sw-read) {
  background-color: transparent;
}
/* Faded: hovering still finds them, for what they replaced and Undo. */
.scene-editor :deep(.sw-text.sw-by.sw-read:hover) {
  background-color: color-mix(in srgb, var(--agent) 10%, transparent);
  transition-delay: 0s;
  transition-duration: 0.15s;
}
@keyframes sw-gone {
  to {
    opacity: 0;
    filter: blur(2px);
  }
}
@keyframes sw-mark {
  0%,
  14% {
    background-color: var(--ai-soft);
  }
  26%,
  93% {
    background-color: color-mix(in srgb, var(--ai) 14%, transparent);
  }
  100% {
    background-color: transparent;
  }
}
@keyframes sw-type {
  0%,
  60%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }
  30% {
    opacity: 1;
    transform: translateY(-2px);
  }
}
@keyframes sw-blink {
  50% {
    opacity: 0.25;
  }
}
@media (prefers-reduced-motion: reduce) {
  .scene-editor :deep(.sw-new),
  .scene-editor :deep(.sw-dot),
  .scene-editor :deep(.sw-caret),
  .scene-editor :deep(.sw-text) {
    animation: none;
  }
  .scene-editor :deep(.sw-gone) {
    animation-duration: 0s;
  }
}
.shiro-bar .fmt {
  width: 30px;
  padding: 0;
  justify-content: center;
}
.shiro-bar .fmt[aria-pressed='true'] {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.link-pop,
.link-card {
  position: fixed;
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  max-width: min(420px, calc(100 * var(--vw) - 32px));
}
.link-field {
  width: 240px;
  max-width: calc(50 * var(--vw));
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
}
.ruby-pop {
  flex-wrap: wrap;
  max-width: 340px;
}
.ruby-field {
  width: 160px;
}
.ruby-offers {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex-basis: 100%;
}
.ja-sign {
  font: var(--type-ui-caption);
  line-height: 1;
}
.ja-sign.dotted {
  text-emphasis: filled sesame;
  text-emphasis-position: over right;
  padding-top: 5px;
}
.link-href {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* Off touch: the change's words, then its ✓ ✕, under the change's end (docs/review). */
.link-pop.suggestion-pop {
  padding: 3px 3px 3px 10px;
  gap: 8px;
}
.suggestion-actions {
  display: flex;
  gap: 6px;
  flex: none;
}
/* On a touch screen: a bar along the bottom, above the keyboard and its row of writing keys, the
   suggestion's words on top and Accept and Reject under them, each a thumb wide. */
.link-pop.suggestion-sheet {
  left: 12px;
  right: 12px;
  top: auto;
  bottom: calc(12px + max(var(--keyboard-inset, 0px), env(safe-area-inset-bottom, 0px)));
  max-width: none;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
  padding: 12px;
}
.suggestion-sheet .suggestion-what {
  max-width: none;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  white-space: normal;
}
:global(html.keyboard-open) .link-pop.suggestion-sheet {
  bottom: calc(var(--keyboard-inset, 0px) + var(--dock-height, 0px) + 12px);
}
.suggestion-sheet .suggestion-actions > .shiro-button {
  flex: 1;
  justify-content: center;
  height: var(--touch-target);
}
.scene-editor.dim :deep(.manuscript .dim-out) {
  opacity: 0.3;
  transition: opacity 0.2s;
}
.scene-editor :deep(.manuscript mark.highlight) {
  background: color-mix(in srgb, var(--label-ochre) 35%, transparent);
  color: inherit;
  border-radius: 2px;
}
.scene-editor :deep(.manuscript mark.highlight[data-color='green']) {
  background: color-mix(in srgb, var(--label-moss) 30%, transparent);
}
.scene-editor :deep(.manuscript mark.highlight[data-color='blue']) {
  background: color-mix(in srgb, var(--label-indigo) 26%, transparent);
}
.scene-editor :deep(.manuscript mark.highlight[data-color='red']) {
  background: color-mix(in srgb, var(--label-vermilion) 26%, transparent);
}
.scene-editor :deep(.manuscript mark.highlight[data-color='purple']) {
  background: color-mix(in srgb, var(--label-plum) 28%, transparent);
}
.shiro-bar .swatch {
  width: 18px;
  height: 18px;
  min-width: 0;
  padding: 0;
  margin: 0 3px;
  border: 1px solid var(--line-control);
  border-radius: 50%;
}
.shiro-bar.docked > .swatch {
  width: 28px;
  min-width: 28px;
  height: 28px;
  margin: 0 8px;
  padding: 0;
}
.shiro-bar .swatch[data-color='yellow'] {
  background: color-mix(in srgb, var(--label-ochre) 55%, transparent);
}
.shiro-bar .swatch[data-color='green'] {
  background: color-mix(in srgb, var(--label-moss) 50%, transparent);
}
.shiro-bar .swatch[data-color='blue'] {
  background: color-mix(in srgb, var(--label-indigo) 45%, transparent);
}
.shiro-bar .swatch[data-color='red'] {
  background: color-mix(in srgb, var(--label-vermilion) 45%, transparent);
}
.shiro-bar .swatch[data-color='purple'] {
  background: color-mix(in srgb, var(--label-plum) 45%, transparent);
}
.scene-editor :deep(.manuscript li[data-task]) {
  list-style: none;
  position: relative;
}
.scene-editor :deep(.manuscript li[data-task])::before {
  content: '';
  position: absolute;
  left: -1.5em;
  top: 0.35em;
  width: 0.9em;
  height: 0.9em;
  border: 1.5px solid var(--ink-muted);
  border-radius: 3px;
  cursor: pointer;
}
.scene-editor :deep(.manuscript li[data-checked='true'])::before {
  background: var(--ink-muted);
  box-shadow: inset 0 0 0 2px var(--sheet);
}
.scene-editor :deep(.manuscript li[data-checked='true'] > p) {
  text-decoration: line-through;
  color: var(--ink-muted);
}
/*
 * The whole book in one view: scenes far from the screen are not laid out or painted until they
 * come near (their last size is kept), so a novel opens and scrolls quickly.
 */
.scene-editor.continuous :deep(.scene-section) {
  content-visibility: auto;
  contain-intrinsic-size: auto 1200px;
}
.scene-editor :deep(ins.critic-add) {
  text-decoration: underline 2px color-mix(in srgb, var(--label-moss) 70%, transparent);
  text-underline-offset: 4px;
  background: color-mix(in srgb, var(--label-moss) 12%, transparent);
  cursor: pointer;
}
.scene-editor :deep(del.critic-del) {
  text-decoration: line-through 1.5px var(--label-vermilion);
  color: var(--ink-muted);
  cursor: pointer;
}
.scene-editor :deep(mark.critic-highlight) {
  background: color-mix(in srgb, var(--label-ochre) 25%, transparent);
  color: inherit;
  cursor: pointer;
}
.scene-editor :deep(.critic-comment) {
  display: inline-block;
  margin: 0 2px;
  font-size: 0.7em;
  vertical-align: super;
  color: var(--label-ochre);
  cursor: pointer;
}
.scene-editor :deep(.tk-marker) {
  border-radius: 2px;
  background: color-mix(in srgb, var(--label-plum) 22%, transparent);
  outline: 1px dashed color-mix(in srgb, var(--label-plum) 60%, transparent);
}
/*
 * Japanese: a Japanese face for every sign (dashes and ellipses from a Latin one sit low and
 * short), lines set edge to edge, and the strict line-break rules. A paragraph's indent is a
 * full-width space in the text, so none is drawn.
 */
/* Vowel signs stand above and below the letters: the line gives them room. */
.scene-editor.hindi :deep(.manuscript) {
  font-family: var(--manuscript-hindi);
}
.scene-editor.hindi :deep(.manuscript p) {
  line-height: calc(var(--manuscript-leading, 1.65) + 0.15);
}
.scene-editor.japanese :deep(.manuscript) {
  font-family: var(--manuscript-japanese);
  font-size-adjust: none;
  line-height: var(--manuscript-leading-japanese, 1.8);
  text-align: justify;
  line-break: strict;
  hyphens: none;
  font-variant-ligatures: normal;
}
.scene-editor.japanese.indented :deep(.manuscript p + p) {
  text-indent: 0;
}
.scene-editor :deep(rt) {
  font-size: 0.5em;
  line-height: 1;
  letter-spacing: 0;
  text-align: center;
  user-select: none;
}
.scene-editor :deep([data-dots]) {
  text-emphasis: filled sesame;
  text-emphasis-position: over right;
}
/*
 * Lines down the page, right to left: the text is a strip as tall as its line, scrolled sideways.
 * The line's length is counted in characters, as page width sets it, or what the window has.
 */
.scene-editor.vertical :deep(.manuscript) {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  box-sizing: border-box;
  width: 100%;
  height: min(
    calc(var(--manuscript-chars, 40) * 1em + 28px),
    calc(100 * var(--vh) - var(--vertical-around, 256px))
  );
  min-height: 0;
  padding: 14px 6px 14px 40%;
  overflow: auto hidden;
  overscroll-behavior-x: contain;
}
.scene-editor.vertical :deep(.manuscript p) {
  margin: 0;
}
.scene-editor.vertical :deep(.manuscript p.is-editor-empty:first-child:not(.shiro-prompt))::before {
  width: 0;
  height: auto;
}
/* A title starts below the text's first line, as in print, its figures and letters standing up. */
.scene-editor.vertical :deep(:is(.scene-heading, .break-title)) {
  width: auto;
  height: 100%;
  margin: 0;
  font-family: var(--manuscript-japanese);
  text-orientation: upright;
  letter-spacing: 0.08em;
  text-align: start;
}
.scene-editor.vertical :deep(.scene-head) {
  margin: 0 0 0 28px;
  padding: 2em 0 0;
}
.scene-editor.vertical :deep(.chapter-break) {
  align-items: flex-start;
  margin: 0 0 0 48px;
  padding: 3em 0 0;
}
.scene-editor.vertical :deep(.chapter-break)::after {
  display: none;
}
.scene-editor.vertical :deep(.tcy) {
  text-combine-upright: all;
}
.scene-editor.vertical :deep(.manuscript :is(h1, h2, h3)) {
  margin: 0 20px 0 28px;
}
.scene-editor.vertical :deep(.manuscript blockquote) {
  margin: 0 0 0 16px;
  padding: 2em 0 0;
  font-style: normal;
}
.scene-editor.vertical :deep(.manuscript :is(ul, ol)) {
  margin: 0 0 0 16px;
  padding: 1.5em 0 0;
}
.scene-editor.vertical :deep(.manuscript hr) {
  margin: 0 24px;
  width: auto;
  height: 100%;
}
.scene-editor.vertical.continuous :deep(.scene-section) {
  min-height: 0;
  padding: 0 0 0 48px;
}
/* A script or a table keeps its lines across. */
.scene-editor.vertical :deep(:is(.script-scene, .tableWrapper)) {
  writing-mode: horizontal-tb;
  width: 640px;
  max-width: 100%;
  overflow-y: auto;
}
/* WebKit needs the vertical forms of 、。ー（） asked for. */
@supports (-webkit-hyphens: none) {
  .scene-editor.vertical :deep(.manuscript) {
    font-feature-settings: 'vert' 1;
  }
}
.scene-editor :deep(.scene-section.read-only) {
  color: var(--ink-muted);
}
.scene-editor :deep(.other-lang) {
  text-decoration: underline dotted 1px var(--ink-faint);
  text-underline-offset: 5px;
}
</style>
