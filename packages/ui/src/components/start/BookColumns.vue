<script setup lang="ts">
import { plainOf } from '../write/noteText'
import { countWords, sceneBeatList, type BinderNode } from '@shiro/core'
import type { DraftCheck } from '@shiro/ai'
import { CircleAlert, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNextScenesStore } from '../../stores/nextScenes'
import { useStartStore } from '../../stores/start'
import { useWorkspaceStore } from '../../stores/workspace'
import { saysNumber } from '../../composables/useBoard'
import AiMark from '../base/AiMark.vue'
import IconButton from '../base/IconButton.vue'
import AimCard from '../write/AimCard.vue'
import BeatsCard from '../write/BeatsCard.vue'
import JobReason from './JobReason.vue'

// With AI's beats and first draft (docs/start-with-ai, "Beats", "The first draft"): the outline the
// writer kept, now in the book. The beats read as a treatment, not cards: chapter by chapter, each
// scene a heading, then its plan as the scene drawer's Notes show it, the same parts: its aim
// (AimCard) and its beats as a timeline on its structure's slots (BeatsCard), both to change in
// place; a slim contents list beside it jumps to any scene and shows
// where you are. The ensō by a scene's title plans it again, with a line on what should change. The
// draft keeps the outline step's columns: the start of each scene's draft as Shiro writes it,
// waiting as ghost text in Write.
const props = defineProps<{ show: 'beats' | 'draft' }>()
const { t, n } = useI18n()
const start = useStartStore()
const next = useNextScenesStore()
const workspace = useWorkspaceStore()

interface Column {
  id: string
  title: string
  /** The book's name for the chapter's number ("Chapter 3"), unless its title says it. */
  label: string
  /** That number, for the contents; null when the title says it, or for loose scenes. */
  number: number | null
  part?: string
  scenes: {
    id: string
    title: string
    synopsis: string
    beats: string[]
    /** The start of its text, and its words. */
    text: string
    words: number
  }[]
}

/** What the chapter check found in a scene's draft. */
const checksOf = (id: string) => (props.show === 'draft' ? (next.ledger.checks?.[id] ?? []) : [])
/** A check as the card says it: the plan's own in the writer's words, the chapter check's as found. */
function checkText(k: DraftCheck) {
  if (k.id.startsWith('plant-')) return t('start.draftPage.unplanted', { what: k.message })
  if (k.id.startsWith('pay-')) return t('start.draftPage.unpaid', { what: k.message })
  return k.message
}
/** The draft job is writing: a fix waits for it. */
const jobRunning = computed(() => next.book.job?.state === 'running')
/** A scene's draft waiting for Write: its start, and its words. */
const draftOf = (id: string) => {
  if (props.show !== 'draft') return { text: '', words: 0 }
  const d = next.drafts[id]?.text ?? ''
  // As words, not Markdown: a template's headings read as their names (no “## ”).
  return { text: plainOf(d).slice(0, 600), words: d ? countWords(d) : 0 }
}

/** The book's chapters with their scenes, in order, empty ones too; loose scenes make their own. */
const columns = computed<Column[]>(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return []
  const out: Column[] = []
  const card = (s: BinderNode) => ({
    id: s.id,
    title: s.title,
    synopsis: String(s.meta.synopsis ?? ''),
    beats: sceneBeatList(s).filter((b) => b.trim()),
    ...draftOf(s.id),
  })
  const numbers = v.chapterNumbers()
  const numbered = (c: BinderNode) => {
    const n = numbers.get(c)
    if (!n) return { label: '', number: null }
    const auto = v.chapterTitle(n)
    return saysNumber(c.title, auto) ? { label: '', number: null } : { label: auto, number: n }
  }
  const walk = (node: BinderNode, part?: string) => {
    for (const c of node.children) {
      if (v.isPart(c)) walk(c, c.title)
      else if (c.kind === 'folder')
        out.push({
          id: c.id,
          title: c.title,
          ...numbered(c),
          ...(part ? { part } : {}),
          scenes: v.scenes(c).map(card),
        })
      else if (c.kind === 'scene') {
        let loose = out.at(-1)
        if (!loose || loose.id !== node.id) {
          loose = { id: node.id, title: part ?? '', label: '', number: null, scenes: [] }
          out.push(loose)
        }
        loose.scenes.push(card(c))
      }
    }
  }
  walk(v.manuscript)
  return out
})
const inParts = computed(() => columns.value.some((c) => c.part))

const runner = computed(() => (props.show === 'draft' ? next.book : start.beatsJob))
const job = computed(() => runner.value.job)
const running = computed(() => new Set(runner.value.busyScenes))
/** Done with what this step adds: beats planned, or text written. */
const has = (s: Column['scenes'][number]) => (props.show === 'draft' ? !!s.text : !!s.beats.length)
/**
 * The run's scenes seen done: one the writer empties after Shiro filled it is not waiting again.
 * Read afresh with each run.
 */
const seen = new Set<string>()
watch(
  () => job.value?.scenes,
  () => seen.clear(),
)
watch(
  columns,
  (cs) => {
    for (const c of cs) for (const s of c.scenes) if (has(s)) seen.add(s.id)
  },
  { immediate: true },
)
/**
 * Waiting its turn: in a run going on or paused, not done yet, nor failed (said on its card at
 * once, not when the run ends). Once it ends, none waits.
 */
const waits = (s: Column['scenes'][number]) =>
  (job.value?.state === 'running' || job.value?.state === 'paused') &&
  !has(s) &&
  !seen.has(s.id) &&
  !!job.value.scenes.includes(s.id) &&
  !job.value.failed.some((f) => f.scene === s.id) &&
  !running.value.has(s.id)

// ---------------------------------------------------------------- the contents beside the beats

const root = ref<HTMLElement | null>(null)
/** The scene being read: the last one whose heading has passed the top third of the sheet. */
const current = ref<string | null>(null)
function follow() {
  const el = root.value
  if (!el) return
  const line = el.getBoundingClientRect().top + el.clientHeight / 3
  let at: string | null = null
  for (const s of el.querySelectorAll<HTMLElement>('[data-scene]')) {
    if (s.getBoundingClientRect().top > line) break
    at = s.dataset.scene ?? null
  }
  current.value = at ?? columns.value.find((c) => c.scenes.length)?.scenes[0]?.id ?? null
}
function go(id: string) {
  const el = root.value?.querySelector<HTMLElement>(`[data-scene="${id}"]`)
  if (!el) return
  current.value = id
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
}
onMounted(() => {
  if (props.show !== 'beats') return
  root.value?.addEventListener('scroll', follow, { passive: true })
  follow()
})
onBeforeUnmount(() => root.value?.removeEventListener('scroll', follow))
// Beats arriving make the scenes taller: where you are is read again once they lay out.
watch(columns, () => void nextTick(follow))

// ---------------------------------------------------------------- planning one scene again

/** The card whose "What should change?" line is open. */
const steering = ref<string | null>(null)
const note = ref('')
// Planned again in the store, so the way on waits for it and it can be cancelled.
const busy = (id: string) => running.value.has(id) || start.replanning.includes(id)
async function steer(id: string) {
  steering.value = id
  note.value = ''
  await nextTick()
  document.querySelector<HTMLInputElement>(`[data-steer="${id}"]`)?.focus()
}
/** Why the beats run could not plan this scene, while it is still without beats. */
const failedWhy = (s: Column['scenes'][number]) =>
  props.show === 'beats' && !s.beats.length && !busy(s.id)
    ? (start.beatsJob.job?.failed.find((f) => f.scene === s.id)?.reason ?? null)
    : null
/** Plan beats on this scene again, with what the writer said should change. */
async function planAgain(id: string) {
  const guide = note.value.trim()
  steering.value = null
  if (busy(id)) return
  await start.planAgain(id, guide)
}
</script>

<template>
  <div
    v-if="props.show === 'beats'"
    ref="root"
    class="treatment"
    data-testid="setting-up-beats-columns"
  >
    <nav class="contents" :aria-label="t('start.beatsPage.contents')">
      <template v-for="(c, ci) in columns" :key="c.id">
        <span v-if="c.part && columns[ci - 1]?.part !== c.part" class="toc-part">{{ c.part }}</span>
        <span v-if="c.title" class="toc-chapter"
          ><span v-if="c.number" class="toc-num">{{ n(c.number) }}</span
          >{{ c.title }}</span
        >
        <button
          v-for="s in c.scenes"
          :key="s.id"
          type="button"
          class="toc-scene"
          :class="{ on: current === s.id }"
          :aria-current="current === s.id ? 'location' : undefined"
          @click="go(s.id)"
        >
          <span class="toc-name">{{ s.title }}</span>
          <AiMark v-if="busy(s.id)" :size="11" busy />
          <span v-else-if="s.beats.length" class="toc-count">{{ n(s.beats.length) }}</span>
          <CircleAlert
            v-else-if="failedWhy(s) || start.replanFailed[s.id]"
            class="toc-failed"
            :size="12"
            :stroke-width="2"
            role="img"
            :aria-label="t('start.beatsPage.sceneFailed')"
            data-testid="beats-toc-failed"
          />
        </button>
      </template>
    </nav>
    <div class="pages">
      <section v-for="(c, ci) in columns" :key="c.id" class="chapter" :aria-label="c.title">
        <p v-if="c.part && columns[ci - 1]?.part !== c.part" class="part">{{ c.part }}</p>
        <p v-if="c.label" class="chapter-number" data-testid="beats-chapter-number">
          {{ c.label }}
        </p>
        <h2 v-if="c.title" class="chapter-name">{{ c.title }}</h2>
        <article
          v-for="s in c.scenes"
          :key="s.id"
          class="scene"
          :class="{ working: busy(s.id), waiting: waits(s) }"
          :data-scene="s.id"
          data-testid="beats-scene"
        >
          <header class="scene-head">
            <h3 class="scene-title">{{ s.title }}</h3>
            <IconButton
              v-if="!busy(s.id) && job?.state !== 'running'"
              class="again"
              :label="t('start.beatsPage.again', { title: s.title })"
              :size="26"
              data-testid="beats-again"
              @click="steer(s.id)"
            >
              <AiMark :size="15" />
            </IconButton>
          </header>
          <AimCard class="plan" :scene="s.id" bare />
          <!-- Once Shiro is not planning it, the card stays, empty too: the writer's to fill. -->
          <BeatsCard v-if="!busy(s.id) && !waits(s)" class="plan" :scene="s.id" bare />
          <form v-if="steering === s.id" class="steer" @submit.prevent.stop="planAgain(s.id)">
            <input
              v-model="note"
              class="steer-input"
              :data-steer="s.id"
              :placeholder="t('start.againNote')"
              :aria-label="t('start.againNote')"
              data-testid="beats-steer"
              @keydown.esc.stop.prevent="steering = null"
            />
            <button type="submit" class="steer-go" data-testid="beats-steer-go">
              <AiMark :size="13" />{{ t('start.beatsPage.planAgain') }}
            </button>
            <IconButton :label="t('start.close')" :size="22" @click="steering = null">
              <X :size="13" aria-hidden="true" />
            </IconButton>
          </form>
          <span
            v-if="start.replanShort.includes(s.id)"
            class="state"
            data-testid="beats-again-short"
          >
            {{ t('credit.waiting') }}
            <button
              type="button"
              class="link"
              data-testid="beats-again-cancel"
              @click="start.cancelPlanAgain(s.id)"
            >
              {{ t('start.beatsPage.cancelAgain') }}
            </button>
          </span>
          <span v-else-if="busy(s.id)" class="state">
            <AiMark :size="13" busy />{{ t('start.beatsPage.planning') }}
            <button
              v-if="start.replanning.includes(s.id)"
              type="button"
              class="link"
              data-testid="beats-again-cancel"
              @click="start.cancelPlanAgain(s.id)"
            >
              {{ t('start.beatsPage.cancelAgain') }}
            </button>
          </span>
          <JobReason
            v-else-if="start.replanFailed[s.id]"
            class="state-failed"
            data-testid="beats-again-failed"
            :reason="start.replanFailed[s.id]!"
            :say="t('start.beatsPage.againFailed')"
            @retry="steer(s.id)"
          />
          <JobReason
            v-else-if="failedWhy(s)"
            class="state-failed"
            data-testid="beats-scene-failed"
            :reason="failedWhy(s)!"
            :say="t('start.beatsPage.sceneFailed')"
            @retry="steer(s.id)"
          />
          <span v-else-if="start.replanUndo[s.id]" class="state" data-testid="beats-again-done">
            <button
              type="button"
              class="link"
              :aria-label="t('start.beatsPage.undoAgain', { title: s.title })"
              data-testid="beats-again-undo"
              @click="start.undoPlanAgain(s.id)"
            >
              {{ t('start.outlinePage.undo') }}
            </button>
          </span>
          <span v-else-if="waits(s)" class="state">{{ t('start.beatsPage.waiting') }}</span>
        </article>
      </section>
    </div>
  </div>
  <div v-else class="sc-columns" role="list" :data-testid="`setting-up-${props.show}-columns`">
    <section
      v-for="(c, ci) in columns"
      :key="c.id"
      class="sc-column"
      role="listitem"
      :aria-label="c.title"
    >
      <header class="sc-head">
        <span v-if="inParts" class="sc-part" :class="{ again: columns[ci - 1]?.part === c.part }"
          ><template v-if="c.part">{{ c.part }}</template
          ><template v-else>&nbsp;</template></span
        >
        <span v-if="c.label" class="sc-number">{{ c.label }}</span>
        <div class="sc-row">
          <h2 class="sc-chapter">{{ c.title }}</h2>
        </div>
      </header>
      <div
        v-for="s in c.scenes"
        :key="s.id"
        class="sc-card"
        :class="{ working: busy(s.id), waiting: waits(s) }"
        :data-testid="`${props.show}-scene`"
      >
        <b class="sc-title">{{ s.title }}</b>
        <span v-if="s.text" class="text" data-testid="draft-text">{{ s.text }}</span>
        <span v-else-if="s.synopsis" class="sc-synopsis">{{ s.synopsis }}</span>
        <span v-if="s.text" class="words">{{
          t('start.draftPage.words', { n: n(s.words) }, s.words)
        }}</span>
        <span v-if="busy(s.id) || next.fixing.includes(s.id)" class="state">
          <AiMark :size="13" busy />{{ t('start.draftPage.writing') }}
        </span>
        <span v-else-if="waits(s)" class="state">{{ t('start.beatsPage.waiting') }}</span>
        <!-- What the chapter check found in this draft, each with Write again to fix it. -->
        <ul v-if="checksOf(s.id).length" class="checks" :aria-label="t('start.draftPage.checks')">
          <li v-for="k in checksOf(s.id)" :key="k.id" data-testid="draft-check">
            <span class="check-text">{{ checkText(k) }}</span>
            <button
              type="button"
              class="fix"
              data-testid="draft-fix"
              :disabled="jobRunning || next.fixing.includes(s.id)"
              @click="next.fix(s.id, k)"
            >
              <AiMark :size="12" />{{ t('start.draftPage.fix') }}
            </button>
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>

<style scoped src="./sheetColumns.css"></style>
<style scoped>
.checks {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 6px 0 0;
  padding: 8px 0 0;
  border-top: 1px solid var(--line);
  list-style: none;
}
.checks li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}
.check-text {
  padding-left: 8px;
  border-left: 2px solid var(--warning);
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.fix {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 0 0 8px;
  border: 0;
  background: none;
  font: var(--type-ui-caption);
  color: var(--ai);
  cursor: pointer;
}
.fix:hover:not(:disabled) {
  text-decoration: underline;
}
.fix:disabled {
  opacity: 0.5;
  cursor: default;
}
.sc-part.again {
  visibility: hidden;
}
.sc-card.waiting,
.scene.waiting {
  opacity: 0.7;
}
.sc-card.working {
  box-shadow:
    var(--shadow-card),
    0 0 0 1.5px color-mix(in srgb, var(--ai) 55%, var(--line));
}
@keyframes beats-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .text {
    animation: none;
  }
}
.steer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  padding: 6px 6px 6px 10px;
  border-radius: 8px;
  background: var(--card-inset);
}
.steer-input {
  flex: 1 1 140px;
  min-width: 0;
  padding: 2px 0;
  border: 0;
  background: none;
  outline: none;
  font: var(--type-ui-body);
  color: var(--ink);
}
.steer-input::placeholder {
  color: var(--ink-faint);
}
.steer-go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border: 0;
  border-radius: 6px;
  background: none;
  font: var(--type-ui-body-strong);
  color: var(--ai);
  cursor: pointer;
  white-space: nowrap;
}
.steer-go:hover {
  background: var(--ai-soft);
}
.text {
  position: relative;
  display: -webkit-box;
  -webkit-line-clamp: 7;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-top: 4px;
  font: 400 14px/21px var(--font-serif);
  color: var(--ink);
  white-space: pre-line;
  animation: beats-in 320ms var(--ease) both;
}
.words {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  font: var(--type-ui-caption);
  color: var(--ai);
}
.waiting .state {
  color: var(--ink-faint);
}
.state-failed {
  margin-top: 4px;
}
/* The beats as a treatment: the contents beside a reading column, the page scrolling down. */
.treatment {
  display: grid;
  grid-template-columns: 188px minmax(0, 660px);
  gap: var(--space-8);
  align-items: start;
  padding-bottom: var(--space-8);
}
.contents {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 2px var(--space-3) var(--space-4) 0;
  border-right: 1px solid var(--line);
}
.toc-part {
  padding: var(--space-3) 0 2px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.toc-chapter {
  padding: var(--space-2) 0 2px;
  font: var(--type-ui-body-strong);
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.toc-num {
  margin-right: 6px;
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.toc-chapter:first-child {
  padding-top: 0;
}
.toc-scene {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 0 3px 10px;
  border: 0;
  border-radius: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: left;
  cursor: pointer;
  box-shadow: inset 1.5px 0 0 transparent;
}
.toc-scene:hover {
  color: var(--ink);
}
.toc-scene.on {
  color: var(--ink);
  box-shadow: inset 1.5px 0 0 var(--ink);
}
.toc-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.toc-failed {
  flex: none;
  color: var(--danger);
}
.toc-count {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.pages {
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
  min-width: 0;
}
.chapter {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}
.part {
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.chapter-number {
  /* Close over the chapter's name, not a section's gap away. */
  margin: 0 0 calc(4px - var(--space-6));
  font: var(--type-ui-caption);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.chapter-name {
  margin: 0;
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--line);
  font: var(--type-ui-heading);
  color: var(--ink-muted);
}
.scene {
  display: flex;
  flex-direction: column;
  gap: 4px;
  scroll-margin-top: var(--space-2);
}
.scene-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.scene-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font: 500 22px/1.25 var(--font-serif);
  color: var(--ink);
}
/* The plan's parts keep the drawer's inset, their text on the scene title's edge. */
.plan {
  margin-inline: -8px;
}
.scene .again {
  opacity: 0;
  transition: opacity var(--dur-press) var(--ease);
}
.scene:hover .again,
.scene .again:focus-visible {
  opacity: 1;
}
@media (hover: none) {
  .scene .again {
    opacity: 1;
  }
}
@media (max-width: 699px) {
  .treatment {
    grid-template-columns: minmax(0, 1fr);
  }
  .contents {
    display: none;
  }
}
</style>
