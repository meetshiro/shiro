<script setup lang="ts">
import {
  mergeCounts,
  type FieldAnswer,
  type MergeChoices,
  type MergeEntry,
  type NotesAnswer,
  type ProjectSummary,
} from '@shiro/core'
import { ArrowDown, ArrowUp } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useWorkspaceStore, type JoinPreview, type JoinTarget } from '../../stores/workspace'
import JoinDifferences from './JoinDifferences.vue'

// Home's selection: Make a series, or Add to a series (docs/series/joining-books.md). First the
// series (a name, or one on Home) and the order, the order the writer clicked the books in to
// start with; then the review: for each joining book, the entries that are the same in both
// (ticked, to be merged), the entries that may be several of the series' (none picked), and the
// names shown but never merged; then the counts. The join runs book by book; the bar reports.
export interface HomeSeries {
  name: string
  /** A book of the series, to find it by. */
  member: string
  books: number
  /** On this device or on Shiro Cloud: a book joins a series where it is. */
  storage?: 'local' | 'cloud'
}

const props = defineProps<{
  mode: 'make' | 'add'
  /** The books, in the order the writer clicked them. */
  books: ProjectSummary[]
  series: HomeSeries[]
  /** For Add to a series: the series to start on, by one of its books (a drop on its stack). */
  start?: string
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ done: [joined: number, failed: string[]] }>()
const { t, n } = useI18n()
const backend = useBackend()
const workspace = useWorkspaceStore()

const step = ref<'setup' | 'review'>('setup')
const name = ref('')
const target = ref<string>('')
const order = ref<ProjectSummary[]>([])
/** Per book: incoming entries the writer unticked, and picks among several candidates. */
const apart = ref<Record<string, string[]>>({})
const picks = ref<Record<string, Record<string, string>>>({})
/** Per book, per incoming entry: what to keep of each field that differs, and of the notes. */
const fieldAnswers = ref<Record<string, Record<string, Record<string, FieldAnswer>>>>({})
const notesAnswers = ref<Record<string, Record<string, NotesAnswer>>>({})
const previews = shallowRef<JoinPreview[]>([])
const reading = ref(false)
const readFailed = ref(false)
const running = ref<{ done: number; n: number } | null>(null)
const failed = ref(0)

watch(
  open,
  (on) => {
    if (!on) return
    step.value = 'setup'
    name.value = ''
    target.value = props.start ?? props.series[0]?.member ?? ''
    order.value = props.books.slice()
    apart.value = {}
    picks.value = {}
    fieldAnswers.value = {}
    notesAnswers.value = {}
    previews.value = []
    failed.value = 0
    readFailed.value = false
  },
  { immediate: true },
)

function move(i: number, by: -1 | 1) {
  const list = order.value.slice()
  const [b] = list.splice(i, 1)
  list.splice(i + by, 0, b!)
  order.value = list
}

const where = computed<JoinTarget>(() =>
  props.mode === 'make' ? { name: name.value.trim() } : { series: target.value },
)
const ready = computed(() =>
  props.mode === 'make' ? !!name.value.trim() : !!target.value && !!order.value.length,
)
const startNumber = computed(() =>
  props.mode === 'make' ? 1 : (props.series.find((s) => s.member === target.value)?.books ?? 0) + 1,
)

function choicesFor(id: string): MergeChoices {
  const pick = picks.value[id] ?? {}
  return {
    keepApart: apart.value[id] ?? [],
    pick: Object.fromEntries(Object.entries(pick).filter(([, v]) => !!v)),
    fields: fieldAnswers.value[id] ?? {},
    notes: notesAnswers.value[id] ?? {},
  }
}
function answerField(book: string, incoming: string, key: string, a: FieldAnswer) {
  const mine = fieldAnswers.value[book] ?? {}
  fieldAnswers.value = {
    ...fieldAnswers.value,
    [book]: { ...mine, [incoming]: { ...mine[incoming], [key]: a } },
  }
}
function answerNotes(book: string, incoming: string, a: NotesAnswer) {
  notesAnswers.value = {
    ...notesAnswers.value,
    [book]: { ...notesAnswers.value[book], [incoming]: a },
  }
}
const joinList = computed(() => order.value.map((b) => ({ id: b.id, choices: choicesFor(b.id) })))

/** Plans again whenever an answer changes: later books are planned on what earlier ones leave. */
let round = 0
async function plan() {
  const mine = ++round
  reading.value = true
  readFailed.value = false
  try {
    const out = await workspace.previewJoin(where.value, joinList.value)
    if (mine === round) previews.value = out
  } catch {
    if (mine === round) readFailed.value = true
  } finally {
    if (mine === round) reading.value = false
  }
}
watch([apart, picks, fieldAnswers, notesAnswers], () => step.value === 'review' && void plan(), {
  deep: true,
})

async function review() {
  step.value = 'review'
  await plan()
}

function tick(book: string, incoming: string, on: boolean) {
  const list = new Set(apart.value[book] ?? [])
  if (on) list.delete(incoming)
  else list.add(incoming)
  apart.value = { ...apart.value, [book]: [...list] }
}
const ticked = (book: string, incoming: string) => !(apart.value[book] ?? []).includes(incoming)
function pick(book: string, incoming: string, into: string) {
  picks.value = { ...picks.value, [book]: { ...picks.value[book], [incoming]: into } }
}
const picked = (book: string, incoming: string) => picks.value[book]?.[incoming] ?? ''
const apartName = (e: MergeEntry, title: string) => `${e.name} (${title})`

const counts = (p: JoinPreview) => {
  const c = mergeCounts(p.plan, choicesFor(p.id))
  return {
    ...c,
    kinds: p.plan.kinds.filter((k) => k.added).length,
    clashes: p.plan.roots.flatMap((r) => r.clashes),
    pairs: p.plan.roots.flatMap((r) => r.pairs),
    choices: p.plan.roots.flatMap((r) => r.choices),
  }
}

async function run() {
  failed.value = 0
  const list = joinList.value
  running.value = { done: 0, n: list.length }
  try {
    const left = await workspace
      .joinSeries(where.value, list, (d) => running.value && (running.value.done = d))
      .catch(() => list.map((b) => b.id))
    if (left.length) failed.value = left.length
    emit('done', list.length - left.length, left)
    if (!left.length) open.value = false
  } finally {
    running.value = null
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog join" data-testid="join-series-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          t(mode === 'make' ? 'home.select.join.make' : 'home.select.join.add')
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t(mode === 'make' ? 'home.select.join.makeHint' : 'home.select.join.addHint')
        }}</DialogDescription>

        <form v-if="step === 'setup'" class="body" @submit.prevent="review">
          <label v-if="mode === 'make'" class="shiro-field">
            {{ t('home.select.join.name') }}
            <input
              v-model="name"
              class="shiro-input"
              name="series-name"
              required
              data-testid="series-name"
            />
          </label>
          <fieldset v-else class="group">
            <legend class="legend">{{ t('home.select.join.which') }}</legend>
            <label v-for="s in series" :key="s.member" class="check">
              <input v-model="target" type="radio" name="series" :value="s.member" />
              <span>{{
                t('home.select.join.seriesLine', { name: s.name, n: n(s.books, 'count') }, s.books)
              }}</span>
            </label>
          </fieldset>

          <fieldset class="group">
            <legend class="legend">{{ t('home.select.join.order') }}</legend>
            <small class="hint">{{ t('home.select.join.orderHint') }}</small>
            <ol class="order" data-testid="join-order">
              <li v-for="(b, i) in order" :key="b.id">
                <span class="num">{{
                  t('home.select.join.bookN', { n: n(startNumber + i, 'count') })
                }}</span>
                <span class="title">{{ b.title }}</span>
                <button
                  type="button"
                  class="icon"
                  :disabled="i === 0"
                  :aria-label="t('home.select.join.earlier', { title: b.title })"
                  @click="move(i, -1)"
                >
                  <ArrowUp :size="16" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  class="icon"
                  :disabled="i === order.length - 1"
                  :aria-label="t('home.select.join.later', { title: b.title })"
                  @click="move(i, 1)"
                >
                  <ArrowDown :size="16" aria-hidden="true" />
                </button>
              </li>
            </ol>
          </fieldset>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!ready"
              data-testid="join-review"
            >
              {{ t('home.select.join.next') }}
            </button>
          </div>
        </form>

        <div v-else class="body">
          <div class="review" data-testid="join-plan" :aria-busy="reading">
            <p v-if="mode === 'make' && order[0]" class="line">
              {{ t('home.select.join.starts', { title: order[0].title }) }}
            </p>
            <section v-for="p in previews" :key="p.id" class="book" :data-book="p.title">
              <h3 class="book-title">
                {{ t('home.select.join.bookN', { n: n(p.number, 'count') }) }} · {{ p.title }}
              </h3>
              <template v-if="counts(p).pairs.length || counts(p).choices.length">
                <h4 class="legend">{{ t('home.select.join.same') }}</h4>
                <small class="hint">{{ t('home.select.join.sameHint') }}</small>
                <ul class="rows">
                  <li v-for="pair in counts(p).pairs" :key="pair.incoming.id">
                    <label class="check">
                      <input
                        type="checkbox"
                        :checked="ticked(p.id, pair.incoming.id)"
                        :data-entry="pair.incoming.name"
                        @change="
                          tick(p.id, pair.incoming.id, ($event.target as HTMLInputElement).checked)
                        "
                      />
                      <span>
                        {{
                          t('home.select.join.pair', {
                            incoming: pair.incoming.name,
                            title: p.title,
                            into: pair.into.name,
                          })
                        }}
                        <small v-if="!ticked(p.id, pair.incoming.id)">{{
                          t('home.select.join.apartNote', {
                            name: apartName(pair.incoming, p.title),
                            title: p.title,
                          })
                        }}</small>
                      </span>
                    </label>
                    <JoinDifferences
                      v-if="ticked(p.id, pair.incoming.id)"
                      :conflicts="pair"
                      :title="p.title"
                      :uid="`d-${p.id}-${pair.incoming.id}`"
                      :fields="fieldAnswers[p.id]?.[pair.incoming.id] ?? {}"
                      :notes="notesAnswers[p.id]?.[pair.incoming.id]"
                      @field="(k, a) => answerField(p.id, pair.incoming.id, k, a)"
                      @notes="(a) => answerNotes(p.id, pair.incoming.id, a)"
                    />
                  </li>
                  <li v-for="c in counts(p).choices" :key="c.incoming.id">
                    <fieldset class="choice">
                      <legend class="legend">
                        {{
                          t('home.select.join.choice', { name: c.incoming.name, title: p.title })
                        }}
                      </legend>
                      <label v-for="x in c.candidates" :key="x.id" class="check">
                        <input
                          type="radio"
                          :name="`pick-${p.id}-${c.incoming.id}`"
                          :checked="picked(p.id, c.incoming.id) === x.id"
                          @change="pick(p.id, c.incoming.id, x.id)"
                        />
                        <span>{{ x.name }}</span>
                      </label>
                      <label class="check">
                        <input
                          type="radio"
                          :name="`pick-${p.id}-${c.incoming.id}`"
                          :checked="!picked(p.id, c.incoming.id)"
                          @change="pick(p.id, c.incoming.id, '')"
                        />
                        <span>{{ t('home.select.join.apart') }}</span>
                      </label>
                    </fieldset>
                    <JoinDifferences
                      v-if="picked(p.id, c.incoming.id) && c.conflicts[picked(p.id, c.incoming.id)]"
                      :key="picked(p.id, c.incoming.id)"
                      :conflicts="c.conflicts[picked(p.id, c.incoming.id)]!"
                      :title="p.title"
                      :uid="`d-${p.id}-${c.incoming.id}`"
                      :fields="fieldAnswers[p.id]?.[c.incoming.id] ?? {}"
                      :notes="notesAnswers[p.id]?.[c.incoming.id]"
                      @field="(k, a) => answerField(p.id, c.incoming.id, k, a)"
                      @notes="(a) => answerNotes(p.id, c.incoming.id, a)"
                    />
                  </li>
                </ul>
              </template>
              <template v-if="counts(p).clashes.length">
                <h4 class="legend">{{ t('home.select.join.clashes') }}</h4>
                <ul class="rows plain">
                  <li v-for="(c, i) in counts(p).clashes" :key="i">
                    {{
                      t(
                        c.why === 'kind'
                          ? 'home.select.join.clashKind'
                          : 'home.select.join.clashAlias',
                        {
                          incoming: c.incoming.name,
                          title: p.title,
                          into: c.into.name,
                        },
                      )
                    }}
                  </li>
                </ul>
              </template>
              <ul class="rows plain counts">
                <li>
                  {{
                    t('home.select.join.asIs', { n: n(counts(p).asIs, 'count') }, counts(p).asIs)
                  }}
                </li>
                <li v-if="counts(p).newIds">
                  {{
                    t(
                      'home.select.join.newIds',
                      { n: n(counts(p).newIds, 'count') },
                      counts(p).newIds,
                    )
                  }}
                </li>
                <li v-if="counts(p).perBook">
                  {{
                    t(
                      'home.select.join.perBook',
                      { n: n(counts(p).perBook, 'count') },
                      counts(p).perBook,
                    )
                  }}
                </li>
                <li v-if="counts(p).styleClashes.length">
                  {{ t('home.select.join.spelled', { words: counts(p).styleClashes.join(', ') }) }}
                </li>
                <li v-if="counts(p).kinds">
                  {{
                    t('home.select.join.kinds', { n: n(counts(p).kinds, 'count') }, counts(p).kinds)
                  }}
                </li>
              </ul>
            </section>
            <p v-if="reading && !previews.length" class="line">
              {{ t('home.select.join.reading') }}
            </p>
            <p v-if="readFailed" class="failed" role="alert">
              {{ t('home.select.join.readFailed') }}
            </p>
          </div>
          <p class="line note">{{ t('home.select.join.backup') }}</p>
          <p v-if="backend.kind === 'desktop'" class="line note">
            {{ t('home.select.join.folders') }}
          </p>
          <p v-if="failed" class="failed" role="alert">
            {{ t('home.select.join.failed', { n: n(failed, 'count') }, failed) }}
          </p>
          <div class="shiro-dialog-actions">
            <button
              type="button"
              class="shiro-button"
              :disabled="!!running"
              @click="step = 'setup'"
            >
              {{ t('home.select.join.back') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              :disabled="!!running || reading || readFailed"
              data-testid="join-confirm"
              @click="run"
            >
              {{
                running
                  ? t('home.select.progress.join', {
                      done: n(running.done, 'count'),
                      n: n(running.n, 'count'),
                    })
                  : t(
                      mode === 'make'
                        ? 'home.select.join.submitMake'
                        : 'home.select.join.submitAdd',
                    )
              }}
            </button>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.join {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.body {
  margin-top: var(--space-4);
}
.group,
.choice {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0 0 var(--space-4);
  padding: 0;
  border: 0;
  min-width: 0;
}
.legend {
  margin: 0 0 var(--space-1);
  padding: 0;
  font: var(--type-ui-label);
}
.hint {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.check {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
.check small {
  display: block;
  margin-top: 2px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.order {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.order li {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  font: var(--type-ui-body);
}
.num {
  flex: none;
  min-width: 4.5em;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font: var(--type-ui-body-strong);
}
.icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.icon:hover:not(:disabled) {
  background: var(--hover);
  color: var(--ink);
}
.icon:disabled {
  opacity: 0.35;
  cursor: default;
}
.review {
  max-height: min(52 * var(--vh), 460px);
  overflow-y: auto;
}
.book + .book {
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--line);
}
.book-title {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body-strong);
}
.book h4 {
  margin-top: var(--space-3);
}
.rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}
.rows.plain {
  gap: var(--space-1);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.counts {
  margin-top: var(--space-3);
}
.line {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body);
}
.note {
  margin-top: var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.failed {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.shiro-button:disabled {
  opacity: 0.5;
}
</style>
