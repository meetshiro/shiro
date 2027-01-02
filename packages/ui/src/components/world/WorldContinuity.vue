<script setup lang="ts">
import { inLang } from '../../i18n/inLang'
import AiButton from '../base/AiButton.vue'
import { checkContinuity, checkedRules } from '@shiro/ai'
import {
  fromContinuity,
  serializeFile,
  SEVERITIES,
  TEMPLATES,
  type CheckDef,
  type Finding,
  type Severity,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import ShiroSelect from '../base/ShiroSelect.vue'
import { useWorld } from '../../composables/useWorld'
import { useAiStore } from '../../stores/ai'
import { useAiWorkStore } from '../../stores/aiWork'
import { useShiroStore } from '../../stores/shiro'
import { useStoryStore } from '../../stores/story'
import { usePluginStoryStore } from '../../stores/pluginStory'
import { useWorkspaceStore } from '../../stores/workspace'
import ModelNote from '../shell/ModelNote.vue'

// World › Checks (docs/analysis 13.8, today's Continuity view, renamed): every finding, by check,
// with its passages, Open and Dismiss. Each check can be turned off in this project and its
// severity changed; New check makes one from a template or a query, saved as a file of kind
// `check` (13.2, 13.4) with the project, or with the series in a series. Shiro's pass over the
// text against the World and earlier books stays, as an AI check.
const { t, te, locale } = useI18n()
const workspace = useWorkspaceStore()
const story = useStoryStore()
const ai = useAiStore()
const shiro = useShiroStore()
const router = useRouter()
const w = useWorld()

const AI_CHECK = 'continuity-text'
const REVIEW = 'knowledge-review'
const RULES = 'world-rules'
const prefs = computed(() => story.findingsFile.checks)
const title = (c: Pick<CheckDef, 'title' | 'titleFr' | 'id'>) =>
  inLang(c, 'title', locale.value) || c.title || c.id

const showDismissed = ref(false)
/** The open book's findings; in a series, All books shows every book's (4.3). */
const allBooks = ref(false)
const here = computed(() => {
  void workspace.version
  return new Set(workspace.vault?.scenes().map((n) => n.id) ?? [])
})
const shown = computed(() =>
  story.findings.filter(
    (f) => allBooks.value || !f.passages.length || f.passages.some((p) => here.value.has(p.scene)),
  ),
)
const open = computed(() => shown.value.filter((f) => !story.isDismissed(f.id)))
const dismissed = computed(() => shown.value.filter((f) => story.isDismissed(f.id)))

/** Every check with its open findings, Shiro's AI pass last. */
const groups = computed(() => {
  const list: { id: string; title: string; check: CheckDef | null; findings: Finding[] }[] =
    story.checks.map((c) => ({
      id: c.id,
      title: title(c),
      check: c,
      findings: open.value.filter((f) => f.check === c.id),
    }))
  const known = new Set(list.map((g) => g.id))
  const rest = open.value.filter((f) => !known.has(f.check))
  for (const id of [...new Set(rest.map((f) => f.check))])
    list.push({
      id,
      title:
        id === AI_CHECK
          ? t('world.continuity.aiTitle')
          : id === REVIEW
            ? t('world.continuity.reviewTitle')
            : id === RULES
              ? t('world.continuity.rulesTitle')
              : id,
      check: null,
      findings: rest.filter((f) => f.check === id),
    })
  return list
})

const isOn = (id: string) => prefs.value[id]?.on !== false
const severityOf = (c: CheckDef) => prefs.value[c.id]?.severity ?? c.severity

const dismiss = (id: string) => story.dismiss(id, shiro.book()?.hooks?.writer?.())
const restore = (id: string) => story.restore(id)

const state = ref<'idle' | 'busy' | 'failed' | 'no-model'>('idle')
async function check() {
  const b = shiro.book()
  if (!b || state.value === 'busy') return
  const m = await ai.handle('continuity')
  if (!m) {
    state.value = 'no-model'
    return
  }
  state.value = 'busy'
  const found = await checkContinuity(m, b).catch(() => null)
  if (found) {
    await story.setResults(AI_CHECK, found.map(fromContinuity))
    useAiWorkStore().did(m.id, 'checked')
    useAiWorkStore().did(m.id, 'flagged', found.length)
  }
  state.value = found ? 'idle' : 'failed'
}

/** Knowledge's review (8.3): each chapter with what its characters know at its start. */
const reviewState = ref<'idle' | 'busy' | 'failed' | 'no-model'>('idle')
async function review() {
  if (reviewState.value === 'busy') return
  const m = await ai.handle('continuity')
  if (!m) {
    reviewState.value = 'no-model'
    return
  }
  reviewState.value = 'busy'
  const r = await story.reviewKnowledge(m).catch(() => ({ ok: false, found: 0 }))
  reviewState.value = r.ok ? 'idle' : 'failed'
  if (r.ok) announce.value = t('world.continuity.reviewed', { n: r.found }, r.found)
}
/** World rules (13.6): the scenes that name each rule the writer switched on. */
const hasRules = computed(() => {
  void workspace.worldVersion
  const b = shiro.book()
  return !!b && checkedRules(b).length > 0
})
const rulesState = ref<'idle' | 'busy' | 'failed' | 'no-model'>('idle')
async function checkRules() {
  if (rulesState.value === 'busy') return
  const m = await ai.handle('continuity')
  if (!m) {
    rulesState.value = 'no-model'
    return
  }
  rulesState.value = 'busy'
  const r = await story.checkRules(m).catch(() => ({ ok: false, found: 0 }))
  rulesState.value = r.ok ? 'idle' : 'failed'
  if (r.ok) announce.value = t('world.continuity.rulesRead', { n: r.found }, r.found)
}
/** The rule a finding is about, when it still exists. */
const ruleOf = (f: Finding) =>
  f.check === RULES && f.subjects?.[0] ? (workspace.world?.get(f.subjects[0]) ?? null) : null

/** A statement found in two scenes, proposed as a secret (8.1). */
async function makeSecret(f: Finding) {
  const w = workspace.world
  const text = typeof f.data?.secret === 'string' ? f.data.secret : ''
  if (!w || !text) return
  const name = text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text
  await w.create('secret', name, { statement: text, truth: 'true' })
  workspace.touchWorld()
  await story.dismiss(f.id, shiro.book()?.hooks?.writer?.())
  announce.value = t('world.continuity.secretMade', { name })
}

function openScene(id: string) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}

// ---------------------------------------------------------------- New check

const making = ref(false)
const form = ref({
  how: 'template' as 'template' | 'query',
  title: '',
  severity: 'warning' as Severity,
  template: 'within',
  params: {} as Record<string, string>,
  for: '',
  expect: '',
  message: '',
})
const formError = ref('')
// Shiro's templates, then plugins' (docs/analysis 20.2), each with the parameters it declares.
const fromPlugins = usePluginStoryStore()
const templates = computed(() => [
  ...TEMPLATES.filter((x) => !x.params.some((p) => p.type === 'speeds')).map((x) => ({
    id: x.id,
    title: t(`world.continuity.templates.${x.id}`),
    params: x.params,
  })),
  ...fromPlugins.templates.map((x) => ({
    id: x.id,
    title: t('world.continuity.pluginTemplate', {
      name: inLang(x.template, 'title', locale.value) || x.template.title,
      plugin: x.plugin.name,
    }),
    params: x.template.params ?? [],
  })),
])
const picked = computed(() => templates.value.find((x) => x.id === form.value.template) ?? null)

function startNew() {
  making.value = true
  formError.value = ''
  form.value = { ...form.value, title: '', params: {}, for: '', expect: '', message: '' }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'check'

async function saveNew() {
  const f = form.value
  const name = f.title.trim()
  if (!name) {
    formError.value = t('world.continuity.needTitle')
    return
  }
  const taken = new Set(story.checks.map((c) => c.id))
  let id = slug(name)
  for (let i = 2; taken.has(id); i++) id = `${slug(name)}-${i}`
  const data: Record<string, unknown> = { id, kind: 'check', title: name, severity: f.severity }
  if (f.how === 'template') {
    data.template = f.template
    for (const p of picked.value?.params ?? []) {
      const raw = (f.params[p.id] ?? '').trim()
      if (!raw) {
        if (!p.optional) {
          formError.value = t('world.continuity.needParam', { name: paramLabel(p.id) })
          return
        }
        continue
      }
      data[p.id] = p.type === 'number' ? Number(raw) : raw
    }
  } else {
    if (!f.for.trim() || !f.expect.trim()) {
      formError.value = t('world.continuity.needQuery')
      return
    }
    data.for = f.for.trim()
    data.expect = f.expect.trim()
    if (f.message.trim()) data.message = f.message.trim()
  }
  const g = workspace.series
  const fs = g?.fs ?? workspace.vault?.fs
  if (!fs) return
  try {
    if (!(await fs.exists('.shiro/actions'))) await fs.mkdir('.shiro/actions')
    await fs.write(`.shiro/actions/${id}.md`, serializeFile(data, ''))
  } catch {
    formError.value = t('values.failed')
    return
  }
  await story.reload()
  if (!story.checks.some((c) => c.id === id)) {
    formError.value = t('world.continuity.unreadable')
    return
  }
  making.value = false
  announce.value = t('world.continuity.added', { name })
}

const paramLabel = (id: string) =>
  te(`world.continuity.params.${id}`) ? t(`world.continuity.params.${id}`) : id
const announce = ref('')
</script>

<template>
  <section class="continuity" :aria-label="t('world.continuity.title')">
    <h1>{{ t('world.continuity.title') }}</h1>
    <p class="lede">{{ t('world.continuity.lede') }}</p>
    <div class="tools">
      <AiButton v-if="!ai.toolsOff" small :busy="state === 'busy'" @click="check">
        {{ state === 'busy' ? t('world.continuity.checking') : t('world.continuity.check') }}
      </AiButton>
      <AiButton
        v-if="!ai.toolsOff"
        small
        :busy="reviewState === 'busy'"
        data-testid="knowledge-review"
        @click="review"
      >
        {{
          reviewState === 'busy' ? t('world.continuity.reviewing') : t('world.continuity.review')
        }}
      </AiButton>
      <AiButton
        v-if="!ai.toolsOff && hasRules"
        small
        :busy="rulesState === 'busy'"
        @click="checkRules"
      >
        {{
          rulesState === 'busy' ? t('world.continuity.rulesReading') : t('world.continuity.rules')
        }}
      </AiButton>
      <label v-if="workspace.series" class="on-off">
        <input v-model="allBooks" type="checkbox" />
        <span>{{ t('world.continuity.allBooks') }}</span>
      </label>
      <button type="button" class="shiro-button" :aria-expanded="making" @click="startNew">
        {{ t('world.continuity.new') }}
      </button>
      <span v-if="state === 'failed'" class="err" role="alert">{{
        t('world.continuity.failed')
      }}</span>
      <ModelNote
        v-else-if="state === 'no-model' || reviewState === 'no-model' || rulesState === 'no-model'"
      />
      <span v-if="reviewState === 'failed' || rulesState === 'failed'" class="err" role="alert">{{
        t('world.continuity.reviewFailed')
      }}</span>
    </div>

    <form
      v-if="making"
      class="new"
      :aria-label="t('world.continuity.new')"
      @submit.prevent="saveNew"
    >
      <label class="row">
        <span>{{ t('world.continuity.name') }}</span>
        <input v-model="form.title" class="shiro-input" />
      </label>
      <fieldset class="how">
        <legend class="sr-only">{{ t('world.continuity.how') }}</legend>
        <label
          ><input v-model="form.how" type="radio" value="template" />{{
            t('world.continuity.fromTemplate')
          }}</label
        >
        <label
          ><input v-model="form.how" type="radio" value="query" />{{
            t('world.continuity.fromQuery')
          }}</label
        >
      </fieldset>
      <template v-if="form.how === 'template'">
        <label class="row">
          <span>{{ t('world.continuity.template') }}</span>
          <ShiroSelect v-model="form.template" :aria-label="t('world.continuity.template')">
            <option v-for="x in templates" :key="x.id" :value="x.id">{{ x.title }}</option>
          </ShiroSelect>
        </label>
        <label v-for="p in picked?.params ?? []" :key="p.id" class="row">
          <span
            >{{ paramLabel(p.id)
            }}<template v-if="p.optional"> {{ t('world.continuity.optional') }}</template></span
          >
          <input
            v-model="form.params[p.id]"
            class="shiro-input"
            :type="p.type === 'number' ? 'number' : 'text'"
            :list="
              p.type === 'fact' ? 'check-facts' : p.type === 'entry' ? 'check-entries' : undefined
            "
            :placeholder="p.type === 'query' ? t('world.continuity.queryHint') : undefined"
          />
        </label>
      </template>
      <template v-else>
        <label class="row">
          <span>{{ t('world.continuity.for') }}</span>
          <input
            v-model="form.for"
            class="shiro-input"
            :placeholder="t('world.continuity.forHint')"
          />
        </label>
        <label class="row">
          <span>{{ t('world.continuity.expect') }}</span>
          <input
            v-model="form.expect"
            class="shiro-input"
            :placeholder="t('world.continuity.expectHint')"
          />
        </label>
        <label class="row">
          <span>{{ t('world.continuity.message') }}</span>
          <input
            v-model="form.message"
            class="shiro-input"
            :placeholder="t('world.continuity.messageHint', { name: '{{title}}' })"
          />
        </label>
      </template>
      <label class="row">
        <span>{{ t('world.continuity.severity') }}</span>
        <ShiroSelect v-model="form.severity" :aria-label="t('world.continuity.severity')">
          <option v-for="s in SEVERITIES" :key="s" :value="s">
            {{ t(`world.continuity.severities.${s}`) }}
          </option>
        </ShiroSelect>
      </label>
      <datalist id="check-facts">
        <option v-for="ft in story.types" :key="ft.id" :value="ft.id" />
      </datalist>
      <datalist id="check-entries">
        <option v-for="e in workspace.world?.list() ?? []" :key="e.id" :value="e.name" />
      </datalist>
      <p v-if="formError" class="err" role="alert">{{ formError }}</p>
      <div class="actions">
        <button type="button" class="shiro-button" @click="making = false">
          {{ t('scene.cancel') }}
        </button>
        <button type="submit" class="shiro-button primary">{{ t('world.continuity.save') }}</button>
      </div>
    </form>

    <p v-if="!open.length" class="muted" data-testid="continuity-none">
      {{ t('world.continuity.none') }}
    </p>
    <section
      v-for="g in groups"
      :key="g.id"
      class="group"
      :class="{ off: !isOn(g.id) }"
      :aria-label="g.title"
      :data-check="g.id"
    >
      <header class="head">
        <h2>{{ g.title }}</h2>
        <span class="count">{{
          t('world.continuity.count', { n: g.findings.length }, g.findings.length)
        }}</span>
        <template v-if="g.check">
          <ShiroSelect
            :model-value="severityOf(g.check)"
            class="severity"
            :aria-label="t('world.continuity.severityOf', { name: g.title })"
            @update:model-value="(s: string) => story.setCheck(g.id, { severity: s as Severity })"
          >
            <option v-for="s in SEVERITIES" :key="s" :value="s">
              {{ t(`world.continuity.severities.${s}`) }}
            </option>
          </ShiroSelect>
          <label class="on-off">
            <input
              type="checkbox"
              :checked="isOn(g.id)"
              :aria-label="t('world.continuity.onOf', { name: g.title })"
              @change="story.setCheck(g.id, { on: ($event.target as HTMLInputElement).checked })"
            />
            <span aria-hidden="true">{{ t('world.continuity.on') }}</span>
          </label>
        </template>
      </header>
      <ul v-if="g.findings.length" class="list">
        <li
          v-for="f in g.findings"
          :key="f.id"
          class="finding"
          :class="[f.severity, { ai: f.by === 'ai' }]"
          data-testid="continuity-finding"
          :data-finding="f.id"
        >
          <div class="body">
            <p class="msg">
              <span class="sr-only">{{ t(`world.continuity.severities.${f.severity}`) }}: </span
              >{{ f.message }}
            </p>
            <p v-for="p in f.passages" :key="p.scene + (p.quote ?? '')" class="passage">
              <button type="button" class="link" @click="openScene(p.scene)">{{ p.title }}</button>
              <span v-if="p.quote" class="quote">“{{ p.quote }}”</span>
            </p>
            <p v-if="ruleOf(f)" class="passage">
              {{ t('world.continuity.againstRule') }}
              <button type="button" class="link" @click="w.openEntry(ruleOf(f)!.id)">
                {{ ruleOf(f)!.name }}
              </button>
            </p>
          </div>
          <button
            v-if="typeof f.data?.secret === 'string'"
            type="button"
            class="link"
            data-testid="make-secret"
            @click="makeSecret(f)"
          >
            {{ t('world.continuity.makeSecret') }}
          </button>
          <button type="button" class="link" @click="dismiss(f.id)">
            {{ t('world.continuity.dismiss') }}
          </button>
        </li>
      </ul>
    </section>

    <button
      v-if="dismissed.length"
      type="button"
      class="link muted-link"
      :aria-expanded="showDismissed"
      @click="showDismissed = !showDismissed"
    >
      {{ t('world.continuity.dismissed', { n: dismissed.length }) }}
    </button>
    <ul v-if="showDismissed" class="list">
      <li v-for="f in dismissed" :key="f.id" class="finding gone">
        <p class="msg">{{ f.message }}</p>
        <button type="button" class="link" @click="restore(f.id)">
          {{ t('world.continuity.restore') }}
        </button>
      </li>
    </ul>
    <div class="sr-only" aria-live="polite">{{ announce }}</div>
  </section>
</template>

<style scoped>
.continuity {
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
.muted {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font: var(--type-ui-body);
}
.err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
.new {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.row {
  display: grid;
  grid-template-columns: 140px 1fr;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.how {
  display: flex;
  gap: 16px;
  margin: 0;
  padding: 0;
  border: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.how label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.group.off h2 {
  color: var(--ink-faint);
}
.head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.count {
  flex: 1;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
/* On a phone each check's name keeps a line to itself, its count and settings under it. */
@media (max-width: 699px) {
  .head {
    flex-wrap: wrap;
  }
  .head h2 {
    flex: 1 0 100%;
  }
}
.severity {
  width: auto;
}
/* A tick box and its word. It was named like the switch control, and base.css drew that control's
   knob and fixed width on the label, under the word. */
.on-off {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.finding {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  border-left: 2px solid var(--line-control);
  background: var(--sheet-sunken);
}
.finding.error {
  border-left-color: var(--danger);
}
.finding.warning {
  border-left-color: var(--warning);
}
.finding.ai {
  border-left-color: var(--ai);
}
.finding.gone .msg {
  color: var(--ink-muted);
}
.msg {
  margin: 0 0 4px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.passage {
  margin: 2px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.quote {
  margin-left: 6px;
}
.muted-link {
  align-self: flex-start;
  color: var(--ink-muted);
}
</style>
