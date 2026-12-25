<script setup lang="ts">
import { langOf } from '@shiro/core'
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  ACTION_KINDS,
  BASE_VARIABLES,
  FIELD_TYPES,
  parseAction,
  previewAction,
  shiroBase,
  SCOPES,
  SURFACES,
  type ActionKind,
  type FieldType,
  type Surface,
} from '@shiro/ai'
import { parseFile, serializeFile } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionsStore } from '../../stores/actions'
import { useShiroStore } from '../../stores/shiro'
import { useSkillsStore } from '../../stores/skills'
import { useWorkspaceStore } from '../../stores/workspace'

// The action editor (plugins spec section 11.3): the front matter as a form, the prompt with its
// variables, or the whole file; problems as you type, and Preview prompt for the open scene.
const props = defineProps<{
  open: boolean
  /** The file to start from, and where it is kept. */
  source: { text: string; fr?: string; where: 'project' | 'library'; file?: string } | null
}>()
const emit = defineEmits<{ 'update:open': [v: boolean]; saved: [] }>()
const { t } = useI18n()
const actions = useActionsStore()
const shiro = useShiroStore()
const skillStore = useSkillsStore()
const workspace = useWorkspaceStore()

const where = ref<'project' | 'library'>('project')
const raw = ref(false)
const text = ref('')
const fr = ref('')
watch(
  () => props.source,
  (s) => {
    if (!s) return
    where.value = s.where
    text.value = s.text
    fr.value = s.fr ?? ''
    raw.value = false
    preview.value = null
  },
  { immediate: true },
)

// The form edits the front matter in place; unknown keys stay as they are.
const parsed = computed(() => parseFile(text.value))
function field(key: string) {
  return computed({
    get: () => (parsed.value.data[key] as string | undefined) ?? '',
    set: (v: string) => {
      text.value = serializeFile(
        { ...parsed.value.data, [key]: v || undefined },
        parsed.value.body,
        parsed.value.yaml,
      )
    },
  })
}
/** A key inside the front matter (`input.scope`, `model.prefer`); empty values are dropped. */
function nested(path: string[]) {
  return computed({
    get: () => {
      let v: unknown = parsed.value.data
      for (const k of path) v = (v as Record<string, unknown> | undefined)?.[k]
      return v
    },
    set: (v: unknown) => {
      const data = structuredClone(parsed.value.data) as Record<string, unknown>
      let o = data
      for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>
      const last = path[path.length - 1]!
      if (v === '' || v === undefined || (Array.isArray(v) && !v.length)) delete o[last]
      else o[last] = v
      // A section left empty goes too.
      if (path.length > 1 && !Object.keys(o).length) delete data[path[0]!]
      text.value = serializeFile(data, parsed.value.body, parsed.value.yaml)
    },
  })
}
const descriptionFr = field('description_fr')
const selection = nested(['input', 'selection'])
const scope = nested(['input', 'scope'])
const scopes = nested(['input', 'scopes'])
const outputLength = nested(['output', 'length'])
const outputMode = nested(['output', 'mode'])
const outputTo = nested(['output', 'to'])
const prefer = nested(['model', 'prefer'])
const needs = nested(['model', 'needs'])
const temperature = nested(['temperature'])
const variants = nested(['variants'])
const formFields = nested(['form'])
function toggleScope(x: string) {
  const list = Array.isArray(scopes.value) ? (scopes.value as string[]) : []
  scopes.value = list.includes(x) ? list.filter((y) => y !== x) : [...list, x]
}
type FieldRow = { id: string; type: FieldType; label: string; options?: string[] }
const rows = computed<FieldRow[]>(() =>
  Array.isArray(formFields.value) ? (formFields.value as FieldRow[]) : [],
)
function setRow(i: number, patch: Partial<FieldRow>) {
  formFields.value = rows.value.map((r, j) => (j === i ? { ...r, ...patch } : r))
}
function addRow() {
  formFields.value = [
    ...rows.value,
    { id: `field-${rows.value.length + 1}`, type: 'text', label: '' },
  ]
}
function removeRow(i: number) {
  formFields.value = rows.value.filter((_, j) => j !== i)
}

// ---------------------------------------------------------------- variable completion

/** Variables the prompt may use: Shiro's, the form's, the steps'. */
const variables = computed(() => [
  ...BASE_VARIABLES,
  ...rows.value.flatMap((r) => [`form.${r.id}`]),
  ...(result.value.ok ? result.value.action.settings.map((f) => `settings.${f.id}`) : []),
  ...(Array.isArray(parsed.value.data.steps)
    ? (parsed.value.data.steps as { id?: string }[]).flatMap((x) => (x.id ? [`step.${x.id}`] : []))
    : []),
])
const promptBox = ref<HTMLTextAreaElement>()
const completing = ref<{ query: string; at: number } | null>(null)
const completionIndex = ref(0)
const completions = computed(() =>
  completing.value
    ? variables.value.filter((v) => v.startsWith(completing.value!.query)).slice(0, 8)
    : [],
)
function onPromptInput() {
  const el = promptBox.value
  if (!el) return
  const upto = el.value.slice(0, el.selectionStart ?? el.value.length)
  const m = /\{\{\s*([\w.-]*)$/.exec(upto)
  completing.value = m ? { query: m[1]!, at: upto.length - m[1]!.length } : null
  completionIndex.value = 0
}
function complete(v: string) {
  const c = completing.value
  const el = promptBox.value
  if (!c || !el) return
  const end = c.at + c.query.length
  const after = prompt.value.slice(end)
  const close = after.trimStart().startsWith('}}') ? '' : '}}'
  prompt.value = `${prompt.value.slice(0, c.at)}${v}${close}${after}`
  completing.value = null
  const caret = c.at + v.length + close.length
  requestAnimationFrame(() => {
    el.focus()
    el.setSelectionRange(caret, caret)
  })
}
function onPromptKey(e: KeyboardEvent) {
  if (!completions.value.length) return
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const n = completions.value.length
    completionIndex.value = (completionIndex.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault()
    complete(completions.value[completionIndex.value]!)
  } else if (e.key === 'Escape') {
    e.stopPropagation()
    completing.value = null
  }
}

const id = field('id')
const title = field('title')
const titleFr = field('title_fr')
const description = field('description')
const kind = computed({
  get: () => (parsed.value.data.kind as ActionKind | undefined) ?? 'rewrite',
  set: (v: ActionKind) => {
    text.value = serializeFile(
      { ...parsed.value.data, kind: v },
      parsed.value.body,
      parsed.value.yaml,
    )
  },
})
const surfaces = computed({
  get: () =>
    Array.isArray(parsed.value.data.surfaces) ? (parsed.value.data.surfaces as Surface[]) : [],
  set: (v: Surface[]) => {
    text.value = serializeFile(
      { ...parsed.value.data, surfaces: v.length ? v : undefined },
      parsed.value.body,
      parsed.value.yaml,
    )
  },
})
function toggleSurface(s: Surface) {
  surfaces.value = surfaces.value.includes(s)
    ? surfaces.value.filter((x) => x !== s)
    : [...surfaces.value, s]
}
const prompt = computed({
  get: () => parsed.value.body.trim(),
  set: (v: string) => {
    text.value = serializeFile(parsed.value.data, `\n${v}\n`, parsed.value.yaml)
  },
})

const result = computed(() =>
  parseAction(text.value, {
    plugin: where.value,
    base: shiroBase,
    ...(fr.value.trim() ? { fr: fr.value } : {}),
  }),
)
const problems = computed(() => result.value.problems)

const preview = ref<{ system: string; steps: { id: string; prompt: string }[] } | null>(null)
function showPreview() {
  const r = result.value
  const b = shiro.book()
  if (!r.ok || !b) return
  const f = shiro.focus
  const scene = f.view === 'write' ? f.scene : b.vault.scenes()[0]?.id
  preview.value = previewAction({
    action: r.action,
    book: b,
    place: {
      ...(scene ? { scene } : {}),
      ...(f.view === 'write' && f.selection ? { selection: f.selection } : {}),
    },
    // Exactly what would be sent: the project's language, its skills and the action's own.
    locale: langOf(workspace.vault?.project.language),
    skills: skillStore.all.filter(
      (s) =>
        skillStore.forBook.includes(s) ||
        r.action.skills.some((n) => s.name === n || s.name === `${r.action.plugin}/${n}`),
    ),
  })
}

async function save() {
  const r = result.value
  if (!r.ok) return
  const file = `${r.action.id}.md`
  await actions.saveCustom(where.value, file, text.value)
  if (fr.value.trim()) await actions.saveCustom(where.value, `${r.action.id}.fr.md`, fr.value)
  if (props.source?.file && props.source.file !== file) {
    const old = actions.all.find(
      (a) => a.plugin === where.value && `${a.id}.md` === props.source!.file,
    )
    if (old) await actions.removeCustom(old)
  }
  emit('saved')
  emit('update:open', false)
}
</script>

<template>
  <DialogRoot :open="open" @update:open="(v) => emit('update:open', v)">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog action-editor">
        <DialogTitle class="shiro-dialog-title">{{ t('settings.actions.editor') }}</DialogTitle>
        <DialogDescription class="hint">{{ t('settings.actions.editorHint') }}</DialogDescription>

        <div class="row">
          <label>
            {{ t('settings.actions.where') }}
            <ShiroSelect v-model="where">
              <option value="project">{{ t('settings.actions.whereProject') }}</option>
              <option value="library">{{ t('settings.actions.whereLibrary') }}</option>
            </ShiroSelect>
          </label>
          <button type="button" class="shiro-button" @click="raw = !raw">
            {{ raw ? t('settings.actions.form') : t('settings.actions.file') }}
          </button>
        </div>

        <template v-if="!raw">
          <div class="grid">
            <label
              >{{ t('settings.actions.title') }}<input v-model="title" class="shiro-input"
            /></label>
            <label
              >{{ t('settings.actions.titleFr') }}<input v-model="titleFr" class="shiro-input"
            /></label>
            <label>{{ t('settings.actions.id') }}<input v-model="id" class="shiro-input" /></label>
            <label>
              {{ t('settings.actions.kind') }}
              <ShiroSelect v-model="kind">
                <option v-for="k in ACTION_KINDS" :key="k" :value="k">
                  {{ t(`settings.actions.kinds.${k}`) }}
                </option>
              </ShiroSelect>
            </label>
          </div>
          <label class="wide">
            {{ t('settings.actions.description') }}
            <input v-model="description" class="shiro-input" />
          </label>
          <label class="wide">
            {{ t('settings.actions.descriptionFr') }}
            <input v-model="descriptionFr" class="shiro-input" />
          </label>
          <div class="grid">
            <label>
              {{ t('settings.actions.selection') }}
              <ShiroSelect v-model="selection">
                <option value="">{{ t('settings.actions.byKind') }}</option>
                <option v-for="o in ['required', 'optional', 'none']" :key="o" :value="o">
                  {{ t(`settings.actions.selectionValues.${o}`) }}
                </option>
              </ShiroSelect>
            </label>
            <label>
              {{ t('settings.actions.scope') }}
              <ShiroSelect v-model="scope">
                <option value="">{{ t('settings.actions.byKind') }}</option>
                <option v-for="o in SCOPES" :key="o" :value="o">
                  {{ t(`inline.scopes.${o}`) }}
                </option>
              </ShiroSelect>
            </label>
            <label v-if="kind === 'write'">
              {{ t('settings.actions.length') }}
              <ShiroSelect v-model="outputLength">
                <option value="">{{ t('settings.actions.byKind') }}</option>
                <option v-for="o in ['sentence', 'paragraph', 'beat', 'scene']" :key="o" :value="o">
                  {{ t(`inline.length.${o}`) }}
                </option>
              </ShiroSelect>
            </label>
            <label v-if="kind === 'rewrite'">
              {{ t('settings.actions.mode') }}
              <ShiroSelect v-model="outputMode">
                <option value="">{{ t('settings.actions.modeValues.replace') }}</option>
                <option value="fixes">{{ t('settings.actions.modeValues.fixes') }}</option>
              </ShiroSelect>
            </label>
            <label v-if="kind === 'analyze'">
              {{ t('settings.actions.to') }}
              <ShiroSelect v-model="outputTo">
                <option v-for="o in ['comments', 'fields', 'world', 'report']" :key="o" :value="o">
                  {{ t(`settings.actions.toValues.${o}`) }}
                </option>
              </ShiroSelect>
            </label>
            <label>
              {{ t('settings.actions.prefer') }}
              <ShiroSelect v-model="prefer">
                <option value="">{{ t('settings.actions.byKind') }}</option>
                <option value="fast">{{ t('settings.actions.preferValues.fast') }}</option>
                <option value="strong">{{ t('settings.actions.preferValues.strong') }}</option>
              </ShiroSelect>
            </label>
            <label>
              {{ t('settings.actions.temperature') }}
              <input
                type="number"
                min="0"
                max="1"
                step="0.1"
                class="shiro-input"
                :value="temperature ?? ''"
                @change="
                  temperature =
                    ($event.target as HTMLInputElement).value === ''
                      ? ''
                      : Number(($event.target as HTMLInputElement).value)
                "
              />
            </label>
            <label v-if="kind === 'write' || kind === 'rewrite'">
              {{ t('settings.actions.variants') }}
              <ShiroSelect
                :value="variants ?? ''"
                @change="variants = $event === '' ? '' : Number($event)"
              >
                <option value="">1</option>
                <option v-for="n in [2, 3]" :key="n" :value="n">{{ n }}</option>
              </ShiroSelect>
            </label>
          </div>
          <label class="check">
            <input
              type="checkbox"
              :checked="Array.isArray(needs) && (needs as string[]).includes('vision')"
              @change="needs = ($event.target as HTMLInputElement).checked ? ['vision'] : ''"
            />
            {{ t('settings.actions.needsVision') }}
          </label>
          <fieldset v-if="kind === 'analyze'" class="surfaces">
            <legend class="shiro-group-label">{{ t('settings.actions.scopes') }}</legend>
            <label v-for="o in ['selection', 'scene', 'chapter', 'book']" :key="o">
              <input
                type="checkbox"
                :checked="Array.isArray(scopes) && (scopes as string[]).includes(o)"
                @change="toggleScope(o)"
              />
              {{ t(`inline.scopes.${o}`) }}
            </label>
          </fieldset>
          <fieldset class="fields">
            <legend class="shiro-group-label">{{ t('settings.actions.formFields') }}</legend>
            <div v-for="(r, i) in rows" :key="i" class="field-row">
              <input
                class="shiro-input"
                :value="r.id"
                :aria-label="t('settings.actions.fieldId')"
                @change="setRow(i, { id: ($event.target as HTMLInputElement).value })"
              />
              <ShiroSelect
                :value="r.type"
                :aria-label="t('settings.actions.fieldType')"
                @change="setRow(i, { type: $event as FieldType })"
              >
                <option v-for="ft in FIELD_TYPES" :key="ft" :value="ft">{{ ft }}</option>
              </ShiroSelect>
              <input
                class="shiro-input"
                :value="r.label"
                :placeholder="t('settings.actions.fieldLabel')"
                :aria-label="t('settings.actions.fieldLabel')"
                @change="setRow(i, { label: ($event.target as HTMLInputElement).value })"
              />
              <input
                v-if="r.type === 'choice'"
                class="shiro-input"
                :value="(r.options ?? []).join(', ')"
                :placeholder="t('settings.actions.fieldOptions')"
                :aria-label="t('settings.actions.fieldOptions')"
                @change="
                  setRow(i, {
                    options: ($event.target as HTMLInputElement).value
                      .split(',')
                      .map((x) => x.trim())
                      .filter(Boolean),
                  })
                "
              />
              <button type="button" class="shiro-button" @click="removeRow(i)">
                {{ t('settings.actions.removeField') }}
              </button>
            </div>
            <button v-if="rows.length < 6" type="button" class="shiro-button" @click="addRow">
              {{ t('settings.actions.addField') }}
            </button>
          </fieldset>
          <fieldset class="surfaces">
            <legend class="shiro-group-label">{{ t('settings.actions.surfaces') }}</legend>
            <label v-for="s in SURFACES" :key="s">
              <input type="checkbox" :checked="surfaces.includes(s)" @change="toggleSurface(s)" />
              {{ t(`settings.actions.surface.${s}`) }}
            </label>
          </fieldset>
          <label class="wide">
            {{ t('settings.actions.prompt') }}
            <textarea
              ref="promptBox"
              v-model="prompt"
              class="shiro-input mono"
              rows="10"
              spellcheck="false"
              data-testid="action-prompt"
              @input="onPromptInput"
              @keydown="onPromptKey"
            />
          </label>
          <ul
            v-if="completions.length"
            class="completions"
            role="listbox"
            :aria-label="t('settings.actions.variablesLabel')"
          >
            <li v-for="(v, i) in completions" :key="v">
              <button
                type="button"
                role="option"
                :aria-selected="i === completionIndex"
                @mousedown.prevent
                @click="complete(v)"
              >
                {{ v }}
              </button>
            </li>
          </ul>
          <p class="hint">{{ t('settings.actions.variables') }}</p>
        </template>
        <template v-else>
          <label class="wide">
            {{ t('settings.actions.fileEn') }}
            <textarea v-model="text" class="shiro-input mono" rows="16" spellcheck="false" />
          </label>
          <label class="wide">
            {{ t('settings.actions.fileFr') }}
            <textarea v-model="fr" class="shiro-input mono" rows="6" spellcheck="false" />
          </label>
        </template>

        <ul v-if="problems.length" class="problems" role="status">
          <li v-for="(p, i) in problems" :key="i" :class="p.level">{{ p.message }}</li>
        </ul>

        <details v-if="preview" open class="preview">
          <summary>{{ t('settings.actions.preview') }}</summary>
          <pre>{{ preview.system }}</pre>
          <pre v-for="s in preview.steps" :key="s.id">{{ s.prompt }}</pre>
        </details>

        <div class="shiro-dialog-actions">
          <button type="button" class="shiro-button" :disabled="!result.ok" @click="showPreview">
            {{ t('settings.actions.preview') }}
          </button>
          <DialogClose class="shiro-button">{{ t('scene.cancel') }}</DialogClose>
          <button type="button" class="shiro-button primary" :disabled="!result.ok" @click="save">
            {{ t('settings.actions.save') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.fields {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0;
  border: 0;
  padding: 0;
}
.field-row {
  display: flex;
  gap: 6px;
  align-items: center;
}
.field-row .shiro-input {
  flex: 1;
  min-width: 0;
}
.check {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  font: var(--type-ui-body);
}
.completions {
  margin: 4px 0 0;
  padding: 4px;
  list-style: none;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
}
.completions button {
  width: 100%;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: 12px/1.5 var(--font-mono);
  text-align: left;
}
.completions button[aria-selected='true'] {
  background: var(--hover);
}
.action-editor {
  width: min(720px, calc(100 * var(--vw) - 32px));
  max-height: calc(100 * var(--vh) - 64px);
  overflow: auto;
}
.hint {
  margin: 0 0 12px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
label {
  display: grid;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.wide {
  margin-top: 10px;
}
.surfaces {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 10px 0 0;
  padding: 0;
  border: 0;
}
.surfaces label {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ink);
}
.mono {
  font-family: var(--font-mono);
  font-size: 12px;
  resize: vertical;
}
.problems {
  margin: 10px 0 0;
  padding-left: 18px;
  font: var(--type-ui-body);
}
.problems .error {
  color: var(--danger);
}
.problems .warning {
  color: var(--ink-muted);
}
.preview pre {
  max-height: 200px;
  overflow: auto;
  padding: 8px;
  border-radius: var(--radius-md);
  background: var(--paper-sunken);
  white-space: pre-wrap;
  font: 12px/1.5 var(--font-mono);
  color: var(--ink);
}
@media (max-width: 600px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
