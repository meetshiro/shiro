import {
  READER_SIZES,
  READER_THEMES,
  READERS,
  type ProseRule,
  type ReaderId,
  type ReaderSize,
  type ReaderTheme,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, inject, ref, watch } from 'vue'
import { BackendKey } from '../backend/types'
import type { AuthorKind, PaidPlan } from '@shiro/core'
import type { HindiKeys } from '@shiro/editor'
import { FOCUS_FONTS, type FocusFont } from '@shiro/core/focus'
import { LOCALES, type Locale } from '../i18n/locale'
import { inClaude } from '../platform'
import { stillMotion } from '../motion'
import { merge, stampNow, type Stamps, type SyncedField } from './windowSync'

/** An entry or a board opened in World (its tab key), and when. */
export interface WorldVisit {
  key: string
  at: number
}
const WORLD_RECENT_KEPT = 12

/**
 * What the project's find and replace starts with when another search hands it over (Cmd+K, the
 * find bar): the words, the options, and where to look (the whole manuscript, everything, or one
 * scene or note).
 */
export interface ReplaceStart {
  query: string
  replacement?: string
  caseSensitive?: boolean
  wholeWord?: boolean
  regex?: boolean
  scope?: 'manuscript' | 'all' | { doc: string }
}

export type ThemeChoice = 'paper' | 'ink' | 'system'
/** Reading variants over either theme, from `color.variants` in tokens.json. */
export type ContrastChoice = 'standard' | 'high'
export const TINTS = ['none', 'cream', 'peach', 'mint', 'blue', 'sepia', 'evening'] as const
export type TintChoice = (typeof TINTS)[number]

/** How big menus, sidebars and the drawer are, in percent; the manuscript keeps its own size. */
export const UI_SCALES = [90, 100, 110, 125] as const
export type UiScale = (typeof UI_SCALES)[number]
export type MotionChoice = 'system' | 'reduce'
/**
 * Which side of the window the rail sits on. Auto puts it on the right inside Claude's browser,
 * where the conversation is on the left, and on the left everywhere else.
 */
export const RAIL_SIDES = ['auto', 'left', 'right'] as const
export type RailSide = (typeof RAIL_SIDES)[number]
/** Ink's ground: the soft near-black, or true black for OLED screens and dark rooms. */
export type InkDepth = 'soft' | 'black'

/**
 * A font the manuscript can be set in: one of the standard set (the same as Focus's), or one the
 * writer added on this device (`own:<id>`, see fonts/own.ts).
 */
export type EditorFont = FocusFont | `own:${string}`
export function isEditorFont(v: unknown): v is EditorFont {
  return (
    typeof v === 'string' &&
    ((FOCUS_FONTS as readonly string[]).includes(v) || (v.startsWith('own:') && v.length > 4))
  )
}

const KEY = 'shiro.ui'

/** How the manuscript looks and behaves in Write, on this device. */
export interface EditorPrefs {
  /** The manuscript's font while writing (Write and Suggest). */
  font: EditorFont
  /** The font in Revise and Read, so the text looks new when it is read back; '' keeps `font`. */
  reviseFont: EditorFont | ''
  /** Manuscript size in px, 16 to 26 (handoff: default 20). */
  size: number
  leading: 'tight' | 'normal' | 'loose'
  width: 'narrow' | 'normal' | 'wide'
  paragraphs: 'spaced' | 'indented'
  letterSpacing: 'normal' | 'wide' | 'wider'
  wordSpacing: 'normal' | 'wide' | 'wider'
  /** A band behind the line the caret is on, for keeping one's place. */
  ruler: boolean
  typography: boolean
  dashes: boolean
  spellcheck: boolean
  /** Grammar and style underlines, from the project's checker plugins. */
  grammar: boolean
  /** In Focus: keep the line being written at mid-height. */
  typewriter: boolean
  /** In Focus: fade every paragraph but the one being written. */
  dim: boolean
  /** Typewriter and dimming outside Focus too: in the scene and the continuous view. */
  focusAnywhere: boolean
  /** What dimming keeps at full strength: the paragraph or the sentence being written. */
  dimBy: 'paragraph' | 'sentence'
  /** Where typewriter scrolling keeps the line being written. */
  typewriterAt: 'top' | 'middle' | 'bottom'
  /** Fix quotes, dashes and French spaces in pasted text too. */
  pasteTypography: boolean
  /** In verse, letters and tables, Tab indents or moves on, even with Shiro's text showing. */
  tabIndents: boolean
  /** The system's own spellchecker and autocorrect in the text, beside Shiro's. */
  systemSpellcheck: boolean
  /** Right-click on a word opens the thesaurus (synonyms, opposites, definitions). */
  thesaurusMenu: boolean
  /** Offer Continue after a pause at the end of a scene. Mod-J and the slash menu stay. */
  continueHint: boolean
  /** A quiet line under the text: words in the scene, the selection, the chapter and the book. */
  liveCount: boolean
  /** What that line counts; a click on it steps to the next. */
  countShows: CountUnit
  /** Common slips, sentence capitals and TWo CApitals put right as words are finished. */
  autocorrect: boolean
  /** The writer's text replacements, one per line: `abbreviation = what it stands for`. */
  replacements: string
  /** How Write opens the manuscript, unless a book chooses for itself (see `useWriteView`). */
  view: 'scene' | 'book'
  /** The writer chose `view` in Settings; until then Write opens on the whole book. */
  viewChosen: boolean
  /** The chapter outline beside the text: a line per scene, or a tree of named chapters and scenes. */
  outline: 'lines' | 'tree'
  /** Ask Shiro's text (replies and your messages): its font, '' for Write's. World's notes follow Write. */
  chatFont: EditorFont | ''
  /** Ask Shiro's text size in px, 13 to 20. */
  chatSize: number
  chatLeading: 'tight' | 'normal' | 'loose'
  /** Japanese books: lines down the page, from right to left. */
  vertical: boolean
  /** Japanese books: Return starts the next paragraph with a full-width space. */
  indentJapanese: boolean
  /** Hindi books: how the keyboard writes Hindi, or `off` for the device's own. */
  hindiKeys: HindiKeys
}

/**
 * What the line under the text can count, in the order a click steps through them: the scene's
 * words, then the whole book's words and characters (2026-12-04), then the rest.
 */
export const COUNT_UNITS = [
  'words',
  'bookWords',
  'bookCharacters',
  'characters',
  'charactersNoSpaces',
  'reading',
  'pages',
  'genko',
  'bookGenko',
  'none',
] as const
export type CountUnit = (typeof COUNT_UNITS)[number]
/** Outside Japanese, the sheets of 400 characters have no use. */
export const WESTERN_UNITS = COUNT_UNITS.filter((u) => u !== 'genko' && u !== 'bookGenko')
/** Japanese is written without spaces, so it counts characters and manuscript sheets, not words. */
export const JAPANESE_UNITS = [
  'charactersNoSpaces',
  'bookCharacters',
  'genko',
  'bookGenko',
  'reading',
  'none',
] as const satisfies readonly CountUnit[]

/** A phone-sized screen, where the app's panels open as sheets over everything (AppShell). */
const small = () => typeof matchMedia === 'function' && matchMedia('(max-width: 699px)').matches

/** Phones and tablets expect their own autocorrect and predictive fixes. */
const touch = () =>
  typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches

/** Where a new book's title page was on Home, for Write to grow out of. */
export interface Arrival {
  project: string
  page: DOMRect
  title: DOMRect
  rule: DOMRect
  at: number
}

/**
 * Write opens on the whole book unless the writer chose one scene at a time. The chapter as one
 * text is gone: a writer who chose it gets the whole book.
 */
function withView(e: EditorPrefs): EditorPrefs {
  return e.viewChosen && e.view !== ('chapter' as string) ? e : { ...e, view: 'book' }
}

export const EDITOR_DEFAULTS: EditorPrefs = {
  font: 'literata',
  reviseFont: '',
  size: 19,
  leading: 'normal',
  width: 'normal',
  paragraphs: 'spaced',
  letterSpacing: 'normal',
  wordSpacing: 'normal',
  ruler: false,
  typography: true,
  dashes: true,
  spellcheck: true,
  grammar: true,
  typewriter: false,
  dim: false,
  focusAnywhere: false,
  dimBy: 'paragraph',
  typewriterAt: 'middle',
  pasteTypography: false,
  tabIndents: true,
  systemSpellcheck: touch(),
  thesaurusMenu: true,
  continueHint: true,
  liveCount: true,
  countShows: 'words',
  autocorrect: false,
  replacements: '',
  view: 'book',
  viewChosen: false,
  outline: 'lines',
  chatFont: 'sans',
  chatSize: 14,
  chatLeading: 'normal',
  vertical: false,
  indentJapanese: true,
  hindiKeys: 'off',
}
export const MANUSCRIPT_SIZES = { min: 16, max: 26 } as const
export const CHAT_SIZES = { min: 13, max: 20 } as const

/** Where the account menu's text card sets text: Write (World's notes follow it) or the chat. */
export type TextPlace = 'page' | 'chat'
/** The settings the text card shows for each place, which its Reset puts back. */
export const TEXT_LOOK: Record<TextPlace, (keyof EditorPrefs)[]> = {
  page: ['font', 'reviseFont', 'size', 'leading', 'width', 'vertical'],
  chat: ['chatFont', 'chatSize', 'chatLeading'],
}
const LEADINGS = ['tight', 'normal', 'loose']

/** The prose report in Write, on this device: which checks show. */
export interface ProsePrefs {
  show: ProseRule[]
}

/** Hemingway's set: hard sentences, adverbs, the passive, plainer words and weakeners. */
export const PROSE_PREF_DEFAULTS: ProsePrefs = {
  show: ['veryHard', 'hard', 'adverb', 'passive', 'simpler', 'filler'],
}

/** Read aloud on this device: voices are installed per device, so they are not in the project. */
export interface SpeechPrefs {
  /**
   * The voice for each book language, by its code (`en`, `es`); null or missing takes the
   * system's default.
   */
  voices: Record<string, string | null>
  /** Languages the writer added in Settings before any book uses them. */
  langs: string[]
  rate: number
  /** Highlight the word being read, not only the sentence. */
  words: boolean
  /** Scroll to keep the words being read in view. */
  follow: boolean
  /** In the chat, read Shiro's reply aloud when the writer spoke their message. */
  replies: boolean
  /** Read each footnote after the sentence that calls it. */
  notes: boolean
}

export const SPEECH_DEFAULTS: SpeechPrefs = {
  voices: {},
  langs: [],
  rate: 1,
  words: true,
  follow: true,
  replies: true,
  notes: false,
}
export const SPEECH_RATES = [0.75, 1, 1.25, 1.5, 2] as const

/** Dictation on this device: the recogniser and speech model are per device, like voices. */
export interface DictationPrefs {
  /** `auto` takes Whisper when a model is installed, else the device's own recogniser. */
  engine: 'auto' | 'whisper' | 'system'
  /** The Whisper file to listen with (desktop). */
  model: string | null
  /** "Comma", "new paragraph", "scratch that" do what they say. */
  commands: boolean
}

export const DICTATION_DEFAULTS: DictationPrefs = { engine: 'auto', model: null, commands: true }

/**
 * The tabs of the panel of what the sheet shows, past its first, which is none of these. Prose and
 * Authorship mark up the text while theirs is open.
 */
/** The tabs of the panel on a World or Research entry. */
/** A part of an entry's panel; none is the entry's own page. */
export type EntryTab = 'scenes' | 'links' | 'changes' | 'checks' | 'shiro' | 'comments' | null

export type SceneSection =
  | 'findings'
  | 'versions'
  | 'notes'
  | 'comments'
  | 'pass'
  | 'markers'
  | 'stash'
  | 'alternatives'
  | 'prose'
  | 'authorship'
  | 'plugin'
  // The book's own parts (Write's panel on the whole book).
  | 'structure'
  | 'checks'
  | 'cast'
  | 'readers'

/** A version of a scene shown in Write's text (Versions, in the panel). */
export interface VersionPreview {
  scene: string
  /** Which version: `snapshot:<path>` or `cloud:<id>`. */
  key: string
  label: string
  text: string
}

/** The authorship record on this device: recording it, and who wrote what over the text. */
export interface AuthorshipPrefs {
  record: boolean
  /** One origin brought forward in the overlay, the others faded. */
  focus: AuthorKind | null
  /**
   * Cloud books: recent edits underlined in their author's colour (docs/coediting/README.md),
   * the co-authors' only, or everyone's with the writer's own. On this device only.
   */
  whoWrote: WhoWrote
}

export type WhoWrote = 'off' | 'others' | 'everyone'

export const AUTHORSHIP_DEFAULTS: AuthorshipPrefs = {
  record: true,
  focus: null,
  whoWrote: 'off',
}

/** Revision colours on this device: how much shows, in Revise and outside it. */
export interface RevisionPrefs {
  /** Every pass's colours, only the active pass's, or none (never deleted). */
  show: 'all' | 'current' | 'hidden'
  /** Deleted text shows struck through. */
  deletions: boolean
  /** Colours show outside Revise too (Draft and Read). */
  outside: boolean
  /** The Passes panel's "How a pass works" card shows (until the writer hides it). */
  howPass: boolean
}

export const REVISION_DEFAULTS: RevisionPrefs = {
  show: 'all',
  deletions: true,
  outside: false,
  howPass: true,
}

/**
 * What the pane beside the text in Write shows: a scene or a note, a World or Research entry (a
 * source is one), or a file from a media board (a PDF, an image, a clip, a recording).
 */
export type Beside =
  | { kind: 'doc'; id: string }
  | { kind: 'entry'; id: string }
  | { kind: 'media'; board: string; item: string }
  /** A Source's PDF, with its highlights; `page` to open at, `at` so the same page can be asked again. */
  | { kind: 'pdf'; entry: string; page?: number; at?: number }
  | { kind: 'clip'; entry: string; at?: number }
  /** One of a scene's alternatives that is not in the book (docs/alternatives/README.md). */
  | {
      kind: 'alternative'
      scene: string
      alternative: string
      /** Shown as what it changes from the one in the book, not to write in (Compare). */
      compare?: boolean
    }

/**
 * The tab last shown in Write and in World (or Research), per project: the rail opens it again.
 * Tabs are keys: a scene or note's id, `entry:<id>`, `board:<id>` or `view:<map|style|…>`.
 */
export type LastTab = Partial<Record<'write' | 'world', string>>

export const BESIDE_WIDTH = { min: 280, max: 900, default: 380 } as const
/** The Shiro panel's width in px, dragged from its left edge (default is `--assistant-width`). */
export const SHIRO_WIDTH = { min: 320, max: 720, default: 352 } as const
/**
 * The other panels the writer can widen or narrow from their edge (ResizeGrip), in px, remembered
 * on this device: the drawer beside the sheet (scene, project or entry details), Write's outline in
 * each of its views, World's (or Research's) outline, and the width of the Board's columns.
 */
export const PANEL_WIDTHS = {
  drawer: { min: 280, max: 560, default: 320 },
  outline: { min: 120, max: 320, default: 170 },
  outlineTree: { min: 180, max: 420, default: 216 },
  worldNav: { min: 180, max: 420, default: 216 },
  publishNav: { min: 180, max: 420, default: 216 },
  /** Every chapter column on the Board's cards, dragged from any column's right edge. */
  boardColumn: { min: 200, max: 480, default: 272 },
} as const
export type PanelId = keyof typeof PANEL_WIDTHS

/** The ebook preview in Publish: the device, its reading theme and text size. */
export interface ReaderPrefs {
  device: ReaderId
  theme: ReaderTheme
  size: ReaderSize
}
export const READER_DEFAULTS: ReaderPrefs = {
  device: 'kindle-paperwhite',
  theme: 'light',
  size: 'medium',
}

interface Saved {
  theme?: ThemeChoice
  contrast?: ContrastChoice
  tint?: TintChoice
  uiScale?: UiScale
  motion?: MotionChoice
  railSide?: RailSide
  inkDepth?: InkDepth
  /** In Ink, the manuscript stays a paper page. */
  paperPage?: boolean
  locale?: Locale
  /**
   * The book template of the writer's that Blank book starts from (docs/templates/README.md,
   * “The library”), by id; absent for an empty book.
   */
  defaultTemplate?: string
  shiroOpen?: boolean
  /** The same, chosen on a tablet, where it starts closed. */
  shiroOpenTouch?: boolean
  scenePage?: boolean
  /** The Board's drawer of the whole project, with no card picked. */
  boardPage?: boolean
  sceneSection?: SceneSection | null
  editor?: Partial<EditorPrefs>
  /** Before panes: the note pinned beside the scene, per project. */
  pinned?: Record<string, string>
  beside?: Record<string, Beside>
  besideWidth?: number
  shiroWidth?: number
  widths?: Partial<Record<PanelId, number>>
  tabs?: Record<string, string[]>
  lastTab?: Record<string, LastTab>
  /** The entries and boards last opened in World, per project, the latest first. */
  worldRecent?: Record<string, WorldVisit[]>
  /** The groups of a scene's details folded away, per project. */
  folded?: Record<string, string[]>
  /** When each project's tabs, pane, last tabs and recent entries last changed, and in which window. */
  stamps?: Stamps
  speech?: Partial<SpeechPrefs>
  dictation?: Partial<DictationPrefs>
  reader?: Partial<ReaderPrefs>
  authorship?: Partial<AuthorshipPrefs>
  revision?: Partial<RevisionPrefs>
  prose?: Partial<ProsePrefs>
  /** Editor settings stay on this device, not shared with the account's other devices. */
  editorLocal?: boolean
}

/** The panes saved, with a note pinned before panes existed shown as one. */
function besideOf(saved: Saved): Record<string, Beside> {
  const out: Record<string, Beside> = {}
  for (const [project, id] of Object.entries(saved.pinned ?? {})) out[project] = { kind: 'doc', id }
  return { ...out, ...saved.beside }
}

/** Settings that belong to one device, never shared with the account. */
const DEVICE_ONLY = new Set<keyof EditorPrefs>(['systemSpellcheck'])

/** The editor settings shared with the account. */
function sharedEditor(e: EditorPrefs): Record<string, string | number | boolean> {
  return Object.fromEntries(
    Object.entries(e).filter(([k]) => !DEVICE_ONLY.has(k as keyof EditorPrefs)),
  ) as Record<string, string | number | boolean>
}

/** The account's editor settings, only the ones Shiro knows and of the right kind. */
export function editorFrom(raw: Record<string, unknown>): Partial<EditorPrefs> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw)) {
    const d = EDITOR_DEFAULTS[k as keyof EditorPrefs]
    if (d === undefined || DEVICE_ONLY.has(k as keyof EditorPrefs) || typeof v !== typeof d)
      continue
    if (k === 'size' && (Number(v) < MANUSCRIPT_SIZES.min || Number(v) > MANUSCRIPT_SIZES.max))
      continue
    if (k === 'view' && !['scene', 'chapter', 'book'].includes(v as string)) continue
    // The chapter as one text is gone: it reads as the whole book.
    if (k === 'view' && v === 'chapter') {
      out[k] = 'book'
      continue
    }
    if (k === 'countShows' && !(COUNT_UNITS as readonly string[]).includes(v as string)) continue
    if (k === 'font' && !isEditorFont(v)) continue
    if (k === 'reviseFont' && v !== '' && !isEditorFont(v)) continue
    if (k === 'chatFont' && v !== '' && !isEditorFont(v)) continue
    if (k === 'chatSize' && (Number(v) < CHAT_SIZES.min || Number(v) > CHAT_SIZES.max)) continue
    if ((k === 'leading' || k === 'chatLeading') && !LEADINGS.includes(v as string)) continue
    out[k] = v
  }
  // A view saved before the whole book became the default was never chosen: it gives way to it.
  if (raw.viewChosen !== true) delete out.view
  return out as Partial<EditorPrefs>
}

/** A font Shiro no longer has, or never had, gives way to the default. */
function fontsOf(e: EditorPrefs): EditorPrefs {
  return {
    ...e,
    font: isEditorFont(e.font) ? e.font : EDITOR_DEFAULTS.font,
    reviseFont: e.reviseFont === '' || isEditorFont(e.reviseFont) ? e.reviseFont : '',
    chatFont: e.chatFont === '' || isEditorFont(e.chatFont) ? e.chatFont : EDITOR_DEFAULTS.chatFont,
  }
}

/** Saved choices, with any device, theme or size Shiro no longer has set back to the default. */
function readerOf(saved: Partial<ReaderPrefs> = {}): ReaderPrefs {
  const pick = <T>(list: readonly T[], v: T | undefined, d: T) =>
    v !== undefined && list.includes(v) ? v : d
  return {
    device: pick(READERS, saved.device, READER_DEFAULTS.device),
    theme: pick(READER_THEMES, saved.theme, READER_DEFAULTS.theme),
    size: pick(READER_SIZES, saved.size, READER_DEFAULTS.size),
  }
}

function load(): Saved {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
  } catch {
    return {}
  }
}

/** The interface language saved on this device, known before the app is built. */
export const savedLocale = (): Locale | undefined => {
  const l = load().locale
  return LOCALES.includes(l as Locale) ? (l as Locale) : undefined
}

/**
 * Interface preferences for this device: theme, contrast and tint, language, the editor, whether the Shiro panel is
 * open, Focus.
 */
export const useUiStore = defineStore('ui', () => {
  const saved = load()
  const theme = ref<ThemeChoice>(saved.theme ?? 'system')
  const contrast = ref<ContrastChoice>(saved.contrast ?? 'standard')
  const tint = ref<TintChoice>(saved.tint ?? 'none')
  const uiScale = ref<UiScale>(
    (UI_SCALES as readonly number[]).includes(saved.uiScale ?? 0) ? saved.uiScale! : 100,
  )
  const motion = ref<MotionChoice>(saved.motion === 'reduce' ? 'reduce' : 'system')
  const railSide = ref<RailSide>(
    (RAIL_SIDES as readonly string[]).includes(saved.railSide ?? '') ? saved.railSide! : 'auto',
  )
  /** The side the rail is on now, Auto resolved. */
  const railRight = computed(
    () => railSide.value === 'right' || (railSide.value === 'auto' && inClaude()),
  )
  const inkDepth = ref<InkDepth>(saved.inkDepth === 'black' ? 'black' : 'soft')
  const paperPage = ref(saved.paperPage === true)
  const locale = ref<Locale | undefined>(saved.locale)
  /** Blank book's template: one of the writer's book templates, by id, or null for an empty book. */
  const defaultTemplate = ref<string | null>(
    typeof saved.defaultTemplate === 'string' && saved.defaultTemplate
      ? saved.defaultTemplate
      : null,
  )
  // D5: the Shiro panel is open on first launch, then remembers the writer's choice. On a phone the
  // panel, the drawer and the Board's drawer are sheets over the whole screen: they start closed.
  const phone = small()
  // On a tablet it would cover half the page: closed until the writer opens it there, and remembered
  // for that device apart from the computer's choice, which was open before anyone chose.
  const tablet = !phone && touch()
  const shiroOpen = ref(
    phone ? false : tablet ? (saved.shiroOpenTouch ?? false) : (saved.shiroOpen ?? true),
  )
  const shiroWidth = ref(
    typeof saved.shiroWidth === 'number' &&
      saved.shiroWidth >= SHIRO_WIDTH.min &&
      saved.shiroWidth <= SHIRO_WIDTH.max
      ? saved.shiroWidth
      : SHIRO_WIDTH.default,
  )
  /** The scene page in Write, inside the sheet, and the one section open on it. */
  const scenePage = ref(!phone && (saved.scenePage ?? false))
  // Here was folded into the details (2026-11): a panel saved on it opens on its findings.
  const sceneSection = ref<SceneSection | null>(
    (saved.sceneSection as string) === 'here' ? 'findings' : (saved.sceneSection ?? null),
  )
  /**
   * On the Board, the same drawer of the whole project when no card is picked: open or not is the
   * Board's own, so a drawer kept open in Write does not narrow the columns.
   */
  const boardPage = ref(!phone && (saved.boardPage ?? false))
  /** Opens the Board's drawer of the whole project on one of its parts, or on its first page. */
  function openBoardSection(s: SceneSection | null) {
    boardPage.value = true
    sceneSection.value = s
  }
  function openSection(s: SceneSection) {
    scenePage.value = true
    sceneSection.value = s
  }
  function toggleSection(s: SceneSection) {
    if (scenePage.value && sceneSection.value === s) sceneSection.value = null
    else openSection(s)
  }
  /** In World and Research, the same panel holds the entry open: the part it shows, or none. */
  const entryTab = ref<EntryTab>(null)
  function openEntryTab(tab: EntryTab) {
    scenePage.value = true
    entryTab.value = tab
  }
  /** Write is on screen, so what belongs to the open text can show. */
  const inWrite = ref(false)
  /**
   * A new book's title page, where it was on Home as Write opens: Write's sheet and the book's
   * title page grow out of it (NewProjectPage → ContinuousView).
   */
  const arrival = ref<Arrival | null>(null)
  /** A new book whose first page is kept quiet: Ask Shiro opens again once it has words. */
  const shiroAfterWords = ref<string | null>(null)
  const editor = ref<EditorPrefs>(withView(fontsOf({ ...EDITOR_DEFAULTS, ...saved.editor })))
  const editorLocal = ref(saved.editorLocal ?? false)
  // Editor settings follow the writer from device to device, as shortcuts do, unless this device
  // keeps its own. What depends on the device itself (its keyboard's autocorrect) stays here.
  const cloud = inject(BackendKey, null)?.cloud ?? null
  let pushTimer: ReturnType<typeof setTimeout> | undefined
  let applying = false
  let pushing = 0
  watch(
    editor,
    (e) => {
      if (!cloud?.signedIn || editorLocal.value || applying) return
      clearTimeout(pushTimer)
      pushTimer = setTimeout(() => {
        pushing++
        void cloud
          .updateAccount({ editor: sharedEditor(e) })
          .catch(() => {})
          .finally(() => pushing--)
      }, 1000)
    },
    { deep: true },
  )
  if (cloud)
    watch(
      () => cloud.state.account?.editor,
      (theirs) => {
        if (!theirs || editorLocal.value || pushing) return
        applying = true
        editor.value = { ...editor.value, ...editorFrom(theirs) }
        applying = false
      },
      { immediate: true },
    )
  /** Notes, in the panel. */
  const notesOpen = computed({
    get: () => scenePage.value && sceneSection.value === 'notes',
    set: (on: boolean) => {
      if (on) openSection('notes')
      else if (sceneSection.value === 'notes') sceneSection.value = null
    },
  })
  /** A folder of notes to unfold and show in the Notes panel, as when its bookmark is opened. */
  const revealNote = ref<string | null>(null)
  /** This window, in the stamps of what it changes (windowSync.ts). */
  const windowId = Math.random().toString(36).slice(2, 10)
  const stamps = ref<Stamps>(saved.stamps ?? {})
  /** Stamps a project's value this window changed, so the other windows take it. */
  function changed(field: SyncedField, project: string) {
    const mine = stamps.value[field] ?? {}
    stamps.value = {
      ...stamps.value,
      [field]: { ...mine, [project]: stampNow(windowId, mine[project]) },
    }
  }
  /** What is pinned beside the text in Write, per project; it stays while scenes change. */
  const beside = ref<Record<string, Beside>>(besideOf(saved))
  function pin(project: string, what: Beside | null) {
    const next = { ...beside.value }
    if (what) next[project] = what
    else delete next[project]
    beside.value = next
    changed('beside', project)
  }
  const besideWidth = ref(saved.besideWidth ?? BESIDE_WIDTH.default)
  /** Only the widths the writer changed are kept: the others follow the defaults. */
  const widths = ref<Partial<Record<PanelId, number>>>(
    Object.fromEntries(
      Object.entries(saved.widths ?? {}).filter(([id, w]) => {
        const r = PANEL_WIDTHS[id as PanelId]
        return r && typeof w === 'number' && w >= r.min && w <= r.max
      }),
    ),
  )
  function panelWidth(id: PanelId): number {
    return widths.value[id] ?? PANEL_WIDTHS[id].default
  }
  function setPanelWidth(id: PanelId, w: number) {
    const r = PANEL_WIDTHS[id]
    const next = { ...widths.value }
    if (w === r.default) delete next[id]
    else next[id] = Math.round(Math.min(r.max, Math.max(r.min, w)))
    widths.value = next
  }
  /**
   * The tabs on the desk above the sheet, per project: scenes and notes, World or Research entries,
   * media boards and World's pages, mixed in one row (see `useDeskTabs`).
   */
  const tabs = ref<Record<string, string[]>>(saved.tabs ?? {})
  function setTabs(project: string, ids: string[]) {
    const now = tabs.value[project] ?? []
    if (now.length === ids.length && now.every((k, i) => k === ids[i])) return
    const next = { ...tabs.value }
    if (ids.length) next[project] = ids
    else delete next[project]
    tabs.value = next
    changed('tabs', project)
  }
  const lastTab = ref<Record<string, LastTab>>(saved.lastTab ?? {})
  function setLastTab(project: string, lens: 'write' | 'world', key: string) {
    if (lastTab.value[project]?.[lens] === key) return
    lastTab.value = { ...lastTab.value, [project]: { ...lastTab.value[project], [lens]: key } }
    changed('lastTab', project)
  }
  const worldRecent = ref<Record<string, WorldVisit[]>>(saved.worldRecent ?? {})
  /** Puts an entry or a board (its tab key) first in World's Recent list, kept to the last few. */
  function visitWorld(project: string, key: string, at = Date.now()) {
    const list = worldRecent.value[project] ?? []
    if (list[0]?.key === key && at - list[0].at < 60_000) return
    const next = [{ key, at }, ...list.filter((v) => v.key !== key)].slice(0, WORLD_RECENT_KEPT)
    worldRecent.value = { ...worldRecent.value, [project]: next }
    changed('worldRecent', project)
  }
  /** The groups of a scene's details the writer folded away, per project (Organise, Story, Writing). */
  const folded = ref<Record<string, string[]>>(saved.folded ?? {})
  function setFolded(project: string, groups: string[]) {
    const next = { ...folded.value }
    if (groups.length) next[project] = groups
    else delete next[project]
    folded.value = next
  }
  const speech = ref<SpeechPrefs>({
    ...SPEECH_DEFAULTS,
    ...saved.speech,
    voices: { ...saved.speech?.voices },
    langs: Array.isArray(saved.speech?.langs)
      ? saved.speech.langs.filter((l): l is string => typeof l === 'string')
      : [],
  })
  const dictation = ref<DictationPrefs>({ ...DICTATION_DEFAULTS, ...saved.dictation })
  const reader = ref<ReaderPrefs>(readerOf(saved.reader))
  const authorship = ref<AuthorshipPrefs>({ ...AUTHORSHIP_DEFAULTS, ...saved.authorship })
  function setAuthorship(patch: Partial<AuthorshipPrefs>) {
    authorship.value = { ...authorship.value, ...patch }
    if (patch.record === false && sceneSection.value === 'authorship') sceneSection.value = null
  }
  const revision = ref<RevisionPrefs>({ ...REVISION_DEFAULTS, ...saved.revision })
  function setRevision(patch: Partial<RevisionPrefs>) {
    revision.value = { ...revision.value, ...patch }
  }
  const prose = ref<ProsePrefs>({ ...PROSE_PREF_DEFAULTS, ...saved.prose })
  function setProse(patch: Partial<ProsePrefs>) {
    prose.value = { ...prose.value, ...patch }
  }
  const focus = ref(false)
  /** Prose or how the text arrived shows over the text while its section is open. */
  const markingProse = computed(
    () => scenePage.value && sceneSection.value === 'prose' && inWrite.value && !focus.value,
  )
  const markingAuthorship = computed(
    () =>
      authorship.value.record &&
      scenePage.value &&
      sceneSection.value === 'authorship' &&
      inWrite.value &&
      !focus.value,
  )
  /** Cmd+K and the project-wide find and replace sheet. */
  const paletteOpen = ref(false)
  /** Letters typed in a project with no field on screen: Cmd+K opens with them already typed. */
  const paletteSeed = ref('')
  /** The account menu over the avatar: shortcuts into You, the theme and the text of each place. */
  const accountMenuOpen = ref(false)
  /**
   * The code dialog: one field for a gift card's code or a deck's, opened from the account menu,
   * and by a gift email's link (`?redeem=`) with the code already in it.
   */
  const redeem = ref<{ code: string } | null>(null)
  /**
   * The plans sheet over the app (pick 2A): Plus, Pro and Max in words of Shiro a month, straight
   * to checkout. `pick`: the plan it opens on.
   */
  const plans = ref<{ pick?: PaidPlan } | null>(null)
  /** The place whose text the account menu's side card sets, if it is out (Cmd+Alt+D, Cmd+K). */
  const textCard = ref<TextPlace | null>(null)
  /** Opens the account menu on one place's text card: Cmd+Alt+D and Cmd+K's way to it. */
  function openText(place: TextPlace) {
    textCard.value = place
    accountMenuOpen.value = true
  }
  const replaceOpen = ref(false)
  /**
   * Versions, in Write's panel: of one scene, or every change to the book (`scene` null). Write
   * answers each ask (`n` tells two asks apart) by showing that level of the panel.
   */
  const historyAsk = ref<{ scene: string | null; n: number } | null>(null)
  /** The last ask answered (its `n`): one asked in one scene on its own waits for the whole book. */
  const historyHeard = ref(0)
  function openHistory(scene: string | null = null) {
    historyAsk.value = { scene, n: (historyAsk.value?.n ?? 0) + 1 }
    openSection('versions')
  }
  /** A version shown in the text in place of the scene, its changes since marked. */
  const versionPreview = ref<VersionPreview | null>(null)
  /** Bumped when a version is kept or restored, so Versions lists it. */
  const versionsChanged = ref(0)
  /** Write's suggesting mode: typing goes in as suggestions to review (this session only). */
  const suggesting = ref(false)
  /** What the project's find and replace starts with, handed over from another search. */
  const replaceStart = ref<ReplaceStart | null>(null)
  function openReplace(start: ReplaceStart) {
    replaceStart.value = { ...start }
    replaceOpen.value = true
  }
  /** Search across projects on Home (docs/search/projects.md): which tab, and the words to start with. */
  const library = ref<{ tab: 'search' | 'unfinished'; query: string } | null>(null)
  function openLibrary(tab: 'search' | 'unfinished' = 'search', query = '') {
    library.value = { tab, query }
  }
  /** Commands from Cmd+K that a lens carries out (new scene, snapshot); `n` makes repeats visible. */
  const command = ref<{ name: string; n: number } | null>(null)
  function run(name: string) {
    command.value = { name, n: (command.value?.n ?? 0) + 1 }
  }
  /**
   * A version asked for from outside Write (the welcome checklist's line): Write opens the naming
   * dialog for its scene once it has one, then clears the ask.
   */
  const versionAsk = ref(false)

  watch(
    [
      theme,
      contrast,
      tint,
      uiScale,
      motion,
      railSide,
      inkDepth,
      paperPage,
      locale,
      defaultTemplate,
      shiroOpen,
      shiroWidth,
      scenePage,
      boardPage,
      sceneSection,
      editor,
      editorLocal,
      speech,
      dictation,
      reader,
      authorship,
      revision,
      prose,
      beside,
      besideWidth,
      widths,
      tabs,
      lastTab,
      worldRecent,
      folded,
      stamps,
    ],
    () => {
      try {
        globalThis.localStorage?.setItem(
          KEY,
          JSON.stringify({
            theme: theme.value,
            contrast: contrast.value,
            tint: tint.value,
            uiScale: uiScale.value,
            motion: motion.value,
            railSide: railSide.value,
            inkDepth: inkDepth.value,
            paperPage: paperPage.value,
            locale: locale.value,
            ...(defaultTemplate.value ? { defaultTemplate: defaultTemplate.value } : {}),
            ...(tablet
              ? { shiroOpenTouch: shiroOpen.value, shiroOpen: saved.shiroOpen }
              : { shiroOpen: shiroOpen.value, shiroOpenTouch: saved.shiroOpenTouch }),
            shiroWidth: shiroWidth.value,
            scenePage: scenePage.value,
            boardPage: boardPage.value,
            // A plugin's panel closes with the app, so nothing opens on it next time.
            sceneSection: sceneSection.value === 'plugin' ? null : sceneSection.value,
            editor: editor.value,
            editorLocal: editorLocal.value,
            speech: speech.value,
            dictation: dictation.value,
            reader: reader.value,
            authorship: authorship.value,
            revision: revision.value,
            prose: prose.value,
            beside: beside.value,
            besideWidth: besideWidth.value,
            widths: widths.value,
            tabs: tabs.value,
            lastTab: lastTab.value,
            worldRecent: worldRecent.value,
            folded: folded.value,
            stamps: stamps.value,
          } satisfies Saved),
        )
      } catch {
        // Storage can be unavailable; preferences then last for the session only.
      }
    },
    { deep: true },
  )
  // Another window of the desktop app saved: take the projects' tabs and panes it changed after this
  // window did (windowSync.ts), so saving here does not write back what it had just changed, and two
  // saves that cross settle instead of trading places for ever.
  globalThis.addEventListener?.('storage', (e: StorageEvent) => {
    if (e.key !== KEY || !e.newValue) return
    let other: Saved
    try {
      other = JSON.parse(e.newValue) as Saved
    } catch {
      return
    }
    const taken = merge(
      {
        beside: beside.value,
        tabs: tabs.value,
        lastTab: lastTab.value,
        worldRecent: worldRecent.value,
      },
      stamps.value,
      { ...other, beside: besideOf(other) },
      other.stamps ?? {},
    )
    if (!taken) return
    const v = taken.values
    if (v.beside) beside.value = v.beside as Record<string, Beside>
    if (v.tabs) tabs.value = v.tabs as Record<string, string[]>
    if (v.lastTab) lastTab.value = v.lastTab as Record<string, LastTab>
    if (v.worldRecent) worldRecent.value = v.worldRecent as Record<string, WorldVisit[]>
    stamps.value = taken.stamps
  })

  function setEditor(patch: Partial<EditorPrefs>) {
    editor.value = { ...editor.value, ...patch }
  }
  function resetEditor() {
    editor.value = { ...EDITOR_DEFAULTS }
  }
  /** Larger or smaller text in one place (⌘+ ⌘−), within the sizes it offers. */
  function stepText(place: TextPlace, dir: 1 | -1) {
    if (place === 'chat') {
      const size = editor.value.chatSize + dir
      setEditor({ chatSize: Math.min(CHAT_SIZES.max, Math.max(CHAT_SIZES.min, size)) })
    } else {
      const size = editor.value.size + dir * 2
      setEditor({ size: Math.min(MANUSCRIPT_SIZES.max, Math.max(MANUSCRIPT_SIZES.min, size)) })
    }
  }
  /** The text size of one place back to its default (⌘0). */
  function resetTextSize(place: TextPlace) {
    const key = place === 'chat' ? 'chatSize' : 'size'
    setEditor({ [key]: EDITOR_DEFAULTS[key] })
  }
  /** Whether a place's text looks other than it does by default (the text card's Reset shows). */
  function textChanged(place: TextPlace): boolean {
    return TEXT_LOOK[place].some((k) => editor.value[k] !== EDITOR_DEFAULTS[k])
  }
  /** A place's text as it is by default: font, size and spacing. */
  function resetText(place: TextPlace) {
    setEditor(Object.fromEntries(TEXT_LOOK[place].map((k) => [k, EDITOR_DEFAULTS[k]])))
  }

  function setSpeech(patch: Partial<SpeechPrefs>) {
    speech.value = { ...speech.value, ...patch }
  }
  function setVoice(lang: string, id: string | null) {
    speech.value = { ...speech.value, voices: { ...speech.value.voices, [lang]: id } }
  }
  /** Adds a language to Read aloud's list, or takes it off again with its voice. */
  function addSpeechLang(lang: string) {
    if (speech.value.langs.includes(lang)) return
    speech.value = { ...speech.value, langs: [...speech.value.langs, lang] }
  }
  function removeSpeechLang(lang: string) {
    const voices = { ...speech.value.voices }
    delete voices[lang]
    speech.value = { ...speech.value, voices, langs: speech.value.langs.filter((l) => l !== lang) }
  }

  function setDictation(patch: Partial<DictationPrefs>) {
    dictation.value = { ...dictation.value, ...patch }
  }
  function setReader(patch: Partial<ReaderPrefs>) {
    reader.value = { ...reader.value, ...patch }
  }

  function toggleShiro() {
    shiroOpen.value = !shiroOpen.value
  }
  /** Set for a moment while focus fades out, before it is off. */
  const leavingFocus = ref(false)
  let leaving: ReturnType<typeof setTimeout> | undefined
  function setFocus(on: boolean) {
    clearTimeout(leaving)
    leavingFocus.value = false
    const calm = stillMotion()
    if (on || !focus.value || calm) {
      focus.value = on
      return
    }
    // The scene and the page fade first, then the app comes back.
    leavingFocus.value = true
    leaving = setTimeout(() => {
      leavingFocus.value = false
      focus.value = false
    }, 280)
  }

  return {
    theme,
    contrast,
    tint,
    uiScale,
    motion,
    railSide,
    railRight,
    inkDepth,
    paperPage,
    accountMenuOpen,
    redeem,
    plans,
    textCard,
    openText,
    locale,
    defaultTemplate,
    markingProse,
    markingAuthorship,
    scenePage,
    boardPage,
    openBoardSection,
    sceneSection,
    openSection,
    toggleSection,
    entryTab,
    openEntryTab,
    inWrite,
    arrival,
    shiroAfterWords,
    shiroOpen,
    shiroWidth,
    editor,
    editorLocal,
    setEditor,
    resetEditor,
    stepText,
    resetTextSize,
    textChanged,
    resetText,
    speech,
    setSpeech,
    setVoice,
    addSpeechLang,
    removeSpeechLang,
    dictation,
    setDictation,
    reader,
    setReader,
    authorship,
    setAuthorship,
    revision,
    setRevision,
    prose,
    setProse,
    notesOpen,
    revealNote,
    beside,
    pin,
    besideWidth,
    widths,
    panelWidth,
    setPanelWidth,
    tabs,
    setTabs,
    lastTab,
    setLastTab,
    worldRecent,
    visitWorld,
    folded,
    setFolded,
    focus,
    leavingFocus,
    paletteOpen,
    paletteSeed,
    replaceOpen,
    historyAsk,
    historyHeard,
    openHistory,
    versionPreview,
    versionsChanged,
    suggesting,
    replaceStart,
    openReplace,
    library,
    openLibrary,
    command,
    run,
    versionAsk,
    toggleShiro,
    setFocus,
  }
})
