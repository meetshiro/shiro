<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import {
  FIRST_WORDS,
  useLineWords,
  type FirstWordsPill,
  type LineId,
} from '../../onboarding/checklist'
import { useInboxStore } from '../../stores/inbox'
import { useOnboardingStore } from '../../stores/onboarding'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import SealedBox from '../decks/SealedBox.vue'

// The getting started checklist's "Write your first 250 words", beside the scene's count in Write.
// A badge in the checklist's own look: the Practice Deck's night (`.gift-night`, base.css) with the
// deck's box rising out of it (SealedBox).
// - While the step is to do: "23 / 250 first words" over a hairline of progress. A click opens a
//   card in the same night that says what it is (a step toward the deck), what counts (every word
//   the writer adds, typed or pasted, in any of their own books, but not imported books, the samples
//   or Shiro's words, which is why it can be below the scene's count beside it) and what is left.
// - On the 250th word it does not just go: the hairline closes, the box lifts with a few sparks and
//   the badge says the step is done ("First 250 words · 4 of 7").
// - A few seconds later it hands over to the next line when that one is done in a book ("Next: Let
//   Shiro continue a scene"). A click opens what it gives and a way to do it from here, or to hide
//   the badge. It goes once that line is done, for this session (onboarding/checklist.ts,
//   `useFirstWordsPill`).
const props = defineProps<{ pill: FirstWordsPill }>()
const { t, n } = useI18n()
const router = useRouter()
const onboarding = useOnboardingStore()
const workspace = useWorkspaceStore()
const ui = useUiStore()
const shiro = useShiroStore()
const inbox = useInboxStore()
const say = useLineWords()
const open = ref(false)

const words = computed(() => (props.pill.kind === 'count' ? props.pill.words : FIRST_WORDS))
const share = computed(() => Math.min(1, Math.max(0, words.value / FIRST_WORDS)))
const left = computed(() => Math.max(0, FIRST_WORDS - words.value))
const label = computed(() => {
  const p = props.pill
  if (p.kind === 'done')
    return t('count.first.doneLabel', { of: n(FIRST_WORDS), n: p.n, steps: p.of })
  if (p.kind === 'next') return t('count.first.nextLabel', { line: say.label(p.line) })
  return t('count.first.label', { n: n(words.value), of: n(FIRST_WORDS) }, words.value)
})
const line = computed<LineId | null>(() => (props.pill.kind === 'next' ? props.pill.line : null))

function toChecklist() {
  open.value = false
  void router.push({ name: 'home' })
}

/** Does the next line from here, in the book open now. */
function go(id: LineId) {
  open.value = false
  const book = workspace.currentId
  if (id === 'board' && book)
    void router.push({ name: 'lens', params: { projectId: book, lens: 'board' } })
  else if (id === 'goal' && book)
    void router.push({
      name: 'lens',
      params: { projectId: book, lens: 'publish' },
      query: { section: 'goals' },
    })
  else if (id === 'version') ui.versionAsk = true
  else if (id === 'nook') ui.setFocus(true)
  else if (id === 'ask') {
    shiro.setPrefill(t('home.welcome.askPrefill'))
    ui.shiroOpen = true
  } else if (id === 'inbox') inbox.open = true
  // A command is typed in the scene (/ then Continue): the card has said how.
}

/** The badge put away for this session; the checklist on Home still has the line. */
function hide() {
  open.value = false
  onboarding.handover = null
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger
      class="first-words gift-night"
      :class="{ done: pill.kind === 'done', next: pill.kind === 'next' }"
      data-testid="word-count-first"
      :data-state-kind="pill.kind"
      :aria-label="`${label}. ${t(pill.kind === 'next' ? 'count.first.nextMore' : 'count.first.more')}`"
      :title="label"
    >
      <SealedBox class="mini" />
      <span v-if="pill.kind === 'done'" class="sparks" aria-hidden="true">
        <i v-for="i in 5" :key="i" />
      </span>
      <span v-if="pill.kind === 'count'" class="num">{{
        t('count.first.chip', { n: n(words), of: n(FIRST_WORDS) })
      }}</span>
      <span v-else-if="pill.kind === 'done'" class="num">
        <Check class="tick" :size="12" :stroke-width="2.5" aria-hidden="true" />
        {{ t('count.first.doneChip', { of: n(FIRST_WORDS), n: pill.n, steps: pill.of }) }}
      </span>
      <span v-else class="num">{{ t('count.first.next', { line: say.label(pill.line) }) }}</span>
      <span v-if="pill.kind !== 'next'" class="track" aria-hidden="true">
        <i :style="{ width: `${share * 100}%` }" />
      </span>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="first-words-pop gift-night"
        side="top"
        :side-offset="8"
        :collision-padding="12"
        :aria-label="line ? say.label(line) : t('count.first.title', { of: n(FIRST_WORDS) })"
        data-testid="first-words-pop"
      >
        <template v-if="line">
          <div class="head">
            <SealedBox class="box" />
            <div class="said">
              <p class="kicker">{{ t('count.first.nextKicker') }}</p>
              <p class="title">{{ say.label(line) }}</p>
            </div>
          </div>
          <p class="why">{{ say.why(line) }}</p>
          <div class="actions">
            <button type="button" class="quiet" data-testid="first-words-hide" @click="hide">
              {{ t('count.first.hide') }}
            </button>
            <button
              type="button"
              class="gift-button"
              data-testid="first-words-go"
              @click="go(line)"
            >
              {{ t(`count.first.go.${line}`) }}
            </button>
          </div>
        </template>
        <template v-else>
          <div class="head">
            <SealedBox class="box" :filled="share" />
            <div class="said">
              <p class="kicker">{{ t('count.first.kicker') }}</p>
              <p class="title">{{ t('count.first.title', { of: n(FIRST_WORDS) }) }}</p>
              <p class="deck">{{ t('count.first.deck') }}</p>
            </div>
          </div>
          <div class="bar" aria-hidden="true">
            <span :style="{ width: `${share * 100}%` }" />
          </div>
          <p class="tally">
            <strong>{{ t('count.first.so', { n: n(words) }, words) }}</strong>
            <span>{{ t('count.first.left', { n: n(left) }, left) }}</span>
          </p>
          <p class="why">{{ t('count.first.why') }}</p>
          <button
            type="button"
            class="gift-button see"
            data-testid="first-words-home"
            @click="toChecklist"
          >
            {{ t('count.first.see') }}
          </button>
        </template>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
/* A small night pill: the deck's box peeking out at the left, the count in cream, a hairline of
   progress along its foot. */
.first-words {
  --glow-at: 10px 14px;
  --glow-size: 34px;
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 24px;
  padding: 0 11px 0 26px;
  border: 0;
  border-radius: 999px;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--on-gift-night) 14%, transparent);
  color: var(--on-night);
  font: inherit;
  cursor: pointer;
  transition: box-shadow var(--dur-press) var(--ease);
}
.first-words:hover,
.first-words[data-state='open'] {
  --glow: color-mix(in srgb, var(--gift-spark) 34%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--on-gift-night) 26%, transparent),
    0 2px 8px rgb(0 0 0 / 0.18);
}
.first-words:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.mini {
  position: absolute;
  left: 7px;
  bottom: 3px;
  width: 15px;
  transform: rotate(-8deg);
  filter: drop-shadow(0 2px 3px rgb(0 0 0 / 0.45));
  transition: transform var(--dur-press) var(--ease);
}
.first-words:hover .mini,
.first-words[data-state='open'] .mini {
  transform: rotate(-4deg) translateY(-2px);
}
.num {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}
.track {
  position: absolute;
  left: 26px;
  right: 11px;
  bottom: 4px;
  height: 1.5px;
  border-radius: 1px;
  background: color-mix(in srgb, var(--on-gift-night) 18%, transparent);
}
.track i {
  display: block;
  height: 100%;
  border-radius: 1px;
  background: var(--gift-cream);
  transition: width var(--dur-drawer) var(--ease);
}
/* The step done: the hairline full, the box lifted, a warmer edge and a few sparks off the box. */
.first-words.done {
  --glow: color-mix(in srgb, var(--gift-spark) 40%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--gift-spark) 55%, transparent),
    0 0 14px color-mix(in srgb, var(--gift-spark) 30%, transparent);
  animation: first-words-land 0.6s var(--ease-out);
}
.first-words.done .mini {
  transform: rotate(-3deg) translateY(-3px);
}
.first-words.done .num {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.tick {
  color: var(--gift-spark);
}
@keyframes first-words-land {
  40% {
    transform: scale(1.06);
  }
}
.sparks {
  position: absolute;
  left: 14px;
  top: 10px;
  pointer-events: none;
}
.sparks i {
  position: absolute;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--gift-spark);
  opacity: 0;
  animation: first-words-spark 0.9s var(--ease-out) forwards;
}
.sparks i:nth-child(1) {
  --x: -18px;
  --y: -20px;
}
.sparks i:nth-child(2) {
  --x: 16px;
  --y: -24px;
  animation-delay: 50ms;
}
.sparks i:nth-child(3) {
  --x: 26px;
  --y: -6px;
  animation-delay: 100ms;
}
.sparks i:nth-child(4) {
  --x: -24px;
  --y: -4px;
  animation-delay: 80ms;
}
.sparks i:nth-child(5) {
  --x: 2px;
  --y: -30px;
  animation-delay: 20ms;
}
@keyframes first-words-spark {
  from {
    opacity: 1;
    transform: translate(0, 0) scale(1);
  }
  to {
    opacity: 0;
    transform: translate(var(--x), var(--y)) scale(0.4);
  }
}
/* Handed over: the next line, the same night, coming in. */
.first-words.next {
  animation: first-words-in var(--dur-drawer) var(--ease-out);
}
@keyframes first-words-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .first-words.done,
  .first-words.next,
  .sparks i {
    animation: none;
  }
  .sparks {
    display: none;
  }
}
@media (max-width: 699px) {
  .first-words {
    display: none;
  }
}
</style>

<style>
.first-words-pop {
  --glow-at: 46px 52px;
  --glow-size: 110px;
  z-index: 30;
  width: 300px;
  padding: 18px 18px 16px;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-float);
}
.first-words-pop .head {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 14px;
  align-items: center;
}
.first-words-pop .box {
  transform: rotate(-4deg);
  filter: drop-shadow(0 6px 9px rgb(0 0 0 / 0.45));
}
.first-words-pop .said p {
  margin: 0;
}
.first-words-pop .kicker {
  font: var(--type-overline);
  color: var(--on-night-faint);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.first-words-pop .title {
  margin-top: 3px !important;
  font: 500 18px/23px var(--font-serif);
  color: var(--on-night);
}
.first-words-pop .deck {
  margin-top: 4px !important;
  font: var(--type-ui-meta);
  color: var(--on-night-muted);
}
.first-words-pop .bar {
  margin-top: 16px;
  height: 4px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--on-gift-night) 18%, transparent);
  overflow: hidden;
}
.first-words-pop .bar span {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--gift-cream);
}
.first-words-pop .tally {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  margin: 6px 0 0;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--on-night-muted);
}
.first-words-pop .tally strong {
  font-weight: 500;
  color: var(--on-night);
}
.first-words-pop .why {
  margin: 12px 0 0;
  font: var(--type-ui-meta);
  color: var(--on-night-muted);
  text-wrap: pretty;
}
.first-words-pop .see {
  margin-top: 14px;
  height: 30px;
}
.first-words-pop .actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.first-words-pop .actions .gift-button {
  height: 30px;
}
.first-words-pop .quiet {
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--on-gift-night) 28%, transparent);
  color: var(--on-night);
  font: var(--type-ui-body);
  cursor: pointer;
}
.first-words-pop .quiet:hover {
  background: rgb(255 255 255 / 0.08);
}
.first-words-pop .quiet:focus-visible {
  outline: 2px solid var(--on-night);
  outline-offset: 2px;
}
</style>
