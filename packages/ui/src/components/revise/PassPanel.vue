<script setup lang="ts">
import { isDue, type Comment, type PassDef, plainMarkdown } from '@shiro/core'
import { ChevronDown, ChevronUp, FileText, Plus } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useCommentsStore } from '../../stores/comments'
import { usePassesStore } from '../../stores/passes'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import LetterDialog from './LetterDialog.vue'
import PassControls from './PassControls.vue'
import PassStartList from './PassStartList.vue'
import PassUnderway from './PassUnderway.vue'
import ReportCard from '../report/ReportCard.vue'

// Revision passes over the whole project, in the panel of what the sheet shows. With no pass running: the list to
// start one. During a pass: how far it has got, its controls, and every other pass, folded away.
// Beside it, the Worklist of tasks from comments, Shiro's findings and editorial letters.
// A scene's own checklist is on the scene page (ScenePass).
const { t, d } = useI18n()
const passes = usePassesStore()
const comments = useCommentsStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const route = useRoute()
const router = useRouter()

const tab = ref<'pass' | 'worklist'>('pass')

const sceneId = computed(() => {
  const q = route.query.scene
  return typeof q === 'string' ? q : workspace.lastScene
})
const active = computed(() => passes.active)

const removing = ref<PassDef | null>(null)
async function remove() {
  const p = removing.value
  removing.value = null
  if (p) await passes.remove(p.id)
}

// ---------------------------------------------------------------- the worklist

const show = ref<'open' | 'done' | 'all'>('open')
const letterOpen = ref(false)
const today = new Date().toISOString().slice(0, 10)
const shownTasks = computed(() =>
  comments.tasks.filter((c) =>
    show.value === 'all' ? true : show.value === 'done' ? !!c.resolved : !c.resolved,
  ),
)
/** Tasks grouped by pass, in pass order, those with no pass last. */
const groups = computed(() => {
  const out: { id: string; name: string; color?: string; tasks: Comment[] }[] = []
  for (const p of passes.list) {
    const tasks = shownTasks.value.filter((c) => c.task?.pass === p.id)
    if (tasks.length) out.push({ id: p.id, name: p.name, color: p.color, tasks })
  }
  const known = new Set(passes.list.map((p) => p.id))
  const rest = shownTasks.value.filter((c) => !c.task?.pass || !known.has(c.task.pass))
  if (rest.length) out.push({ id: '', name: t('worklist.groupNone'), tasks: rest })
  return out
})
const dayOf = (s: string) => d(new Date(`${s}T12:00:00`), 'short')
const sourceOf = (c: Comment) => c.task?.from ?? (c.source === 'shiro' ? 'shiro' : c.source)
const titleOf = (id: string) => workspace.vault?.node(id)?.title ?? id

function reveal(c: Comment) {
  comments.active = c.id
  if (sceneId.value === c.doc || !workspace.vault?.node(c.doc)) return
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: c.doc },
  })
}
const say = ref('')

/** Opens a scene of the pass in Write (a task's, or the first one reading marked). */
function openScene(id: string) {
  if (sceneId.value === id || !workspace.vault?.node(id)) return
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}
</script>

<template>
  <section class="pass-panel" :aria-label="t('revise.panel.tab')" data-testid="pass-panel">
    <div class="tabs" role="tablist">
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'pass'"
        :class="{ on: tab === 'pass' }"
        @click="tab = 'pass'"
      >
        {{ t('revise.panel.pass') }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'worklist'"
        :class="{ on: tab === 'worklist' }"
        data-testid="worklist-tab"
        @click="tab = 'worklist'"
      >
        {{ t('revise.panel.worklist') }}
        <span v-if="comments.tasks.filter((c) => !c.resolved).length" class="count">{{
          comments.tasks.filter((c) => !c.resolved).length
        }}</span>
      </button>
    </div>

    <div v-if="tab === 'pass' && !active" class="body">
      <ReportCard />
      <PassStartList />
      <details v-if="passes.list.length" class="box more" data-testid="revision-colours">
        <summary>{{ t('revise.colours.title') }}</summary>
        <div class="more-body">
          <label v-for="k in ['all', 'current', 'hidden'] as const" :key="k" class="opt">
            <input
              type="radio"
              name="revision-colours"
              :checked="ui.revision.show === k"
              @change="ui.setRevision({ show: k })"
            />
            {{ t(`revise.colours.${k}`) }}
          </label>
          <label class="opt">
            <input
              type="checkbox"
              :checked="ui.revision.deletions"
              @change="ui.setRevision({ deletions: ($event.target as HTMLInputElement).checked })"
            />
            {{ t('revise.colours.deletions') }}
          </label>
          <label class="opt">
            <input
              type="checkbox"
              :checked="ui.revision.outside"
              @change="ui.setRevision({ outside: ($event.target as HTMLInputElement).checked })"
            />
            {{ t('revise.colours.outside') }}
          </label>
        </div>
      </details>
    </div>

    <div v-else-if="tab === 'pass' && active" class="body">
      <PassUnderway :pass="active" @open="openScene" />
      <ReportCard />

      <PassControls />

      <details class="box more">
        <summary>{{ t('revise.panel.all') }}</summary>
        <div class="more-body">
          <ul class="passes">
            <li v-for="(p, i) in passes.list" :key="p.id" :data-rv="p.color">
              <span class="pname"><i class="sw" aria-hidden="true" />{{ p.name }}</span>
              <span class="pstate">{{ t(`revise.states.${p.state}`) }}</span>
              <span class="mini" aria-hidden="true"
                ><i :style="{ width: `${Math.round(passes.progress(p).ratio * 100)}%` }"
              /></span>
              <span class="pacts">
                <button
                  v-if="p.state !== 'active' && p.state !== 'done'"
                  type="button"
                  class="link"
                  @click="passes.starting = { template: p.id }"
                >
                  {{ p.state === 'paused' ? t('revise.panel.resume') : t('revise.panel.start') }}
                </button>
                <button
                  type="button"
                  class="icon"
                  :disabled="i === 0"
                  :aria-label="t('revise.panel.up', { name: p.name })"
                  @click="passes.move(p.id, -1)"
                >
                  <ChevronUp :size="14" :stroke-width="1.8" />
                </button>
                <button
                  type="button"
                  class="icon"
                  :disabled="i === passes.list.length - 1"
                  :aria-label="t('revise.panel.down', { name: p.name })"
                  @click="passes.move(p.id, 1)"
                >
                  <ChevronDown :size="14" :stroke-width="1.8" />
                </button>
                <button type="button" class="link danger" @click="removing = p">
                  {{ t('revise.panel.remove') }}
                </button>
              </span>
            </li>
          </ul>
          <button
            type="button"
            class="shiro-button"
            @click="passes.starting = { template: 'blank' }"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              t('revise.panel.newPass')
            }}
          </button>
        </div>
      </details>
    </div>

    <div v-else class="body">
      <div class="filters">
        <div class="shiro-segmented" role="group" :aria-label="t('worklist.title')">
          <button
            v-for="k in ['open', 'done', 'all'] as const"
            :key="k"
            type="button"
            :aria-pressed="show === k"
            @click="show = k"
          >
            {{ t(`worklist.show.${k}`) }}
          </button>
        </div>
        <span class="spacer" />
        <button
          type="button"
          class="shiro-button"
          data-testid="letter-import"
          @click="letterOpen = true"
        >
          <FileText :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('worklist.letter.import')
          }}
        </button>
      </div>
      <p v-if="say" class="muted" role="status">{{ say }}</p>
      <p v-if="!groups.length" class="muted pad">{{ t('worklist.empty') }}</p>
      <div v-for="g in groups" :key="g.id" class="group" :data-rv="g.color">
        <p class="label"><i v-if="g.color" class="sw" aria-hidden="true" />{{ g.name }}</p>
        <div
          v-for="c in g.tasks"
          :key="c.id"
          class="task row-task"
          :class="{ resolved: c.resolved }"
        >
          <input
            type="checkbox"
            :checked="!!c.resolved"
            :aria-label="
              c.resolved
                ? t('worklist.reopen')
                : t('worklist.markDone', { text: plainMarkdown(c.text) })
            "
            @change="comments.resolve(c.id, ($event.target as HTMLInputElement).checked)"
          />
          <button type="button" class="tbody" :title="t('worklist.open')" @click="reveal(c)">
            <span class="ttext">{{ plainMarkdown(c.text) }}</span>
            <span class="tmeta">
              <span>{{
                [c.doc, ...(c.task?.scenes ?? [])]
                  .filter((id) => workspace.vault?.node(id))
                  .map(titleOf)
                  .join(', ')
              }}</span>
              <span class="src" :class="sourceOf(c)">{{ t(`worklist.from.${sourceOf(c)}`) }}</span>
              <span v-if="c.task?.due" :class="{ late: isDue(c, today) }">{{
                isDue(c, today) && c.task.due < today
                  ? t('worklist.overdue', { day: dayOf(c.task.due) })
                  : t('worklist.due', { day: dayOf(c.task.due) })
              }}</span>
            </span>
          </button>
        </div>
      </div>
      <LetterDialog
        v-model:open="letterOpen"
        @added="(n) => (say = t('worklist.letter.added', { n }, n))"
      />
    </div>

    <ConfirmDialog
      :open="!!removing"
      :title="t('revise.panel.remove')"
      :message="t('revise.panel.removeConfirm', { name: removing?.name ?? '' })"
      :action="t('revise.panel.removeYes')"
      danger
      @update:open="(o) => o || (removing = null)"
      @confirm="remove"
    />
  </section>
</template>

<style scoped>
.pass-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.tabs {
  display: flex;
  gap: 2px;
  padding: 2px var(--space-2);
}
.tabs button {
  flex: 1;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  padding: 6px 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  font: var(--type-ui-body-strong);
}
.tabs button:hover {
  background: var(--nav-hover);
}
.tabs button.on {
  background: var(--nav-selected);
  color: var(--ink);
}
.count {
  font: var(--type-mono-count);
  color: var(--ink-muted);
}
.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.box {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
}
.muted {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.muted.pad {
  padding: var(--space-4);
}
.label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font: var(--type-ui-label);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.name {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-card-title);
}
.sw {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--rv);
}
[data-rv] {
  --rv: var(--label-slate);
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
.bar,
.mini {
  display: block;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--line-strong);
  overflow: hidden;
}
.bar .fill,
.mini i {
  display: block;
  height: 100%;
  background: var(--rv);
}
.mini {
  width: 48px;
  height: 4px;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.check {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
.check input {
  margin-top: 3px;
  accent-color: var(--rv);
}
.check .done {
  color: var(--ink-faint);
  text-decoration: line-through;
}
.more {
  padding: 0;
}
.more summary {
  padding: var(--space-3) var(--space-4);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: pointer;
}
.more summary:hover {
  color: var(--ink);
}
.more-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-4) var(--space-3);
}
.opt {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
.plugin {
  margin: 0;
  font: var(--type-ui-body);
}
.task {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  text-align: left;
  color: var(--ink);
}
.row-task {
  flex-direction: row;
  align-items: flex-start;
  gap: var(--space-2);
  margin: 0 var(--space-4) var(--space-2);
}
.row-task input {
  margin-top: 3px;
}
.row-task.resolved .ttext {
  color: var(--ink-faint);
  text-decoration: line-through;
}
.tbody {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  color: inherit;
}
.ttext {
  font: var(--type-ui-body);
}
.tmeta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.src {
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.src.shiro {
  background: var(--ai-soft);
  color: var(--ai);
}
.src.letter {
  background: var(--vermilion-soft);
  color: var(--vermilion-text);
}
.src.readers {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.late {
  color: var(--warning);
  font-weight: 500;
}
.passes {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.passes li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 4px 8px;
}
.pname {
  display: flex;
  align-items: center;
  gap: 7px;
  font: var(--type-ui-body);
  min-width: 0;
}
.pstate {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.pacts {
  grid-column: 1 / -1;
  display: flex;
  gap: 2px;
  align-items: center;
}
.link {
  padding: 2px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.link:hover {
  color: var(--ink);
  background: var(--hover);
}
.link.danger {
  margin-left: auto;
  color: var(--danger);
}
.icon {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
}
.icon:disabled {
  opacity: 0.35;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
}
.spacer {
  flex: 1;
}
.group {
  padding-top: var(--space-3);
}
.group .label {
  padding: 0 var(--space-4) var(--space-2);
}
.shiro-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
