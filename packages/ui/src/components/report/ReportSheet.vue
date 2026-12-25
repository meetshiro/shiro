<script setup lang="ts">
import {
  bookOf,
  compareReports,
  genreDef,
  langOf,
  pacingMap,
  suggestPasses,
  templateName,
  templateQuestion,
  type ReportFinding,
  type ReportFindingKind,
  type ReportRun,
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
import { useRouter } from 'vue-router'
import ShiroSelect from '../base/ShiroSelect.vue'
import { useCommentsStore } from '../../stores/comments'
import { usePassesStore } from '../../stores/passes'
import { useReportStore } from '../../stores/report'
import { useWorkspaceStore } from '../../stores/workspace'

// A manuscript report: while it runs, how far it has read and what it has spent; then the letter,
// the pacing map, the findings tied to passages, the readers' reactions, and what changed since an
// earlier run. Every passage opens its scene; the priorities and findings become tasks on the
// Worklist, each made once.
const { t, d } = useI18n()
const report = useReportStore()
const comments = useCommentsStore()
const passes = usePassesStore()
const workspace = useWorkspaceStore()
const router = useRouter()

const open = computed({
  get: () => !!report.viewing,
  set: (v) => {
    if (!v) report.viewing = null
  },
})
const run = computed(() => report.shown)
type Tab = 'letter' | 'pacing' | 'findings' | 'readers' | 'compare' | 'tasks' | 'passes'
const tab = ref<Tab>('letter')
watch(
  () => report.viewing,
  () => {
    tab.value = 'letter'
    older.value = ''
  },
)

const titleOf = (id: string) => workspace.vault?.node(id)?.title ?? t('comments.removedScene')
function openScene(id: string) {
  if (!workspace.vault?.node(id)) return
  report.viewing = null
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}

const total = computed(() => {
  const r = run.value
  return r ? r.chapters.length + r.todo.length : 0
})
const money = (x: number, unit: 'credits' | 'usd') =>
  unit === 'credits'
    ? t('report.start.credits', { n: Math.ceil(x) }, Math.ceil(x))
    : `$${x.toFixed(2)}`

// ---------------------------------------------------------------- the letter

const SECTIONS = ['premise', 'structure', 'pacing', 'arcs', 'setups', 'holes', 'stops'] as const
/** Markdown as paragraphs and lists, read as text: the letter never runs as HTML. */
function blocks(md: string) {
  return md
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const lines = p.split('\n').map((l) => l.trim())
      if (lines.every((l) => /^[-*] /.test(l)))
        return { list: lines.map((l) => l.replace(/^[-*] /, '').replace(/\*\*/g, '')) }
      return {
        text: p
          .replace(/^#+\s*/, '')
          .replace(/\*\*/g, '')
          .replace(/\n/g, ' '),
      }
    })
}

// ---------------------------------------------------------------- pacing

const points = computed(() => (run.value ? pacingMap(run.value) : []))
const W = 720
const H = 200
const x = (i: number) =>
  points.value.length <= 1 ? W / 2 : 20 + (i * (W - 40)) / (points.value.length - 1)
const y = (v: number | null) => (v == null ? null : H - 20 - ((v - 1) / 9) * (H - 40))
const line = (key: 'tension' | 'engagement') =>
  points.value
    .map((p, i) => ({ x: x(i), y: y(p[key]) }))
    .filter((p) => p.y != null)
    .map((p) => `${p.x.toFixed(1)},${p.y!.toFixed(1)}`)
    .join(' ')

// ---------------------------------------------------------------- findings

const KINDS: ReportFindingKind[] = ['hole', 'stop', 'setup', 'doubt', 'structure', 'pacing', 'arc']
const groups = computed(() =>
  KINDS.map((k) => ({
    kind: k,
    list: (run.value?.findings ?? []).filter((f) => f.kind === k),
  })).filter((g) => g.list.length),
)

// ---------------------------------------------------------------- readers

const readerName = (id: string) => report.readers.find((r) => r.id === id)?.name ?? id

// ---------------------------------------------------------------- compare

const done = computed(() =>
  report.runs.filter(
    (r) => r.state === 'done' && r.id !== run.value?.id && r.at < (run.value?.at ?? ''),
  ),
)
const older = ref('')
const comparison = computed(() => {
  const r = run.value
  const o = report.runs.find((x) => x.id === (older.value || done.value[0]?.id))
  return r && o && r.state === 'done' ? { older: o, c: compareReports(o, r) } : null
})

// ---------------------------------------------------------------- tasks

/** Each finding and priority as a task to accept: the pass it suits, those already made left out. */
const PASS_FOR: Record<ReportFindingKind, string[]> = {
  hole: ['structure', 'scene'],
  structure: ['structure'],
  setup: ['structure', 'fair-play'],
  stop: ['pace', 'tension', 'scene'],
  pacing: ['pace', 'scene'],
  doubt: ['character', 'scene'],
  arc: ['character'],
}
const made = computed(
  () => new Set(comments.list.map((c) => c.task?.finding).filter((x): x is string => !!x)),
)
interface Row {
  key: string
  text: string
  kind: ReportFindingKind | 'priority'
  scenes: string[]
  quote: string
  finding?: string
  pass: string
  on: boolean
}
const rows = ref<Row[]>([])
function passFor(kind: ReportFindingKind | 'priority') {
  const want = kind === 'priority' ? ['structure', 'scene'] : PASS_FOR[kind]
  return (
    want
      .map((w) => passes.list.find((p) => p.from === w || p.id === w))
      .find((p) => p && p.state !== 'done')?.id ??
    passes.active?.id ??
    ''
  )
}
function makeRows(r: ReportRun) {
  const out: Row[] = []
  for (const [i, p] of (r.letter?.priorities ?? []).entries()) {
    // A priority with no finding of its own is made a task once for this run.
    const id = p.finding ?? `p:${r.id}:${i}`
    if (made.value.has(id)) continue
    const f = r.findings.find((x) => x.id === p.finding)
    out.push({
      key: `p${i}`,
      text: p.text,
      kind: 'priority',
      scenes: p.scenes,
      quote: f?.passages[0]?.quote ?? '',
      finding: id,
      pass: passFor(f?.kind ?? 'priority'),
      on: true,
    })
  }
  const inPriorities = new Set(out.map((o) => o.finding).filter(Boolean))
  for (const f of r.findings) {
    if (made.value.has(f.id) || inPriorities.has(f.id)) continue
    out.push({
      key: f.id,
      text: f.message,
      kind: f.kind,
      scenes: [...new Set(f.passages.map((p) => p.scene))],
      quote: f.passages[0]?.quote ?? '',
      finding: f.id,
      pass: passFor(f.kind),
      on: f.kind === 'hole' || f.kind === 'stop',
    })
  }
  rows.value = out
}
watch(tab, (v) => {
  if (v === 'tasks' && run.value) makeRows(run.value)
})
const picked = computed(() => rows.value.filter((r) => r.on && r.scenes.length))
const say = ref('')
async function addTasks() {
  const list = picked.value.map((r) => ({
    doc: r.scenes[0]!,
    quote: r.quote,
    text: r.text,
    task: {
      from: 'report' as const,
      ...(r.finding ? { finding: r.finding } : {}),
      ...(r.pass ? { pass: r.pass } : {}),
      ...(r.scenes.length > 1 ? { scenes: r.scenes.slice(1) } : {}),
    },
  }))
  const out = await comments.addTasks(list, t('worklist.from.report'))
  say.value = t('report.tasks.added', { n: out.length }, out.length)
  if (run.value) makeRows(run.value)
}

// ---------------------------------------------------------------- plan passes

/**
 * The passes the report suggests (structure, then characters, then scenes), each on the scenes its
 * findings are about. Adding one makes the pass (from Shiro's template, or narrows the book's own
 * when it has not started) and puts its findings on the Worklist in it.
 */
const plan = computed(() => {
  const r = run.value
  const v = workspace.vault
  if (!r || !v) return []
  const genre = genreDef(bookOf(v.project, v.series).genre)?.pass ?? null
  return suggestPasses(r, genre).map((s) => ({
    ...s,
    name: templateName(s.template, langOf(v.project.language)),
    question: templateQuestion(s.template, langOf(v.project.language)),
    have: passes.list.find((p) => p.from === s.template && p.state !== 'done') ?? null,
  }))
})
const planned = ref<Record<string, string>>({})
async function planPass(s: (typeof plan.value)[number]) {
  const r = run.value
  if (!r) return
  const scope = { kind: 'scenes' as const, ids: s.scenes }
  let id: string
  if (s.have && s.have.state === 'todo') {
    id = s.have.id
    await passes.update(id, { scope, flow: 'direct' })
  } else if (s.have) {
    id = s.have.id
  } else {
    id = await passes.add({ ...passes.fromTemplate(s.template), scope, flow: 'direct' })
  }
  const rows = s.findings
    .filter((f) => !made.value.has(f.id))
    .map((f) => ({
      doc: f.passages[0]!.scene,
      quote: f.passages[0]?.quote ?? '',
      text: f.message,
      task: {
        from: 'report' as const,
        finding: f.id,
        pass: id,
        ...(f.passages.length > 1
          ? { scenes: [...new Set(f.passages.slice(1).map((p) => p.scene))] }
          : {}),
      },
    }))
  if (rows.length) await comments.addTasks(rows, t('worklist.from.report'))
  planned.value = { ...planned.value, [s.template]: id }
}
async function startPlanned(id: string) {
  await passes.start(id, {
    snapshot: true,
    snapshotName: t('revise.start.snapshotName', {
      name: passes.list.find((p) => p.id === id)?.name ?? '',
    }),
  })
  report.viewing = null
}
const when = (r: ReportRun) => d(new Date(r.at), 'short')
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent v-if="run" class="shiro-dialog report-sheet" data-testid="report-sheet">
        <div class="head">
          <div>
            <p class="kicker">{{ t('report.sheet.kicker', { day: when(run) }) }}</p>
            <DialogTitle class="shiro-dialog-title">{{
              workspace.vault?.project.title
            }}</DialogTitle>
            <p class="muted">
              {{
                run.scope.kind === 'book'
                  ? t('report.start.whole')
                  : t('report.sheet.chapters', { n: run.scope.ids.length }, run.scope.ids.length)
              }}
              <template v-if="run.readers.length">
                · {{ t('report.sheet.readers', { names: run.readers.map(readerName).join(', ') }) }}
              </template>
              <template v-if="run.cost">· {{ money(run.cost.spent, run.cost.unit) }}</template>
            </p>
          </div>
          <div class="acts">
            <ShiroSelect
              v-if="report.runs.length > 1"
              :value="run.id"
              :aria-label="t('report.sheet.which')"
              @change="(v: string) => (report.viewing = v)"
            >
              <option v-for="r in report.runs" :key="r.id" :value="r.id">
                {{ when(r) }} · {{ t(`report.state.${r.state}`) }}
              </option>
            </ShiroSelect>
            <button
              type="button"
              class="shiro-button"
              @click="report.starting = { scope: run.scope }"
            >
              {{ t('report.sheet.again') }}
            </button>
          </div>
        </div>

        <section v-if="run.state !== 'done'" class="progress" data-testid="report-progress">
          <div class="bar" aria-hidden="true">
            <i
              :style="{ width: `${total ? Math.round((run.chapters.length / total) * 100) : 0}%` }"
            />
          </div>
          <p class="muted">
            {{ t(`report.progress.${run.state}`, { done: run.chapters.length, total }) }}
            <template v-if="run.reused"
              >· {{ t('report.start.reused', { n: run.reused }, run.reused) }}</template
            >
          </p>
          <p v-if="run.error" class="error" role="alert">{{ run.error }}</p>
          <div class="acts">
            <button
              v-if="report.running === run.id"
              type="button"
              class="shiro-button"
              data-testid="report-pause"
              @click="report.pause()"
            >
              {{ t('report.progress.pause') }}
            </button>
            <button
              v-else-if="run.state !== 'running' || !report.running"
              type="button"
              class="shiro-button primary"
              data-testid="report-resume"
              @click="report.resume(run.id)"
            >
              {{ t('report.progress.resume') }}
            </button>
            <button
              v-if="report.running !== run.id"
              type="button"
              class="link danger"
              @click="report.remove(run.id)"
            >
              {{ t('report.sheet.delete') }}
            </button>
          </div>
        </section>

        <template v-else>
          <div class="tabs" role="tablist">
            <button
              v-for="k in [
                'letter',
                'pacing',
                'findings',
                'readers',
                'compare',
                'tasks',
                'passes',
              ] as const"
              v-show="k !== 'readers' || run.readers.length"
              :key="k"
              type="button"
              role="tab"
              :aria-selected="tab === k"
              :class="{ on: tab === k }"
              :data-testid="`report-tab-${k}`"
              @click="tab = k"
            >
              {{ t(`report.tab.${k}`) }}
            </button>
          </div>

          <div class="body">
            <article v-if="tab === 'letter' && run.letter" class="letter">
              <section v-for="s in SECTIONS" :key="s">
                <h2>{{ t(`report.section.${s}`) }}</h2>
                <template v-for="(b, i) in blocks(run.letter[s])" :key="i">
                  <ul v-if="b.list">
                    <li v-for="(l, k) in b.list" :key="k">{{ l }}</li>
                  </ul>
                  <p v-else>{{ b.text }}</p>
                </template>
              </section>
              <section>
                <h2>{{ t('report.section.priorities') }}</h2>
                <ol class="priorities">
                  <li v-for="(p, i) in run.letter.priorities" :key="i">
                    <span>{{ p.text }}</span>
                    <span class="scenes">
                      <button
                        v-for="s in p.scenes"
                        :key="s"
                        type="button"
                        class="scene-chip"
                        @click="openScene(s)"
                      >
                        {{ titleOf(s) }}
                      </button>
                    </span>
                  </li>
                </ol>
              </section>
            </article>

            <section v-else-if="tab === 'pacing'" class="pacing">
              <div class="legend">
                <span
                  ><i class="sw tension" aria-hidden="true" />{{ t('report.pacing.tension') }}</span
                >
                <span
                  ><i class="sw engagement" aria-hidden="true" />{{
                    t('report.pacing.engagement')
                  }}</span
                >
                <span><i class="sw stop" aria-hidden="true" />{{ t('report.pacing.stop') }}</span>
              </div>
              <svg
                :viewBox="`0 0 ${W} ${H}`"
                width="100%"
                :height="H"
                role="img"
                :aria-label="t('report.pacing.label')"
              >
                <line x1="0" :y1="H - 20" :x2="W" :y2="H - 20" class="axis" />
                <polyline :points="line('tension')" class="tension" />
                <polyline :points="line('engagement')" class="engagement" />
                <template v-for="(p, i) in points" :key="p.chapter">
                  <circle
                    v-if="p.stop"
                    :cx="x(i)"
                    :cy="y(p.engagement) ?? H - 20"
                    r="6"
                    class="stop"
                  />
                  <text :x="x(i)" :y="H - 4" class="tick">{{ i + 1 }}</text>
                </template>
              </svg>
              <table class="table">
                <thead>
                  <tr>
                    <th>{{ t('report.pacing.chapter') }}</th>
                    <th>{{ t('report.pacing.tension') }}</th>
                    <th>{{ t('report.pacing.engagement') }}</th>
                    <th>{{ t('report.pacing.stop') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="p in points" :key="p.chapter">
                    <td>{{ p.title }}</td>
                    <td>{{ p.tension ?? '–' }}</td>
                    <td>{{ p.engagement ?? '–' }}</td>
                    <td>{{ p.stop ? t('report.pacing.yes') : '' }}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section v-else-if="tab === 'findings'" class="findings">
              <p v-if="!groups.length" class="muted">{{ t('report.findings.none') }}</p>
              <div v-for="g in groups" :key="g.kind" class="group">
                <h3 class="shiro-group-label">{{ t(`report.kind.${g.kind}`) }}</h3>
                <div
                  v-for="f in g.list as ReportFinding[]"
                  :key="f.id"
                  class="finding"
                  :data-testid="`report-finding-${f.kind}`"
                >
                  <p class="msg">
                    {{ f.message }}
                    <em v-if="f.checked" class="checked">{{ t('report.findings.checked') }}</em>
                  </p>
                  <button
                    v-for="(p, i) in f.passages"
                    :key="i"
                    type="button"
                    class="passage"
                    @click="openScene(p.scene)"
                  >
                    <small>{{ titleOf(p.scene) }}</small>
                    <span v-if="p.quote">“{{ p.quote }}”</span>
                  </button>
                </div>
              </div>
            </section>

            <section v-else-if="tab === 'readers'" class="readers">
              <table class="table">
                <thead>
                  <tr>
                    <th>{{ t('report.pacing.chapter') }}</th>
                    <th v-for="id in run.readers" :key="id">{{ readerName(id) }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="c in run.chapters" :key="c.chapter">
                    <td>{{ c.title }}</td>
                    <td v-for="id in run.readers" :key="id">
                      <template v-if="c.readers?.[id]">
                        {{ c.readers[id]!.engagement ?? '–' }}/10 ·
                        {{ t(`report.readers.goOn.${c.readers[id]!.goOn}`) }}
                      </template>
                    </td>
                  </tr>
                </tbody>
              </table>
              <p class="muted">{{ t('report.readers.note') }}</p>
            </section>

            <section v-else-if="tab === 'compare'" class="compare" data-testid="report-compare">
              <p v-if="!done.length" class="muted">{{ t('report.compare.none') }}</p>
              <template v-else-if="comparison">
                <label class="muted">
                  {{ t('report.compare.with') }}
                  <ShiroSelect v-model="older">
                    <option v-for="r in done" :key="r.id" :value="r.id">{{ when(r) }}</option>
                  </ShiroSelect>
                </label>
                <div class="tiles">
                  <div>
                    <b>{{ comparison.c.fixed.length }}</b
                    ><span>{{ t('report.compare.fixed') }}</span>
                  </div>
                  <div>
                    <b>{{ comparison.c.added.length }}</b
                    ><span>{{ t('report.compare.added') }}</span>
                  </div>
                  <div>
                    <b>{{ comparison.c.kept.length }}</b
                    ><span>{{ t('report.compare.kept') }}</span>
                  </div>
                  <div>
                    <b>{{ comparison.c.chapters.filter((c) => c.changed).length }}</b
                    ><span>{{ t('report.compare.changed') }}</span>
                  </div>
                </div>
                <table class="table">
                  <thead>
                    <tr>
                      <th>{{ t('report.pacing.chapter') }}</th>
                      <th>{{ t('report.compare.text') }}</th>
                      <th>{{ t('report.pacing.tension') }}</th>
                      <th>{{ t('report.pacing.engagement') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="c in comparison.c.chapters" :key="c.chapter">
                      <td>{{ c.title }}</td>
                      <td>
                        {{ c.changed ? t('report.compare.revised') : t('report.compare.same') }}
                      </td>
                      <td>{{ c.tension[0] ?? '–' }} → {{ c.tension[1] ?? '–' }}</td>
                      <td>{{ c.engagement[0] ?? '–' }} → {{ c.engagement[1] ?? '–' }}</td>
                    </tr>
                  </tbody>
                </table>
                <div class="lists">
                  <div v-for="k in ['fixed', 'added', 'kept'] as const" :key="k">
                    <h3 class="shiro-group-label">{{ t(`report.compare.${k}`) }}</h3>
                    <p v-for="f in comparison.c[k]" :key="f.id" class="item" :class="k">
                      {{ f.message }}
                    </p>
                  </div>
                </div>
                <p class="muted">{{ t('report.compare.note') }}</p>
              </template>
            </section>

            <section v-else-if="tab === 'passes'" class="plan" data-testid="report-plan">
              <p class="muted">{{ t('report.plan.lead') }}</p>
              <p v-if="!plan.length" class="muted">{{ t('report.plan.none') }}</p>
              <div
                v-for="(s, i) in plan"
                :key="s.template"
                class="planned"
                :data-testid="`report-plan-${s.template}`"
              >
                <div class="ptext">
                  <b>{{ i + 1 }}. {{ s.name }}</b>
                  <em>{{ s.question }}</em>
                  <small>
                    {{ t('report.plan.scenes', { n: s.scenes.length }, s.scenes.length) }} ·
                    {{ t('report.plan.from', { n: s.findings.length }, s.findings.length) }} ·
                    {{ s.scenes.map(titleOf).join(', ') }}
                  </small>
                </div>
                <div class="acts">
                  <template v-if="planned[s.template]">
                    <span class="muted">{{ t('report.plan.added') }}</span>
                    <button
                      v-if="i === 0"
                      type="button"
                      class="shiro-button primary"
                      :data-testid="`report-plan-start-${s.template}`"
                      @click="startPlanned(planned[s.template]!)"
                    >
                      {{ t('report.plan.start') }}
                    </button>
                  </template>
                  <button
                    v-else
                    type="button"
                    class="shiro-button"
                    :data-testid="`report-plan-add-${s.template}`"
                    @click="planPass(s)"
                  >
                    {{
                      s.have ? t('report.plan.use', { name: s.have.name }) : t('report.plan.add')
                    }}
                  </button>
                </div>
              </div>
            </section>

            <section v-else-if="tab === 'tasks'" class="tasks" data-testid="report-tasks">
              <p class="muted">{{ t('report.tasks.lead') }}</p>
              <p v-if="!rows.length" class="muted">{{ t('report.tasks.none') }}</p>
              <div v-for="r in rows" :key="r.key" class="task" :class="{ off: !r.on }">
                <input v-model="r.on" type="checkbox" :aria-label="r.text" />
                <div class="ttext">
                  <span>{{ r.text }}</span>
                  <small>
                    {{
                      r.kind === 'priority'
                        ? t('report.section.priorities')
                        : t(`report.kind.${r.kind}`)
                    }}
                    · {{ r.scenes.map(titleOf).join(', ') }}
                  </small>
                </div>
                <ShiroSelect v-model="r.pass" :aria-label="t('worklist.pass')">
                  <option value="">{{ t('worklist.noPass') }}</option>
                  <option v-for="p in passes.list" :key="p.id" :value="p.id">{{ p.name }}</option>
                </ShiroSelect>
              </div>
              <p v-if="say" class="muted" role="status">{{ say }}</p>
              <div class="acts">
                <button
                  type="button"
                  class="shiro-button primary"
                  :disabled="!picked.length"
                  data-testid="report-add-tasks"
                  @click="addTasks"
                >
                  {{ t('report.tasks.add', { n: picked.length }, picked.length) }}
                </button>
              </div>
            </section>
          </div>
        </template>
        <DialogClose class="close" :aria-label="t('report.sheet.close')">
          <X :size="16" :stroke-width="1.8" />
        </DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.report-sheet {
  width: min(1040px, calc(100 * var(--vw) - 32px));
  height: min(860px, calc(100 * var(--vh) - 48px));
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-3);
  padding-right: 40px;
}
.kicker {
  margin: 0 0 4px;
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ai);
}
.muted {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.error {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.progress {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.bar {
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--line-strong);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--ai);
}
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  border-bottom: 1px solid var(--line);
}
.tabs button {
  padding: 8px 12px;
  margin-bottom: -1px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body-strong);
}
.tabs button.on {
  border-bottom-color: var(--ink);
  color: var(--ink);
}
.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
}
.letter {
  max-width: 680px;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.letter h2 {
  margin: 0 0 6px;
  font-family: var(--font-serif);
  font-weight: 500;
  font-size: 22px;
}
.letter p,
.letter li {
  margin: 0 0 8px;
  font-family: var(--font-serif);
  font-size: 18px;
  line-height: 1.55;
}
.priorities {
  margin: 0;
  padding-left: 22px;
}
.scenes {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-left: 8px;
}
.scene-chip,
.passage {
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--ai-soft);
  color: var(--ai);
  font: var(--type-ui-meta);
  padding: 2px 7px;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.sw {
  display: inline-block;
  width: 16px;
  height: 3px;
}
.sw.tension {
  background: var(--chart-1);
}
.sw.engagement {
  background: var(--chart-3);
}
.sw.stop {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--vermilion);
}
svg .axis {
  stroke: var(--line-strong);
}
svg .tension,
svg .engagement {
  fill: none;
  stroke-width: 2.5;
}
svg .tension {
  stroke: var(--chart-1);
}
svg .engagement {
  stroke: var(--chart-3);
  stroke-dasharray: 6 5;
}
svg .stop {
  fill: var(--vermilion);
}
svg .tick {
  fill: var(--ink-faint);
  font: var(--type-ui-meta);
  font-size: 11px;
  text-anchor: middle;
}
.table {
  width: 100%;
  margin-top: var(--space-3);
  border-collapse: collapse;
  font: var(--type-ui-body);
}
.table th,
.table td {
  padding: 7px 8px;
  border-bottom: 1px solid var(--line);
  text-align: left;
}
.table th {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.findings,
.tasks {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.group h3,
.lists h3 {
  margin: 0 0 6px;
}
.finding {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 10px 12px;
  margin-bottom: 6px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
.msg {
  margin: 0;
  font: var(--type-ui-body);
}
.checked {
  margin-left: 6px;
  color: var(--success);
  font: var(--type-ui-meta);
  font-style: normal;
}
.passage {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  background: var(--sheet-sunken);
  color: var(--ink);
  text-align: left;
  padding: 6px 9px;
}
.passage span {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 15px;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
}
.tiles div {
  display: flex;
  flex-direction: column;
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
.tiles b {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 30px;
}
.tiles span {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.lists {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: var(--space-3);
  margin: var(--space-3) 0;
}
.item {
  margin: 0 0 4px;
  padding: 6px 9px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
}
.item.fixed {
  text-decoration: line-through;
  color: var(--success);
}
.item.added {
  color: var(--danger);
}
.plan {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.planned {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
}
.ptext {
  flex: 1 1 320px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font: var(--type-ui-body);
}
.ptext em {
  font-family: var(--font-serif);
  font-size: 17px;
}
.ptext small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.task {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.task.off {
  opacity: 0.6;
}
.task input {
  margin-top: 3px;
  accent-color: var(--ink);
}
.ttext {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font: var(--type-ui-body);
}
.ttext small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.close {
  position: absolute;
  top: 14px;
  right: 14px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
