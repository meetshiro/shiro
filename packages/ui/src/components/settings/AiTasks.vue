<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { langOf } from '@shiro/core'
import {
  actionDescription,
  actionSource,
  actionTitle,
  BUILT_IN,
  BUILT_IN_IDS,
  SWITCHABLE,
  displayName,
  maxAvailable,
  profileOf,
  readsFiles,
  setupAllows,
  refKey,
  type Action,
  type ActionDraft,
  type Category,
  type ModelRef,
  type BuiltInId,
} from '@shiro/ai'
import {
  ArrowRight,
  ChevronRight,
  Clock,
  FilePlus,
  Glasses,
  Lock,
  MessageCircle,
  PenLine,
  RefreshCw,
  Search,
} from 'lucide-vue-next'
import { computed, onMounted, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useConfirm } from '../../composables/useConfirm'
import { usePluginsStore } from '../../stores/plugins'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import NewMenu, { type NewItem } from '../base/NewMenu.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import ActionDescribe from './ActionDescribe.vue'
import ActionEditor from './ActionEditor.vue'
import ActionRow from './ActionRow.vue'
import { sourceOf } from '../shell/modelSources'
import SourceIcon from '../shell/SourceIcon.vue'
import ChainEditor from './ai/ChainEditor.vue'
import LocalOffer from './ai/LocalOffer.vue'
import SetupTabs from './ai/SetupTabs.vue'
import ModelPicker from './ai/ModelPicker.vue'

// Settings › Models (decided on 2026-11-12, reshaped with AI Setups on 2026-11-16,
// picks 2B 3A): the AI Setups as tabs, and under the lit one its three categories, each a model
// with up to three fallbacks from any source. Below, what every setup shares: the chat's starting
// mode, the search model, pictures, and the actions, Shiro's built-in ones (the chat, Translate,
// titles…) and the action files, grouped by the category they fall back to. An action says "Same"
// unless set apart on a model of its own. Each action file's row unfolds its details, and one strip
// above the actions filters them by where they come from, searches them and makes new ones. The
// sources live on their own page, Providers.
const { t, locale } = useI18n()
const ai = useAiStore()
const actions = useActionsStore()
const backend = useBackend()
const route = useRoute()
const router = useRouter()
const workspace = useWorkspaceStore()
const plugins = usePluginsStore()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
onMounted(async () => {
  void ai.discover()
  void ai.loadBilling()
  // Opened from a project: its own actions are the ones shown, and previews read its scenes.
  const from = route.query.from
  if (typeof from === 'string' && workspace.currentId !== from) await workspace.open(from)
  // A link to an action opens it, in its category.
  const key = route.query.action
  const a = typeof key === 'string' ? actions.byKey(key) : null
  if (a) reveal(a)
})

function open(section: 'models' | 'keys' | 'plan' | 'plugins', query: Record<string, string> = {}) {
  void router.push({
    name: route.name ?? 'settings',
    params: { ...route.params, section },
    query: { ...route.query, ...query },
  })
}

// ---------------------------------------------------------------- categories

const CATS: Category[] = ['write', 'ask', 'behind']
const opened = ref<Set<string>>(new Set(['write']))
function toggle(c: string) {
  const next = new Set(opened.value)
  if (next.has(c)) next.delete(c)
  else next.add(c)
  opened.value = next
}
const catName = (c: Category) => t(`settings.ai.tasks.categories.${c}.title`)

const loc = computed(() => langOf(locale.value))

// ---------------------------------------------------------------- actions

type Tab = 'all' | 'shiro' | 'plugins' | 'mine'
const TABS: Tab[] = ['all', 'shiro', 'plugins', 'mine']
type Section = Action['kind'] | 'background'
const ICONS: Record<Section, Component> = {
  write: PenLine,
  rewrite: RefreshCw,
  analyze: Glasses,
  chat: MessageCircle,
  background: Clock,
}
const isOwn = (a: Action) => ['project', 'library', 'series', 'universe'].includes(a.plugin)
const tabOf = (a: Action): Exclude<Tab, 'all'> =>
  a.builtin ? 'shiro' : isOwn(a) ? 'mine' : 'plugins'
/** An analyzer on no menu runs by itself (docs/analysis section 11.1). */
const sectionOf = (a: Action): Section => (a.surfaces.length || !a.run ? a.kind : 'background')
const kindName = (s: Section) =>
  s === 'background' ? t('settings.actions.background') : t(`settings.actions.kinds.${s}`)
const categoryOfAction = (a: Action): Category => actions.useFor(a).category

/** One row of a category: a built-in action of Shiro's, or an action file. */
interface Entry {
  key: string
  tab: Exclude<Tab, 'all'>
  title: string
  description: string
  action?: Action
  id?: BuiltInId
}
const builtInTitle = (id: BuiltInId) => t(`settings.actions.builtin.${id}.title`)
const entries = computed<Entry[]>(() => [
  ...BUILT_IN_IDS.map((id) => ({
    key: BUILT_IN[id].key,
    tab: 'shiro' as const,
    title: builtInTitle(id),
    description: t(`settings.actions.builtin.${id}.hint`),
    id,
  })),
  ...actions.all.map((a) => ({
    key: a.key,
    tab: tabOf(a),
    title: actionTitle(a, loc.value),
    description: actionDescription(a, loc.value),
    action: a,
  })),
])
const categoryOfEntry = (e: Entry): Category =>
  e.id ? BUILT_IN[e.id].category : categoryOfAction(e.action!)
const editable = (a: Action) => a.plugin === 'project' || a.plugin === 'library'
const fromLabel = (a: Action) =>
  a.builtin
    ? ''
    : isOwn(a)
      ? t(`settings.actions.from.${a.plugin}`)
      : ([...plugins.installed, ...plugins.inProject, ...plugins.builtins].find(
          (p) => p.manifest.id === a.plugin,
        )?.manifest.name ?? a.plugin)

const tab = ref<Tab>('all')
const query = ref('')
/** The strip narrows the lists: every category with a match opens, with all of them shown. */
const filtering = computed(() => tab.value !== 'all' || !!query.value.trim())
const counts = computed(() =>
  Object.fromEntries(
    TABS.map((x) => [x, entries.value.filter((e) => x === 'all' || e.tab === x).length]),
  ),
)
/** Every action of each category, for its count. */
const allOf = computed(() => {
  const out: Record<Category, Entry[]> = { write: [], ask: [], behind: [] }
  for (const e of entries.value) out[categoryOfEntry(e)].push(e)
  return out
})
/** The actions each category lists: the strip's filter, those set apart first (pick 7A). */
const actionsOf = computed(() => {
  const q = query.value.trim().toLowerCase()
  const out = {} as Record<Category, Entry[]>
  for (const c of CATS)
    out[c] = allOf.value[c]
      .filter(
        (e) =>
          (tab.value === 'all' || e.tab === tab.value) &&
          (!q || `${e.title} ${e.description}`.toLowerCase().includes(q)),
      )
      .sort((x, y) => Number(!!pinOf(y)) - Number(!!pinOf(x)))
  return out
})
const pinOf = (e: { key: string }) => ai.models.actions?.[e.key] ?? null
const matches = computed(() => CATS.reduce((n, c) => n + actionsOf.value[c].length, 0))

const allShown = ref<Set<Category>>(new Set())
const SHOWN = 6
function shownActions(c: Category) {
  const list = actionsOf.value[c]
  return allShown.value.has(c) || filtering.value ? list : list.slice(0, SHOWN)
}
function showAll(c: Category) {
  const next = new Set(allShown.value)
  if (next.has(c)) next.delete(c)
  else next.add(c)
  allShown.value = next
}

/** The action whose details are unfolded under its row. */
const openKey = ref<string | null>(null)
/** Opens an action where it lives: its group's rows all shown, its details unfolded. */
function reveal(a: Action) {
  const c = categoryOfAction(a)
  if (!c) return
  allShown.value = new Set([...allShown.value, c])
  openKey.value = a.key
}

// The editor, for a copy, a change, or a new action.
const editorOpen = ref(false)
const source = ref<{
  text: string
  fr?: string
  where: 'project' | 'library'
  file?: string
} | null>(null)
const where = () => (workspace.vault ? 'project' : 'library') as 'project' | 'library'
function copy(a: Action) {
  const s = actionSource(a)
  source.value = { text: s.en, ...(s.fr ? { fr: s.fr } : {}), where: where() }
  editorOpen.value = true
}
function edit(a: Action) {
  const text = actions.sourceOf(a)
  if (text === null) return
  const fr =
    a.plugin === 'library'
      ? actions.library[`${a.id}.fr.md`]
      : actions.projectFiles[`${a.id}.fr.md`]
  source.value = {
    text,
    ...(fr ? { fr } : {}),
    where: a.plugin as 'project' | 'library',
    file: `${a.id}.md`,
  }
  editorOpen.value = true
}
function remove(a: Action) {
  ask({
    title: t('confirm.deleteTitle', { name: actionTitle(a, loc.value) }),
    message: t('confirm.action'),
    action: t('confirm.delete'),
    run: async () => {
      if (openKey.value === a.key) openKey.value = null
      await actions.removeCustom(a)
    },
  })
}
// A copy or a new action saved: show the writer's own, where it now lives.
watch(
  () => counts.value.mine ?? 0,
  (now, before) => {
    if (now > (before ?? 0)) {
      tab.value = 'mine'
      query.value = ''
    }
  },
)

const describing = ref(false)
const newItems = computed<NewItem[]>(() => [
  ...(ai.disabled
    ? []
    : [
        {
          id: 'describe',
          label: t('settings.actions.describe.item'),
          icon: AiMark,
          testid: 'new-describe',
          run: () => (describing.value = true),
        },
      ]),
  {
    id: 'blank',
    label: t('settings.actions.describe.blank'),
    icon: FilePlus,
    testid: 'new-blank',
    run: blank,
  },
])
function blank() {
  const s = actionSource(actions.find('tighter')!, 'my-rewrite')
  source.value = {
    text: s.en
      .replace(/title: .*\n/, 'title: My rewrite\n')
      .replace(/title_fr: .*\n/, '')
      .replace(/description_fr: .*\n/, ''),
    where: where(),
  }
  editorOpen.value = true
}
async function addDraft(d: Extract<ActionDraft, { ok: true }>, to: 'project' | 'library') {
  await actions.saveCustom(to, `${d.action.id}.md`, d.text)
  describing.value = false
  tab.value = 'mine'
  query.value = ''
  const a = actions.byKey(`${to}/${d.action.id}`)
  if (a) reveal(a)
}
function editDraft(d: ActionDraft, to: 'project' | 'library') {
  describing.value = false
  source.value = { text: d.text, where: to }
  editorOpen.value = true
}

/**
 * The AI Setup the page edits (pick 9B, "Models for [Balanced]" in the title): the one in the link,
 * else the open book's, else the one a new book starts on.
 */
const shownId = computed(() => {
  const q = route.query.setup
  return (typeof q === 'string' && ai.setupOf(q)?.id) || ai.activeSetup?.id
})
const shown = computed(() => ai.setupOf(shownId.value))
/** A Local setup offers models on this computer only. */
const allows = computed(() =>
  shown.value?.kind === 'local' ? (r: ModelRef) => setupAllows('local', r) : null,
)
/** The closed category's line: its first model, then "+N" with the fallbacks' sources (pick 1A). */
const chainOf = (c: Category) => ai.categoryChain(c, shownId.value)

// ---------------------------------------------------------------- built-in rows

/** Naming pictures needs a model that sees images: only those are offered for it. */
const sees = (r: ModelRef) => readsFiles(profileOf(r.provider, r.modelId)).includes('image')
const onlyFor = (e: Entry) => (e.id && BUILT_IN[e.id].sees ? sees : null)
/** Suggestions and the chat's opening can be switched off; the others have no switch. */
function builtInOn(id: BuiltInId): boolean | null {
  if (!SWITCHABLE.has(id)) return null
  return id === 'suggestions' ? ai.suggestions : ai.openingOn
}
function switchBuiltIn(id: BuiltInId, on: boolean) {
  if (id === 'suggestions') ai.suggestions = on
  if (id === 'opening') ai.opening = on
}
const ENTRY_ICON = (e: Entry) =>
  e.action
    ? ICONS[sectionOf(e.action)]
    : ICONS[e.id && BUILT_IN[e.id].quiet ? 'background' : BUILT_IN[e.id!].kind]

// ---------------------------------------------------------------- mode

/** Whether the Chat model can run Max. Max is locked for new conversations when it can't. */
const chatMax = computed(() => {
  const r = ai.refFor('chat')
  return !!r && maxAvailable(profileOf(r.provider, r.modelId))
})
const startMode = computed(() =>
  ai.defaultMode === 'max' && !chatMax.value ? 'auto' : ai.defaultMode,
)
function modeTitle(m: 'manual' | 'auto' | 'max') {
  if (m !== 'max' || chatMax.value) return t(`shiro.mode.${m}Hint`)
  const r = ai.refFor('chat')
  return r
    ? t('settings.ai.tasks.maxLocked', { model: displayName(r.provider, r.modelId) })
    : t('settings.ai.tasks.maxNoModel')
}

// ---------------------------------------------------------------- search

const value = (r: ModelRef | null | undefined) => (r ? refKey(r) : '')
/** The search model is its own choice, among search models only (docs/search, section 3.1). */
function setSearch(key: string) {
  ai.setSearch(ai.searchChoices.find((c) => refKey(c.ref) === key)?.ref ?? null)
}
</script>

<template>
  <p class="intro">{{ t('settings.ai.tasks.intro') }}</p>
  <p v-if="!ai.choices.length" class="none">{{ t('settings.ai.tasks.none') }}</p>

  <SetupTabs>
    <LocalOffer v-if="shown?.kind === 'local' && backend.local && shownId" :setup="shownId" />
    <div class="chains">
      <section
        v-for="c in CATS"
        :key="c"
        class="cat"
        :class="{ open: opened.has(c) }"
        :data-category="c"
        :data-testid="`category-${c}`"
      >
        <div class="cat-head">
          <button
            type="button"
            class="cat-toggle"
            :aria-expanded="opened.has(c)"
            :data-testid="`category-toggle-${c}`"
            @click="toggle(c)"
          >
            <ChevronRight class="chev" :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span class="what">
              <b>{{ catName(c) }}</b>
              <small>{{ t(`settings.ai.tasks.categories.${c}.hint`) }}</small>
            </span>
          </button>
          <ModelPicker
            :value="chainOf(c)[0] ?? null"
            :label="catName(c)"
            :placeholder="t('settings.ai.tasks.chain.none')"
            :testid="`category-model-${c}`"
            :only="allows"
            @pick="ai.setLead(c, $event, shownId)"
          />
          <span
            v-if="chainOf(c).length > 1"
            class="more"
            :title="
              chainOf(c)
                .slice(1)
                .map((r) => ai.nameOf(r))
                .join(', ')
            "
            :data-testid="`category-more-${c}`"
          >
            <SourceIcon
              v-for="(r, i) in chainOf(c).slice(1)"
              :key="i"
              :source="sourceOf(r)"
              :size="13"
            />+{{ chainOf(c).length - 1 }}
          </span>
        </div>
        <div v-if="opened.has(c)" class="cat-body">
          <div class="group-label" role="heading" aria-level="4">
            {{ t('settings.ai.tasks.chain.title') }}
          </div>
          <ChainEditor :category="c" :setup="shownId" :only="allows" />
        </div>
      </section>
    </div>
  </SetupTabs>

  <!-- What every setup shares (pick 3A): the chat's start, actions, pictures and search. -->
  <h3 class="every-title t-section-title" data-testid="every-setup">
    {{ t('setups.everySetup') }}
  </h3>
  <p class="every-hint">{{ t('setups.everySetupHint') }}</p>

  <div class="row plain">
    <span class="what">
      <b>{{ t('settings.ai.tasks.mode') }}</b>
    </span>
    <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.ai.tasks.mode')">
      <button
        v-for="m in ['manual', 'auto', 'max'] as const"
        :key="m"
        type="button"
        role="radio"
        :aria-checked="startMode === m"
        :class="{ on: startMode === m, locked: m === 'max' && !chatMax }"
        :aria-disabled="m === 'max' && !chatMax"
        :title="modeTitle(m)"
        @click="m === 'max' && !chatMax ? undefined : (ai.defaultMode = m)"
      >
        <Lock
          v-if="m === 'max' && !chatMax"
          class="mode-lock"
          :size="12"
          :stroke-width="2"
          aria-hidden="true"
        />{{ t(`shiro.mode.${m}`) }}
      </button>
    </div>
  </div>
  <div class="row plain">
    <span class="what">
      <b>{{ t('settings.ai.tasks.rows.search.title') }}</b>
      <small>{{
        ai.searchChoices.length
          ? t('settings.ai.tasks.rows.search.hint')
          : t('settings.ai.tasks.searchNone')
      }}</small>
    </span>
    <ShiroSelect
      class="search-select"
      :value="value(ai.models.search)"
      :aria-label="t('settings.ai.tasks.rows.search.title')"
      data-testid="search-model"
      @change="setSearch($event)"
    >
      <option value="">{{ t('settings.ai.tasks.automatic') }}</option>
      <option v-for="s in ai.searchChoices" :key="value(s.ref)" :value="value(s.ref)">
        {{ s.name }} · {{ t(`settings.ai.tasks.route.${s.ref.route}`) }}
      </option>
    </ShiroSelect>
  </div>
  <div class="row plain" data-testid="category-media">
    <span class="what">
      <b>{{ t('settings.ai.tasks.rows.making.title') }}</b>
      <small>{{ t('settings.ai.tasks.rows.making.hint') }}</small>
    </span>
    <button type="button" class="link" @click="open('keys')">
      {{ t('settings.ai.tasks.sources.manage')
      }}<ArrowRight :size="12" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>

  <div class="strip" data-testid="actions-strip">
    <div class="shiro-segmented" role="tablist" :aria-label="t('settings.actions.tabsLabel')">
      <button
        v-for="x in TABS"
        :key="x"
        type="button"
        role="tab"
        :aria-selected="tab === x"
        :data-testid="`actions-tab-${x}`"
        @click="tab = x"
      >
        {{ t(`settings.actions.tabs.${x}`) }}<span class="count">{{ counts[x] }}</span>
      </button>
    </div>
    <label class="search">
      <Search :size="16" :stroke-width="1.8" aria-hidden="true" />
      <input
        v-model="query"
        type="search"
        :placeholder="t('settings.actions.search')"
        :aria-label="t('settings.actions.search')"
      />
    </label>
    <NewMenu :items="newItems" :label="t('settings.actions.new')" data-testid="new-action" />
  </div>
  <ActionDescribe
    v-if="describing"
    :taken="actions.all.map((a) => a.id)"
    :project="!!workspace.vault"
    @add="addDraft"
    @edit="editDraft"
    @cancel="describing = false"
  />
  <p v-if="filtering && !matches" class="none" data-testid="actions-none">
    <template v-if="query.trim()">{{
      t('settings.actions.noMatch', { q: query.trim() })
    }}</template>
    <template v-else-if="tab === 'plugins'"
      >{{ t('settings.actions.nonePlugins') }}
      <button type="button" class="link" @click="open('plugins')">
        {{ t('settings.actions.browsePlugins') }}
      </button></template
    >
    <template v-else>{{ t('settings.actions.noneMine') }}</template>
  </p>

  <section
    v-for="c in CATS.filter((x) => actionsOf[x].length)"
    :key="c"
    class="actions-group"
    :data-testid="`actions-${c}`"
  >
    <div class="group-label" role="heading" aria-level="4">
      {{ catName(c) }}
    </div>
    <div class="actions-list">
      <ActionRow
        v-for="e in shownActions(c)"
        :key="e.key"
        :action="e.action"
        :builtin="
          e.id
            ? { key: e.key, title: e.title, description: e.description, on: builtInOn(e.id) }
            : undefined
        "
        :open="openKey === e.key"
        :icon="ENTRY_ICON(e)"
        :section="e.action ? kindName(sectionOf(e.action)) : ''"
        :from="e.action ? fromLabel(e.action) : ''"
        :own="!!e.action && isOwn(e.action)"
        :editable="!!e.action && editable(e.action)"
        @toggle="openKey = openKey === e.key ? null : e.key"
        @switch="switchBuiltIn(e.id!, $event)"
        @copy="copy"
        @edit="edit"
        @remove="remove"
      >
        <template #model>
          <ModelPicker
            :value="pinOf(e)"
            :label="t('settings.actions.model', { title: e.title })"
            :placeholder="t('settings.ai.tasks.same')"
            :ring="!!pinOf(e)"
            :clear="t('settings.ai.tasks.sameAs', { category: catName(c) })"
            :only="onlyFor(e)"
            :testid="e.id ? `action-model-${e.id}` : undefined"
            @pick="ai.pinAction(e.key, $event)"
          />
        </template>
      </ActionRow>
    </div>
    <button
      v-if="!filtering && actionsOf[c].length > SHOWN"
      type="button"
      class="link show-all"
      :data-testid="`show-all-${c}`"
      @click="showAll(c)"
    >
      {{
        allShown.has(c)
          ? t('settings.ai.tasks.showFewer')
          : t('settings.ai.tasks.showAll', { n: actionsOf[c].length })
      }}
    </button>
  </section>

  <ConfirmDialog
    v-model:open="askOpen"
    :title="asking?.title ?? ''"
    :message="asking?.message"
    :action="asking?.action ?? ''"
    :cancel="asking?.cancel"
    danger
    @confirm="confirmAsk"
  />
  <ActionEditor v-model:open="editorOpen" :source="source" />
</template>

<style scoped>
.intro {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none {
  margin: 0;
  font: var(--type-ui-body);
}
.link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink);
  cursor: pointer;
}
.link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.link {
  color: var(--ai);
}
.chains {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
/* The chains sit as white cards on the lit setup's sheet. */
.cat {
  border-radius: var(--radius-lg);
  background: var(--sheet);
}
.every-title {
  margin: 16px 0 0;
}
.every-hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.actions-group {
  display: flex;
  flex-direction: column;
}
.cat-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 12px 10px 6px;
}
.cat-toggle {
  display: flex;
  /* On a phone a long model name goes under the words, which keep their room. */
  flex: 1 1 200px;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  padding: 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.chev {
  flex: none;
  margin-top: 2px;
  color: var(--ink-faint);
  transition: transform 120ms ease;
}
.cat.open .chev {
  transform: rotate(90deg);
}
.what {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.what b {
  font: var(--type-ui-body-strong);
}
.what small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.more {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 2px;
  height: 24px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.cat-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 16px 14px 36px;
}
.group-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0 2px;
  padding: 4px 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.group-label .link {
  font: var(--type-ui-meta);
  text-transform: none;
  letter-spacing: 0;
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  padding: 4px 0;
  border-top: 1px solid var(--edge);
}
.group-label + .row {
  border-top: 0;
}
.row.action {
  min-height: 34px;
}
.row > :last-child {
  flex: none;
}
.search-select {
  width: 240px;
}
.strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: 8px;
}
.strip .shiro-segmented {
  flex: none;
}
.count {
  margin-left: 6px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.search {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--space-2);
  min-width: 160px;
  height: 34px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-faint);
}
.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
.search input::placeholder {
  color: var(--ink-faint);
}
.search:focus-within {
  box-shadow: 0 0 0 2px var(--focus);
}
.search input::-webkit-search-cancel-button {
  display: none;
}
/* Each category's actions sit on one island, like the old Actions page. */
.actions-list {
  display: flex;
  flex-direction: column;
  padding: 4px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.show-all {
  align-self: flex-start;
  margin-top: 6px;
}
.shiro-segmented button.locked {
  color: var(--ink-faint);
  cursor: default;
}
.mode-lock {
  margin-right: 4px;
  vertical-align: -1px;
}
@media (max-width: 699px) {
  .cat-head {
    flex-wrap: wrap;
  }
  .cat-body {
    padding-left: 16px;
  }
  .row {
    flex-wrap: wrap;
  }
}
</style>
