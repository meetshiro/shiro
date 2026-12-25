<script setup lang="ts">
import {
  drawFrom,
  localDay,
  momentOf,
  ownWords,
  pileFor,
  pilesOf,
  todaysCard,
  type DeckEdition,
  type DeckPack,
  type PracticeState,
} from '@shiro/core'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useHome } from '../../composables/useHome'
import { canDrawTable } from '../../decks/gpu'
import type { PracticeScene } from '../../decks/practiceScene'
import { ownBooks } from '../../onboarding/checklist'
import { useDecksStore } from '../../stores/decks'
import { useOnboardingStore } from '../../stores/onboarding'
import DeckFace from './DeckFace.vue'

// The Practice Deck, played (docs/decks.md, "The Practice Deck"): before a session, the pile for
// how the writer feels about it, and one card drawn from it. Shiro guesses the pile from the
// writer's days (new, away or an ordinary day; restless and stuck only they can say), and the
// pile comes forward on the table. A click on a pile draws its top card up to the eye; it stays
// on the table, face up, as today's card. Kept on this device with the deck.
const props = defineProps<{ deck: DeckPack; edition: DeckEdition; reading: string | null }>()
const emit = defineEmits<{ open: [id: string] }>()
const { t } = useI18n()
const router = useRouter()
const decks = useDecksStore()
const onboarding = useOnboardingStore()
const home = useHome()

const piles = computed(() => pilesOf(props.edition).filter((p) => p.cards.length))
const pileName = (id: string) => piles.value.find((p) => p.id === id)?.name ?? ''

// ------------------------------------------------------------------------------ the moment

const own = computed(() => ownBooks(home.items.value, onboarding.samples))
const moment = computed(() => {
  let words = 0
  let lastDay: string | undefined
  let newestBook: string | undefined
  for (const p of own.value) {
    let first: string | undefined
    for (const [day, stats] of Object.entries(p.activity.days)) {
      const w = ownWords(stats)
      if (!w) continue
      words += w
      if (!lastDay || day > lastDay) lastDay = day
      if (!first || day < first) first = day
    }
    if (first && (!newestBook || first > newestBook)) newestBook = first
  }
  return momentOf({ today: localDay(), words, lastDay, newestBook })
})
const guessed = computed(() => pileFor(props.edition, moment.value))
const picked = ref<string | null>(null)
const chosen = computed(() => picked.value ?? guessed.value)
const guessLine = computed(() => {
  const m = moment.value
  const pile = pileName(guessed.value)
  return m.why === 'away'
    ? t('decks.practice.guess.away', { pile, n: m.days ?? 0 })
    : t(`decks.practice.guess.${m.why}`, { pile })
})

// ------------------------------------------------------------------------------ drawing

const practice = computed<PracticeState>(() => decks.table(props.deck.id).practice ?? {})
const save = (p: PracticeState) => decks.setTable(props.deck.id, { practice: p })
const today = computed(() => todaysCard(props.edition, practice.value, localDay()))
/** The card drawn is up to the eye, being read. */
const held = ref(false)
const down = ref(false)

function draw(pile: string) {
  const seen = practice.value.seen?.[pile] ?? []
  const got = drawFrom(props.edition, pile, seen)
  if (!got) return
  picked.value = pile
  down.value = false
  held.value = true
  save({
    seen: { ...practice.value.seen, [pile]: got.seen },
    today: { id: got.card.id, pile, day: localDay() },
  })
}
const another = () => draw(today.value?.category ?? chosen.value)
function readAgain() {
  if (!today.value) return
  down.value = false
  held.value = true
}
function lay() {
  held.value = false
  down.value = false
}
function turn() {
  if (scene.value) scene.value.turn()
  else down.value = !down.value
}

/** The writer's own book worked on last: where "Go to the page" leads. */
const latest = computed(() => own.value[0] ?? null)
function write() {
  const p = latest.value
  if (p) void router.push({ name: 'lens', params: { projectId: p.summary.id, lens: 'write' } })
}

// Space turns the card being read, Escape lays it down (before the deck's own Escape, which
// goes back Home). The card view, when open, has the keys.
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement | null)?.closest('input, textarea, [role="dialog"]')) return
  if (!held.value || props.reading) return
  if (e.key === ' ') {
    e.preventDefault()
    turn()
  } else if (e.key === 'Escape') {
    e.stopPropagation()
    lay()
  }
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))

// ------------------------------------------------------------------------------ the scene

const stage = ref<HTMLElement | null>(null)
const scene = shallowRef<PracticeScene | null>(null)
const flat = ref(!canDrawTable())
const hovered = ref<string | null>(null)
const fits = ref<HTMLElement | null>(null)

const scenePiles = computed(() =>
  piles.value.map((p) => ({
    id: p.id,
    name: p.name,
    hint: p.hint,
    cards: p.cards.map((c) => ({
      id: c.id,
      front: decks.url(c.front),
      back: decks.url(c.reverse),
    })),
  })),
)
const sceneState = computed(() => ({
  chosen: chosen.value,
  out: today.value
    ? {
        id: today.value.id,
        pile: today.value.category,
        // Opened in the card view, it stays up to the eye behind it.
        reading: held.value || props.reading === today.value.id,
      }
    : null,
}))

function frame() {
  const s = scene.value
  const el = fits.value
  if (!s || !el) return
  const at = s.pileFoot(chosen.value)
  el.style.opacity = at && !sceneState.value.out?.reading ? '1' : '0'
  if (at) el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, 0)`
}

onMounted(async () => {
  if (flat.value) return
  try {
    const { PracticeScene } = await import('../../decks/practiceScene')
    if (!stage.value) return
    const quiet = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const s = new PracticeScene(
      stage.value,
      props.deck.colours,
      {
        draw,
        read: readAgain,
        lay,
        hover: (id) => (hovered.value = id),
        turned: (d) => (down.value = d),
        frame,
      },
      { quiet },
    )
    s.setPiles(scenePiles.value)
    s.setState(sceneState.value)
    scene.value = s
  } catch {
    flat.value = true
  }
})
onBeforeUnmount(() => scene.value?.dispose())
watch(scenePiles, (p) => scene.value?.setPiles(p))
watch(sceneState, (st) => scene.value?.setState(st))
</script>

<template>
  <div
    class="deck-practice"
    :class="{ flat, reading: held }"
    data-testid="deck-practice"
    :data-chosen="chosen"
  >
    <div ref="stage" class="stage">
      <div class="ask">
        <h3>{{ t('decks.practice.ask') }}</h3>
        <div class="feelings" role="radiogroup" :aria-label="t('decks.practice.piles')">
          <button
            v-for="p in piles"
            :key="p.id"
            type="button"
            role="radio"
            class="feeling"
            :class="{ hot: hovered === p.id }"
            :aria-checked="chosen === p.id"
            :data-pile="p.id"
            @click="picked = p.id"
          >
            <b>{{ p.name }}</b>
            <small v-if="p.hint">{{ p.hint }}</small>
          </button>
        </div>
        <p class="guess" data-testid="practice-guess">
          {{ guessLine }} {{ t('decks.practice.yours') }}
        </p>
      </div>

      <span v-if="!flat" ref="fits" class="fits" aria-hidden="true">{{
        t('decks.practice.fits')
      }}</span>

      <!-- Without a graphics card: the piles as a row, the card drawn as a picture. -->
      <div v-if="flat" class="flat-table">
        <div v-if="today && held" class="flat-card">
          <button type="button" class="face" :aria-label="t('decks.practice.turn')" @click="turn">
            <DeckFace
              :file="down ? today.reverse : today.front"
              :alt="today.name"
              data-testid="practice-card"
            />
          </button>
        </div>
        <ul v-else class="flat-piles">
          <li v-for="p in piles" :key="p.id" :class="{ chosen: chosen === p.id }">
            <button
              type="button"
              class="flat-pile"
              :data-pile="p.id"
              :aria-label="t('decks.practice.draw', { pile: p.name })"
              @click="draw(p.id)"
            >
              <span class="stack"><i /><i /><i /></span>
              <b>{{ p.name }}</b>
              <small>{{ p.hint }}</small>
            </button>
          </li>
          <li v-if="today" class="today">
            <button type="button" class="face" @click="readAgain">
              <DeckFace :file="today.front" :alt="today.name" />
            </button>
          </li>
        </ul>
      </div>

      <div class="act" aria-live="polite">
        <template v-if="today && held">
          <p class="name" data-testid="practice-drawn">
            <b>{{ today.name }}</b>
            <small>{{
              t('decks.practice.from', { type: today.type, pile: pileName(today.category) })
            }}</small>
          </p>
          <div class="buttons">
            <button type="button" class="btn" data-testid="practice-turn" @click="turn">
              {{ t('decks.practice.turn') }}
            </button>
            <button
              type="button"
              class="btn"
              data-testid="practice-open"
              @click="emit('open', today.id)"
            >
              {{ t('decks.practice.open') }}
            </button>
            <button type="button" class="btn" data-testid="practice-another" @click="another">
              {{ t('decks.practice.another') }}
            </button>
            <button type="button" class="btn" @click="lay">{{ t('decks.practice.lay') }}</button>
            <button v-if="latest" type="button" class="btn solid" @click="write">
              {{ t('decks.practice.write') }}
            </button>
          </div>
        </template>
        <template v-else>
          <p v-if="today" class="name">
            <small>{{ t('decks.practice.today') }}</small>
            <b>{{ today.name }}</b>
          </p>
          <div class="buttons">
            <button v-if="today" type="button" class="btn" @click="readAgain">
              {{ t('decks.practice.again') }}
            </button>
            <button
              type="button"
              class="btn"
              :class="{ solid: !today }"
              data-testid="practice-draw"
              @click="draw(chosen)"
            >
              {{ t('decks.practice.draw', { pile: pileName(chosen) }) }}
            </button>
            <button v-if="today && latest" type="button" class="btn solid" @click="write">
              {{ t('decks.practice.write') }}
            </button>
          </div>
        </template>
        <p v-if="!flat" class="hint">
          {{ held ? t('decks.practice.hintRead') : t('decks.practice.hint') }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* The deck keeps its own colours in both themes, as on the spine's table. */
.deck-practice {
  position: relative;
  flex: 1;
  min-height: 460px;
  display: flex;
}
.stage {
  position: relative;
  flex: 1;
  overflow: hidden;
  border-radius: var(--radius-lg, 14px);
  background: var(--deck-deep);
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  color: var(--focus-dusk-ink);
}
.stage :deep(.practice-canvas) {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
}
.ask {
  position: absolute;
  top: 14px;
  left: 16px;
  right: 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
  pointer-events: none;
  transition: opacity 200ms var(--ease);
}
.reading .ask {
  opacity: 0;
}
.ask > * {
  pointer-events: auto;
}
.reading .ask > * {
  pointer-events: none;
}
.ask h3 {
  margin: 0;
  font: 500 21px/1.2 var(--font-serif);
}
.feelings {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.feeling {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--deck-deep) 60%, transparent);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: color-mix(in srgb, var(--focus-dusk-ink) 88%, transparent);
  font: var(--type-ui-small);
  cursor: pointer;
}
.feeling small {
  font: var(--type-ui-meta);
  opacity: 0.7;
}
.feeling:hover,
.feeling.hot {
  background: color-mix(in srgb, var(--deck-glow) 35%, var(--deck-deep));
}
.feeling[aria-checked='true'] {
  background: var(--focus-dusk-ink);
  color: var(--deck-night);
}
.guess {
  margin: 0;
  max-width: 60ch;
  font: var(--type-ui-meta);
  opacity: 0.75;
}
.fits {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
  white-space: nowrap;
  font: italic 13px/1.2 var(--font-serif);
  color: color-mix(in srgb, var(--focus-dusk-ink) 85%, transparent);
  opacity: 0;
  transition: opacity 200ms var(--ease);
}
.act {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}
.act > * {
  pointer-events: auto;
}
.name {
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  text-align: center;
}
.name b {
  font: 500 19px/1.2 var(--font-serif);
}
.name small {
  font: var(--type-ui-meta);
  opacity: 0.7;
}
.buttons {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.btn {
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-md, 10px);
  background: color-mix(in srgb, var(--deck-deep) 60%, transparent);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: color-mix(in srgb, var(--focus-dusk-ink) 88%, transparent);
  font: var(--type-ui-small);
  cursor: pointer;
}
.btn:hover {
  background: color-mix(in srgb, var(--deck-glow) 35%, var(--deck-deep));
}
.btn.solid {
  background: var(--focus-dusk-ink);
  color: var(--deck-night);
  font-weight: 600;
}
.hint {
  margin: 0;
  pointer-events: none;
  font: var(--type-ui-meta);
  color: color-mix(in srgb, var(--focus-dusk-ink) 60%, transparent);
}
button:focus-visible {
  outline: 2px solid var(--focus-dusk-ink);
  outline-offset: 1px;
}

/* Flat: no graphics card. */
.flat-table {
  position: absolute;
  inset: 150px 16px 120px;
  display: grid;
  place-items: center;
}
.flat-piles {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.flat-pile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  font: var(--type-ui-small);
}
.flat-pile small {
  font: var(--type-ui-meta);
  opacity: 0.7;
}
.stack {
  position: relative;
  width: 84px;
  aspect-ratio: 70 / 120;
}
.stack i {
  position: absolute;
  inset: 0;
  border-radius: 6px;
  background: linear-gradient(
    color-mix(in srgb, var(--deck-glow) 60%, var(--deck-night)),
    color-mix(in srgb, var(--deck-glow) 25%, var(--deck-deep))
  );
  border: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 30%, transparent);
}
.stack i:nth-child(1) {
  transform: translate(4px, 4px) rotate(2deg);
}
.stack i:nth-child(2) {
  transform: translate(2px, 2px) rotate(-1deg);
}
.flat-pile:hover .stack i:last-child {
  transform: translateY(-6px);
}
.chosen .stack {
  outline: 2px solid var(--focus-dusk-ink);
  outline-offset: 6px;
  border-radius: 8px;
}
.flat-card .face,
.today .face {
  display: block;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}
.flat-card .face {
  width: min(260px, 60 * var(--vw));
}
.today .face {
  width: 84px;
}
@media (max-width: 899px) {
  .deck-practice {
    min-height: min(640px, 78 * var(--vh));
  }
  .ask h3 {
    font-size: 18px;
  }
  .feeling {
    height: 28px;
    padding: 0 10px;
  }
  .feeling small {
    display: none;
  }
  .feeling[aria-checked='true'] small {
    display: inline;
  }
  .hint {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ask,
  .fits {
    transition: none;
  }
}
</style>
