<script setup lang="ts">
import { inLang } from '../../i18n/inLang'
import AiButton from '../base/AiButton.vue'
import {
  actionTitle,
  builtinAction,
  jobOf,
  trackerTemplates,
  tryScene,
  type Action,
  type NewReading,
} from '@shiro/ai'
import { ACTIONS_DIR, displayValue, lookups, parseFile, factTypeName, langOf } from '@shiro/core'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ShiroSelect from '../base/ShiroSelect.vue'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useAnalysisStore } from '../../stores/analysis'
import { useShiroStore } from '../../stores/shiro'
import { usePluginStoryStore } from '../../stores/pluginStory'
import { useStoryStore } from '../../stores/story'
import { useWorkspaceStore } from '../../stores/workspace'
import ModelNote from '../shell/ModelNote.vue'

// World › Trackers (docs/analysis section 12): what the writer follows through the book. Each
// tracker declares fact types, how they are found (a prompt and a `run` block), the checks over
// them and the views that show them. Run now reads every scene again; Try on this scene reads one
// without writing anything. New tracker starts from a template, saved in `.shiro/actions/` with
// the project, or with the series in a series. Shiro's own Knowledge is listed first.
const { t, locale } = useI18n()
const workspace = useWorkspaceStore()
const story = useStoryStore()
const analysis = useAnalysisStore()
const actions = useActionsStore()
const ai = useAiStore()
const shiro = useShiroStore()
const fromPlugins = usePluginStoryStore()

const titleOf = (x: { title?: unknown; title_fr?: unknown; id: string }) =>
  String(inLang(x, 'title', locale.value, true) || x.title || x.id)

interface TrackerRow {
  id: string
  /** The file in `.shiro/actions/`, or none for Shiro's own. */
  file: string | null
  title: string
  types: string[]
  checks: number
  /** Its reading, when it has a prompt. */
  action: Action | null
  shiro: boolean
  /** The plugin it comes from (docs/analysis 20.1). */
  plugin?: string
}

/** The folder new trackers go to: the series' in a series, else the project's. */
const home = computed(() => workspace.series?.fs ?? workspace.vault?.fs ?? null)
const files = ref<{ name: string; text: string }[]>([])
async function load() {
  const fs = home.value
  files.value = []
  if (!fs || !(await fs.exists(ACTIONS_DIR).catch(() => false))) return
  const out: { name: string; text: string }[] = []
  for (const e of await fs.list(ACTIONS_DIR))
    if (e.kind === 'file' && e.name.endsWith('.md') && !/\.(fr|de|es|hi|ja)\.md$/.test(e.name))
      out.push({ name: e.name, text: await fs.read(`${ACTIONS_DIR}/${e.name}`) })
  files.value = out
}
onMounted(load)
watch(() => workspace.vault, load)

const typeName = (id: string) => {
  const ft = story.types.find((x) => x.id === id)
  return ft ? factTypeName(ft, langOf(locale.value)) : id
}

const rows = computed<TrackerRow[]>(() => {
  const out: TrackerRow[] = []
  const ownIds = new Set<string>()
  for (const f of files.value) {
    let data: Record<string, unknown>
    try {
      data = parseFile(f.text).data
    } catch {
      continue
    }
    if (data.kind !== 'tracker') continue
    const id = typeof data.id === 'string' ? data.id : f.name.replace(/\.md$/, '')
    ownIds.add(id)
    const facts = Array.isArray(data.facts) ? (data.facts as { id?: unknown }[]) : []
    out.push({
      id,
      file: f.name,
      title: titleOf({ ...data, id }),
      types: facts.map((x) => String(x.id ?? '')).filter(Boolean),
      checks: Array.isArray(data.checks) ? data.checks.length : 0,
      action: actions.resolved.get(id)?.action.tracker ? actions.resolved.get(id)!.action : null,
      shiro: false,
    })
  }
  // Plugins' trackers, unless the project has its own of the same id (24).
  for (const f of fromPlugins.trackers) {
    let data: Record<string, unknown>
    try {
      data = parseFile(f.text).data
    } catch {
      continue
    }
    if (data.kind !== 'tracker') continue
    const id = typeof data.id === 'string' ? data.id : f.file.replace(/\.md$/, '')
    if (ownIds.has(id)) continue
    ownIds.add(id)
    const facts = Array.isArray(data.facts) ? (data.facts as { id?: unknown }[]) : []
    const r = actions.resolved.get(id)
    out.push({
      id,
      file: null,
      title: titleOf({ ...data, id }),
      types: facts.map((x) => String(x.id ?? '')).filter(Boolean),
      checks: Array.isArray(data.checks) ? data.checks.length : 0,
      action: r?.action.tracker ? r.action : null,
      shiro: false,
      plugin: inLang(f.plugin, 'name', locale.value) || f.plugin.name,
    })
  }
  // Shiro's Knowledge, unless the project has its own copy.
  if (!ownIds.has('knowledge')) {
    const k = builtinAction('knowledge')
    out.unshift({
      id: 'knowledge',
      file: null,
      title: actionTitle(k, langOf(locale.value)),
      types: ['knows', 'uses'],
      checks: 1,
      action: k,
      shiro: true,
    })
  }
  return out
})

const isOn = (id: string) => analysis.running.some((a) => a.id === id)
const announce = ref('')

function runNow(r: TrackerRow) {
  if (!r.action) return
  analysis.readAgain([r.id])
  announce.value = t('world.trackers.queued', { name: r.title })
}

// ---------------------------------------------------------------- Try on this scene

const scenes = computed(() => {
  void workspace.version
  return workspace.vault?.scenes() ?? []
})
const trying = ref<string | null>(null)
const tryScene_ = ref('')
const tried = ref<{ readings: NewReading[]; error?: string } | null>(null)
const tryState = ref<'idle' | 'busy' | 'no-model'>('idle')
function startTry(r: TrackerRow) {
  trying.value = trying.value === r.id ? null : r.id
  tried.value = null
  tryScene_.value = workspace.lastScene ?? scenes.value[0]?.id ?? ''
}
async function runTry(r: TrackerRow) {
  const b = shiro.book()
  if (!b || !r.action || !tryScene_.value || tryState.value === 'busy') return
  const m = await ai.handle('trackers')
  if (!m) {
    tryState.value = 'no-model'
    return
  }
  tryState.value = 'busy'
  const job = jobOf(b, r.action, tryScene_.value, analysis.file)
  tried.value = await tryScene(m, b, tryScene_.value, job).catch((e: Error) => ({
    readings: [],
    error: e.message,
  }))
  tryState.value = 'idle'
}
/** A reading as a line: who, what, the value, and for a mark its kind. */
function line(r: NewReading): string {
  const d = story.data
  const who =
    r.subject === 'reader'
      ? t('here.reader')
      : r.subject === 'passage'
        ? (story.markKinds.find((k) => k.id === r.key)?.name ?? r.key)
        : r.subject.startsWith('entry:') && d
          ? (lookups(d).entry.get(r.subject.slice(6))?.name ?? r.subject)
          : r.subject
  if (r.subject === 'passage') return who
  const value = d ? displayValue(d, r.value) : String(r.value ?? '')
  const stance = r.stance ? ` (${t(`here.stances.${r.stance}`)})` : ''
  const ends = r.until ? ` ${t('world.trackers.ends')}` : ''
  return `${who}, ${typeName(r.key)}: ${value}${stance}${ends}`
}

// ---------------------------------------------------------------- edit and new

const editing = ref<{ file: string; text: string; fresh: boolean } | null>(null)
const editError = ref('')
function edit(r: TrackerRow) {
  editError.value = ''
  if (r.file) {
    const f = files.value.find((x) => x.name === r.file)
    if (f) editing.value = { file: f.name, text: f.text, fresh: false }
    return
  }
  // Shiro's own: a copy in the project replaces it, as for analyzers (11.11).
  const k = trackerTemplates().find((x) => x.id === 'knowledge')
  if (k) editing.value = { file: 'knowledge.md', text: k.text, fresh: true }
}
const templates = computed(() => trackerTemplates())
const picking = ref(false)
const picked = ref('wounds')
function newTracker() {
  const tpl = templates.value.find((x) => x.id === picked.value)
  if (!tpl) return
  const taken = new Set(rows.value.map((r) => r.id))
  const base = tpl.id === 'blank' ? 'my-tracker' : tpl.id
  let id = base
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`
  const text = tpl.text.replace(/^id: .+$/m, `id: ${id}`)
  editing.value = { file: `${id}.md`, text, fresh: true }
  editError.value = ''
  picking.value = false
}
async function save() {
  const e = editing.value
  const fs = home.value
  if (!e || !fs) return
  let data: Record<string, unknown>
  try {
    data = parseFile(e.text).data
  } catch {
    editError.value = t('world.trackers.unreadable')
    return
  }
  if (data.kind !== 'tracker' || typeof data.id !== 'string') {
    editError.value = t('world.trackers.needKind')
    return
  }
  try {
    if (!(await fs.exists(ACTIONS_DIR))) await fs.mkdir(ACTIONS_DIR)
    await fs.write(`${ACTIONS_DIR}/${e.file}`, e.text)
  } catch {
    editError.value = t('values.failed')
    return
  }
  editing.value = null
  await Promise.all([load(), story.reload(), actions.reloadFiles()])
  announce.value = t('world.trackers.saved', { name: titleOf({ ...data, id: String(data.id) }) })
}
const problems = computed(() => {
  const e = editing.value
  if (!e) return []
  return actions.fileProblems.filter((p) => p.file.endsWith(e.file)).flatMap((p) => p.problems)
})
</script>

<template>
  <section class="trackers" :aria-label="t('world.trackers.title')">
    <h1>{{ t('world.trackers.title') }}</h1>
    <p class="lede">{{ t('world.trackers.lede') }}</p>
    <div class="tools">
      <button
        type="button"
        class="shiro-button"
        :aria-expanded="picking"
        data-testid="tracker-new"
        @click="picking = !picking"
      >
        {{ t('world.trackers.new') }}
      </button>
    </div>
    <form v-if="picking" class="pick" @submit.prevent="newTracker">
      <label class="row">
        <span>{{ t('world.trackers.template') }}</span>
        <ShiroSelect v-model="picked" :aria-label="t('world.trackers.template')">
          <option v-for="x in templates" :key="x.id" :value="x.id">
            {{ inLang(x, 'title', locale) || x.title }}
          </option>
        </ShiroSelect>
      </label>
      <button type="submit" class="shiro-button primary">{{ t('world.trackers.start') }}</button>
    </form>

    <section v-if="editing" class="editor" :aria-label="t('world.trackers.editing')">
      <label class="shiro-field">
        {{ t('world.trackers.file', { file: editing.file }) }}
        <textarea
          v-model="editing.text"
          class="shiro-input source"
          spellcheck="false"
          rows="22"
          data-testid="tracker-source"
        />
      </label>
      <p class="hint">{{ t('world.trackers.editHint') }}</p>
      <ul v-if="problems.length" class="problems">
        <li v-for="(p, i) in problems" :key="i" :class="p.level">{{ p.message }}</li>
      </ul>
      <p v-if="editError" class="err" role="alert">{{ editError }}</p>
      <div class="actions">
        <button type="button" class="shiro-button" @click="editing = null">
          {{ t('scene.cancel') }}
        </button>
        <button type="button" class="shiro-button primary" data-testid="tracker-save" @click="save">
          {{ t('world.trackers.save') }}
        </button>
      </div>
    </section>

    <ul class="list">
      <li v-for="r in rows" :key="r.id" class="tracker" :data-tracker="r.id">
        <header class="head">
          <h2>{{ r.title }}</h2>
          <span v-if="r.shiro" class="muted">{{ t('world.trackers.shiros') }}</span>
          <span v-else-if="r.plugin" class="muted" data-testid="tracker-plugin">{{
            t('world.trackers.fromPlugin', { name: r.plugin })
          }}</span>
          <span class="spacer" />
          <label v-if="r.action" class="on-off">
            <input
              type="checkbox"
              :checked="isOn(r.id)"
              :aria-label="t('world.trackers.onOf', { name: r.title })"
              @change="analysis.setOn(r.id, ($event.target as HTMLInputElement).checked)"
            />
            <span aria-hidden="true">{{ t('world.continuity.on') }}</span>
          </label>
        </header>
        <p class="what">
          {{
            t('world.trackers.declares', {
              types: r.types.map(typeName).join(', ') || t('world.trackers.noTypes'),
            })
          }}
          <template v-if="r.checks">
            {{ t('world.trackers.checks', { n: r.checks }, r.checks) }}</template
          >
        </p>
        <p v-if="!r.action" class="muted">{{ t('world.trackers.byHand') }}</p>
        <div class="row-actions">
          <button
            v-if="r.action"
            type="button"
            class="shiro-button"
            :disabled="!isOn(r.id)"
            :title="isOn(r.id) ? undefined : t('world.trackers.turnOn')"
            data-testid="tracker-run"
            @click="runNow(r)"
          >
            {{ t('world.trackers.run') }}
          </button>
          <button
            v-if="r.action && !ai.toolsOff"
            type="button"
            class="shiro-button"
            :aria-expanded="trying === r.id"
            data-testid="tracker-try"
            @click="startTry(r)"
          >
            {{ t('world.trackers.try') }}
          </button>
          <button type="button" class="shiro-button" data-testid="tracker-edit" @click="edit(r)">
            {{ r.shiro ? t('world.trackers.copy') : t('world.trackers.edit') }}
          </button>
        </div>
        <div v-if="trying === r.id" class="try">
          <label class="row">
            <span>{{ t('world.trackers.scene') }}</span>
            <ShiroSelect v-model="tryScene_" :aria-label="t('world.trackers.scene')">
              <option v-for="s in scenes" :key="s.id" :value="s.id">{{ s.title }}</option>
            </ShiroSelect>
          </label>
          <AiButton
            small
            :busy="tryState === 'busy'"
            data-testid="tracker-try-run"
            @click="runTry(r)"
          >
            {{ tryState === 'busy' ? t('world.trackers.trying') : t('world.trackers.tryRun') }}
          </AiButton>
          <ModelNote v-if="tryState === 'no-model'" />
          <template v-if="tried">
            <p v-if="tried.error" class="err" role="alert">{{ t('world.trackers.tryFailed') }}</p>
            <p v-else-if="!tried.readings.length" class="muted">
              {{ t('world.trackers.nothing') }}
            </p>
            <ul v-else class="tried" data-testid="tracker-tried">
              <li v-for="(x, i) in tried.readings" :key="i">
                <span>{{ line(x) }}</span>
                <q v-if="x.quote">{{ x.quote }}</q>
              </li>
            </ul>
            <p class="hint">{{ t('world.trackers.notWritten') }}</p>
          </template>
        </div>
      </li>
    </ul>
    <div class="sr-only" aria-live="polite">{{ announce }}</div>
  </section>
</template>

<style scoped>
.trackers {
  width: 100%;
  max-width: 760px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
h1 {
  margin: 0;
  font: var(--type-display);
  color: var(--ink);
}
h2 {
  margin: 0;
}
.lede,
.muted,
.hint,
.what {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.what {
  color: var(--ink);
}
.hint {
  font: var(--type-ui-meta);
}
.tools,
.row-actions,
.actions,
.pick {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.actions {
  justify-content: flex-end;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.list,
.tried,
.problems {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tracker {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.spacer {
  flex: 1;
}
/* A tick box and its word. It was named like the switch control, and base.css drew that control's
   knob and fixed width on the label, under the word. */
.on-off {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.source {
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.5;
  width: 100%;
  resize: vertical;
}
.try {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 6px;
}
.tried li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.tried q {
  color: var(--ink-muted);
}
.problems li {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.problems li.error,
.err {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
