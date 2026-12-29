<script setup lang="ts">
import PropertyHelp from '../base/PropertyHelp.vue'
import {
  CAST_ROLES,
  KIND_FOLDERS,
  RATING_MAX,
  addKeywords,
  archetypesOf,
  customKindOf,
  fieldMeta,
  fieldsOf,
  keywordColor,
  keywordsFor,
  readValue,
  statusesFor,
  type Entry,
  type CastMember,
  type CastRole,
  type EntryKind,
  type SceneFieldDef,
} from '@shiro/core'
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useArchetype } from '../../composables/useArchetype'
import { useSceneDetails } from '../../composables/useSceneDetails'
import { useWorld } from '../../composables/useWorld'
import { useTyped } from '../../composables/useTyped'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'
import FieldTags from '../board/FieldTags.vue'
import KeywordChip from '../board/KeywordChip.vue'
import LabelSelect from '../board/LabelSelect.vue'
import EntryPicker from '../board/EntryPicker.vue'
import AutoText from './AutoText.vue'
import AgentFieldMark from '../write/AgentFieldMark.vue'
import { agentBrand } from '../write/agentBrand'
import { useAgentNewsStore } from '../../stores/agentNews'

// The properties every Notebook entry has (docs/properties): Status, Label and Keywords, as a
// scene has them, then the book's own properties for this kind (Settings › Fields). A character or
// a group first has its Role in the book's cast, the one the kind line says ("Character · Lead"). They sit
// above the kind's fields, as the same rows: a muted name, then the value. A long text property
// reads on several lines, as a kind's long fields do; an empty one shows the prompt an entry
// template left it (docs/templates/README.md, “Fields and properties”).
const props = defineProps<{ entry: Entry; readOnly?: boolean }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const w = useWorld()
const details = useSceneDetails()
const uid = useId()

// A property an outside agent changed, not looked at yet: washed in its colour, its face by the
// name (EntryPage says the same of the kind's fields).
const agentNews = useAgentNewsStore()
const agentRow = (key: string) => {
  const it = agentNews.entryFieldNews(props.entry.id, key)
  const tone = it ? agentBrand(it.by).tone : undefined
  return { class: { 'by-agent': !!tone }, 'data-agent': tone, 'data-field': key }
}

/** A character's or a group's role in the open book's cast (project.json `cast`), or 'out'. */
const castable = computed(() => props.entry.kind === 'character' || props.entry.kind === 'group')
const role = computed<CastRole | 'out'>(
  () => workspace.cast.find((m) => m.entry === props.entry.name)?.role ?? 'out',
)
/** New in this book only means something in a series; a book on its own offers the rest. */
const roles = computed(() =>
  CAST_ROLES.filter((r) => r !== 'new' || workspace.series || role.value === 'new'),
)
async function setRole(v: string) {
  if (props.readOnly) return
  const rest = workspace.cast.filter((m) => m.entry !== props.entry.name)
  const list: CastMember[] =
    v === 'out' ? rest : [...rest, { entry: props.entry.name, role: v as CastRole }]
  list.sort((a, b) => CAST_ROLES.indexOf(a.role) - CAST_ROLES.indexOf(b.role))
  await workspace.setCast(list)
}

/**
 * The archetype, when the template it was made from has some ("Romance lead": Grumpy, Sunshine…):
 * the base itself reads No archetype. Another one changes the prompts of the fields still empty,
 * never what is written (useArchetype), and the kind line and the sentence follow.
 */
const templates = useTemplatesStore()
const madeFrom = computed(() => {
  const id = props.entry.data.template
  return typeof id === 'string' ? (templates.entries.find((x) => x.id === id) ?? null) : null
})
const archetypes = computed(() =>
  madeFrom.value ? archetypesOf(madeFrom.value, templates.entries) : [],
)
const toArchetype = useArchetype()
function setArchetype(id: string) {
  const to = archetypes.value.find((x) => x.id === id)
  if (to && !props.readOnly) void toArchetype(props.entry, to)
}

const statuses = computed(() => {
  void workspace.version
  return workspace.vault ? statusesFor(workspace.vault.project) : []
})
const status = computed(() =>
  typeof props.entry.data.status === 'string' ? props.entry.data.status : '',
)
const label = computed(() =>
  typeof props.entry.data.label === 'string' ? props.entry.data.label : null,
)
const keywordDefs = computed(() => {
  void workspace.version
  return workspace.vault ? keywordsFor(workspace.vault.project) : []
})
const keywords = computed(() => {
  const k = props.entry.data.keywords
  return Array.isArray(k) ? k.map(String).filter(Boolean) : typeof k === 'string' && k ? [k] : []
})
const defs = computed<SceneFieldDef[]>(() => {
  void workspace.version
  const on = customKindOf(props.entry, workspace.customKinds)?.id ?? props.entry.kind
  return workspace.vault ? fieldsOf(workspace.vault, on) : []
})
/** Read-only, a property shows only when it holds something: the rest are left out. */
const filled = computed(() => defs.value.filter((d) => shown(d) !== ''))
const anything = computed(
  () =>
    !props.readOnly ||
    (castable.value && role.value !== 'out') ||
    !!madeFrom.value?.archetype ||
    !!status.value ||
    !!label.value ||
    !!keywords.value.length ||
    !!filled.value.length,
)
const ratings = Array.from({ length: RATING_MAX }, (_, i) => i + 1)

const patch = (p: Record<string, unknown>) =>
  props.readOnly ? undefined : w.update(props.entry.id, p)
const setStatus = (v: string) => patch({ status: v || undefined })
const setLabel = (v: string | null) => patch({ label: v || undefined })

const draft = ref('')
async function saveKeywords(list: string[]) {
  const v = workspace.vault
  if (!v || props.readOnly) return
  if (list.length) await addKeywords(v, list)
  await patch({ keywords: list.length ? list : undefined })
}
function addKeyword(raw = draft.value) {
  draft.value = ''
  const list = [...keywords.value]
  for (const part of raw.split(',')) {
    const x = part.trim()
    if (!x) continue
    const name = keywordDefs.value.find((k) => k.name.toLowerCase() === x.toLowerCase())?.name ?? x
    if (!list.some((k) => k.toLowerCase() === name.toLowerCase())) list.push(name)
  }
  if (list.length !== keywords.value.length) void saveKeywords(list)
}
const removeKeyword = (name: string) => saveKeywords(keywords.value.filter((k) => k !== name))
function onKeywordKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    if (e.isComposing) return
    e.preventDefault()
    if (draft.value.trim()) addKeyword()
    else (e.target as HTMLInputElement).blur()
  } else if (e.key === 'Backspace' && !draft.value && keywords.value.length) {
    void removeKeyword(keywords.value[keywords.value.length - 1]!)
  }
}
watch(draft, (v) => {
  if (!v.includes(',')) return
  const parts = v.split(',')
  const rest = parts.pop() ?? ''
  addKeyword(parts.join(','))
  draft.value = rest.trimStart()
})

/** What a property shows: its value read for its type, as the scene drawer shows it. */
function shown(d: SceneFieldDef) {
  const v = readValue(d, props.entry.data[d.key])
  if (d.type === 'checkbox') return v === true
  return v === null ? '' : Array.isArray(v) ? v.join(', ') : String(v)
}
function tagsOf(d: SceneFieldDef): string[] {
  const v = readValue(d, props.entry.data[d.key])
  return Array.isArray(v) ? v.map(String) : []
}
/** Names typed on an entry join the property's options, so the other entries offer them. */
async function growOptions(d: SceneFieldDef, names: string[]) {
  const v = workspace.vault
  if (!v) return
  const all = fieldsOf(v, 'all')
  await details.saveDefs(
    all.map((f) => (f.key === d.key ? { ...f, options: [...(f.options ?? []), ...names] } : f)),
  )
}
/** The one-line values, held as typed: the property before it, still being saved, re-renders these. */
const typed = useTyped()
watch(
  () => props.entry.id,
  () => typed.drop(),
)
function setField(d: SceneFieldDef, e: Event) {
  const el = e.target as HTMLInputElement
  // Letters in a number are refused, not taken for nothing: the value it had stays
  // (docs/templates/README.md, “Fields and properties”).
  if (d.type === 'number' && el.value.trim() && readValue(d, el.value) === null) {
    el.value = String(shown(d))
    return
  }
  return patch({ [d.key]: fieldMeta(d, d.type === 'checkbox' ? el.checked : el.value) })
}
/** The entries an entry or entries field names, by name. */
function namesOf(d: SceneFieldDef): string[] {
  const v = readValue(d, props.entry.data[d.key])
  return v === null ? [] : Array.isArray(v) ? v.map(String) : [String(v)]
}
/** The kinds it takes: its own, or any kind. */
const kindsOf = (d: SceneFieldDef) =>
  (d.kinds?.length ? d.kinds : Object.keys(KIND_FOLDERS)) as EntryKind[]
function setNames(d: SceneFieldDef, names: string[]) {
  const v = d.type === 'entry' ? names[0] : names
  return patch({ [d.key]: names.length ? fieldMeta(d, v) : undefined })
}
const setChoice = (d: SceneFieldDef, v: string) => patch({ [d.key]: fieldMeta(d, v) })
const prompts = computed(() => {
  const p = props.entry.data.prompts
  return (p && typeof p === 'object' ? p : {}) as Record<string, string>
})
</script>

<template>
  <div
    v-if="anything"
    class="entry-props"
    :class="{ 'read-only': readOnly }"
    data-testid="entry-properties"
  >
    <div v-if="castable && (!readOnly || role !== 'out')" class="row">
      <label class="name" :for="`${uid}-role`">{{ t('properties.role') }}</label>
      <ShiroSelect
        :id="`${uid}-role`"
        class="val"
        :value="role"
        :disabled="readOnly"
        data-testid="entry-role"
        @change="setRole"
      >
        <option value="out">
          {{ workspace.series ? t('world.cast.notIn') : t('properties.noRole') }}
        </option>
        <option v-for="r in roles" :key="r" :value="r">{{ t(`world.cast.roles.${r}`) }}</option>
      </ShiroSelect>
    </div>
    <div v-if="archetypes.length > 1 && madeFrom && (!readOnly || madeFrom.archetype)" class="row">
      <label class="name" :for="`${uid}-archetype`">{{ t('properties.archetype') }}</label>
      <ShiroSelect
        :id="`${uid}-archetype`"
        class="val"
        :value="madeFrom.id"
        :disabled="readOnly"
        data-testid="entry-archetype"
        @change="setArchetype"
      >
        <option v-for="x in archetypes" :key="x.id" :value="x.id">
          {{ x.archetype ?? t('properties.noArchetype') }}
        </option>
      </ShiroSelect>
    </div>
    <div v-if="!readOnly || status" class="row" v-bind="agentRow('status')">
      <label class="name" :for="`${uid}-status`"
        >{{ t('properties.status') }}<AgentFieldMark :entry="entry.id" field="status"
      /></label>
      <ShiroSelect
        :id="`${uid}-status`"
        class="val"
        :value="status"
        :disabled="readOnly"
        data-testid="entry-status"
        @change="setStatus"
      >
        <option value="">{{ t('scene.empty') }}</option>
        <option v-if="status && !statuses.includes(status)" :value="status">{{ status }}</option>
        <option v-for="s in statuses" :key="s" :value="s">{{ s }}</option>
      </ShiroSelect>
    </div>
    <div v-if="!readOnly || label" class="row" v-bind="agentRow('label')">
      <label class="name" :for="`${uid}-label`"
        >{{ t('properties.label') }}<AgentFieldMark :entry="entry.id" field="label"
      /></label>
      <LabelSelect
        :id="`${uid}-label`"
        class="val"
        :value="label"
        :disabled="readOnly"
        @change="setLabel"
      />
    </div>
    <div v-if="!readOnly || keywords.length" class="row" v-bind="agentRow('keywords')">
      <label class="name" :for="`${uid}-keywords`"
        >{{ t('properties.keywords') }}<AgentFieldMark :entry="entry.id" field="keywords"
      /></label>
      <div class="keywords" data-testid="entry-keywords">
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
          v-model="draft"
          class="kw-input"
          :list="`${uid}-keyword-names`"
          :placeholder="keywords.length ? '' : t('scene.empty')"
          @keydown="onKeywordKey"
          @blur="addKeyword()"
        />
        <datalist :id="`${uid}-keyword-names`">
          <option
            v-for="k in keywordDefs.filter((d) => !keywords.includes(d.name))"
            :key="k.name"
            :value="k.name"
          />
        </datalist>
      </div>
    </div>
    <div
      v-for="d in readOnly ? filled : defs"
      :key="d.key"
      class="row help-row"
      v-bind="agentRow(d.key)"
    >
      <!-- The name alone labels the field: the help beside it is a button of its own. -->
      <span class="name"
        ><label :for="`${uid}-field-${d.key}`">{{ d.name }}</label
        ><PropertyHelp :name="d.name" :help="d.help" /><AgentFieldMark
          :entry="entry.id"
          :field="d.key"
      /></span>
      <span v-if="d.type === 'checkbox'" class="check">
        <input
          :id="`${uid}-field-${d.key}`"
          type="checkbox"
          :checked="shown(d) === true"
          :disabled="readOnly"
          @change="setField(d, $event)"
        />
      </span>
      <FieldTags
        v-else-if="d.type === 'tags'"
        :def="d"
        :values="tagsOf(d)"
        :read-only="readOnly"
        :input-id="`${uid}-field-${d.key}`"
        @change="patch({ [d.key]: $event.length ? $event : undefined })"
        @grow="growOptions(d, $event)"
      />
      <ShiroSelect
        v-else-if="d.type === 'list' || d.type === 'rating'"
        :id="`${uid}-field-${d.key}`"
        class="val"
        :value="String(shown(d))"
        :disabled="readOnly"
        @change="(v: string) => setChoice(d, v)"
      >
        <option value="">{{ t('fields.noValue') }}</option>
        <template v-if="d.type === 'list'">
          <option v-if="shown(d) && !d.options?.includes(String(shown(d)))" :value="shown(d)">
            {{ shown(d) }}
          </option>
          <option v-for="o in d.options ?? []" :key="o" :value="o">{{ o }}</option>
        </template>
        <template v-else>
          <option v-for="r in ratings" :key="r" :value="String(r)">
            {{ t('fields.ratingValue', { n: r, max: RATING_MAX }) }}
          </option>
        </template>
      </ShiroSelect>
      <EntryPicker
        v-else-if="d.type === 'entry' || d.type === 'entries'"
        :id="`${uid}-field-${d.key}`"
        class="val pick"
        :kinds="kindsOf(d)"
        :single="d.type === 'entry'"
        :exclude="[entry.name]"
        :read-only="readOnly"
        :placeholder="prompts[d.key] || t('scene.empty')"
        :model-value="namesOf(d)"
        @update:model-value="setNames(d, $event)"
      />
      <AutoText
        v-else-if="d.type === 'text' && d.long"
        :id="`${uid}-field-${d.key}`"
        class="val text long"
        :model-value="String(shown(d))"
        :label="d.name"
        multiline
        :placeholder="prompts[d.key] || t('scene.empty')"
        :readonly="readOnly"
        @commit="(v) => setChoice(d, v)"
      />
      <input
        v-else
        :id="`${uid}-field-${d.key}`"
        class="val text"
        :type="d.type === 'date' ? 'date' : 'text'"
        :inputmode="d.type === 'number' ? 'decimal' : undefined"
        :value="typed.held(d.key, String(shown(d)))"
        :placeholder="prompts[d.key] || t('scene.empty')"
        :readonly="readOnly"
        @input="typed.typing(d.key, $event)"
        @change="typed.keep(d.key, () => setField(d, $event))"
        @blur="typed.left(d.key)"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
    </div>
  </div>
</template>

<style scoped>
.pick {
  width: 100%;
  min-width: 0;
}
.entry-props {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.row {
  display: grid;
  grid-template-columns: 132px 1fr;
  align-items: center;
  gap: 16px;
  min-height: 28px;
  border-radius: var(--radius-sm);
  transition:
    background-color 600ms var(--ease),
    box-shadow 600ms var(--ease);
}
/* A property an outside agent changed, not looked at yet: a quiet wash in the agent's colour. */
.row.by-agent {
  background: color-mix(in srgb, var(--agent) 9%, transparent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--agent) 9%, transparent);
}
@media (prefers-reduced-motion: reduce) {
  .row {
    transition: none;
  }
}
.name {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.name > .help-dot {
  vertical-align: -4px;
}
.val {
  justify-self: start;
  max-width: 100%;
}
.text {
  width: 100%;
  min-width: 0;
  border: 0;
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
  padding: 2px 0;
}
.text::placeholder,
.kw-input::placeholder {
  color: var(--ink-faint);
}
.text:focus-visible,
.kw-input:focus-visible {
  outline: none;
  box-shadow: 0 1px 0 var(--focus);
}
.keywords {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.kw-input {
  flex: 1;
  min-width: 80px;
  border: 0;
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
  padding: 2px 0;
}
.check {
  display: inline-flex;
}
/* Locked: the values read as text, not as controls that refuse to open. A label keeps its tint. */
.read-only :deep(.shiro-select) {
  opacity: 1;
  cursor: default;
}
.read-only :deep(.shiro-select:not(.label-select)) {
  padding-left: 0;
  background: transparent;
}
.read-only :deep(.label-select) {
  padding-right: 12px;
}
.read-only :deep(.shiro-select-chevron) {
  display: none;
}
/* Phone width: the same label column as the entry's fields (EntryPage). */
@container entry (max-width: 520px) {
  .row {
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 12px;
  }
}
</style>
