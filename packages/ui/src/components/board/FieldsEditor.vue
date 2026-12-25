<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  CARD_DETAILS,
  detailGroupId,
  fieldDetail,
  HELP_MAX,
  helpOf,
  fieldKey,
  fieldsOf,
  fieldUse,
  hasOptions,
  isBuiltinDetail,
  keywordsFor,
  keywordUse,
  moveInFilter,
  optionUse,
  RATING_MAX,
  readValue,
  retypePlan,
  saveKeywords,
  saveLabels,
  saveStatuses,
  SCENE_FIELD_TYPES,
  statusesFor,
  valueUse,
  type DetailsLayout,
  type FieldChanges,
  type SceneFieldDef,
  type SceneFieldType,
  type ValueMoves,
} from '@shiro/core'
import { analyzerFor, filledById, filledBySource } from '@shiro/ai'
import {
  AlignLeft,
  ArrowUpDown,
  AtSign,
  BookCheck,
  Calendar,
  CircleChevronDown,
  CircleDashed,
  Clock,
  Eye,
  EyeOff,
  FolderPlus,
  GripVertical,
  Hash,
  History,
  Lock,
  MapPin,
  Milestone,
  Plus,
  RefreshCw,
  RefreshCwOff,
  ScanEye,
  SquareCheck,
  Star,
  Tag,
  Tags,
  Target,
  WholeWord,
  Trash2,
  User,
  Users,
  type LucideIcon,
} from 'lucide-vue-next'
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import Tooltip from '../base/Tooltip.vue'
import OptionsEditor, { type OptionRow } from './OptionsEditor.vue'
import { useTooltip } from '../../composables/useTooltip'
import { useSceneDetails } from '../../composables/useSceneDetails'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useAnalysisStore } from '../../stores/analysis'
import { useBoardStore } from '../../stores/board'
import { usePluginStoryStore } from '../../stores/pluginStory'
import { useWorkspaceStore } from '../../stores/workspace'

// Every scene detail and the categories Scene details folds them into (docs/fields), in two panes:
// on the left the categories and their details, each moved by its handle (or Alt+Up and Alt+Down);
// on the right the settings of the one chosen. Shiro's own details can be renamed, moved and
// hidden, their type fixed; the project's own fields can also have choices, be filled by Shiro
// (docs/analysis 6.4), be kept to one book of a series (4.3) and be deleted. What Board cards show
// is chosen on the Board (Cards menu). Each change is written to project.json (or the series' or
// cloud doc) at once. A field's values live in each scene's front matter under its key, which
// stays when it is renamed.
/** A detail to open on, as the Board's Edit labels / statuses / keywords do. */
const props = defineProps<{ focus?: string }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const actions = useActionsStore()
const details = useSceneDetails()
const { fields: rows, layout, inSeries, nameOf, groupName } = details
const uid = useId()

const book = computed(() => workspace.vault?.project.id ?? '')
const own = computed(() => rows.value.filter((r) => r.scope === 'book'))

const error = ref('')
const announce = ref('')
const busy = ref(false)
const listEl = useTemplateRef<HTMLElement>('listEl')

/** Runs one save at a time, and says when it did not work. */
async function run(fn: () => Promise<unknown>) {
  if (!workspace.vault || busy.value) return false
  busy.value = true
  error.value = ''
  try {
    await fn()
    return true
  } catch {
    error.value = t('values.failed')
    return false
  } finally {
    busy.value = false
  }
}
async function save(next: SceneFieldDef[], changes: FieldChanges = {}) {
  let changed = 0
  const ok = await run(async () => {
    changed = await details.saveDefs(next, changes)
  })
  if (ok)
    announce.value = changed ? t('values.updated', { n: changed }, changed) : t('values.saved')
  return ok
}
const saveLayout = (next: DetailsLayout) => run(() => details.saveLayout(next))
const copy = (): DetailsLayout => JSON.parse(JSON.stringify(layout.value)) as DetailsLayout

// ---------------------------------------------------------------- what is chosen

type Pick = { kind: 'detail' | 'group'; id: string } | { kind: 'new'; id?: undefined }
const picked = ref<Pick>({
  kind: 'detail',
  id: props.focus ?? layout.value.groups[0]?.fields[0] ?? 'status',
})
const defOf = (id: string) =>
  id.startsWith('field:') ? rows.value.find((r) => fieldDetail(r.key) === id) : undefined
const indexOf = (id: string) => rows.value.findIndex((r) => fieldDetail(r.key) === id)
const pickedDef = computed(() => (picked.value.kind === 'detail' ? defOf(picked.value.id) : null))
const pickedGroup = computed(() =>
  picked.value.kind === 'group' ? layout.value.groups.find((g) => g.id === picked.value.id) : null,
)
const groupOf = (id: string) => layout.value.groups.find((g) => g.fields.includes(id))
async function pick(p: Pick, focus = false) {
  picked.value = p
  asking.value = null
  if (!focus) return
  await nextTick()
  document.getElementById(`${uid}-name`)?.focus()
}
/** A deleted detail or category: the choice moves to what is there. */
const shownPick = computed<Pick>(() => {
  const p = picked.value
  if (p.kind === 'new') return p
  if (p.kind === 'group' && pickedGroup.value) return p
  if (p.kind === 'detail' && (isBuiltinDetail(p.id) || pickedDef.value)) return p
  return { kind: 'detail', id: layout.value.groups[0]?.fields[0] ?? 'status' }
})

/** The icon beside each detail, after what it holds. */
const BUILTIN_ICONS: Record<string, LucideIcon> = {
  status: CircleDashed,
  label: Tag,
  keywords: Tags,
  inBook: BookCheck,
  pov: Eye,
  cast: Users,
  mentioned: AtSign,
  location: MapPin,
  storyTime: Clock,
  frame: History,
  sees: ScanEye,
  words: WholeWord,
  target: Target,
  beat: Milestone,
}
const FIELD_ICONS: Record<SceneFieldType, LucideIcon> = {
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
const iconOf = (id: string) =>
  BUILTIN_ICONS[id] ?? FIELD_ICONS[defOf(id)?.type ?? 'text'] ?? AlignLeft
/** What each of Shiro's details holds, as the types of the book's own read. */
const BUILTIN_TYPES: Record<string, SceneFieldType> = {
  status: 'list',
  label: 'list',
  keywords: 'tags',
  inBook: 'checkbox',
  pov: 'entry',
  cast: 'entries',
  mentioned: 'entries',
  location: 'entry',
  storyTime: 'story-time',
  frame: 'list',
  sees: 'list',
  words: 'number',
  target: 'number',
  beat: 'list',
  format: 'list',
}
const typeIdOf = (id: string): SceneFieldType => defOf(id)?.type ?? BUILTIN_TYPES[id] ?? 'text'
const typeOf = (id: string) => t(`fields.types.${typeIdOf(id)}`)
const isHidden = (id: string) => layout.value.hidden.includes(id)

// ---------------------------------------------------------------- kept in sync

// A field Shiro fills from the text shows whether it keeps it in sync in every scene; a click turns
// that off or on for the whole book (docs/analysis 6.4).
const analysis = useAnalysisStore()
const ai = useAiStore()
const SYNC_KEYS: Record<string, string> = { storyTime: 'story_time' }
const syncKeyOf = (id: string) => {
  // With AI off nothing is kept in sync, so there is no switch to show.
  if (ai.toolsOff) return null
  const key = id.startsWith('field:') ? id.slice(6) : (SYNC_KEYS[id] ?? id)
  return analyzerFor({ fields: rows.value }, key) ? key : null
}
const syncedInBook = (key: string) => !layout.value.unsynced.includes(key)
const tip = useTooltip()
const tipLabel = computed(() => {
  const key = tip.anchor.value?.dataset.sync
  return key ? (syncedInBook(key) ? t('fields.synced') : t('fields.unsynced')) : ''
})
async function toggleSync(key: string) {
  await run(() => analysis.syncInBook(key, !syncedInBook(key)))
}

// ---------------------------------------------------------------- names

const taken = (name: string, except?: string) =>
  rows.value.some(
    (r) => fieldDetail(r.key) !== except && r.name.toLowerCase() === name.toLowerCase(),
  )

async function rename(id: string, e: Event) {
  const input = e.target as HTMLInputElement
  const from = nameOf(id)
  const to = input.value.trim()
  if (to === from) return
  if (!to || taken(to, id)) {
    error.value = to ? t('values.taken', { name: to }) : t('values.empty')
    input.value = from
    return
  }
  if (isBuiltinDetail(id)) {
    const next = copy()
    if (to === details.builtinName(id)) delete next.names[id]
    else next.names[id] = to
    if (!(await saveLayout(next))) input.value = from
    return
  }
  const i = indexOf(id)
  if (!(await save(patch(i, { name: to })))) input.value = from
}
async function resetName(id: string) {
  const next = copy()
  delete next.names[id]
  await saveLayout(next)
}
/** What one of the writer's properties' help reads now. Shiro's own keep Shiro's words. */
function helpText(id: string): string {
  return rows.value[indexOf(id)]?.help ?? ''
}
/** Writes the help of one of the writer's properties; emptied, it has none. */
async function setHelp(id: string, e: Event) {
  const input = e.target as HTMLTextAreaElement
  const to = input.value.replace(/\s+/g, ' ').trim()
  if (isBuiltinDetail(id) || to === helpText(id)) return
  await save(patch(indexOf(id), { help: to || undefined }))
}
async function renameGroup(id: string, e: Event) {
  const input = e.target as HTMLInputElement
  const g = layout.value.groups.find((x) => x.id === id)
  if (!g) return
  const from = groupName(g)
  const to = input.value.trim()
  if (to === from) return
  if (!to) {
    error.value = t('values.empty')
    input.value = from
    return
  }
  const next = copy()
  const ng = next.groups.find((x) => x.id === id)!
  if (['organise', 'story', 'writing'].includes(id) && to === t(`scene.groups.${id}`))
    delete ng.name
  else ng.name = to
  if (!(await saveLayout(next))) input.value = from
}
async function resetGroupName(id: string) {
  const next = copy()
  delete next.groups.find((x) => x.id === id)!.name
  await saveLayout(next)
}

// ---------------------------------------------------------------- moving

/** Puts a detail in a category, before another detail or at its end. */
async function place(id: string, groupId: string, before?: string) {
  if (id === before) return
  const next = copy()
  for (const g of next.groups) g.fields = g.fields.filter((f) => f !== id)
  const g = next.groups.find((x) => x.id === groupId)
  if (!g) return
  const at = before ? g.fields.indexOf(before) : -1
  if (at < 0) g.fields.push(id)
  else g.fields.splice(at, 0, id)
  if (await saveLayout(next))
    announce.value = t('fields.movedTo', { name: nameOf(id), group: groupName(g) })
}
async function placeGroup(id: string, before: string) {
  if (id === before) return
  const next = copy()
  const from = next.groups.findIndex((g) => g.id === id)
  const [g] = next.groups.splice(from, 1)
  next.groups.splice(
    next.groups.findIndex((x) => x.id === before),
    0,
    g!,
  )
  if (await saveLayout(next))
    announce.value = t('values.moved', {
      name: groupName(g!),
      n: next.groups.indexOf(g!) + 1,
    })
}
/** Alt+Up and Alt+Down: one step, into the next category at either end of one. */
async function step(id: string, by: -1 | 1) {
  const gs = layout.value.groups
  const gi = gs.findIndex((g) => g.fields.includes(id))
  const g = gs[gi]!
  const i = g.fields.indexOf(id)
  const j = i + by
  if (j >= 0 && j < g.fields.length) {
    // Before the one above, or before the one after the one below.
    await place(id, g.id, by < 0 ? g.fields[j] : g.fields[j + 1])
  } else {
    const other = gs[gi + by]
    if (!other) return
    await place(id, other.id, by < 0 ? undefined : other.fields[0])
  }
  await nextTick()
  listEl.value?.querySelector<HTMLElement>(`[data-detail="${id}"] .pick`)?.focus()
}
async function stepGroup(id: string, by: -1 | 1) {
  const next = copy()
  const i = next.groups.findIndex((g) => g.id === id)
  const j = i + by
  if (j < 0 || j >= next.groups.length) return
  ;[next.groups[i], next.groups[j]] = [next.groups[j]!, next.groups[i]!]
  if (await saveLayout(next))
    announce.value = t('values.moved', { name: groupName(next.groups[j]!), n: j + 1 })
  await nextTick()
  listEl.value?.querySelector<HTMLElement>(`[data-group="${id}"] .pick`)?.focus()
}
function onRowKey(e: KeyboardEvent, kind: 'detail' | 'group', id: string) {
  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  e.preventDefault()
  const by = e.key === 'ArrowUp' ? -1 : 1
  void (kind === 'detail' ? step(id, by) : stepGroup(id, by))
}

// Dragging by the handle: a detail onto another (before it) or onto a category's title (its end);
// a category onto another's title (before it).
const dragging = ref<{ kind: 'detail' | 'group'; id: string } | null>(null)
const over = ref<string | null>(null)
function dragStart(e: DragEvent, kind: 'detail' | 'group', id: string) {
  dragging.value = { kind, id }
  e.dataTransfer?.setData('text/plain', kind === 'detail' ? nameOf(id) : id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function dragOver(e: DragEvent, target: string, onGroup: boolean) {
  const d = dragging.value
  if (!d || (d.kind === 'group' && !onGroup)) return
  e.preventDefault()
  over.value = target
}
async function drop(target: string, onGroup: boolean) {
  const d = dragging.value
  dragging.value = null
  over.value = null
  if (!d) return
  if (d.kind === 'group') return void (onGroup && (await placeGroup(d.id, target)))
  if (onGroup) await place(d.id, target)
  else await place(d.id, groupOf(target)!.id, target)
}
function dragEnd() {
  dragging.value = null
  over.value = null
}

// ---------------------------------------------------------------- categories

async function addGroup() {
  const next = copy()
  const id = detailGroupId(next)
  let name = t('fields.newCategory')
  for (let i = 2; next.groups.some((g) => groupName(g) === name); i++)
    name = `${t('fields.newCategory')} ${i}`
  next.groups.push({ id, name, fields: [] })
  if (await saveLayout(next)) await pick({ kind: 'group', id }, true)
}
async function removeGroup(id: string) {
  const next = copy()
  const g = next.groups.find((x) => x.id === id)
  if (!g || g.fields.length || next.groups.length < 2) return
  const name = groupName(g)
  next.groups = next.groups.filter((x) => x.id !== id)
  if (await saveLayout(next)) {
    announce.value = t('values.deleted', { name })
    picked.value = { kind: 'group', id: next.groups[0]!.id }
  }
}

// ---------------------------------------------------------------- Shiro's details

async function setHidden(id: string, on: boolean) {
  const next = copy()
  next.hidden = on ? [...new Set([...next.hidden, id])] : next.hidden.filter((x) => x !== id)
  await saveLayout(next)
}

// ---------------------------------------------------------------- the project's fields

const patch = (i: number, p: Partial<SceneFieldDef>) =>
  rows.value.map((r, j) => (j === i ? { ...r, ...p } : r))

function onThisBook(i: number, on: boolean) {
  void save(patch(i, { books: on ? [book.value] : undefined }))
}

/**
 * Moves the book's own fields up to the series. One whose key the series already uses joins it
 * when the types match; otherwise it stays with this book, and the writer is told why.
 */
async function share() {
  const v = workspace.vault
  if (!v) return
  const theirs = new Map(
    fieldsOf({ project: { ...v.project, fields: [] }, series: v.series }).map((f) => [f.key, f]),
  )
  const kept: string[] = []
  const next = rows.value.map((r) => {
    if (r.scope !== 'book') return r
    const same = theirs.get(r.key)
    if (same && same.type !== r.type) {
      kept.push(r.name)
      return r
    }
    return { ...r, scope: 'series' as const }
  })
  if (!(await save(next))) return
  const n = own.value.length
  announce.value = kept.length
    ? t('fields.notShared', { names: kept.join(', ') }, kept.length)
    : t('fields.shared', { n }, n)
  if (kept.length) error.value = announce.value
}

// Filled by Shiro: the writer's question becomes an analyzer that fills the field.
const asking = ref<string | null>(null)
const question = ref('')
function askFill(r: SceneFieldDef) {
  asking.value = asking.value === r.key ? null : r.key
  question.value = ''
}
async function fill(i: number) {
  const r = rows.value[i]!
  const q = question.value.trim()
  if (!q) return
  const src = filledBySource(r, q)
  try {
    await actions.saveCustom(r.scope === 'series' ? 'series' : 'project', src.file, src.text)
  } catch {
    error.value = t('values.failed')
    return
  }
  if (await save(patch(i, { filledBy: src.id }))) {
    asking.value = null
    announce.value = t('fields.filledOn', { name: r.name })
  }
}
async function stopFill(i: number) {
  const r = rows.value[i]!
  const a = actions.all.find((x) => x.id === r.filledBy)
  if (!(await save(patch(i, { filledBy: undefined })))) return
  // Only the analyzer "Filled by Shiro" made goes; one the writer named by hand stays.
  if (a && a.id === filledById(r.key)) await actions.removeCustom(a)
  announce.value = t('fields.filledOff', { name: r.name })
}

const adding = ref({
  name: '',
  type: 'text' as SceneFieldType,
  thisBook: false,
  group: '',
  help: '',
})
const addGroupId = computed(
  () =>
    (layout.value.groups.some((g) => g.id === adding.value.group) && adding.value.group) ||
    layout.value.groups[layout.value.groups.length - 1]!.id,
)
/** A new field goes in the category asked for, at its end. */
async function placeNew(key: string, groupId: string) {
  await nextTick()
  const id = fieldDetail(key)
  const next = copy()
  for (const g of next.groups) g.fields = g.fields.filter((f) => f !== id)
  next.groups.find((g) => g.id === groupId)?.fields.push(id)
  await saveLayout(next)
}
async function add() {
  const name = adding.value.name.trim()
  if (!name) return
  if (taken(name)) {
    error.value = t('values.taken', { name })
    return
  }
  const v = workspace.vault
  // A new key never takes one a scene already uses for something else.
  const used = new Set<string>(rows.value.map((r) => r.key))
  for (const n of v?.documents() ?? []) for (const k of Object.keys(n.meta)) used.add(k)
  const type = adding.value.type
  const groupId = addGroupId.value
  const def: SceneFieldDef = {
    key: fieldKey(name, used),
    name,
    type,
    ...(hasOptions(type) ? { options: [] } : {}),
    ...(type === 'rating' ? { card: true } : {}),
    ...helpOf(adding.value.help),
    // In a series, a new field goes to the series unless This book only is ticked (4.3).
    ...(inSeries.value ? { scope: 'series' as const } : {}),
    ...(inSeries.value && adding.value.thisBook ? { books: [book.value] } : {}),
  }
  if (await save([...rows.value, def])) {
    await placeNew(def.key, groupId)
    adding.value = { name: '', type, thisBook: false, group: groupId, help: '' }
    announce.value = t('fields.added', { name })
    picked.value = { kind: 'detail', id: fieldDetail(def.key) }
  }
}

// Fields plugins offer (docs/analysis 20.1): added as the project's own, under the plugin's key,
// so the writer can rename, move and delete them like any other.
const pluginStory = usePluginStoryStore()
const offered = computed(() =>
  pluginStory.fieldTypes.filter((o) => !rows.value.some((r) => r.key === o.field.key)),
)
async function addOffered(o: (typeof offered.value)[number]) {
  const name = taken(o.field.name) ? `${o.field.name} (${o.plugin.name})` : o.field.name
  const def: SceneFieldDef = {
    ...o.field,
    name,
    ...(inSeries.value ? { scope: 'series' as const } : {}),
  }
  if (await save([...rows.value, def])) {
    await placeNew(def.key, addGroupId.value)
    announce.value = t('fields.added', { name })
  }
}

// Deleting a field or a choice some scenes have asks first: their values go.
const confirming = ref<{
  title: string
  text: string
  action?: string
  danger?: boolean
  run: () => Promise<boolean>
} | null>(null)
const confirmOpen = computed({
  get: () => !!confirming.value,
  set: (o) => {
    if (!o) confirming.value = null
  },
})
async function confirm() {
  if (confirming.value && (await confirming.value.run())) confirming.value = null
}

function askRemove(i: number) {
  const v = workspace.vault
  const r = rows.value[i]!
  const go = async () => {
    const ok = await save(
      rows.value.filter((_, j) => j !== i),
      { removed: [r.key] },
    )
    if (ok) announce.value = t('values.deleted', { name: r.name })
    return ok
  }
  const n = v ? fieldUse(v, r.key) : 0
  if (!n) return void go()
  confirming.value = {
    title: t('values.deleteTitle', { name: r.name }),
    text: t('fields.deleteText', { n, name: r.name }, n),
    run: go,
  }
}

// ---------------------------------------------------------------- type

/**
 * A new type converts the values it can (a text's values become a list's choices, a list's one
 * becomes tags…). When some files have a value it asks first, and says how many would be lost.
 */
function askRetype(id: string, to: SceneFieldType) {
  const i = indexOf(id)
  const r = rows.value[i]
  const v = workspace.vault
  if (!r || !v || to === r.type) return
  const plan = retypePlan(v, r, to)
  const next: SceneFieldDef = { ...r, type: to }
  delete next.default
  if (hasOptions(to)) next.options = plan.options
  else {
    delete next.options
    delete next.colors
  }
  if (to !== 'entry' && to !== 'entries') delete next.kinds
  const go = async () => {
    const ok = await save(
      rows.value.map((x, j) => (j === i ? next : x)),
      { retyped: { [r.key]: r } },
    )
    if (ok) announce.value = t('fields.retyped', { name: r.name, type: t(`fields.types.${to}`) })
    return ok
  }
  if (!plan.count) return void go()
  const type = t(`fields.types.${to}`)
  confirming.value = {
    title: t('fields.retypeTitle', { name: r.name, type }),
    text: plan.lost
      ? t('fields.retypeLost', { n: plan.count, lost: plan.lost, type }, plan.count)
      : t('fields.retypeKept', { n: plan.count, type }, plan.count),
    action: t('fields.retypeAction'),
    danger: plan.lost > 0,
    run: go,
  }
}

// ---------------------------------------------------------------- default value

/** Shiro's details a new scene can start with something in. */
const BUILTIN_DEFAULTS = ['status', 'label', 'keywords', 'inBook']
const NO_DEFAULT: SceneFieldType[] = ['entry', 'entries', 'shift']
const hasDefault = (id: string) =>
  defOf(id) ? !NO_DEFAULT.includes(defOf(id)!.type) : BUILTIN_DEFAULTS.includes(id)
const ratings = Array.from({ length: RATING_MAX }, (_, i) => i + 1)

/** A detail's default as the controls show it. */
function defaultOf(id: string): unknown {
  const d = defOf(id)
  if (d) return d.default
  const b = layout.value.defaults
  if (id === 'status') return b.status ?? optionRowsOf('status')?.[0]?.name
  if (id === 'label') return b.label
  if (id === 'keywords') return b.keywords
  if (id === 'inBook') return b.inBook !== false
  return undefined
}
const defaultList = (id: string) => {
  const x = defaultOf(id)
  return Array.isArray(x) ? x.map(String) : []
}
async function setDefault(id: string, value: unknown) {
  const d = defOf(id)
  if (d) {
    const v = readValue(d, value)
    const next: SceneFieldDef = { ...d }
    if (v === null || (d.type === 'checkbox' && v === false)) delete next.default
    else next.default = v
    await save(rows.value.map((x) => (x.key === d.key ? next : x)))
    return
  }
  const next = copy()
  const b = { ...next.defaults }
  if (id === 'inBook') {
    if (value) delete b.inBook
    else b.inBook = false
  } else if (id === 'keywords') {
    const list = Array.isArray(value) ? value.map(String).filter(Boolean) : []
    if (list.length) b.keywords = list
    else delete b.keywords
  } else if (id === 'status' || id === 'label') {
    const s = typeof value === 'string' ? value : ''
    // The first status is what a scene starts with anyway.
    if (!s || (id === 'status' && s === optionRowsOf('status')?.[0]?.name)) delete b[id]
    else b[id] = s
  }
  next.defaults = b
  await saveLayout(next)
}
function toggleDefault(id: string, name: string) {
  const cur = defaultList(id)
  void setDefault(id, cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name])
}

// ---------------------------------------------------------------- options

/** A detail's options, for a list or tags: the book's choices, statuses, labels or keywords. */
function optionRowsOf(id: string): OptionRow[] | null {
  void workspace.version
  const p = workspace.vault?.project
  if (!p) return null
  if (id === 'status') return statusesFor(p).map((name) => ({ name }))
  if (id === 'label') return workspace.labels.map((l) => ({ name: l.name, color: l.color }))
  if (id === 'keywords') return keywordsFor(p)
  const d = defOf(id)
  if (!d || !hasOptions(d.type)) return null
  return (d.options ?? []).map((name) =>
    d.colors?.[name] ? { name, color: d.colors[name] } : { name },
  )
}
function countsOf(id: string): Map<string, number> {
  void workspace.version
  const v = workspace.vault
  if (!v) return new Map()
  if (id === 'status' || id === 'label') return valueUse(v, id)
  if (id === 'keywords') return keywordUse(v)
  const d = defOf(id)
  return d ? optionUse(v, d.key) : new Map()
}
const coloursOf = (id: string) =>
  id === 'status' ? 'none' : id === 'label' || id === 'keywords' ? 'always' : 'optional'

/** A default that named a renamed option follows it; one that named a deleted option goes. */
function movedDefault(value: unknown, moved: ValueMoves): unknown {
  const one = (x: string) => (x in moved ? moved[x] : x)
  if (Array.isArray(value)) {
    const out = value.map((x) => one(String(x))).filter((x): x is string => !!x)
    return out.length ? out : undefined
  }
  return typeof value === 'string' ? (one(value) ?? undefined) : value
}

const board = useBoardStore()
function saverOf(id: string) {
  return async (next: OptionRow[], moved: ValueMoves) => {
    if (isBuiltinDetail(id)) return saveValues(id as 'status' | 'label' | 'keywords', next, moved)
    const d = defOf(id)
    if (!d) return false
    const colors = Object.fromEntries(next.filter((o) => o.color).map((o) => [o.name, o.color!]))
    const def: SceneFieldDef = { ...d, options: next.map((o) => o.name) }
    if (Object.keys(colors).length) def.colors = colors
    else delete def.colors
    const dv = movedDefault(d.default, moved)
    if (dv === undefined) delete def.default
    else def.default = dv as SceneFieldDef['default']
    return save(
      rows.value.map((x) => (x.key === d.key ? def : x)),
      Object.keys(moved).length ? { options: { [d.key]: moved } } : {},
    )
  }
}
/** Statuses, labels or keywords: every scene using one follows it, as on the Board. */
async function saveValues(
  kind: 'status' | 'label' | 'keywords',
  next: OptionRow[],
  moved: ValueMoves,
) {
  let changed = 0
  const ok = await run(async () => {
    const v = workspace.vault!
    const coloured = next.map((r) => ({ name: r.name, color: r.color ?? 'slate' }))
    changed =
      kind === 'keywords'
        ? await saveKeywords(v, coloured, moved)
        : kind === 'label'
          ? await saveLabels(v, coloured, moved)
          : await saveStatuses(
              v,
              next.map((r) => r.name),
              moved,
            )
    if (Object.keys(moved).length) {
      board.filter = moveInFilter(board.filter, kind === 'keywords' ? 'keyword' : kind, moved)
      board.collections = await v.readCollections()
      const d = layout.value.defaults[kind]
      if (d !== undefined) {
        const l = copy()
        const nd = movedDefault(d, moved)
        if (nd === undefined) delete l.defaults[kind]
        else (l.defaults as Record<string, unknown>)[kind] = nd
        await details.saveLayout(l)
      }
    }
    workspace.touch()
  })
  if (ok)
    announce.value = changed ? t('values.updated', { n: changed }, changed) : t('values.saved')
  return ok
}

// ---------------------------------------------------------------- on the board

/** Whether a detail can show on Board cards: the book's own, and those of Shiro's cards show. */
const cardable = (id: string) => !!defOf(id) || (CARD_DETAILS as readonly string[]).includes(id)
const onBoard = (id: string) => {
  const d = defOf(id)
  return d ? !!d.card : !layout.value.offCards.includes(id)
}
async function setOnBoard(id: string, on: boolean) {
  const d = defOf(id)
  if (d) {
    await save(rows.value.map((x) => (x.key === d.key ? { ...x, card: on || undefined } : x)))
    return
  }
  const next = copy()
  next.offCards = on ? next.offCards.filter((x) => x !== id) : [...new Set([...next.offCards, id])]
  await saveLayout(next)
}
</script>

<template>
  <div class="fields-editor" data-values="field">
    <p class="hint">{{ t('fields.hint') }}</p>
    <p v-if="inSeries && own.length" class="share">
      <span>{{ t('fields.ownHint', { n: own.length }, own.length) }}</span>
      <button type="button" class="shiro-button" :disabled="busy" @click="share">
        {{ t('fields.share') }}
      </button>
    </p>
    <div class="panes">
      <!-- The categories and their details -->
      <div ref="listEl" class="list" :aria-label="t('fields.list')" role="group">
        <p :id="`${uid}-drag`" class="sr-only">{{ t('fields.drag') }}</p>
        <section
          v-for="g in layout.groups"
          :key="g.id"
          class="cat"
          :data-group="g.id"
          :aria-label="groupName(g)"
        >
          <div
            class="item head"
            :class="{
              on: shownPick.kind === 'group' && shownPick.id === g.id,
              over: over === g.id,
            }"
            @dragover="dragOver($event, g.id, true)"
            @drop.prevent="drop(g.id, true)"
          >
            <span
              class="grip"
              draggable="true"
              :title="t('fields.drag')"
              aria-hidden="true"
              @dragstart="dragStart($event, 'group', g.id)"
              @dragend="dragEnd"
              ><GripVertical :size="14" :stroke-width="1.8"
            /></span>
            <button
              type="button"
              class="pick"
              :aria-pressed="shownPick.kind === 'group' && shownPick.id === g.id"
              :aria-describedby="`${uid}-drag`"
              @click="pick({ kind: 'group', id: g.id })"
              @keydown="onRowKey($event, 'group', g.id)"
            >
              <span class="name">{{ groupName(g) }}</span>
            </button>
          </div>
          <ol class="details">
            <li
              v-for="id in g.fields"
              :key="id"
              class="item"
              :class="{
                on: shownPick.kind === 'detail' && shownPick.id === id,
                over: over === id,
                hidden: isHidden(id),
              }"
              :data-detail="id"
              :data-field="defOf(id)?.key"
              @dragover="dragOver($event, id, false)"
              @drop.prevent="drop(id, false)"
            >
              <span
                class="grip"
                draggable="true"
                :title="t('fields.drag')"
                aria-hidden="true"
                @dragstart="dragStart($event, 'detail', id)"
                @dragend="dragEnd"
                ><GripVertical :size="14" :stroke-width="1.8"
              /></span>
              <button
                type="button"
                class="pick"
                :aria-pressed="shownPick.kind === 'detail' && shownPick.id === id"
                :aria-describedby="`${uid}-drag`"
                @click="pick({ kind: 'detail', id })"
                @keydown="onRowKey($event, 'detail', id)"
              >
                <component
                  :is="iconOf(id)"
                  class="ico"
                  :size="16"
                  :stroke-width="1.7"
                  aria-hidden="true"
                />
                <span class="name">{{ nameOf(id) }}</span>
                <EyeOff
                  v-if="isHidden(id)"
                  class="flag"
                  :size="14"
                  :stroke-width="1.8"
                  :aria-label="t('fields.hidden')"
                />
                <AiMark
                  v-else-if="defOf(id)?.filledBy && !ai.toolsOff"
                  class="flag ai"
                  :size="14"
                  :stroke-width="1.8"
                  :aria-label="t('fields.filledBy')"
                />
                <span class="type">{{ typeOf(id) }}</span>
              </button>
              <button
                v-if="syncKeyOf(id)"
                type="button"
                class="sync-toggle"
                :class="{ on: syncedInBook(syncKeyOf(id)!) }"
                :aria-pressed="syncedInBook(syncKeyOf(id)!)"
                :aria-label="
                  syncedInBook(syncKeyOf(id)!) ? t('fields.synced') : t('fields.unsynced')
                "
                :disabled="busy"
                :data-testid="`sync-book-${syncKeyOf(id)}`"
                :data-sync="syncKeyOf(id)"
                :aria-describedby="
                  tip.anchor.value?.dataset.sync === syncKeyOf(id) ? tip.id : undefined
                "
                v-on="tip.on"
                @click="toggleSync(syncKeyOf(id)!)"
              >
                <component
                  :is="syncedInBook(syncKeyOf(id)!) ? RefreshCw : RefreshCwOff"
                  :size="14"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
              </button>
              <span v-else class="sync-gap" aria-hidden="true" />
            </li>
          </ol>
        </section>
        <div class="list-actions">
          <button
            type="button"
            class="shiro-button quiet"
            :aria-pressed="shownPick.kind === 'new'"
            :disabled="busy"
            @click="pick({ kind: 'new' }, true)"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('fields.new') }}
          </button>
          <button type="button" class="shiro-button quiet" :disabled="busy" @click="addGroup">
            <FolderPlus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              t('fields.newCategory')
            }}
          </button>
        </div>
      </div>

      <!-- The settings of what is chosen -->
      <div class="settings">
        <!-- A new field -->
        <template v-if="shownPick.kind === 'new'">
          <form class="stack" data-testid="new-field" @submit.prevent="add">
            <label class="lbl" :for="`${uid}-name`">{{ t('fields.new') }}</label>
            <input
              :id="`${uid}-name`"
              v-model="adding.name"
              class="shiro-input"
              :aria-label="t('fields.new')"
              :disabled="busy"
            />
            <div class="pair">
              <div class="stack">
                <span class="lbl">{{ t('fields.type') }}</span>
                <ShiroSelect v-model="adding.type" :aria-label="t('fields.type')" :disabled="busy">
                  <option v-for="ft in SCENE_FIELD_TYPES" :key="ft" :value="ft">
                    {{ t(`fields.types.${ft}`) }}
                  </option>
                </ShiroSelect>
              </div>
              <div class="stack">
                <span class="lbl">{{ t('fields.category') }}</span>
                <ShiroSelect
                  :model-value="addGroupId"
                  :aria-label="t('fields.category')"
                  :disabled="busy"
                  @update:model-value="adding.group = String($event)"
                >
                  <option v-for="g in layout.groups" :key="g.id" :value="g.id">
                    {{ groupName(g) }}
                  </option>
                </ShiroSelect>
              </div>
            </div>
            <label class="lbl" :for="`${uid}-new-help`">{{ t('fields.help') }}</label>
            <textarea
              :id="`${uid}-new-help`"
              v-model="adding.help"
              class="shiro-input help-input"
              rows="2"
              :maxlength="HELP_MAX"
              :placeholder="t('fields.helpPlaceholder')"
              :disabled="busy"
              data-testid="new-field-help"
              @keydown.enter.exact.prevent
            />
            <p class="note">{{ t('fields.helpHint') }}</p>
            <label v-if="inSeries" class="check">
              <input v-model="adding.thisBook" type="checkbox" :disabled="busy" />
              <span>{{ t('fields.thisBookOnly') }}</span>
            </label>
            <div class="end">
              <button
                type="submit"
                class="shiro-button primary"
                :disabled="!adding.name.trim() || busy"
              >
                <Plus :size="14" aria-hidden="true" />{{ t('fields.add') }}
              </button>
            </div>
          </form>
          <section
            v-if="offered.length"
            class="offered"
            data-testid="plugin-fields"
            :aria-label="t('fields.fromPlugins')"
          >
            <h4>{{ t('fields.fromPlugins') }}</h4>
            <div v-for="o in offered" :key="o.plugin.id + o.field.key" class="offer">
              <span class="name">{{ o.field.name }}</span>
              <span class="type">{{ t(`fields.types.${o.field.type}`) }}</span>
              <span class="type">{{ t('fields.fromPlugin', { name: o.plugin.name }) }}</span>
              <button type="button" class="shiro-button" :disabled="busy" @click="addOffered(o)">
                <Plus :size="14" aria-hidden="true" />{{
                  t('fields.addNamed', { name: o.field.name })
                }}
              </button>
            </div>
          </section>
        </template>

        <!-- A category -->
        <div
          v-else-if="shownPick.kind === 'group' && pickedGroup"
          :key="`g-${pickedGroup.id}`"
          class="stack"
          :aria-label="t('fields.settingsOf', { name: groupName(pickedGroup) })"
          role="group"
        >
          <label class="lbl" :for="`${uid}-name`">{{ t('fields.categoryName') }}</label>
          <input
            :id="`${uid}-name`"
            class="shiro-input"
            :value="groupName(pickedGroup)"
            :aria-label="t('fields.categoryName')"
            :disabled="busy"
            @change="renameGroup(pickedGroup.id, $event)"
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          />
          <button
            v-if="pickedGroup.name && ['organise', 'story', 'writing'].includes(pickedGroup.id)"
            type="button"
            class="link"
            @click="resetGroupName(pickedGroup.id)"
          >
            {{ t('fields.resetName') }}
          </button>
          <div class="end">
            <button
              type="button"
              class="shiro-button danger"
              :disabled="busy || !!pickedGroup.fields.length || layout.groups.length < 2"
              :aria-describedby="pickedGroup.fields.length ? `${uid}-not-empty` : undefined"
              @click="removeGroup(pickedGroup.id)"
            >
              <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('fields.deleteCategory')
              }}
            </button>
          </div>
          <p v-if="pickedGroup.fields.length" :id="`${uid}-not-empty`" class="note">
            {{ t('fields.notEmpty') }}
          </p>
        </div>

        <!-- One of Shiro's details or the project's fields: name, type and category, the default a
             new scene takes, the options of a list or tags, then switches. -->
        <div
          v-else-if="shownPick.kind === 'detail'"
          :key="`d-${shownPick.id}`"
          class="stack"
          :data-field-settings="defOf(shownPick.id)?.key ?? shownPick.id"
          :aria-label="t('fields.settingsOf', { name: nameOf(shownPick.id) })"
          role="group"
        >
          <label class="lbl" :for="`${uid}-name`">{{
            t('values.rename', { name: nameOf(shownPick.id) })
          }}</label>
          <input
            :id="`${uid}-name`"
            class="shiro-input"
            :value="nameOf(shownPick.id)"
            :aria-label="t('values.rename', { name: nameOf(shownPick.id) })"
            :disabled="busy"
            @change="rename(shownPick.id, $event)"
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          />
          <p v-if="isBuiltinDetail(shownPick.id) && layout.names[shownPick.id]" class="note">
            {{ t('fields.builtinAs', { name: details.builtinName(shownPick.id) }) }}
            <button type="button" class="link" @click="resetName(shownPick.id)">
              {{ t('fields.resetName') }}
            </button>
          </p>

          <!-- What it is for: shown by its name and question mark in a scene's details. Shiro's own
               properties keep Shiro's words; only the writer's take help they write. -->
          <div v-if="isBuiltinDetail(shownPick.id)" class="stack" data-testid="field-help">
            <span class="lbl">{{ t('fields.help') }}</span>
            <p class="builtin-help" data-testid="builtin-help">
              {{ details.builtinHelp(shownPick.id) }}
            </p>
            <p class="note">{{ t('fields.helpBuiltin') }}</p>
          </div>
          <div v-else class="stack" data-testid="field-help">
            <label class="lbl" :for="`${uid}-help`">{{ t('fields.help') }}</label>
            <textarea
              :id="`${uid}-help`"
              :key="`${shownPick.id}-${helpText(shownPick.id)}`"
              class="shiro-input help-input"
              rows="2"
              :maxlength="HELP_MAX"
              :value="helpText(shownPick.id)"
              :placeholder="t('fields.helpPlaceholder')"
              :disabled="busy"
              @change="setHelp(shownPick.id, $event)"
              @keydown.enter.exact.prevent="($event.target as HTMLTextAreaElement).blur()"
            />
            <p class="note">{{ t('fields.helpHint') }}</p>
          </div>

          <div class="pair">
            <div class="stack">
              <span :id="`${uid}-type`" class="lbl">{{ t('fields.type') }}</span>
              <ShiroSelect
                v-if="pickedDef"
                :model-value="pickedDef.type"
                :aria-labelledby="`${uid}-type`"
                :aria-label="t('fields.type')"
                :disabled="busy"
                data-testid="field-type"
                @update:model-value="askRetype(shownPick.id, $event as SceneFieldType)"
              >
                <option v-for="ft in SCENE_FIELD_TYPES" :key="ft" :value="ft">
                  {{ t(`fields.types.${ft}`) }}
                </option>
              </ShiroSelect>
              <p v-else class="type-lock" :aria-labelledby="`${uid}-type`" data-testid="field-type">
                <Lock :size="12" :stroke-width="1.8" aria-hidden="true" />
                <span>{{ typeOf(shownPick.id) }}</span>
              </p>
            </div>
            <div class="stack">
              <span class="lbl">{{ t('fields.category') }}</span>
              <ShiroSelect
                :model-value="groupOf(shownPick.id)?.id ?? ''"
                :aria-label="t('fields.category')"
                :disabled="busy"
                @update:model-value="place(shownPick.id, String($event))"
              >
                <option v-for="g in layout.groups" :key="g.id" :value="g.id">
                  {{ groupName(g) }}
                </option>
              </ShiroSelect>
            </div>
          </div>
          <p v-if="isBuiltinDetail(shownPick.id)" class="note">
            {{ t('fields.builtinType') }}
          </p>

          <!-- What a new scene starts with -->
          <div v-if="hasDefault(shownPick.id)" class="stack" data-testid="field-default">
            <template v-for="ty in [typeIdOf(shownPick.id)]" :key="ty">
              <div v-if="ty === 'checkbox'" class="sw-row">
                <span :id="`${uid}-default`">{{ t('fields.defaultOn') }}</span>
                <button
                  type="button"
                  role="switch"
                  class="switch"
                  :aria-checked="defaultOf(shownPick.id) === true"
                  :aria-labelledby="`${uid}-default`"
                  :disabled="busy"
                  @click="setDefault(shownPick.id, defaultOf(shownPick.id) !== true)"
                />
              </div>
              <template v-else>
                <span :id="`${uid}-default`" class="lbl">{{ t('fields.default') }}</span>
                <ShiroSelect
                  v-if="ty === 'list'"
                  :model-value="String(defaultOf(shownPick.id) ?? '')"
                  :aria-labelledby="`${uid}-default`"
                  :aria-label="t('fields.default')"
                  :disabled="busy"
                  @update:model-value="setDefault(shownPick.id, $event)"
                >
                  <option v-if="shownPick.id !== 'status'" value="">
                    {{ t('fields.noDefault') }}
                  </option>
                  <option
                    v-for="o in optionRowsOf(shownPick.id) ?? []"
                    :key="o.name"
                    :value="o.name"
                  >
                    {{ o.name }}
                  </option>
                </ShiroSelect>
                <div
                  v-else-if="ty === 'tags'"
                  class="default-tags"
                  role="group"
                  :aria-labelledby="`${uid}-default`"
                >
                  <button
                    v-for="o in optionRowsOf(shownPick.id) ?? []"
                    :key="o.name"
                    type="button"
                    class="tag-toggle"
                    :aria-pressed="defaultList(shownPick.id).includes(o.name)"
                    :style="o.color ? { '--tone': `var(--label-${o.color})` } : undefined"
                    :disabled="busy"
                    @click="toggleDefault(shownPick.id, o.name)"
                  >
                    {{ o.name }}
                  </button>
                  <span v-if="!optionRowsOf(shownPick.id)?.length" class="note">{{
                    t('fields.defaultNeedsOptions')
                  }}</span>
                </div>
                <ShiroSelect
                  v-else-if="ty === 'rating'"
                  :model-value="String(defaultOf(shownPick.id) ?? '')"
                  :aria-labelledby="`${uid}-default`"
                  :aria-label="t('fields.default')"
                  :disabled="busy"
                  @update:model-value="setDefault(shownPick.id, $event)"
                >
                  <option value="">{{ t('fields.noDefault') }}</option>
                  <option v-for="r in ratings" :key="r" :value="String(r)">
                    {{ t('fields.ratingValue', { n: r, max: RATING_MAX }) }}
                  </option>
                </ShiroSelect>
                <input
                  v-else
                  :key="`${shownPick.id}-${String(defaultOf(shownPick.id) ?? '')}`"
                  class="shiro-input"
                  :type="ty === 'number' ? 'number' : ty === 'date' ? 'date' : 'text'"
                  :value="defaultOf(shownPick.id) ?? ''"
                  :aria-labelledby="`${uid}-default`"
                  :placeholder="t('fields.noDefault')"
                  :disabled="busy"
                  @change="setDefault(shownPick.id, ($event.target as HTMLInputElement).value)"
                  @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                />
              </template>
              <p class="note">{{ t('fields.defaultHint') }}</p>
            </template>
          </div>

          <!-- The options of a list or tags -->
          <div v-if="optionRowsOf(shownPick.id)" class="stack">
            <span class="lbl">{{ t('fields.options') }}</span>
            <OptionsEditor
              :rows="optionRowsOf(shownPick.id)!"
              :counts="countsOf(shownPick.id)"
              :colours="coloursOf(shownPick.id)"
              :of="nameOf(shownPick.id)"
              :minimum="shownPick.id === 'status' ? 1 : 0"
              :busy="busy"
              :save="saverOf(shownPick.id)"
            />
          </div>

          <div class="switches">
            <div v-if="cardable(shownPick.id)" class="sw-row">
              <span :id="`${uid}-board`" class="sw-text">
                <span>{{ t('fields.onBoard') }}</span>
                <span class="note">{{ t('fields.onBoardHint') }}</span>
              </span>
              <button
                type="button"
                role="switch"
                class="switch"
                :aria-checked="onBoard(shownPick.id)"
                :aria-labelledby="`${uid}-board`"
                :disabled="busy"
                data-testid="field-on-board"
                @click="setOnBoard(shownPick.id, !onBoard(shownPick.id))"
              />
            </div>
            <div v-if="isBuiltinDetail(shownPick.id)" class="sw-row">
              <span :id="`${uid}-shown`" class="sw-text">{{ t('fields.inDetails') }}</span>
              <button
                type="button"
                role="switch"
                class="switch"
                :aria-checked="!isHidden(shownPick.id)"
                :aria-labelledby="`${uid}-shown`"
                :disabled="busy"
                data-testid="field-in-details"
                @click="setHidden(shownPick.id, !isHidden(shownPick.id))"
              />
            </div>
            <template v-if="pickedDef">
              <div v-if="inSeries && pickedDef.scope === 'series'" class="sw-row">
                <span :id="`${uid}-book`" class="sw-text">{{ t('fields.thisBookOnly') }}</span>
                <button
                  type="button"
                  role="switch"
                  class="switch"
                  :aria-checked="!!pickedDef.books?.length"
                  :aria-labelledby="`${uid}-book`"
                  :aria-label="t('fields.thisBookOnlyOf', { name: pickedDef.name })"
                  :disabled="busy"
                  @click="onThisBook(indexOf(shownPick.id), !pickedDef.books?.length)"
                />
              </div>
              <p v-else-if="inSeries" class="note">{{ t('fields.ownBook') }}</p>
            </template>
          </div>

          <template v-if="pickedDef">
            <template v-for="r in [pickedDef]" :key="r.key">
              <div class="fill-row">
                <button
                  type="button"
                  class="shiro-button quiet fill"
                  :class="{ on: !!r.filledBy }"
                  :aria-expanded="r.filledBy ? undefined : asking === r.key"
                  :aria-label="
                    r.filledBy
                      ? t('fields.filledStop', { name: r.name })
                      : t('fields.filledOf', { name: r.name })
                  "
                  :disabled="busy"
                  @click="r.filledBy ? stopFill(indexOf(shownPick.id)) : askFill(r)"
                >
                  <AiMark :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                    r.filledBy
                      ? t('fields.filledStop', { name: r.name })
                      : t('fields.filledOf', { name: r.name })
                  }}
                </button>
              </div>
              <p v-if="r.filledBy" class="note ai">{{ t('fields.filledBy') }}</p>
              <form
                v-if="asking === r.key && !r.filledBy"
                class="stack ask"
                @submit.prevent="fill(indexOf(shownPick.id))"
              >
                <label class="lbl" :for="`ask-${r.key}`">{{
                  t('fields.question', { name: r.name })
                }}</label>
                <textarea
                  :id="`ask-${r.key}`"
                  v-model="question"
                  class="shiro-input"
                  rows="2"
                  :placeholder="t('fields.questionHint')"
                  :disabled="busy"
                  @keydown.escape.stop="asking = null"
                />
                <div class="end">
                  <button type="button" class="shiro-button" @click="asking = null">
                    {{ t('scene.cancel') }}
                  </button>
                  <button
                    type="submit"
                    class="shiro-button primary"
                    :disabled="!question.trim() || busy"
                  >
                    {{ t('fields.filledSave') }}
                  </button>
                </div>
              </form>

              <div class="end">
                <button
                  type="button"
                  class="shiro-button danger"
                  :aria-label="t('values.remove', { name: r.name })"
                  :disabled="busy"
                  @click="askRemove(indexOf(shownPick.id))"
                >
                  <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                    t('values.delete')
                  }}
                </button>
              </div>
            </template>
          </template>
        </div>
      </div>
    </div>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
    <div class="sr-only" aria-live="polite">{{ announce }}</div>

    <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="tipLabel" />
    <ConfirmDialog
      v-model:open="confirmOpen"
      :title="confirming?.title ?? ''"
      :message="confirming?.text"
      :action="confirming?.action ?? t('values.delete')"
      :danger="confirming?.danger ?? true"
      stay
      :busy="busy"
      :error="error"
      @confirm="confirm"
    />
  </div>
</template>

<style scoped>
.type-lock {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  margin: 0;
  padding: 0 12px;
  border-radius: var(--radius-md);
  background: var(--paper-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.switches {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-1);
}
.sw-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink);
}
.sw-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.default-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.tag-toggle {
  padding: 2px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--paper-sunken);
  font: var(--type-ui-body);
  line-height: 20px;
  color: var(--ink-muted);
}
.tag-toggle[aria-pressed='true'] {
  background: color-mix(in srgb, var(--tone, var(--ink-faint)) 20%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone, var(--ink)) 45%, transparent);
  color: var(--ink);
}
.hint {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.share {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* The list beside the settings; one column on a narrow window. */
.panes {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  gap: var(--space-4);
  min-height: 360px;
}
@media (max-width: 640px) {
  .panes {
    grid-template-columns: minmax(0, 1fr);
  }
}
.list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: min(60 * var(--vh), 520px);
  overflow-y: auto;
  padding-right: var(--space-1);
}
.cat {
  display: flex;
  flex-direction: column;
}
.details {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}
.item {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 32px;
  border-radius: var(--radius-sm);
}
.item:hover {
  background: var(--hover);
}
.item.on {
  background: var(--selected, var(--hover));
}
.item.over {
  box-shadow: inset 0 2px 0 var(--line-strong);
}
.grip {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 20px;
  height: 28px;
  color: var(--ink-faint);
  cursor: grab;
  opacity: 0;
}
.item:hover .grip,
.item.on .grip,
.item:focus-within .grip {
  opacity: 1;
}
@media (hover: none) {
  .grip {
    opacity: 1;
  }
}
.pick {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 var(--space-2) 0 2px;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.head .pick {
  color: var(--ink-muted);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.pick .ico {
  flex: none;
  color: var(--ink-muted);
}
.pick .name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.item.hidden .name {
  color: var(--ink-faint);
}
.flag {
  flex: none;
  color: var(--ink-faint);
}
.flag.ai {
  color: var(--ai);
}
.type {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.sync-toggle {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  margin-right: 4px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
  cursor: pointer;
}
.sync-gap {
  flex: none;
  width: 26px;
  margin-right: 4px;
}
.sync-toggle.on {
  color: var(--ai);
}
.sync-toggle:hover {
  background: var(--hover);
}
.sync-toggle:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.list-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  padding-top: var(--space-2);
}
.settings {
  min-width: 0;
  padding-left: var(--space-4);
  border-left: 1px solid var(--line);
}
@media (max-width: 640px) {
  .settings {
    padding: var(--space-3) 0 0;
    border-left: 0;
  }
}
.stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-2);
}
.lbl {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.builtin-help {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.help-input {
  resize: vertical;
  min-height: 56px;
  font: var(--type-ui-body);
}
.note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.note.ai {
  color: var(--ai);
}
.check {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-body);
  color: var(--ink);
}
.link {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-decoration: underline;
}
.link:hover {
  color: var(--ink);
}
.end {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-1);
}
.fill.on {
  color: var(--ai);
}
.choice-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.choice {
  display: inline-flex;
  align-items: center;
}
.small {
  width: 120px;
  height: 28px;
  font: var(--type-ui-meta);
}
.offered {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: var(--space-4);
  padding-top: var(--space-3);
}
.offered h4 {
  margin: 0;
  color: var(--ink-muted);
}
.offer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.offer .name {
  flex: 1;
  font: var(--type-ui-body);
  color: var(--ink);
}
.err {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
