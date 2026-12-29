<script setup lang="ts">
import {
  LABEL_COLORS,
  passFromTemplate,
  passQuestion,
  type BookAnswer,
  type PassFlow,
  scenesInPass,
  statusesFor,
  type LabelColor,
  type PassDef,
  type PassScope,
  type PassTemplate,
} from '@shiro/core'
import { X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePassChoices } from '../../composables/usePassChoices'
import { usePassesStore } from '../../stores/passes'
import { useUiStore } from '../../stores/ui'
import { usePluginsStore } from '../../stores/plugins'
import { useWorkspaceStore } from '../../stores/workspace'

// Adjust a pass (revision passes), for the writer who wants more than the list's defaults: its name
// and colour, the scenes it covers, its checklist and the plugins it turns on, then start it; every
// scene can get a snapshot first. The list in the Pass tool (PassStartList) chooses the pass.
const { t, locale } = useI18n()
const passes = usePassesStore()
const ui = useUiStore()
const plugins = usePluginsStore()
const workspace = useWorkspaceStore()

const open = computed({
  get: () => !!passes.starting,
  set: (v) => {
    if (!v) passes.starting = null
  },
})

const { pluginPasses, lang } = usePassChoices()

/** What the form edits: a new pass (from a template, a plugin, or blank) or an existing one. */
const editing = ref<string | null>(null)
const picked = ref<string>('')
const name = ref('')
const color = ref<LabelColor>('ochre')
const checklist = ref<string[]>([])
const question = ref('')
const bookChecks = ref<string[]>([])
const flow = ref<PassFlow>('direct')
const suggest = ref(false)
/** The answers the pass already has, by the check they answer. */
let answered = new Map<string, BookAnswer>()
const scope = ref<PassScope>({ kind: 'all' })
const chosenPlugins = ref<string[]>([])
const sentenceLevel = ref(false)
const snapshot = ref(true)
let from: string | undefined
/** The id a new pass takes: its template's or the plugin's pass id, made unique on save. */
let idHint: string | undefined
let skill: string | undefined
let actions: string[] | undefined

function fill(d: Omit<PassDef, 'id' | 'state'> & { id?: string }) {
  idHint = d.id
  name.value = d.name
  color.value = d.color
  checklist.value = [...d.checklist]
  question.value = d.question ?? passQuestion(d, lang.value) ?? ''
  bookChecks.value = [...(d.bookChecks ?? [])]
  flow.value = d.flow ?? 'direct'
  suggest.value = !!d.suggest
  answered = new Map(
    (d.bookChecks ?? []).flatMap((c, i) => (d.answers?.[i] ? [[c, d.answers[i]!] as const] : [])),
  )
  scope.value = structuredClone(d.scope)
  chosenPlugins.value = [...(d.plugins ?? [])]
  sentenceLevel.value = !!d.sentenceLevel
  from = d.from
  skill = d.skill
  actions = d.actions
}

function pick(key: string) {
  picked.value = key
  editing.value = null
  if (key === 'blank')
    fill({
      name: t('revise.start.blankName'),
      color: 'slate',
      checklist: [],
      scope: { kind: 'all' },
    })
  else if (key.startsWith('plugin:')) {
    const p = pluginPasses.value.find((x) => x.key === key)
    if (p) fill(p.def)
  } else if (key.startsWith('pass:')) {
    const d = passes.list.find((x) => x.id === key.slice(5))
    if (!d) return
    editing.value = d.id
    fill(d)
  } else fill(passFromTemplate(key as PassTemplate, lang.value))
}

watch(open, (o) => {
  if (!o) return
  const want = passes.starting?.template
  if (!want) pick('blank')
  else pick(passes.list.some((d) => d.id === want) ? `pass:${want}` : want)
  snapshot.value = true
})

const editingPass = computed(() => passes.list.find((d) => d.id === editing.value) ?? null)

// ---------------------------------------------------------------- scope

const chapters = computed(() => {
  void workspace.version
  const v = workspace.vault
  // Parts and chapters (Vault.bookFolders): a part's pass takes its chapters with it.
  return v ? v.bookFolders().map((f) => ({ id: f.node.id, title: f.title })) : []
})
const statuses = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? statusesFor(v.project) : []
})
const sceneCount = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? scenesInPass(v, { scope: { kind: 'all' } }).length : 0
})
function setScope(kind: PassScope['kind']) {
  if (kind === scope.value.kind) return
  if (kind === 'all') scope.value = { kind }
  else if (kind === 'chapters') scope.value = { kind, ids: [] }
  else if (kind === 'status') scope.value = { kind, values: [] }
}
function toggleIn(list: string[], x: string) {
  return list.includes(x) ? list.filter((y) => y !== x) : [...list, x]
}
function toggleChapter(id: string) {
  if (scope.value.kind === 'chapters')
    scope.value = { ...scope.value, ids: toggleIn(scope.value.ids, id) }
}
function toggleStatus(s: string) {
  if (scope.value.kind === 'status')
    scope.value = { ...scope.value, values: toggleIn(scope.value.values, s) }
}

// ---------------------------------------------------------------- checklist

const newCheck = ref('')
function addCheck() {
  const v = newCheck.value.trim()
  if (!v) return
  checklist.value = [...checklist.value, v]
  newCheck.value = ''
}
function removeCheck(i: number) {
  checklist.value = checklist.value.filter((_, k) => k !== i)
}
const newBookCheck = ref('')
function addBookCheck() {
  const v = newBookCheck.value.trim()
  if (!v) return
  bookChecks.value = [...bookChecks.value, v]
  newBookCheck.value = ''
}
function removeBookCheck(i: number) {
  bookChecks.value = bookChecks.value.filter((_, k) => k !== i)
}

// ---------------------------------------------------------------- plugins

/** Plugins that help a revision: those that bring passes, grammar, and any already chosen. */
const pluginChoices = computed(() => {
  const seen = new Set<string>()
  const helps = (p: (typeof plugins.installed)[number]) =>
    !!p.manifest.contributes.passes?.length ||
    p.manifest.id === 'com.meetshiro.grammar' ||
    chosenPlugins.value.includes(p.manifest.id)
  return [...plugins.inProject, ...plugins.installed, ...plugins.builtins]
    .filter((p) => !p.held)
    .filter((p) => !seen.has(p.manifest.id) && seen.add(p.manifest.id) && !p.blocked && helps(p))
    .map((p) => ({
      id: p.manifest.id,
      name: locale.value === 'fr' && p.manifest.nameFr ? p.manifest.nameFr : p.manifest.name,
    }))
})

// ---------------------------------------------------------------- order

/** An earlier pass not done yet, when starting a later one. */
const earlier = computed(() => {
  const i = editing.value
    ? passes.list.findIndex((d) => d.id === editing.value)
    : passes.list.length
  return passes.list.slice(0, i).find((d) => d.state !== 'done') ?? null
})

// ---------------------------------------------------------------- save

const valid = computed(
  () =>
    !!name.value.trim() &&
    (scope.value.kind !== 'chapters' || scope.value.ids.length > 0) &&
    (scope.value.kind !== 'status' || scope.value.values.length > 0),
)

function def(): Omit<PassDef, 'id' | 'state'> & { id?: string } {
  return {
    ...(!editing.value && idHint ? { id: idHint } : {}),
    name: name.value.trim(),
    color: color.value,
    checklist: checklist.value.map((c) => c.trim()).filter(Boolean),
    ...(question.value.trim() ? { question: question.value.trim() } : {}),
    ...bookOf(),
    flow: flow.value,
    ...(suggest.value ? { suggest: true } : {}),
    scope: scope.value,
    ...(from ? { from } : {}),
    ...(chosenPlugins.value.length ? { plugins: chosenPlugins.value } : {}),
    ...(skill ? { skill } : {}),
    ...(actions ? { actions } : {}),
    ...(sentenceLevel.value ? { sentenceLevel: true } : {}),
  }
}

/** The checks about the book, keeping the answers of those whose words did not change. */
function bookOf(): Pick<PassDef, 'bookChecks' | 'answers'> {
  const list = bookChecks.value.map((c) => c.trim()).filter(Boolean)
  if (!list.length) return {}
  const answers = list.map((c) => answered.get(c) ?? null)
  return { bookChecks: list, ...(answers.some(Boolean) ? { answers } : {}) }
}

async function save(startIt: boolean) {
  if (!valid.value) return
  const d = def()
  let id = editing.value
  if (id) {
    const { id: _drop, ...patch } = d
    void _drop
    await passes.update(id, {
      ...patch,
      sentenceLevel: !!d.sentenceLevel,
      question: d.question,
      bookChecks: d.bookChecks,
      answers: d.answers,
      suggest: d.suggest,
    })
  } else id = await passes.add(d)
  passes.starting = null
  if (startIt) {
    await passes.start(id, {
      snapshot: snapshot.value,
      snapshotName: t('revise.start.snapshotName', { name: d.name }),
    })
    ui.openSection('pass')
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog start-pass" data-testid="start-pass">
        <DialogTitle class="shiro-dialog-title">{{
          editingPass
            ? t('revise.start.editTitle', { name: editingPass.name })
            : t('revise.start.title')
        }}</DialogTitle>
        <div class="cols">
          <form class="form" @submit.prevent="save(!editingPass || editingPass.state !== 'active')">
            <label class="shiro-field">
              {{ t('revise.start.name') }}
              <input id="pass-name" v-model="name" class="shiro-input" name="name" />
            </label>
            <label class="shiro-field">
              {{ t('revise.start.question') }}
              <input
                id="pass-question"
                v-model="question"
                class="shiro-input"
                name="question"
                :placeholder="t('revise.start.questionHint')"
              />
            </label>
            <fieldset class="field inline">
              <legend class="shiro-group-label">{{ t('revise.start.colour') }}</legend>
              <div class="swatches">
                <label v-for="c in LABEL_COLORS" :key="c" class="swatch" :data-rv="c">
                  <input
                    v-model="color"
                    type="radio"
                    name="pass-colour"
                    :value="c"
                    :aria-label="t(`values.colours.${c}`)"
                  />
                  <i aria-hidden="true" />
                </label>
              </div>
            </fieldset>
            <fieldset class="field">
              <legend class="shiro-group-label">{{ t('revise.start.scope') }}</legend>
              <div class="chips">
                <button
                  type="button"
                  class="chip"
                  :class="{ on: scope.kind === 'all' }"
                  :aria-pressed="scope.kind === 'all'"
                  @click="setScope('all')"
                >
                  {{ t('revise.start.scopeAll', { n: sceneCount }) }}
                </button>
                <button
                  v-if="chapters.length"
                  type="button"
                  class="chip"
                  :class="{ on: scope.kind === 'chapters' }"
                  :aria-pressed="scope.kind === 'chapters'"
                  @click="setScope('chapters')"
                >
                  {{ t('revise.start.scopeChapters') }}
                </button>
                <button
                  type="button"
                  class="chip"
                  :class="{ on: scope.kind === 'status' }"
                  :aria-pressed="scope.kind === 'status'"
                  @click="setScope('status')"
                >
                  {{ t('revise.start.scopeStatus') }}
                </button>
              </div>
              <div v-if="scope.kind === 'chapters'" class="chips sub">
                <button
                  v-for="c in chapters"
                  :key="c.id"
                  type="button"
                  class="chip"
                  :class="{ on: scope.ids.includes(c.id) }"
                  :aria-pressed="scope.ids.includes(c.id)"
                  @click="toggleChapter(c.id)"
                >
                  {{ c.title }}
                </button>
              </div>
              <div v-if="scope.kind === 'status'" class="chips sub">
                <button
                  v-for="s in statuses"
                  :key="s"
                  type="button"
                  class="chip"
                  :class="{ on: scope.values.includes(s) }"
                  :aria-pressed="scope.values.includes(s)"
                  @click="toggleStatus(s)"
                >
                  {{ s }}
                </button>
              </div>
            </fieldset>
            <fieldset class="field">
              <legend class="shiro-group-label">{{ t('revise.start.bookChecks') }}</legend>
              <p class="hint">{{ t('revise.start.bookChecksHint') }}</p>
              <ul class="checks">
                <li v-for="(c, i) in bookChecks" :key="i">
                  <input
                    v-model="bookChecks[i]"
                    class="shiro-input"
                    :aria-label="t('revise.start.newBookCheck')"
                  />
                  <button
                    type="button"
                    class="x"
                    :aria-label="t('revise.start.removeCheck', { item: c })"
                    @click="removeBookCheck(i)"
                  >
                    <X :size="14" :stroke-width="1.8" />
                  </button>
                </li>
              </ul>
              <div class="add">
                <input
                  id="pass-new-book-check"
                  v-model="newBookCheck"
                  class="shiro-input"
                  :placeholder="t('revise.start.newBookCheck')"
                  :aria-label="t('revise.start.newBookCheck')"
                  @keydown.enter.prevent="addBookCheck"
                />
                <button
                  type="button"
                  class="shiro-button"
                  :disabled="!newBookCheck.trim()"
                  @click="addBookCheck"
                >
                  {{ t('revise.start.addCheck') }}
                </button>
              </div>
            </fieldset>
            <fieldset class="field">
              <legend class="shiro-group-label">{{ t('revise.start.checklist') }}</legend>
              <ul class="checks">
                <li v-for="(c, i) in checklist" :key="i">
                  <input
                    v-model="checklist[i]"
                    class="shiro-input"
                    :aria-label="t('revise.start.newCheck')"
                  />
                  <button
                    type="button"
                    class="x"
                    :aria-label="t('revise.start.removeCheck', { item: c })"
                    @click="removeCheck(i)"
                  >
                    <X :size="14" :stroke-width="1.8" />
                  </button>
                </li>
              </ul>
              <div class="add">
                <input
                  id="pass-new-check"
                  v-model="newCheck"
                  class="shiro-input"
                  :placeholder="t('revise.start.newCheck')"
                  :aria-label="t('revise.start.newCheck')"
                  @keydown.enter.prevent="addCheck"
                />
                <button
                  type="button"
                  class="shiro-button"
                  :disabled="!newCheck.trim()"
                  @click="addCheck"
                >
                  {{ t('revise.start.addCheck') }}
                </button>
              </div>
            </fieldset>
            <fieldset v-if="pluginChoices.length" class="field">
              <legend class="shiro-group-label">{{ t('revise.start.plugins') }}</legend>
              <label v-for="p in pluginChoices" :key="p.id" class="toggle">
                <input
                  type="checkbox"
                  :checked="chosenPlugins.includes(p.id)"
                  @change="chosenPlugins = toggleIn(chosenPlugins, p.id)"
                />
                {{ p.name }}
              </label>
            </fieldset>
            <fieldset class="field">
              <legend class="shiro-group-label">{{ t('revise.list.how') }}</legend>
              <label v-for="f in ['read-first', 'direct'] as const" :key="f" class="toggle">
                <input v-model="flow" type="radio" name="pass-flow" :value="f" />
                {{ t(`revise.list.flow.${f === 'read-first' ? 'readFirst' : f}`) }}
              </label>
              <label class="toggle">
                <input id="pass-suggest" v-model="suggest" type="checkbox" />
                {{ t('revise.list.suggest') }}
              </label>
            </fieldset>
            <label class="toggle">
              <input id="pass-sentence" v-model="sentenceLevel" type="checkbox" />
              {{ t('revise.start.sentenceLevel') }}
            </label>
            <label v-if="!editingPass?.snapshot" class="toggle">
              <input id="pass-snapshot" v-model="snapshot" type="checkbox" />
              {{ t('revise.start.snapshot') }}
            </label>
            <p v-if="earlier" class="hint warn">
              {{ t('revise.start.order', { name: earlier.name }) }}
            </p>
            <div class="shiro-dialog-actions">
              <DialogClose class="shiro-button" type="button">{{
                t('revise.start.cancel')
              }}</DialogClose>
              <button
                v-if="!editingPass"
                type="button"
                class="shiro-button"
                :disabled="!valid"
                @click="save(false)"
              >
                {{ t('revise.start.saveOnly') }}
              </button>
              <button
                v-if="editingPass?.state === 'active' || editingPass?.state === 'done'"
                type="submit"
                class="shiro-button primary"
                :disabled="!valid"
                @click.prevent="save(false)"
              >
                {{ t('revise.start.save') }}
              </button>
              <button
                v-else
                type="submit"
                class="shiro-button primary"
                :disabled="!valid"
                data-testid="start-pass-go"
              >
                {{ t('revise.start.startNamed', { name: name.trim() }) }}
              </button>
            </div>
          </form>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.start-pass {
  width: min(520px, calc(100 * var(--vw) - 32px));
}
.form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}
.field {
  margin: 0;
  padding: 0;
  border: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.field.inline {
  flex-direction: row;
  align-items: center;
  gap: var(--space-3);
}
.field.inline legend {
  float: left;
  margin: 0 var(--space-3) 0 0;
}
.swatches {
  display: flex;
  gap: var(--space-2);
}
.swatch {
  --rv: var(--label-slate);
  position: relative;
  width: 18px;
  height: 18px;
}
.swatch input {
  position: absolute;
  inset: 0;
  opacity: 0;
  margin: 0;
}
.swatch i {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--rv);
}
.swatch input:checked + i {
  box-shadow:
    0 0 0 2px var(--sheet),
    0 0 0 4px var(--ink);
}
.swatch input:focus-visible + i {
  outline: 2px solid var(--focus);
  outline-offset: 4px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.chips.sub {
  padding-left: var(--space-3);
}
.chip {
  padding: 4px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
}
.chip.on {
  border-color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--ink);
  font-weight: 600;
}
.checks {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.checks li,
.add {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}
.checks .shiro-input,
.add .shiro-input {
  flex: 1;
  min-width: 0;
}
/* The checks read as a list until one is clicked. */
.checks .shiro-input:not(:hover, :focus) {
  border-color: transparent;
  background: transparent;
}
.x {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
}
.x:hover {
  background: var(--hover);
  color: var(--ink);
}
.toggle {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.hint.warn {
  color: var(--warning);
}
.chip:focus-visible,
.x:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
[data-rv='vermilion'] {
  --rv: var(--label-vermilion);
}
[data-rv='ochre'] {
  --rv: var(--label-ochre);
}
[data-rv='moss'] {
  --rv: var(--label-moss);
}
[data-rv='indigo'] {
  --rv: var(--label-indigo);
}
[data-rv='plum'] {
  --rv: var(--label-plum);
}
</style>
