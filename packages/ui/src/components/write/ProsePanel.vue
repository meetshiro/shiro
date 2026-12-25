<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { useSchoolYear } from '../../composables/useSchoolYear'
import ShiroSelect from '../base/ShiroSelect.vue'
import { hasReadingGrade, type ProseFinding, type ProseRule, type ProseSentence } from '@shiro/core'
import type { ProseFocus } from '@shiro/editor'
import { ChevronDown, ChevronUp, Eye, EyeOff, Info } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { stillMotion } from '../../motion'
import { useProseStore } from '../../stores/prose'
import { useUiStore } from '../../stores/ui'
import IconButton from '../base/IconButton.vue'
import RollingCount from './RollingCount.vue'

// The prose report beside the text in Write. The sentence chart leads: one bar per sentence, in
// reading order, and every check that is lit colours the sentences it flags, so the writer sees
// where adverbs bunch up and not only how many. Under it, a chip per check; a chip opens the
// check's card (why, step through, Ignore here, Make it easier) and lights it. All of it is
// counted on this device from word lists, with no model.
//
// The view moves the way a fix feels: the report reads in (bars rise in reading order, the
// figures count up), counts roll and settle as they drop, and a check that reaches zero turns
// into a drawn tick before it folds into "Nothing found".
const props = defineProps<{
  /** Shiro may rewrite the text here: on, and the scene neither locked nor hidden from it. */
  canRewrite?: boolean
  /** What the report reads (a scene, or the sheet's scenes): a new one reads in afresh. */
  subject?: string | null
}>()
const emit = defineEmits<{
  /** Make it easier to read: Shiro rewrites the hard sentence being looked at. */
  easier: [finding: ProseFinding]
}>()
const { t, n: num, locale } = useI18n()
const prose = useProseStore()
const ui = useUiStore()

const result = computed(() => prose.result)
const report = computed(() => result.value?.report ?? null)
const stats = computed(() => report.value?.stats ?? null)
const fmt = (n: number) => num(n)

const CLARITY: ProseRule[] = ['veryHard', 'hard', 'adverb', 'passive', 'simpler', 'filler']
const STYLE: ProseRule[] = ['cliche', 'echo', 'overused', 'phrase', 'tag', 'starter', 'sticky']
/** What the book's readers bring: each shows only for the books it applies to. */
const READERS: ProseRule[] = ['rare', 'acronym', 'language', 'easyread']
/** Japanese and Hindi: the marks print asks for, and words spelled two ways. */
const JAPANESE: ProseRule[] = ['notation', 'variant']
/** The order a sentence takes its colour in, when several checks flag it. */
const ORDER: ProseRule[] = [...CLARITY, ...STYLE, ...JAPANESE, ...READERS]
const groups = computed(() =>
  [
    { id: 'clarity', rules: CLARITY },
    { id: prose.lang === 'hi' ? 'hindi' : 'japanese', rules: JAPANESE },
    { id: 'style', rules: STYLE },
    { id: 'readers', rules: READERS },
  ]
    .map((g) => ({
      ...g,
      rules: g.rules.filter(
        (r) => !prose.settings.off.includes(r) && (r !== 'rare' || prose.settings.rareRank > 0),
      ),
    }))
    .filter((g) => g.rules.length),
)
const counts = computed(() => {
  const out = {} as Record<ProseRule, number>
  for (const f of report.value?.findings ?? []) out[f.rule] = (out[f.rule] ?? 0) + 1
  return out
})
const count = (r: ProseRule) => counts.value[r] ?? 0
const watched = computed(() => groups.value.flatMap((g) => g.rules))
const left = computed(() => watched.value.reduce((a, r) => a + count(r), 0))

// ---- reading in, settling, clearing

/** The report has just arrived (first show, or a new subject): bars rise, figures count up. */
const arriving = ref(false)
/** Checks whose count just dropped: their chip settles with a small spring. */
const settling = ref(new Set<ProseRule>())
/** Checks that just reached zero: their chip turns into a tick, then folds away. */
const clearing = ref(new Set<ProseRule>())
/** The last finding just went: the tick beside the grade draws itself. */
const justClear = ref(false)
const timers = new Set<ReturnType<typeof setTimeout>>()
function later(ms: number, fn: () => void) {
  const id = setTimeout(() => {
    timers.delete(id)
    fn()
  }, ms)
  timers.add(id)
}
onBeforeUnmount(() => timers.forEach(clearTimeout))
function flag(set: typeof settling, r: ProseRule, ms: number) {
  set.value = new Set(set.value).add(r)
  later(ms, () => {
    const next = new Set(set.value)
    next.delete(r)
    set.value = next
  })
}

let seen: Record<string, number> | null = null
function arrive() {
  seen = null
  clearing.value = new Set()
  settling.value = new Set()
  justClear.value = false
  if (stillMotion()) return
  arriving.value = true
  later(900, () => (arriving.value = false))
}
watch(
  () => props.subject,
  () => arrive(),
)
watch(
  () => !!report.value,
  (has) => has && arrive(),
  { immediate: true },
)
watch(counts, (now) => {
  if (!report.value) return
  const before = seen
  seen = { ...now }
  if (!before || stillMotion()) return
  for (const r of watched.value) {
    const was = before[r] ?? 0
    const is = now[r] ?? 0
    if (is >= was) continue
    if (is === 0) flag(clearing, r, 1100)
    else flag(settling, r, 450)
  }
  const wasLeft = watched.value.reduce((a, r) => a + (before[r] ?? 0), 0)
  if (wasLeft > 0 && left.value === 0) {
    justClear.value = true
    later(1400, () => (justClear.value = false))
  }
})
/** The chips of a group: checks with findings, and those just cleared while they fold. */
const chipsOf = (rules: ProseRule[]) => rules.filter((r) => count(r) || clearing.value.has(r))
const list = (items: string[]) =>
  new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(items)
/** The checks of a group with nothing found, named in one quiet line. */
const noneOf = (rules: ProseRule[]) =>
  rules.filter((r) => !count(r) && !clearing.value.has(r)).map((r) => t(`prose.names.${r}`))

// ---- fixes (Japanese notation and spellings)

const graded = computed(() => hasReadingGrade(prose.lang))
/** The findings of a check that say what the text would read once fixed. */
const fixable = (r: ProseRule) =>
  JAPANESE.includes(r) && prose.canEdit
    ? (report.value?.findings ?? []).filter((f) => f.rule === r && f.hint !== undefined).length
    : 0
const fixed = ref('')
function fixAll(r: ProseRule) {
  const done = prose.fix(r)
  fixed.value = t('japanese.proof.fixed', { n: num(done) }, done)
}

// ---- readability

/** The grade as a school year: US grades in English, French classes in French. */
const { schoolYear } = useSchoolYear()
const grade = computed(() => schoolYear(report.value?.readability.grade ?? 0))
const target = computed(() => schoolYear(prose.settings.targetGrade))
const floor = computed(() => schoolYear(prose.settings.floorGrade))
const helpOpen = ref(false)

const moreStats = ref(false)
const readingTime = computed(() => {
  const s = stats.value?.readingSeconds ?? 0
  return t('prose.readingTime', { m: Math.floor(s / 60), s: s % 60 })
})
const dialogueShare = computed(() => {
  const s = stats.value
  return s && s.words ? Math.round((s.dialogueWords / s.words) * 100) : 0
})

// ---- the sentence map

const CHART = { width: 280, height: 76, cap: 50, caps: 8 } as const
/**
 * At most this many bars: past it, each bar stands for a run of sentences and shows the longest.
 * A whole book has tens of thousands of sentences; a bar each drew as many SVG elements (with a
 * tooltip each), thinner than a pixel, and was enough to bring a browser tab down.
 */
const MAX_BARS = 140
/** The faint bars of the chart while the text is read: a sentence rhythm, the same each time. */
const GHOST = [22, 38, 14, 30, 46, 18, 26, 34, 12, 40, 24, 30, 16, 44, 20, 28, 36, 14, 32, 22]
const sentences = computed(() => result.value?.sentences ?? [])
const per = computed(() => Math.max(1, Math.ceil(sentences.value.length / MAX_BARS)))
/** The sentence a position in the text falls in. */
function sentenceAt(pos: number): number {
  const list = sentences.value
  let lo = 0
  let hi = list.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (list[mid]!.from <= pos) lo = mid
    else hi = mid - 1
  }
  return lo
}
/** The bar each lit check colours: the first check in ORDER wins a bar several flag. */
const marked = computed(() => {
  const out = new Map<number, ProseRule>()
  if (!sentences.value.length) return out
  // The open check's sentences come first: they are the ones being looked at.
  const lit = ORDER.filter((r) => shown(r) && watched.value.includes(r)).sort(
    (a, b) => +(b === expanded.value) - +(a === expanded.value),
  )
  const rank = (r: ProseRule) => lit.indexOf(r)
  for (const f of report.value?.findings ?? []) {
    if (rank(f.rule) < 0) continue
    const bar = Math.floor(sentenceAt(f.from) / per.value)
    const had = out.get(bar)
    if (had === undefined || rank(f.rule) < rank(had)) out.set(bar, f.rule)
  }
  return out
})
const bars = computed(() => {
  const list = sentences.value
  const n = Math.ceil(list.length / per.value)
  const w = CHART.width / Math.max(n, 1)
  return Array.from({ length: n }, (_, i) => {
    const first = i * per.value
    const run = list.slice(first, first + per.value)
    // The longest sentence of the run: it sets the height and is the one shown.
    const s = run.reduce((a, b) => (b.words > a.words ? b : a))
    const h = Math.max(2, (Math.min(s.words, CHART.cap) / CHART.cap) * CHART.height)
    const title =
      per.value === 1
        ? t('prose.lengths.bar', { n: first + 1, words: s.words })
        : t('prose.lengths.run', {
            from: num(first + 1),
            to: num(first + run.length),
            words: s.words,
          })
    return {
      s,
      i,
      x: i * w,
      w: Math.max(w - (w > 3 ? 1 : 0), 0.5),
      scale: h / CHART.height,
      top: CHART.caps + CHART.height - h,
      rule: marked.value.get(i) ?? null,
      title,
    }
  })
})
const meanY = computed(
  () =>
    CHART.caps +
    CHART.height -
    (Math.min(report.value?.lengths.mean ?? 0, CHART.cap) / CHART.cap) * CHART.height,
)
/** Where the reading line stands: the sentence of the finding being looked at. */
const headX = computed(() => {
  const f = prose.current
  if (!f || !bars.value.length) return null
  const b = bars.value[Math.floor(sentenceAt(f.from) / per.value)]
  return b ? b.x + b.w / 2 : null
})
const flat = computed(() => {
  const r = report.value
  return !!r && r.sentences.length >= 5 && r.lengths.spread < 3
})
function showSentence(s: ProseSentence) {
  prose.reveal(s)
}

// ---- chips and the open card

const expanded = ref<ProseRule | null>(null)
const shown = (r: ProseRule) => ui.prose.show.includes(r)
/** A chip opens its check's card and lights it; the open chip closes it again. */
function pick(r: ProseRule) {
  if (expanded.value === r) {
    expanded.value = null
    return
  }
  expanded.value = r
  if (!shown(r)) prose.toggle(r)
}
// The open card's check went to zero: the card closes as its chip folds.
watch(counts, () => {
  if (expanded.value && !count(expanded.value)) expanded.value = null
})
const panel = ref<HTMLElement>()
// A highlighted passage clicked in the text: open its card and bring it into view.
watch(
  () => prose.opened,
  async (o) => {
    if (!o) return
    expanded.value = o.rule
    await nextTick()
    panel.value?.querySelector(`[data-card="${o.rule}"]`)?.scrollIntoView({ block: 'nearest' })
  },
)
/** The hard sentence being looked at, when Shiro can make it easier to read. */
const easierFor = (r: ProseRule) =>
  props.canRewrite && (r === 'hard' || r === 'veryHard') && prose.current?.rule === r
    ? prose.current
    : null
const positionOf = (r: ProseRule) =>
  prose.position?.rule === r
    ? t('prose.position', { i: prose.position.index + 1, n: prose.position.total })
    : ''

const focusOptions = computed<{ value: ProseFocus | ''; label: string }[]>(() => [
  { value: '', label: t('prose.focus.off') },
  { value: 'dialogue', label: t('prose.focus.dialogue') },
  { value: 'narration', label: t('prose.focus.narration') },
  // Parts of speech need the tagger, which reads English.
  ...(report.value?.parts
    ? (['noun', 'verb', 'adjective'] as const).map((p) => ({
        value: p,
        label: t(`prose.focus.${p}`),
      }))
    : []),
  ...groups.value.flatMap((g) => g.rules).map((r) => ({ value: r, label: t(`prose.names.${r}`) })),
])
function setFocus(v: string) {
  prose.focus = (v || null) as ProseFocus | null
}
</script>

<template>
  <aside ref="panel" class="prose" :aria-label="t('prose.report')" data-testid="prose-panel">
    <!-- While the worker counts: the view's own shapes, drawn faint, and an ensō turning by the
         words, the way Shiro shows reading elsewhere. The sentence bars rise one after the
         other, as the sentences are read. -->
    <div v-if="!report" class="reading" data-testid="prose-reading">
      <p class="reading-line" role="status">
        <svg class="enso" viewBox="0 0 14 14" aria-hidden="true">
          <circle class="track" cx="7" cy="7" r="5" />
          <circle class="arc" cx="7" cy="7" r="5" />
        </svg>
        <span>{{ t('prose.waiting') }}</span>
      </p>
      <div class="ghost" aria-hidden="true">
        <span class="ghost-line grade-line" />
        <svg
          class="chart ghost-chart"
          :viewBox="`0 0 ${CHART.width} ${CHART.height}`"
          preserveAspectRatio="none"
        >
          <rect
            v-for="(h, i) in GHOST"
            :key="i"
            class="ghost-bar"
            :x="i * (CHART.width / GHOST.length)"
            :y="CHART.height - h"
            :width="CHART.width / GHOST.length - 2"
            :height="h"
            :style="{ animationDelay: `${i * 70}ms` }"
          />
        </svg>
        <span class="ghost-line short" />
      </div>
    </div>
    <p v-else-if="!stats?.words" class="quiet">{{ t('prose.empty') }}</p>
    <template v-else>
      <section v-if="graded" class="readability" :class="{ arriving }" aria-live="polite">
        <div class="grade-row">
          <p class="grade" :class="report.readability.level" data-testid="prose-grade">
            {{ t('prose.gradeIs', { name: grade }) }}
          </p>
          <span
            v-if="!left"
            class="clear-badge"
            :class="{ draw: justClear }"
            role="img"
            :aria-label="t('prose.allClear')"
            :title="t('prose.allClear')"
            data-testid="prose-all-clear"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 8.4 7 10.8 11.6 5.6" /></svg>
          </span>
          <IconButton
            class="help-button"
            :label="t('prose.help', { name: t('prose.readability') })"
            :size="24"
            :pressed="helpOpen"
            @click="helpOpen = !helpOpen"
          >
            <Info :size="14" :stroke-width="1.8" aria-hidden="true" />
          </IconButton>
        </div>
        <p class="level">
          {{ t(`prose.levels.${report.readability.level}`, { target, floor }) }}
        </p>
        <p v-if="helpOpen" class="help">{{ t('prose.readabilityHelp') }}</p>
        <p class="scores">
          <span>{{ t('prose.ease') }} {{ num(report.readability.ease) }}</span>
          <span>{{ t('prose.lix') }} {{ num(report.readability.lix) }}</span>
        </p>
      </section>

      <section class="lengths">
        <h3 class="sr-only">{{ t('prose.lengths.title') }}</h3>
        <svg
          class="chart"
          :class="{ arriving }"
          :viewBox="`0 0 ${CHART.width} ${CHART.caps + CHART.height}`"
          preserveAspectRatio="none"
          role="img"
          :aria-label="t('prose.lengths.chart')"
          data-testid="prose-chart"
        >
          <g v-for="b in bars" :key="b.i">
            <rect
              :x="b.x"
              :y="CHART.caps"
              :width="b.w"
              :height="CHART.height"
              :class="['bar', b.rule && `rule-${b.rule}`, { marked: b.rule }]"
              :style="{
                transform: `scaleY(${b.scale})`,
                animationDelay: arriving ? `${Math.round((b.i / bars.length) * 420)}ms` : undefined,
              }"
              @click="showSentence(b.s)"
            >
              <title>{{ b.title }}</title>
            </rect>
            <circle
              v-if="b.rule"
              :class="['cap', `rule-${b.rule}`]"
              :cx="b.x + b.w / 2"
              :cy="b.top - 4"
              r="1.7"
            />
          </g>
          <line class="mean" x1="0" :x2="CHART.width" :y1="meanY" :y2="meanY" />
          <line
            v-if="headX !== null"
            class="head"
            x1="0"
            x2="0"
            y1="0"
            :y2="CHART.caps + CHART.height"
            :style="{ transform: `translateX(${headX}px)` }"
            data-testid="prose-reading-line"
          />
        </svg>
        <p class="quiet">
          {{
            t('prose.lengths.summary', {
              mean: num(report.lengths.mean),
              spread: num(report.lengths.spread),
            })
          }}
          <template v-if="flat"> {{ t('prose.lengths.flat') }}</template>
        </p>
      </section>

      <section v-for="g in groups" :key="g.id" class="group">
        <h3 class="t-section-title">{{ t(`prose.${g.id}`) }}</h3>
        <TransitionGroup tag="div" name="chip" class="chips">
          <button
            v-for="r in chipsOf(g.rules)"
            :key="r"
            type="button"
            class="chip"
            :class="[
              `rule-${r}`,
              {
                lit: shown(r),
                open: expanded === r,
                settle: settling.has(r),
                cleared: clearing.has(r),
              },
            ]"
            :aria-expanded="expanded === r"
            :aria-label="t(`prose.cards.${r}`, { n: count(r), total: stats.sentences }, count(r))"
            :data-chip="r"
            @click="pick(r)"
          >
            <span class="chip-mark" aria-hidden="true">
              <svg v-if="clearing.has(r)" class="chip-tick" viewBox="0 0 16 16">
                <path d="M4.5 8.4 7 10.8 11.6 5.6" />
              </svg>
            </span>
            <span class="chip-name">{{ t(`prose.names.${r}`) }}</span>
            <RollingCount class="chip-count" :value="count(r)" :format="fmt" />
          </button>
        </TransitionGroup>
        <p v-if="noneOf(g.rules).length" class="nothing" data-testid="prose-nothing">
          {{ t('prose.nothingFound', { list: list(noneOf(g.rules)) }) }}
        </p>

        <template v-for="r in g.rules" :key="r">
          <div v-if="expanded === r && count(r)" class="card" :class="`rule-${r}`" :data-card="r">
            <div class="card-head">
              <p class="card-title">
                {{ t(`prose.cards.${r}`, { n: count(r), total: stats.sentences }, count(r)) }}
              </p>
              <IconButton
                :label="t('prose.highlight', { name: t(`prose.names.${r}`) })"
                :size="26"
                :pressed="shown(r)"
                @click="prose.toggle(r)"
              >
                <component
                  :is="shown(r) ? Eye : EyeOff"
                  :size="14"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
              </IconButton>
            </div>
            <p class="card-rule">
              {{ t(`prose.rules.${r}`, { n: num(prose.settings.rareRank) }) }}
            </p>
            <ul v-if="r === 'echo' && report.echoes.length" class="words">
              <li v-for="w in report.echoes" :key="w.word">
                {{ t('prose.words', { word: w.word, n: w.count }) }}
              </li>
            </ul>
            <template v-if="r === 'overused'">
              <p v-if="!prose.hasBaseline" class="quiet">{{ t('prose.noBaseline') }}</p>
              <ul v-else-if="report.overused.length" class="words">
                <li v-for="w in report.overused" :key="w.word">
                  {{
                    w.ratio
                      ? t('prose.ratio', { word: w.word, n: w.count, ratio: num(w.ratio) })
                      : t('prose.newWord', { word: w.word, n: w.count })
                  }}
                </li>
              </ul>
            </template>
            <ul v-if="r === 'phrase' && report.phrases.length" class="words">
              <li v-for="w in report.phrases" :key="w.word">
                {{ t('prose.words', { word: w.word, n: w.count }) }}
              </li>
            </ul>
            <template v-if="r === 'tag'">
              <p>{{ t('prose.tags', { plain: report.tags.plain, other: report.tags.other }) }}</p>
              <ul v-if="report.tags.verbs.length" class="words">
                <li v-for="w in report.tags.verbs" :key="w.word">
                  {{ t('prose.words', { word: w.word, n: w.count }) }}
                </li>
              </ul>
            </template>
            <template v-if="r === 'starter' && report.starters.length">
              <p class="quiet">{{ t('prose.starters') }}</p>
              <ul class="words">
                <li v-for="w in report.starters" :key="w.word">
                  {{ t('prose.words', { word: w.word, n: w.count }) }}
                </li>
              </ul>
            </template>
            <div class="steps">
              <IconButton
                :label="t('prose.previous', { name: t(`prose.names.${r}`) })"
                :size="26"
                @click="prose.step(r, -1)"
              >
                <ChevronUp :size="14" :stroke-width="1.8" aria-hidden="true" />
              </IconButton>
              <IconButton
                :label="t('prose.next', { name: t(`prose.names.${r}`) })"
                :size="26"
                @click="prose.step(r, 1)"
              >
                <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
              </IconButton>
              <span class="position" aria-live="polite">
                <RollingCount
                  v-if="positionOf(r)"
                  :value="prose.position?.index ?? 0"
                  :text="positionOf(r)"
                />
              </span>
              <button
                v-if="prose.current?.rule === r"
                type="button"
                class="link ignore"
                data-testid="prose-ignore"
                @click="prose.ignoreHere()"
              >
                {{ t('prose.ignoreHere') }}
              </button>
            </div>
            <div v-if="fixable(r)" class="fixes">
              <button
                v-if="prose.current?.rule === r && prose.current.hint !== undefined"
                type="button"
                class="shiro-button"
                data-testid="prose-fix"
                @click="prose.fix(r, prose.current)"
              >
                {{ t('japanese.proof.fix') }}
              </button>
              <button
                type="button"
                class="shiro-button"
                data-testid="prose-fix-all"
                @click="fixAll(r)"
              >
                {{ t('japanese.proof.fixAll', { n: num(fixable(r)) }) }}
              </button>
            </div>
            <button
              v-if="easierFor(r)"
              type="button"
              class="link easier"
              data-testid="prose-easier"
              @click="emit('easier', easierFor(r)!)"
            >
              <AiMark :size="14" :stroke-width="1.8" aria-hidden="true" />
              {{ t('prose.easier') }}
            </button>
          </div>
        </template>
      </section>

      <section class="stats">
        <dl>
          <div>
            <dd><RollingCount :value="stats.words" :format="fmt" :rise="arriving" /></dd>
            <dt>{{ t('prose.stats.words') }}</dt>
          </div>
          <div>
            <dd><RollingCount :value="stats.sentences" :format="fmt" :rise="arriving" /></dd>
            <dt>{{ t('prose.stats.sentences') }}</dt>
          </div>
          <div>
            <dd>{{ readingTime }}</dd>
            <dt>{{ t('prose.stats.readingTime') }}</dt>
          </div>
          <div>
            <dd>{{ t('prose.percent', { n: dialogueShare }) }}</dd>
            <dt>{{ t('prose.stats.dialogue') }}</dt>
          </div>
          <template v-if="moreStats">
            <div>
              <dd>{{ num(stats.paragraphs) }}</dd>
              <dt>{{ t('prose.stats.paragraphs') }}</dt>
            </div>
            <div>
              <dd>{{ num(stats.letters) }}</dd>
              <dt>{{ t('prose.stats.letters') }}</dt>
            </div>
            <div>
              <dd>{{ num(stats.characters) }}</dd>
              <dt>{{ t('prose.stats.characters') }}</dt>
            </div>
          </template>
        </dl>
        <button
          type="button"
          class="link"
          :aria-expanded="moreStats"
          @click="moreStats = !moreStats"
        >
          {{ moreStats ? t('prose.stats.fewer') : t('prose.stats.more') }}
          <component :is="moreStats ? ChevronUp : ChevronDown" :size="14" aria-hidden="true" />
        </button>
      </section>

      <section class="focus">
        <h3 class="t-section-title">
          <label for="prose-focus">{{ t('prose.focus.title') }}</label>
        </h3>
        <ShiroSelect
          id="prose-focus"
          :value="prose.focus ?? ''"
          data-testid="prose-focus"
          @change="setFocus"
        >
          <option v-for="o in focusOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
        </ShiroSelect>
        <p class="quiet">{{ t('prose.focus.hint') }}</p>
      </section>

      <details class="frequent">
        <summary class="t-section-title">{{ t('prose.frequent') }}</summary>
        <ul class="words">
          <li v-for="w in report.frequent" :key="w.word">
            {{ t('prose.words', { word: w.word, n: w.count }) }}
          </li>
        </ul>
      </details>

      <p class="sr-only" role="status">{{ fixed }}</p>
      <p v-if="report.dismissed" class="quiet">
        {{ t('prose.ignoredCount', { n: report.dismissed }, report.dismissed) }}
      </p>
    </template>
  </aside>
</template>

<style scoped>
.prose {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-height: 0;
  padding: 0 var(--space-4) 24px;
}
.quiet,
.help,
.scores {
  margin: 6px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.t-section-title {
  margin: 0 0 8px;
}

/* ---- one colour per check: the chip's dot, its bars on the chart, its card's edge */
.rule-veryHard,
.rule-notation,
.rule-echo,
.rule-language {
  --rule: var(--label-vermilion);
}
.rule-hard,
.rule-phrase {
  --rule: var(--label-ochre);
}
.rule-adverb,
.rule-variant,
.rule-overused,
.rule-acronym {
  --rule: var(--label-indigo);
}
.rule-passive,
.rule-tag,
.rule-easyread {
  --rule: var(--label-moss);
}
.rule-simpler,
.rule-cliche,
.rule-rare {
  --rule: var(--label-plum);
}
.rule-filler,
.rule-starter,
.rule-sticky {
  --rule: var(--label-slate);
}

.fixes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

/* ---- readability: the grade on one line, the level under it */
.grade-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.grade {
  margin: 0;
  font: normal 500 30px/34px var(--font-serif);
}
.grade.good {
  color: var(--success);
}
.grade.fair,
.grade.young {
  color: var(--warning);
}
.grade.hard {
  color: var(--danger);
}
.help-button {
  margin-left: auto;
}
.level {
  margin: 2px 0 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.scores {
  display: flex;
  gap: 14px;
}
/* Nothing left to look at: a tick in a green coin beside the grade, drawn when it just happened. */
.clear-badge {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--success);
  flex: none;
}
.clear-badge svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: var(--sheet);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 12;
}
.clear-badge.draw {
  animation: prose-coin 520ms cubic-bezier(0.3, 1.6, 0.5, 1) both;
}
.clear-badge.draw svg {
  animation: prose-tick 360ms 160ms ease-out both;
}

/* ---- the sentence map */
.chart {
  display: block;
  width: 100%;
  height: 84px;
  overflow: visible;
}
.bar {
  fill: var(--line-strong);
  cursor: pointer;
  transform-box: fill-box;
  transform-origin: bottom;
  transition:
    transform 450ms cubic-bezier(0.2, 0.8, 0.2, 1),
    fill 300ms ease;
}
.bar:hover {
  fill: var(--ink-muted);
}
.bar.marked {
  fill: var(--rule);
}
.chart.arriving .bar {
  animation: prose-bar-in 520ms cubic-bezier(0.2, 0.8, 0.2, 1) backwards;
}
.cap {
  fill: var(--rule);
  animation: prose-fade 300ms ease-out backwards;
}
.mean {
  stroke: var(--ink-faint);
  stroke-dasharray: 3 3;
  vector-effect: non-scaling-stroke;
  opacity: 0.7;
}
/* The reading line: the sentence of the finding being looked at, gliding there as you step. */
.head {
  stroke: var(--ai);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
  transition: transform 420ms cubic-bezier(0.3, 0.7, 0.2, 1);
  pointer-events: none;
}

/* ---- chips: one per check with findings */
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px 0 8px;
  border: 0;
  border-radius: 999px;
  background: var(--card-inset);
  font: var(--type-ui-body);
  color: var(--ink);
  white-space: nowrap;
  transition:
    background-color 250ms ease,
    box-shadow 250ms ease,
    color 250ms ease;
}
.chip:hover {
  box-shadow: inset 0 0 0 1px var(--line-strong);
}
.chip:focus-visible,
.link:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.chip-mark {
  position: relative;
  display: grid;
  place-items: center;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rule);
  transition:
    transform 200ms ease,
    width 260ms cubic-bezier(0.3, 1.5, 0.5, 1),
    height 260ms cubic-bezier(0.3, 1.5, 0.5, 1),
    background-color 200ms ease;
}
.chip-count {
  font-weight: 600;
}
.chip.lit {
  background: color-mix(in srgb, var(--rule) 14%, var(--sheet));
}
.chip.open {
  box-shadow: inset 0 0 0 1.5px var(--rule);
}
.chip.settle .chip-count {
  animation: prose-settle 420ms cubic-bezier(0.3, 1.6, 0.5, 1);
}
/* Cleared: the dot grows into a green coin, a ring goes out from it, the tick draws itself and
   the chip turns green, before it folds away into "Nothing found". */
.chip.cleared {
  background: color-mix(in srgb, var(--success) 16%, var(--sheet));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--success) 45%, transparent);
  color: var(--success);
}
.chip.cleared .chip-mark {
  width: 18px;
  height: 18px;
  margin-left: -4px;
  background: var(--success);
}
.chip.cleared .chip-mark::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--success);
  animation: prose-ring 700ms 80ms ease-out both;
}
.chip-tick {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--sheet);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 12;
  animation: prose-tick 340ms 140ms ease-out both;
}
.chip.cleared {
  animation: prose-lift 520ms cubic-bezier(0.3, 1.4, 0.5, 1);
}
.chip-move {
  transition: transform 320ms cubic-bezier(0.3, 0.7, 0.2, 1);
}
.chip-enter-active {
  transition:
    opacity 260ms ease,
    transform 260ms cubic-bezier(0.3, 1.4, 0.5, 1);
}
.chip-leave-active {
  position: absolute;
  transition:
    opacity 260ms ease,
    transform 260ms ease;
}
.chip-enter-from,
.chip-leave-to {
  opacity: 0;
  transform: scale(0.8);
}
.nothing {
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  animation: prose-fade 360ms ease-out;
}

/* ---- the open card */
.card {
  margin-top: 10px;
  padding: 10px 12px 10px;
  border-radius: var(--radius-md);
  background: var(--card-inset);
  box-shadow: inset 2px 0 0 var(--rule);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  animation: prose-open 220ms ease-out;
}
.card p {
  margin: 0 0 6px;
}
.card-head {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.card-title {
  flex: 1;
  color: var(--ink);
  font-weight: 500;
}
.words {
  margin: 4px 0 6px;
  padding-left: 16px;
  color: var(--ink);
}
.steps {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: -4px;
}
.position {
  margin-left: 4px;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.link:hover {
  color: var(--ink);
}
.ignore {
  margin: 0 0 0 auto;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.easier {
  margin-top: 6px;
  color: var(--ai);
}
.easier:hover {
  color: var(--ai);
  text-decoration: underline;
}

/* ---- the counts, quiet at the foot */
.stats dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
  margin: 0;
}
.stats div {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
dt {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
dd {
  margin: 0;
  font: var(--type-ui-body);
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
}
.focus .shiro-select {
  width: 100%;
}
.shiro-select:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.frequent summary {
  cursor: pointer;
}

@keyframes prose-bar-in {
  from {
    transform: scaleY(0);
  }
}
@keyframes prose-fade {
  from {
    opacity: 0;
  }
}
@keyframes prose-open {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
@keyframes prose-settle {
  0% {
    transform: scale(1);
  }
  35% {
    transform: scale(1.25);
  }
  100% {
    transform: scale(1);
  }
}
@keyframes prose-tick {
  from {
    stroke-dashoffset: 12;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes prose-ring {
  from {
    transform: scale(1);
    opacity: 0.7;
  }
  to {
    transform: scale(2.4);
    opacity: 0;
  }
}
@keyframes prose-lift {
  0% {
    transform: translateY(0) scale(1);
  }
  40% {
    transform: translateY(-3px) scale(1.06);
  }
  100% {
    transform: translateY(0) scale(1);
  }
}
@keyframes prose-coin {
  from {
    transform: scale(0);
  }
}
/* ---- while the text is read */
.reading-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.enso {
  flex: none;
  width: 14px;
  height: 14px;
  animation: prose-enso 1.6s linear infinite;
}
.enso circle {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}
.enso .track {
  opacity: 0.22;
}
.enso .arc {
  stroke-dasharray: 9 23;
}
@keyframes prose-enso {
  to {
    transform: rotate(360deg);
  }
}
.reading {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.ghost {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ghost-chart {
  height: 76px;
}
.ghost-line {
  display: block;
  height: 10px;
  border-radius: var(--radius-sm);
  background: var(--line);
  animation: prose-breathe 1.6s ease-in-out infinite;
}
.ghost-line.grade-line {
  width: 52%;
  height: 22px;
  animation-delay: 120ms;
}
.ghost-line.short {
  width: 24%;
  animation-delay: 240ms;
}
.ghost-bar {
  fill: var(--line);
  transform-box: fill-box;
  transform-origin: bottom;
  animation: prose-rise 1.4s var(--ease, ease-in-out) infinite;
}
@keyframes prose-breathe {
  0%,
  100% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
}
@keyframes prose-rise {
  0%,
  100% {
    transform: scaleY(0.25);
    fill: var(--line);
  }
  40% {
    transform: scaleY(1);
    fill: var(--line-strong);
  }
}
@media (prefers-reduced-motion: reduce) {
  .enso,
  .ghost-line,
  .ghost-bar,
  .chart.arriving .bar,
  .chip.cleared,
  .chip.cleared .chip-mark::after,
  .chip.settle .chip-count {
    animation: none;
  }
  .bar,
  .head,
  .chip-move {
    transition: none;
  }
}
</style>
