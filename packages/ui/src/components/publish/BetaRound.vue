<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  betaSummary,
  spotTasks,
  type BetaSpot,
  type ReviewComment,
  type ReviewLink,
  type ReviewReader,
} from '@shiro/core'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import { useCommentsStore } from '../../stores/comments'
import { useReportStore } from '../../stores/report'
import { usePassesStore } from '../../stores/passes'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// A beta round across its readers (docs/reader-delivery, beta rounds): how far readers got, chapter
// by chapter, where they stopped, and the passages several readers flagged, each of which can
// become a revision task once. Shiro can read the round too, with the same counts.
const props = defineProps<{ link: ReviewLink; readers: ReviewReader[] }>()
const { t, d } = useI18n()
const cloud = useBackend().cloud ?? null
const comments = useCommentsStore()
const workspace = useWorkspaceStore()
const passes = usePassesStore()
const shiro = useShiroStore()
const ui = useUiStore()
const ai = useAiStore()

const notes = ref<ReviewComment[] | null>(null)
const failed = ref(false)
async function load() {
  if (!cloud) return
  failed.value = false
  try {
    notes.value = await cloud.api.reviewComments(props.link.id)
  } catch {
    failed.value = true
  }
}
watch(() => [props.link.id, props.link.comments], load, { immediate: true })

const sum = computed(() =>
  notes.value ? betaSummary(props.link, props.readers, notes.value) : null,
)

// Shiro's readers beside the people: the last manuscript report's prediction for each chapter,
// marked as a prediction. Where people and Shiro's readers agree, the chapter needs work.
const report = useReportStore()
const predicted = computed(() => {
  const run = report.latest
  if (!run) return null
  const out = new Map<string, string[]>()
  for (const c of run.chapters) {
    const who = Object.entries(c.readers ?? {})
      .filter(([, r]) => r.goOn === 'no' || !!r.stop)
      .map(([id]) => report.readers.find((x) => x.id === id)?.name ?? id)
    if (!who.length && c.stop) who.push(t('report.start.editor'))
    if (who.length) out.set(c.chapter, who)
  }
  return { run, out }
})
const widest = computed(() => Math.max(1, sum.value?.readers ?? 0))
const flagged = computed(() => sum.value?.spots.filter((s) => s.kind !== 'loved') ?? [])
const loved = computed(() => sum.value?.spots.filter((s) => s.kind === 'loved') ?? [])

/** Spots already on the Worklist. */
const tasked = computed(() => new Set(comments.list.map((c) => c.task?.spot).filter(Boolean)))
const picked = ref<string[]>([])
// Spots two readers or more agree on start ticked; the writer decides.
watch(
  flagged,
  (list) => {
    picked.value = list
      .filter((s) => s.readers.length >= 2 && !tasked.value.has(s.id))
      .map((s) => s.id)
  },
  { immediate: true },
)
const pass = ref(passes.active?.id ?? '')
const made = ref<number | null>(null)

function where(s: BetaSpot) {
  if (s.kind === 'stopped') return props.link.chapters.find((c) => c.id === s.chapter)?.title ?? ''
  return t('publish.review.round.where', {
    scene: workspace.vault?.node(s.scene ?? '')?.title ?? '',
    n: (s.paragraph ?? 0) + 1,
  })
}

async function makeTasks() {
  const v = workspace.vault
  if (!v) return
  const chosen = flagged.value.filter((s) => picked.value.includes(s.id))
  const rows = spotTasks(v, chosen, comments.list, pass.value ? { pass: pass.value } : {})
  const added = await comments.addTasks(
    rows,
    cloud?.state.account?.name || t('worklist.from.readers'),
  )
  made.value = added.length
  picked.value = []
}

async function askShiro() {
  shiro.startNew()
  ui.shiroOpen = true
  await nextTick()
  void shiro.send(t('publish.review.round.askPrompt', { id: props.link.id }))
}
</script>

<template>
  <section class="round" :aria-label="t('publish.review.round.title')" data-testid="beta-round">
    <b>{{ t('publish.review.round.title') }}</b>
    <p v-if="failed" class="error" role="alert">{{ t('publish.review.round.failed') }}</p>
    <template v-else-if="sum">
      <p v-if="sum.readers" class="hint">
        {{
          t('publish.review.round.stats', {
            readers: sum.readers,
            opened: sum.opened,
            finished: sum.finished,
            stalled: sum.stalled,
          })
        }}
      </p>

      <div
        v-if="sum.opened"
        class="chart"
        role="list"
        :aria-label="t('publish.review.round.chart')"
        data-testid="beta-chart"
      >
        <div
          v-for="(c, i) in sum.chapters"
          :key="c.id"
          role="listitem"
          class="bar-row"
          :class="{ later: i >= link.released }"
        >
          <span class="ch">{{ i + 1 }}. {{ c.title }}</span>
          <span class="bar" aria-hidden="true"
            ><i :style="{ width: `${(c.reached / widest) * 100}%` }"
          /></span>
          <span class="n">
            {{ t('publish.review.round.reached', { n: c.reached, total: sum.readers }) }}
            <em v-if="c.stopped">{{ t('publish.review.round.stoppedHere', { n: c.stopped }) }}</em>
            <span
              v-if="predicted?.out.get(c.id)"
              class="predicted"
              :data-testid="`beta-predicted-${i}`"
              >{{
                t('publish.review.round.predicted', { names: predicted.out.get(c.id)!.join(', ') })
              }}</span
            >
          </span>
        </div>
      </div>

      <p v-if="predicted && sum.opened" class="hint">
        {{
          t('publish.review.round.predictedNote', { day: d(new Date(predicted.run.at), 'short') })
        }}
      </p>
      <p v-if="!flagged.length" class="hint">{{ t('publish.review.round.none') }}</p>
      <template v-else>
        <span class="sub">{{ t('publish.review.round.spots') }}</span>
        <ul class="spots" data-testid="beta-spots">
          <li v-for="s in flagged" :key="s.id" :class="{ done: tasked.has(s.id) }">
            <label>
              <input v-model="picked" type="checkbox" :value="s.id" :disabled="tasked.has(s.id)" />
              <span class="tag" :class="s.kind">{{
                t(`publish.review.round.kinds.${s.kind}`)
              }}</span>
              <span class="where">{{ where(s) }}</span>
              <span class="who">· {{ s.readers.join(', ') }}</span>
              <span v-if="tasked.has(s.id)" class="task">{{ t('publish.review.round.task') }}</span>
            </label>
            <q v-if="s.quote">{{ s.quote }}</q>
            <p v-for="(n, k) in s.notes.slice(0, 3)" :key="k" class="note">
              <b>{{ n.name }}</b> {{ n.text }}
            </p>
          </li>
        </ul>
        <div class="make">
          <label class="pass">
            {{ t('publish.review.round.pass') }}
            <ShiroSelect v-model="pass">
              <option value="">{{ t('worklist.noPass') }}</option>
              <option v-for="p in passes.list" :key="p.id" :value="p.id">{{ p.name }}</option>
            </ShiroSelect>
          </label>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="!picked.length || !workspace.vault"
            data-testid="beta-make-tasks"
            @click="makeTasks"
          >
            {{ t('publish.review.round.makeTasks', { n: picked.length }, picked.length) }}
          </button>
          <span v-if="made !== null" class="hint" role="status">
            {{ t('publish.review.round.made', { n: made }, made) }}
          </span>
        </div>
      </template>

      <details v-if="loved.length" class="loved">
        <summary>{{ t('publish.review.round.loved') }} ({{ loved.length }})</summary>
        <ul class="spots">
          <li v-for="s in loved" :key="s.id">
            <span class="where">{{ where(s) }}</span>
            <span class="who">· {{ s.readers.join(', ') }}</span>
            <q v-if="s.quote">{{ s.quote }}</q>
          </li>
        </ul>
      </details>

      <div v-if="!ai.toolsOff && (sum.opened || flagged.length)">
        <button type="button" class="shiro-button" data-testid="beta-ask" @click="askShiro">
          {{ t('publish.review.round.ask') }}
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.predicted {
  display: block;
  padding-left: 6px;
  border-left: 2px dashed var(--ai);
  color: var(--ai);
  font: var(--type-ui-meta);
}
.round {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}
.round > b,
.sub {
  font: var(--type-ui-body-strong);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.error {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
.chart {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.bar-row {
  display: grid;
  grid-template-columns: minmax(0, 180px) minmax(60px, 1fr) 150px;
  gap: 10px;
  align-items: center;
  font: var(--type-ui-meta);
}
.bar-row.later {
  opacity: 0.5;
}
.ch {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink);
}
.bar {
  height: 8px;
  border-radius: 999px;
  background: var(--sheet-sunken);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--ink-muted);
}
.n {
  color: var(--ink-muted);
  white-space: nowrap;
}
.n em {
  margin-left: 6px;
  font-style: normal;
  color: var(--warning);
}
.spots {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.spots li {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
}
.spots li.done {
  opacity: 0.6;
}
.spots label {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.tag {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink);
}
.tag.stopped {
  color: var(--warning);
}
.where {
  color: var(--ink);
}
.who,
.task {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.task {
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
}
.spots q {
  margin-left: 24px;
  font-style: italic;
  color: var(--ink-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.note {
  margin: 0 0 0 24px;
  font: var(--type-ui-meta);
  color: var(--ink);
}
.note b {
  font-weight: 600;
}
.make {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: flex-end;
}
.pass {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.loved summary {
  cursor: pointer;
  font: var(--type-ui-body);
  color: var(--ink);
}
.loved .spots {
  margin-top: 8px;
}
</style>
