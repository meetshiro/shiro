<script setup lang="ts">
import { readBookPenName, readPublish } from '@shiro/core'
import { Check } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCoverUrl } from '../../composables/useCoverUrl'
import { STAGES, stageOf, useStartStore } from '../../stores/start'
import { COVER_STEP, NO_COVER, useStartCoverStore } from '../../stores/startCover'
import { useSettingUpStore } from '../../stores/settingUp'
import { useWorkspaceStore } from '../../stores/workspace'
import CoverArt from '../publish/CoverArt.vue'
import BranchCover from './BranchCover.vue'

// With AI's rail (docs/start-with-ai, "Where you are"; 2026-12-03, picks 1A 2A): on the
// sheet's left, from the idea to the first draft, the book's cover (its ink branch growing with the
// book, round 3 pick 1D), then
// the five stages, each with a line on what happens in it. The stage the writer is on is lit and
// says how far it is (`detail`), its mark an ensō drawn as far as the stage has gone, and an ink
// line joins the marks up to it (2026-12-03, round 2 pick 1A); the ones behind are
// ticked and struck through, and only the
// current one keeps its line (2026-12-03: done struck, no line; coming, the name alone).
const props = defineProps<{
  /** How far the current stage is: "Scene 3 of 12", "Question 2 of 5". */
  detail?: string
  /** How far the current stage has gone, 0 to 1: its ensō draws as much (pick 1A, round 2). */
  progress?: number
}>()
const { t, n } = useI18n()
const settingUp = useSettingUpStore()
const workspace = useWorkspaceStore()
const start = useStartStore()
const cover = useStartCoverStore()

const at = computed(() => STAGES.indexOf(stageOf(settingUp.current?.step ?? 'reading')))
/** The ensō: its circle, and as much of it as the stage has gone (never less than a stroke). */
const R = 12
const C = 2 * Math.PI * R
const dash = computed(() => C * Math.min(0.97, Math.max(0.08, props.progress ?? 0)))
/** The book's name on its cover at every stage (2026-12-03), the pen name under it. */
const title = computed(() => workspace.vault?.project.title?.trim() || t('home.create.untitled'))
const author = computed(() => {
  const p = workspace.vault?.project
  return (p && readBookPenName(readPublish(p).penName)?.name) || undefined
})
/** How far the book has come, for the branch on its cover: a stage a fifth, the current in part. */
const grown = computed(() => (at.value + Math.min(1, props.progress ?? 0)) / STAGES.length)

/**
 * The cover once the book has one: the ink branch is a stand-in until then. From the cover step on
 * (its last look included), the one picked there, with its type, as Make the book will keep it; a
 * book that had a cover keeps showing it unless the writer picked one (as `keep` does). Once the
 * book is made, its cover as kept (Publish › Cover).
 */
const kept = computed(() => {
  const p = workspace.vault?.project
  return (p && readPublish(p).cover) || null
})
const keptUrl = useCoverUrl(kept)
/** The writer has seen the covers: going back to an earlier question keeps the pick showing. */
const reached = ref(false)
watch(
  () =>
    [workspace.currentId, start.state?.at === COVER_STEP || !!start.answers[COVER_STEP]] as const,
  ([book, on], was) => {
    if (was && was[0] !== book) reached.value = false
    if (on) reached.value = true
  },
  { immediate: true },
)
const picked = computed(() => {
  // While the step plays making the covers, the rail does not show one yet either.
  if (!start.state || !reached.value || cover.revealing || cover.picked === NO_COVER) return null
  if (kept.value && !start.answers[COVER_STEP]) return null
  const tried = cover.pickedTry
  return tried ? { tried, text: cover.textFor(cover.pickedCard) } : null
})
</script>

<template>
  <nav class="ai-rail" :aria-label="t('start.flow.rail')" data-testid="with-ai-rail">
    <div class="book">
      <CoverArt
        v-if="picked"
        class="jacket"
        :url="picked.tried.shown"
        :art="picked.tried.art"
        :text="picked.text"
        data-testid="with-ai-cover-picked"
      />
      <img
        v-else-if="keptUrl"
        class="jacket"
        :src="keptUrl"
        :alt="title"
        draggable="false"
        data-testid="with-ai-cover-kept"
      />
      <BranchCover v-else :title="title" :author="author" :grown="grown" :width="168" />
    </div>
    <p class="of">{{ t('start.flow.of', { n: n(at + 1), total: n(STAGES.length) }) }}</p>
    <ol class="stages">
      <li
        v-for="(s, i) in STAGES"
        :key="s"
        class="stage"
        :class="{ done: i < at, now: i === at }"
        :aria-current="i === at ? 'step' : undefined"
        :data-testid="`with-ai-stage-${s}`"
      >
        <span class="mark" aria-hidden="true">
          <Check v-if="i < at" :size="12" :stroke-width="2.5" />
          <!-- The stage the writer is on: an ensō that draws itself as it goes. -->
          <svg v-if="i === at" class="enso" viewBox="0 0 30 30" data-testid="with-ai-enso">
            <circle class="enso-ground" cx="15" cy="15" :r="R" />
            <circle
              class="enso-ink"
              cx="15"
              cy="15"
              :r="R"
              :stroke-dasharray="`${dash} ${C}`"
              transform="rotate(-100 15 15)"
            />
          </svg>
          <span v-if="i >= at" class="num">{{ n(i + 1) }}</span>
        </span>
        <span class="words">
          <span class="stage-name">{{ t(`start.flow.stage.${s}`) }}</span>
          <span v-if="i === at" class="stage-line">{{ t(`start.flow.stageLine.${s}`) }}</span>
          <!-- Not a live region: the foot or Shiro's line says the same as it changes (SH6). -->
          <span v-if="i === at && detail" class="detail">{{ detail }}</span>
        </span>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.ai-rail {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 248px;
  flex: none;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-6) var(--space-5);
  border-right: 1px solid var(--line);
}
.book {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
}
/* The book's own cover, in the place and size of the branch's jacket. */
.jacket {
  width: 168px;
  aspect-ratio: 1600 / 2560;
  object-fit: cover;
  border-radius: 2px 6px 6px 2px;
  box-shadow:
    0 1px 1px rgb(0 0 0 / 0.14),
    0 14px 26px -14px rgb(0 0 0 / 0.42);
}
.book > :first-child {
  margin-bottom: var(--space-2);
}
.of {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-caption);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.stages {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.stage {
  position: relative;
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr);
  gap: var(--space-2);
  align-items: start;
}
.mark {
  position: relative;
  z-index: 1;
  background: var(--paper);
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.stage.done .mark {
  border-color: transparent;
  background: color-mix(in srgb, var(--ai) 14%, transparent);
  color: var(--ai);
}
.stage.now .mark {
  border-color: transparent;
  color: var(--ai);
  font-weight: 600;
}
.enso {
  position: absolute;
  inset: -4px;
  width: 30px;
  height: 30px;
}
.enso circle {
  fill: none;
  stroke-width: 2.5;
}
.enso-ground {
  stroke: color-mix(in srgb, var(--ai) 16%, transparent);
}
.enso-ink {
  stroke: var(--ai);
  stroke-linecap: round;
  transition: stroke-dasharray 0.7s ease;
}
.num {
  position: relative;
}
/* The ink line between the marks: drawn up to the stage the writer is on. */
.stage:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 10.5px;
  top: 22px;
  bottom: calc(-1 * var(--space-3));
  width: 1px;
  background: var(--line);
}
.stage.done::after {
  left: 10px;
  width: 2px;
  background: var(--ai);
}
@media (prefers-reduced-motion: reduce) {
  .enso-ink {
    transition: none;
  }
}
.words {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-top: 2px;
}
.stage-name {
  font: var(--type-ui-body);
  font-weight: 500;
  color: var(--ink-muted);
}
.stage.now .stage-name {
  color: var(--ink);
}
.stage.done .stage-name {
  color: var(--ink-faint);
  text-decoration: line-through;
  text-decoration-color: var(--line-strong);
}
.stage-line {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.detail {
  margin-top: 2px;
  font: var(--type-ui-meta);
  color: var(--ai);
}
/* Narrow: the cover and the lines give way, the stages stay as a row of numbers and names. */
@media (max-width: 1099px) {
  .ai-rail {
    width: 200px;
    padding-inline: var(--space-4);
  }
}
@media (max-width: 699px) {
  .ai-rail {
    width: auto;
    flex-direction: row;
    align-items: center;
    padding: var(--space-3) var(--space-4);
    border-right: 0;
    border-bottom: 1px solid var(--line);
    overflow-x: auto;
  }
  .book,
  .of,
  .stage-line,
  .detail {
    display: none !important;
  }
  .stages {
    flex-direction: row;
    gap: var(--space-3);
  }
  .stage {
    grid-template-columns: 22px auto;
    align-items: center;
  }
  .stage:not(.now) .stage-name {
    display: none;
  }
  .stage::after {
    display: none;
  }
}
</style>
