<script setup lang="ts">
import { inLang } from '../../i18n/inLang'
import { langOf } from '@shiro/core'
import {
  computeView,
  fieldsOf,
  parseView,
  SHIPPED_VIEWS,
  sceneScriptStyle,
  viewName,
  type CellMark,
  type LineData,
  type MatrixData,
  type OrderKind,
  type ShareData,
  type ViewData,
  type ViewDef,
} from '@shiro/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePluginStoryStore } from '../../stores/pluginStory'
import { useStoryStore } from '../../stores/story'
import PluginView from '../plugins/PluginView.vue'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'
import BoardReading from './BoardReading.vue'
import BoardScript from './BoardScript.vue'

// The Board's Charts mode (docs/analysis 16.1): the views the project and its series have, and
// Shiro's own, one at a time, with the Board's filter and collection applied, an Order menu and,
// in a series, the book picker. Each is drawn in SVG with a table beside it; every mark opens its
// scene. Like every view of the Board it draws the scenes' properties: what Shiro read and the
// writer has not kept is left out (`kept`), for World's Review queue. Reading level (each chapter
// graded against the book's readers) and, in a book with script scenes, Script (what a production
// reads off the headings and cues) are views here too; they were Board modes of their own until
// 2026-11-12. Who knows what is on World's Secrets page: secrets are World entries.
const props = defineProps<{ sceneIds: string[] }>()
const emit = defineEmits<{ open: [id: string]; openChapter: [id: string] }>()
const { t, locale } = useI18n()
const workspace = useWorkspaceStore()
const story = useStoryStore()
const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))

/** View files of the project, then the series' (`.shiro/views/*.json`). */
const files = shallowRef<ViewDef[]>([])
async function loadFiles() {
  const out: ViewDef[] = []
  const sources = [workspace.vault?.fs, ...workspace.groups.map((g) => g.fs)].filter((x) => !!x)
  for (const fs of sources) {
    if (!(await fs!.exists('.shiro/views').catch(() => false))) continue
    for (const e of await fs!.list('.shiro/views'))
      if (e.kind === 'file' && e.name.endsWith('.json'))
        try {
          const v = parseView(JSON.parse(await fs!.read(`.shiro/views/${e.name}`)), e.name)
          if (v && !out.some((x) => x.id === v.id)) out.push(v)
        } catch {
          // A file that does not read as a view is left out.
        }
  }
  files.value = out
}
watch(
  () => [workspace.vault, workspace.groups],
  () => void loadFiles(),
  { immediate: true },
)

// Plugins' view files, after the project's own; then the views plugins' scripts draw (20.1).
const fromPlugins = usePluginStoryStore()
const views = computed(() => {
  const own = [
    ...files.value,
    ...fromPlugins.viewFiles.filter((v) => !files.value.some((f) => f.id === v.id)),
  ]
  return [...own, ...SHIPPED_VIEWS.filter((s) => !own.some((f) => f.id === s.id))]
})
const scriptView = computed(() => fromPlugins.scriptViews.find((v) => v.key === viewId.value))
const viewId = ref('ratings')
/** Reading level and Script are drawn by their own components, from the text, not from a query. */
const READING = 'reading-level'
const SCRIPT = 'script'
const own = computed(() => viewId.value === READING || viewId.value === SCRIPT)
/** Whether the book has a script scene: Script is offered then (docs/script). */
const hasScript = computed(() => {
  void workspace.version
  const v = workspace.vault
  return !!v && v.scenes().some((s) => !!sceneScriptStyle(s.meta, v.project, v.series))
})
watch(hasScript, (on) => {
  if (!on && viewId.value === SCRIPT) viewId.value = 'ratings'
})
const view = computed(() => views.value.find((v) => v.id === viewId.value) ?? views.value[0]!)
const order = ref<OrderKind>('reading')
const ORDERS: OrderKind[] = ['reading', 'story', 'chronology', 'release']
/** The open book by default; All books draws the series (4.3). */
const book = ref<string>('')
watch(
  () => workspace.vault?.project.id,
  (id) => (book.value = id ?? ''),
  { immediate: true },
)
const books = computed(() => story.data?.books ?? [])
const asTable = ref(false)

const data = computed<ViewData | null>(() => {
  const d = story.data
  if (!d || own.value || scriptView.value) return null
  const v = workspace.vault
  return computeView(d, view.value, {
    book: book.value || null,
    // The Board's filter applies to the open book; other books are drawn whole.
    scenes: new Set([
      ...props.sceneIds,
      ...d.books.filter((b) => b.id !== v?.project.id).flatMap((b) => b.scenes.map((s) => s.id)),
    ]),
    order: order.value,
    fields: v ? fieldsOf(v) : [],
    lang: lang.value,
    kept: true,
  })
})
const line = computed(() =>
  data.value && ['line', 'bar', 'stacked'].includes(data.value.type)
    ? (data.value as LineData)
    : null,
)
const matrix = computed(() =>
  data.value && ['matrix', 'heatmap'].includes(data.value.type) ? (data.value as MatrixData) : null,
)
const share = computed(() => (data.value?.type === 'share' ? (data.value as ShareData) : null))
const empty = computed(() => {
  if (own.value) return false
  const d = data.value
  if (!d || !d.x.length) return true
  if (line.value) return !line.value.series.length
  if (matrix.value) return !matrix.value.rows.length
  return !share.value?.values.length
})

// ---------------------------------------------------------------- geometry

const color = (i: number) => `var(--chart-${(i % 8) + 1})`
const STEP = computed(() => (data.value && data.value.x.length > 40 ? 14 : 22))
const LEFT = 40
const TOP = 12
const H = 200
const width = computed(() => LEFT + (data.value?.x.length ?? 0) * STEP.value + 12)

/** Series the writer turned off in the legend, by name. */
const hidden = ref<string[]>([])
watch(viewId, () => (hidden.value = []))
const yMax = computed(() => {
  const l = line.value
  if (!l) return 1
  const shown = l.series.filter((s) => !hidden.value.includes(s.name))
  const fixed = shown.find((s) => s.max)?.max
  const all = shown.flatMap((s) => s.values.filter((v): v is number => v !== null))
  return Math.max(
    fixed ?? 0,
    ...all,
    ...(l.targets ?? []).filter((x): x is number => x !== null),
    1,
  )
})
const y = (v: number) => TOP + H - (v / yMax.value) * H
const xAt = (i: number) => LEFT + i * STEP.value + STEP.value / 2
const ticks = computed(() => {
  const m = yMax.value
  const step = m <= 10 ? (m <= 5 ? 1 : 2) : Math.pow(10, Math.floor(Math.log10(m)))
  const out: number[] = []
  for (let v = 0; v <= m + 1e-9; v += step * (m / step > 8 ? 2 : 1)) out.push(Math.round(v))
  return out
})
function pathOf(values: (number | null)[]) {
  let d = ''
  let pen = false
  values.forEach((v, i) => {
    if (v === null) return void (pen = false)
    d += `${pen ? 'L' : 'M'}${xAt(i)},${y(v)}`
    pen = true
  })
  return d
}

const CELL = 18
const LABEL = 150
const mWidth = computed(() => LABEL + (matrix.value?.x.length ?? 0) * CELL + 8)
const mHeight = computed(() => (matrix.value?.rows.length ?? 0) * CELL + 8)
const markText = (m: CellMark | number | null) =>
  m === null || m === 0 ? '' : typeof m === 'number' ? String(m) : t(`board.charts.marks.${m}`)
const shade = (n: number) => 0.18 + (0.82 * n) / (matrix.value?.max ?? 1)
const absent = computed(() =>
  (matrix.value?.gaps ?? []).map((g) =>
    t(
      'board.charts.absent',
      { name: matrix.value!.rows[g.row]!.label, n: g.to - g.from + 1 },
      g.to - g.from + 1,
    ),
  ),
)

const pointLabel = (series: string, v: number | null, i: number) =>
  t('board.charts.point', {
    series,
    value: v === null ? t('board.charts.none') : Number.isInteger(v) ? v : v.toFixed(1),
    at: data.value!.x[i]!.label,
  })
function open(i: number) {
  const s = data.value?.x[i]?.scene
  if (s) emit('open', s)
}
const summary = computed(() =>
  t('board.charts.summary', {
    name: viewName(view.value, lang.value),
    n: data.value?.x.length ?? 0,
  }),
)
</script>

<template>
  <section class="charts" :aria-label="t('board.charts.title')">
    <div class="bar">
      <ShiroSelect v-model="viewId" class="pick" :aria-label="t('board.charts.view')">
        <option v-for="v in views" :key="v.id" :value="v.id">{{ viewName(v, lang) }}</option>
        <option :value="READING">{{ t('board.readingMode') }}</option>
        <option v-if="hasScript" :value="SCRIPT">{{ t('board.scriptMode') }}</option>
        <option v-for="v in fromPlugins.scriptViews" :key="v.key" :value="v.key">
          {{ inLang(v.view, 'title', lang) || v.view.title }}
        </option>
      </ShiroSelect>
      <ShiroSelect v-if="!own" v-model="order" class="pick" :aria-label="t('world.asOf.order')">
        <option v-for="o in ORDERS" :key="o" :value="o">{{ t(`world.asOf.orders.${o}`) }}</option>
      </ShiroSelect>
      <ShiroSelect
        v-if="books.length > 1 && !own"
        v-model="book"
        class="pick"
        :aria-label="t('board.charts.book')"
      >
        <option v-for="b in books" :key="b.id" :value="b.id">
          {{ t('world.book', { n: b.number }) }}
        </option>
        <option value="">{{ t('world.continuity.allBooks') }}</option>
      </ShiroSelect>
      <button
        v-if="!own"
        type="button"
        class="shiro-button"
        :aria-pressed="asTable"
        @click="asTable = !asTable"
      >
        {{ t('board.charts.table') }}
      </button>
    </div>

    <PluginView
      v-if="scriptView"
      :plugin="scriptView.plugin.id"
      :name="scriptView.plugin.name"
      :view="scriptView.view.id"
    />
    <BoardReading
      v-else-if="viewId === READING"
      :scene-ids="sceneIds"
      @open="emit('open', $event)"
      @open-chapter="emit('openChapter', $event)"
    />
    <BoardScript v-else-if="viewId === SCRIPT" :scene-ids="sceneIds" @open="emit('open', $event)" />
    <p v-else-if="empty" class="muted" data-testid="chart-empty">
      {{ t('board.charts.empty') }}
    </p>

    <!-- Lines and bars -->
    <template v-else-if="line">
      <div
        v-if="line.series.length > 1"
        class="legend"
        role="group"
        :aria-label="t('board.charts.legend')"
      >
        <button
          v-for="(s, si) in line.series"
          :key="s.name"
          type="button"
          class="key"
          :aria-pressed="!hidden.includes(s.name)"
          @click="
            hidden = hidden.includes(s.name)
              ? hidden.filter((x) => x !== s.name)
              : [...hidden, s.name]
          "
        >
          <span class="swatch" :style="{ background: color(si) }" aria-hidden="true" />{{ s.name }}
        </button>
      </div>
      <div v-if="!asTable" class="scroll">
        <svg
          :width="width"
          :height="H + TOP + 28"
          :viewBox="`0 0 ${width} ${H + TOP + 28}`"
          role="group"
          :aria-label="summary"
          data-testid="chart"
          :data-view="view.id"
        >
          <g class="grid" aria-hidden="true">
            <template v-for="tk in ticks" :key="tk">
              <line :x1="LEFT" :x2="width - 8" :y1="y(tk)" :y2="y(tk)" />
              <text :x="LEFT - 6" :y="y(tk) + 4" text-anchor="end">{{ tk }}</text>
            </template>
          </g>
          <template v-if="line.type === 'bar' || line.type === 'stacked'">
            <g v-for="(s, si) in line.series" v-show="!hidden.includes(s.name)" :key="s.name">
              <rect
                v-for="(v, i) in s.values"
                v-show="v !== null && v > 0"
                :key="i"
                class="mark"
                :x="xAt(i) - STEP / 2 + 2"
                :y="y(v ?? 0)"
                :width="STEP - 4"
                :height="Math.max(0, TOP + H - y(v ?? 0))"
                rx="3"
                :style="{ fill: color(si), stroke: color(si) }"
                tabindex="0"
                role="button"
                :aria-label="pointLabel(s.name, v, i)"
                @click="open(i)"
                @keydown.enter.prevent="open(i)"
              >
                <title>{{ pointLabel(s.name, v, i) }}</title>
              </rect>
            </g>
            <template v-if="line.targets">
              <line
                v-for="(tg, i) in line.targets"
                v-show="tg !== null"
                :key="`t${i}`"
                class="target"
                :x1="xAt(i) - STEP / 2 + 1"
                :x2="xAt(i) + STEP / 2 - 1"
                :y1="y(tg ?? 0)"
                :y2="y(tg ?? 0)"
                aria-hidden="true"
              />
            </template>
          </template>
          <template v-else>
            <g v-for="(s, si) in line.series" v-show="!hidden.includes(s.name)" :key="s.name">
              <path
                :d="pathOf(s.values)"
                class="line"
                :style="{ stroke: color(si) }"
                :stroke-dasharray="s.dashed ? '5 4' : undefined"
                aria-hidden="true"
              />
              <circle
                v-for="(v, i) in s.values"
                v-show="v !== null"
                :key="i"
                class="mark dot"
                :cx="xAt(i)"
                :cy="y(v ?? 0)"
                r="4"
                :style="{ fill: color(si), stroke: color(si) }"
                tabindex="0"
                role="button"
                :aria-label="pointLabel(s.name, v, i)"
                @click="open(i)"
                @keydown.enter.prevent="open(i)"
              >
                <title>{{ pointLabel(s.name, v, i) }}</title>
              </circle>
            </g>
          </template>
          <g class="axis" aria-hidden="true">
            <line :x1="LEFT" :x2="width - 8" :y1="TOP + H" :y2="TOP + H" />
            <text
              v-for="(p, i) in line.x"
              v-show="line.x.length <= 24 || i % Math.ceil(line.x.length / 24) === 0"
              :key="p.id"
              :x="xAt(i)"
              :y="TOP + H + 16"
              text-anchor="middle"
            >
              {{ i + 1 }}
            </text>
          </g>
        </svg>
      </div>
      <table v-else class="table" data-testid="chart-table">
        <caption class="sr-only">
          {{
            summary
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col">{{ t('board.charts.at') }}</th>
            <th v-for="s in line.series" :key="s.name" scope="col">{{ s.name }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(p, i) in line.x" :key="p.id">
            <th scope="row">
              <button type="button" class="link" @click="open(i)">{{ p.label }}</button>
            </th>
            <td v-for="s in line.series" :key="s.name">
              {{ s.values[i] ?? '' }}
            </td>
          </tr>
        </tbody>
      </table>
    </template>

    <!-- Matrices and heatmaps -->
    <template v-else-if="matrix">
      <div v-if="!asTable" class="scroll">
        <svg
          :width="mWidth"
          :height="mHeight + 24"
          :viewBox="`0 0 ${mWidth} ${mHeight + 24}`"
          role="group"
          :aria-label="summary"
          data-testid="chart"
          :data-view="view.id"
        >
          <g v-for="(r, ri) in matrix.rows" :key="r.id">
            <text class="row-label" :x="LABEL - 8" :y="ri * CELL + CELL / 2 + 8" text-anchor="end">
              {{ r.label }}
            </text>
            <g v-for="(c, ci) in matrix.cells[ri]" :key="ci">
              <rect
                class="cell"
                :x="LABEL + ci * CELL + 1"
                :y="ri * CELL + 5"
                :width="CELL - 2"
                :height="CELL - 2"
                rx="3"
                :style="
                  matrix.type === 'heatmap' && typeof c === 'number' && c > 0
                    ? { fill: 'var(--chart-1)', opacity: shade(c) }
                    : undefined
                "
                :tabindex="c ? 0 : -1"
                :role="c ? 'button' : undefined"
                :aria-label="c ? `${r.label}, ${matrix.x[ci]!.label}: ${markText(c)}` : undefined"
                @click="c && open(ci)"
                @keydown.enter.prevent="c && open(ci)"
              >
                <title v-if="c">{{ `${r.label}, ${matrix.x[ci]!.label}: ${markText(c)}` }}</title>
              </rect>
              <template v-if="matrix.type === 'matrix' && c">
                <circle
                  v-if="c === 'pov'"
                  class="m-pov"
                  :cx="LABEL + ci * CELL + CELL / 2"
                  :cy="ri * CELL + 4 + CELL / 2"
                  r="5"
                  aria-hidden="true"
                />
                <circle
                  v-else-if="c === 'cast'"
                  class="m-cast"
                  :cx="LABEL + ci * CELL + CELL / 2"
                  :cy="ri * CELL + 4 + CELL / 2"
                  r="3.5"
                  aria-hidden="true"
                />
                <circle
                  v-else-if="c === 'mentioned'"
                  class="m-ment"
                  :cx="LABEL + ci * CELL + CELL / 2"
                  :cy="ri * CELL + 4 + CELL / 2"
                  r="3.5"
                  aria-hidden="true"
                />
                <rect
                  v-else
                  class="m-here"
                  :x="LABEL + ci * CELL + 5"
                  :y="ri * CELL + 9"
                  width="8"
                  height="8"
                  rx="2"
                  aria-hidden="true"
                />
              </template>
            </g>
          </g>
          <rect
            v-for="(g, gi) in matrix.gaps ?? []"
            :key="`g${gi}`"
            class="gap"
            :x="LABEL + g.from * CELL"
            :y="g.row * CELL + 4"
            :width="(g.to - g.from + 1) * CELL"
            :height="CELL"
            rx="4"
            data-testid="absence"
            aria-hidden="true"
          />
          <g class="axis" aria-hidden="true">
            <text
              v-for="(p, i) in matrix.x"
              v-show="matrix.x.length <= 30 || i % Math.ceil(matrix.x.length / 30) === 0"
              :key="p.id"
              :x="LABEL + i * CELL + CELL / 2"
              :y="mHeight + 18"
              text-anchor="middle"
            >
              {{ i + 1 }}
            </text>
          </g>
        </svg>
      </div>
      <table v-else class="table" data-testid="chart-table">
        <caption class="sr-only">
          {{
            summary
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col" />
            <th v-for="(p, i) in matrix.x" :key="p.id" scope="col">
              <button type="button" class="link" :title="p.label" @click="open(i)">
                {{ i + 1 }}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, ri) in matrix.rows" :key="r.id">
            <th scope="row">{{ r.label }}</th>
            <td v-for="(c, ci) in matrix.cells[ri]" :key="ci">{{ markText(c) }}</td>
          </tr>
        </tbody>
      </table>
      <ul v-if="absent.length" class="absent" data-testid="absent">
        <li v-for="a in absent" :key="a">{{ a }}</li>
      </ul>
      <p
        v-if="
          matrix.type === 'matrix' &&
          matrix.cells.flat().some((c) => c === 'pov' || c === 'mentioned')
        "
        class="note keys"
      >
        <span
          ><svg width="12" height="12" aria-hidden="true">
            <circle cx="6" cy="6" r="5" class="m-pov" /></svg
          >{{ t('board.charts.marks.pov') }}</span
        >
        <span
          ><svg width="12" height="12" aria-hidden="true">
            <circle cx="6" cy="6" r="3.5" class="m-cast" /></svg
          >{{ t('board.charts.marks.cast') }}</span
        >
        <span
          ><svg width="12" height="12" aria-hidden="true">
            <circle cx="6" cy="6" r="3.5" class="m-ment" /></svg
          >{{ t('board.charts.marks.mentioned') }}</span
        >
      </p>
    </template>

    <!-- Shares -->
    <template v-else-if="share">
      <div class="legend" role="list" :aria-label="t('board.charts.legend')">
        <span v-for="(v, vi) in share.values" :key="v" class="key" role="listitem">
          <span class="swatch" :style="{ background: color(vi) }" aria-hidden="true" />{{ v }}
        </span>
      </div>
      <div v-if="!asTable" class="scroll">
        <svg
          :width="LEFT + share.x.length * 28 + 12"
          :height="H + TOP + 28"
          role="group"
          :aria-label="summary"
          data-testid="chart"
          :data-view="view.id"
        >
          <g v-for="(p, i) in share.x" :key="p.id">
            <template v-for="(n, vi) in share.counts[i]" :key="vi">
              <rect
                v-if="n > 0"
                class="mark"
                :x="LEFT + i * 28 + 3"
                :y="
                  TOP +
                  (H * share.counts[i]!.slice(0, vi).reduce((a, b) => a + b, 0)) /
                    share.counts[i]!.reduce((a, b) => a + b, 0) +
                  1
                "
                width="22"
                :height="Math.max(0, (H * n) / share.counts[i]!.reduce((a, b) => a + b, 0) - 2)"
                rx="3"
                :style="{ fill: color(vi) }"
                tabindex="0"
                role="button"
                :aria-label="t('board.charts.shareOf', { value: share.values[vi], n, at: p.label })"
                @click="open(i)"
                @keydown.enter.prevent="open(i)"
              >
                <title>
                  {{ t('board.charts.shareOf', { value: share.values[vi], n, at: p.label }) }}
                </title>
              </rect>
            </template>
            <text
              class="axis-text"
              :x="LEFT + i * 28 + 14"
              :y="TOP + H + 16"
              text-anchor="middle"
              aria-hidden="true"
            >
              {{ i + 1 }}
            </text>
          </g>
        </svg>
      </div>
      <table v-else class="table" data-testid="chart-table">
        <caption class="sr-only">
          {{
            summary
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col">{{ t('board.charts.at') }}</th>
            <th v-for="v in share.values" :key="v" scope="col">{{ v }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(p, i) in share.x" :key="p.id">
            <th scope="row">
              <button type="button" class="link" @click="open(i)">{{ p.label }}</button>
            </th>
            <td v-for="(n, vi) in share.counts[i]" :key="vi">{{ n }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>

<style scoped>
.charts {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: var(--space-4);
  min-width: 0;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.pick {
  width: auto;
}
.muted {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.keys {
  gap: 14px;
}
.keys span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
}
.key {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: var(--type-ui-body);
  color: var(--ink);
}
.key[aria-pressed='false'] {
  color: var(--ink-faint);
}
.key[aria-pressed='false'] .swatch {
  opacity: 0.3;
}
.swatch {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}
.scroll {
  overflow-x: auto;
  max-width: 100%;
}
svg {
  display: block;
}
.grid line {
  stroke: var(--line);
  stroke-width: 1;
}
.grid text,
.axis text,
.axis-text {
  font: var(--type-mono-count);
  fill: var(--ink-faint);
}
.axis line {
  stroke: var(--line-strong);
}
.line {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
}
.mark {
  stroke-width: 2;
  cursor: pointer;
}
.dot {
  stroke: var(--sheet);
}
.mark:focus-visible {
  outline: none;
  stroke: var(--focus) !important;
  stroke-width: 3;
}
.target {
  stroke: var(--ink);
  stroke-width: 2;
}
.row-label {
  font: var(--type-ui-body);
  fill: var(--ink);
}
.cell {
  fill: var(--sheet-sunken);
}
.cell[role='button'] {
  cursor: pointer;
}
.cell:focus-visible {
  outline: none;
  stroke: var(--focus);
  stroke-width: 2;
}
.m-pov,
.m-cast,
.m-here {
  fill: var(--chart-1);
  pointer-events: none;
}
.m-ment {
  fill: var(--sheet);
  stroke: var(--chart-1);
  stroke-width: 1.5;
  pointer-events: none;
}
.gap {
  fill: none;
  stroke: var(--ink);
  stroke-width: 1.5;
  stroke-dasharray: 4 3;
}
.absent {
  margin: 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
  color: var(--ink);
}
.table {
  border-collapse: collapse;
  font: var(--type-ui-body);
  color: var(--ink);
}
.table th,
.table td {
  padding: 3px 8px;
  border-bottom: 1px solid var(--line);
  text-align: left;
}
</style>
