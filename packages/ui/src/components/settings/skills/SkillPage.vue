<script setup lang="ts">
import ShiroSelect from '../../base/ShiroSelect.vue'
import {
  SHORT_TOKENS,
  shortVersion,
  SKILL_KINDS,
  SKILL_NAME,
  skillFolderName,
  tokens,
  type Skill,
  type SkillKind,
} from '@shiro/ai'
import { CloudError, LANGUAGES, langOf } from '@shiro/core'
import { ChevronRight, Pencil } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRouter,
  type RouteLocationRaw,
} from 'vue-router'
import { useAiStore } from '../../../stores/ai'
import { useSkillsStore, type SkillDraft } from '../../../stores/skills'
import { useWorkspaceStore } from '../../../stores/workspace'
import AiButton from '../../base/AiButton.vue'
import ConfirmDialog from '../../base/ConfirmDialog.vue'
import IndexTabs, { type IndexTab } from '../../base/IndexTabs.vue'
import ModelNote from '../../shell/ModelNote.vue'
import SkillText from './SkillText.vue'

// A skill as a page (picks 1D 2A 3C 4A 5C 6A 7A 8A, 2026-12-09): its title and when to use it, then three tabs. Instructions is the skill itself, written as in Write (a Tiptap
// editor whose value stays Markdown, so SKILL.md keeps its format and its sections). Short version
// is the same editor with a ring that fills toward the ~300 tokens Guided models get, and Shiro can
// write it from the instructions. Settings holds the kind, the languages and a voice's own fields; a
// skill is always saved to the writer's library. Nothing is saved until Save (or Cmd/Ctrl+S); leaving with changes asks first.
// Settings › Skills shows it in place of the list; "Make a skill from this" shows it in a sheet.
const props = defineProps<{
  /** The skill being edited, or null for a new one. */
  editing: Skill | null
  /** Fields to start from: a duplicate, a learned skill, or empty for a new skill. */
  start: SkillDraft | null
  /** In a sheet over the book: no crumb back to the list, the sheet's own title instead. */
  sheet?: boolean
}>()
const emit = defineEmits<{ saved: [name: string]; close: [] }>()

const { t, n, locale } = useI18n()
const router = useRouter()
const skills = useSkillsStore()
const workspace = useWorkspaceStore()
const ai = useAiStore()

const empty = (): SkillDraft => ({
  name: '',
  title: '',
  description: '',
  kind: 'craft',
  languages: ['en', 'fr'],
  short: '',
  body: '',
})
function draftOf(s: Skill): SkillDraft {
  return {
    name: s.name,
    title: s.title ?? '',
    // Names in other languages are kept as they are; this page no longer edits them (pick 5C).
    ...(s.titleFr ? { titleFr: s.titleFr } : {}),
    description: s.description,
    ...(s.descriptionFr ? { descriptionFr: s.descriptionFr } : {}),
    kind: s.kind,
    languages: [...s.languages],
    short: s.short,
    body: s.body,
    inspiredBy: s.inspiredBy ?? '',
    files: { ...(s.files ?? {}) },
    ...(s.pov ? { pov: [...s.pov] } : {}),
    ...(s.banned ? { banned: [...s.banned] } : {}),
    ...(s.fingerprint ? { fingerprint: s.fingerprint } : {}),
  }
}

const d = ref<SkillDraft>(
  props.start ? { ...empty(), ...props.start } : props.editing ? draftOf(props.editing) : empty(),
)
/** The folder name follows the title until the writer edits it. */
const folderEdited = ref(!!props.editing || !!props.start?.name)
const error = ref<string | null>(null)
const busy = ref(false)
const tab = ref<'instructions' | 'short' | 'settings'>('instructions')

watch(
  () => d.value.title,
  (title) => {
    if (!folderEdited.value) d.value.name = skillFolderName(title ?? '')
  },
)

// ---------------------------------------------------------------- unsaved changes

const snapshot = () => JSON.stringify({ d: d.value })
let saved = snapshot()
const dirty = computed(() => snapshot() !== saved)
/** Set once the page may go (saved, or changes thrown away), so the guards let it. */
let leaving = false
const asking = ref(false)
/** Where the writer was going when asked: back to the list, or another page. */
let then: RouteLocationRaw | 'close' | null = null

function close() {
  if (dirty.value && !leaving) {
    then = 'close'
    asking.value = true
    return
  }
  leaving = true
  emit('close')
}
function discard() {
  leaving = true
  const go = then
  then = null
  if (go === 'close' || go === null) emit('close')
  else void router.push(go)
}
function guard(next: RouteLocationRaw) {
  if (!dirty.value || leaving) return true
  then = next
  asking.value = true
  return false
}
onBeforeRouteLeave((r) => guard(r.fullPath))
onBeforeRouteUpdate((r, from) => {
  // The list's own query (which skill is open) changing is this page closing itself.
  if (r.path === from.path && !leaving && r.query.skill === from.query.skill) return true
  return guard(r.fullPath)
})
function beforeUnload(e: BeforeUnloadEvent) {
  if (!dirty.value || leaving) return
  e.preventDefault()
}

// ---------------------------------------------------------------- fields

/** A comma-separated field over a list. */
const listField = (k: 'pov' | 'banned') =>
  computed({
    get: () => (d.value[k] ?? []).join(', '),
    set: (v: string) => {
      const list = v
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
      if (list.length) d.value[k] = list
      else delete d.value[k]
    },
  })
const povText = listField('pov')
const bannedText = listField('banned')

function toggleLanguage(l: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') {
  const has = d.value.languages.includes(l)
  if (has && d.value.languages.length === 1) return
  d.value.languages = has ? d.value.languages.filter((x) => x !== l) : [...d.value.languages, l]
}

/** The folder, shown as the file's path over the title; a click makes it a field. */
const folderOpen = ref(false)
const folderInput = ref<HTMLInputElement>()
async function editFolder() {
  folderOpen.value = true
  await nextTick()
  folderInput.value?.select()
}
const badFolder = computed(() => !!d.value.name && !SKILL_NAME.test(d.value.name))

/** The when-to-use line grows with its text. */
const when = ref<HTMLTextAreaElement>()
function fit() {
  const el = when.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
watch(
  () => d.value.description,
  () => void nextTick(fit),
)

// ---------------------------------------------------------------- short version

const shortCount = computed(() => tokens(d.value.short))
/** The ring's share of the budget, full at about 300 tokens. */
const shortShare = computed(() => Math.min(1, shortCount.value / SHORT_TOKENS))
const RING = 2 * Math.PI * 9
const writing = ref<'idle' | 'busy' | 'failed' | 'no-model'>('idle')
let stop: AbortController | null = null
const lang = computed(() => langOf(workspace.vault?.project.language ?? locale.value))
async function writeShort() {
  if (!d.value.body.trim() || writing.value === 'busy') return
  const m = await ai.handle('learn-voice')
  if (!m) {
    writing.value = 'no-model'
    return
  }
  writing.value = 'busy'
  stop = new AbortController()
  const r = await shortVersion({
    model: m,
    skill: {
      name: d.value.name,
      title: d.value.title,
      description: d.value.description,
      body: d.value.body,
    },
    lang: lang.value,
    signal: stop.signal,
  }).catch(() => null)
  const stopped = stop.signal.aborted
  stop = null
  if (stopped) return
  if (!r?.short) {
    writing.value = 'failed'
    return
  }
  d.value.short = r.short
  writing.value = 'idle'
}

// ---------------------------------------------------------------- tabs

const tabs = computed<IndexTab[]>(() => [
  {
    id: 'instructions',
    label: t('settings.skills.page.tabs.instructions'),
    testid: 'skill-tab-instructions',
  },
  { id: 'short', label: t('settings.skills.page.tabs.short'), testid: 'skill-tab-short' },
  { id: 'settings', label: t('settings.skills.page.tabs.settings'), testid: 'skill-tab-settings' },
])

// ---------------------------------------------------------------- save

function problem(): { text: string; tab?: typeof tab.value; folder?: boolean } | null {
  const x = d.value
  if (!x.title?.trim()) return { text: t('settings.skills.editor.needTitle') }
  if (!SKILL_NAME.test(x.name)) return { text: t('settings.skills.editor.badFolder'), folder: true }
  if (!x.description.trim()) return { text: t('settings.skills.editor.needDescription') }
  if (!x.body.trim()) return { text: t('settings.skills.editor.needBody'), tab: 'instructions' }
  const prev = props.editing
  const same = prev?.where === 'account' && prev.name === x.name
  const taken = skills.account.some((s) => s.name === x.name)
  if (taken && !same)
    return { text: t('settings.skills.editor.taken', { name: x.name }), folder: true }
  return null
}

async function save() {
  if (busy.value) return
  const p = problem()
  error.value = p?.text ?? null
  if (p) {
    if (p.tab) tab.value = p.tab
    if (p.folder) void editFolder()
    return
  }
  busy.value = true
  const x = d.value
  const clean: SkillDraft = {
    ...x,
    title: x.title?.trim(),
    description: x.description.trim(),
    short: x.short.trim(),
    body: x.body.trim(),
    ...(x.titleFr?.trim() ? { titleFr: x.titleFr.trim() } : { titleFr: undefined }),
    ...(x.descriptionFr?.trim()
      ? { descriptionFr: x.descriptionFr.trim() }
      : { descriptionFr: undefined }),
    ...(x.inspiredBy?.trim() ? { inspiredBy: x.inspiredBy.trim() } : { inspiredBy: undefined }),
    pov: x.kind === 'voice' && x.pov?.length ? x.pov : undefined,
    banned: x.banned?.length ? x.banned : undefined,
    fingerprint: x.kind === 'voice' ? x.fingerprint : undefined,
  }
  try {
    await skills.save(clean, 'library', props.editing)
    saved = snapshot()
    leaving = true
    emit('saved', clean.name)
    emit('close')
  } catch (e) {
    error.value =
      e instanceof CloudError && e.code === 'exists'
        ? t('settings.skills.exists', { name: clean.name })
        : (e as Error).message === 'offline'
          ? t('settings.skills.offline')
          : t('settings.skills.failed')
  } finally {
    busy.value = false
  }
}

/** Cmd/Ctrl+S saves, wherever the caret is on the page. */
function onKey(e: KeyboardEvent) {
  if (asking.value) return
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
    e.preventDefault()
    e.stopPropagation()
    void save()
  }
}
onMounted(() => {
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('beforeunload', beforeUnload)
  fit()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('beforeunload', beforeUnload)
  stop?.abort()
})

const fromGallery = computed(() => !!props.editing?.gallery)
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const saveKeys = isMac ? '⌘S' : 'Ctrl+S'
const pageTitle = computed(
  () =>
    d.value.title?.trim() ||
    (props.editing
      ? props.editing.title || props.editing.name
      : t('settings.skills.editor.newTitle')),
)

defineExpose({ close, dirty })
</script>

<template>
  <div class="skill-page" :class="{ sheet }" data-testid="skill-editor">
    <header class="top">
      <nav v-if="!sheet" class="crumb" :aria-label="t('settings.skills.page.crumb')">
        <button type="button" class="crumb-back" data-testid="skill-back" @click="close">
          {{ t('settings.sections.skills') }}
        </button>
        <ChevronRight :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span class="crumb-here">{{ pageTitle }}</span>
      </nav>
      <span v-else class="crumb-here">{{
        editing
          ? t('settings.skills.editor.editTitle', { name: pageTitle })
          : t('settings.skills.editor.newTitle')
      }}</span>
      <span v-if="dirty" class="unsaved" role="status" data-testid="skill-unsaved">
        <i aria-hidden="true" />{{ t('settings.skills.page.unsaved') }}
      </span>
      <div class="acts">
        <button type="button" class="shiro-button" @click="close">{{ t('scene.cancel') }}</button>
        <button
          type="button"
          class="shiro-button primary"
          :disabled="busy"
          :title="saveKeys"
          @click="save"
        >
          {{ t('settings.skills.editor.save') }}
        </button>
      </div>
    </header>

    <p v-if="fromGallery" class="note">{{ t('settings.skills.editor.galleryCopy') }}</p>

    <div class="head">
      <div class="path" :class="{ bad: badFolder }">
        <template v-if="folderOpen">
          <input
            ref="folderInput"
            v-model="d.name"
            class="folder-input"
            name="folder"
            :aria-label="t('settings.skills.editor.folder')"
            autocomplete="off"
            spellcheck="false"
            :size="Math.max(8, d.name.length + 1)"
            @input="folderEdited = true"
            @keydown.enter.prevent="folderOpen = false"
            @blur="folderOpen = false"
          />/SKILL.md
          <small class="folder-hint">{{ t('settings.skills.editor.folderHint') }}</small>
        </template>
        <button
          v-else
          type="button"
          class="path-button"
          :title="t('settings.skills.editor.folderHint')"
          :aria-label="t('settings.skills.page.editFolder', { name: d.name || '…' })"
          data-testid="skill-path"
          @click="editFolder"
        >
          <span>{{ d.name || t('settings.skills.page.folderEmpty') }}/SKILL.md</span>
          <Pencil :size="12" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <input
        v-model="d.title"
        class="title"
        name="title"
        :aria-label="t('settings.skills.editor.title')"
        :placeholder="t('settings.skills.page.titlePlaceholder')"
        autocomplete="off"
      />
      <textarea
        ref="when"
        v-model="d.description"
        class="when"
        name="description"
        rows="1"
        :aria-label="t('settings.skills.editor.description')"
        :placeholder="t('settings.skills.page.whenPlaceholder')"
        @keydown.enter.prevent
      />
    </div>

    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <IndexTabs
      class="skill-tabs"
      :tabs="tabs"
      :active="tab"
      :label="pageTitle"
      @select="tab = $event as typeof tab"
    >
      <div v-if="tab === 'instructions'" class="paper">
        <SkillText
          v-model="d.body"
          class="body"
          :label="t('settings.skills.editor.body')"
          :placeholder="t('settings.skills.page.bodyPlaceholder')"
          testid="skill-body"
        />
        <p class="hint">{{ t('settings.skills.page.bodyHint') }}</p>
      </div>

      <div v-else-if="tab === 'short'" class="paper">
        <div class="short-head">
          <svg class="short-ring" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" class="ring-track" />
            <circle
              cx="12"
              cy="12"
              r="9"
              class="ring-fill"
              :class="{ over: shortCount > SHORT_TOKENS }"
              :stroke-dasharray="RING"
              :stroke-dashoffset="RING * (1 - shortShare)"
            />
          </svg>
          <span
            class="count"
            :class="{ over: shortCount > SHORT_TOKENS }"
            data-testid="short-count"
            >{{ t('settings.skills.editor.shortCount', { n: n(shortCount) }) }}</span
          >
          <AiButton
            small
            class="write-short"
            :busy="writing === 'busy'"
            :disabled="!d.body.trim()"
            :title="d.body.trim() ? undefined : t('settings.skills.page.shortNeedsBody')"
            data-testid="skill-write-short"
            @click="writeShort"
          >
            {{
              d.short.trim()
                ? t('settings.skills.page.shortAgain')
                : t('settings.skills.page.shortWrite')
            }}
          </AiButton>
        </div>
        <ModelNote v-if="writing === 'no-model'" boxed />
        <p v-else-if="writing === 'failed'" class="error" role="alert">
          {{ t('settings.skills.page.shortFailed') }}
        </p>
        <SkillText
          v-model="d.short"
          class="body short"
          :label="t('settings.skills.editor.short')"
          :placeholder="t('settings.skills.page.shortPlaceholder')"
          testid="skill-short"
        />
        <p class="hint">{{ t('settings.skills.editor.shortHint') }}</p>
      </div>

      <div v-else class="settings">
        <div class="pair">
          <label class="shiro-field">
            {{ t('settings.skills.editor.kind') }}
            <ShiroSelect v-model="d.kind" name="kind">
              <option v-for="k in SKILL_KINDS" :key="k" :value="k as SkillKind">
                {{ t(`shiro.skill.kind.${k}`) }}
              </option>
            </ShiroSelect>
          </label>
          <fieldset class="shiro-field langs">
            <legend class="shiro-group-label">{{ t('settings.skills.editor.languages') }}</legend>
            <div class="checks">
              <label v-for="l in LANGUAGES" :key="l" class="check">
                <input
                  type="checkbox"
                  :checked="d.languages.includes(l)"
                  @change="toggleLanguage(l)"
                />
                {{ t(`languages.${l}`) }}
              </label>
            </div>
            <small>{{ t('settings.skills.page.languagesHint') }}</small>
          </fieldset>
        </div>

        <section v-if="d.kind === 'voice'" class="group" data-testid="skill-voice">
          <h4 class="shiro-group-label">{{ t('settings.skills.page.voice') }}</h4>
          <label class="shiro-field">
            {{ t('settings.skills.editor.pov') }}
            <input
              v-model.lazy="povText"
              class="shiro-input"
              name="pov"
              autocomplete="off"
              :placeholder="t('settings.skills.editor.povPlaceholder')"
            />
            <small>{{ t('settings.skills.editor.povHint') }}</small>
          </label>
          <label class="shiro-field">
            {{ t('settings.skills.editor.banned') }}
            <input v-model.lazy="bannedText" class="shiro-input" name="banned" autocomplete="off" />
            <small>{{ t('settings.skills.editor.bannedHint') }}</small>
          </label>
          <p v-if="d.fingerprint" class="hint" data-testid="voice-measured">
            {{ t('settings.skills.editor.measured', { n: n(d.fingerprint.words) }) }}
          </p>
        </section>

        <label v-if="d.kind === 'voice' || d.kind === 'style'" class="shiro-field">
          {{ t('settings.skills.editor.inspiredBy') }}
          <input v-model="d.inspiredBy" class="shiro-input" name="inspiredBy" />
          <small>{{ t('settings.skills.editor.inspiredHint') }}</small>
        </label>
      </div>
    </IndexTabs>

    <ConfirmDialog
      v-model:open="asking"
      :title="t('settings.skills.page.discardTitle')"
      :message="t('settings.skills.page.discardHint')"
      :action="t('settings.skills.page.discard')"
      :cancel="t('settings.skills.page.keepEditing')"
      danger
      @confirm="discard"
    />
  </div>
</template>

<style scoped>
.skill-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}
.top {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 36px;
}
.crumb {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 0 1 auto;
  color: var(--ink-faint);
  font: var(--type-ui-body);
}
.crumb-back {
  border: 0;
  padding: 2px 4px;
  margin-left: -4px;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  font: inherit;
  cursor: pointer;
}
.crumb-back:hover {
  color: var(--ink);
  background: var(--hover);
}
.crumb-here {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink);
  font: var(--type-ui-body);
  font-weight: 600;
}
.unsaved {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.unsaved i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--vermilion);
}
.acts {
  display: flex;
  gap: 8px;
  margin-left: auto;
  flex: none;
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.path {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0 2px;
  font: var(--type-mono-count);
  color: var(--ink-faint);
}
.path-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 2px 4px;
  margin-left: -4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.path-button span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.path-button svg {
  opacity: 0;
  transition: opacity 0.12s;
}
.path-button:hover,
.path-button:focus-visible {
  color: var(--ink-muted);
  background: var(--hover);
}
.path-button:hover svg,
.path-button:focus-visible svg {
  opacity: 1;
}
.path.bad,
.path.bad .path-button {
  color: var(--danger);
}
.folder-input {
  padding: 1px 4px;
  margin-left: -4px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
  font: inherit;
}
.folder-hint {
  flex-basis: 100%;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.title {
  width: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-scene-title);
  font-family: var(--font-sans);
  font-size: 30px;
  line-height: 38px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.when {
  width: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  resize: none;
  overflow: hidden;
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  font-size: 15px;
  line-height: 22px;
}
.title::placeholder,
.when::placeholder {
  color: var(--ink-faint);
}
.title:focus-visible,
.when:focus-visible {
  box-shadow: 0 1px 0 var(--line-strong);
}
.error {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.index-tabs.skill-tabs {
  --index-page: var(--sheet-sunken);
}
/* The text sits on its own sheet of paper on the tab's page. */
.paper {
  display: flex;
  flex-direction: column;
  gap: var(--space-3, 12px);
}
.body {
  min-height: 320px;
  padding: 20px 24px;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: 0 0 0 1px var(--edge);
  font: var(--type-ui-body);
  font-size: 15px;
  line-height: 1.6;
}
.body.short {
  min-height: 140px;
}
.body :deep(h2) {
  font-size: 1.2em;
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.short-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.short-ring {
  width: 26px;
  height: 26px;
  transform: rotate(-90deg);
  flex: none;
}
.short-ring circle {
  fill: none;
  stroke-width: 3;
}
.ring-track {
  stroke: var(--line-strong);
}
.ring-fill {
  stroke: var(--ai);
  stroke-linecap: round;
  transition: stroke-dashoffset 0.25s ease-out;
}
.ring-fill.over {
  stroke: var(--warning);
}
.count {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.count.over {
  color: var(--warning);
}
.write-short {
  margin-left: auto;
}
.settings {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  max-width: 640px;
}
.settings .shiro-field {
  margin: 0;
}
.pair {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.pair > * {
  flex: 1 1 220px;
}
.langs {
  margin: 0;
  padding: 0;
  border: 0;
}
.langs legend {
  margin-bottom: 6px;
  padding: 0;
}
.checks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.group {
  display: flex;
  flex-direction: column;
  gap: var(--space-3, 12px);
  padding-top: var(--space-4);
  border-top: 1px solid var(--line);
}
.group h4 {
  margin: 0;
}
@media (max-width: 600px) {
  .top {
    flex-wrap: wrap;
  }
  .body {
    padding: 16px;
  }
  .title {
    font-size: 24px;
    line-height: 30px;
  }
}
</style>
