<script setup lang="ts">
import { useBesideAllowed } from '../../composables/phoneNav'
import {
  CALENDAR_KEYS,
  LANGUAGE_KEYS,
  APP_KEYS,
  displayValue,
  bookVariables,
  addTemplateProperties,
  entryFromTemplate,
  withBase,
  knowledgeAt,
  lookups,
  factAtPosition,
  factText,
  factsOf,
  factTypeOf,
  orderOf,
  parsePosition,
  removeStep,
  type Fact,
  type OrderKind,
  templateSource,
  isPerBook,
  isPageKind,
  type BookLanguage,
  bookOf,
  fieldsOf,
  kindIdOf,
  kindFields,
  setFactAt,
  type AvailableTemplate,
  type EntryTemplate,
  type Entry,
  type Include,
  mainImage,
  mediaType,
} from '@shiro/core'
import {
  ArrowUpRight,
  CornerUpRight,
  LayoutTemplate,
  BookOpen,
  Link2,
  Library,
  ListFilter,
  Lock,
  LockOpen,
  MoreHorizontal,
  PanelRight,
  Plus,
  Star,
  Trash2,
} from 'lucide-vue-next'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { useElementSize } from '@vueuse/core'
import { computed, inject, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { scanDrop, scanFiles } from '../../drop/scan'
import { useFileDrops } from '../../drop/useFileDrops'
import {
  OPEN_ENTRY,
  entryLocked,
  justMade,
  useAppearances,
  useWorld,
} from '../../composables/useWorld'
import { useBookmarksStore } from '../../stores/bookmarks'
import { useStoryStore } from '../../stores/story'
import ShiroSelect from '../base/ShiroSelect.vue'
import MenuRow from '../menu/MenuRow.vue'
import ShiroSeesItems from '../write/ShiroSeesItems.vue'
import DropSpot from '../base/DropSpot.vue'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { useTranslateStore } from '../../stores/translate'
import { useWorldScanStore } from '../../stores/worldScan'
import NameDialog from '../base/NameDialog.vue'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import MoveToDialog from './MoveToDialog.vue'
import SaveTemplateDialog from '../templates/SaveTemplateDialog.vue'
import { useTemplateQuestionsStore } from '../../stores/templateQuestions'
import { useTemplatesStore } from '../../stores/templates'
import { useLinks } from '../../composables/useLinks'
import LinkedFrom from '../base/LinkedFrom.vue'
import AutoText from './AutoText.vue'
import { templateEntryName } from './entryName'
import EntryProperties from './EntryProperties.vue'
import EntryOrigin from './EntryOrigin.vue'
import EntryStart from './EntryStart.vue'
import NotesText from './NotesText.vue'
import PageText from './PageText.vue'
import MindMapPage from './MindMapPage.vue'
import PicturePage from './PicturePage.vue'
import WhiteboardCanvas from '../whiteboard/WhiteboardCanvas.vue'
import { useBoardStore } from '../../stores/board'
import { ENTRY_NOTES, useAgentNewsStore } from '../../stores/agentNews'
import { oldValueLine } from '../../composables/agentNews'
import AgentFieldMark from '../write/AgentFieldMark.vue'
import { agentBrand } from '../write/agentBrand'
import EntryAgentNews from './EntryAgentNews.vue'
import CalendarDetails from './CalendarDetails.vue'
import LanguageDetails from './LanguageDetails.vue'
import AppDetails from './AppDetails.vue'
import OnMap from './OnMap.vue'
import RuleCheck from './RuleCheck.vue'
import ClaimDetails from './ClaimDetails.vue'
import { useProjectRole } from '../../composables/useProjectRole'
import MediaStrip from './MediaStrip.vue'
import PageFaces from '../shell/PageFaces.vue'
import ProposalCard from './ProposalCard.vue'
import SourceDetails from './SourceDetails.vue'
import { manuscriptVars } from '../../manuscript'
import { useNotebookName } from '../../composables/useNotebookName'

// An entry page (board AppWorld, 660px), read like a document: the image beside the kind line and
// the name, the fields as properties (keys muted, per-book tags), relations and threads, then the
// notes as the page's body, and one line at the foot saying where it is named and what links to it,
// each opening its tab in the entry's panel. No rules or section labels: spacing groups it.
const props = defineProps<{ entry: Entry }>()
/** No pane beside the text on a phone. */
const paneOk = useBesideAllowed()
const { t, te } = useI18n()
const notebookName = useNotebookName()
const workspace = useWorkspaceStore()
const w = useWorld()
const drops = useFileDrops()
const links = useLinks()
/**
 * A link to a page that does not exist yet, opened from a Carnet's page: the page is made (where
 * the link's path says, else beside this one) and opened (docs/specs/2026-12-06-carnet.md, "Links").
 */
async function makeMissing(target: string) {
  const world = workspace.world
  if (!world || locked.value) return
  const parts = target
    .split(/[#|]/)[0]!
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)
  const name = parts.pop()
  if (!name) return
  const where = parts.length
    ? { folder: parts[0]!, shelf: parts.slice(1).join('/') }
    : { folder: props.entry.folder, shelf: props.entry.shelf }
  const made = await world.create('custom', name, {}, where.folder ? where : { root: true })
  workspace.touchWorld()
  links.open(made.id)
}
/** A scene or note opens in Write; an entry opens here, or in the pane beside the text. */
function openLinked(id: string) {
  if (workspace.world?.get(id)) w.openEntry(id)
  else links.open(id)
}
/** A whiteboard fills the page: its board is the page's body, with no notes or fields. */
const whiteboard = computed(() => props.entry.kind === 'whiteboard')
const router = useRouter()
const boardStore = useBoardStore()
/** A scene's details, from a card on a whiteboard: the Board, with its panel beside it. */
function sceneDetails(id: string) {
  boardStore.selected = id
  void router.push({ name: 'lens', params: { projectId: workspace.currentId, lens: 'board' } })
}
/** Beside the text in Write, the page is already pinned there. */
const inPane = inject(OPEN_ENTRY, null) !== null
const ui = useUiStore()
function pinInWrite() {
  if (!workspace.currentId) return
  ui.pin(workspace.currentId, { kind: 'entry', id: props.entry.id })
  status.value = t('beside.pinned', { title: props.entry.name })
}
/** The entry's panel is open beside the page: its header holds the bookmark, the pin and the
 *  lock, so the page leaves them out (as Write's scene menu does). */
const inDrawer = computed(() => !inPane && ui.scenePage && !ui.focus)
const bookmarks = useBookmarksStore()
const starred = computed(() => bookmarks.has({ kind: 'entry', id: props.entry.id }))
/** Locked: the page reads as it is, with no way to change it but Unlock (docs/world, "Locks"). */
const locked = computed(() => entryLocked(props.entry))
/** Fields Shiro filled that the writer has not confirmed: each shows the AI dot until it changes. */
const aiFilled = computed(() => {
  const v = props.entry.data.ai_filled
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
})
/** The dot clicked: the field is the writer's as it stands. */
function confirmField(key: string) {
  const left = aiFilled.value.filter((k) => k !== key)
  void w.update(props.entry.id, { ai_filled: left.length ? left : undefined })
}
function toggleLock() {
  const on = !locked.value
  void w.update(props.entry.id, { locked: on ? true : undefined })
  // The note under the name says what the lock means; the status only says it took.
  status.value = on ? t('world.lock.mark') : t('world.lock.unlocked')
}
const scan = useWorldScanStore()
const proposals = computed(() => scan.forEntry(props.entry.name))

// Templates (docs/templates): a new entry offers its kind's templates as chips; a template's
// fields join the kind's own, and its prompts show in the fields while they are empty.
const templates = useTemplatesStore()
const questions = useTemplateQuestionsStore()
/** The entry's kind as templates and properties name it: the writer's own kind, else Shiro's. */
const kindId = computed(() => kindIdOf(props.entry, workspace.customKinds))
/**
 * The kind's templates in the two groups of every template menu (docs/templates/README.md,
 * “Template menus”): This book's chips, the default first, then More templates, folded behind a
 * chip of its own unless This book has none.
 */
const kindGroups = computed(() =>
  templates.entryGroups(
    kindId.value,
    workspace.cast.find((m) => m.entry === props.entry.name)?.role,
  ),
)
const kindTemplates = computed(() => [...kindGroups.value.book, ...kindGroups.value.more])
const moreChips = ref(false)
/** The entry has nothing yet: no field, no notes. */
const fresh = computed(
  () =>
    !props.entry.body.trim() &&
    Object.keys(props.entry.data).every(
      (k) => k === 'id' || k === 'type' || k === 'name' || k === 'created',
    ),
)
const dismissed = ref<string | null>(null)
const offerTemplates = computed(
  () =>
    fresh.value &&
    !locked.value &&
    kindTemplates.value.length > 0 &&
    dismissed.value !== props.entry.id,
)
/**
 * A new entry opens on its title page (EntryStart): an entry New just made, still under its
 * placeholder name and with nothing in it, of a kind that has templates. Decided when the entry
 * opens, so adding a portrait there does not close the page; the page closes when the writer
 * chooses how to start.
 */
const startFor = ref<string | null>(null)
watch(
  () => props.entry.id,
  (id) => {
    startFor.value =
      offerTemplates.value &&
      !entryLocked(props.entry) &&
      !isPageKind(props.entry.kind) &&
      props.entry.name === t(`world.newName.${props.entry.kind}`)
        ? id
        : null
  },
  { immediate: true },
)
/**
 * The name New gave it ("New idea") is a placeholder, not a name: the field shows it greyed and
 * empty, so typing replaces it, and leaving it empty keeps it.
 */
const placeholderName = computed(() => {
  const k = `world.newName.${props.entry.kind}`
  return te(k) ? t(k) : t('world.newName.custom')
})
const unnamed = computed(() =>
  [placeholderName.value, t('world.newName.page'), t('world.newName.custom')].includes(
    props.entry.name,
  ),
)
/** The entry New just made opens with the caret in its name. */
watch(
  () => props.entry.id,
  (id) => {
    if (justMade.value !== id) return
    justMade.value = null
    if (entryLocked(props.entry)) return
    void nextTick(() =>
      pageEl.value?.querySelector<HTMLTextAreaElement>('.title textarea.name')?.focus(),
    )
  },
  { immediate: true },
)
const starting = computed(
  () => startFor.value === props.entry.id && dismissed.value !== props.entry.id,
)
function started() {
  dismissed.value = props.entry.id
  startFor.value = null
}
async function useTemplate(picked: AvailableTemplate<EntryTemplate>) {
  // A template that asks opens its questions first (docs/templates/README.md,
  // “Questions when an item is made”); cancelled, nothing is written.
  const answers = await questions.ask(picked)
  if (!answers) return
  // One from More templates is the book's from now on; an archetype brings its base's fields
  // too, its own prompts winning.
  // All of it one change in the book's history (docs/templates/README.md, “History”).
  await templates.action(picked, async () => {
    const x = withBase(await templates.take(picked), templates.entries)
    const v = workspace.vault
    // Its typed fields are the book's properties on the kind from now on (docs/templates/README.md,
    // “Fields and properties”).
    if (v) await addTemplateProperties(v, [x])
    const r = entryFromTemplate(
      x,
      v
        ? await bookVariables(v, { title: props.entry.name, world: workspace.world ?? undefined })
        : {},
      { answers, library: templates.items },
    )
    await w.update(props.entry.id, r.data, r.body || undefined)
    // An answer that names it (`into: title`); else, still "New character", it is named for what
    // it is: the template, an archetype by its base ("Romance lead") (docs/templates/README.md,
    // “Scene, entry and note templates”).
    const named =
      r.title ||
      (props.entry.name === t(`world.newName.${props.entry.kind}`)
        ? templateEntryName(workspace.world, x, templates.entries)
        : '')
    if (named && named !== props.entry.name) await w.rename(props.entry.id, named)
  })
  // Its top, where its name and first fields are.
  void nextTick(() => pageEl.value?.scrollIntoView({ block: 'start' }))
}
const pageEl = ref<HTMLElement>()
const prompts = computed(() => {
  const p = props.entry.data.prompts
  return (p && typeof p === 'object' ? p : {}) as Record<string, string>
})
const savingTemplate = ref(false)
const entrySource = (name: string, description: string) =>
  templateSource({
    kind: 'entry',
    name,
    description,
    entryKind: kindId.value,
    data: props.entry.data,
    body: props.entry.body,
  })
const templateSaved = (where: 'project' | 'library', name: string) =>
  (status.value = t(`templates.save.saved.${where}`, { name }))
const { appearanceOf } = useAppearances()

/** Keys that are not fields: identity, structure, and what other parts of the page show. */
const RESERVED = new Set([
  'check',
  'tracker',
  'prompts',
  // A template's slot (docs/templates, "Slots"): where the guided path writes, never a field.
  'slot',
  'id',
  'type',
  'name',
  'aliases',
  // What the entry's name becomes in each language of the book (Publish › Translations).
  'translations',
  'include',
  'relations',
  'media',
  'threads',
  'key',
  'csl',
  'highlights',
  'image_view',
  'cover_image',
  'cover_y',
  'ai_filled',
  // Where an entry made from the book's text came from: said under its name, never a field.
  'moved_from',
  'from_book',
  // Which template made it, and what it offers to try in empty fields.
  'template',
  'suggestions',
  'created',
  'sources',
  'status',
  'verified',
  'verdict',
  // Built-in properties, in their own rows above the fields.
  'label',
  'keywords',
  'ai',
  'pinned',
  'spoilers',
  // The lock: shown beside the kind line and above the fields, never as a field.
  'locked',
])

/** The kind's own fields, as the book is fiction or not (a real person has no arc). */
const kindKeys = computed(() => {
  void workspace.version
  const p = workspace.vault?.project
  return kindFields(props.entry.kind, p ? bookOf(p, workspace.vault?.series).fiction : true)
})
/** What the book's properties are shown on: the writer's own kind, else Shiro's. */
const propertyTarget = kindId
/** The book's own properties on this kind: they have their own rows (EntryProperties). */
const propertyKeys = computed(() => {
  void workspace.version
  const v = workspace.vault
  return new Set(v ? fieldsOf(v, propertyTarget.value).map((f) => f.key) : [])
})
/** Empty default fields the writer chose to fill in during this visit. */
const shown = ref<string[]>([])
const missing = computed(() =>
  [...(props.entry.aliases.length ? [] : ['aliases']), ...kindKeys.value.map((f) => f.key)].filter(
    (k) =>
      !(k in props.entry.data) &&
      !propertyKeys.value.has(k) &&
      !shown.value.includes(k) &&
      !(props.entry.kind === 'source' && k === 'source_type'),
  ),
)
function showField(key: string) {
  shown.value = [...shown.value, key]
  requestAnimationFrame(() =>
    document.querySelector<HTMLTextAreaElement>(`[data-field="${key}"] textarea`)?.focus(),
  )
}
/**
 * A diagram or a mind map: a page of its own, with no fields or story. So is a Carnet's page with no
 * kind: its text only (docs/specs/2026-12-06-carnet.md).
 */
const page = computed(
  () => isPageKind(props.entry.kind) || (w.carnet.value && props.entry.kind === 'custom'),
)
/** Sources, claims and pages are text; they have no portrait. */
const plain = computed(
  () => props.entry.kind === 'source' || props.entry.kind === 'claim' || page.value,
)
const projectRole = useProjectRole()
const canEditCalendar = computed(() => projectRole.full.value)
const book = computed(() => (workspace.series ? workspace.asOfBook : null))

// As of (docs/analysis 7.6): a point in the book, the current scene when the page opens beside
// Write, the end of the book otherwise. Fields show their value at that point; a field that
// changes later shows a dot, and the later value when asked. The control lives in Through the
// book at the foot of the page (a list of the moments the entry changes, or a ruler); above the
// fields there is only a line saying the page is earlier in the book, with the way back.
const story = useStoryStore()
const index = computed(() => {
  void workspace.version
  void workspace.seriesVaults
  return workspace.storyIndexNow()
})
const asBook = computed(() => {
  const books = index.value.books
  const n = book.value
  return (
    (n ? books[n - 1] : books.find((b) => b.id === workspace.vault?.project.id)) ?? books[0] ?? null
  )
})
const asScenes = computed(() => asBook.value?.scenes ?? [])
/** The slider: a scene's place in the book, or its length for the end of the book. */
const asOf = ref(0)
const orderChoice = ref<'own' | OrderKind>('own')
const ORDERS: OrderKind[] = ['reading', 'story', 'chronology', 'release']
watch(
  () => [props.entry.id, asBook.value?.id, asScenes.value.length] as const,
  () => {
    const open = inPane ? workspace.lastScene : null
    const i = open ? asScenes.value.findIndex((x) => x.id === open) : -1
    asOf.value = i >= 0 ? i : asScenes.value.length
  },
  { immediate: true },
)
const atEnd = computed(() => asOf.value >= asScenes.value.length)
const asOfLabel = computed(() =>
  atEnd.value
    ? t('world.asOf.end')
    : t('world.asOf.scene', {
        n: asOf.value + 1,
        title: asScenes.value[asOf.value]?.title ?? '',
      }),
)
/** Where the fields are read: the scene, or the book's last scene in the order in use. */
function positionFor(kind: OrderKind): string | null {
  const b = asBook.value
  if (!b) return null
  if (!atEnd.value) return asScenes.value[asOf.value]!.id
  if (!b.scenes.length) return `book:${b.id}`
  const o = orderOf(index.value, kind)
  let last = b.scenes[0]!
  for (const x of b.scenes)
    if ((o.rank(x.id) ?? -Infinity) > (o.rank(last.id) ?? -Infinity)) last = x
  return last.id
}
const sceneTitle = (id: string | undefined) => {
  if (!id) return ''
  const p = parsePosition(id)
  if (p?.kind === 'book') {
    const i = index.value.books.findIndex((b) => b.id === p.book)
    return i >= 0 ? t('world.book', { n: i + 1 }) : id
  }
  for (const b of index.value.books) {
    const x = b.scenes.find((y) => y.id === id)
    if (x) return x.title
  }
  return p?.kind === 'title' ? p.title : id
}
const showLater = ref<string[]>([])

// A field an outside agent changed that the writer has not looked at yet washes in the agent's
// colour, with its face by the name (AgentFieldMark: what it held before) and, for a short value,
// what it was struck under it, until it has been on screen a few seconds, as a scene's details do
// in the drawer.
const agentNews = useAgentNewsStore()
const agentTone = (key: string) => {
  const it = agentNews.entryFieldNews(props.entry.id, key)
  return it ? agentBrand(it.by).tone : undefined
}
const agentWas = (key: string) => {
  const it = agentNews.entryFieldNews(props.entry.id, key)
  if (!it) return null
  const text = oldValueLine(it.from)
  return text === null ? null : { text }
}
const notesTone = computed(() => agentTone(ENTRY_NOTES))
watch(
  () => props.entry.id,
  () => (showLater.value = []),
)

/** A field's name. A character's or group's own `role` (a template's question: "The ex") is not
 * its Role in the cast, the row above it (EntryProperties): it gets a name of its own. */
const fieldLabel = (key: string) => {
  if (key === 'role' && (props.entry.kind === 'character' || props.entry.kind === 'group'))
    return t('world.fields.roleInStory')
  return te(`world.fields.${key}`)
    ? t(`world.fields.${key}`)
    : key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
}
const fields = computed(() => {
  // A kind's field that is a property of the book too has the property's row (EntryProperties).
  const known = kindKeys.value.map((f) => f.key).filter((k) => !propertyKeys.value.has(k))
  const calendarKeys: readonly string[] =
    props.entry.kind === 'calendar'
      ? CALENDAR_KEYS
      : props.entry.kind === 'language'
        ? LANGUAGE_KEYS
        : props.entry.kind === 'app'
          ? APP_KEYS
          : []
  const extra = Object.keys(props.entry.data).filter(
    (k) =>
      !RESERVED.has(k) &&
      !known.includes(k) &&
      !calendarKeys.includes(k) &&
      !propertyKeys.value.has(k),
  )
  // From a template, its fields in its order (the character interview's five parts), then the
  // kind's own (docs/templates/README.md, “Scene, entry and note templates”).
  const p = props.entry.data.prompts
  const ordered =
    typeof props.entry.data.template === 'string' && p && typeof p === 'object'
      ? Object.keys(p).filter((k) => known.includes(k) || extra.includes(k))
      : []
  const all = [...new Set([...ordered, ...known, ...extra])].filter(
    (k) => !(props.entry.kind === 'source' && k === 'source_type'),
  )
  const list = all
    .filter((k) => k in props.entry.data || shown.value.includes(k))
    .map((key) => {
      const raw = props.entry.data[key]
      const type = factTypeOf(story.types, key, props.entry.kind)
      const kind = orderChoice.value === 'own' ? type.order : orderChoice.value
      const place = { index: index.value, order: orderOf(index.value, kind) }
      const at = factAtPosition(raw, positionFor(kind), place, type)
      // What comes next, shown only when the writer asks.
      const later = at.changesLater
        ? factAtPosition(raw, null, place, type).steps.find((x) => x.from && !at.steps.includes(x))
        : undefined
      return {
        key,
        label: fieldLabel(key),
        long: kindKeys.value.find((f) => f.key === key)?.long ?? false,
        text: factText(at.value),
        at,
        later,
        perBook: isPerBook(raw),
        /** A step from a scene: "from The bridge" under the value. */
        fromScene:
          at.since?.from && parsePosition(at.since.from)?.kind !== 'book'
            ? sceneTitle(at.since.from)
            : '',
      }
    })
  // Locked, a field with nothing in it is a question no one can answer: it is left out.
  return locked.value ? list.filter((f) => f.text.trim()) : list
})

async function setField(key: string, text: string) {
  const old = props.entry.data[key]
  const value =
    text.trim() === '' ? undefined : /^\d+$/.test(text.trim()) ? Number(text) : text.trim()
  // A value that holds from a scene is that step's value: editing it changes the step.
  const f = fields.value.find((x) => x.key === key)
  if (Array.isArray(old) && f?.at.since?.from) {
    const steps = old.map((x) =>
      x && typeof x === 'object' && (x as { from?: string }).from === f.at.since!.from
        ? { ...(x as object), value: value ?? null }
        : x,
    )
    await w.update(props.entry.id, { [key]: steps })
    return
  }
  const next =
    value === undefined && !isPerBook(old) ? undefined : setFactAt(old, value ?? '', book.value)
  await w.update(props.entry.id, { [key]: next })
}

// Changes from a scene… (7.4): a step from the scene picked, the current scene in Write first.
const changing = ref<{ key: string; label: string; scene: string; value: string } | null>(null)
function askChange(key: string, label: string) {
  const open = workspace.lastScene
  const here =
    asScenes.value.find((x) => x.id === open) ?? asScenes.value[atEnd.value ? 0 : asOf.value]
  changing.value = { key, label, scene: here?.id ?? '', value: '' }
}
async function saveChange() {
  const c = changing.value
  if (!c || !c.scene) return
  const v = c.value.trim()
  const value = v === '' ? null : /^\d+$/.test(v) ? Number(v) : v
  if (await story.writeStep(props.entry.id, c.key, { value, from: c.scene })) {
    status.value = t('world.changes.saved', { field: c.label, scene: sceneTitle(c.scene) })
    changing.value = null
    const i = asScenes.value.findIndex((x) => x.id === c.scene)
    if (i >= 0) asOf.value = i
  }
}
async function removeChange(key: string, from: string) {
  const old = props.entry.data[key]
  const type = factTypeOf(story.types, key, props.entry.kind)
  await w.update(props.entry.id, { [key]: removeStep(old, from, { index: index.value }, type) })
}

// In the story (7.6): every change to this entry in order, found ones with Keep and Reject.
const changes = computed<Fact[]>(() => {
  const d = story.data
  if (!d) return []
  const o = orderOf(d.index, orderChoice.value === 'own' ? 'reading' : orderChoice.value)
  const rank = (f: Fact) => {
    const p = parsePosition(f.from ?? f.scene ?? '')
    return (p ? o.rank(p) : null) ?? -Infinity
  }
  return factsOf(d)
    .filter((f) => f.subject === props.entry.id && !f.derived && (f.from || f.scene))
    .sort((a, b) => rank(a) - rank(b))
})

// Through the book: the changes grouped by the scene they happen in, in the order in use.
type Moment = { key: string; at: number; title: string; facts: Fact[] }
const moments = computed<Moment[]>(() => {
  const out: Moment[] = []
  for (const f of changes.value) {
    const key = f.from ?? f.scene ?? ''
    const last = out[out.length - 1]
    if (last?.key === key) last.facts.push(f)
    else
      out.push({
        key,
        at: asScenes.value.findIndex((x) => x.id === key),
        title: sceneTitle(key),
        facts: [f],
      })
  }
  return out
})
/** The moment the page is at: the latest one at or before the scene picked. */
const current = computed(() => {
  if (atEnd.value) return null
  let best: Moment | null = null
  for (const m of moments.value)
    if (m.at >= 0 && m.at <= asOf.value && (!best || m.at >= best.at)) best = m
  return best
})
const showTimeline = computed(
  () => !plain.value && asScenes.value.length > 0 && (changes.value.length > 0 || !atEnd.value),
)
/** The ruler: one tick per scene (left out on long books), a mark where the entry changes. */
const rulerTicks = computed(() => (asScenes.value.length <= 120 ? asScenes.value.length + 1 : 0))
const rulerMarks = computed(() => [
  ...new Set(moments.value.filter((m) => m.at >= 0).map((m) => m.at)),
])
const rulerAt = (i: number) => `${(i / Math.max(1, asScenes.value.length)) * 100}%`
const VIEW_KEY = 'shiro.entry.timeline'
const timelineView = ref<'list' | 'ruler'>(
  (() => {
    try {
      return globalThis.localStorage?.getItem(VIEW_KEY) === 'ruler' ? 'ruler' : 'list'
    } catch {
      return 'list'
    }
  })(),
)
function setView(v: 'list' | 'ruler') {
  timelineView.value = v
  try {
    globalThis.localStorage?.setItem(VIEW_KEY, v)
  } catch {
    // A private window: the choice lasts until the page closes.
  }
}
const toEnd = () => (asOf.value = asScenes.value.length)
const factValue = (v: unknown) => {
  if (typeof v === 'string' && v.startsWith('entry:'))
    return workspace.world?.get(v.slice(6))?.name ?? v
  return v === null || v === undefined ? t('world.changes.none') : factText(v)
}
function openFact(f: Fact) {
  const scene = f.scene ?? f.from
  if (scene) links.open(scene)
}
async function keep(f: Fact) {
  if (await story.keepFact(f)) status.value = t('world.changes.kept', { field: fieldLabel(f.type) })
}
async function reject(f: Fact) {
  if (await story.rejectFact(f))
    status.value = t('world.changes.rejected', { field: fieldLabel(f.type) })
}

// Knowledge (docs/analysis 21.3): what a character knows as of the slider, from where, with
// the stance; on a secret, who knows it and where each learns it.
const knowledge = computed(() => {
  const d = story.data
  const at = positionFor('story')
  if (!d || !at) return []
  const known = knowledgeAt(d, at, { subjects: [props.entry.id] }).get(props.entry.id)
  return (known ?? []).map((k, i) => ({
    key: `${JSON.stringify(k.value)}:${i}`,
    label: displayValue(d, k.value),
    stance: k.stance,
    how: k.how,
    scene: k.from,
    where: sceneTitle(k.from),
    quote: k.quote,
    found: k.state === 'found',
  }))
})
const holders = computed(() => {
  const d = story.data
  if (!d) return []
  const l = lookups(d)
  const value = `entry:${props.entry.id}`
  const first = new Map<string, Fact>()
  for (const f of factsOf(d, 'knows')) {
    if (f.value !== value) continue
    const o = l.order(f.subject === 'reader' ? 'reading' : 'story')
    const was = first.get(f.subject)
    if (!was || (o.rank(f.from ?? f.scene ?? '') ?? 0) < (o.rank(was.from ?? was.scene ?? '') ?? 0))
      first.set(f.subject, f)
  }
  return [...first.values()].map((f) => ({
    key: f.subject,
    name: f.subject === 'reader' ? t('here.reader') : (l.entry.get(f.subject)?.name ?? f.subject),
    stance: f.stance ?? 'knows',
    scene: f.scene ?? f.from,
    where: sceneTitle(f.scene ?? f.from),
    found: f.state === 'found',
  }))
})
/** Make secrets from these lines (8.1): each line of a character's secrets becomes a secret. */
async function makeSecrets(text: string) {
  const world = workspace.world
  if (!world) return
  const lines = text
    .split(/\n|;/)
    .map((x) => x.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)
  const taken = new Set(world.list().map((e) => e.name.toLowerCase()))
  let made = 0
  for (const line of lines) {
    const name = line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line
    if (taken.has(name.toLowerCase())) continue
    taken.add(name.toLowerCase())
    await world.create('secret', name, {
      statement: line,
      truth: 'true',
      about: [`[[${props.entry.name}]]`],
    })
    made++
  }
  workspace.touchWorld()
  status.value = t('world.knowledge.made', { n: made }, made)
}

const addingField = ref(false)
async function addField(name: string) {
  const key = name.trim().toLowerCase().replace(/\s+/g, '_')
  if (key && !(key in props.entry.data)) await w.update(props.entry.id, { [key]: '' })
}

const aliasesText = computed(() => props.entry.aliases.join(', '))

// The book's languages: what the name becomes in each, kept as written when empty.
const translate = useTranslateStore()
const nameIn = computed(() =>
  isPageKind(props.entry.kind)
    ? []
    : translate.languages().map((l) => {
        const v = props.entry.data.translations as Record<string, unknown> | undefined
        return { code: l.code, value: typeof v?.[l.code] === 'string' ? (v[l.code] as string) : '' }
      }),
)
async function setNameIn(code: BookLanguage, value: string) {
  const had = props.entry.data.translations
  const next: Record<string, unknown> = had && typeof had === 'object' ? { ...had } : {}
  if (value.trim()) next[code] = value.trim()
  else delete next[code]
  await w.update(props.entry.id, { translations: Object.keys(next).length ? next : undefined })
}
async function setAliases(text: string) {
  const list = text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  await w.update(props.entry.id, { aliases: list.length ? list : undefined })
}

// Renaming offers to update mentions in the text.
const renaming = ref<{ from: string; to: string; count: number } | null>(null)
const status = ref('')
async function setName(name: string) {
  const to = name.trim()
  const from = props.entry.name
  if (!to || to === from) return
  const { count } = w.mentionsOf(from)
  await w.rename(props.entry.id, to)
  if (count) renaming.value = { from, to, count }
}
async function updateMentions() {
  const r = renaming.value
  renaming.value = null
  if (!r) return
  const n = await w.renameMentions(r.from, r.to)
  status.value = t('world.rename.done', { n }, n)
}

/**
 * The template the entry was made from (`template`), as the book has it now: it says the sentence
 * under the name. Its role and archetype are rows of their own (EntryProperties), not in the kind
 * line.
 */
const madeFrom = computed(() => {
  const id = props.entry.data.template
  if (typeof id !== 'string') return null
  return templates.entries.find((x) => x.id === id && x.entryKind === kindId.value) ?? null
})
/** What to try in each empty field (`suggestions`): an archetype's wounds and lies. */
const suggestions = computed(() => {
  const s = props.entry.data.suggestions
  return (s && typeof s === 'object' ? s : {}) as Record<string, string[]>
})
const sourceType = computed(() => {
  const st = props.entry.data.source_type
  return props.entry.kind === 'source' && typeof st === 'string' && te(`research.types.${st}`)
    ? t(`research.types.${st}`)
    : null
})
/** Where an entry made from the book's own text came from (dragged out of Write). */
const cameFrom = computed(() => {
  const d = props.entry.data
  if (typeof d.moved_from === 'string' && d.moved_from)
    return t('drag.movedFrom', { name: d.moved_from })
  return typeof d.from_book === 'string' && d.from_book ? t('drag.fromBook') : ''
})
/** Its kind alone (a source adds its type): the role and the archetype are rows below. */
const kindLine = computed(() =>
  sourceType.value ? `${w.kindName(props.entry)} · ${sourceType.value}` : w.kindName(props.entry),
)
const owner = computed(() => {
  const o = workspace.worldOwner
  return o.level === 'book' ? null : t(`world.owner.${o.level}`, { name: o.name })
})

const threads = computed(() => {
  const v = props.entry.data.threads
  return (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter(
    (x): x is string => typeof x === 'string',
  )
})
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

const sceneCount = computed(() => appearanceOf(props.entry.id).scenes)
const appearsIn = computed(() => sceneCount.value > 0)
/** The foot names what there is, and only that: no "not yet" lines on an empty entry. */
const shownScenes = computed(() => !plain.value && appearsIn.value)
const shownLinks = computed(() => !inPane && linkedCount.value > 0)
const linkedCount = computed(() => links.linkedFrom(props.entry.id).length)
/** The first row's width (who is here, the counts, the star, ⋯): the title keeps clear of it. */
const toplineEl = ref<HTMLElement>()
const { width: toplineWidth } = useElementSize(toplineEl, undefined, { box: 'border-box' })
const linkedLine = computed(() =>
  linkedCount.value
    ? t('world.linkedHere', { n: linkedCount.value }, linkedCount.value)
    : t('world.linkedNone'),
)
const appears = computed(() => {
  const a = appearanceOf(props.entry.id)
  if (!a.scenes) return t('world.notMentioned')
  const scenes = t('world.scenesN', { n: a.scenes }, a.scenes)
  const line = workspace.series
    ? t('world.appears', { scenes, books: t('world.booksN', { n: a.books }, a.books) })
    : t('world.appearsOne', { scenes })
  const n = workspace.asOfBook
  const later = fields.value.some((f) => f.at.changesLater)
  return later && n ? `${line} · ${t('world.hiddenLater', { later: n + 1, n })}` : line
})

/** Where Shiro reads the entry: with every message, when it is mentioned, never. */
const INCLUDE: Include[] = ['always', 'mentioned', 'never']
async function setInclude(v: unknown) {
  await w.update(props.entry.id, { include: v === 'mentioned' ? undefined : (v as Include) })
  status.value = t(`world.include.said.${v as Include}`)
}
// Files dragged in from the computer, on the page: media joins the entry as its files (an image
// does not become its main one), text joins its notes. On the portrait (MediaStrip), an image
// becomes the main one: the portrait takes the drag itself, and refuses what is not an image.
const carriesFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
const onPortrait = (e: DragEvent) =>
  !!(e.target as Element | null)?.closest?.('[data-portrait], [data-cover]')
function dragOver(e: DragEvent) {
  // A whiteboard takes its own drops: images become cards on it.
  if (whiteboard.value || locked.value || !carriesFiles(e) || onPortrait(e)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}
async function drop(e: DragEvent) {
  if (whiteboard.value || locked.value || !carriesFiles(e) || e.defaultPrevented) return
  e.preventDefault()
  // Read now, in the drop itself: the browser forgets the files once the event is over.
  const scanning = scanDrop(e.dataTransfer)
  const name = props.entry.name
  const scan = await scanning
  const ok = await drops.admit(scan, name)
  if (!ok) return
  const r = await drops.progress(name, ok.take.length, (step, signal) =>
    w.dropOnEntry(props.entry.id, ok.take, { step, signal, asFiles: true }),
  )
  status.value = [
    r.taken ? t('world.drop.added', { n: r.taken, name }, r.taken) : t('world.drop.nothing'),
    r.cancelled ? t('world.drop.stopped', { n: r.taken, total: ok.take.length }) : '',
    drops.leftOut({ scan, tooLarge: ok.tooLarge, unreadable: r.unreadable, longText: r.longText }),
  ]
    .filter(Boolean)
    .join(' ')
}
/**
 * Files dropped on the portrait, or on the cover (`cover`): the first image becomes the main one, or
 * the cover, and the rest join as files.
 */
async function portraitDrop(e: DragEvent, cover = false) {
  if (whiteboard.value || locked.value) return
  const scanning = scanDrop(e.dataTransfer)
  const id = props.entry.id
  const name = props.entry.name
  const scan = await scanning
  const ok = await drops.admit(scan, name)
  if (!ok) return
  const image = ok.take.find((f) => mediaType(f.name) === 'image')
  if (!image) return void (status.value = t('world.drop.onlyImage'))
  const rest = ok.take.filter((f) => f !== image)
  let made = false
  const r = await drops.progress(name, ok.take.length, async (step, signal) => {
    made = !!(await (cover ? w.setCoverFile(id, image) : w.setPortrait(id, image)).catch(
      () => null,
    ))
    step()
    return w.dropOnEntry(id, rest, { step, signal, asFiles: true })
  })
  status.value = [
    made ? (cover ? t('world.drop.coverSet', { name }) : portraitSaid(name)) : '',
    r.taken ? t('world.drop.added', { n: r.taken, name }, r.taken) : '',
    r.cancelled
      ? t('world.drop.stopped', { n: r.taken + (made ? 1 : 0), total: ok.take.length })
      : '',
    drops.leftOut({
      scan,
      tooLarge: ok.tooLarge,
      unreadable: r.unreadable + (made ? 0 : 1),
      longText: r.longText,
    }),
  ]
    .filter(Boolean)
    .join(' ')
}
const portraitSaid = (name: string) =>
  t(props.entry.kind === 'character' ? 'world.drop.portraitSet' : 'world.drop.pictureSet', {
    name,
  })

/** Move to… (pick 3A): any folder of the World or its root; a folder of another kind asks first. */
const moving = ref(false)
const entryDir = computed(() => [props.entry.folder, props.entry.shelf].filter(Boolean).join('/'))
const kindAsk = ref<string | null>(null)
const kindAskOpen = computed({
  get: () => kindAsk.value !== null,
  set: (v) => {
    if (!v) kindAsk.value = null
  },
})
const pageAt = (dir: string) => !dir && props.entry.kind === 'custom'
function movePicked(dir: string) {
  const kind = w.kindAt(dir)
  if (kind !== props.entry.kind && !pageAt(dir)) kindAsk.value = dir
  else void moveTo(dir)
}
async function moveTo(dir: string) {
  kindAsk.value = null
  const moved = await w.moveEntryTo(props.entry.id, dir)
  if (moved) status.value = t('world.outline.movedTo', { name: moved.name, where: placeName(dir) })
}
function placeName(dir: string) {
  if (!dir) return notebookName.value
  if (!dir.includes('/')) {
    const kind = w.kindAt(dir)
    return kind === 'custom' ? dir : t(`world.kinds.${kind}`)
  }
  return dir.slice(dir.lastIndexOf('/') + 1)
}

/** Files picked with Upload still coming in, and for which entry: its media strip shows them. */
const incoming = ref<{ id: string; n: number } | null>(null)
const adding = computed(() => (incoming.value?.id === props.entry.id ? incoming.value.n : 0))
/**
 * Files picked with Upload: attached to the entry, whatever they are. `portrait`: picked for the
 * main image (the slot, or a new entry's portrait), so the first image becomes it; `cover`: picked
 * for the cover, which the first image becomes. Otherwise an entry with no main image keeps none
 * (`image_view: none`), as with a drop on the page.
 */
async function addMedia(files: File[], as?: 'portrait' | 'cover') {
  const portrait = as === 'portrait'
  const ww = workspace.world
  if (!ww || locked.value) return
  const scan = scanFiles(files)
  const name = props.entry.name
  const ok = await drops.admit(scan, name)
  if (!ok) return
  let unreadable = 0
  const id = props.entry.id
  const hadMain = !!mainImage(props.entry)
  const main = as ? ok.take.find((f) => mediaType(f.name) === 'image') : undefined
  incoming.value = { id, n: ok.take.length }
  try {
    await drops.progress(name, ok.take.length, async (step, signal) => {
      for (const f of ok.take) {
        if (signal.aborted) break
        try {
          if (f === main) {
            const set = as === 'cover' ? w.setCoverFile(id, f) : w.setPortrait(id, f)
            if (!(await set)) unreadable++
          } else await ww.addMedia(id, f.name, await f.read())
        } catch {
          unreadable++
        }
        if (incoming.value) incoming.value = { id, n: Math.max(0, incoming.value.n - 1) }
        step()
      }
    })
  } finally {
    incoming.value = null
  }
  const now = ww.get(id)
  if (!portrait && !hadMain && now && mainImage(now)) await w.update(id, { image_view: 'none' })
  workspace.touchWorld()
  status.value = drops.leftOut({ scan, tooLarge: ok.tooLarge, unreadable })
}
</script>

<template>
  <PicturePage v-if="entry.kind === 'picture'" :entry="entry" />
  <EntryStart
    v-else-if="starting"
    :entry="entry"
    @done="started"
    @add="(files) => addMedia(files, 'portrait')"
  />
  <article
    v-else
    ref="pageEl"
    :data-entry-page="entry.id"
    class="entry"
    :class="{ whiteboard }"
    :style="manuscriptVars(ui.editor)"
    :aria-label="entry.name"
    @dragover="dragOver"
    @drop="drop"
  >
    <DropSpot
      v-if="!whiteboard"
      :label="t('world.drop.onEntry', { name: entry.name })"
      class="entry-drop"
    />
    <component
      :is="plain ? 'div' : MediaStrip"
      :entry="entry"
      v-bind="plain ? {} : { locked, adding }"
      @add="addMedia"
      @portrait="portraitDrop"
      @cover="(e: DragEvent) => portraitDrop(e, true)"
    >
      <div class="title" :style="{ '--topline': `${toplineWidth}px` }">
        <p class="kind-line">
          <span>{{ kindLine }}</span>
          <span
            v-if="locked"
            class="locked-mark"
            :title="t('world.lock.mark')"
            data-testid="entry-locked-mark"
            ><Lock :size="14" :stroke-width="1.8" aria-hidden="true" /><span class="sr-only">{{
              t('world.lock.mark')
            }}</span></span
          >
          <span v-if="owner" class="owner"
            ><Library :size="14" :stroke-width="1.8" aria-hidden="true" />{{ owner }}</span
          >
          <span v-if="cameFrom" class="owner" data-testid="entry-came-from"
            ><BookOpen :size="14" :stroke-width="1.8" aria-hidden="true" />{{ cameFrom }}</span
          >
        </p>
        <AutoText
          :model-value="unnamed ? '' : entry.name"
          :placeholder="unnamed ? entry.name : undefined"
          :label="t('world.name')"
          :readonly="locked"
          class="name"
          data-testid="entry-name"
          @commit="setName"
        />
      </div>
    </component>
    <EntryOrigin
      v-if="madeFrom && !plain"
      :entry="entry"
      :template="madeFrom"
      :read-only="locked"
    />

    <p v-if="locked" class="lock-note" role="note" data-testid="entry-lock-note">
      <Lock :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ t('world.lock.note') }}</span>
      <button type="button" class="link" data-testid="entry-unlock" @click="toggleLock">
        {{ t('shiro.lock.unlock') }}
      </button>
    </p>

    <div ref="toplineEl" class="topline">
      <!-- Who is here first, then the page's own tools, as in Write's header. -->
      <PageFaces v-if="!inPane" />
      <!-- Where it is used, once it is (1C): the scenes that name it, what links here. -->
      <template v-if="!inPane && !plain">
        <button
          v-if="sceneCount"
          type="button"
          class="count tap-tall"
          :aria-label="appears"
          :title="appears"
          data-testid="entry-count-scenes"
          @click="ui.openEntryTab('scenes')"
        >
          <BookOpen :size="14" :stroke-width="1.8" aria-hidden="true" />{{ sceneCount }}
        </button>
        <button
          v-if="linkedCount"
          type="button"
          class="count tap-tall"
          :aria-label="linkedLine"
          :title="linkedLine"
          data-testid="entry-count-links"
          @click="ui.openEntryTab('links')"
        >
          <Link2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{ linkedCount }}
        </button>
      </template>
      <button
        v-if="!inDrawer"
        type="button"
        class="more star tap-tall"
        :class="{ on: starred }"
        :aria-label="t('bookmarks.add')"
        :aria-pressed="starred"
        :title="starred ? t('bookmarks.remove') : t('bookmarks.add')"
        data-testid="bookmark"
        @click="bookmarks.toggle({ kind: 'entry', id: entry.id })"
      >
        <Star
          :size="16"
          :stroke-width="1.8"
          :fill="starred ? 'currentColor' : 'none'"
          aria-hidden="true"
        />
      </button>
      <DropdownMenuRoot>
        <DropdownMenuTrigger
          class="more tap"
          :aria-label="t('world.menu', { name: entry.name })"
          data-testid="entry-menu"
        >
          <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
            <template v-if="!page">
              <ShiroSeesItems
                icon
                :choices="INCLUDE"
                keys="world.include"
                :model-value="entry.include ?? 'mentioned'"
                @update:model-value="setInclude"
              />
              <MenuRow
                v-if="!locked"
                :icon="Plus"
                :label="t('world.addField')"
                @select="addingField = true"
              />
              <DropdownMenuSeparator class="shiro-menu-sep" />
            </template>
            <MenuRow
              :icon="CornerUpRight"
              :label="t('world.moveTo')"
              data-testid="entry-move"
              @select="moving = true"
            />
            <MenuRow
              v-if="!inPane && !inDrawer && paneOk"
              :icon="PanelRight"
              :label="t('beside.pinInWrite')"
              @select="pinInWrite"
            />
            <MenuRow
              :icon="locked ? LockOpen : Lock"
              :label="locked ? t('shiro.lock.unlock') : t('shiro.lock.lock')"
              @select="toggleLock"
            />
            <MenuRow
              v-if="!page"
              :icon="LayoutTemplate"
              :label="t('templates.saveAs')"
              data-testid="entry-save-template"
              @select="savingTemplate = true"
            />
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <MenuRow
              :icon="Trash2"
              :label="t('world.trash')"
              danger
              :disabled="locked"
              data-testid="entry-trash"
              @select="w.trash(entry.id)"
            />
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>

    <EntryAgentNews v-if="!plain" :entry="entry.id" />

    <SourceDetails v-if="entry.kind === 'source'" :entry="entry" />
    <ClaimDetails v-else-if="entry.kind === 'claim'" :entry="entry" />

    <section v-if="proposals.length" class="proposals" :aria-label="t('world.scan.pending')">
      <ProposalCard v-for="p in proposals" :key="p.id" :proposal="p" />
    </section>

    <p v-if="!plain && asScenes.length && !atEnd" class="asof" data-testid="entry-asof">
      <span class="asof-label">{{ t('world.asOf.label') }}</span>
      <span class="asof-at">{{ asOfLabel }}</span>
      <button type="button" class="link asof-back" @click="toEnd">
        {{ t('world.asOf.back') }}
      </button>
    </p>

    <dl v-if="!page" class="fields">
      <div
        v-if="offerTemplates"
        class="row templates"
        role="group"
        :aria-label="t('templates.newEntry')"
        data-testid="entry-templates"
      >
        <dt>{{ t('templates.startFrom') }}</dt>
        <dd class="tags">
          <button
            v-for="x in kindGroups.book"
            :key="x.id"
            type="button"
            class="chip template"
            :data-template="x.id"
            data-group="book"
            :title="x.description"
            @click="useTemplate(x)"
          >
            {{ x.name
            }}<span v-if="x.id === kindGroups.defaultId" class="chip-meta">{{
              t('templates.menu.default')
            }}</span>
          </button>
          <button
            v-if="kindGroups.more.length && !kindGroups.open"
            type="button"
            class="chip template quiet"
            :aria-expanded="moreChips"
            data-testid="entry-templates-more"
            @click="moreChips = !moreChips"
          >
            {{ t('templates.menu.more') }}
          </button>
          <template v-if="kindGroups.open || moreChips">
            <button
              v-for="x in kindGroups.more"
              :key="x.id"
              type="button"
              class="chip template"
              :data-template="x.id"
              data-group="more"
              :title="x.description"
              @click="useTemplate(x)"
            >
              {{ x.name }}
            </button>
          </template>
          <button type="button" class="chip template quiet" @click="dismissed = entry.id">
            {{ t('templates.blank') }}
          </button>
        </dd>
      </div>
      <EntryProperties :entry="entry" :read-only="locked" />
      <div
        v-if="entry.aliases.length || shown.includes('aliases')"
        class="row"
        :class="{ 'by-agent': agentTone('aliases') }"
        :data-agent="agentTone('aliases')"
        data-field="aliases"
      >
        <dt>{{ t('world.aliases') }}<AgentFieldMark :entry="entry.id" field="aliases" /></dt>
        <dd>
          <AutoText
            :model-value="aliasesText"
            :label="t('world.aliases')"
            :placeholder="t('world.aliasesHint')"
            :readonly="locked"
            @commit="setAliases"
          />
        </dd>
      </div>
      <div
        v-for="l in locked ? nameIn.filter((x) => x.value) : nameIn"
        :key="`in-${l.code}`"
        class="row"
        :data-field="`translations.${l.code}`"
      >
        <dt>
          {{
            t('publish.translate.entry.in', { language: t(`publish.translate.names.${l.code}`) })
          }}
        </dt>
        <dd>
          <AutoText
            :model-value="l.value"
            :label="
              t('publish.translate.entry.in', { language: t(`publish.translate.names.${l.code}`) })
            "
            :placeholder="t('publish.translate.entry.placeholder')"
            :readonly="locked"
            @commit="(v) => setNameIn(l.code, v)"
          />
        </dd>
      </div>
      <div
        v-for="f in fields"
        :key="f.key"
        class="row"
        :class="{ long: f.long, 'by-agent': agentTone(f.key) }"
        :data-agent="agentTone(f.key)"
        :data-field="f.key"
      >
        <dt>
          <button
            v-if="aiFilled.includes(f.key) && !locked"
            type="button"
            class="ai-dot"
            :title="t('board.aiFilled')"
            :aria-label="t('board.aiFilled')"
            data-testid="entry-ai-dot"
            @click="confirmField(f.key)"
          />{{ f.label }}<AgentFieldMark :entry="entry.id" :field="f.key" />
        </dt>
        <dd>
          <span class="value">
            <AutoText
              :model-value="f.text"
              :label="f.label"
              :multiline="f.long"
              :placeholder="prompts[f.key] || t('world.empty_value')"
              :readonly="locked"
              @commit="(v) => setField(f.key, v)"
            />
          </span>
          <span
            v-if="!locked && !f.text && suggestions[f.key]?.length"
            class="tries"
            role="group"
            :aria-label="t('world.tries', { field: f.label })"
            data-testid="entry-tries"
          >
            <button
              v-for="x in suggestions[f.key]"
              :key="x"
              type="button"
              class="try"
              :data-try="f.key"
              @click="setField(f.key, x)"
            >
              <span class="try-word">{{ t('world.try') }}</span> {{ x }}
            </button>
          </span>
          <span v-if="f.at.before && f.at.before.book && !f.fromScene" class="tag">{{
            t('world.inBook', { value: factText(f.at.before.value), n: f.at.before.book })
          }}</span>
          <span v-else-if="f.at.since?.book && !f.fromScene" class="tag">{{
            t('world.sinceBook', { n: f.at.since.book })
          }}</span>
          <button
            v-if="f.later"
            type="button"
            class="later-dot"
            :aria-expanded="showLater.includes(f.key)"
            :aria-label="t('world.changes.later', { field: f.label })"
            :title="t('world.changes.later', { field: f.label })"
            @click="
              showLater = showLater.includes(f.key)
                ? showLater.filter((k) => k !== f.key)
                : [...showLater, f.key]
            "
          />
          <DropdownMenuRoot v-if="!locked">
            <DropdownMenuTrigger
              class="field-menu"
              :aria-label="t('world.changes.menu', { field: f.label })"
            >
              <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                <DropdownMenuItem class="shiro-menu-item" @select="askChange(f.key, f.label)">{{
                  t('world.changes.fromScene')
                }}</DropdownMenuItem>
                <DropdownMenuItem
                  v-if="f.fromScene && f.at.since?.from"
                  class="shiro-menu-item"
                  @select="removeChange(f.key, f.at.since!.from!)"
                  >{{ t('world.changes.removeStep', { scene: f.fromScene }) }}</DropdownMenuItem
                >
                <DropdownMenuItem
                  v-if="f.key === 'secrets' && entry.kind === 'character' && f.text.trim()"
                  class="shiro-menu-item"
                  @select="makeSecrets(f.text)"
                  >{{ t('world.knowledge.makeSecrets') }}</DropdownMenuItem
                >
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </dd>
        <dd v-if="agentWas(f.key)" class="from was-line" data-testid="entry-agent-was">
          <template v-if="agentWas(f.key)!.text"
            >{{ t('agentNews.field.was') }} <s>{{ agentWas(f.key)!.text }}</s></template
          >
          <template v-else>{{ t('agentNews.field.wasEmpty') }}</template>
        </dd>
        <dd v-if="f.fromScene" class="from">
          {{ t('world.changes.from', { scene: f.fromScene }) }}
        </dd>
        <dd v-if="f.later && showLater.includes(f.key)" class="from later">
          {{
            t('world.changes.laterValue', {
              value: factValue(f.later.value),
              scene: sceneTitle(f.later.from),
            })
          }}
        </dd>
        <dd v-if="changing?.key === f.key" class="change">
          <form class="change-form" @submit.prevent="saveChange">
            <ShiroSelect v-model="changing.scene" :aria-label="t('world.changes.scene')">
              <option v-for="x in asScenes" :key="x.id" :value="x.id">{{ x.title }}</option>
            </ShiroSelect>
            <input
              v-model="changing.value"
              class="shiro-input"
              :aria-label="t('world.changes.value', { field: f.label })"
              :placeholder="t('world.changes.valueHint')"
            />
            <button type="button" class="shiro-button" @click="changing = null">
              {{ t('scene.cancel') }}
            </button>
            <button type="submit" class="shiro-button primary">
              {{ t('world.changes.save') }}
            </button>
          </form>
        </dd>
      </div>
      <div v-if="entry.relations.length" class="row">
        <dt>{{ t('world.relations') }}</dt>
        <dd class="tags">
          <button
            v-for="r in entry.relations"
            :key="r.to"
            type="button"
            class="chip"
            @click="w.world.value?.find(r.to) && w.openEntry(w.world.value.find(r.to)!.id)"
          >
            <span class="ini" aria-hidden="true">{{ initials(r.to) }}</span
            >{{ r.to }}<template v-if="r.kind"> · {{ r.kind }}</template>
          </button>
        </dd>
      </div>
      <div v-if="threads.length" class="row">
        <dt>{{ t('world.threads') }}</dt>
        <dd class="tags">
          <span v-for="th in threads" :key="th" class="chip">{{ th }}</span>
        </dd>
      </div>
      <div v-if="missing.length && !locked" class="row">
        <dt>
          <DropdownMenuRoot>
            <DropdownMenuTrigger class="add-field">
              <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('world.addField') }}
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
                <DropdownMenuItem
                  v-for="k in missing"
                  :key="k"
                  class="shiro-menu-item"
                  @select="showField(k)"
                  >{{
                    k === 'aliases' ? t('world.aliases') : t(`world.fields.${k}`)
                  }}</DropdownMenuItem
                >
                <DropdownMenuSeparator class="shiro-menu-sep" />
                <DropdownMenuItem class="shiro-menu-item" @select="addingField = true">{{
                  t('world.fieldName')
                }}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </dt>
      </div>
    </dl>

    <p v-if="notesTone && !page" class="notes-news" data-testid="entry-agent-notes">
      <AgentFieldMark :entry="entry.id" :field="ENTRY_NOTES" :seen-after="8000" />{{
        t('agentNews.entry.notes', { by: agentNews.entryFieldNews(entry.id, ENTRY_NOTES)!.by })
      }}
    </p>
    <AppDetails v-if="entry.kind === 'app'" :entry="entry" :editable="canEditCalendar && !locked" />
    <MindMapPage v-if="entry.kind === 'mindmap'" :entry="entry" />
    <WhiteboardCanvas
      v-else-if="whiteboard"
      :entry="entry"
      class="board-body"
      @open="links.open"
      @details="sceneDetails"
    />
    <LanguageDetails
      v-else-if="entry.kind === 'language'"
      :entry="entry"
      :editable="canEditCalendar && !locked"
    >
      <template #grammar>
        <NotesText
          :model-value="entry.body"
          :label="t('world.language.grammar')"
          :placeholder="t('world.language.grammarPlaceholder')"
          :readonly="locked"
          @commit="(v) => w.update(entry.id, {}, v)"
        />
      </template>
    </LanguageDetails>
    <!-- A Carnet's page is written in Write's editor (docs/specs/2026-12-06-carnet.md). -->
    <PageText
      v-else-if="w.carnet.value && entry.kind !== 'diagram'"
      :id="entry.id"
      :key="entry.path"
      :path="entry.path"
      :name="entry.name"
      :readonly="locked"
      @missing="makeMissing"
    />
    <NotesText
      v-else-if="!locked || entry.body.trim()"
      data-entry-notes
      :class="{ 'by-agent': notesTone }"
      :data-agent="notesTone"
      :open-first="entry.kind === 'diagram'"
      :readonly="locked"
      :model-value="entry.body"
      :label="entry.kind === 'source' ? t('research.myNotes') : t('world.notes')"
      :placeholder="prompts.notes || t('world.notesPlaceholder')"
      @commit="(v) => w.update(entry.id, {}, v)"
    />

    <section
      v-if="!plain && entry.kind === 'character'"
      class="story"
      :aria-label="t('world.knowledge.title')"
      data-testid="entry-knowledge"
    >
      <h2 class="story-title">{{ t('world.knowledge.title') }}</h2>
      <p v-if="!knowledge.length" class="story-empty">{{ t('world.knowledge.none') }}</p>
      <ol v-else class="story-list">
        <li
          v-for="k in knowledge"
          :key="k.key"
          class="story-item"
          :class="{ found: k.found }"
          data-testid="knows"
        >
          <span v-if="k.found" class="ai-dot" :title="t('world.changes.found')" />
          <span v-if="k.found" class="sr-only">{{ t('world.changes.found') }}: </span>
          <button type="button" class="story-open" @click="k.scene && links.open(k.scene)">
            <span class="story-value">{{ k.label }}</span>
            <span v-if="k.stance !== 'knows'" class="story-field">{{
              t(`here.stances.${k.stance}`)
            }}</span>
            <span v-if="k.how" class="story-field">{{ k.how }}</span>
            <span class="story-scene">{{ k.where }}</span>
          </button>
          <q v-if="k.quote" class="story-quote">{{ k.quote }}</q>
        </li>
      </ol>
    </section>

    <CalendarDetails
      v-if="entry.kind === 'calendar'"
      :entry="entry"
      :editable="canEditCalendar && !locked"
    />
    <OnMap v-if="!plain" :entry="entry" />
    <RuleCheck v-if="entry.kind === 'lore'" :entry="entry" />

    <section
      v-if="!plain && entry.kind === 'secret'"
      class="story"
      :aria-label="t('world.knowledge.whoKnows')"
      data-testid="who-knows"
    >
      <h2 class="story-title">{{ t('world.knowledge.whoKnows') }}</h2>
      <p v-if="!holders.length" class="story-empty">{{ t('world.knowledge.nobody') }}</p>
      <ol v-else class="story-list">
        <li v-for="h in holders" :key="h.key" class="story-item" :class="{ found: h.found }">
          <span v-if="h.found" class="ai-dot" :title="t('world.changes.found')" />
          <button type="button" class="story-open" @click="h.scene && links.open(h.scene)">
            <span class="story-value">{{ h.name }}</span>
            <span v-if="h.stance !== 'knows'" class="story-field">{{
              t(`here.stances.${h.stance}`)
            }}</span>
            <span class="story-scene">{{ h.where }}</span>
          </button>
        </li>
      </ol>
    </section>

    <section
      v-if="showTimeline"
      class="story timeline"
      :aria-label="t('world.changes.title')"
      data-testid="entry-timeline"
    >
      <div class="timeline-head">
        <h2 class="story-title">{{ t('world.changes.title') }}</h2>
        <span class="timeline-tools">
          <span
            class="shiro-segmented small"
            role="radiogroup"
            :aria-label="t('world.timeline.view')"
          >
            <button
              v-for="v in ['list', 'ruler'] as const"
              :key="v"
              type="button"
              role="radio"
              :aria-checked="timelineView === v"
              @click="setView(v)"
            >
              {{ t(`world.timeline.${v}`) }}
            </button>
          </span>
          <DropdownMenuRoot>
            <DropdownMenuTrigger
              class="order-btn"
              :class="{ narrowed: orderChoice !== 'own' }"
              :aria-label="
                orderChoice === 'own'
                  ? t('world.asOf.order')
                  : `${t('world.asOf.order')}: ${t(`world.asOf.orders.${orderChoice}`)}`
              "
              :title="t('world.asOf.order')"
            >
              <ListFilter :size="16" :stroke-width="1.8" aria-hidden="true" />
              <i v-if="orderChoice !== 'own'" class="order-dot" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="end" :side-offset="6">
                <DropdownMenuLabel class="shiro-menu-label">{{
                  t('world.asOf.order')
                }}</DropdownMenuLabel>
                <DropdownMenuRadioGroup v-model="orderChoice">
                  <DropdownMenuRadioItem value="own" class="shiro-menu-item">{{
                    t('world.asOf.own')
                  }}</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem
                    v-for="o in ORDERS"
                    :key="o"
                    :value="o"
                    class="shiro-menu-item"
                    >{{ t(`world.asOf.orders.${o}`) }}</DropdownMenuRadioItem
                  >
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </span>
      </div>

      <template v-if="timelineView === 'ruler'">
        <div class="ruler">
          <span class="ruler-base" aria-hidden="true" />
          <span
            v-for="i in rulerTicks"
            :key="`t${i}`"
            class="ruler-tick"
            :style="{ left: rulerAt(i - 1) }"
            aria-hidden="true"
          />
          <span
            v-for="m in rulerMarks"
            :key="`m${m}`"
            class="ruler-mark"
            :style="{ left: rulerAt(m) }"
            aria-hidden="true"
          />
          <input
            :id="`asof-${entry.id}`"
            v-model.number="asOf"
            class="ruler-input"
            type="range"
            min="0"
            :max="asScenes.length"
            step="1"
            :aria-label="t('world.asOf.label')"
            :aria-valuetext="asOfLabel"
          />
          <span class="ruler-knob" :style="{ left: rulerAt(asOf) }" aria-hidden="true" />
        </div>
        <p class="ruler-ends" aria-hidden="true">
          <span>{{ t('world.timeline.start') }}</span>
          <span>{{ t('world.asOf.end') }}</span>
        </p>
      </template>

      <ol class="moments" :class="{ only: timelineView === 'ruler' }">
        <template v-for="m in moments" :key="m.key">
          <li
            v-if="timelineView === 'list' || current?.key === m.key"
            class="moment"
            :class="{ on: current?.key === m.key }"
          >
            <button
              type="button"
              class="moment-pick"
              :disabled="m.at < 0"
              :aria-pressed="current?.key === m.key"
              @click="asOf = m.at"
            >
              <span class="moment-pt" aria-hidden="true" />
              <span class="moment-title">{{ m.title }}</span>
            </button>
            <button
              type="button"
              class="moment-open"
              :aria-label="t('world.timeline.open', { scene: m.title })"
              :title="t('world.timeline.open', { scene: m.title })"
              @click="openFact(m.facts[0]!)"
            >
              <ArrowUpRight :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
            <ul class="moment-facts">
              <li
                v-for="(c, i) in m.facts"
                :key="(c.reading ?? '') + c.type + i"
                class="story-item"
                :class="{ found: c.state === 'found' }"
                data-testid="in-the-story"
              >
                <span v-if="c.state === 'found'" class="ai-dot" :title="t('world.changes.found')" />
                <span v-if="c.state === 'found'" class="sr-only"
                  >{{ t('world.changes.found') }}:
                </span>
                <span class="story-field">{{ fieldLabel(c.type) }}</span>
                <span class="story-value">{{ factValue(c.value) }}</span>
                <q v-if="c.quote" class="story-quote">{{ c.quote }}</q>
                <span v-if="c.state === 'found' && c.reading" class="story-actions">
                  <button type="button" class="link" @click="keep(c)">
                    {{ t('world.changes.keep') }}
                  </button>
                  <button type="button" class="link" @click="reject(c)">
                    {{ t('world.changes.reject') }}
                  </button>
                </span>
              </li>
            </ul>
          </li>
        </template>
        <li v-if="timelineView === 'list'" class="moment end" :class="{ on: atEnd }">
          <button type="button" class="moment-pick" :aria-pressed="atEnd" @click="toEnd">
            <span class="moment-pt" aria-hidden="true" />
            <span class="moment-title">{{ t('world.asOf.end') }}</span>
          </button>
        </li>
      </ol>
      <p v-if="timelineView === 'ruler' && !current" class="story-empty">
        {{ t('world.timeline.hint') }}
      </p>
    </section>

    <!-- Nothing on an empty entry (1E): the line comes with the first mention or link. -->
    <p v-if="!whiteboard && (shownScenes || shownLinks)" class="foot" data-testid="entry-foot">
      <template v-if="shownScenes">
        <button
          v-if="!inPane"
          type="button"
          class="foot-link"
          data-testid="appears"
          @click="ui.openEntryTab('scenes')"
        >
          {{ appears }}
        </button>
        <span v-else data-testid="appears">{{ appears }}</span>
      </template>
      <template v-if="shownLinks">
        <span v-if="shownScenes" class="dot" aria-hidden="true">·</span>
        <button type="button" class="foot-link" @click="ui.openEntryTab('links')">
          {{ linkedLine }}
        </button>
      </template>
    </p>
    <p v-if="status" class="status" role="status">{{ status }}</p>

    <!-- Beside the text in Write there is no entry panel: what links here stays on the page. -->
    <LinkedFrom
      v-if="inPane"
      :id="entry.id"
      class="linked"
      level="h2"
      always
      @open="openLinked"
      @say="(text: string) => (status = text)"
    />

    <SaveTemplateDialog
      v-model:open="savingTemplate"
      kind="entry"
      :name="t(`world.kind.${entry.kind}`)"
      :source="entrySource"
      @saved="templateSaved"
    />
    <MoveToDialog v-model:open="moving" :name="entry.name" :from="entryDir" @pick="movePicked" />
    <ConfirmDialog
      v-model:open="kindAskOpen"
      :title="t('world.kindChange.title', { n: 1 }, 1)"
      :message="
        t(
          'world.kindChange.message',
          { n: 1, kind: kindAsk !== null ? t(`world.kinds.${w.kindAt(kindAsk)}`) : '' },
          1,
        )
      "
      :action="t('world.kindChange.move')"
      @confirm="kindAsk !== null && moveTo(kindAsk)"
    />
    <NameDialog
      v-model:open="addingField"
      :title="t('world.addField')"
      :label="t('world.fieldName')"
      @submit="addField"
    />
    <DialogRoot :open="!!renaming" @update:open="(o) => !o && (renaming = null)">
      <DialogPortal>
        <DialogOverlay class="shiro-overlay" />
        <DialogContent class="shiro-dialog">
          <DialogTitle class="shiro-dialog-title">{{ t('world.rename.title') }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            renaming
              ? t(
                  'world.rename.body',
                  { name: renaming.from, to: renaming.to, n: renaming.count },
                  renaming.count,
                )
              : ''
          }}</DialogDescription>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="renaming = null">
              {{ t('world.rename.keep') }}
            </button>
            <button type="button" class="shiro-button primary" @click="updateMentions">
              {{ t('world.rename.update') }}
            </button>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </article>
</template>

<style scoped>
/* What to try in an empty field: chips under it, one click to take. */
.tries {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  flex-basis: 100%;
  margin-top: var(--space-1);
}
.try {
  min-height: 26px;
  padding: 2px var(--space-3);
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-small);
  text-align: left;
  cursor: pointer;
}
.try:hover {
  background: var(--hover);
}
.try:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.try-word {
  color: var(--ink-faint);
}
dd:has(> .tries) {
  flex-wrap: wrap;
}
.proposals {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}
.entry {
  position: relative;
  /* Its width, not the window's, sets the phone layout below: the page is narrow on a phone and in
     a narrow pane alike. */
  container: entry / inline-size;
  width: 100%;
  /* The notes are set like the manuscript (Aa: Write and World), the page as wide as its line. */
  max-width: calc(var(--manuscript-measure, 640px) + 20px);
  display: flex;
  flex-direction: column;
  gap: 28px;
}
/* A whiteboard takes the whole page under its name: the board needs the room. */
.entry.whiteboard {
  max-width: none;
  flex: 1 0 auto;
  gap: 12px;
}
.board-body {
  flex: 1;
  min-height: 520px;
  margin: 0 -8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  overflow: hidden;
}
.title {
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* Room for the first row (who is here, the counts, the star and ⋯), as wide as it is. */
  padding-right: calc(var(--topline, 64px) + 32px);
}
.kind-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 12px;
  margin: 8px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.owner,
.locked-mark {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  /* "Copied from the book" goes under the kind as a whole, never a word a line. */
  white-space: nowrap;
}
/* The note under the name: what the lock means, and the one way out of it. */
.lock-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  /* Close under the name, as the as-of line sits over the fields: the page's gap is too wide. */
  margin: -12px 0 -8px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.locked-mark {
  margin-left: -6px;
}
.lock-note svg {
  flex: none;
}
.lock-note .link {
  margin-left: auto;
}
.title .name {
  /* Tight under its kind line: the serif's own leading and the field's padding already part them. */
  /* The padding gives the serif's descenders room, which the field would crop; the margins keep
     the layout it had with the field's own 2px. */
  margin-top: calc(-4px - 0.2em);
  margin-bottom: calc(2px - 0.2em);
  padding-block: 0.2em;
  font: var(--type-display);
  color: var(--ink);
}
/* The name opens with the caret in it on a new entry: the caret is enough, and a grey block would
   reach up over the kind line. */
.title .name:focus {
  background: transparent;
}
.topline {
  position: absolute;
  top: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: 2px;
}
/* Over a cover (MediaStrip): on a pill of the page's colour, inside the cover's corner, and the name
   under the cover has the whole width. */
.entry:has([data-cover]) .topline {
  top: 10px;
  right: 10px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 88%, transparent);
  backdrop-filter: blur(8px);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
}
.entry:has([data-cover]) .title {
  padding-right: 0;
}
/* A count shows once there is something to count, quiet beside the star. */
.count {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  margin-right: 4px;
  border: 0;
  border-radius: 999px;
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
}
.count:hover {
  background: var(--hover);
  color: var(--ink);
}
.more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.more:hover {
  background: var(--hover);
  color: var(--ink);
}
.star.on {
  color: var(--vermilion);
}
.lock.on {
  color: var(--ink);
}
.fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
}
.row {
  display: grid;
  grid-template-columns: 132px 1fr;
  align-items: baseline;
  gap: 16px;
}
dt {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
dd {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.value {
  flex: 1;
  min-width: 0;
}
.asof {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  margin: 0 0 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.asof-at {
  min-width: 0;
  color: var(--ink);
}
.timeline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0 0 8px;
}
.timeline-head .story-title {
  margin: 0;
}
.timeline-tools {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.order-btn {
  position: relative;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.order-btn:hover,
.order-btn[data-state='open'],
.order-btn.narrowed {
  background: var(--hover);
  color: var(--ink);
}
.order-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink);
}
/* The ruler: a hairline with a tick per scene, a taller mark where the entry changes. */
.ruler {
  position: relative;
  height: 28px;
  margin: 4px 6px 0;
}
.ruler-base {
  position: absolute;
  left: 0;
  right: 0;
  top: 14px;
  height: 1px;
  background: var(--line-strong);
}
.ruler-tick {
  position: absolute;
  top: 11px;
  width: 1px;
  height: 7px;
  background: var(--line-strong);
}
.ruler-mark {
  position: absolute;
  top: 7px;
  width: 2px;
  height: 15px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--ink-muted);
}
.ruler-knob {
  position: absolute;
  top: 9px;
  width: 12px;
  height: 12px;
  margin-left: -6px;
  border-radius: 50%;
  background: var(--ink);
  box-shadow: 0 0 0 3px var(--sheet, var(--paper));
  pointer-events: none;
}
.ruler-input {
  position: absolute;
  inset: 0 -6px;
  width: calc(100% + 12px);
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.ruler:has(.ruler-input:focus-visible) .ruler-knob {
  box-shadow:
    0 0 0 3px var(--sheet, var(--paper)),
    0 0 0 5px var(--focus);
}
.ruler-ends {
  display: flex;
  justify-content: space-between;
  margin: 0 0 8px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
/* The list: a thread of points, one per scene the entry changes in, then the end of the book. */
.moments {
  position: relative;
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.moments:not(.only)::before {
  content: '';
  position: absolute;
  left: 6px;
  top: 14px;
  bottom: 14px;
  width: 1px;
  background: var(--line-strong);
}
.moment {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
}
.moment-pick {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 4px 8px 4px 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: var(--type-ui-body-strong);
  color: var(--ink);
  text-align: left;
}
.moment-pick:disabled {
  cursor: default;
}
.moment-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.moment-pick:not(:disabled):hover .moment-title {
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}
.moment-pt {
  position: relative;
  z-index: 1;
  flex: none;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--sheet, var(--paper));
  box-shadow: inset 0 0 0 1.5px var(--ink-faint);
}
.moment.on .moment-pt {
  background: var(--ink);
  box-shadow:
    inset 0 0 0 1.5px var(--ink),
    0 0 0 3px var(--sheet, var(--paper));
}
.moment-open {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  opacity: 0;
}
.moment:hover .moment-open,
.moment-open:focus-visible {
  opacity: 1;
}
.moment-open:hover {
  background: var(--hover);
  color: var(--ink);
}
.moment-facts {
  grid-column: 1 / -1;
  margin: 0 0 6px 25px;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.moments.only .moment-facts {
  margin-left: 25px;
}
.moment.end .moment-title {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.later-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin: 0 4px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--ink-faint);
  align-self: center;
}
.later-dot[aria-expanded='true'] {
  background: var(--ink);
}
.field-menu {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
  opacity: 0;
}
.row:hover .field-menu,
.row:focus-within .field-menu,
.field-menu[data-state='open'] {
  opacity: 1;
}
/* A field an outside agent changed, not looked at yet: a quiet wash in the agent's colour, gone
   once it has been seen (AgentFieldMark). What it held, struck, under its value. */
.row,
.notes-text {
  border-radius: var(--radius-sm);
  transition:
    background-color 600ms var(--ease),
    box-shadow 600ms var(--ease);
}
.row.by-agent,
.notes-text.by-agent,
.notes-parts.by-agent {
  background: color-mix(in srgb, var(--agent) 9%, transparent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--agent) 9%, transparent);
}
.was-line {
  display: block;
  font: var(--type-ui-caption);
  overflow-wrap: anywhere;
}
.was-line s {
  color: var(--ink-muted);
}
.notes-news {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 8px 0 4px;
  color: var(--ink-muted);
  font: var(--type-ui-label);
}
@media (prefers-reduced-motion: reduce) {
  .row,
  .notes-text {
    transition: none;
  }
}
.from {
  grid-column: 2;
  margin: -2px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.change {
  grid-column: 2;
}
.change-form {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.story {
  margin: 20px 0 0;
}
.story-empty {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.story-title {
  margin: 0 0 6px;
  font: var(--type-overline);
  color: var(--ink-muted);
}
.story-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.story-item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.story-open {
  display: inline-flex;
  gap: 6px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
}
.story-open:hover .story-scene {
  text-decoration: underline;
}
.story-field {
  color: var(--ink-faint);
}
.story-value {
  color: var(--ink);
}
.story-quote {
  font-style: italic;
}
.story-actions {
  display: inline-flex;
  gap: 8px;
}
.ai-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ai);
  align-self: center;
}
.tag {
  flex: none;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  white-space: nowrap;
}
.tags {
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px 3px 4px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
span.chip {
  padding-left: 10px;
}
.chip-meta {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
button.chip:hover {
  background: var(--hover);
}
.ini {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--paper-sunken);
  font: 500 9px/1 var(--font-sans);
  color: var(--ink-muted);
}
.add-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: -8px;
  padding: 2px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.add-field:hover,
.add-field[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.status {
  margin: -16px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.notes-text {
  font: 400 var(--manuscript-size, 18px) / var(--manuscript-leading, 1.65)
    var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  letter-spacing: var(--manuscript-tracking, normal);
  word-spacing: var(--manuscript-word-spacing, normal);
  color: var(--ink);
  min-height: 60px;
}
/* Empty, the text area reads like the rest of the page (the fields, Add a field), not like
   prose: only what the writer writes takes Write's font. */
.notes-text::placeholder {
  font: var(--type-ui-body);
  letter-spacing: normal;
  word-spacing: normal;
  color: var(--ink-faint);
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  margin: 8px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.foot-link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}
.foot-link:hover {
  color: var(--ink);
  text-decoration-color: currentColor;
}
.dot {
  color: var(--ink-faint);
}
.linked {
  margin-top: 8px;
}
/* The spot reaches a little past the text, like a page around it. */
.entry-drop {
  inset: -12px;
  border-radius: var(--radius-lg);
}
.templates dd {
  font: var(--type-ui-body);
}
.chip.template {
  padding: 2px 10px;
  border: 1px solid transparent;
  background: var(--sheet-sunken);
}
.chip.template:hover {
  background: var(--hover);
}
.chip.quiet {
  background: transparent;
  color: var(--ink-muted);
}
.ai-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin: 0 5px 0 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--ai);
  vertical-align: middle;
  cursor: pointer;
}
/* Phone width (and any page as narrow): one column. The portrait comes first, the star and ⋯
   beside it, then the kind line and the name across the whole width, then the fields with a
   narrower label column; a long field's label sits over its text. */
@container entry (max-width: 520px) {
  /* The drop veil stays inside the page's width: reaching past it, it made the page pan sideways. */
  .entry-drop {
    inset: -12px 0;
  }
  /* The star, ⋯ and counts sit beside the picture or its slot, the name under them across the
     whole width. With nothing above the name (locked and bare, or a text kind), they take a line of
     their own above it. */
  .title {
    padding-right: 0;
    margin-top: 44px;
  }
  .strip:not(.bare) > .title {
    margin-top: 16px;
  }
  .row {
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 12px;
  }
  .row.long {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
  /* The value takes its line; what goes with it (its value in another book, a step from a scene)
     wraps under it instead of squeezing it to a word a line. */
  dd {
    flex-wrap: wrap;
    row-gap: 4px;
  }
  dd > .value {
    flex: 1 0 100%;
  }
}
</style>
