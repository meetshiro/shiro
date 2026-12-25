<script setup lang="ts">
import { AI_CALL_DAYS, IMPROVE_TERMS, type AiCall } from '@shiro/core'
import { ListFilter } from 'lucide-vue-next'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../../stores/account'
import { useUiStore } from '../../stores/ui'
import SceneDrawer from '../write/SceneDrawer.vue'
import { dayKey, useAiHistoryStore } from '../../stores/aiHistory'
import AiHistoryDrawer from './AiHistoryDrawer.vue'
import { modelName, PLACES, taskIcon, taskKey, type Place } from './aiHistoryView'

// Settings › Requests: every AI request, on Shiro Cloud, the writer's own keys or a model of
// this computer, with what it cost and how it ended. On top, the last 30 days per place it ran;
// below, a line per request by day. A line opens the request in a drawer: its facts, where its
// tokens went, and the prompt and result this computer kept, which leave it only while the writer
// chose to help improve Shiro.
const { t, n, d, te } = useI18n()
const history = useAiHistoryStore()
const account = useAccountStore()
/** Turning Help improve Shiro on agrees to the wording shown (IMPROVE_TERMS in core). */
const agree = () => account.update({ improve: true, improveTerms: IMPROVE_TERMS })
const toggleImprove = () =>
  account.account?.improve ? account.update({ improve: false }) : agree()
onMounted(() => void history.open())

// ------------------------------------------------------------ money and dates

const usd = (v: number) =>
  n(v, { style: 'currency', currency: 'USD', maximumFractionDigits: v > 0 && v < 0.1 ? 3 : 2 })
function cost(c: AiCall) {
  if (c.credits) return t('settings.aiHistory.credits', { n: n(c.credits) }, c.credits)
  if (c.usd !== undefined) return usd(c.usd)
  return c.source === 'local' ? t('settings.aiHistory.free') : '—'
}
const clock = (at: string) => d(new Date(at), { hour: 'numeric', minute: '2-digit' })
const today = () => dayKey(Date.now())
const yesterday = () => dayKey(Date.now() - 86_400_000)
function dayName(day: string) {
  if (day === today()) return t('settings.aiHistory.today')
  if (day === yesterday()) return t('settings.aiHistory.yesterday')
  const [y, m, dd] = day.split('-').map(Number)
  const s = d(new Date(y!, m! - 1, dd), { weekday: 'long', month: 'short', day: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}
/** "9 requests · $0.42 · 25 credits", or "· Free" when everything ran on this computer. */
function totalsOf(list: { calls: number; usd: number; credits: number; local: boolean }) {
  const bits = [t('settings.aiHistory.requests', { n: n(list.calls) }, list.calls)]
  if (list.usd > 0) bits.push(usd(list.usd))
  if (list.credits > 0)
    bits.push(t('settings.aiHistory.credits', { n: n(list.credits) }, list.credits))
  if (bits.length === 1 && list.local) bits.push(t('settings.aiHistory.free'))
  return bits.join(' · ')
}

// ------------------------------------------------------------ the last 30 days

const tiles = computed(() =>
  PLACES.map((place) => {
    const rows = history.days.filter((x) => x.source === place)
    const sum = (k: 'calls' | 'input' | 'output' | 'usd' | 'credits') =>
      rows.reduce((s, r) => s + r[k], 0)
    return {
      place,
      calls: sum('calls'),
      tokens: sum('input') + sum('output'),
      usd: sum('usd'),
      credits: sum('credits'),
    }
  }).filter((x) => x.calls > 0),
)
/** The bento's figures: what was spent (keys and credits), this computer, every request. */
const sum = computed(() => {
  const of = (p: Place) => tiles.value.find((x) => x.place === p)
  const all = tiles.value.reduce((s, x) => s + x.calls, 0)
  return { key: of('key'), cloud: of('cloud'), local: of('local'), all }
})
const spentLine = computed(() => {
  const bits: string[] = []
  const { key, cloud } = sum.value
  if (key) bits.push(t('settings.aiHistory.spentKeys', { n: n(key.calls) }, key.calls))
  if (cloud) bits.push(t('settings.aiHistory.spentCloud', { n: n(cloud.calls) }, cloud.calls))
  return bits.length ? bits.join(' · ') : t('settings.aiHistory.spentNone')
})
const chart = computed(() => {
  const start = new Date()
  start.setHours(12, 0, 0, 0)
  const out = Array.from({ length: AI_CALL_DAYS }, (_, i) => {
    const at = new Date(start)
    at.setDate(at.getDate() - (AI_CALL_DAYS - 1 - i))
    const day = dayKey(at)
    const by = Object.fromEntries(
      PLACES.map((p) => [p, history.days.find((x) => x.day === day && x.source === p)?.calls ?? 0]),
    ) as Record<Place, number>
    return { day, by, total: by.local + by.key + by.cloud }
  })
  const max = Math.max(1, ...out.map((x) => x.total))
  return out.map((x) => ({ ...x, max }))
})
function barLabel(b: (typeof chart.value)[number]) {
  const what = PLACES.filter((p) => b.by[p])
    .map((p) => `${t(`settings.aiHistory.places.${p}`)} ${n(b.by[p])}`)
    .join(', ')
  return t('settings.aiHistory.dayBar', {
    day: dayName(b.day),
    what: what || t('settings.aiHistory.requests', { n: 0 }, 0),
  })
}
/** A day's bar jumps to that day in the list, when it is loaded. */
async function jump(day: string) {
  if (filtered.value.every((c) => dayKey(c.at) !== day)) clearFilters()
  await nextTick()
  document
    .querySelector(`[data-day="${day}"]`)
    ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

// ------------------------------------------------------------ filters

const place = ref<'all' | Place>('all')
const task = ref('')
const model = ref('')
const failed = ref(false)
const narrowed = computed(() => !!task.value || !!model.value || failed.value)
function clearFilters() {
  place.value = 'all'
  task.value = ''
  model.value = ''
  failed.value = false
}
const tasks = computed(() => [...new Set(history.page.map(taskKey))])
const models = computed(() => {
  const seen = new Map<string, string>()
  for (const c of history.page) if (!seen.has(c.model)) seen.set(c.model, modelName(c))
  return [...seen].map(([id, name]) => ({ id, name }))
})
const filtered = computed(() =>
  history.page.filter(
    (c) =>
      (place.value === 'all' || c.source === place.value) &&
      (!task.value || taskKey(c) === task.value) &&
      (!model.value || c.model === model.value) &&
      (!failed.value || c.status !== 'ok'),
  ),
)
const taskLabel = (k: string) =>
  te(`settings.aiHistory.task.${k}`) ? t(`settings.aiHistory.task.${k}`) : k

// ------------------------------------------------------------ the list, by day

const groups = computed(() => {
  const out: { day: string; calls: AiCall[]; totals: string }[] = []
  for (const c of filtered.value) {
    const day = dayKey(c.at)
    const last = out.at(-1)
    if (last?.day === day) last.calls.push(c)
    else out.push({ day, calls: [c], totals: '' })
  }
  for (const g of out)
    g.totals = totalsOf({
      calls: g.calls.length,
      usd: g.calls.reduce((s, c) => s + (c.usd ?? 0), 0),
      // A failed call took no credits; a stopped one took those of what it wrote, as the
      // 30 days above count them.
      credits: g.calls.reduce((s, c) => s + (c.status !== 'failed' ? (c.credits ?? 0) : 0), 0),
      local: g.calls.every((c) => c.source === 'local'),
    })
  return out
})
const aboutOf = (c: AiCall) => history.localOf(c)?.about

// ------------------------------------------------------------ the drawer

const openId = ref<string | null>(null)
const opened = computed(() => history.page.find((c) => c.id === openId.value) ?? null)
// The drawer is Write's (SceneDrawer), at the width the writer gave it there.
const ui = useUiStore()
const drawerWidth = computed(() => `min(${ui.panelWidth('drawer')}px, calc(50 * var(--vw)))`)
/** The request the drawer shows, kept while it slides closed. */
const shown = ref<AiCall | null>(null)
watch(opened, (c) => c && (shown.value = c), { immediate: true })
watch(filtered, (list) => {
  if (openId.value && !list.some((c) => c.id === openId.value)) openId.value = null
})
function step(by: 1 | -1) {
  const list = filtered.value
  const i = list.findIndex((c) => c.id === openId.value)
  const next = list[i + by]
  if (!next) return
  openId.value = next.id
  void nextTick(() =>
    document.querySelector(`[data-call="${next.id}"]`)?.scrollIntoView({ block: 'nearest' }),
  )
}
// While the drawer is open, the arrows walk the list and Escape closes the drawer, not You.
function onKey(e: KeyboardEvent) {
  if (!openId.value) return
  const el = e.target as HTMLElement | null
  if (el?.closest('input, textarea, [contenteditable="true"], [role="menu"]')) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    const id = openId.value
    openId.value = null
    void nextTick(() => document.querySelector<HTMLElement>(`[data-call="${id}"]`)?.focus())
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    step(e.key === 'ArrowDown' ? 1 : -1)
  }
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <div class="history" :class="{ drawn: !!opened }" :style="{ '--drawer-w': drawerWidth }">
    <p class="intro">
      {{ t(history.remote ? 'settings.aiHistory.intro' : 'settings.aiHistory.introLocal') }}
    </p>

    <!-- The last 30 days in one row: the chart, what it cost, this computer, every request. -->
    <section v-if="tiles.length" class="overview" data-testid="ai-history-overview">
      <h3 class="t-section-title">{{ t('settings.aiHistory.last30') }}</h3>
      <div class="bento">
        <div class="tile chart-tile">
          <div class="chart" role="group" :aria-label="t('settings.aiHistory.dayChart')">
            <button
              v-for="b in chart"
              :key="b.day"
              type="button"
              class="day-bar"
              :aria-label="barLabel(b)"
              :title="barLabel(b)"
              :disabled="!b.total"
              @click="jump(b.day)"
            >
              <i
                v-for="p in PLACES"
                v-show="b.by[p] && (place === 'all' || place === p)"
                :key="p"
                :class="p"
                :style="{ height: `${(b.by[p] / b.max) * 100}%` }"
              />
            </button>
          </div>
          <div class="axis" aria-hidden="true">
            <span>{{ t('settings.aiHistory.ago30') }}</span>
            <span>{{ t('settings.aiHistory.today') }}</span>
          </div>
        </div>
        <div class="tile spent" data-testid="ai-history-spent">
          <span class="label">{{ t('settings.aiHistory.spent') }}</span>
          <span class="stat">
            <template v-if="sum.key || !sum.cloud">{{ usd(sum.key?.usd ?? 0) }}</template>
            <template v-else
              >{{ n(sum.cloud.credits) }}
              <small>{{ t('settings.aiHistory.creditsUnit', sum.cloud.credits) }}</small></template
            >
            <small v-if="sum.key && sum.cloud">{{
              t('settings.aiHistory.spentPlus', {
                credits: t(
                  'settings.aiHistory.credits',
                  { n: n(sum.cloud.credits) },
                  sum.cloud.credits,
                ),
              })
            }}</small>
          </span>
          <span class="meta">{{ spentLine }}</span>
        </div>
        <button
          type="button"
          class="tile small local"
          :aria-pressed="place === 'local'"
          :disabled="!sum.local"
          data-testid="ai-history-tile-local"
          @click="place = place === 'local' ? 'all' : 'local'"
        >
          <span class="label"
            ><i class="swatch" aria-hidden="true" />{{ t('settings.aiHistory.places.local') }}</span
          >
          <span class="stat">{{ t('settings.aiHistory.free') }}</span>
          <span class="meta">{{
            t('settings.aiHistory.requests', { n: n(sum.local?.calls ?? 0) }, sum.local?.calls ?? 0)
          }}</span>
        </button>
        <button
          type="button"
          class="tile small"
          data-testid="ai-history-tile-all"
          @click="place = 'all'"
        >
          <span class="label">{{ t('settings.aiHistory.allRequests') }}</span>
          <span class="stat">{{ n(sum.all) }}</span>
          <span class="meta">{{ t('settings.aiHistory.inDays') }}</span>
        </button>
      </div>
    </section>

    <!-- Where it ran, and the rest behind the filter icon. -->
    <div v-if="history.page.length" class="controls">
      <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.aiHistory.place')">
        <button
          type="button"
          role="radio"
          :aria-checked="place === 'all'"
          :class="{ on: place === 'all' }"
          @click="place = 'all'"
        >
          {{ t('settings.aiHistory.all') }}
        </button>
        <button
          v-for="p in PLACES"
          :key="p"
          type="button"
          role="radio"
          :aria-checked="place === p"
          :class="{ on: place === p }"
          :data-testid="`ai-history-place-${p}`"
          @click="place = p"
        >
          <i class="swatch" :class="p" aria-hidden="true" />{{
            t(`settings.aiHistory.places.${p}`)
          }}
        </button>
      </div>
      <DropdownMenuRoot>
        <DropdownMenuTrigger
          class="filter"
          :aria-label="t('settings.aiHistory.filter')"
          :title="t('settings.aiHistory.filter')"
          data-testid="ai-history-filter"
        >
          <ListFilter :size="16" :stroke-width="1.8" aria-hidden="true" />
          <i v-if="narrowed" class="dot" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="end" :side-offset="6">
            <DropdownMenuLabel class="shiro-menu-label">{{
              t('settings.aiHistory.filterTask')
            }}</DropdownMenuLabel>
            <DropdownMenuRadioGroup v-model="task">
              <DropdownMenuRadioItem value="" class="shiro-menu-item">{{
                t('settings.aiHistory.anyTask')
              }}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem
                v-for="k in tasks"
                :key="k"
                :value="k"
                class="shiro-menu-item with-icon"
              >
                <component :is="taskIcon(k)" :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="shiro-menu-text">{{ taskLabel(k) }}</span>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuLabel class="shiro-menu-label">{{
              t('settings.aiHistory.filterModel')
            }}</DropdownMenuLabel>
            <DropdownMenuRadioGroup v-model="model">
              <DropdownMenuRadioItem value="" class="shiro-menu-item">{{
                t('settings.aiHistory.anyModel')
              }}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem
                v-for="m in models"
                :key="m.id"
                :value="m.id"
                class="shiro-menu-item"
                >{{ m.name }}</DropdownMenuRadioItem
              >
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuCheckboxItem v-model="failed" class="shiro-menu-item">{{
              t('settings.aiHistory.onlyFailed')
            }}</DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>

    <p v-if="!history.page.length && !history.busy" class="hint">
      {{ t('settings.aiHistory.none') }}
    </p>
    <p v-else-if="history.page.length && !filtered.length" class="hint">
      {{ t('settings.aiHistory.noneShown') }}
      <button type="button" class="link" @click="clearFilters">
        {{ t('settings.aiHistory.showAll') }}
      </button>
    </p>

    <!-- A line per request, by day: time, what it did and for what, the model, the cost. -->
    <section v-for="g in groups" :key="g.day" class="day" :data-day="g.day">
      <header class="day-head">
        <h3>{{ dayName(g.day) }}</h3>
        <span class="totals" data-testid="ai-history-day-totals">{{ g.totals }}</span>
      </header>
      <ul class="calls">
        <li v-for="c in g.calls" :key="c.id" data-testid="ai-call">
          <button
            type="button"
            class="call"
            :class="{ on: openId === c.id, failed: c.status !== 'ok' }"
            :aria-expanded="openId === c.id"
            :aria-label="`${taskLabel(taskKey(c))}${aboutOf(c) ? `, ${aboutOf(c)}` : ''}, ${clock(c.at)}`"
            :data-call="c.id"
            @click="openId = openId === c.id ? null : c.id"
          >
            <span class="time">{{ clock(c.at) }}</span>
            <component
              :is="taskIcon(taskKey(c))"
              class="icon"
              :size="16"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <span class="what">
              <span class="task">{{ taskLabel(taskKey(c)) }}</span>
              <span v-if="aboutOf(c)" class="about">{{ aboutOf(c) }}</span>
            </span>
            <span class="leader" aria-hidden="true" />
            <span class="model"
              ><i
                class="swatch"
                :class="c.source"
                :title="t(`settings.aiHistory.sources.${c.source}`)"
              />{{ modelName(c) }}</span
            >
            <span class="cost" :class="{ free: !c.usd && !c.credits, err: c.status !== 'ok' }">{{
              c.status === 'ok' ? cost(c) : t(`settings.aiHistory.status.${c.status}`)
            }}</span>
          </button>
        </li>
      </ul>
    </section>

    <button
      v-if="history.next"
      type="button"
      class="shiro-button more"
      :disabled="history.busy"
      @click="history.open(true)"
    >
      {{ t('settings.aiHistory.more') }}
    </button>

    <section class="shiro-island">
      <div v-if="account.account" class="row">
        <div>
          <b>{{ t('settings.aiHistory.improve') }}</b>
          <small>{{ t('settings.aiHistory.improveHint') }}</small>
          <!-- On under the first wording only: the team reads no book until the writer agrees. -->
          <small v-if="account.account.improve && !account.account.improveBooks" class="renew">
            {{ t('settings.aiHistory.improveRenew') }}
            <button type="button" class="link" data-testid="ai-improve-agree" @click="agree">
              {{ t('settings.aiHistory.improveAgree') }}
            </button>
          </small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          data-testid="ai-improve"
          :aria-checked="!!account.account.improve"
          :aria-label="t('settings.aiHistory.improve')"
          @click="toggleImprove"
        />
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.aiHistory.clear') }}</b>
          <small>{{ t('settings.aiHistory.clearHint') }}</small>
        </div>
        <button type="button" class="action" @click="history.clearText()">
          {{ t('settings.aiHistory.clearButton') }}
        </button>
      </div>
    </section>

    <!-- Write's drawer, flush on the You window's right edge. -->
    <div class="drawer-dock">
      <SceneDrawer :open="!!opened" slide>
        <AiHistoryDrawer
          v-if="shown"
          :call="shown"
          :local="history.localOf(shown)"
          :remote="history.remote"
          :has-previous="filtered[0]?.id !== shown.id"
          :has-next="filtered.at(-1)?.id !== shown.id"
          @close="openId = null"
          @step="step"
        />
      </SceneDrawer>
    </div>
  </div>
</template>

<style scoped>
/* The You window (its transform makes it the containing block) holds the drawer on its right edge,
   full height, its corners following the window's. */
.drawer-dock {
  position: fixed;
  z-index: 3;
  top: 0;
  right: 0;
  bottom: 0;
  display: flex;
  border-radius: 0 var(--radius-sheet) var(--radius-sheet) 0;
}
.drawer-dock :deep(.scene-drawer) {
  border-radius: inherit;
}
@media (max-width: 699px) {
  .drawer-dock {
    display: contents;
  }
}
/* The places a call runs, one colour each, in the tiles, the chart and every line. */
.history {
  --place-local: var(--label-moss);
  --place-key: var(--label-ochre);
  --place-cloud: var(--label-indigo);
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
}
/* Beside the open drawer, the list keeps clear of it. */
@media (min-width: 700px) {
  .history.drawn {
    /* The drawer's width, less the page's own right margin (64px), plus a gap. */
    margin-right: calc(var(--drawer-w) - 40px);
  }
}
.intro,
.hint {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.hint {
  margin: 0;
}
.swatch {
  display: inline-block;
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--place, var(--ink-faint));
}
.local {
  --place: var(--place-local);
}
.key {
  --place: var(--place-key);
}
.cloud {
  --place: var(--place-cloud);
}

/* ---- the last 30 days: a bento, the chart tall at the left, what it cost first at the right */
.overview {
  container-type: inline-size;
}
.overview .t-section-title {
  margin-bottom: var(--space-3);
}
.bento {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 150px 150px;
  grid-template-rows: auto auto;
  gap: var(--space-2);
}
.tile {
  display: grid;
  align-content: start;
  gap: 2px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid transparent;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
  color: var(--ink);
  text-align: left;
}
.chart-tile {
  grid-row: 1 / span 2;
  display: flex;
  flex-direction: column;
  padding-bottom: 10px;
}
.spent {
  grid-column: 2 / span 2;
}
button.tile {
  cursor: pointer;
}
button.tile:hover:not(:disabled) {
  background: var(--hover);
}
button.tile:disabled {
  cursor: default;
}
.tile[aria-pressed='true'] {
  border-color: var(--ink);
}
.tile .label {
  display: flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.tile .stat {
  font: var(--type-ui-stat);
  font-variant-numeric: tabular-nums;
}
.tile.small .stat {
  font: var(--type-ui-heading);
  font-weight: 500;
}
.tile .stat small {
  margin-left: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tile .meta {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
/* A phone: the chart above, the figures under it. */
@container (max-width: 560px) {
  .bento {
    grid-template-columns: 1fr 1fr;
  }
  .chart-tile,
  .spent {
    grid-row: auto;
    grid-column: 1 / -1;
  }
}
.chart {
  flex: 1;
  display: flex;
  align-items: flex-end;
  gap: 3px;
  min-height: 88px;
  /* The baseline carries data: it stays. */
  border-bottom: 1px solid var(--line-strong);
}
.day-bar {
  flex: 1;
  display: flex;
  flex-direction: column-reverse;
  gap: 1px;
  height: 100%;
  padding: 0 0 1px;
  border: 0;
  border-radius: 3px 3px 0 0;
  background: transparent;
  cursor: pointer;
}
.day-bar:hover:not(:disabled) {
  background: var(--hover);
}
.day-bar:disabled {
  cursor: default;
}
.day-bar i {
  display: block;
  min-height: 2px;
  border-radius: 2px;
  background: var(--place);
}
.axis {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}

/* ---- where + filter */
.controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.controls .shiro-segmented button {
  gap: 6px;
}
.filter {
  position: relative;
  margin-left: auto;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.filter:hover,
.filter[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.filter .dot {
  position: absolute;
  top: 7px;
  right: 7px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ai);
}

/* ---- the list */
.day {
  margin-top: calc(-1 * var(--space-2));
  scroll-margin-top: var(--space-4);
}
.day-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 0 10px 4px;
}
.day-head h3 {
  margin: 0;
  font: var(--type-ui-body-strong);
  font-weight: 600;
}
.totals {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.calls {
  list-style: none;
  margin: 0;
  padding: 0;
  container-type: inline-size;
}
.call {
  display: grid;
  grid-template-columns: auto 16px minmax(0, max-content) minmax(16px, 1fr) minmax(0, auto) auto;
  align-items: center;
  column-gap: 10px;
  width: 100%;
  min-height: 36px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
  font: var(--type-ui-body);
}
.call:hover {
  background: var(--hover);
}
.call.on {
  background: var(--nav-selected);
}
.time {
  min-width: 64px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.icon {
  color: var(--ai);
}
.call.failed .icon {
  color: var(--ink-faint);
}
.what {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
.task {
  flex: none;
  font: var(--type-ui-body-strong);
}
/* What it was for is the writer's own words: in the serif. */
.about {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font: var(--type-synopsis);
  color: var(--ink-muted);
}
/* The ledger's dotted leader, from what it did to the model. */
.leader {
  align-self: center;
  height: 0;
  margin-top: 4px;
  border-bottom: 1.5px dotted var(--line-strong);
}
.model {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-muted);
}
.cost {
  min-width: 64px;
  text-align: right;
  font: var(--type-ui-body-strong);
  font-variant-numeric: tabular-nums;
}
.cost.free {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.cost.err {
  color: var(--danger);
}
/* Narrow (beside the drawer, or a phone): the model waits in the drawer. */
@container (max-width: 520px) {
  .call {
    grid-template-columns: auto 16px minmax(0, 1fr) auto;
  }
  .leader,
  .model {
    display: none;
  }
}
.more {
  align-self: flex-start;
}
.row b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.row small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.row small.renew {
  display: block;
  margin-top: 4px;
}
.renew .link {
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink);
  text-decoration: underline;
  cursor: pointer;
}
</style>
