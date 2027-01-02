<script setup lang="ts">
import MarkdownText from '../base/MarkdownText.vue'
import MentionMenu from '../base/MentionMenu.vue'
import OdometerText from '../base/OdometerText.vue'
import RichField from '../base/RichField.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  addKeywords,
  asLink,
  fieldMeta,
  parseShift,
  shiftText,
  fieldsOf,
  fieldValue,
  FRAMES,
  frameOf,
  keywordColor,
  keywordsFor,
  RATING_MAX,
  sceneInfo,
  sceneKeywords,
  SHIRO_SEES,
  shiroSees,
  shiroSeesMeta,
  statusesFor,
  isRun,
  displayValue,
  earlierOf,
  linkTarget,
  type EntryKind,
  type LedgerFile,
  type Reading,
  type SceneFieldDef,
  type ShiroSees,
  BOOK_FORMATS,
  bookOf,
  ownFormat,
  type BookFormat,
  beatTextOf,
} from '@shiro/core'
import {
  AlignLeft,
  ArrowUpDown,
  AtSign,
  Calendar,
  ChevronRight,
  CircleChevronDown,
  CircleDashed,
  Clock,
  MoveRight,
  Eye,
  Hash,
  History,
  MapPin,
  Clapperboard,
  Plus,
  ScanEye,
  SquareCheck,
  Star,
  BookCheck,
  Tag,
  Tags,
  Target,
  User,
  WholeWord,
  Users,
  type LucideIcon,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, toRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoardRights } from '../../composables/useBoardRights'
import { useReferences } from '../../composables/useReferences'
import { useSceneDetails } from '../../composables/useSceneDetails'
import { useTooltip } from '../../composables/useTooltip'
import PropertyHelp from '../base/PropertyHelp.vue'
import Tooltip from '../base/Tooltip.vue'
import { useScenePatch } from '../../composables/useScenePatch'
import { useAiStore } from '../../stores/ai'
import { useAnalysisStore } from '../../stores/analysis'
import { useStoryStore } from '../../stores/story'
import { useBoardStore } from '../../stores/board'
import { useStructuresStore } from '../../stores/structures'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { formatKeys, usePlatform } from '../../platform'
import { useTyped } from '../../composables/useTyped'
import { digitsOf, regroup, skipSeparator } from '../../composables/groupedDigits'
import { stillMotion } from '../../motion'
import EntryPicker from './EntryPicker.vue'
import { useSceneKnowledge } from '../../composables/useSceneKnowledge'
import FieldTags from './FieldTags.vue'
import KeywordChip from './KeywordChip.vue'
import LabelSelect from './LabelSelect.vue'
import SyncDot from './SyncDot.vue'
import AgentFieldMark from '../write/AgentFieldMark.vue'
import { agentBrand } from '../write/agentBrand'
import { useAgentNewsStore } from '../../stores/agentNews'
import { oldValueLine } from '../../composables/agentNews'
import StopSyncDialog from './StopSyncDialog.vue'
import { analyzerFor, SHIRO_FILLS } from '@shiro/ai'

// A scene's details in the side panel, edited in place: one row per property, each saved to front
// matter as soon as it changes, with no Save button. The properties sit in three groups that fold
// (Organise, Story, Writing, the last with the project's own fields, docs/fields); in each, what the
// scene holds is a row and what it does not is a chip under them, which turns into its row when
// chosen. Under them the synopsis, in a section of its own: the groups keep their place whatever
// its length, and a long one fades out after five lines until it is chosen or opened with Show
// all. Shiro's reading of the scene is a small line above it all; the scene's words are a row of Writing, by its target; the scene's beats are a card in
// the drawer's Notes panel (BeatsCard). A writer whose role does not let them change the scene
// reads it all.
const props = defineProps<{ sceneId: string }>()
/** `passage`: show these words in the scene's text (where Shiro read a value). */
const emit = defineEmits<{ passage: [quote: string] }>()
const { t, n, locale } = useI18n()
const workspace = useWorkspaceStore()
const structures = useStructuresStore()
const ai = useAiStore()
const rights = useBoardRights()
/** Ids for the labels, unique to this panel. */
const uid = useId()
const platform = usePlatform()

const node = computed(() => {
  void workspace.version
  const x = workspace.vault?.node(props.sceneId)
  return x?.kind === 'scene' ? x : null
})
const readOnly = computed(() => !node.value || !rights.value.scene(node.value.path))
/** What an empty description shows: what the scene's book beat asks for, else the plain prompt. */
const synopsisPrompt = computed(
  () => (node.value && beatTextOf(node.value, structures.book)) || t('scene.synopsisPlaceholder'),
)
// The node keeps its identity when its front matter changes: what is read from it follows the
// workspace's version.
const info = computed(() => {
  void workspace.version
  return node.value ? sceneInfo(node.value) : null
})

const statuses = computed(() => {
  void workspace.version
  return workspace.vault ? statusesFor(workspace.vault.project) : []
})
/** A status reads as a step on the way: the first one not begun, the last one done. */
const statusTone = computed(() => {
  const s = info.value?.status
  if (!s) return null
  const i = statuses.value.indexOf(s)
  if (i > 0 && i === statuses.value.length - 1) return 'var(--label-moss)'
  return i > 0 ? 'var(--label-ochre)' : 'var(--ink-faint)'
})
const fieldDefs = computed(() => {
  void workspace.version
  return workspace.vault ? fieldsOf(workspace.vault) : []
})

const keywordDefs = computed(() => {
  void workspace.version
  return workspace.vault ? keywordsFor(workspace.vault.project) : []
})
const ratings = Array.from({ length: RATING_MAX }, (_, i) => i + 1)

/** Writes a change to the scene's front matter (useScenePatch: List mode's cells write the same way). */
const { patchScene } = useScenePatch()
async function patch(p: Record<string, unknown>) {
  if (readOnly.value) return
  await patchScene(props.sceneId, p)
}
/** Enter in a one-line value keeps it and leaves the field, as a click elsewhere would. */
function doneOnEnter(e: KeyboardEvent) {
  if (e.isComposing) return
  e.preventDefault()
  ;(e.target as HTMLInputElement).blur()
}
/** Escape leaves a one-line value too, keeping what was typed, before it reaches the panel. */
function doneOnEscape(e: KeyboardEvent) {
  e.stopPropagation()
  ;(e.target as HTMLInputElement).blur()
}
const valueOf = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value
const linkOrNothing = (s: string) => (s.trim() ? asLink(s.trim()) : undefined)

// ---------------------------------------------------------------- the rows

/** The cast without the point of view, which the scene counts in its cast anyway. */
const castNames = computed(() =>
  info.value ? info.value.cast.filter((c) => c !== info.value!.pov) : [],
)
const cast = computed(() => castNames.value.join(', '))
/** The World entries each name row offers (docs/world): people for who, places for where. */
const PEOPLE: EntryKind[] = ['character']
const PLACES: EntryKind[] = ['place']
const setStatus = (v: string) => patch({ status: v || undefined })
const setLabel = (v: string | null) => patch({ label: v || undefined })
/** Whether the scene goes in the book when it is published: `compile: false` leaves it out. */
const inBook = computed(() => {
  void workspace.version
  return node.value?.meta.compile !== false
})
const setInBook = (on: boolean) => patch({ compile: on ? undefined : false })
const setPov = (list: string[]) => patch({ pov: linkOrNothing(list[0] ?? '') })
function setNames(key: 'cast' | 'mentioned', list: string[]) {
  const links = list.map(asLink)
  return patch({ [key]: links.length ? links : undefined })
}
const setPlace = (list: string[]) => patch({ location: linkOrNothing(list[0] ?? '') })
const setStoryTime = (e: Event) => patch({ story_time: valueOf(e).trim() || undefined })
/** The scene's frame (docs/analysis 14.2): it works as a mark over the whole scene. */
const frame = computed(() => {
  void workspace.version
  return node.value ? frameOf(node.value.meta) : null
})
const setFrame = (v: string) => patch({ frame: v || undefined })
/** The synopsis reads as text, formatted, like the rows, and becomes a rich text field when
 * chosen (bold, italics, lists, kept as Markdown). What is typed is a draft of its own: bound to
 * the stored value, any re-render while typing (Shiro reading the scene, a save elsewhere) put the
 * stored value back over it. Save (or Ctrl/⌘+Enter) keeps it; Cancel (or Escape) drops it. */
const editingSynopsis = ref(false)
/** The one-line values, held as typed (useTyped) so a re-render does not put the stored one back. */
const typed = useTyped()
const synopsisDraft = ref('')
const synopsisField = ref<InstanceType<typeof RichField>>()
/** [[Links]] and mentions drawn as they are in the scene's text, and opened with Cmd-click. */
const references = useReferences(() => props.sceneId)
/** The box round the field, which the mention menu reads the caret in. */
const synopsisMention = ref<InstanceType<typeof MentionMenu>>()
const synopsisEdit = ref<HTMLElement>()
const synopsisChanged = computed(
  () => synopsisDraft.value.trim() !== (info.value?.synopsis ?? '').trim(),
)
const saveKeys = computed(() => formatKeys('mod+Enter', platform.mac))
async function editSynopsis() {
  if (readOnly.value) return
  synopsisDraft.value = info.value?.synopsis ?? ''
  editingSynopsis.value = true
  await nextTick()
  synopsisField.value?.focus()
}
async function saveSynopsis() {
  const text = synopsisDraft.value.trim()
  editingSynopsis.value = false
  if (text !== (info.value?.synopsis ?? '').trim()) await patch({ synopsis: text })
}
function cancelSynopsis() {
  editingSynopsis.value = false
}
/** Before the field hears them (Ctrl/⌘+Enter would be a line break there), unless a name is
 * being picked from the mention menu. */
function synopsisKeys(e: KeyboardEvent) {
  if (e.isComposing || synopsisMention.value?.open) return
  if (e.key === 'Escape') {
    e.stopPropagation()
    cancelSynopsis()
  } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    void saveSynopsis()
  }
}
/** Leaving the box with nothing changed closes it; with a change, it stays open for Save or Cancel. */
function synopsisLeft(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  if (to && synopsisEdit.value?.contains(to)) return
  if (!synopsisChanged.value) editingSynopsis.value = false
}
/** A long synopsis fades out after five lines until it is chosen; Show all opens it to read
 * without editing. Long: its text runs past those five lines, at the panel's width. */
const synopsisView = ref<HTMLElement>()
const synopsisOpen = ref(false)
const synopsisLong = ref(false)
function measureSynopsis() {
  const el = synopsisView.value
  if (!el) return
  const line = parseFloat(getComputedStyle(el).lineHeight) || 20
  // The whole text's height, clamped or not, against five lines and the view's 6px padding.
  synopsisLong.value = el.scrollHeight > line * 5 + 12 + 1
}
let synopsisObserver: ResizeObserver | undefined
watch(synopsisView, (el) => {
  synopsisObserver?.disconnect()
  if (!el) return
  if (typeof ResizeObserver !== 'undefined') {
    synopsisObserver ??= new ResizeObserver(measureSynopsis)
    synopsisObserver.observe(el)
  }
  measureSynopsis()
})
watch(
  () => info.value?.synopsis,
  () => void nextTick(measureSynopsis),
)
onBeforeUnmount(() => synopsisObserver?.disconnect())

// ---------------------------------------------------------------- fields Shiro keeps in sync

// A field Shiro fills from the text carries a dot (SyncDot): it breathes while Shiro reads the
// scene, and opens a card with where the value was read, Undo, Stop syncing and the values the field
// held before. What Shiro writes stays; nothing waits for Keep or Reject.
const analysis = useAnalysisStore()
const story = useStoryStore()

/** The scene's ledger (docs/analysis section 5): where each value came from, and earlier values. */
const ledgerFile = shallowRef<LedgerFile | null>(null)
const readings = computed(() =>
  (ledgerFile.value?.readings ?? []).filter((r): r is Reading => !isRun(r)),
)
watch(
  () => [props.sceneId, workspace.version, workspace.vault] as const,
  async ([id, , v]) => {
    if (!v) return void (ledgerFile.value = null)
    const f = await v.ledger.read(id)
    if (id === props.sceneId) ledgerFile.value = f
  },
  { immediate: true },
)
const aiFilled = computed(() => {
  void workspace.version
  const f = node.value?.meta.ai_filled
  return Array.isArray(f) ? (f as string[]) : []
})
/** The front matter key of a row. */
const META_KEYS: Record<string, string> = { storyTime: 'story_time' }
const metaKey = (slot: string) =>
  slot.startsWith('field:') ? slot.slice(6) : (META_KEYS[slot] ?? slot)
/** The analyzer that fills a field, if one does (docs/analysis 11.10). */
const analyzerOf = (key: string) => analyzerFor({ fields: fieldDefs.value }, key)
/** Background reading can run here now. */
const canRead = computed(() => !ai.toolsOff && !readOnly.value && analysis.policyOk())
/** The field is filled by an analyzer that runs in this project. */
const fillable = (key: string) => {
  const id = analyzerOf(key)
  return !!id && analysis.running.some((a) => a.id === id)
}
const emptyMeta = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
/** `synced`, `own` (the writer's, and Shiro could fill it), or null: no dot. */
function syncState(slot: string): 'synced' | 'own' | null {
  // With AI off nothing is kept in sync and no reading is offered: no dot at all.
  if (ai.toolsOff) return null
  const key = metaKey(slot)
  if (aiFilled.value.includes(key)) return 'synced'
  // Shiro reads the writer's value differently: the dot offers its reading, reading on or not.
  if (proposalOf(key)) return 'own'
  if (!canRead.value || !fillable(key)) return null
  return 'own'
}
/** Shiro is reading the scene for this field now. */
function busy(slot: string) {
  const r = analysis.readingNow
  const id = analyzerOf(metaKey(slot))
  return !!r && !!id && r.scene === props.sceneId && r.analyzers.includes(id)
}
/** What Shiro read for a field, rejected readings and new names aside. */
const readingsOf = (key: string) =>
  readings.value.filter((r) => r.key === key && r.state !== 'rejected' && !r.raw)
/** A value as the field shows it: names without their brackets. */
function display(v: unknown): string {
  if (emptyMeta(v)) return ''
  const one = (x: unknown) =>
    typeof x === 'string' && x.startsWith('entry:')
      ? story.data
        ? displayValue(story.data, x)
        : x.slice(6)
      : typeof x === 'string'
        ? (linkTarget(x) ?? x)
        : String(x)
  return Array.isArray(v) ? v.map(one).join(', ') : one(v)
}
/** What Shiro reads in a field the writer set, when it differs from theirs. */
function proposalOf(key: string): { text: string; meta: unknown } | null {
  if (aiFilled.value.includes(key)) return null
  const list = readingsOf(key).filter((r) => r.state === 'found')
  if (!list.length) return null
  const def = fieldDefs.value.find((d) => d.key === key)
  const many = key === 'cast' || key === 'mentioned' || def?.type === 'entries'
  const names = [...new Set(list.map((r) => display(r.value)).filter(Boolean))]
  if (!names.length) return null
  const isEntry = list.some((r) => typeof r.value === 'string' && r.value.startsWith('entry:'))
  const text = many ? names.join(', ') : names[0]!
  const norm = (s: string) =>
    s
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .sort()
      .join(',')
  if (norm(text) === norm(display(node.value?.meta[key]))) return null
  const meta = many ? names.map(asLink) : isEntry ? asLink(names[0]!) : (list[0]!.value as unknown)
  return { text, meta }
}
/** A field's earlier values, the one it holds now left out. */
const earlierShown = (key: string) => {
  const now = JSON.stringify(node.value?.meta[key] ?? null)
  return earlierOf(ledgerFile.value ?? { earlier: undefined }, key).filter(
    (e) => JSON.stringify(e.value) !== now,
  )
}
/** What the dot's card shows for a row. */
function syncProps(slot: string) {
  const key = metaKey(slot)
  const r = readingsOf(key)
  const quoted = r.find((x) => x.quote) ?? r[0]
  const state = syncState(slot)!
  return {
    state,
    name: key === 'synopsis' ? t('scene.synopsis') : nameOf(slot),
    busy: busy(slot),
    readOnly: readOnly.value,
    canRead: canRead.value && fillable(key),
    quote: quoted?.source === 'none' ? null : (quoted?.quote ?? null),
    noSource: quoted?.source === 'none',
    when:
      r
        .map((x) => x.when ?? '')
        .sort()
        .pop() || null,
    proposal: state === 'own' ? (proposalOf(key)?.text ?? null) : null,
  }
}
/** The ai_filled list, as it is to be. */
async function setDots(list: string[]) {
  const v = workspace.vault
  if (!v || readOnly.value) return
  await v.updateMeta(props.sceneId, { ai_filled: list.length ? list : undefined })
  workspace.touch()
}
/** Ask Shiro to read the scene again now for this field. */
function refresh(key: string) {
  const id = analyzerOf(key)
  if (id) analysis.readNow(props.sceneId, [id])
}
/**
 * A field's name says itself in a tooltip only when it is cut short: a title on every name drew
 * the system's tooltip away from the row in the desktop app.
 */
/** The field whose syncing the writer is stopping, while the dialog asks where. */
const stopping = ref<{ key: string; name: string } | null>(null)
const stopOpen = computed({
  get: () => !!stopping.value,
  set: (v: boolean) => {
    if (!v) stopping.value = null
  },
})
/** Stops syncing the field in this scene: the value stays, as the writer's. */
async function stopHere(key: string) {
  const vault = workspace.vault
  if (!vault || readOnly.value) return
  const ids = readingsOf(key).map((r) => r.id)
  if (ids.length) await vault.readings.keep(props.sceneId, ids)
  await setDots(aiFilled.value.filter((k) => k !== key))
}
async function stopIn(where: 'here' | 'everywhere', key: string) {
  await stopHere(key)
  if (where === 'everywhere') await analysis.syncInBook(key, false)
}
/** What the dot's card does for a row. */
function syncOn(slot: string) {
  const key = metaKey(slot)
  const v = () => workspace.vault
  const ids = () => readingsOf(key).map((r) => r.id)
  return {
    // Back to the value before, which is then the writer's; Shiro's reading is not offered again.
    async undo() {
      const vault = v()
      if (!vault || readOnly.value) return
      const before = earlierShown(key)[0]
      if (ids().length) await vault.readings.reject(props.sceneId, ids())
      await patch({ [key]: before ? before.value : undefined })
    },
    // Asks first: in this scene only, or in every scene. The values stay, as the writer's.
    stop() {
      if (readOnly.value) return
      stopping.value = { key, name: syncProps(slot).name }
    },
    // Shiro takes the field back: the writer's value goes to the earlier ones.
    async resync() {
      const vault = v()
      if (!vault || readOnly.value || aiFilled.value.includes(key)) return
      const was = node.value?.meta[key]
      if (!emptyMeta(was))
        await vault.readings.remember(props.sceneId, [
          { key, value: was, by: 'writer', when: new Date().toISOString() },
        ])
      await setDots([...aiFilled.value, key])
      refresh(key)
    },
    refresh: () => refresh(key),
    async useProposal() {
      const vault = v()
      const p = proposalOf(key)
      if (!vault || !p || readOnly.value) return
      if (ids().length) await vault.readings.keep(props.sceneId, ids())
      await patch({ [key]: p.meta })
    },
    passage: (q: string) => emit('passage', q),
  }
}

// While Shiro reads the scene, one line under the title says so; when it is done, the line names
// the fields it changed, and their rows wash in Shiro's colour for a moment.
const fieldAnalyzers = computed(() => {
  const ids = new Set(Object.keys(SHIRO_FILLS))
  for (const d of fieldDefs.value) if (d.filledBy) ids.add(d.filledBy)
  return ids
})
const readingHere = computed(() => {
  const r = analysis.readingNow
  return !!r && r.scene === props.sceneId && r.analyzers.some((a) => fieldAnalyzers.value.has(a))
})
const washed = ref(new Set<string>())
const updatedNote = ref<string | null>(null)
let washTimer: ReturnType<typeof setTimeout> | undefined
let noteTimer: ReturnType<typeof setTimeout> | undefined
const keyName = (key: string) => {
  if (key === 'synopsis') return t('scene.synopsis')
  const slot = Object.entries(META_KEYS).find(([, k]) => k === key)?.[0] ?? key
  return fieldDefs.value.some((d) => d.key === key) ? nameOf(`field:${key}`) : nameOf(slot)
}
watch(
  () => analysis.lastWritten,
  (w) => {
    if (!w || w.scene !== props.sceneId || !w.keys.length) return
    washed.value = new Set(w.keys)
    clearTimeout(washTimer)
    washTimer = setTimeout(() => (washed.value = new Set()), 2400)
    const list = new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
      w.keys.map(keyName),
    )
    updatedNote.value = t('scene.sync.updatedFields', { fields: list })
    clearTimeout(noteTimer)
    noteTimer = setTimeout(() => (updatedNote.value = null), 4000)
  },
)
onBeforeUnmount(() => {
  clearTimeout(washTimer)
  clearTimeout(noteTimer)
})
// A detail an outside agent changed that the writer has not looked at yet washes in the agent's
// colour, with its face by the name (AgentFieldMark), until it has been on screen a few seconds
// (the mark says so: agentNews.markFieldsSeen).
const agentNews = useAgentNewsStore()
const agentTone = (slot: string) => {
  const it = agentNews.fieldNews(props.sceneId, metaKey(slot))
  return it ? agentBrand(it.by).tone : undefined
}
/**
 * What a short detail held before the agent changed it (a status, a POV, a label), struck under
 * its row until the writer has looked: `text` empty when it held nothing. Long values stay on the
 * mark's card.
 */
const agentWas = (slot: string) => {
  const it = agentNews.fieldNews(props.sceneId, metaKey(slot))
  if (!it) return null
  const text = oldValueLine(it.from)
  // A detail that is never empty (in the book or not, what Shiro sees) has no "was empty".
  return text === null || (!text && NEVER_EMPTY.has(slot)) ? null : { text }
}
const NEVER_EMPTY = new Set(['inBook', 'sees', 'frame', 'format', 'words', 'target'])
const rowSync = (slot: string) => ({
  'sync-host': !!syncState(slot),
  washed: washed.value.has(metaKey(slot)),
})

// Keywords: typed in the row, ended by Enter or a comma; a new one joins the project's list.
const keywords = computed(() => {
  void workspace.version
  return node.value ? sceneKeywords(node.value) : []
})
const keywordDraft = ref('')
async function saveKeywords(list: string[]) {
  const v = workspace.vault
  if (!v || readOnly.value) return
  if (list.length) await addKeywords(v, list)
  await patch({ keywords: list.length ? list : undefined })
}
function addKeyword(raw = keywordDraft.value) {
  keywordDraft.value = ''
  const list = [...keywords.value]
  for (const part of raw.split(',')) {
    const x = part.trim()
    if (!x) continue
    const known = keywordDefs.value.find((k) => k.name.toLowerCase() === x.toLowerCase())
    const name = known?.name ?? x
    if (!list.some((k) => k.toLowerCase() === name.toLowerCase())) list.push(name)
  }
  if (list.length !== keywords.value.length) void saveKeywords(list)
}
const removeKeyword = (name: string) => saveKeywords(keywords.value.filter((k) => k !== name))
watch(keywordDraft, (v) => {
  if (!v.includes(',')) return
  const parts = v.split(',')
  const rest = parts.pop() ?? ''
  addKeyword(parts.join(','))
  keywordDraft.value = rest.trimStart()
})
function onKeywordKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    if (e.isComposing) return
    e.preventDefault()
    // A keyword typed is added; Enter on an empty field leaves it, like the name pickers.
    if (keywordDraft.value.trim()) addKeyword()
    else (e.target as HTMLInputElement).blur()
  } else if (e.key === 'Escape') doneOnEscape(e)
  else if (e.key === 'Backspace' && !keywordDraft.value && keywords.value.length) {
    void removeKeyword(keywords.value[keywords.value.length - 1]!)
  }
}

// ---------------------------------------------------------------- writing fields

const sees = computed<ShiroSees>(() => {
  void workspace.version
  return node.value ? shiroSees(node.value) : 'request'
})
/** The icon beside a project field's name, after its type. */
const FIELD_ICONS: Record<SceneFieldDef['type'], LucideIcon> = {
  text: AlignLeft,
  number: Hash,
  checkbox: SquareCheck,
  list: CircleChevronDown,
  tags: Tags,
  date: Calendar,
  rating: Star,
  entry: User,
  entries: Users,
  'story-time': Clock,
  shift: ArrowUpDown,
}
/** What a custom field shows. */
function shown(def: SceneFieldDef) {
  void workspace.version
  if (!node.value) return ''
  const v = fieldValue(node.value, def)
  if (def.type === 'checkbox') return v === true
  return v === null ? '' : Array.isArray(v) ? v.join(', ') : String(v)
}
const setSees = (v: string) => patch(shiroSeesMeta(v as ShiroSees))
/** A target is a number of words: anything else typed is left out, and it takes the
 *  language's separators as it is typed (85,000; 85 000). */
function digitsOnly(e: Event) {
  regroup(e.target as HTMLInputElement, (x) => n(x, 'count'))
}
function setTarget(e: Event) {
  const x = Number(digitsOf(valueOf(e)))
  return patch({ target: Number.isFinite(x) && x > 0 ? x : undefined })
}
// A scene's own format (docs/book, "Format"): a screenplay scene in a novel. Absent, the book's.
const bookFormat = computed<BookFormat>(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookOf(v.project, v.series).format : 'prose'
})
const format = computed(() => {
  void workspace.version
  const f = node.value?.meta.format
  return typeof f === 'string' && ownFormat({ format: f }, { format: bookFormat.value }) ? f : ''
})
const setFormat = (f: string) => patch({ format: f || undefined })

// A value shift (docs/board): the value at stake, typed, and its turn, chosen. Saved once it
// turns; with no turn it is removed.
const SHIFT_TURNS = ['+-', '-+', '++', '--'] as const
const minus = (p: string) => (p === '+' ? '+' : '\u2212')
const turnName = (k: string) =>
  t('board.shift.option', {
    from: minus(k[0]!),
    to: minus(k[1]!),
    how: t(`board.shift.quiet.${k[0] === k[1] ? 'flat' : k[1] === '+' ? 'up' : 'down'}`),
  })
/** A turn closed in its select: its charges only, so the value beside it keeps its room. */
const turnShort = (k: string) => (k ? `${minus(k[0]!)} → ${minus(k[1]!)}` : undefined)
const shiftOf = (def: SceneFieldDef) => parseShift(shown(def))
const turnOfShift = (def: SceneFieldDef) => {
  const v = shiftOf(def)
  return v ? `${v.from}${v.to}` : ''
}
function saveShift(def: SceneFieldDef, value: string, turn: string) {
  const v = turn
    ? shiftText({
        value: value.trim(),
        from: turn[0] === '+' ? '+' : '-',
        to: turn[1] === '+' ? '+' : '-',
      })
    : undefined
  return patch({ [def.key]: v })
}
/** A value typed before its turn is chosen, by field, until the turn saves it. */
const shiftTyped = ref<Record<string, string>>({})
watch(
  () => props.sceneId,
  () => (shiftTyped.value = {}),
)
function setShiftValue(def: SceneFieldDef, e: Event) {
  const value = (e.target as HTMLInputElement).value
  const turn = turnOfShift(def)
  if (turn) return saveShift(def, value, turn)
  shiftTyped.value = { ...shiftTyped.value, [def.key]: value }
}
function setShiftTurn(def: SceneFieldDef, turn: string) {
  const value = shiftTyped.value[def.key] ?? shiftOf(def)?.value ?? ''
  const rest = { ...shiftTyped.value }
  delete rest[def.key]
  shiftTyped.value = rest
  return saveShift(def, value, turn)
}
/** A list or a rating, from its select. */
const setChoice = (def: SceneFieldDef, value: string) => patch({ [def.key]: fieldMeta(def, value) })
/** A tags property's values on this scene. */
function tagsOf(def: SceneFieldDef): string[] {
  void workspace.version
  const v = node.value ? fieldValue(node.value, def) : null
  return Array.isArray(v) ? v.map(String) : []
}
const setTags = (def: SceneFieldDef, list: string[]) =>
  patch({ [def.key]: list.length ? list : undefined })
/** Names typed on a scene join the property's options, so the other scenes offer them. */
async function growOptions(def: SceneFieldDef, names: string[]) {
  await details.saveDefs(
    details.fields.value.map((f) =>
      f.key === def.key ? { ...f, options: [...(f.options ?? []), ...names] } : f,
    ),
  )
}
function setField(def: SceneFieldDef, e: Event) {
  const el = e.target as HTMLInputElement
  const value = def.type === 'checkbox' ? el.checked : el.value
  return patch({ [def.key]: fieldMeta(def, value) })
}

// ---------------------------------------------------------------- groups

// The writer's categories (docs/fields), each with Shiro's details and the project's fields in the
// order the fields editor gives them; hidden ones and those the project cannot use are left out.
const details = useSceneDetails()
const nameOf = details.nameOf
/** One property of the scene, as its group lists it: a row once set or asked for, else a chip. */
interface Slot {
  key: string
  name: string
  set: boolean
  /** Always a row, set or not. */
  always?: boolean
}
const isSetValue = (v: unknown) => v !== '' && v !== false && v !== null && v !== undefined
const defOf = (key: string) =>
  key.startsWith('field:') ? fieldDefs.value.find((d) => `field:${d.key}` === key) : undefined
function isSet(key: string): boolean {
  const i = info.value
  if (!i) return false
  switch (key) {
    case 'status':
      return !!i.status
    case 'label':
      return !!i.label
    case 'keywords':
      return keywords.value.length > 0
    case 'inBook':
      return !inBook.value
    case 'pov':
      return !!i.pov
    case 'cast':
      return cast.value !== ''
    case 'mentioned':
      return i.mentioned.length > 0
    case 'location':
      return !!i.location
    case 'storyTime':
      return !!i.storyTime
    case 'frame':
      return !!frame.value
    case 'sees':
      return sees.value !== 'request'
    case 'words':
      return true
    case 'target':
      return !!i.target
    case 'format':
      return !!format.value
  }
  const d = defOf(key)
  return !!d && isSetValue(shown(d))
}
function usable(key: string) {
  if (details.layout.value.hidden.includes(key)) return false
  if (key === 'sees') return !ai.toolsOff
  return key.startsWith('field:') ? !!defOf(key) : true
}
const groups = computed(() =>
  details.layout.value.groups
    .map((g) => ({
      id: g.id,
      name: details.groupName(g),
      slots: g.fields.filter(usable).map((key): Slot => ({
        key,
        name: nameOf(key),
        set: isSet(key),
        // The count is the scene's own and the switch has no empty state, so they are always rows.
        always: key === 'status' || key === 'words' || key === 'inBook',
      })),
    }))
    .filter((g) => g.slots.length),
)
/** What changes in the scene (Shiro's reading of the story): a row of the group that holds its cast. */
const knowledge = useSceneKnowledge(toRef(props, 'sceneId'))
const storyGroup = computed(
  () =>
    groups.value.find((g) => g.slots.some((x) => ['pov', 'cast', 'location'].includes(x.key)))?.id,
)
/**
 * The properties shown as rows on this scene though empty: the ones the writer asked for, and the
 * ones that had a value while the scene was open, so clearing a value does not take its row away.
 */
const opened = ref(new Set<string>())
const setKeys = computed(() =>
  groups.value.flatMap((g) => g.slots.filter((s) => s.set).map((s) => s.key)),
)
watch(
  [() => props.sceneId, setKeys] as const,
  ([id, keys], old) => {
    if (!old || old[0] !== id) opened.value = new Set(keys)
    else if (keys.some((k) => !opened.value.has(k)))
      opened.value = new Set([...opened.value, ...keys])
  },
  { immediate: true },
)
const showsSlot = (s: Slot) => !!s.always || s.set || opened.value.has(s.key)
/** The empty properties of a group, offered as chips under its rows while it is pointed at. */
const waiting = (g: { slots: Slot[] }) => g.slots.filter((s) => !showsSlot(s))
/**
 * A group shows its chips while the pointer is over it or the keyboard is in it. The pointer
 * leaving closes it a moment later, so a click just below lands where it was aimed before the
 * group closes up.
 */
const hovered = ref<string | null>(null)
const focused = ref<string | null>(null)
/** Without a pointer that hovers (a tablet), the chips always show. */
const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches
const isTrayOpen = (id: string) => !canHover || hovered.value === id || focused.value === id
let trayTimer: ReturnType<typeof setTimeout> | undefined
/** Whether the last thing the writer did here was with the pointer, not the keyboard. */
let pointing = false
const setPointing = (on: boolean) => (pointing = on)
function trayIn(id: string) {
  clearTimeout(trayTimer)
  hovered.value = id
}
function trayOut(id: string) {
  clearTimeout(trayTimer)
  trayTimer = setTimeout(() => {
    if (hovered.value === id) hovered.value = null
  }, 500)
}
/** Only the keyboard's focus opens a group: a click in a value does not make its chips appear. */
function onFocusIn(_e: FocusEvent, id: string) {
  if (!pointing) focused.value = id
}
function onFocusOut(e: FocusEvent, id: string) {
  const to = e.relatedTarget as Node | null
  if (to && (e.currentTarget as HTMLElement).contains(to)) return
  // A moment later, as for the pointer: a click that takes the focus away lands first.
  setTimeout(() => {
    if (focused.value === id) focused.value = null
  }, 500)
}
onBeforeUnmount(() => clearTimeout(trayTimer))
/**
 * Pointing at a property's name says what it is for ("In the book" alone can puzzle): Shiro's own
 * words for its details, the writer's for theirs (Properties › Help), in the shared tooltip. The
 * name's sync dot keeps its own card, so only the name itself answers.
 */
const tip = useTooltip()
const tipKey = ref<string | null>(null)
const nameEl = (e: PointerEvent) =>
  (e.target as Element | null)?.closest<HTMLElement>('.lbl > span:not(.sync)') ?? null
function helpIn(e: PointerEvent) {
  if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
  const el = nameEl(e)
  const key = (e.currentTarget as HTMLElement).dataset.detail
  if (!el || !key || el === tip.anchor.value) return
  // Without help, the tooltip only spells out a name cut short.
  if (!details.helpOf(key) && el.scrollHeight <= el.clientHeight + 1) return
  tipKey.value = key
  tip.show(el)
}
function helpOut(e: PointerEvent) {
  const el = nameEl(e)
  if (!el || el.contains(e.relatedTarget as Node | null)) return
  tip.hide()
}
const tipName = computed(() => (tipKey.value ? nameOf(tipKey.value) : ''))
const tipHelp = computed(() => (tipKey.value ? details.helpOf(tipKey.value) : ''))
/** The control each property's row holds, to give it the caret when its chip is chosen. */
const controlId = (key: string) =>
  `${uid}-${key.startsWith('field:') ? `field-${key.slice(6)}` : (({ location: 'place', storyTime: 'time' } as Record<string, string>)[key] ?? key)}`
async function openSlot(key: string) {
  opened.value = new Set([...opened.value, key])
  await nextTick()
  document.getElementById(controlId(key))?.focus()
}

// The groups folded away stay so for the project, on this device.
const ui = useUiStore()
const foldedGroups = computed(() =>
  workspace.currentId ? (ui.folded[workspace.currentId] ?? []) : [],
)
const isFolded = (g: string) => foldedGroups.value.includes(g)
function toggleGroup(g: string, open?: boolean) {
  const id = workspace.currentId
  if (!id) return
  const fold = open === undefined ? !isFolded(g) : !open
  const rest = foldedGroups.value.filter((x) => x !== g)
  ui.setFolded(id, fold ? [...rest, g] : rest)
}

// A Timeline scene with no story time yet comes here to be given one: the caret goes there.
const boardStore = useBoardStore()
watch(
  () => [props.sceneId, boardStore.detailsField] as const,
  ([, field]) => {
    if (field !== 'storyTime') return
    boardStore.detailsField = null
    const home = details.layout.value.groups.find((g) => g.fields.includes('storyTime'))
    if (home) toggleGroup(home.id, true)
    opened.value = new Set([...opened.value, 'storyTime'])
    void nextTick(() => document.getElementById(controlId('storyTime'))?.focus())
  },
  { immediate: true },
)

watch(
  () => props.sceneId,
  () => {
    keywordDraft.value = ''
    editingSynopsis.value = false
    synopsisOpen.value = false
    typed.drop()
  },
)
// The values roll to the next scene's (OdometerText); the description, which is prose, comes in.
watch(
  () => props.sceneId,
  () => {
    if (stillMotion()) return
    synopsisView.value?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 180,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    })
  },
  { flush: 'post' },
)
</script>

<template>
  <div
    v-if="node && info"
    class="details"
    data-testid="scene-details"
    @pointerdown.capture="setPointing(true)"
    @keydown.capture="setPointing(false)"
  >
    <p v-if="readOnly" class="read-only">{{ t('board.readOnlyDetails') }}</p>
    <fieldset class="props" :disabled="readOnly">
      <legend class="sr-only">{{ t('scene.details') }}</legend>
      <p v-if="readingHere || updatedNote" class="sync-line" role="status" data-testid="sync-line">
        <span v-if="readingHere" class="enso" aria-hidden="true" /><span
          v-else
          class="ai-dot"
          aria-hidden="true"
        />{{ readingHere ? t('scene.sync.reading') : updatedNote }}
      </p>
      <section class="rows">
        <div
          v-for="g in groups"
          :key="g.id"
          class="group"
          :class="{ open: isTrayOpen(g.id) }"
          :data-group="g.id"
          @pointerenter="trayIn(g.id)"
          @pointerleave="trayOut(g.id)"
          @focusin="onFocusIn($event, g.id)"
          @focusout="onFocusOut($event, g.id)"
        >
          <h3 class="ghead-wrap">
            <button
              type="button"
              class="ghead tap-tall"
              :aria-expanded="!isFolded(g.id)"
              :aria-controls="`${uid}-group-${g.id}`"
              :data-testid="`group-${g.id}`"
              @click="toggleGroup(g.id)"
            >
              <span class="gname">{{ g.name }}</span
              ><ChevronRight class="chev" :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </h3>
          <div v-show="!isFolded(g.id)" :id="`${uid}-group-${g.id}`" class="group-body">
            <template v-for="slot in g.slots" :key="slot.key"
              ><div
                v-if="showsSlot(slot)"
                class="slot help-row"
                :class="{ 'by-agent': !!agentTone(slot.key) }"
                :data-agent="agentTone(slot.key)"
                :data-detail="slot.key"
                @pointerover="helpIn"
                @pointerout="helpOut"
              >
                <div v-if="slot.key === 'status'" class="row">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-status`"
                      ><CircleDashed
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('status') }}</span></label
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('status')" /><PropertyHelp
                      :name="nameOf('status')"
                      :help="details.helpOf('status')"
                  /></span>
                  <ShiroSelect
                    :id="`${uid}-status`"
                    class="val pill dotted"
                    :style="statusTone ? { '--tone': statusTone } : undefined"
                    :value="info.status ?? ''"
                    :roll="sceneId"
                    @change="setStatus"
                  >
                    <option v-if="!info.status" value="">{{ t('scene.empty') }}</option>
                    <option v-for="s in statuses" :key="s" :value="s">{{ s }}</option>
                  </ShiroSelect>
                </div>
                <div v-else-if="slot.key === 'label'" class="row">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-label`"
                      ><Tag class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
                        nameOf('label')
                      }}</span></label
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('label')" /><PropertyHelp
                      :name="nameOf('label')"
                      :help="details.helpOf('label')"
                  /></span>
                  <LabelSelect
                    :id="`${uid}-label`"
                    class="val pill dotted"
                    :value="info.label"
                    :disabled="readOnly"
                    :roll="sceneId"
                    @change="setLabel"
                  />
                </div>
                <div v-else-if="slot.key === 'inBook'" class="row" data-testid="scene-in-book">
                  <span class="lbl"
                    ><BookCheck
                      class="ico"
                      :size="16"
                      :stroke-width="1.7"
                      aria-hidden="true" /><span :id="`${uid}-inBook`">{{ nameOf('inBook') }}</span
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('inBook')" /><PropertyHelp
                      :name="nameOf('inBook')"
                      :help="details.helpOf('inBook')"
                  /></span>
                  <span class="in-book">
                    <button
                      type="button"
                      role="switch"
                      class="switch"
                      :aria-checked="inBook"
                      :aria-labelledby="`${uid}-inBook`"
                      :aria-describedby="`${uid}-inBook-hint`"
                      :disabled="readOnly"
                      data-testid="scene-in-book-switch"
                      @click="setInBook(!inBook)"
                    />
                    <span v-if="!inBook" :id="`${uid}-inBook-hint`" class="left-out">{{
                      t('scene.leftOut')
                    }}</span>
                    <span v-else :id="`${uid}-inBook-hint`" class="sr-only">{{
                      t('scene.inBookHint')
                    }}</span>
                  </span>
                </div>
                <div v-else-if="slot.key === 'keywords'" class="row top">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-keywords`"
                      ><Tags
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('keywords') }}</span></label
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('keywords')" /><PropertyHelp
                      :name="nameOf('keywords')"
                      :help="details.helpOf('keywords')"
                  /></span>
                  <div class="keywords" data-testid="scene-keywords">
                    <KeywordChip
                      v-for="k in keywords"
                      :key="k"
                      :name="k"
                      :color="keywordColor(keywordDefs, k)"
                      :read-only="readOnly"
                      @remove="removeKeyword(k)"
                    />
                    <input
                      v-if="!readOnly"
                      :id="`${uid}-keywords`"
                      v-model="keywordDraft"
                      class="val kw-input"
                      name="keywords"
                      :list="`${uid}-keyword-names`"
                      :aria-describedby="`${uid}-kw-hint`"
                      :placeholder="keywords.length ? '' : t('scene.empty')"
                      @keydown="onKeywordKey"
                      @blur="addKeyword()"
                    />
                    <span v-else-if="!keywords.length" class="none">{{ t('scene.empty') }}</span>
                    <datalist :id="`${uid}-keyword-names`">
                      <option
                        v-for="k in keywordDefs.filter((d) => !keywords.includes(d.name))"
                        :key="k.name"
                        :value="k.name"
                      />
                    </datalist>
                    <p :id="`${uid}-kw-hint`" class="sr-only">{{ t('scene.keywordsHint') }}</p>
                  </div>
                </div>
                <div v-else-if="slot.key === 'pov'" class="row" :class="rowSync('pov')">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-pov`"
                      ><Eye class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
                        nameOf('pov')
                      }}</span></label
                    ><SyncDot
                      v-if="syncState('pov')"
                      v-bind="syncProps('pov')"
                      v-on="syncOn('pov')" /><AgentFieldMark
                      :scene="sceneId"
                      :field="metaKey('pov')" /><PropertyHelp
                      :name="nameOf('pov')"
                      :help="details.helpOf('pov')"
                  /></span>
                  <EntryPicker
                    :id="`${uid}-pov`"
                    :scene="sceneId"
                    single
                    :kinds="PEOPLE"
                    :read-only="readOnly"
                    :model-value="info.pov ? [info.pov] : []"
                    @update:model-value="setPov"
                  />
                </div>
                <div v-else-if="slot.key === 'cast'" class="row top" :class="rowSync('cast')">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-cast`"
                      ><Users
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('cast') }}</span></label
                    ><SyncDot
                      v-if="syncState('cast')"
                      v-bind="syncProps('cast')"
                      v-on="syncOn('cast')" /><AgentFieldMark
                      :scene="sceneId"
                      :field="metaKey('cast')" /><PropertyHelp
                      :name="nameOf('cast')"
                      :help="details.helpOf('cast')"
                  /></span>
                  <EntryPicker
                    :id="`${uid}-cast`"
                    :scene="sceneId"
                    :kinds="PEOPLE"
                    :exclude="info.pov ? [info.pov] : []"
                    :read-only="readOnly"
                    :model-value="castNames"
                    @update:model-value="setNames('cast', $event)"
                  />
                </div>
                <div
                  v-else-if="slot.key === 'mentioned'"
                  class="row top"
                  :class="rowSync('mentioned')"
                >
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-mentioned`"
                      ><AtSign
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('mentioned') }}</span></label
                    ><SyncDot
                      v-if="syncState('mentioned')"
                      v-bind="syncProps('mentioned')"
                      v-on="syncOn('mentioned')" /><AgentFieldMark
                      :scene="sceneId"
                      :field="metaKey('mentioned')" /><PropertyHelp
                      :name="nameOf('mentioned')"
                      :help="details.helpOf('mentioned')"
                  /></span>
                  <EntryPicker
                    :id="`${uid}-mentioned`"
                    :scene="sceneId"
                    :kinds="PEOPLE"
                    :read-only="readOnly"
                    :model-value="info.mentioned"
                    @update:model-value="setNames('mentioned', $event)"
                  />
                </div>
                <div v-else-if="slot.key === 'location'" class="row" :class="rowSync('location')">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-place`"
                      ><MapPin
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('location') }}</span></label
                    ><SyncDot
                      v-if="syncState('location')"
                      v-bind="syncProps('location')"
                      v-on="syncOn('location')" /><AgentFieldMark
                      :scene="sceneId"
                      :field="metaKey('location')" /><PropertyHelp
                      :name="nameOf('location')"
                      :help="details.helpOf('location')"
                  /></span>
                  <EntryPicker
                    :id="`${uid}-place`"
                    single
                    :kinds="PLACES"
                    :read-only="readOnly"
                    :model-value="info.location ? [info.location] : []"
                    @update:model-value="setPlace"
                  />
                </div>
                <div v-else-if="slot.key === 'storyTime'" class="row" :class="rowSync('storyTime')">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-time`"
                      ><Clock
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('storyTime') }}</span></label
                    ><SyncDot
                      v-if="syncState('storyTime')"
                      v-bind="syncProps('storyTime')"
                      v-on="syncOn('storyTime')" /><AgentFieldMark
                      :scene="sceneId"
                      :field="metaKey('storyTime')" /><PropertyHelp
                      :name="nameOf('storyTime')"
                      :help="details.helpOf('storyTime')"
                  /></span>
                  <input
                    :id="`${uid}-time`"
                    class="val"
                    name="storyTime"
                    autocomplete="off"
                    :value="typed.held('storyTime', info.storyTime ?? '')"
                    :placeholder="t('scene.empty')"
                    @input="typed.typing('storyTime', $event)"
                    @change="typed.keep('storyTime', () => setStoryTime($event))"
                    @blur="typed.left('storyTime')"
                    @keydown.enter="doneOnEnter"
                    @keydown.escape="doneOnEscape"
                  />
                </div>
                <div v-else-if="slot.key === 'frame'" class="row">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-frame`"
                      ><History
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('frame') }}</span></label
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('frame')" /><PropertyHelp
                      :name="nameOf('frame')"
                      :help="details.helpOf('frame')"
                  /></span>
                  <ShiroSelect
                    :id="`${uid}-frame`"
                    class="val"
                    :value="frame ?? ''"
                    @change="setFrame"
                  >
                    <option value="">{{ t('scene.frames.none') }}</option>
                    <option v-for="f in FRAMES" :key="f" :value="f">
                      {{ t(`scene.frames.${f}`) }}
                    </option>
                  </ShiroSelect>
                </div>
                <div v-else-if="slot.key === 'sees'" class="row">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-sees`"
                      ><ScanEye
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('sees') }}</span></label
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('sees')" /><PropertyHelp
                      :name="nameOf('sees')"
                      :help="details.helpOf('sees')"
                  /></span>
                  <ShiroSelect
                    :id="`${uid}-sees`"
                    class="val"
                    name="sees"
                    :value="sees"
                    @change="setSees"
                  >
                    <option v-for="s in SHIRO_SEES" :key="s" :value="s">
                      {{ t(`sees.${s}`) }}
                    </option>
                  </ShiroSelect>
                </div>
                <div v-else-if="slot.key === 'words'" class="row" data-testid="scene-words">
                  <span class="lbl"
                    ><WholeWord
                      class="ico"
                      :size="16"
                      :stroke-width="1.7"
                      aria-hidden="true" /><span :id="`${uid}-words`">{{ nameOf('words') }}</span
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('words')" /><PropertyHelp
                      :name="nameOf('words')"
                      :help="details.helpOf('words')"
                  /></span>
                  <span class="words" role="group" :aria-labelledby="`${uid}-words`"
                    ><span class="count"
                      ><OdometerText
                        :text="info.target ? `${n(node.words)} / ${n(info.target)}` : n(node.words)"
                        :scope="sceneId" /></span
                    ><span v-if="info.target" class="track" aria-hidden="true"
                      ><i
                        :style="{
                          width: `${Math.min(100, (node.words / info.target) * 100)}%`,
                        }" /></span
                  ></span>
                </div>
                <div v-else-if="slot.key === 'target'" class="row">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-target`"
                      ><Target
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('target') }}</span></label
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('target')" /><PropertyHelp
                      :name="nameOf('target')"
                      :help="details.helpOf('target')"
                  /></span>
                  <input
                    :id="`${uid}-target`"
                    class="val"
                    name="target"
                    inputmode="numeric"
                    autocomplete="off"
                    :value="typed.held('target', info.target ? n(info.target, 'count') : '')"
                    :placeholder="t('scene.empty')"
                    @beforeinput="skipSeparator"
                    @input="(digitsOnly($event), typed.typing('target', $event))"
                    @change="typed.keep('target', () => setTarget($event))"
                    @blur="typed.left('target')"
                    @keydown.enter="doneOnEnter"
                    @keydown.escape="doneOnEscape"
                  />
                </div>
                <div v-else-if="slot.key === 'format'" class="row top" data-testid="scene-format">
                  <span class="lbl"
                    ><label class="lbl-for" :for="`${uid}-format`"
                      ><Clapperboard
                        class="ico"
                        :size="16"
                        :stroke-width="1.7"
                        aria-hidden="true"
                      /><span>{{ nameOf('format') }}</span></label
                    ><AgentFieldMark :scene="sceneId" :field="metaKey('format')" /><PropertyHelp
                      :name="nameOf('format')"
                      :help="details.helpOf('format')"
                  /></span>
                  <div class="format">
                    <ShiroSelect
                      :id="`${uid}-format`"
                      class="val"
                      name="sceneFormat"
                      :value="format"
                      :disabled="readOnly"
                      @change="setFormat"
                    >
                      <option value="">
                        {{ t('scene.formatOfBook', { format: t(`book.formats.${bookFormat}`) }) }}
                      </option>
                      <option
                        v-for="f in BOOK_FORMATS.filter((x) => x !== bookFormat)"
                        :key="f"
                        :value="f"
                      >
                        {{ t(`book.formats.${f}`) }}
                      </option>
                    </ShiroSelect>
                    <small v-if="format && format !== 'prose'" class="format-note">{{
                      format === 'poetry' ? t('scene.formatSoonPoetry') : t('scene.formatScript')
                    }}</small>
                  </div>
                </div>
                <template v-else-if="defOf(slot.key)"
                  ><div
                    v-for="d in [defOf(slot.key)!]"
                    :key="d.key"
                    class="row"
                    :class="rowSync(slot.key)"
                    :data-field="d.key"
                  >
                    <span class="lbl"
                      ><label class="lbl-for" :for="`${uid}-field-${d.key}`"
                        ><component
                          :is="FIELD_ICONS[d.type]"
                          class="ico"
                          :size="16"
                          :stroke-width="1.7"
                          aria-hidden="true"
                        /><span>{{ d.name }}</span></label
                      ><SyncDot
                        v-if="syncState(slot.key)"
                        v-bind="syncProps(slot.key)"
                        v-on="syncOn(slot.key)" /><AgentFieldMark
                        :scene="sceneId"
                        :field="metaKey(slot.key)" /><PropertyHelp
                        :name="d.name"
                        :help="details.helpOf(slot.key)"
                    /></span>
                    <span v-if="d.type === 'checkbox'" class="check">
                      <input
                        :id="`${uid}-field-${d.key}`"
                        type="checkbox"
                        :name="`field-${d.key}`"
                        :checked="shown(d) === true"
                        @change="setField(d, $event)"
                      />
                    </span>
                    <FieldTags
                      v-else-if="d.type === 'tags'"
                      :def="d"
                      :values="tagsOf(d)"
                      :read-only="readOnly"
                      :input-id="`${uid}-field-${d.key}`"
                      @change="setTags(d, $event)"
                      @grow="growOptions(d, $event)"
                    />
                    <ShiroSelect
                      v-else-if="d.type === 'list'"
                      :id="`${uid}-field-${d.key}`"
                      class="val"
                      :name="`field-${d.key}`"
                      :value="shown(d)"
                      @change="setChoice(d, $event)"
                    >
                      <option value="">{{ t('fields.noValue') }}</option>
                      <option
                        v-if="shown(d) && !d.options?.includes(String(shown(d)))"
                        :value="shown(d)"
                      >
                        {{ shown(d) }}
                      </option>
                      <option v-for="o in d.options ?? []" :key="o" :value="o">{{ o }}</option>
                    </ShiroSelect>
                    <ShiroSelect
                      v-else-if="d.type === 'rating'"
                      :id="`${uid}-field-${d.key}`"
                      class="val"
                      :name="`field-${d.key}`"
                      :value="shown(d)"
                      @change="setChoice(d, $event)"
                    >
                      <option value="">{{ t('fields.noValue') }}</option>
                      <option v-for="r in ratings" :key="r" :value="String(r)">
                        {{ t('fields.ratingValue', { n: r, max: RATING_MAX }) }}
                      </option>
                    </ShiroSelect>
                    <span v-else-if="d.type === 'shift'" class="pair" data-testid="shift-input">
                      <input
                        :id="`${uid}-field-${d.key}`"
                        class="val"
                        :name="`field-${d.key}`"
                        :value="
                          typed.held(`field:${d.key}`, shiftTyped[d.key] ?? shiftOf(d)?.value ?? '')
                        "
                        :placeholder="t('board.shift.stake')"
                        data-testid="shift-value"
                        @input="typed.typing(`field:${d.key}`, $event)"
                        @change="typed.keep(`field:${d.key}`, () => setShiftValue(d, $event))"
                        @blur="typed.left(`field:${d.key}`)"
                        @keydown.enter="doneOnEnter"
                        @keydown.escape="doneOnEscape"
                      />
                      <ShiroSelect
                        class="val turn"
                        :name="`field-${d.key}-turn`"
                        :value="turnOfShift(d)"
                        :shown="turnShort(turnOfShift(d))"
                        :aria-label="t('board.shift.turn')"
                        data-testid="shift-turn"
                        @change="setShiftTurn(d, $event)"
                      >
                        <option value="">{{ t('fields.noValue') }}</option>
                        <option v-for="k in SHIFT_TURNS" :key="k" :value="k">
                          {{ turnName(k) }}
                        </option>
                      </ShiroSelect>
                    </span>
                    <input
                      v-else
                      :id="`${uid}-field-${d.key}`"
                      class="val"
                      :name="`field-${d.key}`"
                      :type="d.type === 'date' ? 'date' : 'text'"
                      :inputmode="d.type === 'number' ? 'decimal' : undefined"
                      :value="typed.held(`field:${d.key}`, String(shown(d)))"
                      :placeholder="t('scene.empty')"
                      @input="typed.typing(`field:${d.key}`, $event)"
                      @change="typed.keep(`field:${d.key}`, () => setField(d, $event))"
                      @blur="typed.left(`field:${d.key}`)"
                      @keydown.enter="doneOnEnter"
                      @keydown.escape="doneOnEscape"
                    /></div
                ></template>
                <p v-if="agentWas(slot.key)" class="was-line" data-testid="agent-was">
                  <template v-if="agentWas(slot.key)!.text"
                    ><span>{{ t('agentNews.field.was') }}</span>
                    <s>{{ agentWas(slot.key)!.text }}</s></template
                  ><span v-else>{{ t('agentNews.field.wasEmpty') }}</span>
                </p>
              </div></template
            >
            <div
              v-if="g.id === storyGroup && knowledge.changes.value.length"
              class="row top"
              data-testid="changes-here"
            >
              <span class="lbl"
                ><MoveRight class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
                  t('here.changesRow')
                }}</span></span
              >
              <ul class="changes">
                <li v-for="c in knowledge.changes.value" :key="c.key" :class="{ found: c.found }">
                  <b>{{ c.who }}</b> {{ c.line }}
                </li>
              </ul>
            </div>
            <div
              v-if="!readOnly && waiting(g).length"
              class="tray"
              :inert="!isTrayOpen(g.id) || undefined"
            >
              <div class="tray-clip">
                <div class="tray-chips">
                  <button
                    v-for="s in waiting(g)"
                    :key="s.key"
                    type="button"
                    class="chip"
                    :data-testid="`add-${s.key}`"
                    :aria-label="t('scene.addField', { name: s.name })"
                    @click="openSlot(s.key)"
                  >
                    <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ s.name }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section class="lead" data-testid="scene-lead">
        <hr class="lead-rule" aria-hidden="true" />
        <span :id="`${uid}-synopsis-name`" class="sr-only">{{ t('scene.synopsis') }}</span>
        <div
          v-if="editingSynopsis"
          ref="synopsisEdit"
          class="syn-edit"
          data-testid="synopsis-edit"
          @focusout="synopsisLeft"
          @keydown.capture="synopsisKeys"
        >
          <div
            :id="`${uid}-synopsis`"
            class="synopsis"
            @mousedown.self.prevent="synopsisField?.focus()"
          >
            <RichField
              ref="synopsisField"
              v-model="synopsisDraft"
              :lang="workspace.vault?.project.language"
              :labelledby="`${uid}-synopsis-name`"
              :placeholder="synopsisPrompt"
              :references="references"
              testid="synopsis-field"
            />
          </div>
          <MentionMenu
            ref="synopsisMention"
            v-model="synopsisDraft"
            :field="synopsisField?.mention"
          />
          <div class="syn-actions">
            <button
              type="button"
              class="shiro-button small"
              data-testid="synopsis-cancel"
              @click="cancelSynopsis"
            >
              {{ t('scene.cancel') }}
            </button>
            <button
              type="button"
              class="shiro-button small primary"
              data-testid="synopsis-save"
              :title="`${t('scene.save')} (${saveKeys})`"
              :aria-keyshortcuts="platform.mac ? 'Meta+Enter' : 'Control+Enter'"
              @click="saveSynopsis"
            >
              {{ t('scene.save') }}
            </button>
          </div>
        </div>
        <div
          v-else
          class="syn-line"
          :class="{
            'sync-host': !!syncState('synopsis'),
            washed: washed.has('synopsis'),
            'by-agent': !!agentTone('synopsis'),
          }"
          :data-agent="agentTone('synopsis')"
        >
          <button
            :id="`${uid}-synopsis`"
            ref="synopsisView"
            type="button"
            :aria-labelledby="`${uid}-synopsis-name`"
            class="synopsis-view"
            :class="{
              filled: !!info.synopsis,
              clamped: !synopsisOpen && !readOnly,
              long: synopsisLong,
            }"
            data-testid="synopsis-view"
            @click="editSynopsis"
          >
            <MarkdownText v-if="info.synopsis" :text="info.synopsis" compact inert />
            <template v-else>{{ synopsisPrompt }}</template>
          </button>
          <AgentFieldMark class="syn-agent" :scene="sceneId" field="synopsis" />
          <SyncDot
            v-if="syncState('synopsis')"
            class="syn-dot"
            v-bind="syncProps('synopsis')"
            v-on="syncOn('synopsis')"
          />
        </div>
        <button
          v-if="!editingSynopsis && synopsisLong && !readOnly"
          type="button"
          class="syn-more"
          data-testid="synopsis-more"
          :aria-expanded="synopsisOpen"
          :aria-controls="`${uid}-synopsis`"
          @click="synopsisOpen = !synopsisOpen"
        >
          {{ synopsisOpen ? t('scene.showLess') : t('scene.showAll') }}
        </button>
      </section>
    </fieldset>
    <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="tipName" :hint="tipHelp" />
    <StopSyncDialog
      v-model:open="stopOpen"
      :name="stopping?.name ?? ''"
      @here="stopping && stopIn('here', stopping.key)"
      @everywhere="stopping && stopIn('everywhere', stopping.key)"
    />
  </div>
</template>

<style scoped>
.details {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0 var(--space-4) var(--space-4);
}
.read-only {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* Properties as a quiet list, as in a page's header: an icon and a name, then the value. The
   synopsis comes last, under a small heading like the groups', with no surface of its own. */
.props {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.lead {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: var(--space-2);
}
.lead-rule {
  width: 100%;
  height: 0;
  margin: var(--space-1) 0 var(--space-2);
  border: 0;
  border-top: 1px solid var(--edge);
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 44%) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.format {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
}
.format-note {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.row.top {
  align-items: start;
}
.in-book {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.left-out {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.changes {
  margin: 0;
  padding: 6px 0 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.changes b {
  font-weight: 500;
}
.changes .found {
  font-style: italic;
}
.row.top .lbl {
  padding-top: 6px;
}
/* The name alone is the control's label: the help and Shiro's dot beside it are buttons of their
   own, and inside the label they became part of the control's name ("Label About Label"). The
   label lays out as if it were not there, so the row's flex holds the icon and name as before. */
.lbl-for {
  display: contents;
}
.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* A long name (French runs longer) wraps to a second line rather than being cut. */
.lbl > span,
.lbl-for > span {
  min-width: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.ico {
  flex: none;
}
/* A value shift: the value typed, its turn chosen beside it. */
.pair {
  display: flex;
  gap: 4px;
  min-width: 0;
  width: 100%;
}
.pair .val:first-child {
  flex: 1;
  min-width: 64px;
}
.pair .val.turn {
  flex: none;
  width: auto;
  margin-left: 0;
}
/* A value reads as text until it is pointed at or edited. */
.val {
  min-width: 0;
  width: 100%;
  height: 30px;
  padding: 0 8px;
  margin-left: -8px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-overflow: ellipsis;
}
.val.shiro-select {
  gap: 4px;
}
/* On the island too: a value here does not lift, it stays quiet. */
.props .val.shiro-select {
  height: 30px;
  background: transparent;
  box-shadow: none;
  font-weight: 400;
}
.props .val.shiro-select.small {
  height: 26px;
}
/* The chevron stays out of the way until the value is pointed at, so it reads as text. */
.val.shiro-select :deep(.shiro-select-chevron) {
  opacity: 0;
}
.props:not(:disabled) .val.shiro-select:is(:hover, :focus-visible) :deep(.shiro-select-chevron) {
  opacity: 1;
}
.props:disabled .val.shiro-select {
  opacity: 1;
}
.val::placeholder {
  color: var(--ink-faint);
}
.props:not(:disabled) .val:hover {
  background: var(--hover);
}
.val:focus-visible {
  outline: none;
  border-color: var(--line-control);
  background: var(--paper);
}
.props:disabled .val {
  cursor: default;
}
/* A status or a label reads as a tag, tinted with its colour; an empty one stays plain text. */
.pill :deep(.shiro-select-text) {
  display: inline-block;
  max-width: 100%;
}
.pill:not([data-value='']) :deep(.shiro-select-text) {
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--tone, var(--ink-faint)) 16%, transparent);
  line-height: 20px;
}
.pill.dotted:not([data-value='']) :deep(.shiro-select-text)::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 6px;
  border-radius: 50%;
  background: var(--tone, var(--ink-faint));
  vertical-align: 1px;
}
.pill[data-value=''] {
  color: var(--ink-faint);
}
.keywords {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 2px 0;
}
.kw-input {
  flex: 1;
  min-width: 80px;
  width: auto;
}
.keywords .kw-input {
  margin-left: 0;
}
.none {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.check {
  display: flex;
  align-items: center;
  height: 30px;
}
.add,
.link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  padding: 6px 0;
  border: 0;
  background: none;
  color: var(--ink-faint);
  font: var(--type-ui-body);
}
.add:hover,
.link:hover {
  color: var(--ink);
}
/* Groups: a small heading that folds, the rows, then the empty properties as chips. The heading
   lines up with the rows' icons; its chevron sits at the end, out of sight until the heading is
   pointed at or focused, and stays while the group is folded so a folded group says so. */
.group + .group {
  margin-top: var(--space-2);
}
.ghead-wrap {
  margin: 0;
}
.ghead {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: var(--space-1) 0 2px;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-align: left;
  text-transform: uppercase;
}
.ghead:hover {
  color: var(--ink);
}
.gname {
  flex: 1;
  min-width: 0;
}
.ghead .chev {
  flex: none;
  color: var(--ink-faint);
  transition:
    transform var(--dur-press) var(--ease),
    opacity var(--dur-press) var(--ease);
}
.ghead[aria-expanded='true'] .chev {
  transform: rotate(90deg);
}
@media (hover: hover) {
  .ghead[aria-expanded='true'] .chev {
    opacity: 0;
  }
  .ghead:is(:hover, :focus-visible) .chev {
    opacity: 1;
  }
}
.slot {
  display: contents;
}
/* The empty properties wait folded away while their group is not pointed at or in use (see
   trayIn), and unfold when it is: the space opens smoothly and the chips fade in as it does, so
   the rows below glide rather than jump. Without a pointer that hovers (a tablet), they always
   show. */
.tray {
  display: grid;
  grid-template-rows: 1fr;
  opacity: 1;
  visibility: visible;
  transition:
    grid-template-rows var(--dur-slide) var(--ease),
    opacity var(--dur-slide) var(--ease),
    visibility 0s;
}
.tray-clip {
  min-height: 0;
  overflow: hidden;
}
.tray-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: var(--space-1) 0 var(--space-1);
  transform: none;
  transition: transform var(--dur-slide) var(--ease);
}
@media (hover: hover) {
  .group:not(.open) .tray {
    grid-template-rows: 0fr;
    opacity: 0;
    /* Hidden once folded, so nothing points at or tabs to chips out of sight. */
    visibility: hidden;
    transition:
      grid-template-rows var(--dur-slide) var(--ease),
      opacity var(--dur-slide) var(--ease),
      visibility 0s var(--dur-slide);
  }
  .group:not(.open) .tray-chips {
    transform: translateY(-4px);
  }
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  height: 28px;
  padding: 0 10px 0 8px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-pill);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.chip:hover {
  border-style: solid;
  background: var(--hover);
  color: var(--ink);
}
@media (forced-colors: active) {
  .chip {
    border-color: ButtonText;
  }
}
.synopsis {
  display: block;
  width: 100%;
  min-height: 72px;
  margin-bottom: var(--space-1);
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--paper);
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: text;
}
/* Open, the box holds the whole synopsis rather than its first lines, three at least. */
.synopsis :deep(.field-text) {
  min-height: calc(72px - 18px);
}
/* Save and Cancel under the box, at its right, as in the app's other forms. */
.syn-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-bottom: var(--space-1);
}
/* The synopsis sits flush with the top of the sheet's scrolling body, which clips anything drawn
   outside it: draw the focus ring inside the field instead. */
.synopsis:has(:focus-visible),
.synopsis-view:focus-visible {
  outline-offset: -2px;
}
/* While Shiro reads the scene, and for a moment after: one line under the title. */
.sync-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  animation: sync-line-in 200ms var(--ease);
}
@keyframes sync-line-in {
  from {
    opacity: 0;
  }
}
.sync-line .ai-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ai);
}
.sync-line .enso {
  flex: none;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 1.6px solid var(--ai);
  border-right-color: transparent;
  animation: sync-turn 1s linear infinite;
}
@keyframes sync-turn {
  to {
    transform: rotate(360deg);
  }
}
/* The synopsis, with its dot by its last line. */
.syn-line {
  position: relative;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  border-radius: var(--radius-md);
}
.syn-line .sync.own :deep(.dot-hit) {
  margin-right: 0;
}
.syn-line .synopsis-view {
  flex: 1;
  min-width: 0;
}
.syn-line .syn-agent {
  margin: 0 0 calc(var(--space-1) + 6px) 0;
}
.syn-line .syn-dot {
  margin: 0 0 calc(var(--space-1) + 7px) 0;
}
.lbl > .help-dot {
  /* It hangs after the name and takes no room, so no name wraps for it: it only shows on the
     row pointed at, where it may sit over the space before the value. */
  margin: 0 -18px 0 -4px;
  position: relative;
  z-index: 1;
}
.lbl > .sync {
  display: inline-flex;
  margin-left: -4px;
  /* Not clipped like the name: the writer's hollow dot sits over the space after it. */
  overflow: visible;
}
/* A name that wraps leaves room for its dot, which would otherwise sit on the value. */
.lbl:has(> .sync) > span:not(.sync),
.lbl:has(> .sync) > .lbl-for > span {
  max-width: calc(100% - 36px);
}
/* A detail an outside agent changed, not looked at yet: a quiet wash in the agent's colour. It
   fades out once the detail has been seen (AgentFieldMark). */
.slot > .row,
.syn-line {
  transition:
    background-color 600ms var(--ease),
    box-shadow 600ms var(--ease);
}
.slot.by-agent > .row,
.syn-line.by-agent {
  background: color-mix(in srgb, var(--agent) 9%, transparent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--agent) 9%, transparent);
}
@media (prefers-reduced-motion: reduce) {
  .slot > .row,
  .syn-line {
    transition: none;
  }
}
/* What it held before, under the value: small, struck, in the value's column. */
.was-line {
  display: flex;
  flex-wrap: wrap;
  gap: 0 5px;
  margin: 6px 0 4px calc(44% + var(--space-2));
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  overflow-wrap: anywhere;
}
.was-line s {
  color: var(--ink-muted);
}
/* A value Shiro just wrote washes in its colour, then clears. */
.row.washed,
.syn-line.washed {
  animation: sync-wash 2.4s var(--ease);
}
.row {
  border-radius: var(--radius-sm);
}
@keyframes sync-wash {
  0%,
  20% {
    background: var(--ai-soft);
  }
  100% {
    background: transparent;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sync-line .enso,
  .row.washed,
  .syn-line.washed {
    animation: none;
  }
}
.synopsis-view {
  display: block;
  width: calc(100% + 8px);
  min-height: 32px;
  margin: 0 0 var(--space-1) -8px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  font: var(--type-ui-body);
  text-align: left;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  cursor: text;
}
.synopsis-view.filled {
  color: var(--ink-muted);
}
/* A long synopsis shows its first five lines, fading out, until it is chosen or Show all opens it.
   Whole lines: the height is the top padding and five lines, so the sixth never peeks out from
   the bottom padding. */
.synopsis-view.clamped {
  max-height: calc(5lh + 6px);
  overflow: hidden;
}
.synopsis-view.clamped.long {
  mask-image: linear-gradient(to bottom, black 55%, transparent);
}
.syn-more {
  align-self: flex-end;
  padding: 2px 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.syn-more:hover {
  color: var(--ink);
  text-decoration: underline;
}
.props:not(:disabled) .synopsis-view:hover {
  background: var(--hover);
}
.props:disabled .synopsis-view {
  cursor: default;
}
.synopsis :deep(.rich-field.plain)::placeholder {
  color: var(--ink-faint);
}
.synopsis:has(:focus-visible) {
  outline: 2px solid var(--focus);
}
.words {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: 30px;
  font: var(--type-ui-body);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.words .count {
  flex: none;
}
.track {
  flex: 1;
  height: 4px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.track i {
  display: block;
  height: 100%;
  background: var(--ink-muted);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
