<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { langOf } from '@shiro/core'
import { proposeEntry, type EntryStartProposal, type EntryStartRequest } from '@shiro/ai'
import {
  addTemplateProperties,
  archetypeSuggestions,
  bookOf,
  bookVariables,
  customKindOf,
  entryFromTemplate,
  kindFields,
  relationAnswer,
  templateDefaultsOf,
  typeOf,
  withBase,
  type AvailableTemplate,
  type Entry,
  type EntryTemplate,
} from '@shiro/core'
import {
  ChevronDown,
  ChevronRight,
  ImagePlus,
  LayoutTemplate,
  Search,
  UserRound,
} from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'
import ModelNote from '../shell/ModelNote.vue'
import { useAiStore } from '../../stores/ai'
import { useTemplateQuestionsStore } from '../../stores/templateQuestions'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import { templateEntryName } from './entryName'

/**
 * A new entry's title page (docs/world, "A new entry"), the same page as New project: the
 * portrait where the heron stands, the name with the caret, and three ways in. Blank keeps the
 * name and opens the entry; From a template picks one of the kind's templates, with the questions
 * it adds; With AI takes the writer's description and proposes a template and the fields it
 * answers, each kept only if the writer leaves it ticked. Under the doors, the book's own parts
 * (Romance lead, Best friend) go straight to their template. A template that says who the entry is
 * to someone (`relation`) asks it with the cast as chips, and writes the relation on the map.
 * Nothing is written until the writer chooses; the entry already exists, under its placeholder
 * name, as New made it.
 */
const props = defineProps<{ entry: Entry }>()
const emit = defineEmits<{ done: []; add: [files: File[]] }>()
const { t, te } = useI18n()
const w = useWorld()
const ai = useAiStore()
const workspace = useWorkspaceStore()
const templateStore = useTemplatesStore()
const questions = useTemplateQuestionsStore()

type Door = 'default' | 'blank' | 'template' | 'ai'
type Step = 'doors' | Exclude<Door, 'blank' | 'default'>

const root = ref<HTMLElement>()
const nameEl = ref<HTMLInputElement>()
const name = ref('')
const step = ref<Step>('doors')
const busy = ref(false)
const error = ref('')
/** Filling in asked for a model and there is none: the note that opens Models. */
const noModel = ref(false)

/** The writer's own kind of the entry, when it has one: its templates are that kind's. */
const own = computed(() => customKindOf(props.entry, workspace.customKinds))
const kindId = computed(() => own.value?.id ?? props.entry.kind)
const kindTitle = computed(() => own.value?.name ?? t(`world.newName.${props.entry.kind}`))
const kindName = computed(() => own.value?.name ?? t(`world.kind.${props.entry.kind}`))
/** A field's name: a typed field's own (it is a property of the book), else the kind's word. */
const fieldLabel = (key: string, name?: string) =>
  name ||
  (te(`world.fields.${key}`)
    ? t(`world.fields.${key}`)
    : key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()))

// ---------------------------------------------------------------- the doors

// The book's default for the kind, or for the entry's role in the cast (docs/templates/README.md,
// “Defaults”), is the first door and the one chosen: a name and Enter makes the entry from it.
// Blank and the others stay beside it.
const castRole = computed(() => workspace.cast.find((m) => m.entry === props.entry.name)?.role)
const groups = computed(() => templateStore.entryGroups(kindId.value, castRole.value))
const byDefault = computed(() => templateStore.defaultEntry(kindId.value, castRole.value))
// With AI off, in the app or in the book, there is no With AI door at all.
const DOORS = computed<Door[]>(() => [
  ...(byDefault.value ? (['default'] as const) : []),
  'blank',
  'template',
  ...(ai.toolsOff ? [] : (['ai'] as const)),
])
const door = ref<Door>(byDefault.value ? 'default' : 'blank')
// The book's own templates are read as the page opens: the default door follows them, unless the
// writer has chosen another.
watch(byDefault, (x, was) => {
  if (x && !was && door.value === 'blank') door.value = 'default'
  else if (!x && door.value === 'default') door.value = 'blank'
})
const doorName = (d: Door) =>
  d === 'default' ? (byDefault.value?.name ?? '') : t(`world.start.doors.${d}`)
const doorHint = (d: Door) =>
  d === 'default' ? t('templates.menu.defaultHint') : t(`world.start.hints.${d}`)

const aiOff = computed(() => ai.toolsOff)
const enabled = (d: Door) => d !== 'ai' || !aiOff.value
function onDoorKey(e: KeyboardEvent) {
  const d =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -1
        : 0
  if (!d) return
  e.preventDefault()
  const on = DOORS.value.filter(enabled)
  door.value = on[(on.indexOf(door.value) + d + on.length) % on.length]!
  void nextTick(() =>
    root.value?.querySelector<HTMLElement>(`[data-door="${door.value}"]`)?.focus(),
  )
}

// ---------------------------------------------------------------- From a template

/** Every template of the kind, for With AI to choose among. */
const templates = computed(() => templateStore.entries.filter((x) => x.entryKind === kindId.value))
type Listed = AvailableTemplate<EntryTemplate>
/** A row of the list: an archetype sits under its base, one step in. */
interface Row {
  t: Listed
  under: boolean
}
/** The templates the book's cast roles use by default (`template_defaults.role`): first. */
const roleIds = computed(() => {
  const p = workspace.vault?.project
  const r = p ? (templateDefaultsOf(p).role ?? {}) : {}
  return new Set(Object.values(r).filter((x): x is string => typeof x === 'string'))
})
/**
 * A group's rows: the default first, then the roles' defaults, then the rest as they come, each
 * base followed by its archetypes ("Romance lead", then "Lead: grumpy"…).
 */
function ordered(list: readonly Listed[]): Row[] {
  const tops = list.filter((x) => !x.base || !list.some((y) => y.id === x.base))
  const rank = (x: Listed) =>
    x.id === groups.value.defaultId ? 0 : roleIds.value.has(x.id) ? 1 : 2
  return tops
    .map((x, i) => ({ x, i }))
    .sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i)
    .flatMap(({ x }) => [
      { t: x, under: false },
      ...list.filter((y) => y.base === x.id).map((y) => ({ t: y, under: true })),
    ])
}
/** The list's search: by name, archetype or description. */
const query = ref('')
function matches(x: Listed) {
  const q = query.value.trim().toLocaleLowerCase()
  return (
    !q ||
    [x.name, x.archetype ?? '', x.description ?? ''].some((s) => s.toLocaleLowerCase().includes(q))
  )
}
const bookRows = computed(() => ordered(groups.value.book).filter((r) => matches(r.t)))
// A search reaches other genres' templates too ("Lead: grumpy" in a thriller): offered first to the
// books of theirs, never out of reach (docs/templates/README.md, “Genres”).
const moreRows = computed(() =>
  ordered([...groups.value.more, ...(query.value.trim() ? groups.value.elsewhere : [])]).filter(
    (r) => matches(r.t),
  ),
)
/**
 * More templates, folded unless This book has none (docs/templates/README.md, “Template menus”), or
 * searched.
 */
const moreOpen = ref(false)
const showMore = computed(() => groups.value.open || moreOpen.value || !!query.value.trim())
/** The rows the list shows, in its order: This book, then More templates when unfolded. */
const shown = computed(() =>
  [...bookRows.value, ...(showMore.value ? moreRows.value : [])].map((r) => r.t),
)
/** How many the list offers, folded or not: those for other genres are not among them. */
const offered = computed(() => groups.value.book.length + groups.value.more.length)
const chosenId = ref('')
const chosen = computed(
  () => shown.value.find((x) => x.id === chosenId.value) ?? shown.value[0] ?? null,
)
/** The one chosen with its base's fields and relation, as Use applies it. */
const chosenFull = computed(() =>
  chosen.value ? withBase(chosen.value, templateStore.entries) : null,
)

/**
 * The book's own parts, under the doors: its templates of the kind that vary no other, each a
 * chip that opens the list on it.
 */
const parts = computed(() =>
  ordered(groups.value.book)
    .filter((r) => !r.under)
    .map((r) => r.t),
)
function openPart(x: Listed) {
  query.value = ''
  chosenId.value = x.id
  door.value = 'template'
  step.value = 'template'
  void nextTick(() => root.value?.querySelector<HTMLElement>(`[data-template="${x.id}"]`)?.focus())
}

// ---------------------------------------------------------------- who they are to the cast

/** The template's relation (`relation`): its question, the cast as chips, and the label. */
const relation = computed(() => chosenFull.value?.relation ?? null)
const relTo = ref<string[]>([])
watch(
  () => chosen.value?.id,
  () => (relTo.value = []),
)
/** Who they can be to: the book's cast, else the World's characters, never the entry itself. */
const people = computed(() => {
  const cast = workspace.cast.map((m) => m.entry).filter((n) => n !== props.entry.name)
  if (cast.length) return cast
  return w.entries.value
    .filter((e) => e.kind === 'character' && e.id !== props.entry.id)
    .map((e) => e.name)
    .slice(0, 12)
})
function toggleTo(n: string) {
  const on = relTo.value.includes(n)
  if (relation.value?.both)
    relTo.value = on ? relTo.value.filter((x) => x !== n) : [...relTo.value, n]
  else relTo.value = on ? [] : [n]
}
const language = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() =>
  langOf(workspace.vault?.project.language),
)
/** The prompts that name the one chosen, in place of the template's, once it is answered. */
const relPrompts = computed(() =>
  chosenFull.value && relTo.value.length
    ? relationAnswer(chosenFull.value, relTo.value, { language: language.value }).prompts
    : {},
)
const relList = computed(() =>
  new Intl.ListFormat(language.value, { type: 'conjunction' }).format(relTo.value),
)
/** The book's template, for the archetypes' wounds and lies to try. */
const bookTemplate = computed(() => {
  const v = workspace.vault
  if (!v || typeof v.project.template !== 'string') return null
  return (
    templateStore.forNewProject(language.value).projects.find((x) => x.id === v.project.template) ??
    null
  )
})
function onListKey(e: KeyboardEvent) {
  const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
  if (!d || !chosen.value) return
  e.preventDefault()
  const all = shown.value
  const i = all.findIndex((x) => x.id === chosen.value!.id)
  chosenId.value = all[(i + d + all.length) % all.length]!.id
  void nextTick(() =>
    root.value?.querySelector<HTMLElement>(`[data-template="${chosenId.value}"]`)?.focus(),
  )
}

// ---------------------------------------------------------------- With AI

const description = ref('')
const proposal = ref<EntryStartProposal | null>(null)
/** The proposed fields the writer leaves ticked. */
const keep = ref<Record<string, boolean>>({})
const proposedTemplate = computed(() =>
  proposal.value?.template
    ? (templates.value.find((x) => x.id === proposal.value!.template) ?? null)
    : null,
)
/** The fields of the proposal, in the template's order, then the kind's. */
const proposedFields = computed(() => {
  const p = proposal.value
  if (!p) return []
  const order = [
    ...(proposedTemplate.value?.fields.map((f) => f.key) ?? []),
    ...ownFields.value.map((f) => f.key),
  ]
  const keys = [...new Set([...order.filter((k) => k in p.fields), ...Object.keys(p.fields)])]
  return keys.map((key) => ({ key, label: fieldLabel(key), value: p.fields[key]! }))
})
/** What the template asks that the description did not answer: it stays as a question. */
const unanswered = computed(() =>
  (proposedTemplate.value?.fields ?? []).filter((f) => !(f.key in (proposal.value?.fields ?? {}))),
)
const ownFields = computed(() => {
  const p = workspace.vault?.project
  return kindFields(props.entry.kind, p ? bookOf(p, workspace.vault?.series).fiction : true)
})

async function propose() {
  const text = description.value.trim()
  if (!text || busy.value) return
  error.value = ''
  noModel.value = false
  const m = await ai.handle('entry-start')
  if (!m) {
    noModel.value = true
    return
  }
  busy.value = true
  const p = workspace.vault?.project
  const req: EntryStartRequest = {
    kindName: kindName.value.toLowerCase(),
    description: text,
    fields: ownFields.value.map((f) => ({ key: f.key, label: fieldLabel(f.key) })),
    templates: templates.value.map((x) => ({
      id: x.id,
      name: x.name,
      ...(x.description ? { description: x.description } : {}),
      fields: x.fields,
    })),
    language: langOf(p?.language),
    ...(p ? { book: `${p.title} (${typeOf(p)})` } : {}),
  }
  const r = await proposeEntry(m, req).catch((e: unknown) => {
    console.error('Shiro: no proposal for the new entry', e)
    return null
  })
  busy.value = false
  if (!r || (!r.name && !r.template && !Object.keys(r.fields).length)) {
    error.value = t('world.start.ai.nothing')
    return
  }
  proposal.value = r
  keep.value = Object.fromEntries(Object.keys(r.fields).map((k) => [k, true]))
  if (r.name && !name.value.trim()) name.value = r.name
}

// ---------------------------------------------------------------- making it

/** Writes what was chosen into the entry, renames it, and hands the page back. */
async function finish(opts: {
  template?: AvailableTemplate<EntryTemplate> | null
  values?: Record<string, string>
  notes?: string
  /**
   * Picked by the writer: a template that asks opens its questions first (docs/templates/README.md,
   * “Questions when an item is made”).
   */
  ask?: boolean
  /** Who the entry is to, by name, when its template has a relation. */
  relationTo?: string[]
}) {
  if (busy.value) return
  // Cancelled, nothing is written: the title page stays as it was.
  const answers = opts.template && opts.ask ? await questions.ask(opts.template) : {}
  if (!answers) return
  busy.value = true
  try {
    const write = async () => {
      // An archetype ("Lead: grumpy") brings its base's fields too, its own prompts winning.
      const v = workspace.vault
      const title = name.value.trim() || props.entry.name
      // One from More templates is the book's from now on: its copy is used.
      const taken = opts.template ? await templateStore.take(opts.template) : null
      const template = taken ? withBase(taken, templateStore.entries) : null
      // Its typed fields are the book's properties on the kind from now on
      // (docs/templates/README.md, “Fields and properties”).
      if (v && template) await addTemplateProperties(v, [template])
      const vars = v ? await bookVariables(v, { title, world: workspace.world ?? undefined }) : {}
      const made = template
        ? entryFromTemplate(template, vars, { answers, library: templateStore.items })
        : null
      const data: Record<string, unknown> = { ...(made?.data ?? {}) }
      // Who it is to the cast: the relations on the map, and the prompts that name them.
      const said =
        template && opts.relationTo?.length
          ? relationAnswer(template, opts.relationTo, { language: language.value, vars })
          : null
      if (said?.relations.length) {
        const had = Array.isArray(props.entry.data.relations) ? props.entry.data.relations : []
        data.relations = [...had, ...said.relations]
        data.prompts = { ...((data.prompts as Record<string, string>) ?? {}), ...said.prompts }
      }
      // An archetype's wounds and lies to try, from the book's template (`outline.yaml`).
      const tries = made ? archetypeSuggestions(bookTemplate.value, made.template.id) : {}
      if (Object.keys(tries).length) data.suggestions = tries
      const filled = Object.entries(opts.values ?? {})
      for (const [k, v] of filled) data[k] = v
      // What Shiro filled stays marked until the writer changes it, as on a scene.
      if (filled.length) data.ai_filled = filled.map(([k]) => k)
      const parts = [opts.notes?.trim(), made?.body.trim()].filter(Boolean)
      const body = parts.length ? `${parts.join('\n\n')}\n` : undefined
      if (Object.keys(data).length || body) await w.update(props.entry.id, data, body)
      // The name typed, else the one an answer gives (`into: title`), else, still "New
      // character", what it is (docs/templates/README.md, “Scene, entry and note templates”).
      const to =
        name.value.trim() ||
        made?.title?.trim() ||
        (template && props.entry.name === t(`world.newName.${props.entry.kind}`)
          ? templateEntryName(workspace.world, template, templateStore.entries)
          : '')
      if (to && to !== props.entry.name) await w.rename(props.entry.id, to)
    }
    // From a template, one change in the book's history (docs/templates/README.md, “History”).
    if (opts.template) await templateStore.action(opts.template, write)
    else await write()
  } finally {
    busy.value = false
  }
  emit('done')
}

function submit() {
  if (step.value === 'doors') {
    if (door.value === 'blank') return void finish({})
    if (door.value === 'default') return void finish({ template: byDefault.value })
    step.value = door.value
    if (door.value === 'template') chosenId.value = chosen.value?.id ?? ''
    void nextTick(() =>
      (step.value === 'ai'
        ? root.value?.querySelector<HTMLElement>('textarea')
        : root.value?.querySelector<HTMLElement>(`[data-template="${chosenId.value}"]`)
      )?.focus(),
    )
    return
  }
  if (step.value === 'template')
    return void finish({ template: chosen.value, ask: true, relationTo: relTo.value })
  if (!proposal.value) return void propose()
  const values = Object.fromEntries(
    proposedFields.value.filter((f) => keep.value[f.key]).map((f) => [f.key, f.value]),
  )
  return void finish({ template: proposedTemplate.value, values, notes: description.value })
}
function back() {
  error.value = ''
  noModel.value = false
  if (step.value === 'ai' && proposal.value) {
    proposal.value = null
    return
  }
  step.value = 'doors'
  void nextTick(() =>
    root.value?.querySelector<HTMLElement>(`[data-door="${door.value}"]`)?.focus(),
  )
}

const action = computed(() => {
  if (step.value === 'doors')
    return door.value === 'default'
      ? t('world.start.template.use', { name: byDefault.value?.name ?? '' })
      : t(`world.start.go.${door.value}`)
  if (step.value === 'template')
    return chosen.value ? t('world.start.template.use', { name: chosen.value.name }) : ''
  return proposal.value ? t('world.start.ai.keep') : t('world.start.ai.propose')
})
const canGo = computed(() => {
  if (busy.value) return false
  if (step.value === 'template') return !!chosen.value
  if (step.value === 'ai') return !!description.value.trim()
  return true
})

// ---------------------------------------------------------------- the portrait

const picker = ref<HTMLInputElement>()
function picked(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (files.length) emit('add', files)
}
function dropped(e: DragEvent) {
  const files = [...(e.dataTransfer?.files ?? [])]
  if (!files.length) return
  e.preventDefault()
  emit('add', files)
}

onMounted(() => nameEl.value?.focus())
</script>

<template>
  <article ref="root" class="entry-start" :aria-label="entry.name" data-testid="entry-start">
    <form class="start-form" @submit.prevent="submit">
      <button
        type="button"
        class="portrait shiro-image-slot shiro-image-empty round"
        :aria-label="t('world.start.portrait')"
        :title="t('world.start.portrait')"
        @click="picker?.click()"
        @dragover.prevent
        @drop="dropped"
      >
        <ImagePlus class="mark" :size="24" :stroke-width="1.5" aria-hidden="true" />
      </button>
      <input ref="picker" type="file" accept="image/*" hidden @change="picked" />
      <span class="rule" aria-hidden="true" />
      <h2 class="kicker">{{ kindTitle }}</h2>
      <input
        ref="nameEl"
        v-model="name"
        class="title"
        name="name"
        autocomplete="off"
        spellcheck="false"
        :aria-label="t('world.name')"
        :placeholder="t('world.start.untitled')"
        data-testid="entry-start-name"
      />

      <!-- 1. How to start -->
      <template v-if="step === 'doors'">
        <p id="entry-start-ask" class="ask">{{ t('world.start.ask') }}</p>
        <div
          class="doors"
          :style="{ '--doors': DOORS.length }"
          role="radiogroup"
          aria-labelledby="entry-start-ask"
          data-testid="entry-start-doors"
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
            :disabled="!enabled(d)"
            @click="door = d"
            @dblclick="enabled(d) && submit()"
          >
            <span class="door-icon" aria-hidden="true">
              <LayoutTemplate v-if="d === 'default'" :size="22" :stroke-width="1.5" />
              <UserRound v-else-if="d === 'blank'" :size="22" :stroke-width="1.5" />
              <span v-else-if="d === 'template'" class="faces">
                <i style="--tone: var(--label-plum)" /><i style="--tone: var(--label-indigo)" /><i
                  style="--tone: var(--label-moss)"
                />
              </span>
              <AiMark v-else :size="22" :stroke-width="1.5" class="ai" />
            </span>
            <span class="door-name">{{ doorName(d) }}</span>
            <span class="door-hint">{{ doorHint(d) }}</span>
            <span class="door-meta" :class="{ ai: d === 'ai' && !aiOff }">{{
              d === 'default'
                ? t('templates.menu.default')
                : d === 'template'
                  ? t('world.start.metas.template', { n: offered }, offered)
                  : d === 'ai' && aiOff
                    ? t('world.start.metas.aiOff')
                    : t(`world.start.metas.${d}`)
            }}</span>
          </button>
        </div>
        <div
          v-if="parts.length"
          class="parts"
          role="group"
          :aria-label="t('world.start.inBook')"
          data-testid="entry-start-parts"
        >
          <span class="parts-label">{{ t('world.start.inBook') }}</span>
          <button
            v-for="x in parts"
            :key="x.id"
            type="button"
            class="part"
            :data-part="x.id"
            :title="x.description"
            @click="openPart(x)"
          >
            {{ x.name }}
          </button>
        </div>
      </template>

      <!-- 2. From a template -->
      <div v-else-if="step === 'template'" class="step" data-testid="entry-start-templates">
        <div class="picker">
          <nav class="list" :aria-label="t('world.start.template.list')" @keydown="onListKey">
            <label class="search">
              <Search :size="14" :stroke-width="1.8" aria-hidden="true" />
              <input
                v-model="query"
                type="search"
                :aria-label="t('world.start.template.search')"
                :placeholder="t('world.start.template.search')"
                data-testid="entry-start-search"
                @keydown.enter.prevent
              />
            </label>
            <template v-if="bookRows.length">
              <span class="group t-section-title">{{ t('templates.menu.book') }}</span>
              <button
                v-for="r in bookRows"
                :key="r.t.id"
                type="button"
                class="row"
                :class="{ under: r.under }"
                :data-template="r.t.id"
                data-group="book"
                :aria-pressed="chosen?.id === r.t.id"
                :tabindex="chosen?.id === r.t.id ? 0 : -1"
                @click="chosenId = r.t.id"
                @dblclick="finish({ template: r.t, ask: true, relationTo: relTo })"
              >
                <span class="row-name">{{ r.t.name }}</span>
                <span v-if="r.t.id === groups.defaultId" class="row-meta">{{
                  t('templates.menu.default')
                }}</span>
              </button>
            </template>
            <p v-if="query.trim() && !shown.length" class="small none">
              {{ t('world.start.template.none') }}
            </p>
            <template v-if="moreRows.length">
              <span v-if="groups.open" class="group t-section-title">{{
                t('templates.menu.more')
              }}</span>
              <button
                v-else
                type="button"
                class="group fold"
                :aria-expanded="moreOpen"
                data-testid="entry-start-more"
                @click="moreOpen = !moreOpen"
              >
                <component
                  :is="moreOpen ? ChevronDown : ChevronRight"
                  :size="14"
                  :stroke-width="1.8"
                  aria-hidden="true"
                /><span class="t-section-title">{{ t('templates.menu.more') }}</span>
              </button>
              <template v-if="showMore">
                <button
                  v-for="r in moreRows"
                  :key="r.t.id"
                  type="button"
                  class="row"
                  :class="{ under: r.under }"
                  :data-template="r.t.id"
                  data-group="more"
                  :aria-pressed="chosen?.id === r.t.id"
                  :tabindex="chosen?.id === r.t.id ? 0 : -1"
                  @click="chosenId = r.t.id"
                  @dblclick="finish({ template: r.t, ask: true, relationTo: relTo })"
                >
                  <span class="row-name">{{ r.t.name }}</span>
                </button>
              </template>
            </template>
          </nav>
          <div v-if="chosen" class="detail" data-testid="entry-start-template">
            <h3 class="detail-name">{{ chosen.name }}</h3>
            <p v-if="chosen.description" class="detail-desc">{{ chosen.description }}</p>
            <div
              v-if="relation && people.length"
              class="whoto"
              role="group"
              :aria-labelledby="'entry-start-whoto'"
              data-testid="entry-start-relation"
            >
              <span id="entry-start-whoto" class="whoto-q">{{ relation.ask }}</span>
              <div class="whoto-chips">
                <button
                  v-for="n in people"
                  :key="n"
                  type="button"
                  class="part"
                  :aria-pressed="relTo.includes(n)"
                  :data-person="n"
                  @click="toggleTo(n)"
                >
                  {{ n }}
                </button>
              </div>
              <p v-if="relTo.length" class="small" aria-live="polite">
                {{
                  t('world.start.relation.writes', {
                    name: name.trim() || t('world.start.untitled'),
                    relation: relation.label,
                    to: relList,
                  })
                }}
              </p>
            </div>
            <p class="small">{{ t('world.start.template.adds') }}</p>
            <dl class="qs">
              <div v-for="f in chosenFull?.fields ?? []" :key="f.key" class="q">
                <dt>{{ fieldLabel(f.key, f.property?.name) }}</dt>
                <dd>{{ relPrompts[f.key] ?? f.prompt }}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <!-- 2. With AI -->
      <div v-else class="step" data-testid="entry-start-ai">
        <template v-if="!proposal">
          <label class="small" for="entry-start-describe">{{ t('world.start.ai.label') }}</label>
          <textarea
            id="entry-start-describe"
            v-model="description"
            class="describe"
            :placeholder="t('world.start.ai.placeholder')"
            :disabled="busy"
            data-testid="entry-start-describe"
            @keydown.enter.meta.prevent="submit"
            @keydown.enter.ctrl.prevent="submit"
          />
          <p v-if="busy" class="thinking" role="status">{{ t('world.start.ai.reading') }}</p>
        </template>
        <div v-else class="proposal" data-testid="entry-start-proposal">
          <p class="proposal-head">{{ t('world.start.ai.suggests') }}</p>
          <dl class="qs">
            <div v-if="proposal.name" class="q">
              <dt>{{ t('world.name') }}</dt>
              <dd>{{ proposal.name }}</dd>
            </div>
            <div v-if="proposedTemplate" class="q">
              <dt>{{ t('world.start.ai.template') }}</dt>
              <dd>{{ proposedTemplate.name }}</dd>
            </div>
            <div v-for="f in proposedFields" :key="f.key" class="q" :data-field="f.key">
              <dt>{{ f.label }}</dt>
              <dd>
                <label class="keep">
                  <input
                    v-model="keep[f.key]"
                    type="checkbox"
                    :aria-label="t('world.start.ai.keepField', { field: f.label })"
                  />
                  <span>{{ f.value }}</span>
                </label>
              </dd>
            </div>
            <div v-for="f in unanswered" :key="f.key" class="q open">
              <dt>{{ fieldLabel(f.key, f.property?.name) }}</dt>
              <dd>{{ f.prompt }}</dd>
            </div>
          </dl>
          <p class="small">{{ t('world.start.ai.notes') }}</p>
        </div>
      </div>

      <ModelNote v-if="noModel" kind="noModel" :text="t('world.start.ai.noModel')" />
      <p v-else-if="error" class="err" role="alert">{{ error }}</p>
      <div class="foot">
        <button v-if="step !== 'doors'" type="button" class="shiro-button" @click="back">
          {{ t('world.start.back') }}
        </button>
        <span class="grow" />
        <span v-if="step === 'doors'" class="or">{{ t('world.start.orEnter') }}</span>
        <button
          type="submit"
          class="shiro-button primary"
          :disabled="!canGo"
          data-testid="entry-start-go"
        >
          {{ action }}
        </button>
      </div>
    </form>
  </article>
</template>

<style scoped>
/* The title page of New project, in the entry's sheet: centred, the cards folding with the sheet. */
.entry-start {
  container-type: inline-size;
  width: 100%;
}
.start-form {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: var(--space-6) 0 var(--space-5);
  text-align: center;
}
/* Drawn as every image with a placeholder is (.shiro-image-slot), round. */
.portrait {
  width: 96px;
  height: 96px;
  padding: 0;
  --image-slot-inset: 6px;
}
.portrait .mark {
  margin: 0;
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
.ask {
  margin: calc(var(--space-2) * -1) 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.doors {
  display: grid;
  grid-template-columns: repeat(var(--doors, 3), minmax(0, 1fr));
  gap: var(--space-3);
  width: 100%;
}
@container (max-width: 440px) {
  .doors {
    grid-template-columns: minmax(0, 1fr);
  }
  .door {
    min-height: 0;
  }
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
.door-icon .ai {
  color: var(--ai);
}
.door:disabled .door-icon .ai {
  color: var(--ink-faint);
}
.faces {
  display: flex;
}
.faces i {
  width: 22px;
  height: 22px;
  margin-right: -6px;
  border: 2px solid var(--sheet-sunken);
  border-radius: 50%;
  background: var(--tone);
}
.door[aria-checked='true'] .faces i {
  border-color: var(--sheet);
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
.door-meta {
  margin-top: auto;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.door-meta.ai {
  color: var(--ai);
}

/* The second step: the template sheet's list and detail, or the description. */
.step {
  display: grid;
  gap: var(--space-3);
  width: 100%;
  text-align: left;
}
.picker {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr);
  gap: var(--space-5);
}
@container (max-width: 480px) {
  .picker {
    grid-template-columns: minmax(0, 1fr);
  }
}
.list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.group {
  padding: var(--space-3) var(--space-2) var(--space-1);
  color: var(--ink-faint);
}
.group:first-child {
  padding-top: 0;
}
.row {
  min-height: var(--nav-row);
  padding: 0 var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.row:hover {
  background: var(--sheet-sunken);
}
.row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.row-name {
  flex: 1;
  min-width: 0;
}
.row-meta {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
/* An archetype, under its base. */
.row.under {
  padding-left: var(--space-5);
}
.search {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
  padding: 0 var(--space-2);
  min-height: var(--nav-row);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  color: var(--ink-faint);
}
.search:focus-within {
  border-color: var(--ink-faint);
}
.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
.none {
  padding: var(--space-2);
}
/* The book's parts under the doors, and who the entry is to: chips. */
.parts,
.whoto-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
}
.parts {
  justify-content: center;
}
.parts-label {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.part {
  min-height: 28px;
  padding: 0 var(--space-3);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
}
.part:hover {
  border-color: var(--ink-faint);
}
.part[aria-pressed='true'] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--sheet);
}
.whoto {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3) 0;
}
.whoto-q {
  font: var(--type-ui-body-strong);
}
/* More templates, folded: its title is the button that unfolds it. */
.fold {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
  text-align: left;
  cursor: pointer;
}
.fold:hover {
  color: var(--ink);
}
.row[aria-pressed='true'] {
  background: color-mix(in srgb, var(--ink) 7%, var(--sheet-sunken));
  font: var(--type-ui-body-strong);
}
.detail,
.proposal {
  display: grid;
  gap: var(--space-2);
  align-content: start;
  min-width: 0;
  padding: var(--space-4) var(--space-5);
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.proposal {
  background: var(--ai-soft);
}
.detail-name {
  margin: 0;
  font: var(--type-page-title);
}
.detail-desc {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.small,
.proposal-head {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.proposal-head {
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ai);
}
.qs {
  margin: 0;
  border-top: 1px solid var(--line);
}
.q {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  gap: var(--space-3);
  align-items: baseline;
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--line);
}
@container (max-width: 520px) {
  .q {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
}
.q dt {
  font: var(--type-ui-small);
  color: var(--ink-faint);
}
.q dd {
  margin: 0;
  min-width: 0;
  font: var(--type-synopsis);
  font-size: 17px;
  line-height: 24px;
  color: var(--ink-muted);
}
.proposal .q dd {
  font: var(--type-card-title);
  font-weight: 400;
  color: var(--ink);
}
.proposal .q.open dd {
  font: var(--type-synopsis);
  font-size: 17px;
  color: var(--ink-faint);
}
.keep {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
  cursor: pointer;
}
.keep input {
  accent-color: var(--ai);
}
.describe {
  width: 100%;
  min-height: 160px;
  resize: vertical;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-manuscript-body);
}
.describe:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.thinking {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ai);
}
.err {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  margin-top: var(--space-2);
  padding-top: var(--space-4);
  border-top: 1px solid var(--line);
}
.grow {
  flex: 1;
}
.or {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
</style>
