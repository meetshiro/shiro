<script setup lang="ts">
import { localDay, netWords, ownWords, type DayStats } from '@shiro/core'
import { Plus } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { download } from '../../compile'
import { useDaySplit } from '../../composables/useDaySplit'
import { useDaysInWords } from '../../composables/useDaysInWords'
import { useForecast } from '../../composables/useForecast'
import { useRhythmStore } from '../../stores/rhythm'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWriterStore } from '../../stores/writer'
import ForecastChart from './ForecastChart.vue'
import GoalDate from './GoalDate.vue'
import GoalNumber from './GoalNumber.vue'

// Publish › Goals (spec 6.17): the book's target and deadline, today's words net and gross, the
// writer's run, words by day and by chapter, and the stats as CSV. How the writer counts (daily or
// weekly, writing days) is theirs, not the book's: You › Rhythm, which this page links to.
const { t, n, d } = useI18n()
const workspace = useWorkspaceStore()
const rhythmStore = useRhythmStore()
const writer = useWriterStore()
const weekly = computed(() => rhythmStore.weekly)
/** The line that stands for the writer's rhythm: their writing days, or sessions a week. */
const rhythmLine = computed(() => {
  const r = rhythmStore.rhythm
  if (r.mode === 'weekly') return t('rhythm.goals.perWeek', { n: r.perWeek }, r.perWeek)
  if (r.mode === 'free') return t('rhythm.freelyLine')
  return t('rhythm.goals.writingDays', { days: daysInWords(r.writingDays) })
})
const { words: daysInWords } = useDaysInWords()
const days = ref<Record<string, DayStats>>({})

async function load() {
  days.value = (await workspace.vault?.dayStats()) ?? {}
}
watch(
  () => [workspace.vault, workspace.today],
  () => void load(),
  { immediate: true },
)

const goals = computed(() => workspace.goals)
/** True while the target and a deadline still ahead set today's number. */
const fromDeadline = computed(
  () => !!(goals.value.target && goals.value.deadline && goals.value.deadline >= localDay()),
)

function save(patch: Partial<typeof goals.value>) {
  const next = { ...goals.value, ...patch }
  for (const k of Object.keys(next) as (keyof typeof next)[])
    if (next[k] === undefined) delete next[k]
  return workspace.setGoals(next)
}

// The settings read as rows, as Details does; an empty one hides its row and waits as a "+" chip.
// Words per day shows while the deadline sets it, with Set my own to choose a number instead.
type Slot = 'target' | 'deadline' | 'daily'
const SLOTS: Slot[] = ['target', 'deadline', 'daily']
const opened = ref(new Set<Slot>())
const ownDaily = computed(() => !!(goals.value.ownDaily && goals.value.daily))
function shown(s: Slot) {
  if (opened.value.has(s)) return true
  if (s === 'daily') return !!goals.value.daily || fromDeadline.value
  return !!goals.value[s]
}
const waiting = computed(() => SLOTS.filter((s) => !shown(s)))
const editors: Partial<Record<Slot, { edit: () => Promise<void> } | null>> = {}
const keep = (s: Slot) => (el: unknown) => {
  editors[s] = el as { edit: () => Promise<void> } | null
}
async function openSlot(s: Slot) {
  opened.value = new Set(opened.value).add(s)
  await nextTick()
  await editors[s]?.edit()
}
/** A row opened from its chip and left empty goes back to its chip. */
function closeSlot(s: Slot) {
  const next = new Set(opened.value)
  next.delete(s)
  opened.value = next
}
function saveNumber(s: 'target' | 'daily', v: number | undefined) {
  if (s === 'daily') void save({ daily: v, ownDaily: v && fromDeadline.value ? true : undefined })
  else void save({ target: v })
  if (!v) closeSlot(s)
}
function saveDeadline(v: string | undefined) {
  void save({ deadline: v })
  if (!v) closeSlot('deadline')
}
/** Set my own: today's figure from the deadline becomes the writer's number, ready to change. */
async function setOwn() {
  await save({ ownDaily: true, daily: workspace.dailyGoal || undefined })
  await nextTick()
  await editors.daily?.edit()
}
const wordsOf = (v: number) => t('publish.goals.words', { n: n(v, 'count') }, v)
const perDay = (v: number) =>
  t(weekly.value ? 'rhythm.goals.perSession' : 'publish.goals.perDay', { n: n(v, 'count') }, v)
const dailyLabel = computed(() => (weekly.value ? t('rhythm.goals.daily') : t('goals.daily')))
const TARGETS = [50_000, 80_000, 100_000, 120_000]
const DAILY = [250, 500, 1_000, 1_667]

const todayStats = computed(() => days.value[localDay()] ?? { added: 0, removed: 0 })
const split = useDaySplit()
const words = computed(() => {
  void workspace.version
  return workspace.vault?.words ?? 0
})
const percent = computed(() =>
  goals.value.target ? Math.min(100, Math.round((100 * words.value) / goals.value.target)) : 0,
)

// Where the book is heading at the recent pace, with the words in the book at the end of each
// day for the chart: today's count less what was written since.
const fc = useForecast()
const points = computed(() => {
  const keys = Object.keys(days.value).sort()
  const today = localDay()
  if (!keys.length) return []
  const from = keys[0]! < today ? keys[0]! : today
  const out: { day: string; words: number }[] = []
  let w = words.value
  const net = (k: string) => netWords(days.value[k])
  for (let d = new Date(`${today}T12:00:00`); localDay(d) >= from; d.setDate(d.getDate() - 1)) {
    const k = localDay(d)
    out.push({ day: k, words: Math.max(0, w) })
    w -= net(k)
    if (out.length >= 120) break
  }
  return out.reverse()
})

/** The last 30 days, oldest first. */
const recent = computed(() => {
  const out: { day: string; net: number }[] = []
  const now = new Date()
  for (let i = 29; i >= 0; i--) {
    const day = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i))
    const s = days.value[day]
    out.push({ day, net: ownWords(s) })
  }
  return out
})
const peak = computed(() => Math.max(1, ...recent.value.map((r) => r.net)))
const total30 = computed(() => recent.value.reduce((s, r) => s + r.net, 0))

const chapters = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return []
  // Each chapter, those in parts named with their part, and the scenes loose in the book.
  return [
    ...v.outline().loose.map((c) => ({ id: c.id, title: c.title, words: c.words })),
    ...v
      .bookFolders({ parts: false })
      .map((f) => ({ id: f.node.id, title: f.title, words: f.node.words })),
  ].map((c) => ({ ...c, title: c.title || t('write.untitled') }))
})
const chapterPeak = computed(() => Math.max(1, ...chapters.value.map((c) => c.words)))

function exportCsv() {
  // Your words, Shiro's, the words cut and the final change to the book, day by day.
  const rows = [['date', 'yours', 'shiro', 'cut', 'final']]
  for (const [day, s] of Object.entries(days.value).sort())
    rows.push([day, String(ownWords(s)), String(s.ai ?? 0), String(s.removed), String(netWords(s))])
  const title = workspace.vault?.project.title ?? 'Book'
  download(
    `${title} stats.csv`,
    new TextEncoder().encode(`${rows.map((r) => r.join(',')).join('\n')}\n`),
    'text/csv',
  )
}
</script>

<template>
  <section class="pub goals" :aria-label="t('publish.sections.goals')">
    <div class="shiro-islands">
      <div class="tiles">
        <div class="tile">
          <span class="k">{{ t('publish.goals.today') }}</span>
          <b class="v mono-count" data-testid="goals-today">{{
            n(ownWords(todayStats), 'count')
          }}</b>
          <small :title="t('goals.splitHint')">{{
            split(todayStats) || t('publish.goals.allYours')
          }}</small>
        </div>
        <div v-if="weekly" class="tile" data-testid="goals-week">
          <span class="k">{{ t('rhythm.home.thisWeek') }}</span>
          <b class="v mono-count">{{
            t('rhythm.goals.ofWeek', {
              done: writer.run.week.sessions,
              n: rhythmStore.rhythm.perWeek,
            })
          }}</b>
          <small>{{ t('rhythm.pop.weeks', { n: writer.run.weeks }, writer.run.weeks) }}</small>
        </div>
        <div v-else-if="rhythmStore.free" class="tile" data-testid="goals-free">
          <span class="k">{{ t('rhythm.home.thisWeek') }}</span>
          <b class="v mono-count">{{ n(writer.run.weekWords, 'count') }}</b>
          <small>{{ t('rhythm.free.words', writer.run.weekWords) }}</small>
        </div>
        <div v-else class="tile">
          <span class="k">{{ t('publish.goals.streak') }}</span>
          <b class="v mono-count">{{ writer.run.days.days }}</b>
          <small>{{ t('goals.streak', { n: writer.run.days.days }, writer.run.days.days) }}</small>
        </div>
        <div class="tile">
          <span class="k">{{ t('publish.goals.book') }}</span>
          <b class="v mono-count">{{ n(words, 'count') }}</b>
          <small>{{
            goals.target
              ? t('publish.goals.ofTarget', { percent, target: n(goals.target, 'count') })
              : t('publish.goals.noTarget')
          }}</small>
        </div>
        <div class="tile">
          <span class="k">{{
            weekly ? t('rhythm.goals.sessionGoal') : t('publish.goals.daily')
          }}</span>
          <b class="v mono-count">{{ n(workspace.dailyGoal, 'count') }}</b>
          <small>{{
            fromDeadline
              ? t('publish.goals.fromDeadline')
              : workspace.dailyGoal
                ? dailyLabel
                : t('publish.goals.noDaily')
          }}</small>
        </div>
      </div>

      <section v-if="fc.forecast.value" class="shiro-island">
        <div class="head">
          <h3 class="t-section-title">{{ t('progress.forecast') }}</h3>
          <span
            v-if="fc.status.value"
            class="status"
            :class="fc.status.value"
            data-testid="forecast-status"
            >{{ fc.statusText.value }}</span
          >
        </div>
        <p class="fc-line" data-testid="forecast-line">{{ fc.line.value }}</p>
        <ForecastChart
          v-if="points.length > 1 && goals.target"
          :points="points"
          :target="goals.target"
          :deadline="goals.deadline ?? null"
          :finish="fc.forecast.value.finish"
        />
        <template v-if="goals.deadline && fc.forecast.value.unit === 'session'">
          <p class="fc-next">{{ t('progress.next') }}</p>
          <ul class="plan-weeks" data-testid="forecast-plan">
            <li v-for="x in fc.forecast.value.weeks" :key="x.from">
              {{
                x.sessions
                  ? t(
                      'rhythm.forecast.week',
                      {
                        date: fc.date(x.from),
                        n: x.sessions,
                        words: n(x.words, 'count'),
                      },
                      x.sessions,
                    )
                  : t('rhythm.forecast.weekNone', { date: fc.date(x.from) })
              }}
            </li>
          </ul>
        </template>
        <template v-else-if="goals.deadline">
          <p class="fc-next">{{ t('progress.next') }}</p>
          <ol class="plan" data-testid="forecast-plan">
            <li
              v-for="(x, i) in fc.forecast.value.plan"
              :key="x.day"
              :class="{ rest: x.rest, today: i === 0 }"
              :title="
                x.rest
                  ? t('progress.restDay', { date: fc.date(x.day) })
                  : t('progress.planDay', { date: fc.date(x.day), n: n(x.words, 'count') })
              "
            >
              <span>{{ d(new Date(`${x.day}T12:00:00`), 'weekday') }}</span>
              <b class="mono-count">{{ x.rest ? '·' : n(x.words, 'count') }}</b>
            </li>
          </ol>
        </template>
      </section>

      <section class="shiro-island" data-testid="goal-settings">
        <h3 class="t-section-title">{{ t('publish.goals.targets') }}</h3>
        <div class="props">
          <div v-if="shown('target')" class="prop">
            <span class="prop-label">{{ t('goals.target') }}</span>
            <GoalNumber
              :ref="keep('target')"
              :value="goals.target"
              :label="t('goals.target')"
              :shown="wordsOf"
              :unit="t('publish.goals.unitWords')"
              :step="1000"
              :sizes="TARGETS"
              data-testid="goal-target"
              @save="saveNumber('target', $event)"
              @close="!goals.target && closeSlot('target')"
            />
          </div>
          <div v-if="shown('deadline')" class="prop">
            <span class="prop-label">{{ t('goals.deadline') }}</span>
            <GoalDate
              :ref="keep('deadline')"
              :value="goals.deadline"
              :label="t('goals.deadline')"
              data-testid="goal-deadline"
              @save="saveDeadline"
              @close="!goals.deadline && closeSlot('deadline')"
            />
          </div>
          <div v-if="shown('daily')" class="prop">
            <span class="prop-label">{{ dailyLabel }}</span>
            <div class="prop-line">
              <span
                v-if="fromDeadline && !ownDaily"
                class="prop-text"
                data-testid="goal-daily-auto"
              >
                {{ perDay(workspace.dailyGoal) }}
                <small>· {{ t('publish.goals.fromYourDeadline') }}</small>
              </span>
              <GoalNumber
                v-else
                :ref="keep('daily')"
                :value="goals.daily"
                :label="dailyLabel"
                :shown="perDay"
                :unit="weekly ? t('rhythm.goals.unitPerSession') : t('publish.goals.unitPerDay')"
                :step="50"
                :sizes="DAILY"
                data-testid="goal-daily"
                @save="saveNumber('daily', $event)"
                @close="!goals.daily && closeSlot('daily')"
              />
              <button
                v-if="fromDeadline && !ownDaily"
                type="button"
                class="text-link"
                data-testid="goal-daily-own"
                @click="setOwn"
              >
                {{ t('publish.goals.setOwn') }}
              </button>
              <button
                v-else-if="ownDaily && goals.target && goals.deadline"
                type="button"
                class="text-link"
                data-testid="goal-daily-deadline"
                @click="void save({ ownDaily: undefined })"
              >
                {{ t('publish.goals.useDeadline') }}
              </button>
            </div>
          </div>
          <div class="prop">
            <span class="prop-label">{{ t('rhythm.goals.rhythm') }}</span>
            <span class="prop-line">
              <span class="prop-text" data-testid="goal-rhythm">{{ rhythmLine }}</span>
              <RouterLink
                :to="{ name: 'settings', params: { section: 'rhythm' } }"
                class="text-link"
                data-testid="goal-rhythm-change"
                >{{ t('rhythm.goals.change') }}</RouterLink
              >
            </span>
          </div>
        </div>
        <div v-if="waiting.length" class="tray">
          <button
            v-for="s in waiting"
            :key="s"
            type="button"
            class="chip"
            :data-testid="`goal-add-${s}`"
            @click="openSlot(s)"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              t(
                s === 'target'
                  ? 'goals.target'
                  : s === 'deadline'
                    ? 'goals.deadline'
                    : weekly
                      ? 'rhythm.goals.daily'
                      : 'goals.daily',
              )
            }}
          </button>
        </div>
      </section>

      <section class="shiro-island">
        <div class="head">
          <h3 class="t-section-title">{{ t('publish.goals.byDay') }}</h3>
          <small>{{ t('publish.goals.last30', { n: n(total30, 'count') }) }}</small>
        </div>
        <div
          class="bars"
          role="img"
          :aria-label="t('publish.goals.byDayLabel', { n: n(total30, 'count') })"
        >
          <span
            v-for="r in recent"
            :key="r.day"
            class="bar"
            :class="{ today: r.day === localDay() }"
            :style="{ height: `${Math.max(2, (100 * r.net) / peak)}%` }"
            :title="`${d(new Date(`${r.day}T12:00:00`), 'day')}: ${n(r.net, 'count')}`"
          />
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.goals.byChapter') }}</h3>
        <div v-for="c in chapters" :key="c.id" class="chapter">
          <span class="name">{{ c.title }}</span>
          <span class="track"
            ><span :style="{ width: `${(100 * c.words) / chapterPeak}%` }"
          /></span>
          <span class="mono-count">{{ n(c.words, 'count') }}</span>
        </div>
      </section>
    </div>

    <button type="button" class="link" @click="exportCsv">{{ t('publish.goals.csv') }}</button>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px 16px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.tile .k,
.tile small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.tile .v {
  font-size: 24px;
  line-height: 32px;
  font-weight: 400;
}
/* The settings as property rows, as on Details. */
.props {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.prop {
  display: grid;
  grid-template-columns: 168px minmax(0, 1fr);
  align-items: start;
  gap: 12px;
}
.prop-label {
  min-height: 32px;
  padding-top: 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.prop-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 12px;
}
.prop-text {
  padding: 6px 0;
  font: var(--type-ui-body);
}
.prop-text small {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.text-link {
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
  cursor: pointer;
}
.text-link:hover {
  text-decoration-color: currentColor;
}
.tray {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px 0 8px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-pill);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.chip:hover {
  border-style: solid;
  background: var(--hover);
  color: var(--ink);
}
@media (forced-colors: active) {
  .chip {
    border-color: ButtonText;
  }
}
.head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
  margin-bottom: 10px;
}
.head h3 {
  margin: 0;
}
.status {
  padding: 2px 9px;
  border: 1px solid currentColor;
  border-radius: var(--radius-pill);
  font: var(--type-ui-body);
}
.status.ahead {
  color: var(--success);
}
.status.behind {
  color: var(--warning);
}
.fc-line,
.fc-next {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.fc-next {
  margin-top: var(--space-2);
  font: var(--type-ui-body);
}
.plan {
  display: grid;
  grid-template-columns: repeat(14, minmax(0, 1fr));
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.plan li {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 0;
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow: 0 0 0 1px var(--edge);
  font: var(--type-ui-body);
  font-size: 12px;
  color: var(--ink-faint);
  min-width: 0;
}
.plan li b {
  font-size: 12px;
  color: var(--ink);
}
.plan li.rest {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--line-strong);
}
.plan li.today {
  background: var(--ink);
  box-shadow: none;
  color: var(--on-ink);
}
.plan li.today b {
  color: var(--on-ink);
}
.head small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.bars {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 96px;
  margin-bottom: 8px;
  padding-bottom: 1px;
  border-bottom: 1px solid var(--line-strong);
}
.bar {
  flex: 1;
  border-radius: 2px 2px 0 0;
  background: var(--line-strong);
}
.bar.today {
  background: var(--ink);
}
.chapter {
  display: grid;
  grid-template-columns: 180px minmax(0, 1fr) 64px;
  gap: 12px;
  align-items: center;
  padding: 5px 0;
  font: var(--type-ui-body);
}
.chapter .name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chapter .mono-count {
  text-align: right;
  color: var(--ink-muted);
}
.track {
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--edge);
}
.track span {
  display: block;
  height: 100%;
  border-radius: var(--radius-pill);
  background: var(--ink-muted);
}
.link {
  margin-top: 14px;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink);
  text-decoration: underline;
}
@media (max-width: 899px) {
  .prop {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .prop-label {
    min-height: 0;
  }
  .tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .plan {
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
}
.plan-weeks {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
}
</style>
