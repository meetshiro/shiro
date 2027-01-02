<script setup lang="ts">
import AiButton from '../base/AiButton.vue'
import AiMark from '../base/AiMark.vue'
import CloudLock from '../base/CloudLock.vue'
import {
  addFromTemplate,
  langOf,
  LANGUAGES,
  lengthsAround,
  notebookRoot,
  saveSettingUp,
  setSettingUp,
  writeSetup,
  Vault,
  World,
  type SettingUp,
} from '@shiro/core'
import {
  ALL_SPELLINGS,
  BOOK_FORMATS,
  EXTENSIONS,
  GENRES,
  builtinTemplates,
  defaultExtensions,
  defaultSpelling,
  genreDef,
  genreTemplate,
  isBookTemplate,
  isSpellingOf,
  outlineSize,
  answerList,
  castNames,
  fillNames,
  fillSetupNames,
  setupNames,
  beatCards,
  processNoteTitles,
  readerPromises,
  resolvedPlan,
  templateExtensions,
  templateStructures,
  typeOf,
  type AvailableTemplate,
  type BookFormat,
  type BookSettings,
  type BookTemplate,
  type ExtensionId,
  type Shape,
  type ProjectType,
  type Spelling,
  type TemplateChoice,
  type TemplateIcon,
} from '@shiro/core'
import { unrefElement, usePreferredReducedMotion } from '@vueuse/core'
import {
  ArrowLeft,
  Check,
  ChevronUp,
  Cloud,
  Feather,
  FileDown,
  FileText,
  Laptop,
  NotebookPen,
  NotebookTabs,
} from 'lucide-vue-next'
import {
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { wordsIn } from '../../i18n/messages'
import { useBackend } from '../../backend/types'
import { rememberSettingUp } from '../../settingUpCache'
import { saveUpload } from '../../chatUploads'
import { fileBytes } from '../../composables/useMediaUrl'
import { useAccountStore } from '../../stores/account'
import { useEncryptionStore } from '../../stores/encryption'
import { useTemplatesStore } from '../../stores/templates'
import { useUiStore } from '../../stores/ui'
import { useAiStore } from '../../stores/ai'
import { useSetupName } from '../../composables/useSetups'
import { useSparkDraft } from '../../composables/useSparkDraft'
import { SPARK_TYPE, sparkShape, sparkWhere } from './sparkBook'
import { draftSource } from '../../draftHint'
import { importHandoff } from '../../composables/importHandoff'
import { useWorkspaceStore } from '../../stores/workspace'
import BrandArt from '../base/BrandArt.vue'
import { CLOTH_BY_TONE, LINEN, clothOf, pileStyle } from '../base/bookPile'
import NameDialog from '../base/NameDialog.vue'
import { useEditAsBook } from '../templates/editAsBook'
import TemplateImport from '../templates/TemplateImport.vue'
import TemplateRowMenu from '../templates/TemplateRowMenu.vue'
import { TEMPLATE_ICON_COMPONENTS } from '../templates/templateIcons'
import {
  blankBookTemplate,
  categoryGroups,
  libraryActions,
  useTemplateLibrary,
  type TemplateAction,
} from '../templates/templateLibrary'
import { useNoticesStore } from '../../stores/notices'
import { useTooltip } from '../../composables/useTooltip'
import { useScrollEdges } from '../../composables/useScrollEdges'
import { usePlatform } from '../../platform'
import Tooltip from '../base/Tooltip.vue'
import SetupScreen from './SetupScreen.vue'
import StartSpark from '../start/StartSpark.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import SpellingFlag from '../base/SpellingFlag.vue'
import { setupIconComponent } from '../settings/ai/setupIcons'
import { sourceOf } from '../shell/modelSources'
import SourceIcon from '../shell/SourceIcon.vue'
import { CATEGORIES, type Category, type ModelRef } from '@shiro/ai'
import { stillMotion } from '../../motion'
import {
  AWAY_LEFT,
  EASE_CLOSE,
  EASE_LAND,
  EASE_OPEN,
  boxOf,
  flipFrom,
  ghostOf,
  guarded,
  rise,
  riseAll,
  textBox,
  useMarks,
  wordsOf,
  type Box,
  type MarksRead,
} from '../../stepMotion'
import TextFilters from '../base/TextFilters.vue'
import { flyOff, heronOffset, heronPose, shiftPaths, spotOf, type HeronHome } from './heronTakeoff'
import { carnetOn } from '../../flags'

/**
 * New project as a title page (docs/templates, "Starting a book"). The blank book on Home grows
 * into it while its heron flies over and lands at the head of the page. It has three steps:
 *
 * 1. **How to start**: the title, and four doors. Blank book (Enter asks, on the same page, whether
 *    it is fiction or non-fiction and which extensions it starts with; Enter again makes the empty
 *    book: the heron takes off, and the page becomes the book's own title page in Write,
 *    `ui.arrival`), From a template, With AI (not built yet), and From a file or folder (the import
 *    dialog).
 * 2. **The shelf**: every template as a book on a shelf, the genre templates first, then the writer's
 *    own and the plugins'. The door's spines grow into it. The book looked at is told about under
 *    it; a genre goes on to step 3, a template of the writer's or a plugin's opens the template
 *    sheet (`NewProjectDialog.vue`).
 * 3. **The book in a sentence**: the genre's cover stays, on the left of the page, with what the
 *    book starts with on it (structure, outline, cast, notes, Notebook). Beside it, a title page
 *    like the first step's: the heron on its rule, the title, and what the book is as a sentence
 *    whose words are menus, with the template's questions under it. Customize everything opens the
 *    template sheet on the same template.
 *
 * Escape goes back a step, and from the first shrinks the page back into the book.
 */
export interface NewProjectDraft {
  title: string
  type: ProjectType
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  spelling: Spelling
  /** What the book is (Settings › Book); `type` follows from it for what still reads that. */
  book?: Pick<BookSettings, 'format' | 'fiction' | 'genre' | 'shape'>
  storage?: 'local' | 'cloud'
  /** In the cloud, end-to-end encrypted (docs/sync/e2e.md). */
  e2e?: boolean
  /** A book template to start from: chosen in Extras, on the shelf, or a series' next book. */
  template?: string
  /**
   * A structure to start on, book or scene, by id: from a link into the app, such as a structure's
   * page on meetshiro.com (`?do=new-project&structure=three-act`). It replaces the template's own.
   */
  structure?: string
  /** New series: the series' name, the book being its book 1. */
  series?: string
  /** The template's answers and length as the title page had them. */
  answers?: Record<string, string>
  target?: number | null
  /** The AI Setup chosen beside where the book lives (docs/ai/setups.md). */
  aiSetup?: string
}

type Step = 'doors' | 'blank' | 'kinds' | 'shelf' | 'sentence' | 'setup' | 'review' | 'spark'
type Door = 'blank' | 'template' | 'ai' | 'carnet' | 'import'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  /** Where the page grows from: the blank book on Home. Without it, the page fades in. */
  from?: DOMRect | null
  /** What the page had when the writer went on to a template and came back. */
  restore?: NewProjectDraft | null
  /** New series (Home's New menu): the page also names the series, and the book is its book 1. */
  series?: boolean
  /** From a template (Home's New menu): the page opens on the shelf. */
  start?: 'shelf'
}>()
const emit = defineEmits<{
  /** The new book, and the lens it opens on: a template's book on its Board, a blank one in Write. */
  created: [id: string, lens: 'write' | 'board' | 'world']
  template: [draft: NewProjectDraft]
  /** From a file or folder: the import dialog takes over. */
  import: []
  /** Closing into the blank book: its heron goes home to it, and lands there (HomeProjects). */
  home: [heron: HeronHome]
}>()

const { t, n, locale } = useI18n()
const backend = useBackend()
const workspace = useWorkspaceStore()
const account = useAccountStore()
const encryption = useEncryptionStore()
const ui = useUiStore()
const templates = useTemplatesStore()
const library = useTemplateLibrary()
const editAsBook = useEditAsBook()
const notices = useNoticesStore()
const motion = usePreferredReducedMotion()

const step = ref<Step>('doors')
/**
 * The first page: the doors, then what the writer is writing (for a blank book, or for a
 * template), under one title.
 */
const platform = usePlatform()
const atStart = computed(
  () => step.value === 'doors' || step.value === 'blank' || step.value === 'kinds',
)
/**
 * The steps under the heron, its rule and the page's name: the first page and the shelf, so the
 * shelf reads as the same page as the cards that opened it (2026-11-15).
 */
const headed = computed(() => atStart.value || step.value === 'shelf')
const door = ref<Door>('blank')
/** From a file or folder makes a standalone book: a new series has the other doors. */
// With AI off in the app there is no With AI door at all.
const ai = useAiStore()
/**
 * With AI is locked for now (2026-11-25): its door shows, closed, with Coming soon.
 * `localStorage['shiro.withAi'] = 'open'` opens it on this device, for testing. Dev servers
 * (`pnpm dev`, `pnpm tauri dev`, the web app's dev) always have it open.
 */
const aiDoorOpen = (() => {
  if (import.meta.env.DEV) return true
  try {
    return globalThis.localStorage?.getItem('shiro.withAi') === 'open'
  } catch {
    return false
  }
})()
const doorLocked = (d: Door) => d === 'ai' && !aiDoorOpen
const DOORS = computed<Door[]>(() => [
  'blank',
  'template',
  ...(ai.toolsOff ? [] : (['ai'] as const)),
  // A Carnet is not a book: no series has one (docs/specs/2026-12-06-carnet.md). The env can
  // hide it for now (flags.ts).
  ...(inSeries.value ? [] : carnetOn ? (['carnet', 'import'] as const) : (['import'] as const)),
])
/**
 * Blank book, its second step (2026-11-22): fiction or non-fiction, and the extensions the
 * book starts with. Each kind starts on its own defaults (`defaultExtensions`); choosing the other
 * kind puts its defaults back, and the writer turns any on or off from there.
 */
type BlankKind = 'fiction' | 'non-fiction'
const BLANK_KINDS: readonly BlankKind[] = ['fiction', 'non-fiction']
const blankKind = ref<BlankKind>('fiction')
const blankDefaults = (k: BlankKind) => defaultExtensions({ fiction: k === 'fiction', genre: null })
const blankExtensions = ref<ExtensionId[]>(blankDefaults('fiction'))
watch(blankKind, (k) => (blankExtensions.value = blankDefaults(k)))
/** On or off, kept in Shiro's order of extensions. */
function toggleExtension(id: ExtensionId) {
  const on = new Set(blankExtensions.value)
  if (on.has(id)) on.delete(id)
  else on.add(id)
  blankExtensions.value = EXTENSIONS.map((x) => x.id).filter((x) => on.has(x))
}
/** The extension under the pointer or the focus: what it brings shows under the switches. */
const extAbout = ref<ExtensionId | null>(null)
/** New series: the series' name, over the book's title. */
const inSeries = ref(false)
const seriesName = ref('')
const seriesInput = ref<HTMLInputElement>()

const title = ref('')
const format = ref<BookFormat>('prose')
/** The genre: a genre id, or `fiction` and `non-fiction` for none. */
const genre = ref('fiction')
// A script's genre writes the book as its script; leaving one goes back to prose.
watch(genre, (id, was) => {
  const g = genreDef(id)
  if (g?.format) format.value = g.format
  else if (genreDef(was)?.format && format.value === genreDef(was)!.format) format.value = 'prose'
})
const shape = ref<Shape>('book')
const book = computed(() => {
  const g = genreDef(genre.value)
  return {
    format: format.value,
    fiction: g ? g.fiction : genre.value !== 'non-fiction',
    genre: g ? g.id : null,
    shape: shape.value,
  }
})
const type = computed<ProjectType>(() => typeOf(book.value))
const ui2 = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))
/**
 * Shiro's book templates of no genre that a genre's shelf holds beside the genres (Young adult,
 * Snowflake planning, docs/templates/README.md, “Starting a book”): no genre finds them, so each
 * has a cover of its own, and goes on to the sentence and its setup as a genre does.
 */
/**
 * A book template of the writer's or a plugin's with a setup, by id: it is set up on its own
 * screen, as Shiro's are (docs/templates/README.md, “Setup screens”); one without opens the
 * template sheet.
 */
const ownWithSetup = (id: string | null) =>
  id
    ? ((templates.forNewProject(language.value).projects as AvailableTemplate<BookTemplate>[]).find(
        (x) => x.where !== 'builtin' && x.id === id && x.steps.length > 0,
      ) ?? null)
    : null
/** A template's structures as the app has them: a plugin's own (edited) before Shiro's. */
const structuresOf = (x: BookTemplate) => {
  const all = templates.structuresForNewProject(language.value)
  return {
    book: all.books.find((s) => s.id === x.structure) ?? null,
    scene: all.scenes.find((s) => s.id === x.sceneStructure) ?? null,
  }
}
const shelfTemplates = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  (builtinTemplates(lang).filter(isBookTemplate) as AvailableTemplate<BookTemplate>[]).filter(
    (k) => !k.genre && k.shape === 'book',
  )
/**
 * Whether the page has been opened: Home holds it from the start, closed, and Shiro's templates
 * (some 120 files to read) are not read for a page nobody is looking at.
 */
const wanted = ref(open.value)
watch(open, (o) => {
  if (o) wanted.value = true
})
/** The one taken from the shelf, by id; null for the genre's own. */
const shelfTemplate = ref<string | null>(null)
// Another genre, or fiction for non-fiction, leaves it for the genre's own.
watch(genre, (id) => {
  const k = shelfTemplates(ui2.value).find((x) => x.id === shelfTemplate.value)
  if (k && id !== (k.fiction ? 'fiction' : 'non-fiction')) shelfTemplate.value = null
})
/**
 * The genre template (docs/book, "Genres"), or the one taken from the shelf: what the book is set
 * up with, and the questions it asks, in the interface's language (the book gets its own
 * language's version). Its answers and length reset when the template changes.
 */
const bookTemplate = computed(() =>
  wanted.value
    ? (shelfTemplates(ui2.value).find((x) => x.id === shelfTemplate.value) ??
      ownWithSetup(shelfTemplate.value) ??
      genreTemplate(book.value, ui2.value))
    : null,
)
/**
 * A template with steps asks its questions on its own setup screen (SetupScreen), after the sentence; the
 * sentence keeps the questions of a template without, and offers to start writing at once.
 */
const hasSetup = computed(() => !!bookTemplate.value?.steps.length)
const setupStep = ref('')
const setupEl = ref<InstanceType<typeof SetupScreen>>()
const sentenceAsks = computed(() =>
  (bookTemplate.value?.ask ?? []).filter((q) => !q.step && q.type === 'choice'),
)
const answers = ref<Record<string, string>>({})
const target = ref<number | null>(null)
watch(
  () => bookTemplate.value?.id,
  () => {
    // A question another refines (`after`) starts unpicked on the setup screen: its default
    // still holds if the writer moves on.
    const ask = bookTemplate.value?.ask ?? []
    answers.value = Object.fromEntries(
      ask.filter((q) => !ask.some((x) => x.after === q.id)).map((q) => [q.id, q.default]),
    )
    target.value = bookTemplate.value?.target ?? null
    setupStep.value = bookTemplate.value?.steps[0]?.id ?? ''
  },
  { immediate: true },
)
/** An answer that suggests a length sets it, as on the template sheet. */
function answer(q: string, c: string) {
  answers.value = { ...answers.value, [q]: c }
  const suggested = bookTemplate.value?.ask
    .find((x) => x.id === q)
    ?.choices.find((x) => x.id === c)?.target
  if (suggested) target.value = suggested
}
/** Three lengths around the template's own, rounded to 5,000 words, and the one chosen if another. */
const lengths = computed(() => {
  const base = bookTemplate.value?.target
  return base ? lengthsAround(base, target.value) : []
})

const language = ref<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>('en')
const spelling = ref<Spelling>(defaultSpelling('en'))
watch(language, (l) => {
  if (!isSpellingOf(l, spelling.value)) spelling.value = defaultSpelling(l)
})
/** One menu for the language and its spelling: choosing American English chooses English. */
const writtenIn = computed<Spelling>({
  get: () => spelling.value,
  set: (s) => {
    spelling.value = s
    language.value = langOf(s)
  },
})
const spellingGroups = computed(() =>
  LANGUAGES.map((l) => ({
    language: l,
    spellings: ALL_SPELLINGS.filter((s) => s.startsWith(l)),
  })),
)
/**
 * Where the book will live, always shown so the writer knows before it is made: on this computer
 * or in Shiro Cloud. A place that cannot be chosen here stays in sight, unavailable, with why.
 */
type Place = 'local' | 'cloud' | 'sealed'
/** "Cloud, encrypted" (docs/sync/e2e.md) is a third place, where Shiro Cloud offers it. */
const PLACES = computed<Place[]>(() =>
  encryption.available ? ['local', 'cloud', 'sealed'] : ['local', 'cloud'],
)
const PLACE_ICON = { local: Laptop, cloud: Cloud, sealed: CloudLock }
type StorageWhy = 'web' | 'signIn' | 'offline' | 'series' | 'ai'
/** The place the app starts on: the cloud where there is no computer to keep a book on. */
const firstPlace = (): Place => (backend.cloudOnly ? 'cloud' : 'local')
const storage = ref<Place>(firstPlace())
/** Why a place cannot be chosen, or null when it can. */
const unavailable = computed<Record<Place, StorageWhy | null>>(() => {
  const cloud: StorageWhy | null = !account.account
    ? 'signIn'
    : account.offlineMode
      ? 'offline'
      : // A new series stays on this device: cloud projects have no series yet.
        inSeries.value
        ? 'series'
        : null
  // The web and phone apps keep books in the cloud only. With AI has Shiro read the book to set
  // it up, which an encrypted book never lets the server do (2026-12-02).
  return {
    local: backend.cloudOnly ? 'web' : null,
    cloud,
    sealed: cloud ?? (door.value === 'ai' ? 'ai' : null),
  }
})
/** True once choosing With AI moved the book off Encrypted, so the line under the places says why. */
const aiMovedOff = ref(false)
watch(door, (d) => {
  if (d === 'ai' && storage.value === 'sealed' && !unavailable.value.cloud) {
    storage.value = 'cloud'
    aiMovedOff.value = true
  } else if (d !== 'ai') aiMovedOff.value = false
})
/** Where the book is made: the place chosen, or another when the chosen one has gone away. */
const place = computed<Place>(() => {
  const chosen = PLACES.value.includes(storage.value) ? storage.value : 'cloud'
  if (!unavailable.value[chosen]) return chosen
  if (unavailable.value[chosen] === 'ai' && !unavailable.value.cloud) return 'cloud'
  return PLACES.value.find((p) => !unavailable.value[p]) ?? chosen
})
/**
 * The places offered here: all of them, so the writer sees every way a book can be kept. On the
 * web and the phone, this computer stays in sight, faded (2026-11-25: no lock icon), its why in
 * its tooltip rather than on a line of its own (2026-11-22: the footer was crowded).
 */
const placeChoices = PLACES
/** The line under the choice: why a place cannot be chosen here (signed out, offline). This
    computer on the web says why in its tooltip only. */
const placeWhy = computed(
  () =>
    placeChoices.value
      .map((p) => unavailable.value[p])
      .find((w) => !!w && w !== 'web' && (w !== 'ai' || aiMovedOff.value)) ?? null,
)
/** Each place says what it does on hover or focus, and why it is locked when it is. */
const placeTip = useTooltip()
const tipPlace = computed(() => placeTip.anchor.value?.dataset.place as Place | undefined)
/** A tap on a locked place shakes it and says why at once, also on touch where nothing hovers. */
const nudged = ref<Place | null>(null)
let nudgeTimer: ReturnType<typeof setTimeout> | undefined
function choosePlace(p: Place, e: MouseEvent) {
  if (unavailable.value[p]) {
    nudged.value = p
    placeTip.show(e.currentTarget as HTMLElement, true)
    clearTimeout(nudgeTimer)
    nudgeTimer = setTimeout(placeTip.hide, 3200)
    return
  }
  placeMoved.value = true
  aiMovedOff.value = false
  storage.value = p
}
/**
 * The lit thumb under the chosen place slides to the next one as its name opens, and the name of
 * the one left closes. It aims at where the button will be once the names have settled, so it
 * does not chase a button still moving. With reduced motion it moves at once.
 */
const placesEl = ref<HTMLElement | null>(null)
const thumb = ref<{ x: number; y: number; w: number; h: number } | null>(null)
const placeMoved = ref(false)
const SLIDE = 340
let slideFrame = 0
function placeRect(p: Place) {
  const b = placesEl.value?.querySelector<HTMLElement>(`[data-place="${p}"]`)
  return b ? { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight } : null
}
/**
 * Where a place's button will be once the names have opened and closed: each is its padding and
 * icon, and the chosen one adds its name. Null when the row wraps, which this cannot foresee.
 */
function settledRect(to: Place) {
  const el = placesEl.value
  const buttons = [...(el?.querySelectorAll<HTMLElement>('.place') ?? [])]
  if (!el || !buttons.length || buttons.some((b) => b.offsetTop !== buttons[0]!.offsetTop))
    return null
  let x = parseFloat(getComputedStyle(el).paddingLeft)
  for (const b of buttons) {
    const css = getComputedStyle(b)
    const icon = b.querySelector<HTMLElement>('.place-icon')?.offsetWidth ?? 0
    const name = b.querySelector<HTMLElement>('.place-name > span')
    const text = name ? name.scrollWidth - parseFloat(getComputedStyle(name).paddingLeft) : 0
    const w =
      parseFloat(css.paddingLeft) +
      parseFloat(css.paddingRight) +
      icon +
      (b.dataset.place === to ? NAME_GAP + text : 0)
    if (b.dataset.place === to) return { x, y: b.offsetTop, w, h: b.offsetHeight }
    x += w
  }
  return null
}
/** The space between a chosen place's icon and its name (.place-name > span's padding). */
const NAME_GAP = 6
/** A small overshoot on the way in, like a bead settling in its groove. */
const settle = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2
const outCubic = (k: number) => 1 - (1 - k) ** 3
function slideThumb(to: Place, animate: boolean) {
  cancelAnimationFrame(slideFrame)
  slideFrame = 0
  const from = thumb.value
  if (!animate || !from || still()) {
    void nextTick(() => (thumb.value = placeRect(to)))
    return
  }
  const start = performance.now()
  const settled = settledRect(to)
  const frame = (now: number) => {
    const end = now - start < SLIDE ? (settled ?? placeRect(to)) : placeRect(to)
    if (!end) return
    const k = Math.min(1, (now - start) / SLIDE)
    const x = settle(k)
    const w = outCubic(k)
    thumb.value = {
      x: from.x + (end.x - from.x) * x,
      y: from.y + (end.y - from.y) * w,
      w: from.w + (end.w - from.w) * w,
      h: from.h + (end.h - from.h) * w,
    }
    // A few frames past the end, in case the name is still settling.
    slideFrame = now - start < SLIDE + 80 ? requestAnimationFrame(frame) : 0
  }
  slideFrame = requestAnimationFrame(frame)
}
watch(place, (p, before) => slideThumb(p, before !== undefined && placesEl.value !== null))
// The control comes and goes with the step; it opens with the thumb already in place, and follows
// any change of width (the language of the interface, a font arriving) without sliding.
let placesSize: ResizeObserver | undefined
watch(placesEl, (el) => {
  placesSize?.disconnect()
  thumb.value = null
  if (!el) return
  slideThumb(place.value, false)
  placesSize = new ResizeObserver(() => {
    if (!slideFrame) slideThumb(place.value, false)
  })
  placesSize.observe(el)
})
onBeforeUnmount(() => {
  placesSize?.disconnect()
  cancelAnimationFrame(slideFrame)
  clearTimeout(nudgeTimer)
})
const thumbStyle = computed(() =>
  thumb.value
    ? {
        transform: `translate(${thumb.value.x}px, ${thumb.value.y}px)`,
        width: `${thumb.value.w}px`,
        height: `${thumb.value.h}px`,
      }
    : undefined,
)
/** Where the book lives is chosen on the first step, with the title and how to start; the
    steps after it keep the choice made there. With AI's idea page shows it again, to check or
    change without going back (a writer went back to see it, 2026-11-30). Builds with no cloud
    at all have only one place, and nothing to choose. */
const showStorage = computed(
  () => !!backend.cloud && (step.value === 'doors' || step.value === 'spark'),
)
/**
 * The book's AI Setup, chosen beside where it lives (picks 7A and 8A, 2026-11-16): the setup picked
 * last, else the one the writer's sources suggest. Local is offered only where models can run on
 * this computer. With AI off in the app there is nothing to choose.
 */
const setupName = useSetupName()
const setupChoices = computed(() => ai.setups.filter((s) => s.kind !== 'local' || !!backend.local))
const aiSetup = ref(ai.newBookSetup?.id ?? 'balanced')
const chosenSetup = computed(() => setupChoices.value.find((s) => s.id === aiSetup.value) ?? null)
/**
 * The model each setup writes, answers and works behind the scenes with, as Settings › Models
 * shows them: the first of each chain. Small jobs with nothing of their own run on the writer's.
 */
const setupModels = computed(() =>
  Object.fromEntries(
    setupChoices.value.map((s) => {
      const write = ai.categoryChain('write', s.id)[0] ?? null
      return [
        s.id,
        CATEGORIES.map((c): { c: Category; r: ModelRef | null } => ({
          c,
          r: ai.categoryChain(c, s.id)[0] ?? (c === 'behind' ? write : null),
        })),
      ]
    }),
  ),
)
/**
 * The language and the AI setup, which can both be changed later, share one chip beside where the
 * book lives (option C4, 2026-11-22); where it lives stays in sight, since it is the choice that
 * matters most when the book is made.
 */
const detailsOpen = ref(false)
/** The details panel's AI setups, which run to its bottom edge and fade there with more below. */
const setupList = ref<HTMLElement>()
const setupEdges = useScrollEdges(setupList)
const detailsChip = ref<ComponentPublicInstance | null>(null)
/** The chip's name for a screen reader, which the icon alone does not give. */
const chipLabel = computed(() =>
  step.value === 'spark' && chosenSetup.value
    ? setupName(chosenSetup.value)
    : showAi.value && chosenSetup.value
      ? t('setups.wizardChip', {
          language: t(`spellings.${writtenIn.value}`),
          name: setupName(chosenSetup.value),
        })
      : t(`spellings.${writtenIn.value}`),
)
/**
 * The setup chosen in the popover springs once, there and on the chip (picks 2026-11-25): it is
 * the answer to the writer's click, so nothing springs as the page opens.
 */
const setupPopped = ref(false)
function chooseSetup(id: string) {
  if (id === aiSetup.value) return
  setupPopped.value = true
  aiSetup.value = id
}
/** Arrow keys move along the setups and choose them, as in any radio group. */
function moveSetup(by: 1 | -1) {
  const all = setupChoices.value
  const i = all.findIndex((s) => s.id === aiSetup.value)
  const next = all[(i + by + all.length) % all.length]
  if (!next) return
  chooseSetup(next.id)
  void nextTick(() =>
    document.querySelector<HTMLElement>(`[data-testid="create-ai-setup-${next.id}"]`)?.focus(),
  )
}
/**
 * As the language or the setup changes, the chip eases from its old width to its new one, while
 * the old name rolls up and out (the leaving name is taken out of the flow, so the new width is
 * known at once).
 */
watch(
  () => [writtenIn.value, chosenSetup.value?.id, chosenSetup.value?.name],
  () => {
    const el = unrefElement(detailsChip) as HTMLElement | undefined
    if (!el || stillMotion()) return
    const from = el.getBoundingClientRect().width
    void nextTick(() => {
      const to = el.getBoundingClientRect().width
      if (Math.abs(to - from) < 1) return
      const css = getComputedStyle(el)
      el.animate([{ width: `${from}px` }, { width: `${to}px` }], {
        duration: parseFloat(css.getPropertyValue('--dur-page')) || 0,
        easing: css.getPropertyValue('--ease').trim() || 'ease',
      })
    })
  },
  { flush: 'pre' },
)
const showAi = computed(
  () =>
    !ai.off && (step.value === 'doors' || step.value === 'spark') && setupChoices.value.length > 0,
)
const location = ref('')
const showLocation = computed(
  () =>
    (step.value === 'doors' || step.value === 'spark') &&
    backend.kind === 'desktop' &&
    place.value === 'local' &&
    !!backend.newProjectLocation,
)
const busy = ref(false)
const error = ref(false)
/** The page's contents show once it has grown; the heron lands meanwhile. */
const settled = ref(false)
/** The book is made: the heron flies away and the page turns into the book's title page. */
const leaving = ref(false)
/** Closing into the blank book: the heron has been handed to it, and is no longer on the page. */
const homing = ref(false)
const lander = ref<HTMLElement>()
const flyer = ref<HTMLElement>()
const ruleEl = ref<HTMLElement>()
/**
 * The heron lands once per opening. Back from the template sheet the page opens again with it
 * already standing, and once the writer leaves the first step it stands still wherever it is shown
 * again (the first step, the sentence), so it never lands twice.
 */
const pose = ref<'heron-land' | 'heron-still'>('heron-land')

const content = ref<ComponentPublicInstance | null>(null)
const pageEl = () => unrefElement(content) as HTMLElement | undefined
const input = ref<HTMLInputElement>()

// ---------------------------------------------------------------- the shelf

/** Each genre's cover colour, from the label palette, so both themes have it. */
const TONES: Record<string, string> = {
  romance: 'plum',
  romantasy: 'plum',
  fantasy: 'indigo',
  'science-fiction': 'slate',
  mystery: 'slate',
  'cozy-mystery': 'ochre',
  thriller: 'vermilion',
  horror: 'slate',
  historical: 'ochre',
  literary: 'moss',
  memoir: 'ochre',
  'how-to': 'moss',
  narrative: 'indigo',
  essays: 'moss',
  academic: 'indigo',
  'feature-film': 'vermilion',
  'tv-hour': 'indigo',
  'half-hour': 'ochre',
  'one-act-play': 'moss',
  'full-length-play': 'plum',
  novel: 'moss',
  'young-adult': 'vermilion',
  'snowflake-planning': 'indigo',
  'non-fiction-proposal': 'ochre',
}
/**
 * The shelf's groups, left to right. From plugins shows only once a plugin has added a template,
 * so a new writer is never shown a word they have not met; Your templates always shows, as a
 * dashed place until the writer saves one.
 */
type Group = 'fiction' | 'non-fiction' | 'scripts' | 'plugins' | 'mine'
const GROUPS: Group[] = ['fiction', 'non-fiction', 'scripts', 'plugins', 'mine']
interface Cover {
  id: string
  /** A genre template, a template of the writer's or a plugin's, or the place for the writer's own. */
  kind: 'genre' | 'template' | 'placeholder'
  shelf: Group
  name: string
  description: string
  tone: string | null
  genre?: string
  /** One of Shiro's book templates of no genre, by id: the sentence and setup are its own. */
  template?: string
  plugin?: string
  /**
   * A template of the writer's (docs/templates/README.md, “The library”): its row menu is on the
   * peek.
   */
  mine?: boolean
  /** Its shelf group among the writer's own, and its icon. */
  category?: string | null
  icon?: TemplateIcon | null
}

const covers = computed<Cover[]>(() => {
  const own = templates
    .forNewProject(language.value)
    .projects.filter((x) => x.where !== 'builtin') as AvailableTemplate<BookTemplate>[]
  const mine = (x: AvailableTemplate) => x.plugin?.id.startsWith('my.templates.') ?? false
  const genreCover = (g: (typeof GENRES)[number]): Cover => ({
    id: g.id,
    kind: 'genre',
    shelf: g.format ? 'scripts' : g.fiction ? 'fiction' : 'non-fiction',
    name: t(`book.genres.${g.id}`),
    description:
      genreTemplate({ fiction: g.fiction, genre: g.id, shape: 'book' }, ui2.value)?.description ??
      '',
    tone: TONES[g.id] ?? 'slate',
    genre: g.id,
  })
  const theirs: Cover[] = own.map((x) => {
    const plugin = x.where === 'plugin' && !mine(x)
    return {
      id: x.id,
      kind: 'template',
      shelf: plugin ? 'plugins' : 'mine',
      name: x.name,
      description: x.description,
      tone: null,
      ...(plugin && x.plugin ? { plugin: x.plugin.name } : { mine: mine(x) }),
      category: x.category,
      icon: x.icon,
    }
  })
  const shelved = (fiction: boolean): Cover[] =>
    shelfTemplates(ui2.value)
      .filter((k) => k.fiction === fiction)
      .map((k) => ({
        id: k.id,
        kind: 'genre',
        shelf: fiction ? 'fiction' : 'non-fiction',
        name: k.name,
        description: k.description,
        tone: TONES[k.id] ?? 'slate',
        genre: fiction ? 'fiction' : 'non-fiction',
        template: k.id,
      }))
  const list: Cover[] = [
    ...GENRES.filter((g) => g.fiction && !g.format).map(genreCover),
    ...shelved(true),
    {
      id: 'non-fiction',
      kind: 'genre',
      shelf: 'non-fiction',
      name: t('book.nonFiction'),
      description: t('home.create.shelf.noGenreLine'),
      tone: null,
      genre: 'non-fiction',
    },
    ...GENRES.filter((g) => !g.fiction).map(genreCover),
    ...shelved(false),
    ...GENRES.filter((g) => g.format).map(genreCover),
    ...theirs,
  ]
  if (!theirs.some((c) => c.shelf === 'mine'))
    list.push({
      id: 'yours',
      kind: 'placeholder',
      shelf: 'mine',
      name: t('home.create.shelf.groups.mine'),
      description: t('home.create.shelf.yoursLine'),
      tone: null,
    })
  return list
})
/**
 * Which group the shelf shows. Every template at once was too much to take in (2026-11-09),
 * so From a template first asks what the writer is writing (step 'kinds'), a card for
 * each group with a few of its books on it, and the shelf then shows that group's books alone. The
 * row over the shelf, as on Home, goes from one group to another without going back.
 */
const shelfKind = ref<Group>('fiction')
/** The card chosen among the groups: the arrows move it, Enter or a click opens it. */
const kindPeek = ref<Group>('fiction')
const present = computed(() => GROUPS.filter((g) => covers.value.some((c) => c.shelf === g)))
const filters = computed(() =>
  present.value.map((id) => ({ id, label: t(`home.create.shelf.filters.${id}`) })),
)
/** A card for each group: its name, what is in it and its first books as a little shelf. */
const kinds = computed(() =>
  present.value.map((id) => {
    const all = covers.value.filter((c) => c.shelf === id)
    return {
      id,
      name: t(`home.create.shelf.pick.names.${id}`),
      lead: t(`home.create.shelf.pick.leads.${id}`),
      list: t(`home.create.shelf.pick.hints.${id}`),
      books: all.slice(0, 6).map((c, i) => ({ c, style: miniStyle(c, i) })),
    }
  }),
)
/** The books the shelf shows, in shelf order: the arrows move along these. */
const shown = computed(() => covers.value.filter((c) => c.shelf === shelfKind.value))
// The book looked at stays one the shelf shows.
watch(shelfKind, () => {
  if (shown.value.length && !shown.value.some((c) => c.id === peek.value))
    peek.value = shown.value[0]!.id
})
/**
 * The shelf's groups. The writer's own stand in the groups they gave them (`category`), each
 * named for it, after those with none, which stand in Your templates as before.
 */
const groups = computed(() =>
  GROUPS.flatMap((id): { id: Group; category: string | null; covers: Cover[] }[] => {
    const all = shown.value.filter((c) => c.shelf === id)
    if (id !== 'mine') return [{ id, category: null as string | null, covers: all }]
    return categoryGroups(all).map((g) => ({ id, category: g.category, covers: g.items }))
  })
    .filter((g) => g.covers.length)
    .map((g) => {
      const count = g.covers.filter((c) => c.kind !== 'placeholder').length
      const name = g.category ?? t(`home.create.shelf.groups.${g.id}`)
      return {
        ...g,
        key: `${g.id}:${g.category ?? ''}`,
        label: count ? t('home.create.shelf.groupCount', { name, count }) : name,
      }
    }),
)

/**
 * A book on the pile (styles/book-pile.css): its cloth and how it lies, the same each visit. A
 * template of the writer's is pale linen; the place for one still to come is drawn in dashes.
 */
const clothFor = (c: Cover) => (c.kind === 'genre' ? clothOf(c.id, c.tone) : null)
function bookStyle(c: Cover, i: number, n: number) {
  return pileStyle(`${c.kind}-${c.id}`, i, n, clothFor(c))
}
/** The same book, small, on a group's card: a few pixels thick, its length its own. */
function miniStyle(c: Cover, i: number) {
  const len = parseInt(bookStyle(c, i, 6)['--book-len'], 10)
  return { '--cloth': clothFor(c) ?? LINEN, '--len': `${Math.round(len * 0.42)}px` }
}
/** Shiro's templates say what they are for in a few words; the writer's, by their own first words. */
const HINTED = new Set([...Object.keys(TONES), 'non-fiction'])
function hintOf(c: Cover) {
  if (c.kind === 'placeholder') return t('home.create.shelf.hints.yours')
  if (c.kind === 'genre' && HINTED.has(c.template ?? c.id))
    return t(`home.create.shelf.hints.${c.template ?? c.id}`)
  return c.description.split(/[.:;,]/)[0]?.trim() ?? ''
}

/**
 * The book being looked at: the one pointed at or focused last, raised off the shelf with its name
 * over it, and told about under the shelf. A click, Enter or the primary button takes it.
 */
const peek = ref('romance')
const peekCover = computed(() => covers.value.find((c) => c.id === peek.value) ?? covers.value[0]!)
/**
 * Over the name, only what the shelf does not already say: whose template it is. A genre's group
 * is written under its books, so it gets none.
 */
const peekKicker = computed(() => {
  const c = peekCover.value
  if (c.kind === 'placeholder') return t('home.create.shelf.kinds.yours')
  if (c.kind === 'template')
    return c.plugin
      ? t('home.create.shelf.kinds.plugin', { plugin: c.plugin })
      : t('home.create.shelf.kinds.mine')
  return ''
})
/** The genre template for the book looked at, as the sentence will open it before any answer. */
const peekTemplate = computed(() => {
  const c = peekCover.value
  // A template of the writer's or a plugin's shows what it starts the book with, as Shiro's do
  // (docs/templates/README.md, “Setup screens”).
  if (c.kind === 'template') {
    const k =
      (
        templates
          .forNewProject(language.value)
          .projects.filter((x) => x.where !== 'builtin') as AvailableTemplate<BookTemplate>[]
      ).find((x) => x.id === c.id) ?? null
    return k
      ? {
          k,
          b: {
            format: k.format ?? ('prose' as const),
            fiction: k.fiction,
            genre: k.genre,
            shape: k.shape,
          },
        }
      : null
  }
  if (c.kind !== 'genre') return null
  const g = genreDef(c.genre!)
  const b = {
    format: g?.format ?? ('prose' as const),
    fiction: g?.fiction ?? false,
    genre: g?.id ?? null,
    shape: 'book' as const,
  }
  const k = c.template
    ? (shelfTemplates(ui2.value).find((x) => x.id === c.template) ?? null)
    : genreTemplate(b, ui2.value)
  return k ? { k, b } : null
})
/** What a genre template starts the book with, as its sentence would say before any answer. */
const peekRows = computed(() => {
  const x = peekTemplate.value
  if (!x) return []
  const ans = Object.fromEntries(x.k.ask.map((q) => [q.id, q.default]))
  return rowsFor(x.k, ans, x.k.target ?? null, x.b).filter((r) => r.id !== 'notebook')
})
/** The questions the template asks before the book is made, with the answers it offers. */
const peekAsks = computed(() =>
  (peekTemplate.value?.k.ask ?? [])
    .filter((q) => q.choices.length && q.type !== 'name' && q.type !== 'text')
    .map((q) => ({
      id: q.id,
      question: q.question,
      choices:
        q.choices
          .slice(0, 6)
          .map((c) => c.label)
          .join(' · ') + (q.choices.length > 6 ? ' …' : ''),
    })),
)
const peekAction = computed(() =>
  peekCover.value.kind === 'placeholder'
    ? t('home.create.shelf.noneYet')
    : t('home.create.shelf.use', { name: peekCover.value.name }),
)
const rackEl = ref<HTMLElement>()
const spineOf = (id: string) =>
  rackEl.value?.querySelector<HTMLElement>(`.spine[data-cover="${CSS.escape(id)}"]`) ?? null
/** The spines once they have landed: the others soften so the one looked at stands out. */
const landed = ref(false)

/** Along the shelf, as along any row of choices: the arrows, Home and End. */
function onSpineKey(e: KeyboardEvent) {
  const all = shown.value
  const at = all.findIndex((c) => c.id === peek.value)
  const to =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? at + 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? at - 1
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? all.length - 1
            : null
  if (to === null) return
  e.preventDefault()
  const c = all[Math.max(0, Math.min(all.length - 1, to))]!
  peek.value = c.id
  void nextTick(() => spineOf(c.id)?.focus())
}

// ---------------------------------------------------------------- the writer's templates

/**
 * Blank book's template (docs/templates/README.md, “The library”): one of the writer's, set from
 * its menu. Blank book then opens the template sheet on it; one no longer offered leaves it a blank
 * book.
 */
const defaultCover = computed(() => {
  const x = blankBookTemplate(templates.forNewProject(language.value).projects, ui.defaultTemplate)
  return (x && covers.value.find((c) => c.kind === 'template' && c.id === x.id)) || null
})
const blankHint = computed(() =>
  defaultCover.value
    ? t('templates.library.blankHint', { name: defaultCover.value.name })
    : t('home.create.doors.hints.blank'),
)
function clearDefault() {
  library.setDefault(null)
  notices.say(t('templates.library.defaultCleared'))
}

/** The book looked at, when it is one of the writer's: its ⋯ menu shows on the peek. */
const peekMine = computed(() =>
  peekCover.value.kind === 'template' && peekCover.value.mine ? peekCover.value : null,
)
const renaming = ref(false)
function act(c: Cover, a: TemplateAction) {
  if (a === 'default') {
    const on = ui.defaultTemplate !== c.id
    library.setDefault(on ? c.id : null)
    notices.say(
      on
        ? t('templates.library.defaultSet', { name: c.name })
        : t('templates.library.defaultCleared'),
    )
  } else if (a === 'edit') void editAsBook(c.id)
  else if (a === 'rename') renaming.value = true
  else if (a === 'duplicate')
    void library.duplicate('book', c.id).then((id) => {
      if (!id) return
      peek.value = id
      notices.say(t('templates.library.duplicated', { name: c.name }))
    })
  else if (a === 'export')
    void library.exportMine('book', c.id).then((saved) => {
      if (saved) notices.say(t('templates.library.exported', { name: c.name }))
    })
  else if (a === 'delete')
    void library.remove('book', c.id).then(() => {
      notices.say(t('templates.library.deleted', { name: c.name }))
    })
}
function renamed(name: string) {
  const c = peekMine.value
  if (!c) return
  void library.rename('book', c.id, name).then(() => {
    notices.say(t('templates.library.renamed', { name }))
  })
}

function pickCover(c: Cover, spine?: EventTarget | null) {
  if (busy.value) return
  peek.value = c.id
  if (c.kind === 'placeholder') return
  const own = c.kind === 'template' ? ownWithSetup(c.id) : null
  if (c.kind === 'template' && !own) return emit('template', { ...draft(), template: c.id })
  const from = spine instanceof HTMLElement ? spine : spineOf(c.id)
  const rect = from?.getBoundingClientRect()
  // Read now: once the step has changed the spine is gone, and its live style with it.
  const look = from
    ? (({ borderRadius, backgroundColor }) => ({ borderRadius, backgroundColor }))(
        getComputedStyle(from),
      )
    : null
  const page = pageEl()
  // The shelf makes way, but for the book taken: it grows into the cover.
  const m = marks()
  const leave = page
    ? ghost(
        [
          page.querySelector('.shelf-intro'),
          page.querySelector('.shelf-body'),
          page.querySelector('.at-shelf .foot'),
        ],
        `[data-cover="${c.id}"]`,
      )
    : () => {}
  if (own) {
    // Set up on its own screen, after its sentence, as Shiro's templates are.
    genre.value = own.genre ?? (own.fiction ? 'fiction' : 'non-fiction')
    shelfTemplate.value = own.id
  } else {
    genre.value = c.genre!
    shelfTemplate.value = c.template ?? null
  }
  go('sentence')
  if (rect && look) void openCover(rect, look, m, leave)
}
/** Enter, or the primary button, on the shelf: the book being looked at. */
function usePeek() {
  pickCover(peekCover.value, spineOf(peekCover.value.id))
}

// ---------------------------------------------------------------- onto the shelf, and back

/**
 * From a template turns the first step into the shelf (decided on 2026-11-08, "Spines
 * become the shelf"). The heron and the title shrink into the shelf's head, the rule under the
 * heron slides down and widens into the shelf, the three spines on the door grow into the first
 * three books, and the rest rise off the shelf one after another. The other doors sink away. Back
 * plays it the other way. A brand moment: it never blocks a key, and with reduced motion the step
 * just changes.
 */
const shelfTitle = ref<HTMLElement>()
/**
 * The marks every step keeps (2026-11-25, "the title goes down"): the heron, its rule, the
 * book's title and the cover's kicker. Whichever step comes next has them somewhere else, and they
 * travel there rather than vanish and come back.
 */
type Marks = MarksRead<'heron' | 'rule' | 'page' | 'title' | 'kicker'>
const setupTitleEl = ref<HTMLElement>()
const setupKickerEl = ref<HTMLElement>()
const slabKickerEl = ref<HTMLElement>()
const titleNow = (): HTMLElement | undefined =>
  step.value === 'shelf'
    ? shelfTitle.value
    : step.value === 'setup'
      ? setupTitleEl.value
      : input.value
const kickerNow = (): HTMLElement | undefined =>
  step.value === 'setup'
    ? setupKickerEl.value
    : step.value === 'sentence' || step.value === 'review' || step.value === 'spark'
      ? slabKickerEl.value
      : undefined
// The cover and the title page scroll on their own: while the marks travel in or out of them the
// page is `travelling`, and they show what is outside, so a mark is never cut by its column.
const {
  read: marks,
  carry,
  arrive,
} = useMarks(
  {
    heron: { el: () => lander.value },
    rule: { el: () => ruleEl.value, axis: 'x' },
    // "New project", over the title on the steps headed with the heron (only there is it shown).
    page: {
      el: () => (headed.value ? pageEl()?.querySelector('.kicker') : null),
      words: true,
    },
    title: { el: titleNow, words: true },
    kicker: { el: kickerNow, words: true },
  },
  pageEl,
)
/** A still copy of what leaves, over the page (stepMotion.ts). */
const ghost = (
  els: (Element | null | undefined)[],
  hide?: string,
  away?: Parameters<typeof ghostOf>[3],
) => ghostOf(pageEl(), els, hide, away)

const doorSpines = () => [
  ...(pageEl()?.querySelectorAll<HTMLElement>('[data-door="template"] .spines i') ?? []),
]
const kindSpines = (g: Group) => [
  ...(pageEl()?.querySelectorAll<HTMLElement>(`.kind[data-kind-id="${g}"] .kind-spines i`) ?? []),
]
type Icon = { box: Box | null; colour: string }
const iconsOf = (els: HTMLElement[]): Icon[] =>
  els.map((i) => ({ box: boxOf(i), colour: getComputedStyle(i).backgroundColor }))

/**
 * Books land on the pile: the first ones grow out of the little books they were (on the door, or
 * on the card of their group), the rest are laid on one after another, sliding in from the left.
 */
function landBooks(spines: HTMLElement[], icons: Icon[], start = 0) {
  const played: (Animation | null | undefined)[] = []
  spines.forEach((s, i) => {
    const icon = icons[i]
    // Its name and what it is for come once it lies on the pile.
    const parts = s.querySelectorAll('.cloth-title, .cloth-hint')
    if (icon?.box) {
      played.push(
        flipFrom(s, icon.box, {
          duration: 640,
          delay: start + 80 + i * 45,
          easing: EASE_LAND,
          axis: 'free',
          first: { backgroundColor: icon.colour },
          last: { backgroundColor: getComputedStyle(s).backgroundColor },
        }),
      )
      parts.forEach((x) => played.push(rise(x, start + 560 + i * 45, 220)))
      return
    }
    const delay = start + 280 + (i - icons.length) * 35
    played.push(
      s.animate(
        [
          { transform: 'translate(-48px, -10px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 520, delay, easing: EASE_LAND, fill: 'backwards' },
      ),
    )
    parts.forEach((x) => played.push(rise(x, delay + 300, 220)))
  })
  return played
}

/**
 * From a template first asks what the writer is writing, on the same page as the doors: the heron,
 * the title and the cards stay where they are (2026-11-09, "the name shouldn't change
 * position"), and only what is on the cards changes. The door's three books go onto the first card,
 * the other cards' books grow up out of their shelves, and their words come up after them.
 */
async function toKinds() {
  kindPeek.value = shelfKind.value
  const page = pageEl()
  if (still() || !page) return go('kinds')
  const icons = iconsOf(doorSpines())
  const leave = ghost(
    [page.querySelector('.ask'), page.querySelector('.doors')],
    '[data-door="template"] .spines i',
  )
  go('kinds')
  await nextTick()
  leave()
  const first = kindSpines(kindPeek.value)
  first.slice(0, icons.length).forEach((s, i) => {
    const icon = icons[i]
    if (icon?.box)
      flipFrom(s, icon.box, {
        duration: 520,
        delay: 40 + i * 40,
        easing: EASE_LAND,
        axis: 'free',
        first: { backgroundColor: icon.colour },
        last: { backgroundColor: getComputedStyle(s).backgroundColor },
      })
  })
  const rest = [...page.querySelectorAll<HTMLElement>('.kind-spines i')].filter(
    (s) => !first.slice(0, icons.length).includes(s),
  )
  rest.forEach((s, i) =>
    s.animate(
      [
        { transformOrigin: '0 50%', transform: 'scaleX(0)', opacity: 0 },
        { transformOrigin: '0 50%', transform: 'none', opacity: 1 },
      ],
      { duration: 420, delay: 120 + i * 18, easing: EASE_LAND, fill: 'backwards' },
    ),
  )
  ;[
    page.querySelector('.ask'),
    ...page.querySelectorAll('.kind .door-name, .kind .door-hint'),
  ].forEach((el, i) => rise(el, 80 + Math.min(i, 12) * 30, 300))
}

/** Back from the cards to the doors, in place: the first card's books go back onto the door. */
async function kindsToDoors() {
  const page = pageEl()
  if (still() || !page) return go('doors')
  const icons = iconsOf(kindSpines(kindPeek.value)).slice(0, 3)
  const leave = ghost(
    [page.querySelector('.ask'), page.querySelector('.kinds')],
    `.kind[data-kind-id="${kindPeek.value}"] .kind-spines i:nth-child(-n + 3)`,
  )
  go('doors')
  door.value = 'template'
  await nextTick()
  leave()
  doorEl('template')?.focus({ preventScroll: true })
  doorSpines().forEach((s, i) => {
    const icon = icons[i]
    if (icon?.box)
      flipFrom(s, icon.box, {
        duration: 420,
        delay: 20 + i * 30,
        axis: 'free',
        first: { backgroundColor: icon.colour },
        last: { backgroundColor: getComputedStyle(s).backgroundColor },
      })
  })
  ;[page.querySelector('.ask'), ...page.querySelectorAll('.door-name, .door-hint')]
    .concat([...page.querySelectorAll('.door-icon:not(:has(.spines))')])
    .forEach((el, i) => rise(el, 60 + Math.min(i, 8) * 30, 260))
}

/**
 * A card opens onto its group's books (decided on 2026-11-08, "Spines become the
 * shelf"). The heron and the title shrink into the shelf's head, the rule under the heron slides
 * down and widens into the shelf, the card's little books grow into the first books, and the rest
 * rise off the shelf one after another. A brand moment: it never blocks a key, and with reduced
 * motion the step just changes.
 */
async function openKind(g: Group) {
  if (busy.value) return
  landed.value = false
  kindPeek.value = g
  shelfKind.value = g
  peek.value = shown.value[0]!.id
  const page = pageEl()
  if (still() || !page) {
    go('shelf')
    landed.value = true
    return
  }
  const heron = boxOf(lander.value)
  const name = input.value ? textBox(input.value) : null
  const rule = boxOf(ruleEl.value)
  const kicker = wordsOf(page.querySelector('.kicker'))
  const icons = iconsOf(kindSpines(g))
  const leave = ghost(
    [
      page.querySelector('.series-name'),
      page.querySelector('.series-book'),
      page.querySelector('.ask'),
      page.querySelector('.kinds'),
      page.querySelector('.foot'),
    ],
    `.kind[data-kind-id="${g}"] .kind-spines i`,
  )
  go('shelf')
  await nextTick()
  leave()
  const played: (Animation | null | undefined)[] = []
  // The heron, its rule and the name stay on the page: they only slide to where the shelf has them.
  if (heron && lander.value)
    played.push(flipFrom(lander.value, heron, { duration: 520, delay: 40 }))
  if (rule && ruleEl.value)
    played.push(flipFrom(ruleEl.value, rule, { duration: 520, delay: 40, axis: 'x' }))
  if (name && shelfTitle.value)
    played.push(flipFrom(shelfTitle.value, name, { duration: 520, delay: 40 }))
  const kickerEl = page.querySelector<HTMLElement>('.kicker')
  if (kicker && kickerEl)
    played.push(flipFrom(kickerEl, kicker, { duration: 520, delay: 40, to: wordsOf(kickerEl)! }))
  played.push(
    ...landBooks([...(rackEl.value?.querySelectorAll<HTMLElement>('.spine') ?? [])], icons),
  )
  ;[
    page.querySelector('.shelf-intro'),
    page.querySelector('.shelf-filters'),
    ...(rackEl.value?.querySelectorAll('.group-label') ?? []),
    page.querySelector('.peek'),
    page.querySelector('.at-shelf .foot'),
  ].forEach((el, i) => played.push(rise(el, 480 + Math.min(i, 4) * 60)))
  await Promise.all(played.map((a) => a?.finished.catch(() => {})))
  if (step.value === 'shelf') landed.value = true
}

/** Another group from the row over the shelf: its books rise in place of the others. */
async function switchKind(g: Group) {
  if (g === shelfKind.value) return
  shelfKind.value = g
  kindPeek.value = g
  if (still()) return
  landed.value = false
  await nextTick()
  const played = landBooks(
    [...(rackEl.value?.querySelectorAll<HTMLElement>('.spine') ?? [])],
    [],
    -200,
  )
  played.push(rise(pageEl()?.querySelector('.peek'), 80, 260))
  await Promise.all(played.map((a) => a?.finished.catch(() => {})))
  if (step.value === 'shelf' && shelfKind.value === g) landed.value = true
}

/** Back from the shelf to the cards: the same, the other way, and quicker. */
async function shelfToKinds() {
  kindPeek.value = shelfKind.value
  const page = pageEl()
  if (still() || !page) return go('kinds')
  const heron = boxOf(lander.value)
  const name = boxOf(shelfTitle.value)
  const rule = boxOf(ruleEl.value)
  const kicker = wordsOf(page.querySelector('.kicker'))
  const spines = [...(rackEl.value?.querySelectorAll<HTMLElement>('.spine') ?? [])]
    .slice(0, 6)
    .map((s) => ({
      box: boxOf(s),
      colour: getComputedStyle(s).backgroundColor,
      radius: getComputedStyle(s).borderRadius,
    }))
  const leave = ghost(
    [
      page.querySelector('.shelf-intro'),
      page.querySelector('.shelf-body'),
      page.querySelector('.at-shelf .foot'),
    ],
    '.group:first-child .spine:nth-child(-n + 6)',
  )
  go('kinds')
  await nextTick()
  leave()
  if (heron && lander.value) flipFrom(lander.value, heron, { duration: 460, delay: 40 })
  if (name && input.value)
    flipFrom(input.value, name, { duration: 460, delay: 40, to: textBox(input.value) })
  if (rule && ruleEl.value) flipFrom(ruleEl.value, rule, { duration: 460, delay: 40, axis: 'x' })
  const kickerEl = page.querySelector<HTMLElement>('.kicker')
  const kickerTo = wordsOf(kickerEl)
  if (kicker && kickerEl && kickerTo)
    flipFrom(kickerEl, kicker, { duration: 460, delay: 40, to: kickerTo })
  // The books go back onto their card as copies of themselves, over everything.
  const p = page.getBoundingClientRect()
  kindSpines(kindPeek.value).forEach((icon, i) => {
    const s = spines[i]
    const to = boxOf(icon)
    if (!s?.box || !to) return
    const fly = document.createElement('span')
    fly.setAttribute('aria-hidden', 'true')
    Object.assign(fly.style, {
      position: 'absolute',
      zIndex: '3',
      pointerEvents: 'none',
      borderRadius: s.radius,
    })
    page.appendChild(fly)
    const at = (b: Box) => ({
      left: `${b.left - p.left}px`,
      top: `${b.top - p.top}px`,
      width: `${b.width}px`,
      height: `${b.height}px`,
    })
    const duration = 460
    const delay = 40 + i * 30
    fly
      .animate(
        [
          { ...at(s.box), backgroundColor: s.colour },
          { ...at(to), backgroundColor: getComputedStyle(icon).backgroundColor },
        ],
        { duration, delay, easing: EASE_OPEN, fill: 'both' },
      )
      .finished.then(
        () => fly.remove(),
        () => fly.remove(),
      )
    icon.animate([{ opacity: 0 }, { opacity: 0, offset: 0.99 }, { opacity: 1 }], {
      duration: duration + delay,
    })
  })
  ;[
    page.querySelector('.series-name'),
    page.querySelector('.series-book'),
    page.querySelector('.ask'),
    page.querySelector('.kinds'),
    page.querySelector('.foot'),
  ].forEach((el, i) => rise(el, 160 + i * 40, 280))
}

// ---------------------------------------------------------------- the cover opens

/**
 * A genre's spine grows into the cover on the left of the sentence page, and stays there, while the
 * heron, its rule and the title travel from the shelf's head to the title page beside it; what is
 * on the cover and the sentence come in once it is there. With reduced motion the step just
 * changes.
 */
const growEl = ref<HTMLElement>()
const slabEl = ref<HTMLElement>()
const sideEl = ref<HTMLElement>()
type Look = { borderRadius: string; backgroundColor: string }
const COVER_GROW = 620

const at = (p: DOMRect, r: Box) => ({
  left: `${r.left - p.left}px`,
  top: `${r.top - p.top}px`,
  width: `${r.width}px`,
  height: `${r.height}px`,
})
/** The parts of the title page that do not travel: "Other templates", the sentence, its asks. */
const faceParts = () => [
  sideEl.value?.querySelector('.other'),
  ...[...(sideEl.value?.querySelector('.face')?.children ?? [])].filter(
    (x) => !x.matches('.lander, .rule, .title'),
  ),
]
const come = (el: Element | null | undefined, delay: number, duration = 360) =>
  rise(el, delay, duration, 8)

async function openCover(from: DOMRect, look: Look, m: Marks, leave: () => void) {
  if (still()) return
  await nextTick()
  const page = pageEl()
  const grow = growEl.value
  const slab = slabEl.value
  if (!page || !grow || !slab) return
  leave()
  const p = page.getBoundingClientRect()
  const to = slab.getBoundingClientRect()
  const end = getComputedStyle(slab).backgroundColor
  grow.hidden = false
  // The cover is drawn by the growing spine until it is there.
  slab.animate(
    [
      { backgroundColor: 'transparent', boxShadow: 'none' },
      { offset: 0.99, backgroundColor: 'transparent', boxShadow: 'none' },
      {},
    ],
    {
      duration: COVER_GROW,
    },
  )
  const g = grow.animate(
    [
      { ...at(p, from), borderRadius: look.borderRadius, backgroundColor: look.backgroundColor },
      { ...at(p, to), borderRadius: '0px', backgroundColor: end },
    ],
    { duration: COVER_GROW, easing: EASE_OPEN, fill: 'forwards' },
  )
  carry(m, { duration: COVER_GROW })
  faceParts().forEach((el, i) => come(el, 300 + i * 60))
  ;[...slab.children].forEach((el, i) => come(el, 420 + i * 60))
  come(page.querySelector('.foot'), 360)
  await g.finished.catch(() => {})
  grow.hidden = true
  g.cancel()
}

/**
 * Back on the shelf from the sentence ("Other templates"): the cover shrinks into its book on the
 * pile, the title and the heron go back to the shelf's head, and the shelf comes up around them.
 */
function coverToShelf(): (() => void) | null {
  const page = pageEl()
  const slab = slabEl.value
  if (!page || !slab) return null
  const m = marks()
  const from = slab.getBoundingClientRect()
  const look = getComputedStyle(slab).backgroundColor
  const away = ghost([...slab.children, ...faceParts()], '', { duration: 140 })
  return () => {
    away()
    const grow = growEl.value
    const spine = spineOf(peek.value)
    const to = boxOf(spine)
    carry(m, { duration: 520 })
    if (grow && spine && to) {
      const p = page.getBoundingClientRect()
      const css = getComputedStyle(spine)
      grow.hidden = false
      const g = grow.animate(
        [
          { ...at(p, from), borderRadius: '0px', backgroundColor: look },
          { ...at(p, to), borderRadius: css.borderRadius, backgroundColor: css.backgroundColor },
        ],
        { duration: 520, easing: EASE_OPEN, fill: 'forwards' },
      )
      spine.animate([{ opacity: 0 }, { opacity: 0, offset: 0.99 }, { opacity: 1 }], {
        duration: 520,
      })
      void g.finished
        .catch(() => {})
        .then(() => {
          grow.hidden = true
          g.cancel()
        })
    }
    ;[
      page.querySelector('.kicker'),
      page.querySelector('.shelf-intro'),
      page.querySelector('.shelf-filters'),
      page.querySelector('.rack'),
      page.querySelector('.peek'),
      page.querySelector('.at-shelf .foot'),
    ].forEach((el, i) => come(el, 200 + i * 50, 320))
  }
}

/**
 * The cover and the setup (sentence or last look, and the setup's steps): the title and the
 * cover's kicker travel between the title page and the setup's head, the cover folds away to the
 * left or unfolds from it, and the rest comes up after them.
 */
function coverToSetup(): (() => void) | null {
  const page = pageEl()
  if (!page) return null
  const m = marks()
  const cover = ghost([slabEl.value], '.slab-kicker', {
    frames: AWAY_LEFT,
    duration: 280,
  })
  const side = ghost([sideEl.value], '.title')
  return () => {
    cover()
    side()
    carry(m, { duration: 560 })
    const setup = page.querySelector('[data-testid=setup-screen]')
    setup?.querySelectorAll('.steps li').forEach((el, i) =>
      el.animate(
        [
          { opacity: 0, transform: 'translateX(-12px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 380, delay: 160 + i * 35, easing: EASE_OPEN, fill: 'backwards' },
      ),
    )
    ;[...(setup?.querySelector('.panel')?.children ?? [])].forEach((el, i) =>
      come(el, 220 + Math.min(i, 6) * 45),
    )
  }
}
function setupToCover(): (() => void) | null {
  const page = pageEl()
  if (!page) return null
  const m = marks()
  const away = ghost([page.querySelector('[data-testid=setup-screen]')], '', { duration: 180 })
  return () => {
    away()
    const slab = slabEl.value
    slab?.animate(
      [
        { clipPath: 'inset(0 100% 0 0)', opacity: 0.6 },
        { clipPath: 'inset(0 0 0 0)', opacity: 1 },
      ],
      { duration: 560, easing: EASE_OPEN, fill: 'backwards' },
    )
    carry(m, { duration: 560 })
    arrive(m, 180)
    ;[...(slab?.children ?? [])]
      .filter((x) => x !== slabKickerEl.value)
      .forEach((el, i) => come(el, 260 + i * 60))
    faceParts().forEach((el, i) => come(el, 300 + i * 60))
  }
}

// ---------------------------------------------------------------- the sentence

/** What the template sets up, for the rows under the sentence. */
const structure = computed(() =>
  bookTemplate.value ? templateStructures(bookTemplate.value, ui2.value).book : null,
)
/**
 * What a template starts a book with, row by row: its structure, its outline as the template will make it,
 * its cast, its notes and the Notebook. The sentence shows them for its answers; the shelf, for the
 * book looked at, before any answer.
 */
function rowsFor(
  k: AvailableTemplate<BookTemplate> | null,
  ans: Record<string, string>,
  length: number | null,
  b: typeof book.value,
) {
  const s = k ? templateStructures(k, ui2.value).book : null
  const p = k ? resolvedPlan(k, ans) : null
  // The Notebook the book starts with: the genre's, and what the template's answers turn on.
  const extensions = k ? templateExtensions(k, ans, defaultExtensions(b)) : defaultExtensions(b)
  // How many chapters and scenes the book starts with, as the template will make them.
  const size = k
    ? outlineSize(k, { book: s, target: length ?? p?.target ?? null, start: k.start, answers: ans })
    : { chapters: 1, scenes: 1, beats: false }
  const none = t('home.create.sentence.none')
  return [
    {
      id: 'structure',
      value: s?.name ?? none,
      hint: s
        ? t('home.create.sentence.structureHint', { parts: s.parts.length, beats: s.beats.length })
        : t('home.create.sentence.structureLater'),
    },
    {
      id: 'outline',
      value: t('templates.sheet.outline', {
        chapters: t('templates.sheet.chapters', size.chapters),
        scenes: t('templates.sheet.scenes', size.scenes),
      }),
      hint: t(
        `home.create.sentence.${k?.start === 'beats' ? 'outlineCards' : size.beats ? 'outlineBeats' : k?.binder?.folders.length ? 'outlineBinder' : 'outlineLater'}`,
      ),
    },
    {
      id: 'cast',
      // A couple is named after its two, "Lead 1 & Lead 2", as the book will have it.
      value: p?.cast.length
        ? (() => {
            const names = castNames(k!, ans)
            return p.cast.map((c) => fillNames(c.name, names)).join(' · ')
          })()
        : none,
      hint: t('home.create.sentence.castHint'),
    },
    {
      id: 'notes',
      // A process's notes too, made with the book (Snowflake planning's steps).
      value:
        p && k && [...p.notes, ...processNoteTitles(k, ui2.value)].length
          ? [...p.notes.map((x) => x.title), ...processNoteTitles(k, ui2.value)].join(' · ')
          : none,
      hint: t('home.create.sentence.notesHint'),
    },
    {
      id: 'notebook',
      value: extensions.map((x) => t(`world.extensions.${x}`)).join(' · '),
      hint: t('home.create.sentence.notebookHint'),
    },
  ]
}
const tiles = computed(() => rowsFor(bookTemplate.value, answers.value, target.value, book.value))

/** The cover on the left: the genre's colour, as on the shelf, and its name. */
const tone = computed(() => TONES[shelfTemplate.value ?? genre.value] ?? null)
const genreName = computed(() => {
  if (shelfTemplate.value && bookTemplate.value) return bookTemplate.value.name
  const g = genreDef(genre.value)
  if (g) return t(`book.genres.${g.id}`)
  return genre.value === 'non-fiction' ? t('book.nonFiction') : t('book.fiction')
})
const coverKicker = computed(() =>
  bookTemplate.value
    ? `${genreName.value} · ${t('home.create.shelf.kinds.genre')}`
    : genreName.value,
)
const coverLine = computed(
  () => bookTemplate.value?.description || t('home.create.shelf.noGenreLine'),
)
/** The structure's parts, as long as each is in the book. */
const lanes = computed(() =>
  (structure.value?.parts ?? []).map((x, i, all) => ({
    name: x.name,
    share: Math.max(1, x.to - (i > 0 ? all[i - 1]!.to : 0)),
  })),
)

// ---------------------------------------------------------------- steps

/**
 * The way from one step to another that no step plays itself: the cover and the setup, and back to
 * the shelf. Read before the step changes (what leaves, where the marks stand), played after.
 */
function turnOf(from: Step, to: Step): (() => void) | null {
  if (still() || from === to) return null
  const covered = (x: Step) => x === 'sentence' || x === 'review'
  if (covered(from) && to === 'setup') return coverToSetup()
  if (from === 'setup' && covered(to)) return setupToCover()
  if (from === 'sentence' && to === 'shelf') return coverToShelf()
  // With AI's idea has a page of its own, like a template's: nothing travels to it.
  const first = ['doors', 'blank'] as const
  if (first.includes(from as never) && first.includes(to as never))
    return inPlace(FIRST_PARTS[from as (typeof first)[number]].leaving, () =>
      FIRST_PARTS[to as (typeof first)[number]].arriving(),
    )
  return null
}

/**
 * The first page's own steps (the doors, Blank book's kinds, With AI's idea): what each puts under
 * the title, as it leaves and as it comes up, part by part.
 */
const FIRST_PARTS: Record<
  'doors' | 'blank' | 'spark',
  { leaving: () => (Element | null)[]; arriving: () => (Element | null | undefined)[] }
> = {
  doors: {
    leaving: () => [partOf('.ask'), partOf('.doors'), partOf('.door-default')],
    arriving: () => [partOf('.ask'), ...partsOf('.door'), partOf('.door-default')],
  },
  blank: {
    leaving: () => [partOf('.ask'), partOf('.blank-kinds'), partOf('.exts')],
    arriving: () => [
      partOf('.ask'),
      ...partsOf('.blank-kind .door-icon, .blank-kind .door-name, .blank-kind .door-hint'),
      partOf('.exts'),
    ],
  },
  spark: {
    leaving: () => [partOf('.spark-step')],
    arriving: () => [...(partOf('.spark-step')?.children ?? [])],
  },
}
const partOf = (sel: string) => pageEl()?.querySelector(sel) ?? null
const partsOf = (sel: string) => [...(pageEl()?.querySelectorAll(sel) ?? [])]

/**
 * A step on the same page: the heron and the title stay with it, travelling only as far as the
 * new step's height moves them; what was under them sinks away, and the new step's parts come up
 * where it stood, one after another.
 */
function inPlace(
  leaving: () => (Element | null)[],
  arriving: () => (Element | null | undefined)[],
) {
  const m = marks()
  const away = ghost(leaving())
  return () => {
    away()
    carry(m, { duration: 420 })
    riseAll(arriving(), { delay: 60, gap: 30, max: 10, duration: 300 })
  }
}

function go(to: Step) {
  // Back on the shelf from the sentence, the books are already there.
  if (to === 'shelf' && step.value === 'sentence') landed.value = true
  // Motion never stands in the way: a way that cannot be read is skipped, and the step changes.
  const from = step.value
  const turn = guarded(() => turnOf(from, to))
  step.value = to
  error.value = false
  // Gone on the shelf, the landing would play again when it comes back: from now on it stands
  // still, the drawing the landing ends on.
  pose.value = 'heron-still'
  if (turn) void nextTick(turn)
  // With the book already named, what comes next is telling Shiro about it: the caret waits there.
  if (to === 'spark' && title.value.trim()) return void nextTick(() => sparkEl.value?.focus())
  void nextTick(() =>
    (to === 'shelf'
      ? spineOf(peek.value)
      : to === 'blank'
        ? blankCard(blankKind.value)
        : to === 'kinds'
          ? kindCard(kindPeek.value)
          : to === 'setup'
            ? pageEl()?.querySelector<HTMLElement>(
                '[data-testid=setup-screen] .panel input, [data-testid=setup-screen] .panel textarea, [data-testid=setup-screen] .panel button',
              )
            : input.value
    )?.focus({ preventScroll: true }),
  )
}

function onEscape(e: KeyboardEvent) {
  if (step.value === 'doors') return close(e)
  e.preventDefault()
  // Making the book from the idea: Escape waits, as Back does, rather than leaving it half made.
  if (step.value === 'spark' && sparkLocked.value) return
  if (step.value === 'review') go('setup')
  else if (step.value === 'setup') setupBack()
  else if (step.value === 'sentence') go('shelf')
  else if (step.value === 'shelf') void shelfToKinds()
  else if (step.value === 'blank') blankToDoors()
  else if (step.value === 'spark') go('doors')
  else void kindsToDoors()
}

/**
 * Enter on the first step, wherever the focus is on the page: a form only submits by itself from
 * the title, so a door (a button, where Enter would only choose it again) or the paper around them
 * would otherwise do nothing. A menu, a link or another button keeps Enter for itself.
 */
function onPageEnter(e: KeyboardEvent) {
  if (e.isComposing || e.repeat || e.defaultPrevented) return
  // A setup question with the focus on the page itself (a chip clicked in WebKit gives a button no
  // focus): Enter goes on, as the foot says.
  if (
    step.value === 'setup' &&
    (e.target === e.currentTarget || (e.target as HTMLElement)?.tagName === 'FORM')
  ) {
    e.preventDefault()
    return submit()
  }
  // The page's listener can hear one key twice (it reaches two of the dialog's layers): once is
  // enough, or the doors' Enter would go on through the cards.
  if (!atStart.value) return
  const el = e.target as HTMLElement | null
  if (
    !el ||
    (el !== e.currentTarget &&
      el.tagName !== 'FORM' &&
      !el.closest('[data-door], [data-blank-kind]'))
  )
    return
  e.preventDefault()
  submit()
}

/**
 * The first step as a map of the page: the title, the doors under it, the primary button under
 * them. Down from the title goes to the chosen door. Among the doors, Left and Right move along
 * them (past a door that is not open yet, round from the last to the first), Home and End go to
 * the first and the last, and Up and Down go to the door above or under, where the doors wrap into
 * rows. Up from the top row goes back to the title, and Down from the bottom one to the primary
 * button, whose Up comes back to the chosen door. Moving onto a door chooses it, as in any radio
 * group, so Enter then starts from it.
 */
const doorEl = (d: Door) => pageEl()?.querySelector<HTMLElement>(`[data-door="${d}"]`) ?? null
const openDoors = (): Door[] => DOORS.value.filter((d) => !doorLocked(d))

function toDoor(d: Door) {
  door.value = d
  void nextTick(() => doorEl(d)?.focus())
}

/** The open door nearest above (-1) or under (1) the one given, when the doors wrap into rows. */
function doorBy(from: Door, dir: 1 | -1): Door | undefined {
  const here = doorEl(from)?.getBoundingClientRect()
  if (!here) return undefined
  let best: { d: Door; far: number } | undefined
  for (const d of openDoors()) {
    const r = doorEl(d)?.getBoundingClientRect()
    if (!r || d === from) continue
    const gap = dir > 0 ? r.top - here.bottom : here.top - r.bottom
    if (gap < -1) continue
    const far = gap * 4 + Math.abs(r.left + r.width / 2 - (here.left + here.width / 2))
    if (!best || far < best.far) best = { d, far }
  }
  return best?.d
}

function onDoorKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return
  if (!(e.target instanceof HTMLElement) || !e.target.closest('[data-door]')) return
  const on = openDoors()
  const i = Math.max(0, on.indexOf(door.value))
  let next: Door | undefined
  if (e.key === 'ArrowRight') next = on[(i + 1) % on.length]
  else if (e.key === 'ArrowLeft') next = on[(i - 1 + on.length) % on.length]
  else if (e.key === 'Home') next = on[0]
  else if (e.key === 'End') next = on[on.length - 1]
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const dir = e.key === 'ArrowDown' ? 1 : -1
    next = doorBy(door.value, dir)
    if (!next)
      return void (
        dir > 0 ? pageEl()?.querySelector<HTMLElement>('[data-testid=create-go]') : input.value
      )?.focus()
  } else return
  e.preventDefault()
  if (next) toDoor(next)
}

/** Down from the title goes to the doors, or to the cards. */
function onTitleKey(e: KeyboardEvent) {
  if (!atStart.value || e.key !== 'ArrowDown' || e.isComposing) return
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  e.preventDefault()
  if (step.value === 'kinds') return toKind(kindPeek.value)
  if (step.value === 'blank') return toBlankKind(blankKind.value)
  toDoor(openDoors().includes(door.value) ? door.value : openDoors()[0]!)
}

/** Up from the primary button on the first step goes back to the chosen door, or card. */
function onGoKey(e: KeyboardEvent) {
  if (!atStart.value || e.key !== 'ArrowUp') return
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  e.preventDefault()
  if (step.value === 'kinds') return toKind(kindPeek.value)
  if (step.value === 'blank') return extSwitches()[0]?.focus()
  toDoor(door.value)
}

/** The cards, as the doors: the same map of the page, the same keys. */
const kindCard = (g: Group) =>
  pageEl()?.querySelector<HTMLElement>(`.kind[data-kind-id="${g}"]`) ?? null
function toKind(g: Group) {
  kindPeek.value = g
  void nextTick(() => kindCard(g)?.focus())
}
function kindBy(from: Group, dir: 1 | -1): Group | undefined {
  const here = kindCard(from)?.getBoundingClientRect()
  if (!here) return undefined
  let best: { g: Group; far: number } | undefined
  for (const g of present.value) {
    const r = kindCard(g)?.getBoundingClientRect()
    if (!r || g === from) continue
    const gap = dir > 0 ? r.top - here.bottom : here.top - r.bottom
    if (gap < -1) continue
    const far = gap * 4 + Math.abs(r.left + r.width / 2 - (here.left + here.width / 2))
    if (!best || far < best.far) best = { g, far }
  }
  return best?.g
}
function onKindKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return
  if (!(e.target instanceof HTMLElement) || !e.target.closest('.kind')) return
  const on = present.value
  const i = Math.max(0, on.indexOf(kindPeek.value))
  let next: Group | undefined
  if (e.key === 'ArrowRight') next = on[(i + 1) % on.length]
  else if (e.key === 'ArrowLeft') next = on[(i - 1 + on.length) % on.length]
  else if (e.key === 'Home') next = on[0]
  else if (e.key === 'End') next = on[on.length - 1]
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const dir = e.key === 'ArrowDown' ? 1 : -1
    next = kindBy(kindPeek.value, dir)
    if (!next)
      return void (
        dir > 0 ? pageEl()?.querySelector<HTMLElement>('[data-testid=create-go]') : nameField()
      )?.focus()
  } else return
  e.preventDefault()
  if (next) toKind(next)
}

/**
 * The blank book's two cards, as the doors: Left and Right (Home, End) choose, Up goes back to the
 * title and Down on to the extensions. Among the extensions, Left and Right move along them, Up
 * goes back to the chosen card and Down on to the primary button.
 */
const blankCard = (k: BlankKind) =>
  pageEl()?.querySelector<HTMLElement>(`[data-blank-kind="${k}"]`) ?? null
function toBlankKind(k: BlankKind) {
  blankKind.value = k
  void nextTick(() => blankCard(k)?.focus())
}
const extSwitches = () => [
  ...(pageEl()?.querySelectorAll<HTMLElement>('[data-testid=create-extensions] [data-extension]') ??
    []),
]
function onBlankKindKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return
  if (!(e.target instanceof HTMLElement) || !e.target.closest('[data-blank-kind]')) return
  const i = BLANK_KINDS.indexOf(blankKind.value)
  const n = BLANK_KINDS.length
  if (e.key === 'ArrowRight') toBlankKind(BLANK_KINDS[(i + 1) % n]!)
  else if (e.key === 'ArrowLeft') toBlankKind(BLANK_KINDS[(i - 1 + n) % n]!)
  else if (e.key === 'Home') toBlankKind(BLANK_KINDS[0]!)
  else if (e.key === 'End') toBlankKind(BLANK_KINDS[n - 1]!)
  else if (e.key === 'ArrowDown') extSwitches()[0]?.focus()
  else if (e.key === 'ArrowUp') nameField()?.focus()
  else return
  e.preventDefault()
}
function onExtKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return
  const all = extSwitches()
  const i = all.indexOf(e.target as HTMLElement)
  if (i < 0) return
  if (e.key === 'ArrowRight') all[(i + 1) % all.length]?.focus()
  else if (e.key === 'ArrowLeft') all[(i - 1 + all.length) % all.length]?.focus()
  else if (e.key === 'Home') all[0]?.focus()
  else if (e.key === 'End') all[all.length - 1]?.focus()
  else if (e.key === 'ArrowUp') blankCard(blankKind.value)?.focus()
  else if (e.key === 'ArrowDown')
    pageEl()?.querySelector<HTMLElement>('[data-testid=create-go]')?.focus()
  else return
  e.preventDefault()
}

/**
 * On the first page, typing goes to the name wherever the focus has gone (a door, a card, the paper
 * around them): a letter, a space or a deletion puts the caret back at the end of the name and
 * lands there. A field, a menu or a list keeps its keys, and Space on a button other than a door or a
 * card (which Space would only choose again) still presses it.
 */
const lastName = ref<'title' | 'series'>('title')
const nameField = () =>
  (lastName.value === 'series' && inSeries.value ? seriesInput.value : input.value) ?? undefined
function onPageKey(e: KeyboardEvent) {
  // On Spark, a letter typed away from the title goes into the notes (StartSpark).
  if (step.value === 'spark') return void (leaving.value || sparkEl.value?.catchKey(e))
  if (!atStart.value || leaving.value || e.isComposing) return
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key.length !== 1 && e.key !== 'Backspace' && e.key !== 'Delete') return
  const el = e.target as HTMLElement | null
  if (
    el?.closest(
      'input, textarea, select, [contenteditable], [role=listbox], [role=menu], [role=combobox]',
    )
  )
    return
  if (
    e.key === ' ' &&
    el?.closest('button, a') &&
    !el.closest('[data-door], [data-blank-kind], .kind')
  )
    return
  const field = nameField()
  if (!field) return
  field.focus({ preventScroll: true })
  const end = field.value.length
  field.setSelectionRange(end, end)
}

/** The primary button on the first step says what Enter will do. */
const doorAction = computed(() =>
  door.value === 'blank' && defaultCover.value
    ? t('home.create.shelf.use', { name: defaultCover.value.name })
    : door.value === 'blank'
      ? t('home.create.next')
      : t(`home.create.doors.go.${door.value}`),
)

watch(open, (o) => {
  if (!o) return
  step.value = 'doors'
  door.value = 'blank'
  blankKind.value = 'fiction'
  blankExtensions.value = blankDefaults('fiction')
  extAbout.value = null
  pose.value = props.restore ? 'heron-still' : 'heron-land'
  title.value = ''
  format.value = 'prose'
  genre.value = 'fiction'
  shelfTemplate.value = null
  shape.value = 'book'
  peek.value = 'romance'
  shelfKind.value = 'fiction'
  kindPeek.value = 'fiction'
  lastName.value = 'title'
  landed.value = false
  // The book's language starts as Shiro's; the language menu changes it.
  language.value = langOf(locale.value)
  spelling.value = defaultSpelling(language.value)
  storage.value = firstPlace()
  aiSetup.value = ai.newBookSetup?.id ?? 'balanced'
  const r = props.restore
  inSeries.value = r ? r.series !== undefined : !!props.series
  seriesName.value = r?.series ?? ''
  if (r) {
    title.value = r.title
    if (r.book) {
      format.value = r.book.format
      genre.value = r.book.genre ?? (r.book.fiction ? 'fiction' : 'non-fiction')
      shape.value = r.book.shape
    } else {
      genre.value =
        r.type === 'memoir' ? 'memoir' : r.type === 'non-fiction' ? 'non-fiction' : 'fiction'
      shape.value = r.type === 'short-stories' ? 'collection' : 'book'
    }
    language.value = r.language
    // Customize everything on a template from the shelf comes back to its sentence.
    if (
      r.template &&
      (shelfTemplates(ui2.value).some((k) => k.id === r.template) || ownWithSetup(r.template))
    )
      shelfTemplate.value = r.template
    // Back from the template sheet: where the writer was, the sentence when a genre was chosen.
    step.value =
      r.book?.genre || r.book?.fiction === false || shelfTemplate.value ? 'sentence' : 'doors'
    if (step.value === 'doors' && r.template) door.value = 'template'
    // After the watchers, which reset the spelling and the template's answers.
    void nextTick(() => {
      spelling.value = r.spelling
      if (r.answers) answers.value = { ...answers.value, ...r.answers }
      if (r.target) target.value = r.target
    })
    storage.value = r.e2e ? 'sealed' : (r.storage ?? firstPlace())
    if (r.aiSetup) aiSetup.value = r.aiSetup
  }
  // From a template: straight on to what the writer is writing.
  if (!r && props.start === 'shelf') {
    door.value = 'template'
    step.value = 'kinds'
    shelfKind.value = 'fiction'
    kindPeek.value = 'fiction'
    peek.value = covers.value[0]!.id
    landed.value = true
    pose.value = 'heron-still'
  }
  error.value = false
  busy.value = false
  sparkMade.value = false
  sparkError.value = ''
  settled.value = false
  leaving.value = false
  homing.value = false
})

let asked = 0
/** Arrow keys move along the places, as in any radio group, past one that cannot be chosen. */
function pickPlace(by: 1 | -1) {
  const places = placeChoices.value
  const n = places.length
  const i = places.indexOf(place.value)
  const next = Array.from({ length: n - 1 }, (_, k) => places[(((i + by * (k + 1)) % n) + n) % n])
    .filter((p): p is Place => !!p)
    .find((p) => !unavailable.value[p])
  if (!next) return
  placeMoved.value = true
  aiMovedOff.value = false
  storage.value = next
  void nextTick(() =>
    pageEl()
      ?.querySelector<HTMLElement>(`[data-testid="create-storage"] [data-place="${next}"]`)
      ?.focus(),
  )
}
async function refreshLocation() {
  if (!open.value || !backend.newProjectLocation) return
  const k = ++asked
  const path = await backend.newProjectLocation(title.value).catch(() => '')
  if (k === asked) location.value = path
}
watch([open, title], refreshLocation, { immediate: true })
async function changeLocation() {
  if (await backend.pickNewProjectLocation?.()) await refreshLocation()
}

const still = () => motion.value === 'reduce'
const COVER_RADIUS = '4px 7px 7px 4px'

function frame(r: DOMRect | { left: number; top: number; width: number; height: number }) {
  return { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }
}

/** Grows out of the blank book, then shows the title with the caret in it. */
async function onOpen(e: Event) {
  e.preventDefault()
  await nextTick()
  const el = pageEl()
  const done = () => {
    settled.value = true
    void nextTick(() => firstField()?.focus())
  }
  if (!el || still()) return done()
  const to = el.getBoundingClientRect()
  const radius = getComputedStyle(el).borderRadius
  const grow = props.from
    ? el.animate(
        [
          { ...frame(props.from), borderRadius: COVER_RADIUS },
          { ...frame(to), borderRadius: radius },
        ],
        { duration: 620, easing: EASE_OPEN },
      )
    : el.animate(
        [
          { opacity: 0, scale: 0.98 },
          { opacity: 1, scale: 1 },
        ],
        {
          duration: 260,
          easing: EASE_OPEN,
        },
      )
  window.setTimeout(done, props.from ? 420 : 120)
  await grow.finished.catch(() => {})
}

let closing = false
/** Shrinks back into the blank book; nothing is made. */
async function close(e?: Event) {
  e?.preventDefault()
  if (closing || busy.value) return
  closing = true
  const el = pageEl()
  settled.value = false
  if (el && !still()) {
    const at = el.getBoundingClientRect()
    const radius = getComputedStyle(el).borderRadius
    const to =
      props.from && document.contains(document.querySelector('[data-testid="new-project-card"]'))
        ? (document
            .querySelector('[data-testid="new-project-card"] .blank')
            ?.getBoundingClientRect() ?? props.from)
        : null
    const anim = to
      ? el.animate(
          [
            { ...frame(at), borderRadius: radius },
            { ...frame(to), borderRadius: COVER_RADIUS },
          ],
          { duration: 460, easing: EASE_CLOSE, fill: 'forwards' },
        )
      : el.animate([{ opacity: 1 }, { opacity: 0, scale: 0.98 }], {
          duration: 200,
          easing: EASE_CLOSE,
          fill: 'forwards',
        })
    // Its heron does not shrink with the page: it goes home to the blank book, stepping down to
    // the water as the page closes under it. Not from the shelf, which has no heron.
    const svg = lander.value?.querySelector('svg')
    if (to && svg && lander.value && step.value !== 'shelf') {
      emit('home', {
        paths: shiftPaths(heronPose(svg), heronOffset(svg)),
        at: spotOf(lander.value, svg),
        on: at,
        paper: () => (el.isConnected ? el.getBoundingClientRect() : to),
      })
      homing.value = true
    }
    await anim.finished.catch(() => {})
  }
  closing = false
  open.value = false
}

/** Where the caret goes: the series' name first for a new series, the spine looked at on the shelf. */
function firstField(): HTMLElement | undefined {
  if (step.value === 'shelf') return spineOf(peek.value) ?? undefined
  if (step.value === 'kinds') return kindCard(kindPeek.value) ?? undefined
  if (step.value === 'blank') return blankCard(blankKind.value) ?? undefined
  return (inSeries.value ? seriesInput.value : undefined) ?? input.value
}

/** The series' name as typed, or the placeholder's when there is none. */
function seriesTitle(): string {
  return seriesName.value.trim() || t('home.create.series.untitled')
}

function draft(): NewProjectDraft {
  return {
    ...(inSeries.value ? { series: seriesName.value.trim() } : {}),
    title: title.value.trim(),
    type: type.value,
    book: book.value,
    language: language.value,
    spelling: spelling.value,
    storage: place.value === 'local' ? 'local' : 'cloud',
    ...(place.value === 'sealed' ? { e2e: true } : {}),
    ...(bookTemplate.value ? { answers: answers.value, target: target.value } : {}),
    ...(showAi.value ? { aiSetup: aiSetup.value } : {}),
  }
}

/** Customize everything: the template sheet, on this template, with what the sentence has. */
function customize() {
  if (busy.value || !bookTemplate.value) return
  emit('template', { ...draft(), template: bookTemplate.value.id })
}

/**
 * Blank book: on to what it is, fiction or non-fiction, and the extensions it starts with, on the
 * same page. The title, the heron and the foot stay; the ask and the cards come up in the doors'
 * place (`inPlace`).
 */
function toBlank() {
  // Blank book is the door of the writer's default template, when they set one.
  if (defaultCover.value) {
    void dropSparkBook()
    return emit('template', { ...draft(), template: defaultCover.value.id })
  }
  go('blank')
}

/** Back from what the blank book is to the doors, Blank book still chosen. */
function blankToDoors() {
  go('doors')
  door.value = 'blank'
  void nextTick(() => doorEl('blank')?.focus({ preventScroll: true }))
}

/** A blank book: no genre, no template, one chapter and its first scene or section. */
function startBlank() {
  format.value = 'prose'
  genre.value = blankKind.value
  shelfTemplate.value = null
  shape.value = 'book'
  door.value = 'blank'
  void create()
}

/**
 * Enter in the book's title over Spark: the notes are next, so it goes down to them. Only Cmd+Enter
 * (Ctrl+Enter) starts, as from the notes and as the hint says; the form would otherwise take a plain
 * Enter in the title as the primary button.
 */
function titleEnter(e: KeyboardEvent) {
  if (e.isComposing) return
  e.preventDefault()
  if (e.metaKey || e.ctrlKey) return void sparkEl.value?.read()
  sparkEl.value?.focus()
}

/** Enter, or the primary button: what the step it is on does. */
function submit() {
  if (busy.value || sparkMade.value) return
  if (step.value === 'review') return void create()
  if (step.value === 'setup') {
    // The last question, left unanswered, leaves its default as the others do.
    if (!setupEl.value?.last) return setupEl.value?.next()
    if (!setupEl.value.canGo) setupEl.value.skip()
    return go('review')
  }
  if (step.value === 'sentence') return hasSetup.value ? void toSetup() : void create()
  if (step.value === 'shelf') return usePeek()
  if (step.value === 'kinds') return void openKind(kindPeek.value)
  if (step.value === 'blank') return startBlank()
  if (step.value === 'spark') return sparkEl.value?.read()
  if (door.value === 'blank') return void toBlank()
  if (door.value === 'template') return void toKinds()
  if (door.value === 'import') {
    void dropSparkBook()
    return emit('import')
  }
  if (door.value === 'carnet') {
    void dropSparkBook()
    return void createCarnet()
  }
  if (door.value === 'ai' && !doorLocked('ai')) return void go('spark')
}

/**
 * The heron takes off from where it stands and flies out over the top of the page while everything
 * but the title and its rule goes. Resolves once it is gone.
 */
async function depart(): Promise<void> {
  if (still()) return
  // On the sentence the cover goes too, as the heron leaves.
  const from = lander.value?.querySelector('svg')
  const page = pageEl()
  const fly = flyer.value
  if (!from || !page || !fly) return
  const pose = heronPose(from)
  leaving.value = true
  input.value?.blur()
  await nextTick()
  const svg = fly.querySelector('svg')
  if (!svg) return
  // Where it stands, not where an earlier take-off (a book that could not be made) left it.
  fly.style.transform = 'none'
  const p = page.getBoundingClientRect()
  const l = fly.getBoundingClientRect()
  // Up off the rule and away towards the top right corner of the page, going off into the
  // distance: it has faded into the paper before it gets there.
  await flyOff(svg, fly, pose, {
    to: { x: (p.right - l.left) * 0.8, y: -(l.bottom - p.top) * 0.85 },
  })
}

/**
 * The last look (step 'review'): the sentence's title page, the cover holding what the setup made
 * of the book: the pitch, the leads, the tropes (when it asks for them), the shape and the reader's
 * promises.
 */
const review = computed(() => {
  const k = bookTemplate.value
  if (!k || !k.steps.length) return null
  const a = answers.value
  const names = castNames(k, a)
  // The cards and promises name who is not named yet by their role ("the mentor", 3.3).
  const called = setupNames(k, a)
  const pick = (id: string) => {
    const q = k.ask.find((x) => x.id === id)
    const c = q?.choices.find((x) => x.id === (a[id] ?? q.default))
    return c && c.id !== 'open' ? c.label : ''
  }
  // A romance's two leads, with their archetypes; a template with no leads block (a thriller, a
  // horror) shows the cast its setup named, in the order it asked.
  const couple = k.extras.leads.length > 0
  const leads = couple
    ? k.extras.leads.map((id) => ({
        name: names.get(`cast.${id}`) ?? '',
        kind: pick(`${id}-type`),
      }))
    : k.ask
        .filter((q) => q.type === 'name' && q.into?.startsWith('cast.'))
        .map((q) => {
          // By role: the entry template the character is made from ("Suspect"), so the culprit
          // stands among the suspects and the last look gives nothing away
          // (docs/templates/README.md, “Setup screens”). Its cast, and the cast its answers bring
          // ("A slow romance" brings the love interest).
          const cast = [
            ...(k.binder?.cast ?? []),
            ...k.ask.flatMap((x) => x.choices.flatMap((c) => c.cast ?? [])),
          ]
          const made = cast.find((c) => c.slot === q.into)?.template
          const role = k.templates.find((x) => x.kind === 'entry' && x.id === made)?.name
          // Roles in the order the template's cast has them, the lead first; names within one.
          const at = cast.findIndex((c) => c.template === made)
          return {
            // Only a name the writer gave: an unnamed culprit would be called "Culprit".
            name: (a[q.id] ?? '').trim() ? (names.get(q.into!) ?? '') : '',
            kind: role ?? '',
            at: at < 0 ? cast.length : at,
          }
        })
        .filter((l) => l.name)
        .sort((x, y) => x.at - y.at || x.name.localeCompare(y.name))
        .map(({ name, kind }) => ({ name, kind }))
  const book = structure.value
  const cards = beatCards(k, book, a)
  /** What an answer puts in the book: its cards, characters and notes, and the cards it moves. */
  const adds = (c: TemplateChoice) => {
    const moved = Object.entries(c.moves ?? {}).flatMap(([id, at]) => {
      const card = cards.find((x) => x.id === id)
      return card
        ? [
            t('home.create.review.adds.move', {
              name: fillSetupNames(card.name, called, language.value),
              at,
            }),
          ]
        : []
    })
    return [
      c.beats?.length && t('home.create.review.adds.cards', c.beats.length),
      c.cast?.length && t('home.create.review.adds.cast', c.cast.length),
      c.notes?.length && t('home.create.review.adds.notes', c.notes.length),
      ...moved,
    ]
      .filter(Boolean)
      .join(', ')
  }
  const tq = k.ask.find((q) => q.type === 'tropes')
  const tropes = tq ? tq.choices.filter((c) => answerList(a[tq.id]).includes(c.id)) : []
  const pq = k.ask.find((q) => q.type === 'text' && q.into?.startsWith('note.'))
  const lead = new Set(k.extras.leads.flatMap((id) => [`${id}-type`]))
  const shape = k.ask
    .filter((q) => q.type === 'choice' && !lead.has(q.id))
    .flatMap((q) => {
      const c = q.choices.find((x) => x.id === (a[q.id] ?? q.default))
      // The question asked over its answer: "Not for now" or "One" says little on its own.
      return c && c.id !== 'open'
        ? [{ id: q.id, question: q.question, label: c.label, adds: adds(c) }]
        : []
    })
  // The chapters the book starts with, as the template will make them: a chapter holds two or
  // three of the cards, and a book in parts opens each part on a chapter of its own.
  const size = outlineSize(k, { book, target: target.value, start: k.start, answers: a })
  return {
    pitch: pq ? (a[pq.id] ?? '').trim() : '',
    leads,
    couple,
    /** Whether it asks for tropes at all: a template that does not has no Tropes row. */
    asksTropes: !!tq,
    tropes: tropes.map((c) => ({ id: c.id, label: c.label, adds: adds(c) })),
    shape,
    chapters: size.chapters,
    promises: readerPromises(k, book, a).map((p) => ({
      ...p,
      name: fillSetupNames(p.name, called, language.value),
    })),
  }
})

/**
 * While the book is made, what is being made: a template's book takes a few seconds, and the page
 * says so rather than showing the title alone (docs/templates/README.md, “Setup screens”).
 */
const making = computed(() => {
  const k = bookTemplate.value
  if (!k) return ''
  const n = outlineSize(k, {
    book: structure.value,
    target: target.value,
    start: k.start,
    answers: answers.value,
  }).chapters
  return n ? t('home.create.makingChapters', { n }, n) : t('home.create.making')
})

/** Back on the setup: its step before, or the sentence from its first. */
/**
 * Next waits for an answer, as the first run's Continue does: a click on it does nothing until the
 * question holds one (Skip is beside it). Enter still goes on, leaving the question to its default;
 * the form's own Enter press comes as a click with no pointer behind it.
 */
function waitsForAnswer(e: MouseEvent) {
  if (step.value === 'setup' && setupEl.value?.skippable && e.detail > 0) e.preventDefault()
}
function setupBack() {
  if (setupEl.value?.index) setupEl.value.back()
  else go('sentence')
}

// ---------------------------------------------------------------- with AI

const sparkEl = ref<InstanceType<typeof StartSpark>>()
/**
 * What the writer gives With AI is the page's, not the box's: back to the doors to check a choice
 * and again, New project closed and opened, a reload, it is all still there, files too. Kept on this
 * device for the account signed in (or none), never for an encrypted book (useSparkDraft).
 */
const sparkDraft = useSparkDraft({
  key: () => `new-book:${backend.cloud?.state.account?.id ?? 'here'}`,
  sealed: () => place.value === 'sealed',
})
// The title goes with the notes: an untitled page takes the draft's back.
watch(title, (v) => {
  if (step.value === 'spark') sparkDraft.draft.title = v
})
function titleFromDraft() {
  if (step.value === 'spark' && !title.value.trim() && sparkDraft.draft.title)
    title.value = sparkDraft.draft.title
}
watch(() => [step.value, sparkDraft.loaded.value, sparkDraft.draft.title], titleFromDraft)
/** What With AI does, on its idea page's cover. */
const SPARK_ROWS = ['reading', 'steps', 'book', 'board'] as const

/**
 * Set once the book is made from the idea and Home is opening it: the page stays up a few seconds
 * more, and the button stays locked on "Starting…" so a second press can't make it twice.
 */
const sparkMade = ref(false)
/** Make the book is under way, or done: the words, the files, the button and Cmd+Enter wait. */
const sparkLocked = computed(() => busy.value || sparkMade.value)
/** Why the last Make the book failed, in the page's words; '' when nothing failed. */
const sparkError = ref('')
/**
 * The book a Start made that failed after it was created, and where it was made: the next press
 * goes on in it rather than making a second one, while the page still puts the book there.
 */
const sparkBook = ref<{ id: string; where: string } | null>(null)
/**
 * The book a failed Start made goes: the page now puts the book elsewhere, or the writer took
 * another door. Left, it would stay on Home as a blank book with some uploads.
 */
async function dropSparkBook() {
  const b = sparkBook.value
  sparkBook.value = null
  if (b && workspace.projects.some((p) => p.id === b.id))
    await workspace.remove(b.id).catch(() => {})
}
// Another door taken (a blank book, a template, an import): the idea's book is not the one.
watch(step, (s) => {
  if (s !== 'spark' && s !== 'doors' && sparkBook.value) void dropSparkBook()
})

/**
 * Read it (docs/start-with-ai, "Read it: the book is made"): the book is made where the first page
 * puts it, the files go on its Uploads board, the braindump waits in it, and it opens on its Board
 * with Reading under way.
 */
async function readIt(text: string, files: File[]) {
  if (sparkLocked.value) return
  busy.value = true
  error.value = false
  sparkError.value = ''
  try {
    if (place.value === 'sealed' && !(await encryption.ready())) return
    const inText = await wordsIn(t, language.value)
    const named = title.value.trim() || inText('home.create.untitled')
    // A book an earlier press made, still there and where the page still says, is the one; made
    // elsewhere (another place, language or series), it goes and a new one is made.
    const where = sparkWhere({
      place: place.value,
      spelling: spelling.value,
      series: inSeries.value ? seriesTitle() : null,
    })
    if (sparkBook.value && sparkBook.value.where !== where) await dropSparkBook()
    const made =
      sparkBook.value && workspace.projects.some((p) => p.id === sparkBook.value!.id)
        ? sparkBook.value.id
        : null
    const id =
      made ??
      (await workspace.create(
        {
          title: named,
          // Prose fiction, a book, no genre: never what a template looked at left on the page.
          type: SPARK_TYPE,
          book: sparkShape(),
          start: true,
          language: language.value,
          spelling: spelling.value,
          starter: { chapter: inText('write.firstChapter') },
          storage: place.value === 'local' ? 'local' : 'cloud',
          ...(place.value === 'sealed' ? { e2e: true } : {}),
          origin: 'blank',
        },
        inSeries.value ? { series: seriesTitle() } : {},
      ))
    if (!id) {
      sparkError.value = t('start.spark.failed')
      return
    }
    sparkBook.value = { id, where }
    const fs = await backend.fs(id)
    const v = await Vault.open(fs)
    if (made && v.project.title !== named) await v.saveProject({ title: named })
    const world = await World.open(fs, notebookRoot(v.project))
    const saved = []
    const failed: string[] = []
    for (const f of files) {
      const att = await saveUpload(
        world,
        { name: f.name, bytes: await fileBytes(f) },
        langOf(v.project.language),
      ).catch(() => null)
      if (att) saved.push(att)
      else failed.push(f.name)
    }
    // A file that could not be saved is named, and the draft waits with it: Reading never runs
    // without what the writer gave. The next press goes on in the same book.
    if (failed.length) {
      sparkError.value = t('start.spark.filesFailed', { names: failed.join(', ') }, failed.length)
      return
    }
    await writeSetup(fs, { braindump: text, files: saved })
    const s: SettingUp = {
      by: 'ai',
      step: 'reading',
      label: t('start.steps.reading'),
      workflow: 'idea-to-draft',
      // Made as fiction for now: Reading sets the kind, and the Notebook lens waits for it.
      kind: 'unread',
    }
    await saveSettingUp(fs, s)
    rememberSettingUp(id, s, place.value === 'sealed')
    if (!ai.off) await ai.notedNewBook(id, aiSetup.value)
    // The book holds the notes now: the draft has done its work.
    await sparkDraft.done()
    await workspace.refresh()
    sparkBook.value = null
    sparkMade.value = true
    emit('created', id, 'board')
    window.setTimeout(() => {
      open.value = false
      sparkDraft.reset()
    }, 6000)
  } catch {
    sparkError.value = t('start.spark.failed')
  } finally {
    busy.value = false
  }
}

/**
 * A file given to the idea that looks like a manuscript: From a file or folder takes it, as if
 * just picked there (docs/start-with-ai, "Spark").
 */
function importDraft(f: File) {
  importHandoff.value = draftSource(f)
  void dropSparkBook()
  emit('import')
}

// ---------------------------------------------------------------- setting up

/**
 * The book made when its setup screen opened (docs/start-with-ai, "From a template, resumable"): the
 * writer can stop at any step and find it on Home, "Setting up · The leads". Make the book makes it
 * from the template, as a book created from it.
 */
const setupBook = ref<string | null>(null)

/** Opens the setup screen, the book made first. */
async function toSetup() {
  if (!setupBook.value) {
    if (busy.value) return
    busy.value = true
    error.value = false
    try {
      if (place.value === 'sealed' && !(await encryption.ready())) return
      const inText = await wordsIn(t, language.value)
      setupBook.value = await workspace.create(
        {
          title: title.value.trim() || inText('home.create.untitled'),
          type: type.value,
          book: book.value,
          start: true,
          language: language.value,
          spelling: spelling.value,
          starter: { chapter: inText('write.firstChapter') },
          storage: place.value === 'local' ? 'local' : 'cloud',
          ...(place.value === 'sealed' ? { e2e: true } : {}),
          origin: 'template',
        },
        inSeries.value ? { series: seriesTitle() } : {},
      )
      if (setupBook.value) {
        await saveSetup()
        await workspace.refresh()
      }
    } catch {
      error.value = true
    } finally {
      busy.value = false
    }
    if (!setupBook.value) return
  }
  go('setup')
}

/** Where the setup stands, kept in the book: the step, the answers, the length. */
const saveSetup = () => saveSetupOf(setupBook.value)
async function saveSetupOf(id: string | null) {
  const k = bookTemplate.value
  if (!id || !k) return
  const at = setupStep.value || k.steps[0]?.id || 'setup'
  const s: SettingUp = {
    by: 'template',
    step: at,
    ...(k.steps.find((x) => x.id === at)?.title
      ? { label: k.steps.find((x) => x.id === at)!.title }
      : {}),
    template: k.id,
    answers: { ...answers.value },
    ...(target.value ? { target: target.value } : {}),
  }
  await saveSettingUp(await backend.fs(id), s).catch(() => {})
  rememberSettingUp(id, s, place.value === 'sealed')
}
let saving: ReturnType<typeof setTimeout> | undefined
watch(
  [answers, target, setupStep, () => bookTemplate.value?.id],
  () => {
    if (!setupBook.value) return
    clearTimeout(saving)
    saving = setTimeout(() => void saveSetup(), 500)
  },
  { deep: true },
)

// Closed with a setup under way: where it stands is kept, Home shows it, and the page forgets
// the book, which waits on Home to be opened again.
watch(open, (o) => {
  const id = setupBook.value
  if (o || !id) return
  clearTimeout(saving)
  setupBook.value = null
  void saveSetupOf(id).then(() => workspace.refresh())
})

/** The template in the book's own language: the writer's own, a shelf one, or the genre's. */
function templateIn(lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): BookTemplate | null {
  return (
    ownWithSetup(shelfTemplate.value) ??
    shelfTemplates(lang).find((x) => x.id === shelfTemplate.value) ??
    genreTemplate(book.value, lang)
  )
}

/** Makes the book set up so far from its template, with the answers given: its id, or null. */
async function finishSetup(id: string): Promise<string | null> {
  clearTimeout(saving)
  const fs = await backend.fs(id)
  const v = await Vault.open(fs)
  const lang = langOf(v.project.language)
  const k = templateIn(lang)
  if (!k) return null
  const world = await World.open(fs, notebookRoot(v.project))
  const own = ownWithSetup(shelfTemplate.value)
  const { book: bookStructure, scene } = own ? structuresOf(own) : templateStructures(k, lang)
  await addFromTemplate(v, {
    template: k,
    answers: answers.value,
    available: templates.forNewProject(lang).items,
    book: bookStructure,
    scene,
    world,
    ...(target.value ? { target: target.value } : {}),
  })
  const name = title.value.trim()
  if (name && name !== v.project.title) await v.saveProject({ title: name })
  await setSettingUp(v, null)
  rememberSettingUp(id, null)
  setupBook.value = null
  await workspace.refresh()
  return id
}

/**
 * A Carnet (docs/specs/2026-12-06-carnet.md): the title, the language and where it lives, nothing
 * about a book. It opens on its outline, with one page saying what a Carnet is.
 */
async function createCarnet() {
  if (busy.value) return
  busy.value = true
  error.value = false
  if (place.value === 'sealed' && !(await encryption.ready())) {
    busy.value = false
    return
  }
  const gone = depart()
  try {
    const inText = await wordsIn(t, language.value)
    const id = await workspace.create({
      title: title.value.trim() || inText('carnet.untitled'),
      type: 'carnet',
      language: language.value,
      spelling: spelling.value,
      welcome: { title: inText('carnet.welcome.title'), body: inText('carnet.welcome.body') },
      storage: place.value === 'local' ? 'local' : 'cloud',
      ...(place.value === 'sealed' ? { e2e: true } : {}),
      origin: 'blank',
    })
    await gone
    if (id) {
      emit('created', id, 'world')
      window.setTimeout(() => (open.value = false), 6000)
    } else leaving.value = false
  } catch {
    error.value = true
    leaving.value = false
  } finally {
    busy.value = false
  }
}

async function create() {
  if (busy.value) return
  busy.value = true
  error.value = false
  // An encrypted book is made on an unlocked device: encryption is set up, or this device
  // unlocked, before anything is created. Backing out leaves the page as it is.
  if (place.value === 'sealed' && !(await encryption.ready())) {
    busy.value = false
    return
  }
  const gone = depart()
  try {
    // File names follow the project's language, not the interface's.
    const inText = await wordsIn(t, language.value)
    const id = setupBook.value
      ? await finishSetup(setupBook.value)
      : await workspace.create(
          {
            title: title.value.trim() || inText('home.create.untitled'),
            type: type.value,
            book: book.value,
            // A blank book starts with the extensions the writer left on.
            ...(step.value === 'blank' ? { extensions: [...blankExtensions.value] } : {}),
            // The passes for this kind of book, and the genre's structures and target.
            start: true,
            setup: {
              answers: answers.value,
              ...(bookTemplate.value && target.value ? { target: target.value } : {}),
              ...(shelfTemplate.value ? { template: shelfTemplate.value } : {}),
              ...(ownWithSetup(shelfTemplate.value)
                ? {
                    from: ownWithSetup(shelfTemplate.value)!,
                    structures: structuresOf(ownWithSetup(shelfTemplate.value)!),
                  }
                : {}),
            },
            language: language.value,
            spelling: spelling.value,
            starter: {
              chapter: inText('write.firstChapter'),
            },
            storage: place.value === 'local' ? 'local' : 'cloud',
            ...(place.value === 'sealed' ? { e2e: true } : {}),
            origin: bookTemplate.value ? 'template' : 'blank',
          },
          inSeries.value ? { series: seriesTitle() } : {},
        )
    if (id && !ai.off) await ai.notedNewBook(id, aiSetup.value)
    await gone
    if (id && ui.shiroOpen) {
      // The new book's first page is quiet: Ask Shiro comes back with the first words.
      ui.shiroOpen = false
      ui.shiroAfterWords = id
    }
    if (id) {
      // A template's book opens on its Board, where its outline and beats are laid out to look
      // over first; a blank book opens in Write, its title page grown from this one.
      const lens = bookTemplate.value ? 'board' : 'write'
      const page = pageEl()
      const rule = ruleEl.value
      const name = input.value
      if (lens === 'write' && leaving.value && page && rule && name)
        ui.arrival = {
          project: id,
          page: page.getBoundingClientRect(),
          title: textBox(name),
          rule: rule.getBoundingClientRect(),
          at: Date.now(),
        }
      emit('created', id, lens)
      // Home leaves once the book is open, and the page goes with it; until then it stays as it is.
      window.setTimeout(() => (open.value = false), 6000)
    } else leaving.value = false
  } catch {
    error.value = true
    leaving.value = false
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        ref="content"
        class="title-page"
        :class="{ settled, leaving, homing }"
        :aria-describedby="undefined"
        data-testid="new-project-page"
        :data-step="step"
        @open-auto-focus="onOpen"
        @escape-key-down="onEscape"
        @keydown.enter="onPageEnter"
        @keydown="onPageKey"
        @pointer-down-outside="close"
        @interact-outside.prevent
      >
        <form
          class="inner"
          :class="[
            `at-${step}`,
            { 'at-sentence': step === 'review' || step === 'spark' || step === 'setup' },
          ]"
          @submit.prevent="submit"
        >
          <template v-if="headed">
            <span class="lander" aria-hidden="true">
              <span ref="lander" class="layer stand"><BrandArt :name="pose" /></span>
              <span ref="flyer" class="layer fly"><BrandArt name="heron-takeoff" /></span>
            </span>
            <span ref="ruleEl" class="rule" aria-hidden="true" />
          </template>
          <DialogTitle class="kicker" :class="{ 'sr-only': !headed }">{{
            inSeries ? t('home.create.series.title') : t('home.create.title')
          }}</DialogTitle>

          <!-- 2. The shelf -->
          <div v-if="step === 'shelf'" class="shelf" data-testid="create-shelf">
            <span ref="shelfTitle" class="title shelf-title" :class="{ untitled: !title.trim() }">{{
              title.trim() || t('home.create.untitled')
            }}</span>
            <div class="shelf-intro">
              <p class="ask">{{ t('home.create.shelf.ask') }}</p>
              <p class="shelf-lead">{{ t('home.create.shelf.lead') }}</p>
            </div>
            <div class="shelf-body">
              <TextFilters
                :model-value="shelfKind"
                class="shelf-filters"
                data-testid="create-filters"
                :label="t('home.create.shelf.filtersLabel')"
                :options="filters"
                @update:model-value="switchKind"
              />
              <div class="rack" :class="{ landed }">
                <div ref="rackEl" class="rack-row" @keydown="onSpineKey">
                  <div
                    v-for="g in groups"
                    :key="g.key"
                    class="group"
                    role="group"
                    :aria-label="g.label"
                    :data-shelf="g.id"
                    :data-category="g.category ?? undefined"
                  >
                    <!-- The group's books lie on a pile, their names across: the one looked at
                         slides out and drops its ribbon, and is told about beside the pile. -->
                    <div class="group-spines book-pile">
                      <button
                        v-for="(c, ci) in g.covers"
                        :key="`${c.kind}-${c.id}`"
                        type="button"
                        class="spine cloth-book"
                        :class="{
                          looked: peek === c.id,
                          pulled: peek === c.id,
                          linen: !clothFor(c) && c.kind !== 'placeholder',
                          dashed: c.kind === 'placeholder',
                        }"
                        :style="bookStyle(c, ci, g.covers.length)"
                        :data-cover="c.id"
                        :data-kind="c.kind"
                        :tabindex="peek === c.id ? 0 : -1"
                        :aria-label="
                          c.kind === 'placeholder'
                            ? c.name
                            : t('home.create.shelf.spine', { name: c.name })
                        "
                        :aria-describedby="peek === c.id ? 'create-peek' : undefined"
                        :disabled="busy"
                        @pointermove="landed && (peek = c.id)"
                        @focus="peek = c.id"
                        @click="pickCover(c, $event.currentTarget)"
                      >
                        <component
                          :is="TEMPLATE_ICON_COMPONENTS[c.icon!]"
                          v-if="c.icon"
                          class="spine-icon"
                          :size="16"
                          :stroke-width="1.6"
                          aria-hidden="true"
                          :data-icon="c.icon"
                        />
                        <span class="spine-name cloth-title" aria-hidden="true"
                          >{{ c.kind === 'placeholder' ? '+ ' : '' }}{{ c.name }}</span
                        >
                        <span class="cloth-hint" aria-hidden="true">{{ hintOf(c) }}</span>
                        <span class="cloth-ribbon" aria-hidden="true" />
                      </button>
                    </div>
                    <span class="group-label" aria-hidden="true">{{ g.label }}</span>
                  </div>
                </div>
              </div>
              <section
                id="create-peek"
                class="peek"
                data-testid="create-peek"
                :style="clothFor(peekCover) ? { '--cloth': clothFor(peekCover)! } : undefined"
              >
                <div class="peek-head">
                  <span
                    class="peek-swatch"
                    :class="{
                      plain: !clothFor(peekCover) && peekCover.kind !== 'placeholder',
                      placeholder: peekCover.kind === 'placeholder',
                    }"
                    aria-hidden="true"
                    ><component
                      :is="TEMPLATE_ICON_COMPONENTS[peekCover.icon!]"
                      v-if="peekCover.icon"
                      :size="18"
                      :stroke-width="1.6"
                  /></span>
                  <div class="peek-text">
                    <span v-if="peekKicker" class="peek-kicker">{{ peekKicker }}</span>
                    <div class="peek-title">
                      <h2 class="peek-name">{{ peekCover.name }}</h2>
                      <span
                        v-if="peekMine && ui.defaultTemplate === peekMine.id"
                        class="peek-default"
                        data-testid="template-default"
                        >{{ t('templates.library.isDefault') }}</span
                      >
                      <TemplateRowMenu
                        v-if="peekMine"
                        :name="peekMine.name"
                        :actions="libraryActions('book')"
                        :is-default="ui.defaultTemplate === peekMine.id"
                        :disabled="busy"
                        :share="{ kind: 'book', id: peekMine.id }"
                        @select="(a) => act(peekMine!, a)"
                      />
                    </div>
                    <p v-if="peekCover.description" class="peek-line">
                      {{ peekCover.description }}
                    </p>
                  </div>
                </div>
                <div v-if="peekRows.length" class="peek-inside">
                  <p class="peek-cap">{{ t('home.create.shelf.startsWith') }}</p>
                  <dl class="peek-rows">
                    <div v-for="x in peekRows" :key="x.id" :data-tile="x.id">
                      <dt>{{ t(`home.create.shelf.rows.${x.id}`) }}</dt>
                      <dd>{{ x.value }}</dd>
                    </div>
                  </dl>
                </div>
                <div v-if="peekAsks.length" class="peek-inside" data-testid="create-peek-asks">
                  <p class="peek-cap">{{ t('home.create.shelf.asksFirst') }}</p>
                  <dl class="peek-rows">
                    <div v-for="q in peekAsks" :key="q.id">
                      <dt>{{ q.question }}</dt>
                      <dd>{{ q.choices }}</dd>
                    </div>
                  </dl>
                </div>
                <p
                  v-else-if="peekCover.kind === 'template' && !peekRows.length"
                  class="peek-line peek-more"
                >
                  {{ t('home.create.shelf.sheetLine') }}
                </p>
              </section>
            </div>
            <div class="foot">
              <p class="where">
                <ShiroSelect
                  v-model="writtenIn"
                  class="quiet"
                  name="spelling"
                  data-testid="create-spelling"
                  :aria-label="t('home.create.language')"
                >
                  <template #lead="{ value }"><SpellingFlag :spelling="String(value)" /></template>
                  <optgroup
                    v-for="g in spellingGroups"
                    :key="g.language"
                    :label="t(`languages.${g.language}`)"
                  >
                    <option v-for="s in g.spellings" :key="s" :value="s">
                      {{ t(`spellings.${s}`) }}
                    </option>
                  </optgroup>
                </ShiroSelect>
              </p>
              <div class="actions">
                <button
                  type="button"
                  class="shiro-button"
                  data-testid="create-back"
                  @click="shelfToKinds"
                >
                  {{ t('home.create.back') }}
                </button>
                <TemplateImport
                  v-if="shelfKind === 'mine'"
                  quiet
                  @imported="
                    (names) =>
                      names[0] && (peek = covers.find((c) => c.name === names[0])?.id ?? peek)
                  "
                />
                <span class="or">{{ t('home.create.shelf.keys') }}</span>
                <button
                  type="submit"
                  class="shiro-button primary"
                  data-testid="create-use"
                  :disabled="busy || peekCover.kind === 'placeholder'"
                >
                  {{ peekAction }}
                </button>
              </div>
            </div>
          </div>

          <template v-else>
            <!-- 1. How to start, and for a template what the writer is writing -->
            <template v-if="atStart">
              <!-- New series: its name, then the book's title as book 1. Password managers read
                   name="title" as a person's title (Mr, Ms): the data-* attributes keep Dashlane,
                   1Password and LastPass off these fields, which ignore autocomplete="off". -->
              <template v-if="inSeries">
                <input
                  ref="seriesInput"
                  v-model="seriesName"
                  class="series-name"
                  name="series"
                  autocomplete="off"
                  data-form-type="other"
                  data-1p-ignore
                  data-lpignore="true"
                  spellcheck="false"
                  data-testid="create-series-name"
                  :aria-label="t('home.create.series.name')"
                  :placeholder="t('home.create.series.untitled')"
                  :lang="language"
                  :readonly="leaving"
                  @focus="lastName = 'series'"
                />
                <p class="series-book" aria-hidden="true">{{ t('home.create.series.book') }}</p>
              </template>
              <input
                ref="input"
                v-model="title"
                class="title"
                name="title"
                autocomplete="off"
                data-form-type="other"
                data-1p-ignore
                data-lpignore="true"
                spellcheck="false"
                :aria-label="inSeries ? t('home.create.series.bookTitle') : t('home.create.name')"
                :placeholder="t('home.create.untitled')"
                :lang="language"
                :readonly="leaving"
                @keydown="onTitleKey"
                @focus="lastName = 'title'"
              />
              <!-- With AI asks in its own card's head, so the page asks nothing over it. -->
              <p v-if="step !== 'spark'" id="create-ask" class="ask">
                {{
                  step === 'doors' ? t('home.create.doors.ask') : t('home.create.shelf.pick.ask')
                }}
              </p>
              <!-- The cards stand where the doors stood, the same size, so nothing moves but them. -->
              <div
                v-if="step === 'kinds'"
                class="doors kinds"
                :style="{ '--doors': kinds.length }"
                role="radiogroup"
                aria-labelledby="create-ask"
                data-testid="create-kinds"
                @keydown="onKindKey"
              >
                <button
                  v-for="k in kinds"
                  :key="k.id"
                  type="button"
                  role="radio"
                  class="door kind"
                  :data-kind-id="k.id"
                  :aria-checked="kindPeek === k.id"
                  :tabindex="kindPeek === k.id ? 0 : -1"
                  :disabled="busy"
                  @focus="kindPeek = k.id"
                  @click="openKind(k.id)"
                >
                  <span class="door-icon kind-shelf" aria-hidden="true">
                    <span class="kind-spines">
                      <i
                        v-for="(b, bi) in k.books"
                        :key="b.c.id"
                        :class="{
                          plain: !b.c.tone && b.c.kind !== 'placeholder',
                          placeholder: b.c.kind === 'placeholder',
                        }"
                        :style="{ ...b.style, '--i': bi }"
                      />
                    </span>
                    <span class="kind-rule" />
                  </span>
                  <span class="door-name">{{ k.name }}</span>
                  <span class="door-hint">
                    <strong>{{ k.lead }}</strong>
                    <span class="kind-list">{{ k.list }}</span>
                  </span>
                </button>
              </div>
              <!-- A blank book: fiction or non-fiction where the doors stood, and the extensions it
                   starts with under them. -->
              <template v-else-if="step === 'blank'">
                <div
                  class="doors blank-kinds"
                  :style="{ '--doors': BLANK_KINDS.length }"
                  role="radiogroup"
                  aria-labelledby="create-ask"
                  data-testid="create-blank-kinds"
                  @keydown="onBlankKindKey"
                >
                  <button
                    v-for="k in BLANK_KINDS"
                    :key="k"
                    type="button"
                    role="radio"
                    class="door blank-kind"
                    :data-blank-kind="k"
                    :aria-checked="blankKind === k"
                    :tabindex="blankKind === k ? 0 : -1"
                    :disabled="busy"
                    @click="blankKind = k"
                    @dblclick="submit()"
                  >
                    <span class="door-icon" aria-hidden="true">
                      <Feather v-if="k === 'fiction'" :size="22" :stroke-width="1.5" />
                      <NotebookPen v-else :size="22" :stroke-width="1.5" />
                    </span>
                    <span class="door-name">{{ t(`home.create.shelf.pick.names.${k}`) }}</span>
                    <span class="door-hint">{{ t(`home.create.blank.hints.${k}`) }}</span>
                  </button>
                </div>
                <section class="exts" aria-labelledby="create-exts" data-testid="create-extensions">
                  <h3 id="create-exts" class="exts-head">{{ t('notebook.extensions') }}</h3>
                  <div class="exts-list" @keydown="onExtKey">
                    <button
                      v-for="x in EXTENSIONS"
                      :key="x.id"
                      type="button"
                      role="switch"
                      class="ext"
                      :data-extension="x.id"
                      :data-testid="`create-extension-${x.id}`"
                      :aria-checked="blankExtensions.includes(x.id)"
                      :aria-describedby="`create-ext-${x.id}`"
                      :disabled="busy"
                      @click="toggleExtension(x.id)"
                      @pointerenter="extAbout = x.id"
                      @pointerleave="extAbout = null"
                      @focus="extAbout = x.id"
                      @blur="extAbout = null"
                    >
                      <Check class="ext-tick" :size="13" :stroke-width="2.2" aria-hidden="true" />{{
                        t(`world.extensions.${x.id}`)
                      }}
                      <span :id="`create-ext-${x.id}`" hidden>{{
                        t(`notebook.about.${x.id}`)
                      }}</span>
                    </button>
                  </div>
                  <p class="exts-about" aria-hidden="true">
                    {{ extAbout ? t(`notebook.about.${extAbout}`) : t('home.create.blank.lead') }}
                  </p>
                </section>
              </template>
              <div
                v-else
                class="doors"
                :style="{ '--doors': DOORS.length }"
                role="radiogroup"
                aria-labelledby="create-ask"
                data-testid="create-doors"
                @keydown="onDoorKey"
              >
                <button
                  v-for="d in DOORS"
                  :key="d"
                  type="button"
                  role="radio"
                  class="door"
                  :data-door="d"
                  :aria-checked="door === d"
                  :tabindex="door === d ? 0 : -1"
                  :disabled="doorLocked(d)"
                  @click="door = d"
                  @dblclick="submit()"
                >
                  <span class="door-icon" aria-hidden="true">
                    <FileText v-if="d === 'blank'" :size="22" :stroke-width="1.5" />
                    <span v-else-if="d === 'template'" class="spines">
                      <i :style="{ '--cloth': CLOTH_BY_TONE.plum, '--len': '22px' }" /><i
                        :style="{ '--cloth': CLOTH_BY_TONE.indigo, '--len': '27px' }"
                      /><i :style="{ '--cloth': CLOTH_BY_TONE.moss, '--len': '25px' }" />
                    </span>
                    <AiMark v-else-if="d === 'ai'" :size="22" :stroke-width="1.5" />
                    <NotebookTabs v-else-if="d === 'carnet'" :size="22" :stroke-width="1.5" />
                    <FileDown v-else :size="22" :stroke-width="1.5" />
                  </span>
                  <span class="door-name">{{ t(`home.create.doors.${d}`) }}</span>
                  <span
                    class="door-hint"
                    :data-default="d === 'blank' && defaultCover ? defaultCover.id : undefined"
                    >{{
                      d === 'blank'
                        ? blankHint
                        : doorLocked(d)
                          ? t('home.create.doors.soon')
                          : t(`home.create.doors.hints.${d}`)
                    }}</span
                  >
                </button>
              </div>
              <p v-if="step === 'doors' && defaultCover" class="door-default" role="status">
                {{ t('templates.library.blankLine', { name: defaultCover.name }) }}
                <button
                  type="button"
                  class="link"
                  data-testid="create-clear-default"
                  @click="clearDefault"
                >
                  {{ t('templates.library.blankClear') }}
                </button>
              </p>
            </template>

            <!-- With AI's idea (docs/start-with-ai, "Spark"): a page like a template's, what With AI
                 does on the left, and the book's title over what the writer gives on the right. -->
            <div
              v-else-if="step === 'spark'"
              class="opened spark-page"
              style="--tone: var(--ai)"
              data-testid="create-spark"
            >
              <div class="slab">
                <span ref="slabKickerEl" class="slab-kicker">{{
                  t('home.create.spark.kicker')
                }}</span>
                <div class="slab-body">
                  <p class="slab-line pitch">{{ t('home.create.spark.line') }}</p>
                  <section class="inside">
                    <h2 class="inside-title">{{ t('home.create.spark.how') }}</h2>
                    <dl class="rows">
                      <div v-for="(r, i) in SPARK_ROWS" :key="r" class="row">
                        <dt>{{ t(`home.create.spark.rows.${r}.name`) }}</dt>
                        <dd>
                          <span class="row-value">{{
                            t(`home.create.spark.rows.${r}.value`)
                          }}</span>
                          <span class="row-hint">{{ t(`home.create.spark.rows.${r}.hint`) }}</span>
                          <span
                            v-if="i === 0"
                            class="lanes"
                            :style="{ gridTemplateColumns: 'repeat(4, 1fr)' }"
                            aria-hidden="true"
                          >
                            <i v-for="k in 4" :key="k" :style="{ '--k': `${25 + k * 18}%` }" />
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </section>
                </div>
              </div>
              <div class="side">
                <button
                  type="button"
                  class="other"
                  data-testid="spark-other"
                  :disabled="sparkLocked"
                  @click="go('doors')"
                >
                  <ArrowLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
                  {{ t('home.create.spark.other') }}
                </button>
                <div class="face">
                  <AiMark :size="40" :stroke-width="1.2" class="spark-mark" aria-hidden="true" />
                  <span class="rule" aria-hidden="true" />
                  <input
                    ref="input"
                    v-model="title"
                    class="title"
                    name="title"
                    autocomplete="off"
                    data-form-type="other"
                    data-1p-ignore
                    data-lpignore="true"
                    spellcheck="false"
                    :aria-label="t('home.create.name')"
                    :placeholder="t('home.create.untitled')"
                    :lang="language"
                    :readonly="leaving"
                    @keydown.enter="titleEnter"
                  />
                  <StartSpark
                    ref="sparkEl"
                    later
                    :keeper="sparkDraft"
                    class="spark-step"
                    :locked="sparkLocked"
                    @read="readIt"
                    @import="importDraft"
                  />
                  <i18n-t
                    keypath="home.create.spark.written"
                    tag="p"
                    class="sentence spark-written"
                    scope="global"
                  >
                    <template #spelling>
                      <ShiroSelect
                        v-model="writtenIn"
                        class="word"
                        name="spelling"
                        data-testid="spark-spelling"
                        :aria-label="t('home.create.language')"
                      >
                        <optgroup
                          v-for="g in spellingGroups"
                          :key="g.language"
                          :label="t(`languages.${g.language}`)"
                        >
                          <option v-for="sp in g.spellings" :key="sp" :value="sp">
                            {{ t(`home.create.sentence.spellings.${sp}`) }}
                          </option>
                        </optgroup>
                      </ShiroSelect>
                    </template>
                  </i18n-t>
                </div>
              </div>
            </div>

            <!-- 4. The template's setup: its questions in steps, beside the book they make -->
            <template v-else-if="step === 'setup' && bookTemplate">
              <SetupScreen
                ref="setupEl"
                v-model:answers="answers"
                v-model:target="target"
                v-model:step="setupStep"
                :template="bookTemplate"
                :language="ui2"
                :lengths="lengths"
                :tone="tone ? `var(--label-${tone})` : undefined"
              >
                <!-- The cover the sentence step had, kept: its kicker and the book's title on it. -->
                <template #head>
                  <p ref="setupKickerEl" class="slab-kicker">{{ coverKicker }}</p>
                  <h2 ref="setupTitleEl" class="setup-title">
                    {{ title.trim() || t('home.create.untitled') }}
                  </h2>
                </template>
              </SetupScreen>
            </template>

            <!-- 3. The book in a sentence, beside its cover -->
            <div
              v-else
              class="opened"
              :style="tone ? { '--tone': `var(--label-${tone})` } : undefined"
            >
              <div ref="slabEl" class="slab" :class="{ plain: !tone }" data-testid="create-cover">
                <span ref="slabKickerEl" class="slab-kicker">{{ coverKicker }}</span>
                <div class="slab-body">
                  <p class="slab-line" :class="{ pitch: step === 'review' && review?.pitch }">
                    {{ step === 'review' && review?.pitch ? review.pitch : coverLine }}
                  </p>
                  <section
                    v-if="step === 'review' && review"
                    class="inside"
                    data-testid="create-review"
                  >
                    <h2 class="inside-title">{{ t('home.create.review.title') }}</h2>
                    <dl class="rows">
                      <div v-if="review.leads.length" class="row">
                        <dt>
                          {{
                            t(
                              review.couple
                                ? 'home.create.review.leads'
                                : 'home.create.review.cast',
                            )
                          }}
                        </dt>
                        <dd>
                          <span class="row-value">{{
                            review.leads
                              .map((l) => (l.kind ? `${l.name} (${l.kind})` : l.name))
                              .join(' · ')
                          }}</span>
                          <span v-if="review.couple" class="row-hint">{{
                            t('home.create.review.adds.leads')
                          }}</span>
                        </dd>
                      </div>
                      <div v-if="review.asksTropes" class="row" data-testid="review-tropes">
                        <dt>{{ t('home.create.review.tropes') }}</dt>
                        <dd>
                          <ul v-if="review.tropes.length" class="adds">
                            <li v-for="x in review.tropes" :key="x.id" :data-adds="x.id">
                              <span>{{ x.label }}</span
                              ><span v-if="x.adds" class="add">{{ x.adds }}</span>
                            </li>
                          </ul>
                          <span v-else class="row-value">{{ t('home.create.sentence.none') }}</span>
                        </dd>
                      </div>
                      <div v-if="review.shape.length" class="row">
                        <dt>{{ t('home.create.review.shape') }}</dt>
                        <dd>
                          <ul class="adds">
                            <li v-for="x in review.shape" :key="x.id" :data-adds="x.id">
                              <span class="answer"
                                ><span class="asked">{{ x.question }}</span
                                ><span>{{ x.label }}</span></span
                              ><span v-if="x.adds" class="add">{{ x.adds }}</span>
                            </li>
                          </ul>
                          <span class="row-hint">{{
                            t('templates.sheet.chapters', review.chapters)
                          }}</span>
                        </dd>
                      </div>
                      <div class="row">
                        <dt>{{ t('home.create.review.promises') }}</dt>
                        <dd>
                          <ol class="promises">
                            <li v-for="p in review.promises" :key="p.slot">
                              <span>{{ p.name }}</span
                              ><span class="at">{{ p.at }}%</span>
                            </li>
                          </ol>
                        </dd>
                      </div>
                    </dl>
                  </section>
                  <section v-else class="inside" data-testid="create-template">
                    <h2 class="inside-title">{{ t('home.create.sentence.start') }}</h2>
                    <dl class="rows">
                      <div v-for="x in tiles" :key="x.id" class="row" :data-tile="x.id">
                        <dt>{{ t(`home.create.sentence.tiles.${x.id}`) }}</dt>
                        <dd>
                          <span class="row-value">{{ x.value }}</span>
                          <span class="row-hint">{{ x.hint }}</span>
                          <span
                            v-if="x.id === 'structure' && lanes.length"
                            class="lanes"
                            :style="{
                              gridTemplateColumns: lanes.map((l) => `${l.share}fr`).join(' '),
                            }"
                            aria-hidden="true"
                          >
                            <i
                              v-for="(l, i) in lanes"
                              :key="l.name"
                              :title="l.name"
                              :style="{
                                '--k': `${40 + (i / Math.max(1, lanes.length - 1)) * 60}%`,
                              }"
                            />
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </section>
                </div>
              </div>
              <div ref="sideEl" class="side">
                <button
                  v-if="step === 'review'"
                  type="button"
                  class="other"
                  data-testid="review-back"
                  @click="go('setup')"
                >
                  <ArrowLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
                  {{ t('home.create.review.back') }}
                </button>
                <button
                  v-else
                  type="button"
                  class="other"
                  data-testid="create-other"
                  @click="go('shelf')"
                >
                  <ArrowLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
                  {{ t('home.create.sentence.other') }}
                </button>
                <!-- The title page, held in the middle of what is in sight however tall the cover
                     is: the heron on its rule, the title, the sentence. -->
                <div class="face">
                  <span class="lander" aria-hidden="true">
                    <span ref="lander" class="layer stand"><BrandArt :name="pose" /></span>
                    <span ref="flyer" class="layer fly"><BrandArt name="heron-takeoff" /></span>
                  </span>
                  <span ref="ruleEl" class="rule" aria-hidden="true" />
                  <input
                    ref="input"
                    v-model="title"
                    class="title"
                    name="title"
                    autocomplete="off"
                    data-form-type="other"
                    data-1p-ignore
                    data-lpignore="true"
                    spellcheck="false"
                    :aria-label="t('home.create.name')"
                    :placeholder="t('home.create.untitled')"
                    :lang="language"
                    :readonly="leaving"
                  />
                  <p
                    v-if="step === 'review' && review"
                    class="review-line"
                    data-testid="review-line"
                  >
                    <span
                      v-if="review.couple && review.leads.some((l) => l.name)"
                      class="review-couple"
                      >{{
                        review.leads
                          .map((l) => l.name)
                          .filter(Boolean)
                          .join(' & ')
                      }}</span
                    >
                    <span>{{ coverKicker }}</span>
                  </p>
                  <i18n-t
                    v-else
                    keypath="home.create.sentence.line"
                    tag="p"
                    class="sentence"
                    scope="global"
                    data-testid="create-sentence"
                  >
                    <template #genre>
                      <ShiroSelect
                        v-model="genre"
                        class="word"
                        name="genre"
                        data-testid="create-genre"
                        :aria-label="t('book.genre')"
                      >
                        <optgroup :label="t('book.fiction')">
                          <option value="fiction">{{ t('book.fiction') }}</option>
                          <option
                            v-for="g in GENRES.filter((x) => x.fiction && !x.format)"
                            :key="g.id"
                            :value="g.id"
                          >
                            {{ t(`book.genres.${g.id}`) }}
                          </option>
                        </optgroup>
                        <optgroup :label="t('book.nonFiction')">
                          <option value="non-fiction">{{ t('book.nonFiction') }}</option>
                          <option
                            v-for="g in GENRES.filter((x) => !x.fiction)"
                            :key="g.id"
                            :value="g.id"
                          >
                            {{ t(`book.genres.${g.id}`) }}
                          </option>
                        </optgroup>
                        <optgroup :label="t('home.create.shelf.groups.scripts')">
                          <option
                            v-for="g in GENRES.filter((x) => x.format)"
                            :key="g.id"
                            :value="g.id"
                          >
                            {{ t(`book.genres.${g.id}`) }}
                          </option>
                        </optgroup>
                      </ShiroSelect>
                    </template>
                    <template #format>
                      <ShiroSelect
                        v-model="format"
                        class="word"
                        name="format"
                        data-testid="create-format"
                        :aria-label="t('book.format')"
                      >
                        <option
                          v-for="f in BOOK_FORMATS"
                          :key="f"
                          :value="f"
                          :disabled="f === 'poetry'"
                        >
                          {{ t(`home.create.sentence.formats.${f}`)
                          }}{{ f === 'poetry' ? ` · ${t('book.later')}` : '' }}
                        </option>
                      </ShiroSelect>
                    </template>
                    <template #shape>
                      <ShiroSelect
                        v-model="shape"
                        class="word"
                        name="shape"
                        data-testid="create-shape"
                        :aria-label="t('book.shape')"
                      >
                        <option value="book">{{ t('home.create.sentence.shapes.book') }}</option>
                        <option value="collection">
                          {{ t('home.create.sentence.shapes.collection') }}
                        </option>
                      </ShiroSelect>
                    </template>
                    <template #length>
                      <i18n-t
                        v-if="lengths.length"
                        keypath="home.create.sentence.about"
                        scope="global"
                      >
                        <template #words>
                          <ShiroSelect
                            v-model="target"
                            class="word"
                            name="length"
                            data-testid="create-length"
                            :aria-label="t('templates.sheet.length')"
                          >
                            <option v-for="w in lengths" :key="w" :value="w">{{ n(w) }}</option>
                          </ShiroSelect>
                        </template>
                      </i18n-t>
                    </template>
                    <template #spelling>
                      <ShiroSelect
                        v-model="writtenIn"
                        class="word"
                        name="spelling"
                        data-testid="create-spelling"
                        :aria-label="t('home.create.language')"
                      >
                        <optgroup
                          v-for="g in spellingGroups"
                          :key="g.language"
                          :label="t(`languages.${g.language}`)"
                        >
                          <option v-for="s in g.spellings" :key="s" :value="s">
                            {{ t(`home.create.sentence.spellings.${s}`) }}
                          </option>
                        </optgroup>
                      </ShiroSelect>
                    </template>
                  </i18n-t>
                  <p
                    v-for="q in step === 'review' ? [] : sentenceAsks"
                    :key="`${bookTemplate?.id}-${q.id}`"
                    class="question"
                  >
                    <i18n-t keypath="home.create.sentence.ask" scope="global">
                      <template #question>{{ q.question }}</template>
                      <template #choice>
                        <ShiroSelect
                          :model-value="answers[q.id]"
                          class="word"
                          :name="`ask-${q.id}`"
                          :data-testid="`create-ask-${q.id}`"
                          :aria-label="q.question"
                          @update:model-value="answer(q.id, $event as string)"
                        >
                          <option v-for="c in q.choices" :key="c.id" :value="c.id">
                            {{ c.label }}
                          </option>
                        </ShiroSelect>
                      </template>
                    </i18n-t>
                  </p>
                </div>
              </div>
            </div>

            <div class="foot">
              <p class="where">
                <!-- Where the book lives: the place chosen is named on a lit thumb that slides
                     between them, the others are icons. Each says what it does in a tooltip; one
                     that cannot be chosen here is faded. -->
                <span
                  v-if="showStorage && placeChoices.length > 1"
                  ref="placesEl"
                  class="places shiro-segmented small"
                  :class="{ slid: !!thumb, moved: placeMoved }"
                  role="radiogroup"
                  data-testid="create-storage"
                  :aria-label="t('home.create.where')"
                  aria-describedby="create-storage-why"
                >
                  <span class="place-thumb" aria-hidden="true" :style="thumbStyle" />
                  <button
                    v-for="p in placeChoices"
                    :key="p"
                    type="button"
                    role="radio"
                    class="place"
                    :class="{ nudge: nudged === p }"
                    :data-place="p"
                    :aria-checked="place === p"
                    :aria-disabled="unavailable[p] ? 'true' : undefined"
                    :tabindex="place === p ? 0 : -1"
                    v-on="placeTip.on"
                    @click="choosePlace(p, $event)"
                    @animationend="nudged = null"
                    @keydown.left.prevent="pickPlace(-1)"
                    @keydown.right.prevent="pickPlace(1)"
                    @keydown.up.prevent="pickPlace(-1)"
                    @keydown.down.prevent="pickPlace(1)"
                  >
                    <span class="place-icon" aria-hidden="true">
                      <component :is="PLACE_ICON[p]" :size="14" :stroke-width="1.8" />
                    </span>
                    <span class="place-name"
                      ><span>{{ t(`home.storage.${p}`) }}</span></span
                    >
                  </button>
                  <Tooltip
                    :id="placeTip.id"
                    :anchor="placeTip.anchor.value"
                    :label="tipPlace ? t(`home.storage.${tipPlace}`) : ''"
                    :hint="tipPlace ? t(`home.create.placeAbout.${tipPlace}`) : undefined"
                    :status="
                      tipPlace && unavailable[tipPlace]
                        ? t(`home.create.storageWhy.${unavailable[tipPlace]}`)
                        : undefined
                    "
                  />
                </span>
                <!-- The language and the AI setup, which can both change later, in one chip, on the
                     first page only: the kind of book page after it keeps to its own question
                     (2027-01-02). With AI's idea page has its language on the book's face, so its
                     chip is the setup alone. -->
                <PopoverRoot
                  v-if="step === 'doors' || (step === 'spark' && showAi && chosenSetup)"
                  v-model:open="detailsOpen"
                >
                  <PopoverTrigger
                    ref="detailsChip"
                    class="details-chip"
                    data-testid="create-details"
                    :aria-label="chipLabel"
                  >
                    <template v-if="step !== 'spark'">
                      <Transition name="chip-flag" mode="out-in">
                        <SpellingFlag :key="writtenIn" :spelling="writtenIn" class="chip-flag" />
                      </Transition>
                      <span class="chip-roll">
                        <Transition name="chip-roll">
                          <span :key="writtenIn">{{ t(`spellings.${writtenIn}`) }}</span>
                        </Transition>
                      </span>
                    </template>
                    <template v-if="showAi && chosenSetup">
                      <span v-if="step !== 'spark'" class="dot" aria-hidden="true">·</span>
                      <component
                        :is="setupIconComponent(chosenSetup)"
                        :key="`${chosenSetup.id}:${chosenSetup.icon ?? ''}`"
                        class="chip-setup"
                        :class="{ popped: setupPopped }"
                        :size="14"
                        :stroke-width="1.8"
                        aria-hidden="true"
                      />
                      <span class="chip-roll">
                        <Transition name="chip-roll">
                          <span :key="chosenSetup.id">{{ setupName(chosenSetup) }}</span>
                        </Transition>
                      </span>
                    </template>
                    <ChevronUp
                      class="chip-chevron"
                      :size="14"
                      :stroke-width="1.8"
                      aria-hidden="true"
                    />
                  </PopoverTrigger>
                  <PopoverPortal>
                    <PopoverContent
                      class="shiro-menu details-pop"
                      side="top"
                      align="start"
                      :side-offset="8"
                      :collision-padding="12"
                      :aria-label="t('home.create.details')"
                      data-testid="create-details-menu"
                    >
                      <p class="details-head">{{ t('home.create.details') }}</p>
                      <div v-if="step !== 'spark'" class="detail">
                        <span id="create-language" class="detail-name">{{
                          t('home.create.language')
                        }}</span>
                        <ShiroSelect
                          v-model="writtenIn"
                          name="spelling"
                          data-testid="create-spelling"
                          aria-labelledby="create-language"
                        >
                          <template #lead="{ value }">
                            <SpellingFlag :spelling="String(value)" />
                          </template>
                          <optgroup
                            v-for="g in spellingGroups"
                            :key="g.language"
                            :label="t(`languages.${g.language}`)"
                          >
                            <option v-for="s in g.spellings" :key="s" :value="s">
                              {{ t(`spellings.${s}`) }}
                            </option>
                          </optgroup>
                        </ShiroSelect>
                      </div>
                      <div v-if="showAi" class="detail detail-setups">
                        <span id="create-ai-setup" class="detail-name">{{
                          t('setups.wizard')
                        }}</span>
                        <div
                          ref="setupList"
                          class="setup-cards edge-fade"
                          :class="{
                            'more-above': setupEdges.above,
                            'more-below': setupEdges.below,
                          }"
                          role="radiogroup"
                          aria-labelledby="create-ai-setup"
                          data-testid="create-ai-setup"
                        >
                          <button
                            v-for="s in setupChoices"
                            :key="s.id"
                            type="button"
                            role="radio"
                            class="setup-card"
                            :aria-checked="s.id === aiSetup"
                            :tabindex="s.id === aiSetup ? 0 : -1"
                            :aria-describedby="`create-ai-about-${s.id} create-ai-models-${s.id}`"
                            :data-testid="`create-ai-setup-${s.id}`"
                            @click="chooseSetup(s.id)"
                            @keydown.left.prevent="moveSetup(-1)"
                            @keydown.up.prevent="moveSetup(-1)"
                            @keydown.right.prevent="moveSetup(1)"
                            @keydown.down.prevent="moveSetup(1)"
                          >
                            <span class="setup-card-icon" aria-hidden="true">
                              <component
                                :is="setupIconComponent(s)"
                                :class="{ popped: setupPopped && s.id === aiSetup }"
                                :size="18"
                                :stroke-width="1.7"
                              />
                            </span>
                            <span class="setup-card-text">
                              <span class="setup-card-name">{{ setupName(s) }}</span>
                              <span :id="`create-ai-about-${s.id}`" class="setup-card-about">{{
                                t(`setups.about.${s.kind}`)
                              }}</span>
                              <span
                                :id="`create-ai-models-${s.id}`"
                                class="setup-card-models"
                                :data-testid="`create-ai-models-${s.id}`"
                              >
                                <span
                                  v-for="m in setupModels[s.id]"
                                  :key="m.c"
                                  class="setup-card-model"
                                >
                                  <span class="setup-card-role">{{
                                    t(`setups.roles.${m.c}`)
                                  }}</span>
                                  <span class="setup-card-model-name">
                                    <SourceIcon v-if="m.r" :source="sourceOf(m.r)" :size="12" />
                                    <span>{{
                                      m.r ? ai.nameOf(m.r) : t('settings.ai.tasks.chain.none')
                                    }}</span>
                                  </span>
                                </span>
                              </span>
                            </span>
                            <span class="setup-card-ring" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </PopoverContent>
                  </PopoverPortal>
                </PopoverRoot>
                <!-- Under the choice, what the chosen place means, so which one is on reads in
                     words too; or why a place cannot be chosen here (signed out, offline). It
                     changes with a short fade as the thumb slides. -->
                <Transition name="place-line" mode="out-in">
                  <span
                    v-if="showStorage && placeChoices.length > 1 && placeWhy"
                    id="create-storage-why"
                    key="why"
                    class="place-why"
                    data-testid="create-storage-why"
                    >{{ t(`home.create.storageWhy.${placeWhy}`) }}</span
                  >
                  <span
                    v-else-if="showStorage && placeChoices.length > 1 && place === 'sealed'"
                    id="create-storage-why"
                    key="sealed"
                    class="place-why"
                    data-testid="create-sealed-hint"
                  >
                    {{ t('encryption.place.hint') }}
                    <button type="button" class="link" @click="encryption.ask('about')">
                      {{ t('encryption.place.what') }}
                    </button>
                  </span>
                  <span
                    v-else-if="showStorage && placeChoices.length > 1"
                    id="create-storage-why"
                    :key="place"
                    class="place-why"
                    data-testid="create-place-hint"
                    >{{ t(`home.create.placeLine.${place}`) }}</span
                  >
                </Transition>
                <template v-if="showLocation && location">
                  <span data-testid="create-location">{{
                    t('home.create.savedIn', { path: location })
                  }}</span>
                  <button type="button" class="link" @click="changeLocation">
                    {{ t('home.create.change') }}
                  </button>
                </template>
                <template v-if="step === 'sentence' || step === 'setup'">
                  <button
                    v-if="bookTemplate"
                    type="button"
                    class="link"
                    data-testid="create-customize"
                    @click="customize"
                  >
                    {{ t('home.create.sentence.customize') }}
                  </button>
                </template>
                <!-- The setup's answers given, the defaults hold for the rest: on to the last look. -->
                <button
                  v-if="step === 'setup' && !setupEl?.last"
                  type="button"
                  class="link"
                  data-testid="setup-skip-rest"
                  @click="go('review')"
                >
                  {{ t('home.create.setup.skipRest') }}
                </button>
              </p>
              <p v-if="error" class="err" role="alert">{{ t('states.error') }}</p>
              <p v-else-if="step === 'spark' && sparkError" class="err" role="alert">
                {{ sparkError }}
              </p>
              <div class="actions">
                <button
                  v-if="step === 'kinds' || step === 'blank' || step === 'spark'"
                  type="button"
                  class="shiro-button"
                  data-testid="create-back"
                  :disabled="step === 'spark' && sparkLocked"
                  @click="
                    step === 'blank'
                      ? blankToDoors()
                      : step === 'spark'
                        ? go('doors')
                        : kindsToDoors()
                  "
                >
                  {{ t('home.create.back') }}
                </button>
                <button
                  v-if="step === 'setup' || step === 'review'"
                  type="button"
                  class="shiro-button"
                  data-testid="setup-back"
                  @click="step === 'review' ? go('setup') : setupBack()"
                >
                  {{ t('home.create.setup.back') }}
                </button>
                <!-- A question left unanswered: Skip, as on the first run, its default holding. -->
                <button
                  v-if="step === 'setup' && setupEl?.skippable"
                  type="button"
                  class="shiro-button quiet"
                  data-testid="setup-skip"
                  @click="setupEl?.skip()"
                >
                  {{ t('home.create.setup.skip') }}
                </button>
                <!-- What Start spends, on a metered model: beside the button it is for. -->
                <span
                  v-if="step === 'spark' && sparkEl?.estimate"
                  id="spark-estimate"
                  class="or"
                  data-testid="start-estimate"
                  >{{ sparkEl.estimate }}</span
                >
                <span v-if="!(step === 'spark' && sparkLocked)" class="or">{{
                  step === 'spark' || (step === 'setup' && setupEl?.modEnter)
                    ? t('home.create.orModEnter', { mod: platform.mac ? '⌘' : 'Ctrl' })
                    : t('home.create.orEnter')
                }}</span>
                <!-- Read it is Shiro's to do: the AI button, with its ensō (docs/design, "AI actions"). -->
                <AiButton
                  v-if="step === 'spark'"
                  variant="primary"
                  data-testid="create-go"
                  :aria-describedby="sparkEl?.estimate ? 'spark-estimate' : undefined"
                  :busy="sparkLocked"
                  :disabled="!sparkEl?.ready"
                  type="submit"
                >
                  {{ sparkLocked ? t('start.spark.reading') : t('start.spark.read') }}
                </AiButton>
                <button
                  v-else
                  type="submit"
                  class="shiro-button primary"
                  data-testid="create-go"
                  :disabled="busy"
                  :aria-disabled="step === 'setup' && setupEl?.skippable ? 'true' : undefined"
                  @keydown="onGoKey"
                  @click="waitsForAnswer($event)"
                >
                  {{
                    step === 'doors'
                      ? doorAction
                      : step === 'kinds'
                        ? t('home.create.shelf.pick.open', {
                            name: t(`home.create.shelf.pick.names.${kindPeek}`),
                          })
                        : step === 'sentence' && hasSetup
                          ? t('home.create.setup.begin')
                          : step === 'setup'
                            ? setupEl?.last
                              ? t('home.create.setup.lastLook')
                              : t('home.create.setup.next')
                            : t('home.create.startWriting')
                  }}
                </button>
              </div>
            </div>
          </template>
        </form>
        <!-- Inside the page, so the page stays open under it. -->
        <NameDialog
          v-model:open="renaming"
          :title="t('templates.library.renameTitle', { name: peekMine?.name ?? '' })"
          :label="t('templates.library.renameLabel')"
          :initial="peekMine?.name ?? ''"
          @submit="renamed"
        />
        <span ref="growEl" class="grow" aria-hidden="true" hidden />
        <p v-if="busy && making" class="making" role="status" data-testid="create-making">
          {{ making }}
        </p>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* With AI's idea (docs/start-with-ai, "Spark"): the writer's words under the title, as wide as
   the sentence of a template's page, and the language it is written in under them. */
.spark-step {
  width: 100%;
  max-width: 720px;
  text-align: left;
}
.spark-mark {
  color: var(--ai);
}
.spark-page .title {
  margin-top: 0;
}
.spark-written {
  font-size: clamp(17px, 1.8 * var(--vw), 21px);
}
.making {
  position: absolute;
  left: 0;
  right: 0;
  bottom: var(--space-6, 32px);
  margin: 0;
  text-align: center;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  pointer-events: none;
}
/* The title page: a sheet of the book's paper over the blurred desk, as large as the window allows. */
.title-page {
  position: fixed;
  z-index: 41;
  top: calc(var(--desk-gap) * 2);
  left: calc(var(--desk-gap) * 2);
  width: calc(100 * var(--vw) - var(--desk-gap) * 4);
  height: calc(100 * var(--vh) - var(--desk-gap) * 4);
  overflow: hidden;
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  color: var(--ink);
  outline: none;
}
body > .shiro-overlay + .title-page {
  animation: none;
}
.inner {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  /* Centred by the auto margins of its first and last children (.lander, .foot), which give way
     when the page is taller than the window, so its top never scrolls out of reach. */
  justify-content: flex-start;
  gap: var(--space-4);
  padding: var(--space-6) var(--space-5);
}
/* Everything but the heron shows once the page has grown. */
.inner > :not(.lander) {
  opacity: 0;
  transition: opacity 0.3s;
}
.settled .inner > :not(.lander) {
  opacity: 1;
}
/* Leaving for Write: only the title and its rule stay, to become the book's title page. */
.leaving .inner > :not(.lander, .rule, .title) {
  opacity: 0;
  pointer-events: none;
}
.lander {
  flex: none;
  width: 104px;
  height: 100px;
  margin-bottom: calc(var(--space-2) * -1);
  color: var(--ink);
  opacity: 0.9;
  pointer-events: none;
}
.lander {
  position: relative;
  z-index: 2;
  margin-top: auto;
}
.layer {
  position: absolute;
  inset: 0;
}
.lander :deep(.art) {
  width: 100%;
  height: 100%;
}
.lander :deep(svg) {
  overflow: visible;
}
.fly {
  visibility: hidden;
  transform-origin: 50% 100%;
}
.leaving .fly {
  visibility: visible;
}
.leaving .stand,
.homing .lander {
  visibility: hidden;
}
.rule {
  width: min(420px, 70%);
  height: 5px;
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
}
.kicker {
  margin: var(--space-2) 0 0;
  font: var(--type-section-title);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.title {
  width: min(640px, 100%);
  /* A field crops its text to its line box, padding or not: a line tall enough for the serif's
     descenders, the margin keeping the layout's line. */
  margin-block: -0.125em;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink);
  font: 500 clamp(30px, 5 * var(--vw), 44px) / 1.4 var(--font-serif);
  letter-spacing: -0.015em;
  text-align: center;
  caret-color: var(--vermilion);
  outline: none;
}
.title::placeholder {
  color: var(--line-strong);
}
/* New series: the series' name over the book's, smaller, and "Book 1" between them. */
.series-name {
  width: min(520px, 100%);
  /* A field crops its text to its line box, padding or not: a line tall enough for the serif's
     descenders, the margin keeping the layout's line. */
  margin-block: -0.1em;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink-muted);
  font: 500 22px / 1.4 var(--font-serif);
  text-align: center;
  caret-color: var(--vermilion);
  outline: none;
}
.series-name::placeholder {
  color: var(--line-strong);
}
.series-book {
  margin: calc(var(--space-3) * -1) 0 calc(var(--space-2) * -1);
  font: var(--type-ui-meta);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.where {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  overflow-wrap: anywhere;
}
/* Nothing to say here (the kind of book page): no empty row above the buttons. */
.where:empty {
  display: none;
}
.err {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
/* The confirming button always sits at the right edge, the Enter hint just before it, whether the
   row shares a line with where the book lives or wraps onto its own. */
.actions {
  display: flex;
  align-items: center;
  flex: 1 0 auto;
  justify-content: flex-end;
  gap: var(--space-3);
  margin-top: var(--space-2);
}
.or {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.link {
  border: 0;
  padding: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 4px;
  cursor: pointer;
}
.link:hover {
  text-decoration-color: currentColor;
}
.where .link {
  font: inherit;
}
/* Where the book lives: the app's segmented control, one that cannot be chosen here faded, with
   what the chosen one means (or why one cannot be chosen) on its own line under it. */
.places {
  position: relative;
  align-self: center;
}
/* The row is set in meta type, as the language beside it is. The icon and the name are spaced by
   the name's own padding, so a closed name takes no room at all. */
.places .place {
  position: relative;
  z-index: 1;
  gap: 0;
  font-size: inherit;
}
/* The lit thumb: drawn once, under the buttons, and moved to the chosen one. Until it is measured
   the chosen button keeps its own fill. */
.place-thumb {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: var(--radius-pill);
  background: var(--lift);
  box-shadow: var(--shadow-card);
  pointer-events: none;
  opacity: 0;
}
.places.slid .place-thumb {
  opacity: 1;
}
.places.slid .place[aria-checked='true'] {
  background: transparent;
  box-shadow: none;
}
/* The name opens on the chosen place and closes on the others, as the thumb slides. */
.place-name {
  display: grid;
  grid-template-columns: 0fr;
  opacity: 0;
  transition:
    grid-template-columns 300ms var(--ease-out),
    opacity 160ms var(--ease);
}
.place-name > span {
  min-width: 0;
  overflow: hidden;
  padding-left: 0;
  transition: padding-left 300ms var(--ease-out);
}
.place[aria-checked='true'] .place-name {
  grid-template-columns: 1fr;
  opacity: 1;
  transition:
    grid-template-columns 300ms var(--ease-out),
    opacity 220ms var(--ease) 80ms;
}
.place[aria-checked='true'] .place-name > span {
  padding-left: 6px;
}
.place-icon {
  position: relative;
  display: inline-flex;
}
/* The chosen place's icon gives a small bounce when the writer picks it; the encrypted cloud's
   shackle drops shut. Not on first show, only once the writer has moved. */
.places.moved .place[aria-checked='true'] .place-icon {
  animation: place-pop 360ms var(--ease-out);
}
.places.moved .place[aria-checked='true'] :deep(.shackle) {
  transform-box: fill-box;
  transform-origin: center bottom;
  animation: shackle-shut 420ms var(--ease-out) 60ms both;
}
@keyframes place-pop {
  0% {
    transform: scale(0.8);
  }
  55% {
    transform: scale(1.12);
  }
  100% {
    transform: none;
  }
}
@keyframes shackle-shut {
  0% {
    transform: translateY(-3px);
  }
  60% {
    transform: translateY(0.6px);
  }
  100% {
    transform: none;
  }
}
/* A place that can be chosen is drawn in full ink and takes a light fill under the pointer; one
   that cannot be chosen here is a pale ghost that answers nothing but its tooltip, so the two
   never look alike. */
.places .place:not([aria-checked='true'], [aria-disabled='true']) {
  color: var(--ink);
}
.places .place:not([aria-checked='true'], [aria-disabled='true']):hover {
  background: color-mix(in srgb, var(--ink) 7%, transparent);
}
.places .place[aria-disabled='true'] {
  color: var(--ink-faint);
  opacity: 0.4;
  cursor: not-allowed;
}
/* Tapped while locked: a short shake, and the tooltip says why. */
.place.nudge {
  animation: place-nudge 320ms var(--ease);
}
@keyframes place-nudge {
  20% {
    transform: translateX(-2px);
  }
  45% {
    transform: translateX(2px);
  }
  70% {
    transform: translateX(-1px);
  }
}
.place-why {
  order: 1;
  flex-basis: 100%;
  color: var(--ink-faint);
}
.place-line-enter-active,
.place-line-leave-active {
  transition:
    opacity 140ms var(--ease),
    transform 140ms var(--ease);
}
.place-line-enter-from {
  opacity: 0;
  transform: translateY(-3px);
}
.place-line-leave-to {
  opacity: 0;
  transform: translateY(3px);
}
@media (prefers-reduced-motion: reduce) {
  .place-name,
  .place-name > span,
  .place[aria-checked='true'] .place-name {
    transition: none;
  }
  .places.moved .place[aria-checked='true'] .place-icon,
  .places.moved .place[aria-checked='true'] :deep(.shackle),
  .place.nudge,
  .place-line-enter-active,
  .place-line-leave-active {
    animation: none;
    transition: none;
  }
}
/* The language and the AI setup: one quiet chip, set like the places beside it. */
.details-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 8px 0 6px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  white-space: nowrap;
  cursor: pointer;
  overflow: hidden;
  transition:
    background-color var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease),
    scale var(--dur-press) var(--ease);
}
.details-chip:hover,
.details-chip[data-state='open'] {
  background: color-mix(in srgb, var(--ink) 10%, transparent);
  color: var(--ink);
}
/* Motion on the chip (picks 2026-11-25): it gives under a press, its chevron turns while the
   panel is open, the flag turns edge-on to the next, the names roll, the setup's icon springs. */
.details-chip:active {
  scale: 0.97;
  transition-duration: 60ms;
}
.details-chip .chip-chevron {
  flex: none;
  transition: rotate var(--dur-slide) var(--ease-spring);
}
.details-chip[data-state='open'] .chip-chevron {
  rotate: 180deg;
}
.chip-flag-leave-active {
  transition: transform calc(var(--dur-pop) / 2) var(--ease-in);
}
.chip-flag-enter-active {
  transition: transform calc(var(--dur-pop) / 2) var(--ease-out);
}
.chip-flag-leave-to {
  transform: rotateY(90deg);
}
.chip-flag-enter-from {
  transform: rotateY(-90deg);
}
.chip-roll {
  position: relative;
  display: inline-flex;
  overflow: hidden;
}
.chip-roll-enter-active,
.chip-roll-leave-active {
  transition:
    translate var(--dur-page) var(--ease-out),
    opacity var(--dur-page) var(--ease-out);
}
/* Out of the flow, so the chip knows its new width at once and eases to it. */
.chip-roll-leave-active {
  position: absolute;
  inset: 0 auto auto 0;
}
.chip-roll-enter-from {
  translate: 0 calc(var(--rise) * 4);
  opacity: 0;
}
.chip-roll-leave-to {
  translate: 0 calc(var(--rise) * -4);
  opacity: 0;
}
.details-chip .chip-setup {
  flex: none;
}
.details-chip .chip-setup.popped {
  animation: details-pop-icon var(--dur-pop) var(--ease-spring);
}
.details-chip:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.details-chip .dot {
  color: var(--ink-faint);
}
/* 1. How to start: four doors, the chosen one ringed in ink. */
.ask {
  margin: calc(var(--space-2) * -1) 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.doors {
  display: grid;
  grid-template-columns: repeat(var(--doors, 4), minmax(0, 1fr));
  gap: var(--space-3);
  width: min(calc(240px * var(--doors, 4)), 100%);
}
.door {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  min-height: 200px;
  padding: var(--space-4);
  border: 0;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.door:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ink) 6%, var(--sheet-sunken));
}
.door[aria-checked='true'] {
  background: var(--sheet);
  box-shadow: inset 0 0 0 2px var(--ink);
}
.door:disabled {
  cursor: default;
  color: var(--ink-faint);
}
.door-icon {
  display: flex;
  align-items: flex-end;
  height: 26px;
}
.spines {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
/* Three little books lying on a pile, as the shelf they open onto. */
.spines i {
  width: var(--len);
  height: 6px;
  border-radius: 1px 2px 2px 1px;
  background: var(--cloth);
}
.door-name {
  font: var(--type-ui-heading);
}
.door-hint {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.door:disabled .door-hint {
  color: var(--ink-faint);
}

/* 1b. What the writer is writing: the doors again, the same size in the same places, each with
   its group's first books on a little shelf where the door had its icon. */
.kind {
  transition:
    background var(--dur-press) var(--ease),
    box-shadow var(--dur-press) var(--ease);
}
.kind-shelf {
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-end;
}
.kind-spines {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding-inline: 3px;
}
/* Its books lie on a little pile, each its own cloth and length. */
.kind-spines i {
  width: var(--len);
  height: 3px;
  border-radius: 0.5px 1px 1px 0.5px;
  background: var(--cloth);
  translate: 0 0;
  transition: translate var(--dur-slide) var(--ease-out);
  transition-delay: calc(var(--i, 0) * 25ms);
}
/* The card chosen: its books slide out of their pile, one after another. */
.kind[aria-checked='true'] .kind-spines i {
  translate: 3px 0;
}
.kind-rule {
  align-self: stretch;
  height: 3px;
  box-sizing: border-box;
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
}
/* What is in it: a line in ink saying what it is, then its genres. */
.kind .door-hint strong {
  display: block;
  margin-bottom: 2px;
  font-weight: 500;
  color: var(--ink);
}
.kind-list {
  display: block;
  text-wrap: pretty;
}

/* 1c. A blank book: two cards where the doors stood, shorter for having less to say, and the
   extensions under them as switches, each a pill ticked when on. */
.blank-kind {
  min-height: 168px;
}
.exts {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  width: min(560px, 100%);
}
.exts-head {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.exts-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
}
.ext {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 var(--space-3);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  cursor: pointer;
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease),
    border-color var(--dur-press) var(--ease);
}
.ext:hover:not(:disabled, [aria-checked='true']) {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.ext[aria-checked='true'] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--sheet);
}
.ext-tick {
  display: none;
}
.ext[aria-checked='true'] .ext-tick {
  display: block;
}
.exts-about {
  min-height: 2lh;
  margin: 0;
  max-width: 48ch;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-align: center;
  text-wrap: pretty;
}

/* 2. The shelf: the books stand on the rule that stood under the heron, in groups, and the one
   looked at is told about under them. */
.inner.at-shelf {
  gap: var(--space-4);
}
.shelf {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  width: 100%;
  /* Centred with the heron, as the first page is: the foot's auto margin, which is sticky here. */
  margin-bottom: auto;
}
/* The name as the first page had it, where it had it: the field's type, its own width. */
.shelf-title {
  display: block;
  width: auto;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.shelf-title.untitled {
  color: var(--line-strong);
}
/* Under the name, the question as the cards ask theirs, then a short line on what a template
   gives, set loosely enough to read at a glance. */
.shelf-intro {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  margin-top: calc(var(--space-2) * -1);
  text-align: center;
}
.shelf-intro .ask {
  margin: 0;
}
.shelf-lead {
  margin: 0;
  max-width: 60ch;
  font: var(--type-ui-meta);
  line-height: 1.6;
  color: var(--ink-faint);
  text-wrap: balance;
}
/* The shelf scrolls sideways when the window is narrower than it; room above for the raised book
   and its name. */
.rack {
  width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  padding: var(--space-3) var(--space-6) var(--space-1);
  box-sizing: border-box;
  scrollbar-width: thin;
}
.rack-row {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-6);
  width: 100%;
  margin: 0 auto;
}
.shelf-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  width: 100%;
}
.shelf-filters {
  justify-content: center;
  max-width: 100%;
  padding-inline: var(--space-4);
  box-sizing: border-box;
}
/* A group: its books on one pile (styles/book-pile.css), its name under it. */
.group {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: min(600px, 100%);
}
.group-label {
  padding-top: var(--space-1);
  font: var(--type-ui-caption);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
  text-align: center;
  white-space: nowrap;
}
/* A template's own icon, before its name, stamped as the name is. */
.spine-icon {
  flex: none;
}
/* What the book looked at starts with, and what it asks. */
.peek {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  gap: var(--space-6);
  width: min(960px, 100%);
  /* As tall as its tallest book, so the page does not move from one to the next. */
  min-height: 168px;
  text-align: left;
}
.peek-head {
  grid-row: span 2;
  display: flex;
  gap: var(--space-4);
  min-width: 0;
}
.peek-swatch {
  flex: none;
  width: 36px;
  height: 52px;
  margin-top: 2px;
  border-radius: 2px 4px 4px 2px;
  /* A little cover in the book's cloth, light on its edge. */
  background-color: var(--cloth, var(--cloth-slate));
  background-image: linear-gradient(135deg, rgb(255 255 255 / 0.16), rgb(0 0 0 / 0.22));
  box-shadow:
    inset 4px 0 0 rgb(0 0 0 / 0.2),
    0 8px 14px -8px rgb(0 0 0 / 0.55);
}
.peek-swatch {
  display: grid;
  place-items: center;
  color: var(--cloth-gilt-ink);
}
.peek-swatch.plain {
  background: var(--cloth-linen);
  color: var(--cloth-linen-ink);
  box-shadow:
    inset 4px 0 0 rgb(0 0 0 / 0.08),
    0 8px 14px -8px rgb(0 0 0 / 0.4);
}
.peek-swatch.placeholder {
  background: transparent;
  box-shadow: none;
  outline: 1.5px dashed var(--line-strong);
  outline-offset: -1.5px;
}
.peek-kicker {
  font: var(--type-ui-caption);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.peek-text {
  min-width: 0;
}
.peek-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.peek-default {
  padding: 0 var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--panel);
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  line-height: 20px;
}
.door-default {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-align: center;
}
.door-default .link {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.peek-name {
  margin: 0;
  font: var(--type-book-title);
  font-family: var(--font-serif);
}
.peek-line {
  margin: var(--space-1) 0 0;
  max-width: 46ch;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.peek-more {
  align-self: center;
}
.peek-inside {
  min-width: 0;
}
.peek-cap {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body-strong);
}
.peek-rows {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3) var(--space-5);
  margin: 0;
}
.peek-rows dt {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.peek-rows dd {
  display: -webkit-box;
  margin: 2px 0 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font: var(--type-ui-body);
  color: var(--ink);
}
/* A genre's spine growing into the sentence page. */
.grow {
  position: absolute;
  z-index: 1;
  pointer-events: none;
}
.grow[hidden] {
  display: none;
}

/* 3. The book in a sentence: its words are menus, underlined with dots. */
.sentence,
.question {
  margin: 0;
  max-width: 900px;
  font: var(--type-synopsis);
  font-family: var(--font-serif);
  font-style: normal;
  font-size: clamp(20px, 2.4 * var(--vw), 28px);
  line-height: 1.6;
  text-align: center;
  color: var(--ink-muted);
}
.question {
  font-size: clamp(17px, 1.8 * var(--vw), 21px);
}
.word {
  display: inline-flex;
  width: auto;
  height: auto;
  min-height: 0;
  padding: 0 2px;
  border: 0;
  border-bottom: 1.5px dotted currentColor;
  border-radius: 0;
  background: none;
  box-shadow: none;
  color: var(--ink);
  font: inherit;
  vertical-align: baseline;
  cursor: pointer;
}
.word:hover,
.word[data-state='open'] {
  background: var(--sheet-sunken);
  border-radius: 6px 6px 0 0;
}
.word :deep(svg) {
  display: none;
}
/* The cover the genre's cover on the shelf grew into, on the left, with what the book starts with
   on it. */
.inner.at-sentence {
  align-items: stretch;
  gap: 0;
  padding: 0;
}
.opened {
  flex: 1 0 auto;
  display: grid;
  grid-template-columns: minmax(340px, 38%) minmax(0, 1fr);
}
/* Beside each other, the cover and the title page are as tall as the page and no taller: a cover
   with much on it scrolls on its own, and the title page and the foot stay where they are. */
@media (min-width: 700px) {
  .inner.at-sentence {
    overflow: hidden;
  }
  .opened {
    flex: 1 1 0;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr);
  }
  .slab,
  .side {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }
}
.slab {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-6) var(--space-6) var(--space-6) calc(var(--space-6) + 8px);
  background: color-mix(in srgb, var(--tone) 22%, var(--sheet));
  box-shadow: inset 8px 0 0 color-mix(in srgb, var(--tone) 55%, var(--sheet));
  transition:
    background-color 0.3s,
    box-shadow 0.3s;
}
.slab.plain {
  background: var(--sheet-sunken);
  box-shadow: inset 8px 0 0 var(--line-strong);
}
.slab-kicker {
  font: var(--type-ui-caption);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.slab-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  margin-block: auto;
}
.slab-line {
  margin: 0;
  max-width: 34ch;
  font: var(--type-synopsis);
  font-size: 19px;
  line-height: 1.45;
  color: var(--ink-muted);
}
/* The last look: the pitch in the writer's words, the promises with where each falls. */
.slab-line.pitch {
  font-family: var(--font-serif);
  font-style: italic;
  color: var(--ink);
}
.promises,
.adds {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font: var(--type-ui-body);
}
.promises li,
.adds li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
}
/* An answer under the question it answers: "Points of view", then "One". */
.adds .answer {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.adds .asked {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.promises .at,
.adds .add {
  text-align: right;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
}
.review-line {
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  text-align: center;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.review-couple {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 22px;
  line-height: 1.3;
  color: var(--ink);
}
/* Beside it, a title page like the first step's: the heron on its rule, the title, the sentence. */
.side {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  min-width: 0;
  padding: var(--space-6) var(--space-7);
}
/* The heron, its rule, the title and the sentence, in the middle of what is left under "Other
   templates": the same middle whatever the cover holds, so the title never sinks. */
.face {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  width: 100%;
  margin-block: auto;
}
.face .lander {
  margin-top: 0;
}
.side .title {
  margin-top: calc(var(--space-2) - 0.125em);
}
.side .sentence {
  max-width: 760px;
}
.other {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.other:hover {
  color: var(--ink);
}
.inside {
  display: flex;
  flex-direction: column;
  width: 100%;
}
.inside-title {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.rows {
  margin: 0;
}
.row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: var(--space-4);
  padding: var(--space-3) 0;
  border-top: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
}
.row dt {
  font: var(--type-ui-body-strong);
  color: var(--ink-muted);
}
.row dd {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  min-width: 0;
}
.row-value {
  font: var(--type-ui-body);
  color: var(--ink);
}
.row-hint {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* The structure's parts, as long as each is in the book, darker towards the end. */
.lanes {
  display: grid;
  gap: 3px;
  width: min(320px, 100%);
  margin-top: var(--space-2);
}
.lanes i {
  height: 6px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--tone, var(--ink-faint)) var(--k), var(--sheet));
}
/* Leaving for Write: the cover and the rest go, the heron flies, the title and its rule stay. */
.leaving .inner.at-sentence > .opened {
  opacity: 1;
}
.slab > *,
.side > *,
.face > * {
  transition: opacity 0.3s;
}
.leaving .slab {
  background: transparent;
  box-shadow: none;
}
/* The heron flies out over the page, not inside the column it stood in; and the marks travel
   over the columns, not inside them. */
.leaving .side,
.travelling .side,
.travelling .slab {
  overflow: visible;
}
.leaving .slab > *,
.leaving .side > :not(.face),
.leaving .face > :not(.lander, .rule, .title) {
  opacity: 0;
  pointer-events: none;
}
/* The setup: the book's title over its steps, as wide as the page allows. */
.inner.at-setup {
  padding: 0;
  /* One question at a time: the page holds still, the question scrolls in its own column, and
     the way along and the foot stay in sight. */
  overflow-y: hidden;
}
.at-setup .foot {
  flex: none;
  margin-bottom: 0;
}
.setup-title {
  margin: var(--space-1) 0 0;
  font: var(--type-page-title);
}
.at-setup .foot {
  width: min(980px, 100%);
  padding-bottom: var(--space-5);
}
.at-sentence .foot {
  width: 100%;
  margin: 0;
  padding: var(--space-4) var(--space-6) var(--space-5);
}

/* The foot: where the book lives, then the primary button. */
.foot {
  margin-bottom: auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  width: min(960px, 100%);
  margin-top: var(--space-3);
  padding-top: var(--space-4);
  border-top: 1px solid var(--line);
}
.quiet {
  width: auto;
  min-height: 0;
  height: 28px;
  padding: 0 8px 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  box-shadow: none;
}

/* A wide window: the shelf a bookcase on the left, its groups wrapping onto shelves, and the book
   looked at told about in a panel on the right, where it stays while the shelf scrolls, as does the
   foot with its button. */
@media (min-width: 1000px) {
  .shelf-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
    align-items: start;
    gap: var(--space-6);
    width: min(1120px, 100%);
  }
  .rack {
    overflow: visible;
    padding: var(--space-3) 0 0;
  }
  .rack-row {
    justify-content: flex-start;
    row-gap: var(--space-6);
    width: auto;
    margin: 0;
    padding-inline: calc(var(--space-5) / 2);
  }
  .shelf-filters,
  .rack {
    grid-column: 1;
  }
  .shelf-filters {
    justify-content: flex-start;
    padding-inline: calc(var(--space-5) / 2);
  }
  /* One height for every template, the shelf's: a long one scrolls inside, so nothing around it
     moves from one book to the next. Its own content never sizes it. */
  .peek {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: stretch;
    contain: size;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    /* What is further down fades out at the edge, so the panel reads as one that scrolls. */
    mask-image: linear-gradient(to bottom, black calc(100% - 40px), transparent);
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    width: auto;
    min-height: 0;
    padding: var(--space-5);
    border-radius: var(--radius-card);
    background: var(--sheet-sunken);
  }
  .peek > * {
    flex: none;
  }
  .at-shelf .foot {
    position: sticky;
    z-index: 2;
    bottom: calc(var(--space-6) * -1);
    width: min(1120px, 100%);
    margin-top: 0;
    padding-bottom: var(--space-6);
    margin-bottom: calc(var(--space-6) * -1);
    background: var(--sheet);
  }
}
@media (max-width: 699px) {
  .title-page {
    top: var(--desk-gap);
    left: var(--desk-gap);
    width: calc(100 * var(--vw) - var(--desk-gap) * 2);
    height: calc(100 * var(--dvh) - var(--desk-gap) * 2);
  }
  .or {
    display: none;
  }
  .doors {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .door {
    min-height: 0;
  }
  /* The title page first, the cover with what the book starts with under it. */
  .opened {
    grid-template-columns: minmax(0, 1fr);
  }
  .slab {
    order: 1;
  }
}
/* A phone: the doors as rows, and the shelf a little lower. */
@media (max-width: 599px) {
  .lander {
    width: 68px;
    height: 66px;
  }
  .doors {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .door {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: var(--space-3);
    row-gap: 2px;
    padding: var(--space-3) var(--space-4);
  }
  .door-icon {
    grid-row: 1 / span 2;
    height: auto;
    padding-top: 2px;
  }
  .kind-shelf {
    width: 64px;
    overflow: hidden;
  }
  .rack {
    padding-inline: var(--space-4);
  }
  .peek {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }
  .peek-head {
    grid-row: auto;
  }
  .slab {
    padding: var(--space-5) var(--space-4) var(--space-5) calc(var(--space-4) + 8px);
  }
  .side {
    padding: var(--space-5) var(--space-4);
  }
  .row {
    grid-template-columns: 84px minmax(0, 1fr);
  }
  .at-sentence .foot {
    padding: var(--space-4);
  }
}
</style>

<style>
/* The chip's panel is teleported out of the page, where scoped rules do not reach it. */
.shiro-menu.details-pop {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: min(340px, calc(100 * var(--vw) - 24px));
  padding: var(--space-4);
}
/* With the AI setups in it, the list runs to the panel's bottom edge, no padding under it: what
   is past the end fades out there instead of being cut above a white strip (2027-01-02). The
   panel itself does not scroll; the list gives up height when the window is short. */
.shiro-menu.details-pop:has(.setup-cards) {
  padding-bottom: 0;
  overflow: hidden;
}
.details-pop .detail-setups {
  min-height: 0;
}
/* As it opens, each row settles in a beat after the one above. */
.details-pop[data-state='open'] > *,
.details-pop[data-state='open'] .setup-card {
  animation: details-row-in var(--dur-slide) var(--ease-out) backwards;
}
.details-pop[data-state='open'] > :nth-child(2) {
  animation-delay: var(--stagger-row);
}
.details-pop[data-state='open'] > :nth-child(3) {
  animation-delay: calc(var(--stagger-row) * 2);
}
.details-pop[data-state='open'] .setup-card:nth-child(1) {
  animation-delay: calc(var(--stagger-row) * 3);
}
.details-pop[data-state='open'] .setup-card:nth-child(2) {
  animation-delay: calc(var(--stagger-row) * 4);
}
.details-pop[data-state='open'] .setup-card:nth-child(n + 3) {
  animation-delay: calc(var(--stagger-row) * 5);
}
@keyframes details-row-in {
  from {
    opacity: 0;
    translate: 0 var(--rise);
  }
}
@keyframes details-pop-icon {
  0% {
    scale: 0.6;
    rotate: -12deg;
  }
  60% {
    scale: 1.15;
    rotate: 4deg;
  }
}
.details-pop .details-head {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.details-pop .detail {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.details-pop .detail-name {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
/* The AI setups as cards, each with its icon and what it promises; the chosen one ringed in ink,
   as the doors on the page are. */
.details-pop .setup-cards {
  --fade-top: 24px;
  --fade-bottom: 48px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  margin: 0 calc(var(--space-2) * -1);
  /* The panel's own bottom padding, inside the list: scrolled to its end, the last card sits as
     far from the edge as the panel's other sides. */
  padding-bottom: var(--space-4);
  max-height: min(360px, calc(55 * var(--vh)));
  overflow-y: auto;
}
.details-pop .setup-card {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) 16px;
  align-items: center;
  gap: 10px;
  padding: var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--dur-press) var(--ease),
    box-shadow var(--dur-press) var(--ease);
}
.details-pop .setup-card:hover {
  background: var(--hover);
}
.details-pop .setup-card[aria-checked='true'] {
  background: var(--sheet-sunken);
  box-shadow: inset 0 0 0 1.5px var(--ink);
}
.details-pop .setup-card:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.details-pop .setup-card-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink-muted);
  transition:
    translate var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.details-pop .setup-card:hover .setup-card-icon {
  translate: 0 calc(var(--rise) / -4);
}
.details-pop .setup-card[aria-checked='true'] .setup-card-icon {
  background: var(--sheet);
  color: var(--ink);
}
.details-pop .setup-card-icon .popped {
  animation: details-pop-icon var(--dur-pop) var(--ease-spring);
}
.details-pop .setup-card-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.details-pop .setup-card-name {
  font: var(--type-ui-body-strong);
}
.details-pop .setup-card-about {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.details-pop .setup-card-models {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: var(--space-2);
  row-gap: 1px;
  margin-top: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* Each line: the role, then the model with its source's mark. */
.details-pop .setup-card-model {
  display: contents;
}
.details-pop .setup-card-role {
  color: var(--ink-faint);
}
.details-pop .setup-card-model-name {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.details-pop .setup-card-model-name > span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.details-pop .setup-card-model-name .source-icon {
  flex: none;
}
.details-pop .setup-card-ring {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px var(--line-control);
  transition: box-shadow var(--dur-slide) var(--ease-spring);
}
.details-pop .setup-card[aria-checked='true'] .setup-card-ring {
  box-shadow: inset 0 0 0 5px var(--ink);
}
</style>
