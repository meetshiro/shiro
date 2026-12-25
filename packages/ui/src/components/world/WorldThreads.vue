<script setup lang="ts">
import AiButton from '../base/AiButton.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import { findThreads } from '@shiro/ai'
import {
  newThread,
  openAtEnd,
  readThreads,
  retitle,
  THREAD_KINDS,
  threadState,
  type Thread,
  type ThreadKind,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAiStore } from '../../stores/ai'
import { useShiroStore } from '../../stores/shiro'
import { useBoardRights } from '../../composables/useBoardRights'
import { useWorkspaceStore } from '../../stores/workspace'
import ModelNote from '../shell/ModelNote.vue'

// World › Threads (spec section 8, Series): books as columns, threads as rows, with the scene that
// opens each thread and the one that pays it off. Shiro can propose threads from the open book;
// proposals wait below until the writer accepts them. Threads are the series' own, in the series
// file, not a property of any scene: they are World's, like the series' entries, and not a view of
// the Board (docs/board, "What the Board shows"). It was the Board's Series mode until 2026-11-12.
const { t } = useI18n()
const router = useRouter()
function openScene(id: string) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}
const workspace = useWorkspaceStore()
const ai = useAiStore()
const shiro = useShiroStore()

const books = computed(
  () => workspace.series?.members.filter((m) => m.kind === 'book').map((m) => m.title) ?? [],
)
const current = computed(() => workspace.bookIndex ?? 1)
const scenes = computed(() => {
  void workspace.version
  return workspace.vault?.scenes() ?? []
})
const threads = computed(() =>
  retitle(
    readThreads(workspace.series?.file),
    current.value,
    new Map(scenes.value.map((s) => [s.id, s.title])),
  ),
)
const accepted = computed(() => threads.value.filter((x) => !x.proposed))
const proposed = computed(() => threads.value.filter((x) => x.proposed))
const payoffs = computed(() => accepted.value.filter((x) => x.payoff))

/** Threads are the series' own: changing them needs the book's role, not a chapter's. */
const rights = useBoardRights()
async function save(list: Thread[]) {
  if (!rights.value.book) return
  await workspace.saveSeries({ threads: list })
}
function patch(id: string, change: (x: Thread) => Thread | null) {
  const out: Thread[] = []
  for (const x of threads.value) {
    const next = x.id === id ? change({ ...x }) : x
    if (next) out.push(next)
  }
  return save(out)
}

// ---------------------------------------------------------------- adding and paying off

const name = ref('')
const kind = ref<ThreadKind>('mystery')
const picked = ref('')
const scene = computed({
  get: () => picked.value || scenes.value[0]?.id || '',
  set: (v: string) => (picked.value = v),
})
async function add() {
  const s = scenes.value.find((x) => x.id === scene.value) ?? scenes.value[0]
  if (!name.value.trim() || !s) return
  await save([
    ...threads.value,
    newThread(name.value, kind.value, { book: current.value, scene: s.id, title: s.title }),
  ])
  name.value = ''
}

function payOff(id: string, sceneId: string) {
  const s = scenes.value.find((x) => x.id === sceneId)
  return patch(id, (x) => {
    delete x.payoff
    if (s) x.paid = { book: current.value, scene: s.id, title: s.title }
    else delete x.paid
    return x
  })
}

// ---------------------------------------------------------------- Shiro

const state = ref<'idle' | 'busy' | 'failed' | 'no-model'>('idle')
async function find() {
  const b = shiro.book()
  if (!b || state.value === 'busy') return
  const m = await ai.handle('board-ideas')
  if (!m) {
    state.value = 'no-model'
    return
  }
  state.value = 'busy'
  const out = await findThreads(m, b, threads.value).catch(() => null)
  if (out) await save(out)
  state.value = out ? 'idle' : 'failed'
}
const accept = (id: string) =>
  patch(id, (x) => {
    delete x.proposed
    delete x.quote
    return x
  })
const acceptPayoff = (id: string) =>
  patch(id, (x) => {
    if (x.payoff) x.paid = { book: x.payoff.book, scene: x.payoff.scene, title: x.payoff.title }
    delete x.payoff
    return x
  })
const rejectPayoff = (id: string) =>
  patch(id, (x) => {
    delete x.payoff
    return x
  })
const remove = (id: string) => patch(id, () => null)

function where(x: Thread, book: number): { label: string; scene?: string; run?: boolean }[] {
  const st = threadState(x, book)
  const ref = (r: { book: number; scene: string; title: string }) =>
    r.book === current.value ? { scene: r.scene } : {}
  const out: { label: string; scene?: string; run?: boolean }[] = []
  if (st === 'opened' || st === 'opened-paid')
    out.push({ label: t('world.threadsPage.opened', { scene: x.opened.title }), ...ref(x.opened) })
  if (st === 'running') out.push({ label: t('world.threadsPage.running'), run: true })
  if ((st === 'paid' || st === 'opened-paid') && x.paid)
    out.push({ label: t('world.threadsPage.paid', { scene: x.paid.title }), ...ref(x.paid) })
  return out
}
const openCount = (book: number) => openAtEnd(accepted.value, book).length
</script>

<template>
  <section class="series" :aria-label="t('world.threadsPage.title')" data-testid="world-threads">
    <h1>{{ t('world.threadsPage.title') }}</h1>
    <p class="lede">{{ t('world.threadsPage.lede') }}</p>
    <div v-if="rights.book" class="tools">
      <form class="add" @submit.prevent="add">
        <input
          v-model="name"
          :aria-label="t('world.threadsPage.name')"
          :placeholder="t('world.threadsPage.name')"
        />
        <ShiroSelect v-model="kind" :aria-label="t('world.threadsPage.kind')">
          <option v-for="k in THREAD_KINDS" :key="k" :value="k">
            {{ t(`world.threadsPage.kinds.${k}`) }}
          </option>
        </ShiroSelect>
        <ShiroSelect v-model="scene" :aria-label="t('world.threadsPage.openedIn')">
          <option v-for="s in scenes" :key="s.id" :value="s.id">{{ s.title }}</option>
        </ShiroSelect>
        <button type="submit" class="tool" :disabled="!name.trim()">
          {{ t('world.threadsPage.add') }}
        </button>
      </form>
      <AiButton v-if="!ai.toolsOff" small :busy="state === 'busy'" @click="find">
        {{ state === 'busy' ? t('world.threadsPage.finding') : t('world.threadsPage.find') }}
      </AiButton>
      <span v-if="state === 'failed'" class="err" role="alert">{{
        t('world.threadsPage.failed')
      }}</span>
      <ModelNote v-else-if="state === 'no-model'" />
    </div>

    <div class="scroll">
      <table class="tracker" :aria-label="t('world.threadsPage.label')">
        <thead>
          <tr>
            <th scope="col" class="corner">{{ t('world.threadsPage.threads') }}</th>
            <th
              v-for="(title, i) in books"
              :key="i"
              scope="col"
              :class="{ here: i + 1 === current }"
            >
              <span class="mono-count">{{ i + 1 }}</span>
              <span class="name">{{ title }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="x in accepted" :key="x.id" :data-testid="`thread-${x.name}`">
            <th scope="row">
              <span class="tname">{{ x.name }}</span>
              <span class="kind">{{ t(`world.threadsPage.kinds.${x.kind}`) }}</span>
              <span v-if="rights.book" class="row-tools">
                <ShiroSelect
                  v-if="x.opened.book <= current && (!x.paid || x.paid.book === current)"
                  :value="x.paid?.book === current ? x.paid.scene : ''"
                  :aria-label="t('world.threadsPage.paidIn', { thread: x.name })"
                  @change="payOff(x.id, $event)"
                >
                  <option value="">{{ t('world.threadsPage.notYet') }}</option>
                  <option v-for="s in scenes" :key="s.id" :value="s.id">{{ s.title }}</option>
                </ShiroSelect>
                <button
                  type="button"
                  class="link"
                  :aria-label="t('world.threadsPage.remove', { thread: x.name })"
                  @click="remove(x.id)"
                >
                  {{ t('world.threadsPage.removeShort') }}
                </button>
              </span>
            </th>
            <td v-for="(_, i) in books" :key="i" :class="{ here: i + 1 === current }">
              <template v-for="w in where(x, i + 1)" :key="w.label">
                <button v-if="w.scene" type="button" class="mark" @click="openScene(w.scene)">
                  {{ w.label }}
                </button>
                <span v-else class="mark" :class="{ run: w.run }">
                  {{ w.label }}
                </span>
              </template>
            </td>
          </tr>
          <tr v-if="!accepted.length">
            <td :colspan="books.length + 1" class="muted empty">
              {{ t('world.threadsPage.empty') }}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{{ t('world.threadsPage.openAtEnd') }}</th>
            <td
              v-for="(_, i) in books"
              :key="i"
              :class="{ here: i + 1 === current }"
              :data-testid="`open-${i + 1}`"
            >
              {{ openCount(i + 1) }}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>

    <section v-if="proposed.length || payoffs.length" class="proposals">
      <h3 class="t-section-title">{{ t('world.threadsPage.proposals') }}</h3>
      <div v-for="x in proposed" :key="x.id" class="card" data-testid="thread-proposal">
        <div>
          <b>{{ x.name }}</b>
          <span class="kind">{{ t(`world.threadsPage.kinds.${x.kind}`) }}</span>
          <p class="quote">
            {{ t('world.threadsPage.openedIn') }} {{ x.opened.title
            }}<template v-if="x.quote"> · “{{ x.quote }}”</template>
          </p>
        </div>
        <div v-if="rights.book" class="actions">
          <button type="button" class="shiro-button" @click="accept(x.id)">
            {{ t('world.threadsPage.accept') }}
          </button>
          <button type="button" class="link" @click="remove(x.id)">
            {{ t('world.threadsPage.reject') }}
          </button>
        </div>
      </div>
      <div v-for="x in payoffs" :key="`p-${x.id}`" class="card" data-testid="payoff-proposal">
        <div>
          <b>{{ t('world.threadsPage.payoff', { thread: x.name }) }}</b>
          <p class="quote">
            {{ x.payoff!.title
            }}<template v-if="x.payoff!.quote"> · “{{ x.payoff!.quote }}”</template>
          </p>
        </div>
        <div v-if="rights.book" class="actions">
          <button type="button" class="shiro-button" @click="acceptPayoff(x.id)">
            {{ t('world.threadsPage.accept') }}
          </button>
          <button type="button" class="link" @click="rejectPayoff(x.id)">
            {{ t('world.threadsPage.reject') }}
          </button>
        </div>
      </div>
    </section>
  </section>
</template>

<style scoped>
.series {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
h1 {
  margin: 0;
  font: var(--type-display);
  color: var(--ink);
}
.lede {
  margin: 0;
  max-width: 760px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tools,
.add {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font: var(--type-ui-body);
}
.add input {
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.add .shiro-select,
.row-tools .shiro-select {
  height: 28px;
}
.add input {
  width: 220px;
}
.tool {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  line-height: 28px;
}
.tool:hover:not(:disabled) {
  background: var(--hover);
}
.err {
  color: var(--danger);
}
.muted {
  color: var(--ink-muted);
}
.tracker {
  border-collapse: separate;
  border-spacing: 0;
  font: var(--type-ui-body);
}
th,
td {
  border-bottom: 1px solid var(--line);
  border-right: 1px solid var(--line);
  padding: 8px;
  vertical-align: top;
  text-align: left;
  font-weight: 400;
}
thead th {
  min-width: 180px;
  background: var(--sheet);
}
thead .name {
  margin-left: 6px;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.here {
  background: var(--sheet-sunken);
}
tbody th,
tfoot th,
.corner {
  min-width: 220px;
  max-width: 260px;
  color: var(--ink-muted);
}
.tname {
  display: block;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.kind {
  margin-left: 0;
  color: var(--ink-muted);
}
.row-tools {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 6px;
}
.mark {
  display: block;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
button.mark {
  text-decoration: underline;
}
.mark.run {
  color: var(--ink-muted);
}
tfoot td {
  font-variant-numeric: tabular-nums;
}
.empty {
  padding: 16px 8px;
}
.proposals h3 {
  margin: 8px 0;
}
.card {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  max-width: 760px;
  margin-bottom: 8px;
  padding: 10px 14px;
  border-left: 2px solid var(--ai);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
}
.card .kind {
  margin-left: 8px;
  font: var(--type-ui-body);
}
.quote {
  margin: 4px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
</style>
