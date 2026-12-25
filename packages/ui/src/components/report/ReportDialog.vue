<script setup lang="ts">
import type { ReportEstimate } from '@shiro/ai'
import type { ReportScope } from '@shiro/core'
import { Check, X } from 'lucide-vue-next'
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
import { useAiStore } from '../../stores/ai'
import { useReportStore } from '../../stores/report'
import { useWorkspaceStore } from '../../stores/workspace'

// Read the book (the manuscript report): what to read, who reads along with the editor, and what
// it costs, before anything runs. The estimate follows every choice; chapters unchanged since the
// last report keep their reading and cost nothing. Start runs it; the sheet shows it as it goes.
const { t, n: num } = useI18n()
const report = useReportStore()
const ai = useAiStore()
const workspace = useWorkspaceStore()

const open = computed({
  get: () => !!report.starting,
  set: (v) => {
    if (!v) report.starting = null
  },
})

const whole = ref(true)
const chosen = ref<string[]>([])
const readers = ref<string[]>([])
const limit = ref('')
const est = ref<(ReportEstimate & { reads: string; writes: string }) | null>(null)
const blocked = ref(false)
const busy = ref(false)

const chapters = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? v.bookFolders().map((f) => ({ id: f.node.id, title: f.title })) : []
})
const scope = computed<ReportScope>(() =>
  whole.value || !chosen.value.length ? { kind: 'book' } : { kind: 'chapters', ids: chosen.value },
)

watch(open, (o) => {
  if (!o) return
  const s = report.starting?.scope
  whole.value = !s || s.kind === 'book'
  chosen.value = s?.kind === 'chapters' ? [...s.ids] : []
  readers.value = report.latest?.readers.length ? [...report.latest.readers] : []
  limit.value = ''
  adding.value = false
})

let asked = 0
watch(
  [open, scope, readers],
  async () => {
    if (!open.value) return
    const mine = ++asked
    const e = await report.estimate(scope.value, readers.value)
    if (mine !== asked) return
    est.value = e
    blocked.value = !e
  },
  { deep: true, immediate: true },
)

const money = (x: number | null, unit: ReportEstimate['unit']) =>
  x == null
    ? ''
    : unit === 'credits'
      ? t('report.start.credits', { n: num(Math.ceil(x)) }, Math.ceil(x))
      : `$${x.toFixed(2)}`
const total = computed(() => (est.value ? money(est.value.cost, est.value.unit) : ''))
const defaultLimit = computed(() => {
  const e = est.value
  if (!e || e.cost == null) return null
  return e.unit === 'credits'
    ? Math.max(10, Math.ceil(e.cost * 3))
    : Math.max(0.5, Math.ceil(e.cost * 300) / 100)
})

function toggle(list: string[], id: string) {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

async function go() {
  if (busy.value || !est.value) return
  busy.value = true
  try {
    const l = Number(limit.value.replace(/[^0-9.]/g, ''))
    void report.start(scope.value, readers.value, Number.isFinite(l) && l > 0 ? l : undefined)
  } finally {
    busy.value = false
  }
}

// ---------------------------------------------------------------- a reader of the writer's own

const adding = ref(false)
const newName = ref('')
const newBrief = ref('')
async function addReader() {
  if (!newName.value.trim() || !newBrief.value.trim()) return
  const r = await report.saveReader({ name: newName.value.trim(), brief: newBrief.value.trim() })
  if (r) readers.value = [...readers.value, r.id]
  newName.value = ''
  newBrief.value = ''
  adding.value = false
}
const SECTIONS = ['premise', 'structure', 'pacing', 'arcs', 'setups', 'holes', 'stops'] as const
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog report-start" data-testid="report-start">
        <DialogTitle class="shiro-dialog-title">{{ t('report.start.title') }}</DialogTitle>
        <p class="lead">{{ t('report.start.lead') }}</p>
        <div class="cols">
          <div class="form">
            <fieldset class="field">
              <legend class="shiro-group-label">{{ t('report.start.what') }}</legend>
              <div class="chips">
                <button
                  type="button"
                  class="chip"
                  :class="{ on: whole }"
                  :aria-pressed="whole"
                  data-testid="report-whole"
                  @click="whole = true"
                >
                  {{ t('report.start.whole') }}
                </button>
                <button
                  v-if="chapters.length > 1"
                  type="button"
                  class="chip"
                  :class="{ on: !whole }"
                  :aria-pressed="!whole"
                  data-testid="report-some"
                  @click="whole = false"
                >
                  {{ t('report.start.some') }}
                </button>
              </div>
              <div v-if="!whole" class="chips sub">
                <button
                  v-for="c in chapters"
                  :key="c.id"
                  type="button"
                  class="chip"
                  :class="{ on: chosen.includes(c.id) }"
                  :aria-pressed="chosen.includes(c.id)"
                  @click="chosen = toggle(chosen, c.id)"
                >
                  {{ c.title }}
                </button>
              </div>
            </fieldset>
            <fieldset class="field">
              <legend class="shiro-group-label">{{ t('report.start.who') }}</legend>
              <div class="readers">
                <div class="reader on always">
                  <span class="dot editor" aria-hidden="true" />
                  <span class="rtext">
                    <b>{{ t('report.start.editor') }}</b>
                    <small>{{ t('report.start.editorHint') }}</small>
                  </span>
                </div>
                <button
                  v-for="r in report.readers"
                  :key="r.id"
                  type="button"
                  class="reader"
                  :class="{ on: readers.includes(r.id) }"
                  :aria-pressed="readers.includes(r.id)"
                  :data-testid="`report-reader-${r.id}`"
                  @click="readers = toggle(readers, r.id)"
                >
                  <span class="dot" :data-reader="r.id" aria-hidden="true" />
                  <span class="rtext">
                    <b>{{ r.name }}</b>
                    <small>{{ r.brief }}</small>
                  </span>
                </button>
              </div>
              <p v-if="report.mine.length" class="mine">
                <span v-for="r in report.mine" :key="r.id">
                  {{ r.name }}
                  <button
                    type="button"
                    class="link danger"
                    :aria-label="t('report.start.removeReader', { name: r.name })"
                    @click="
                      ((readers = readers.filter((x) => x !== r.id)), report.removeReader(r.id))
                    "
                  >
                    {{ t('report.start.remove') }}
                  </button>
                </span>
              </p>
              <button
                v-if="!adding"
                type="button"
                class="link"
                data-testid="report-new-reader"
                @click="adding = true"
              >
                {{ t('report.start.newReader') }}
              </button>
              <div v-else class="new-reader">
                <label class="shiro-field">
                  {{ t('report.start.readerName') }}
                  <input v-model="newName" class="shiro-input" name="reader-name" />
                </label>
                <label class="shiro-field">
                  {{ t('report.start.readerBrief') }}
                  <textarea
                    v-model="newBrief"
                    class="shiro-input"
                    rows="3"
                    name="reader-brief"
                    :placeholder="t('report.start.readerBriefHint')"
                  />
                </label>
                <div class="row">
                  <button type="button" class="shiro-button" @click="adding = false">
                    {{ t('report.start.cancel') }}
                  </button>
                  <button
                    type="button"
                    class="shiro-button primary"
                    :disabled="!newName.trim() || !newBrief.trim()"
                    data-testid="report-save-reader"
                    @click="addReader"
                  >
                    {{ t('report.start.saveReader') }}
                  </button>
                </div>
              </div>
            </fieldset>
            <fieldset class="field">
              <legend class="shiro-group-label">{{ t('report.start.inLetter') }}</legend>
              <div class="chips">
                <span v-for="s in SECTIONS" :key="s" class="chip given">
                  <Check :size="12" :stroke-width="2.4" aria-hidden="true" />{{
                    t(`report.section.${s}`)
                  }}
                </span>
              </div>
            </fieldset>
          </div>
          <aside
            class="estimate"
            :aria-label="t('report.start.before')"
            data-testid="report-estimate"
          >
            <p class="shiro-group-label">{{ t('report.start.before') }}</p>
            <template v-if="est">
              <p v-if="total" class="big">≈ {{ total }}</p>
              <p v-else class="big small">{{ t('report.start.free') }}</p>
              <p class="muted">{{ t('report.start.minutes', { n: est.minutes }, est.minutes) }}</p>
              <ul class="lines">
                <li>
                  <span>{{ t('report.start.reading', { n: est.toRead }, est.toRead) }}</span>
                  <span>{{ money(est.parts.reading, est.unit) }}</span>
                </li>
                <li>
                  <span>{{ t('report.start.letter') }}</span>
                  <span>{{ money(est.parts.letter, est.unit) }}</span>
                </li>
                <li>
                  <span>{{ t('report.start.checks') }}</span>
                  <span>{{ money(est.parts.checks, est.unit) }}</span>
                </li>
              </ul>
              <p v-if="est.reused" class="reused" data-testid="report-reused">
                <Check :size="14" :stroke-width="2" aria-hidden="true" />
                {{ t('report.start.reused', { n: est.reused }, est.reused) }}
              </p>
              <p class="muted">
                {{ t('report.start.models', { reads: est.reads, writes: est.writes }) }}
              </p>
              <label v-if="defaultLimit" class="limit">
                {{ t('report.start.pauseAt') }}
                <input
                  v-model="limit"
                  class="shiro-input"
                  inputmode="decimal"
                  :placeholder="String(defaultLimit)"
                  :aria-label="t('report.start.pauseAt')"
                />
              </label>
            </template>
            <p v-else-if="blocked" class="muted" role="status">
              {{ ai.toolsOff ? t('report.start.aiOff') : t('report.start.noModel') }}
            </p>
            <p v-else class="muted">{{ t('report.start.estimating') }}</p>
          </aside>
        </div>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{
            t('report.start.cancel')
          }}</DialogClose>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="!est || busy || !!report.running"
            data-testid="report-go"
            @click="go"
          >
            {{ total ? t('report.start.goCost', { cost: total }) : t('report.start.go') }}
          </button>
        </div>
        <DialogClose class="close" :aria-label="t('report.start.cancel')">
          <X :size="16" :stroke-width="1.8" />
        </DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.report-start {
  width: min(960px, calc(100 * var(--vw) - 32px));
  max-height: calc(100 * var(--vh) - 48px);
  overflow-y: auto;
}
.lead {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.cols {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-5);
}
.form {
  flex: 999 1 440px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.chip.on {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.chip.given {
  border-color: transparent;
  background: var(--ai-soft);
  color: var(--ai);
}
.readers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 8px;
}
.reader {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 12px;
  border: 1.5px solid transparent;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.reader.on {
  border-color: var(--ink);
  background: var(--sheet);
}
.reader.always {
  opacity: 0.9;
}
.rtext {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.reader b {
  font-weight: 600;
}
.reader small {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.dot {
  flex: none;
  width: 12px;
  height: 12px;
  margin-top: 4px;
  border-radius: 50%;
  background: var(--label-slate);
}
.dot.editor {
  background: var(--ai);
}
.dot[data-reader='emotional'] {
  background: var(--label-plum);
}
.dot[data-reader='structure'] {
  background: var(--label-indigo);
}
.dot[data-reader='plausibility'] {
  background: var(--label-ochre);
}
.dot[data-reader='genre'] {
  background: var(--label-moss);
}
.mine {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.new-reader {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.row {
  display: flex;
  gap: var(--space-2);
}
.estimate {
  flex: 1 1 280px;
  min-width: 0;
  align-self: flex-start;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.big {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 40px;
  line-height: 1;
}
.big.small {
  font-size: 24px;
}
.muted {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.lines {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line-strong);
}
.lines li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
  font: var(--type-ui-body);
}
.lines li span:last-child {
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.reused {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--success);
  font: var(--type-ui-meta);
}
.limit {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.limit input {
  width: 90px;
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
.link:hover {
  color: var(--ink);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
