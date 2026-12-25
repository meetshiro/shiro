<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { useNextScenesStore } from '../../stores/nextScenes'
import { useWorkspaceStore } from '../../stores/workspace'
import { useDraftStop, whyFailed } from './draftStop'

// Where the first draft stops, whatever the reason (2026-12-04, pick 5D): under the last
// words written, the scenes still to come drawn as faint lines, and a card over them that says
// why, how much waits and what gets it going. One look for the taste check after chapter 1 (kept,
// with its two answers), a pause, credits run out, a model that stopped answering and
// any other stop. The book stays on screen: nothing swaps for another page.
const { t, n } = useI18n()
const ai = useAiStore()
const next = useNextScenesStore()
const workspace = useWorkspaceStore()

const { kind, waiting, unstarted, stopAt } = useDraftStop()

/** The scenes that wait where it stopped, their titles drawn faint under the stop. */
const ghosts = computed(() => {
  const ids = unstarted.value
  const at = stopAt.value ? Math.max(0, ids.indexOf(stopAt.value)) : 0
  return ids.slice(at, at + 2).map((id) => workspace.vault?.node(id)?.title || t('write.untitled'))
})
const title = computed(() =>
  kind.value === 'failed'
    ? t('start.stop.failed.title', { title: ghosts.value[0] ?? '' })
    : kind.value
      ? t(`start.stop.${kind.value}.title`)
      : '',
)

/** Why it stopped before that scene, in the words Shiro says it with everywhere. */
const why = computed(() => {
  const r = kind.value === 'failed' ? next.book.job?.reason : null
  return r ? whyFailed(t, r) : ''
})

/**
 * The taste check's two answers (2026-12-05, pick D): it reads well and the draft goes
 * on, or Change something opens the card under its question, to say what in words or with chips.
 * What is said becomes the rules for every scene after, and the draft goes on.
 */
const changing = ref(false)
// Kept in the store: the sheet's Continue writing sends them too.
const said = computed({ get: () => next.tasteSaid, set: (v) => (next.tasteSaid = v) })
const picked = computed({ get: () => next.tastePicked, set: (v) => (next.tastePicked = v) })
const field = ref<HTMLTextAreaElement>()
const CHIPS = ['dialogue', 'description', 'sentences', 'pace', 'inner', 'explain'] as const
const chips = computed(() => CHIPS.map((k) => t(`start.taste.chip.${k}`)))
const notes = computed(() => next.tasteNote)
async function change() {
  changing.value = true
  await nextTick()
  field.value?.focus()
}
function cancel() {
  changing.value = false
  said.value = ''
  picked.value = []
}
function pick(c: string) {
  picked.value = picked.value.includes(c)
    ? picked.value.filter((x) => x !== c)
    : [...picked.value, c]
}
// Another stop, or the check answered: the card's answer closes, empty for next time.
watch(kind, cancel)
/**
 * The draft stopped and the focus went with the button that was pressed (Pause leaves): it moves to
 * the stop's way on, so a keyboard or a screen reader goes on from the card, not the page's top.
 */
const box = ref<HTMLElement>()
watch(kind, async (k, was) => {
  if (!k || was) return
  await nextTick()
  const at = document.activeElement
  if (at && at !== document.body) return
  box.value?.querySelector<HTMLElement>('.acts .primary')?.focus()
})
function goOn(text = '') {
  if (!next.tasting) void next.tasteDone(text, t('start.taste.voiceTitle'))
}
function send() {
  if (notes.value) goOn(notes.value)
}
/** Enter sends, Shift+Enter starts a line; Escape closes the card's answer, not the sheet. */
function onKey(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    send()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    cancel()
  }
}
</script>

<template>
  <section
    v-if="kind"
    ref="box"
    class="draft-stop"
    :class="kind"
    data-testid="draft-stop"
    :data-kind="kind"
  >
    <div class="ghost" aria-hidden="true">
      <template v-for="(g, i) in ghosts" :key="i">
        <p class="ghost-title">{{ g }}</p>
        <span
          v-for="(w, k) in [100, 94, 97, 82, 100, 61]"
          :key="k"
          class="line"
          :style="{ width: `${w}%` }"
        />
      </template>
    </div>
    <div class="card" :class="{ changing: kind === 'taste' && changing }">
      <!-- The title alone is said: opening the card's box no longer reads the whole card again. -->
      <p class="title" role="status"><span class="dot" aria-hidden="true" />{{ title }}</p>
      <p v-if="why" class="sub" data-testid="draft-stop-why">{{ why }}</p>
      <p class="sub">{{ t(`start.stop.${kind}.sub`) }}</p>
      <p class="left">{{ t('start.stop.left', { n: n(waiting.length) }, waiting.length) }}</p>
      <div v-if="!(kind === 'taste' && changing)" class="acts">
        <template v-if="kind === 'taste'">
          <button
            type="button"
            class="shiro-button"
            data-testid="taste-change"
            :disabled="next.tasting"
            @click="change"
          >
            {{ t('start.taste.change') }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="taste-go"
            :disabled="next.tasting"
            @click="goOn()"
          >
            {{ t(next.tasting ? 'start.taste.going' : 'start.taste.readsWell') }}
          </button>
        </template>
        <button
          v-else-if="kind === 'paused'"
          type="button"
          class="shiro-button primary"
          data-testid="draft-stop-resume"
          @click="next.resumeBook()"
        >
          {{ t('inline.next.resume') }}
        </button>
        <template v-else-if="kind === 'credits'">
          <button
            v-if="ai.folded"
            type="button"
            class="shiro-button primary"
            data-testid="draft-stop-credits"
            @click="ai.unfold()"
          >
            {{ t('start.stop.credits.open') }}
          </button>
          <!-- The way on may be another request's (a Rewrite stopped after the draft): Resume
               here never leaves the draft waiting with nothing to press. -->
          <button
            type="button"
            class="shiro-button"
            :class="ai.folded ? 'quiet' : 'primary'"
            data-testid="draft-stop-resume"
            @click="
              next.book.job?.state === 'paused'
                ? next.resumeBook()
                : next.writeBook(t('start.draftPage.kept'))
            "
          >
            {{ t('inline.next.resume') }}
          </button>
        </template>
        <button
          v-else
          type="button"
          class="shiro-button primary"
          data-testid="draft-stop-again"
          @click="next.writeBook(t('start.draftPage.kept'))"
        >
          {{ t('start.draftPage.again') }}
        </button>
      </div>
      <div v-else class="change" data-testid="taste-change-box">
        <label class="what" for="taste-what">{{ t('start.taste.what') }}</label>
        <textarea
          id="taste-what"
          ref="field"
          v-model="said"
          class="field"
          rows="1"
          :placeholder="t('start.taste.placeholder')"
          :disabled="next.tasting"
          data-testid="taste-what"
          @keydown="onKey"
        />
        <div class="chips">
          <button
            v-for="c in chips"
            :key="c"
            type="button"
            class="chip"
            :aria-pressed="picked.includes(c)"
            :disabled="next.tasting"
            @click="pick(c)"
          >
            {{ c }}
          </button>
        </div>
        <div class="change-acts">
          <button
            type="button"
            class="shiro-button quiet"
            data-testid="taste-cancel"
            :disabled="next.tasting"
            @click="cancel"
          >
            {{ t('scene.cancel') }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="taste-send"
            :disabled="next.tasting || !notes"
            @click="send"
          >
            {{ t(next.tasting ? 'start.taste.going' : 'start.taste.send') }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.draft-stop {
  position: relative;
  min-height: 260px;
  margin-top: var(--space-6);
}
/* What waits, faint: the next titles and their lines, fading out below. */
.ghost {
  display: grid;
  gap: 12px;
  mask-image: linear-gradient(to bottom, black 30%, transparent);
}
.ghost-title {
  margin: var(--space-4) 0 var(--space-2);
  font: 500 1.35em/1.2 var(--font-serif);
  color: var(--ink-faint);
  opacity: 0.6;
}
.line {
  display: block;
  height: 9px;
  border-radius: 5px;
  /* Faint on paper and on ink alike. */
  background: color-mix(in srgb, var(--ink-faint) 20%, transparent);
}
.card {
  position: absolute;
  top: var(--space-6);
  left: 50%;
  transform: translateX(-50%);
  width: min(420px, 100%);
  display: grid;
  gap: var(--space-2);
  justify-items: center;
  text-align: center;
  padding: var(--space-5) var(--space-5) var(--space-4);
  background: var(--sheet);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
/* Saying what should change: ringed in ochre, the colour of comments, the card opened under its
   question as a sunken drawer to its edges. */
.card.changing {
  box-shadow:
    var(--shadow-card),
    0 0 0 1.5px var(--label-ochre),
    0 0 0 5px color-mix(in srgb, var(--label-ochre) 16%, transparent);
  transition: box-shadow var(--dur-fast, 0.15s) var(--ease, ease);
}
.title {
  margin: 0;
  font: var(--type-ui-heading);
  color: var(--ink);
  display: inline-flex;
  gap: 8px;
  align-items: baseline;
  text-wrap: balance;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
  background: var(--ai);
  transform: translateY(-1px);
}
/* Waiting on something outside the book: ochre. Something went wrong: red. Paused: grey. */
.credits .dot {
  background: var(--label-ochre);
}
.stalled .dot,
.failed .dot {
  background: var(--danger);
}
.paused .dot {
  background: var(--ink-faint);
}
.sub {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-wrap: pretty;
}
.left {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  justify-content: center;
  margin-top: var(--space-2);
}
.acts:empty {
  display: none;
}
.change {
  justify-self: stretch;
  display: grid;
  gap: 10px;
  margin: var(--space-2) calc(-1 * var(--space-5)) calc(-1 * var(--space-4));
  padding: var(--space-4) var(--space-4);
  border-top: 1px solid var(--line);
  border-radius: 0 0 var(--radius-lg) var(--radius-lg);
  background: var(--paper);
  text-align: left;
}
.what {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.field {
  box-sizing: border-box;
  width: 100%;
  min-height: 40px;
  max-height: 160px;
  padding: 9px 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  resize: none;
  field-sizing: content;
}
.field:focus {
  outline: none;
  border-color: var(--label-ochre);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  padding: 3px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.chip:hover:not(:disabled, [aria-pressed='true']) {
  background: var(--hover);
  color: var(--ink);
}
.chip[aria-pressed='true'] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--sheet);
}
.chip:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.change-acts {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
