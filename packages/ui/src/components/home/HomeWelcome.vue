<script setup lang="ts">
import { ArrowRight, Check, Minus, Plus } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { HomeProject } from '../../composables/useHome'
import { stillMotion } from '../../motion'
import {
  FIRST_WORDS,
  LAST_DAYS,
  ownBooks,
  useChecklist,
  useLineWords,
  type LineId,
} from '../../onboarding/checklist'
import SealedBox from '../decks/SealedBox.vue'
import SealLights from '../decks/SealLights.vue'
import { aimLights, LIGHT_MS, type SealLight } from '../decks/sealLights'
import { givenSamples, openSample, sampleOfKind, shelvedSample } from '../../onboarding/samples'
import { useDecksStore } from '../../stores/decks'
import { useInboxStore } from '../../stores/inbox'
import { useNoticesStore } from '../../stores/notices'
import { useOnboardingStore } from '../../stores/onboarding'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// The welcome checklist (docs/onboarding/checklist.md): the first card of Home's right column, for
// a registered writer's first fourteen days. Its header is the gift: the Practice Deck's box
// (docs/decks.md), in the box's own night colours, grey under a band with Shiro's seal until the
// list is done, its colour rising from the bottom a seventh for each line done. Under the deck's
// name, seven slots and how many steps are left. The list follows in order: lines done stay in
// place, struck through; the next one is in Shiro's blue with what it gives the writer; each leads
// to where it is done. The − makes the card small (the box, the slots and the next line), + opens
// it again, remembered on the device; Settings › Getting started puts it away entirely. Once every
// line is done the header itself is the reveal: each of the seven slots sends its light into the
// seal, the seal swells, opens into fireflies that drift up the night and the band drops away, the
// box stands up into its light and the list folds away, leaving the gift and Open the deck (or,
// until Cloud has given it, that Shiro is wrapping it). Close puts the card away for good.
const props = defineProps<{ items: HomeProject[] }>()
const emit = defineEmits<{ new: []; import: [] }>()
const { t, n } = useI18n()
const router = useRouter()
const onboarding = useOnboardingStore()
const workspace = useWorkspaceStore()
const shiro = useShiroStore()
const ui = useUiStore()
const inbox = useInboxStore()
const notices = useNoticesStore()
const { lines, done, all, next, shown, left, words } = useChecklist(() => props.items)
const say = useLineWords()
const decks = useDecksStore()
/** The gift for finishing the list, once it is on the shelf. */
const gift = computed(() => decks.packs.find((p) => p.play === 'practice') ?? null)
const giftEdition = computed(() => (gift.value ? decks.edition(gift.value) : null))
function openGift() {
  if (gift.value) void router.push({ name: 'deck', params: { deckId: gift.value.id } })
}

const of = computed(() => lines.value.length)
const rest = computed(() => of.value - done.value)
const small = computed(() => onboarding.checklistCompact)
/** The first words so far, for their line: begun and not yet reached. */
const firstWords = computed(() =>
  words.value > 0 && words.value < FIRST_WORDS ? words.value : null,
)
/** Its last days: the card says how many are left, so the gift is not lost unawares. */
const soon = computed(() => (left.value !== null && left.value <= LAST_DAYS ? left.value : null))

// ---------------------------------------------------------------- the box, and the reveal

/**
 * How much of the box is in colour. It starts where this device last left it and rises to the
 * lines done now, so a line done in the Board or a nook still has its moment on the next visit to
 * Home. When that rise reaches the last line, the reveal plays.
 */
const filled = ref(0)
/** The reveal: the list, the seal pulsing, the seal broken, the box lifted (the gift alone). */
const phase = ref<'list' | 'pulse' | 'broken' | 'lifted'>('list')
const timers: number[] = []
onBeforeUnmount(() => timers.forEach((t) => window.clearTimeout(t)))
const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms))

/** What the seal says: the lines done, each counted once its light has gone in. */
const count = ref(0)
/** The seal taking a step's light: a small swell as its count goes up. */
const took = ref(false)
/**
 * A step done: what the writer just did, in place of the deck's line for a few seconds, from the
 * moment its light goes into the seal. When several came in together, the one this device ticked
 * last (`start` ticks the import line too), else the last of them in the list. A line ticked
 * quietly (read from the books or the account) never takes the place of words already showing.
 */
const cheer = ref<string | null>(null)
let cheered = 0
function sayCheer(fresh: number[]) {
  const tick = onboarding.ticked?.id
  const ids = fresh.map((i) => lines.value[i]?.id)
  const at = ids.findIndex((id) => id === tick || (tick === 'start' && id === 'imported'))
  if (at < 0 && cheer.value) return
  const line = lines.value[fresh[at] ?? fresh.at(-1) ?? -1]
  if (!line) return
  const mine = ++cheered
  cheer.value = say.cheer(line.id)
  later(6000, () => {
    if (cheered === mine) cheer.value = null
  })
}
/**
 * The lights going into the seal (SealLights): one from the slot of each line just done, or all
 * seven at the reveal, along an arc over the card, one a moment after the other. Into the box
 * itself when the card is small and draws no seal.
 */
const lights = ref<SealLight[]>([])
const bandEl = ref<HTMLElement>()
const slotsEl = ref<HTMLElement>()
function sendLights(which: number[], stagger: number) {
  const band = bandEl.value
  const to = band?.querySelector('.box .seal') ?? band?.querySelector('.box')
  const slots = which.map((i) => slotsEl.value?.children[i]).filter((el) => !!el)
  if (!band || !to || !slots.length) return
  lights.value = aimLights(band, slots, to, stagger)
}
watch(
  () => (shown.value ? lines.value.filter((l) => l.done).map((l) => l.id) : null),
  async (ids) => {
    if (!ids) return
    // The lines done since this device last showed the card, by their place in the list.
    const fresh = lines.value.flatMap((l, i) =>
      l.done && !onboarding.seen.includes(l.id) ? [i] : [],
    )
    const before = lines.value.filter((l) => onboarding.seen.includes(l.id)).length
    filled.value = Math.min(before, ids.length)
    count.value = Math.min(before, ids.length)
    onboarding.markSeen(ids)
    const every = ids.length === of.value
    // Seen whole before: the gift, as it was left.
    if (every && before === of.value) {
      filled.value = of.value
      count.value = of.value
      phase.value = 'lifted'
      return
    }
    // The last line just done: a small card opens itself for the moment.
    if (every) onboarding.compactChecklist(false)
    await nextTick()
    if (!every) {
      // Nothing new to show, or no motion: the box and the seal as they are now.
      if (!fresh.length || stillMotion()) {
        count.value = ids.length
        requestAnimationFrame(() => (filled.value = ids.length))
        if (fresh.length) sayCheer(fresh)
        return
      }
      // A step done: its slot sends its light into the seal, which takes it with a small swell
      // and says the new count, while the box's colour rises a seventh (SealedBox starts the rise
      // a fifth of a second after it is asked, so it meets the light as it lands).
      const stagger = 140
      const lands = 100 + LIGHT_MS + (fresh.length - 1) * stagger
      later(100, () => sendLights(fresh, stagger))
      later(lands - 200, () => (filled.value = ids.length))
      later(lands, () => {
        count.value = ids.length
        took.value = true
        lights.value = []
        sayCheer(fresh)
      })
      later(lands + 450, () => (took.value = false))
      return
    }
    count.value = ids.length
    requestAnimationFrame(() => (filled.value = ids.length))
    if (stillMotion()) {
      phase.value = 'lifted'
      return
    }
    // The lights leave the slots one after the other; the seal swells as they come in and opens
    // as the last one lands.
    later(100, () =>
      sendLights(
        lines.value.map((_, i) => i),
        60,
      ),
    )
    later(550, () => (phase.value = 'pulse'))
    later(1050, () => (phase.value = 'broken'))
    later(1500, () => {
      phase.value = 'lifted'
      lights.value = []
    })
  },
  { immediate: true },
)
const revealed = computed(() => all.value && phase.value === 'lifted')
const broken = computed(() => phase.value === 'broken' || phase.value === 'lifted')

/** Cloud gives the deck a moment after the last line; if it still hasn't, it will next time. */
const waitedLong = ref(false)
watch(
  () => revealed.value && !gift.value,
  (waiting) => {
    if (waiting) later(12_000, () => (waitedLong.value = true))
  },
  { immediate: true },
)

// ---------------------------------------------------------------- where each line leads

/** The book most recently worked on that is the writer's own. */
const latest = computed(() => ownBooks(props.items, onboarding.samples)[0] ?? null)
function go(lens: string, query: Record<string, string> = {}) {
  const p = latest.value
  if (!p) return emit('new')
  return router.push({ name: 'lens', params: { projectId: p.summary.id, lens }, query })
}
/** A fresh copy of the sample being made: a few seconds on the web, so the line says so. */
const opening = ref(false)
async function openTheSample() {
  if (opening.value) return
  // The writer's own sample of their kind, from the set the first run gave them: the one on the
  // shelf when it is still there, else a fresh copy.
  const id = sampleOfKind(givenSamples(onboarding.answers), say.nonfiction.value)
  const there = shelvedSample(id, workspace.projects, onboarding.samples, onboarding.sampleIds)
  let made = there
  if (!made) {
    opening.value = true
    try {
      made = await openSample(id)
    } catch {
      notices.say({ key: 'sample', text: t('home.welcome.sampleFailed') })
    } finally {
      opening.value = false
    }
  }
  if (made) void router.push({ name: 'lens', params: { projectId: made, lens: 'board' } })
}
async function run(id: LineId) {
  if (id === 'sample') return openTheSample()
  if (id === 'start') return emit('new')
  if (id === 'imported') return emit('import')
  if (id === 'board') return latest.value ? go('board') : emit('import')
  if (id === 'words') return go('write')
  // The goals of the book last worked on, where the first goal is set.
  if (id === 'goal') return go('publish', { section: 'goals' })
  if (id === 'nook') {
    if (!latest.value) return emit('new')
    await go('write')
    ui.setFocus(true)
    return
  }
  if (id === 'ask') {
    if (!latest.value) return emit('new')
    await go('write')
    // A first question ready in the composer: Enter sends it, or the writer makes it theirs.
    shiro.setPrefill(t('home.welcome.askPrefill'))
    ui.shiroOpen = true
    return
  }
  // Write, where the slash menu's AI commands are: /continue writes on from the caret.
  if (id === 'command') return go('write')
  // Write, asked to keep a version of the scene there: the same naming dialog as ⌘K's.
  if (id === 'version') {
    if (!latest.value) return emit('new')
    ui.versionAsk = true
    return go('write')
  }
  // The Inbox, from anywhere: a thought caught without leaving the page.
  if (id === 'inbox') {
    inbox.open = true
    return
  }
}
</script>

<template>
  <section
    v-if="shown"
    class="card welcome"
    :class="{ all, compact: small }"
    data-testid="home-welcome"
    aria-labelledby="welcome-title"
  >
    <div
      ref="bandEl"
      class="band gift-night"
      :class="{ pulse: phase === 'pulse', took, lifted: revealed }"
    >
      <div class="title">
        <h2 id="welcome-title">{{ t('home.welcome.title') }}</h2>
        <button
          v-if="!all"
          type="button"
          class="fold"
          :title="small ? t('home.welcome.expand') : t('home.welcome.compact')"
          :aria-label="small ? t('home.welcome.expand') : t('home.welcome.compact')"
          :aria-expanded="!small"
          data-testid="home-welcome-fold"
          @click="onboarding.compactChecklist(!small)"
        >
          <Plus v-if="small" :size="14" :stroke-width="2" aria-hidden="true" />
          <Minus v-else :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
      </div>
      <div class="deck">
        <!-- The Practice Deck's box: grey under the band and seal, its colour rising line by line. -->
        <SealedBox
          class="box"
          :filled="filled / Math.max(1, of)"
          :seal="small ? null : t('home.welcome.seal', { n: count, of })"
          :broken="broken"
        />
        <div class="about" :class="{ revealed }">
          <div class="before" :inert="revealed || undefined">
            <template v-if="!small">
              <span class="eyebrow" data-testid="home-welcome-gift">{{
                t('home.welcome.giftTitle')
              }}</span>
              <p class="name">{{ t('home.welcome.deck') }}</p>
              <Transition name="cheer" mode="out-in">
                <p
                  :key="cheer ?? ''"
                  class="deck-line"
                  :class="{ cheer: !!cheer }"
                  data-testid="home-welcome-deck-line"
                >
                  {{ cheer ?? t('home.welcome.deckLine') }}
                </p>
              </Transition>
            </template>
            <div class="slots">
              <span ref="slotsEl" class="slot-row" aria-hidden="true">
                <i v-for="l in lines" :key="l.id" :class="{ on: l.done }" />
              </span>
              <span class="to-go" data-testid="home-welcome-count">{{
                all
                  ? t('home.welcome.allDone')
                  : small
                    ? t('home.welcome.toGoDeck', { n: rest }, rest)
                    : t('home.welcome.toGo', { n: rest }, rest)
              }}</span>
            </div>
            <p v-if="soon !== null && !all" class="soon" data-testid="home-welcome-left">
              {{ t('home.welcome.left', { n: soon }, soon) }}
            </p>
            <button
              v-if="small && next"
              type="button"
              class="next-small"
              data-testid="home-welcome-next"
              @click="run(next)"
            >
              <span class="eyebrow">{{
                rest === 1 ? t('home.welcome.lastLabel') : t('home.welcome.nextLabel')
              }}</span>
              {{ say.label(next) }}
              <template v-if="next === 'words' && firstWords !== null">
                · {{ t('home.welcome.wordsOf', { n: n(firstWords), of: FIRST_WORDS }) }}</template
              >
              <ArrowRight :size="14" :stroke-width="1.9" aria-hidden="true" />
            </button>
          </div>
          <div
            v-if="all"
            class="after"
            :inert="!revealed || undefined"
            :data-testid="gift ? 'home-welcome-gifted' : 'home-welcome-wrapping'"
          >
            <span class="eyebrow">{{
              gift ? t('home.welcome.yours') : t('home.welcome.giftTitle')
            }}</span>
            <p class="name">{{ giftEdition?.title ?? t('home.welcome.deck') }}</p>
            <p class="deck-line" data-testid="home-welcome-gift-line">
              {{
                gift && giftEdition
                  ? t('home.welcome.deckYours', { n: giftEdition.total }, giftEdition.total)
                  : waitedLong
                    ? t('home.welcome.nextTime')
                    : t('home.welcome.wrapping')
              }}
            </p>
            <span v-if="!gift && !waitedLong" class="wait" aria-hidden="true"><i /><i /><i /></span>
            <div class="acts">
              <button
                v-if="gift"
                type="button"
                class="gift-button"
                data-testid="home-welcome-open-gift"
                @click="openGift"
              >
                {{ t('home.welcome.giftOpen') }}
              </button>
              <button
                type="button"
                class="quiet"
                data-testid="home-welcome-close"
                @click="onboarding.hideChecklist(true)"
              >
                {{ t('home.welcome.close') }}
              </button>
            </div>
          </div>
        </div>
      </div>
      <!-- A step's light, or the reveal's seven, from the slots to the seal. -->
      <SealLights :lights="lights" />
    </div>
    <p class="sr-only" role="status">
      {{ t('home.welcome.progress', { n: done, of }) }}
      <template v-if="cheer"> {{ cheer }}</template>
    </p>

    <!-- The list stays while the seal breaks, then folds away: the gift is what's left. -->
    <div
      v-if="!small"
      class="fold-away"
      :class="{ folded: revealed }"
      :inert="revealed || undefined"
    >
      <div class="body">
        <ol class="lines">
          <li
            v-for="l in lines"
            :key="l.id"
            :class="{ done: l.done, next: l.id === next }"
            :data-line="l.id"
          >
            <span v-if="l.done" class="line">
              <span class="mark" aria-hidden="true"><Check :size="14" :stroke-width="2.2" /></span>
              <span class="name">{{ say.label(l.id) }}</span>
              <span class="sr-only">{{ t('home.welcome.doneLabel') }}</span>
            </span>
            <button
              v-else
              type="button"
              class="line"
              :aria-busy="(l.id === 'sample' && opening) || undefined"
              @click="run(l.id)"
            >
              <span class="mark" aria-hidden="true">
                <ArrowRight v-if="l.id === next" :size="14" :stroke-width="1.9" />
                <span v-else class="bud" />
              </span>
              <span class="name">{{ say.label(l.id) }}</span>
              <span
                v-if="l.id === 'words' && firstWords !== null"
                class="num"
                data-testid="home-welcome-words"
                :aria-label="t('count.firstWordsLabel', { n: n(firstWords), of: FIRST_WORDS })"
                >{{ t('home.welcome.wordsOf', { n: n(firstWords), of: FIRST_WORDS }) }}</span
              >
              <span v-if="l.id === next" class="why">{{
                l.id === 'sample' && opening ? t('home.welcome.sampleOpening') : say.why(l.id)
              }}</span>
              <span
                v-if="l.id === next && l.id === 'words' && firstWords !== null"
                class="track"
                aria-hidden="true"
              >
                <i :style="{ width: `${(firstWords / FIRST_WORDS) * 100}%` }" />
              </span>
            </button>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>

<style scoped>
.card {
  grid-area: welcome;
  position: relative;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  display: flex;
  flex-direction: column;
}

/* The header is drawn in the Practice Deck box's own night (`.gift-night`, base.css). */
.band {
  position: relative;
  padding: 18px 22px 22px;
  transition: padding 0.5s var(--ease-out);
}
.compact .band {
  --glow-at: 38px 70px;
  --glow-size: 70px;
  padding: 14px 18px 16px;
}
/* The box lifted: its light comes up. */
.band.lifted {
  --glow: color-mix(in srgb, var(--gift-spark) 42%, transparent);
  --glow-size: 160px;
}
.title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.title h2 {
  margin: 0;
  font: var(--type-ui-heading);
  font-size: 15px;
  color: var(--on-night);
}
.fold {
  margin-left: auto;
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: rgb(255 255 255 / 0.1);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--on-gift-night) 16%, transparent);
  color: var(--on-night-muted);
  cursor: pointer;
}
.fold:hover {
  background: rgb(255 255 255 / 0.18);
  color: var(--on-night);
}
.fold:focus-visible,
.next-small:focus-visible {
  outline: 2px solid var(--on-night);
  outline-offset: 2px;
}
.deck {
  display: grid;
  grid-template-columns: 104px minmax(0, 1fr);
  gap: 20px;
  align-items: center;
  margin-top: 14px;
}
.compact .deck {
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 14px;
  margin-top: 10px;
}
.box {
  transform: rotate(-4deg);
  filter: drop-shadow(0 10px 14px rgb(0 0 0 / 0.45));
  transition:
    transform 0.9s var(--ease-out),
    filter 0.9s;
}
.compact .box {
  transform: none;
  filter: drop-shadow(0 4px 6px rgb(0 0 0 / 0.4));
}
/* The seal says the last count once, swelling as the lights come in, before it opens. */
.pulse .box :deep(.disc) {
  animation: pulse 0.5s ease-in-out;
}
@keyframes pulse {
  50% {
    transform: scale(1.18);
  }
}
/* A step's light going in: the seal takes it with a small swell. */
.took .box :deep(.disc) {
  animation: take 0.45s ease-out;
}
@keyframes take {
  40% {
    transform: scale(1.14);
  }
}
/* The gift: the box stands up into its light. */
.lifted .box {
  transform: translateY(-4px) scale(1.06);
  filter: drop-shadow(0 16px 22px rgb(0 0 0 / 0.5))
    drop-shadow(0 0 18px color-mix(in srgb, var(--gift-spark) 25%, transparent));
}
.about {
  display: grid;
  min-width: 0;
}
/* What the box is, and then that it's the writer's: the same place, one after the other. */
.before,
.after {
  grid-area: 1 / 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  transition:
    opacity 0.5s,
    transform 0.6s var(--ease-out);
}
.compact .before {
  gap: 8px;
}
.after {
  opacity: 0;
  transform: translateY(8px);
  pointer-events: none;
}
.revealed .before {
  opacity: 0;
  transform: translateY(-6px);
  pointer-events: none;
}
.revealed .after {
  opacity: 1;
  transform: none;
  pointer-events: auto;
  transition-delay: 0.25s;
}
.acts {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  flex-wrap: wrap;
}
.quiet {
  height: 34px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--on-night-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.quiet:hover {
  color: var(--on-night);
}
.quiet:focus-visible {
  outline: 2px solid var(--on-night);
  outline-offset: 2px;
}
.wait {
  display: flex;
  gap: 4px;
}
.wait i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--on-night-muted);
  animation: wait 1.2s infinite;
}
.wait i:nth-child(2) {
  animation-delay: 0.2s;
}
.wait i:nth-child(3) {
  animation-delay: 0.4s;
}
@keyframes wait {
  50% {
    opacity: 0.25;
  }
}
/* The list folds away once the gift is the writer's. */
.fold-away {
  display: grid;
  grid-template-rows: 1fr;
  transition: grid-template-rows 0.7s var(--ease-out) 0.15s;
}
.fold-away > .body {
  min-height: 0;
  overflow: hidden;
}
.fold-away.folded {
  grid-template-rows: 0fr;
  /* Gone once folded: not just clipped. */
  visibility: hidden;
  transition:
    grid-template-rows 0.7s var(--ease-out) 0.15s,
    visibility 0s 0.85s;
}
.fold-away.folded > .body {
  padding-block: 0;
  transition: padding 0.7s var(--ease-out) 0.15s;
}
.eyebrow {
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--on-night-muted);
}
.name {
  margin: 0;
  font: 500 28px/30px var(--font-serif);
  letter-spacing: -0.01em;
  color: var(--on-night);
}
.deck-line {
  margin: 0;
  font: italic 400 15px/20px var(--font-serif);
  text-wrap: pretty;
  color: color-mix(in srgb, var(--on-gift-night) 74%, transparent);
}
/* A step's few words for the writer: brighter than the deck's line they stand in for. */
.deck-line.cheer {
  color: var(--on-night);
}
.cheer-enter-active,
.cheer-leave-active {
  transition:
    opacity 0.3s,
    transform 0.3s var(--ease-out);
}
.cheer-enter-from {
  opacity: 0;
  transform: translateY(4px);
}
.cheer-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
.slots {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.slot-row {
  display: flex;
  gap: 4px;
  flex: none;
}
.slot-row i {
  width: 9px;
  height: 13px;
  border-radius: 2px;
  border: 1px solid color-mix(in srgb, var(--on-gift-night) 40%, transparent);
  transition: background 0.4s var(--ease-out);
}
.slot-row i.on {
  background: var(--on-night);
  border-color: var(--on-night);
}
.to-go {
  font: var(--type-ui-meta);
  color: var(--on-night-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.soon {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--gift-soon);
}
.next-small {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body-strong);
  color: var(--on-night);
  text-align: left;
  cursor: pointer;
}
.next-small:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-color: color-mix(in srgb, var(--on-gift-night) 40%, transparent);
}

/* The list, on the card's own paper. */
.body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px 22px 20px;
}
.lines {
  list-style: none;
  margin: 0 -10px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.line {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) auto;
  column-gap: 10px;
  row-gap: 2px;
  align-items: center;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  text-align: left;
  color: var(--ink);
}
button.line {
  cursor: pointer;
}
button.line:hover {
  background: color-mix(in srgb, var(--ink) 4%, transparent);
}
.next button.line {
  color: var(--ai);
}
.next button.line:hover {
  background: var(--ai-soft);
}
button.line:focus-visible {
  outline: 2px solid var(--focus, var(--ink));
  outline-offset: 2px;
}
.mark {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
}
.mark .bud {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1.5px solid var(--line-strong);
}
.done .line {
  color: var(--ink-faint);
}
.done .mark {
  color: var(--ink-muted);
}
.done .name {
  text-decoration: line-through;
  text-decoration-color: var(--line-strong);
}
.line .name {
  font: var(--type-ui-body);
}
.next .name {
  font: var(--type-ui-body-strong);
}
.num {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.next .num {
  color: currentColor;
}
.why {
  grid-column: 2 / 4;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-wrap: pretty;
}
.track {
  grid-column: 2 / 4;
  height: 2px;
  margin-top: 4px;
  border-radius: 2px;
  background: var(--line-strong);
  overflow: hidden;
}
.track i {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: currentColor;
  transition: width 0.5s var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
  .box,
  .before,
  .after,
  .fold-away,
  .cheer-enter-active,
  .cheer-leave-active,
  .slot-row i,
  .track i {
    transition: none;
  }
  .wait i,
  .took .box :deep(.disc),
  .pulse .box :deep(.disc) {
    animation: none;
  }
}
</style>
