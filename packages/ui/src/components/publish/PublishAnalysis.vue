<script setup lang="ts">
import { fieldLabel, fieldOptions } from '@shiro/ai'
import { langOf } from '@shiro/core'
import {
  actionDescription,
  actionTitle,
  type Action,
  type FormField,
  type Resolved,
} from '@shiro/ai'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionsStore } from '../../stores/actions'
import { useAnalysisStore } from '../../stores/analysis'
import ShiroSelect from '../base/ShiroSelect.vue'
import ActionEditor from '../settings/ActionEditor.vue'

// Publish › AI for this project, the reading part (docs/analysis section 21.1): each analyzer with
// its switch, trigger, settings, Edit and Reset, and where it comes from; then Clear. When Shiro may
// read sits above it in PublishAi, since it is the same project setting.
const { t, locale } = useI18n()
const actions = useActionsStore()
const analysis = useAnalysisStore()
const loc = computed(() => langOf(locale.value))

const analyzers = computed(() =>
  [...analysis.list].sort(
    (a, b) =>
      Number(a.origin !== 'shiro') - Number(b.origin !== 'shiro') ||
      a.action.id.localeCompare(b.action.id),
  ),
)
const open = ref<string | null>(null)
const confirmingClear = ref(false)
const cleared = ref(false)

function on(r: Resolved) {
  return analysis.running.some((a) => a.id === r.action.id)
}
function origin(r: Resolved): string {
  if (r.edited) return t('analysis.origin.edited')
  if (r.replacesShiro) return t('analysis.origin.replaces')
  return t(`analysis.origin.${r.origin}`)
}
function trigger(a: Action): string {
  return t(`analysis.on.${a.run?.on ?? 'manual'}`)
}
const value = (a: Action, f: FormField) =>
  analysis.prefsOf(a.id)?.settings?.[f.id] ?? f.default ?? (f.type === 'toggle' ? false : '')
function optionLabel(f: FormField, o: string) {
  const i = f.options?.indexOf(o) ?? -1
  return (i >= 0 && fieldOptions(f, langOf(loc.value))[i]) || o
}
const label = (f: FormField) => fieldLabel(f, langOf(loc.value))
function set(a: Action, f: FormField, e: Event) {
  const el = e.target as HTMLInputElement
  const v = f.type === 'toggle' ? el.checked : f.type === 'number' ? Number(el.value) : el.value
  void analysis.setSetting(a.id, f.id, v)
}

const lastRun = (id: string) => analysis.last[id]
const when = (iso: string) =>
  new Date(iso).toLocaleTimeString(loc.value, { hour: '2-digit', minute: '2-digit' })

// Edit opens the project's copy in the action editor; Reset deletes it.
const editorOpen = ref(false)
const source = ref<{ text: string; fr?: string; where: 'project'; file: string } | null>(null)
async function edit(r: Resolved) {
  const a = await analysis.edit(r.action.id)
  if (!a) return
  const text = actions.projectFiles[`${a.id}.md`]
  if (text === undefined) return
  const fr = actions.projectFiles[`${a.id}.fr.md`]
  source.value = { text, ...(fr ? { fr } : {}), where: 'project', file: `${a.id}.md` }
  editorOpen.value = true
}

const reread = computed(() => analysis.reread)
const rereadName = computed(() => {
  const id = reread.value?.analyzers[0]
  const a = id ? analysis.list.find((r) => r.action.id === id)?.action : undefined
  return a ? actionTitle(a, loc.value) : ''
})

async function clearAll() {
  await analysis.clearAll()
  confirmingClear.value = false
  cleared.value = true
}
</script>

<template>
  <div
    v-if="reread"
    class="reread"
    role="alertdialog"
    aria-labelledby="reread-text"
    data-testid="analysis-reread"
  >
    <p id="reread-text">
      {{
        t(
          'analysis.reread.ask',
          {
            name: rereadName,
            n: reread.scenes.length,
            words: reread.words.toLocaleString(loc),
          },
          reread.scenes.length,
        )
      }}
      {{ reread.local ? t('analysis.reread.free') : t('analysis.reread.paid') }}
    </p>
    <div class="buttons">
      <button
        type="button"
        class="shiro-button primary"
        @click="analysis.readAgain(reread.analyzers, reread.scenes)"
      >
        {{ t('analysis.reread.yes') }}
      </button>
      <button type="button" class="shiro-button" @click="analysis.notNow()">
        {{ t('analysis.reread.notNow') }}
      </button>
    </div>
  </div>

  <section class="shiro-island">
    <h3 class="t-section-title">{{ t('analysis.analyzers') }}</h3>
    <p v-if="!analyzers.length" class="none">{{ t('analysis.none') }}</p>
    <div v-for="r in analyzers" :key="r.action.id" class="analyzer" :data-analyzer="r.action.id">
      <div class="row">
        <div class="what">
          <b>{{ actionTitle(r.action, loc) }}</b>
          <span class="kind">{{ origin(r) }}</span>
          <span v-if="!r.background" class="kind">{{ t('analysis.byHand') }}</span>
          <small>{{ actionDescription(r.action, loc) }}</small>
          <small>
            {{ trigger(r.action) }}
            <template v-if="lastRun(r.action.id)">
              ·
              {{
                lastRun(r.action.id)!.ok
                  ? t('analysis.lastRun', { time: when(lastRun(r.action.id)!.when) })
                  : t('analysis.failed', { error: lastRun(r.action.id)!.error ?? '' })
              }}
            </template>
          </small>
          <small v-if="r.shiroNewer" class="note">{{ t('analysis.shiroNewer') }}</small>
        </div>
        <button
          v-if="r.background && r.action.run?.on !== 'manual' && r.action.run?.on !== 'off'"
          type="button"
          role="switch"
          class="switch"
          :aria-checked="on(r)"
          :aria-label="t('analysis.switch', { title: actionTitle(r.action, loc) })"
          @click="analysis.setOn(r.action.id, !on(r))"
        />
      </div>
      <div class="buttons">
        <button
          v-if="r.action.settings.length"
          type="button"
          class="link"
          :aria-expanded="open === r.action.id"
          :aria-controls="`settings-${r.action.id}`"
          @click="open = open === r.action.id ? null : r.action.id"
        >
          {{ t('analysis.settings') }}
        </button>
        <button type="button" class="link" @click="edit(r)">{{ t('analysis.edit') }}</button>
        <button
          v-if="r.origin === 'project' && (r.edited || r.replacesShiro)"
          type="button"
          class="link"
          @click="analysis.reset(r.action.id)"
        >
          {{ t('analysis.reset') }}
        </button>
        <button
          v-if="!r.background"
          type="button"
          class="link"
          @click="analysis.useHere(r.action.id)"
        >
          {{ t('analysis.useHere') }}
        </button>
        <button
          v-if="r.background && on(r)"
          type="button"
          class="link"
          @click="analysis.readAgain([r.action.id])"
        >
          {{ t('analysis.readAgain') }}
        </button>
      </div>
      <div
        v-if="open === r.action.id"
        :id="`settings-${r.action.id}`"
        class="settings"
        role="group"
        :aria-label="t('analysis.settingsOf', { title: actionTitle(r.action, loc) })"
      >
        <label v-for="f in r.action.settings" :key="f.id" class="setting">
          <span>{{ label(f) }}</span>
          <ShiroSelect
            v-if="f.type === 'choice'"
            :value="String(value(r.action, f))"
            :name="`${r.action.id}-${f.id}`"
            @change="(v: string) => analysis.setSetting(r.action.id, f.id, v)"
          >
            <option v-for="o in f.options ?? []" :key="o" :value="o">
              {{ optionLabel(f, o) }}
            </option>
          </ShiroSelect>
          <textarea
            v-else-if="f.type === 'longtext'"
            class="shiro-input"
            rows="2"
            :name="`${r.action.id}-${f.id}`"
            :value="String(value(r.action, f))"
            @change="set(r.action, f, $event)"
          />
          <input
            v-else-if="f.type === 'toggle'"
            type="checkbox"
            :name="`${r.action.id}-${f.id}`"
            :checked="value(r.action, f) === true"
            @change="set(r.action, f, $event)"
          />
          <input
            v-else
            class="shiro-input"
            :type="f.type === 'number' ? 'number' : 'text'"
            :name="`${r.action.id}-${f.id}`"
            :value="String(value(r.action, f))"
            @change="set(r.action, f, $event)"
          />
        </label>
      </div>
    </div>
    <ul v-if="analysis.problems.length" class="problems" role="list">
      <li v-for="p in analysis.problems" :key="`${p.id}:${p.message}`">
        {{ t('analysis.problem', { id: p.id, message: p.message }) }}
      </li>
    </ul>
  </section>

  <section class="shiro-island">
    <h3 class="t-section-title">{{ t('analysis.clear.title') }}</h3>
    <p class="shiro-island-hint">{{ t('analysis.clear.hint') }}</p>
    <div
      v-if="confirmingClear"
      class="buttons"
      role="group"
      :aria-label="t('analysis.clear.title')"
    >
      <button type="button" class="shiro-button primary" @click="clearAll">
        {{ t('analysis.clear.confirm') }}
      </button>
      <button type="button" class="shiro-button" @click="confirmingClear = false">
        {{ t('analysis.clear.cancel') }}
      </button>
    </div>
    <button v-else type="button" class="shiro-button" @click="confirmingClear = true">
      {{ t('analysis.clear.button') }}
    </button>
    <p v-if="cleared" class="note" role="status">{{ t('analysis.clear.done') }}</p>
  </section>

  <ActionEditor v-model:open="editorOpen" :source="source" />
</template>

<style scoped>
.intro,
.none {
  margin: 0 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.note {
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.reread {
  display: grid;
  gap: 10px;
  margin: 0 0 16px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--ai-soft);
  color: var(--ink);
  font: var(--type-ui-body);
}
.reread p {
  margin: 0;
}
.analyzer {
  padding: 10px 0;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.what {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
}
.what small {
  flex-basis: 100%;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.kind {
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--lift);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 6px;
}
.link:hover {
  color: var(--ink);
  text-decoration: underline;
}
.link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.settings {
  display: grid;
  gap: 10px;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.setting {
  display: grid;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.setting .shiro-select,
.setting .shiro-input {
  max-width: 320px;
}
.shiro-segmented {
  flex: none;
  justify-self: start;
}
.problems {
  margin: 10px 0 0;
  padding-left: 18px;
  font: var(--type-ui-body);
  color: var(--danger);
}
.row > div:first-child > b {
  display: inline;
  min-height: 0;
}
.row > div:first-child > b::after {
  content: none;
}
</style>
